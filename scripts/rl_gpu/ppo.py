"""Compact PPO trainer with customizable MLP layers and Sumo self-play pool."""

from __future__ import annotations

import copy
import random
import time
from typing import Callable, Sequence

import torch
import torch.nn as nn
from torch.distributions import Normal


def build_mlp(
    in_dim: int,
    hidden_dims: Sequence[int],
    out_dim: int,
    out_tanh: bool = False,
) -> nn.Sequential:
    """Build an MLP with tanh activations supporting any number of hidden layers."""
    if not hidden_dims:
        raise ValueError("hidden_dims precisa ter ao menos 1 camada oculta (ex: (20, 12)).")
    layers: list[nn.Module] = []
    prev = int(in_dim)
    for h in hidden_dims:
        h_int = int(h)
        if h_int <= 0:
            raise ValueError(f"Numero de neuronios invalido: {h_int}")
        layers.append(nn.Linear(prev, h_int))
        layers.append(nn.Tanh())
        prev = h_int
    layers.append(nn.Linear(prev, int(out_dim)))
    if out_tanh:
        layers.append(nn.Tanh())
    return nn.Sequential(*layers)


def _init_ortho(module: nn.Module, gain: float = 1.0) -> None:
    for m in module.modules():
        if isinstance(m, nn.Linear):
            nn.init.orthogonal_(m.weight, gain=gain)
            nn.init.constant_(m.bias, 0.0)


class ActorCritic(nn.Module):
    """Actor-Critic where the actor size is fully configurable for MCU deployment."""

    def __init__(
        self,
        obs_dim: int,
        act_dim: int,
        actor_hidden: Sequence[int] = (20, 12),
        critic_hidden: Sequence[int] = (64, 64),
    ) -> None:
        super().__init__()
        self.obs_dim = int(obs_dim)
        self.act_dim = int(act_dim)
        self.actor_hidden = tuple(int(x) for x in actor_hidden)
        self.critic_hidden = tuple(int(x) for x in critic_hidden)

        self.actor_net = build_mlp(self.obs_dim, self.actor_hidden, self.act_dim, out_tanh=True)
        self.critic_net = build_mlp(self.obs_dim, self.critic_hidden, 1, out_tanh=False)
        self.actor_log_std = nn.Parameter(torch.full((self.act_dim,), -0.35))

        _init_ortho(self.actor_net, gain=0.7)
        _init_ortho(self.critic_net, gain=1.0)
        # Smaller gain on actor output layer for smooth initial actions
        last_linear = [m for m in self.actor_net.modules() if isinstance(m, nn.Linear)][-1]
        nn.init.orthogonal_(last_linear.weight, gain=0.05)

    def get_value(self, obs: torch.Tensor) -> torch.Tensor:
        return self.critic_net(obs).squeeze(-1)

    def act_deterministic(self, obs: torch.Tensor) -> torch.Tensor:
        return self.actor_net(obs)

    def get_action_and_value(
        self,
        obs: torch.Tensor,
        action: torch.Tensor | None = None,
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        mean = self.actor_net(obs)
        log_std = torch.clamp(self.actor_log_std, -2.5, 0.5)
        std = torch.exp(log_std).expand_as(mean)
        dist = Normal(mean, std, validate_args=False)
        if action is None:
            action = dist.sample()
        log_prob = dist.log_prob(action).sum(dim=-1)
        entropy = dist.entropy().sum(dim=-1)
        value = self.critic_net(obs).squeeze(-1)
        return action, log_prob, entropy, value


def count_actor_params(actor_net: nn.Module) -> int:
    return sum(p.numel() for p in actor_net.parameters())


def _extract_nn_snapshot(
    model: ActorCritic,
    obs_sample: torch.Tensor,
    env_name: str,
    target: str,
    update: int,
) -> dict:
    """Extract rounded actor weights and layer-by-layer activations from env #0."""
    was_training = model.training
    model.eval()
    acts: list[list[float]] = []
    weights: list[list[list[float]]] = []
    with torch.no_grad():
        x = obs_sample[0:1].detach()
        acts.append([round(float(v), 3) for v in x[0].cpu().tolist()])
        cur = x
        for layer in model.actor_net:
            cur = layer(cur)
            if isinstance(layer, nn.Linear):
                weights.append([[round(float(c), 3) for c in row] for row in layer.weight.detach().cpu().tolist()])
            elif isinstance(layer, nn.Tanh):
                acts.append([round(float(v), 3) for v in cur[0].detach().cpu().tolist()])
        # If out_tanh=False for some reason, ensure final linear output is still included
        if len(acts) < len(weights) + 1:
            acts.append([round(float(v), 3) for v in cur[0].detach().cpu().tolist()])
    if was_training:
        model.train()
    return {
        "env": env_name,
        "target": target,
        "update": int(update),
        "dims": [int(model.obs_dim), *[int(h) for h in model.actor_hidden], int(model.act_dim)],
        "activations": acts,
        "weights": weights,
    }


def train_ppo(
    env,
    env_name: str,
    target: str,
    actor_hidden: Sequence[int],
    critic_hidden: Sequence[int],
    total_steps: int,
    rollout_len: int = 32,
    num_epochs: int = 5,
    minibatch_size: int = 4096,
    lr: float = 5e-4,
    gamma: float = 0.99,
    gae_lambda: float = 0.95,
    clip_coef: float = 0.2,
    ent_coef: float = 0.005,
    vf_coef: float = 0.5,
    max_grad_norm: float = 0.5,
    selfplay: bool = False,
    log_callback: Callable[[dict], None] | None = None,
    log_every_update: bool = False,
    snapshot_callback: Callable[[dict], None] | None = None,
    stop_check: Callable[[], bool] | None = None,
    live_export_callback: Callable[[dict, float, int], None] | None = None,
    live_export_interval_s: float = 1.6,
    snapshot_interval_s: float = 0.25,
    cuda_graph: bool = True,
) -> dict:
    """Run vectorized PPO training on GPU and return checkpoint dict."""
    device = env.device
    num_envs = env.num_envs

    model = ActorCritic(
        obs_dim=env.obs_dim,
        act_dim=env.act_dim,
        actor_hidden=actor_hidden,
        critic_hidden=critic_hidden,
    ).to(device)

    steps_per_update = num_envs * rollout_len
    num_updates = max(1, (int(total_steps) + steps_per_update - 1) // steps_per_update)
    minibatch_size = min(int(minibatch_size), steps_per_update)

    use_cuda_graph = bool(cuda_graph) and (device.type == "cuda") and (steps_per_update % minibatch_size == 0)
    lr_tensor: torch.Tensor | None = None
    if use_cuda_graph:
        lr_tensor = torch.tensor(float(lr), device=device, dtype=torch.float32)
        try:
            optimizer = torch.optim.Adam(
                model.parameters(), lr=lr_tensor, eps=1e-5, fused=True, capturable=True
            )
        except (TypeError, RuntimeError):
            use_cuda_graph = False
            lr_tensor = None
            try:
                optimizer = torch.optim.Adam(model.parameters(), lr=lr, eps=1e-5, fused=True)
            except (TypeError, RuntimeError):
                optimizer = torch.optim.Adam(model.parameters(), lr=lr, eps=1e-5)
    else:
        optimizer = torch.optim.Adam(model.parameters(), lr=lr, eps=1e-5)

    # Optional Sumo self-play pool
    opp_model: ActorCritic | None = None
    opp_pool: list[dict[str, torch.Tensor]] = []
    if selfplay:
        opp_model = ActorCritic(
            obs_dim=env.obs_dim,
            act_dim=env.act_dim,
            actor_hidden=actor_hidden,
            critic_hidden=critic_hidden,
        ).to(device)
        opp_model.eval()
        opp_pool.append({k: v.detach().clone() for k, v in model.state_dict().items()})

    # Pre-allocated rollout & update buffers on GPU (fixed addresses for CUDA Graph replay)
    obs_buf = torch.zeros((rollout_len, num_envs, env.obs_dim), device=device, dtype=torch.float32)
    act_buf = torch.zeros((rollout_len, num_envs, env.act_dim), device=device, dtype=torch.float32)
    logp_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)
    rew_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)
    done_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)
    val_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)
    adv_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)
    ret_buf = torch.zeros((rollout_len, num_envs), device=device, dtype=torch.float32)

    b_obs = obs_buf.view(-1, env.obs_dim)
    b_act = act_buf.view(-1, env.act_dim)
    b_logp = logp_buf.view(-1)
    b_adv = adv_buf.view(-1)
    b_ret = ret_buf.view(-1)

    pg_sum = torch.zeros((), device=device, dtype=torch.float32)
    v_sum = torch.zeros((), device=device, dtype=torch.float32)
    ent_sum = torch.zeros((), device=device, dtype=torch.float32)
    mb_per_epoch = (steps_per_update + minibatch_size - 1) // minibatch_size
    mb_count = num_epochs * mb_per_epoch
    ppo_graph: torch.cuda.CUDAGraph | None = None

    def _run_ppo_epoch() -> None:
        perm = torch.randperm(steps_per_update, device=device)
        for start in range(0, steps_per_update, minibatch_size):
            mb = perm[start : start + minibatch_size]
            _, new_logp, entropy, new_val = model.get_action_and_value(b_obs[mb], b_act[mb])
            ratio = torch.exp(new_logp - b_logp[mb])

            mb_adv = b_adv[mb]
            pg_loss1 = -mb_adv * ratio
            pg_loss2 = -mb_adv * torch.clamp(ratio, 1.0 - clip_coef, 1.0 + clip_coef)
            pg_loss = torch.max(pg_loss1, pg_loss2).mean()

            v_loss = 0.5 * ((new_val - b_ret[mb]) ** 2).mean()
            ent_loss = entropy.mean()
            loss = pg_loss + vf_coef * v_loss - ent_coef * ent_loss

            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), max_grad_norm)
            optimizer.step()

            pg_sum.add_(pg_loss.detach())
            v_sum.add_(v_loss.detach())
            ent_sum.add_(ent_loss.detach())

    obs = env.reset()
    ep_ret = torch.zeros(num_envs, device=device, dtype=torch.float32)
    ep_len = torch.zeros(num_envs, device=device, dtype=torch.float32)
    zero_ep = torch.zeros(num_envs, device=device, dtype=torch.float32)

    best_mean_ret = -float("inf")
    best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
    curriculum_full_armed = not bool(getattr(env, "curriculum", False))
    last_metrics: dict = {}
    history: list[dict] = []

    t_start = time.perf_counter()
    last_live_t = t_start
    last_snap_t = 0.0
    total_env_steps = 0

    for update in range(1, num_updates + 1):
        if stop_check is not None and stop_check():
            break
        if hasattr(env, "set_curriculum"):
            env.set_curriculum(update / max(1, num_updates))
            if not curriculum_full_armed and bool(getattr(env, "curriculum_ready", True)):
                curriculum_full_armed = True
                best_mean_ret = -float("inf")
                best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
        # Anneal learning rate linearly
        frac = 1.0 - (update - 1.0) / max(1, num_updates)
        cur_lr = float(lr * max(0.15, frac))
        if lr_tensor is not None:
            lr_tensor.fill_(cur_lr)
        else:
            optimizer.param_groups[0]["lr"] = cur_lr

        # Pick opponent snapshot for this rollout (75% self-play, 25% scripted baseline)
        if selfplay and opp_model is not None and opp_pool:
            snap = random.choice(opp_pool)
            opp_model.load_state_dict(snap)
            n_scripted = max(1, num_envs // 4)
        else:
            n_scripted = num_envs

        sum_ep_ret = torch.zeros((), device=device)
        sum_ep_len = torch.zeros((), device=device)
        sum_wins = torch.zeros((), device=device)
        sum_losses = torch.zeros((), device=device)
        sum_off = torch.zeros((), device=device)
        count_done = torch.zeros((), device=device)

        model.eval()
        with torch.no_grad():
            for t in range(rollout_len):
                obs_buf[t] = obs
                action, log_prob, _, value = model.get_action_and_value(obs)
                act_buf[t] = action
                logp_buf[t] = log_prob
                val_buf[t] = value

                if selfplay:
                    opp_obs = env.get_opp_obs()
                    opp_act = env.get_scripted_opp_actions(opp_obs)
                    if opp_model is not None and n_scripted < num_envs:
                        sp_act = opp_model.act_deterministic(opp_obs[n_scripted:])
                        opp_act[n_scripted:] = sp_act
                    next_obs, reward, done, info = env.step(action, opp_actions=opp_act)
                else:
                    next_obs, reward, done, info = env.step(action)

                rew_buf[t] = reward
                done_buf[t] = done.float()

                ep_ret += reward
                ep_len += 1.0

                d_f = done.float()
                sum_ep_ret += (ep_ret * d_f).sum()
                sum_ep_len += (ep_len * d_f).sum()
                count_done += d_f.sum()
                if "win" in info:
                    sum_wins += info["win"].float().sum()
                    sum_losses += info["loss"].float().sum()
                if "off_track" in info:
                    sum_off += info["off_track"].float().sum()
                ep_ret = torch.where(done, zero_ep, ep_ret)
                ep_len = torch.where(done, zero_ep, ep_len)

                obs = next_obs

            next_value = model.get_value(obs)
            last_gae = torch.zeros(num_envs, device=device, dtype=torch.float32)
            for t in reversed(range(rollout_len)):
                if t == rollout_len - 1:
                    next_nonterminal = 1.0 - done_buf[t]
                    next_val = next_value
                else:
                    next_nonterminal = 1.0 - done_buf[t]
                    next_val = val_buf[t + 1]
                delta = rew_buf[t] + gamma * next_val * next_nonterminal - val_buf[t]
                last_gae = delta + gamma * gae_lambda * next_nonterminal * last_gae
                adv_buf[t] = last_gae
            ret_buf.copy_(adv_buf + val_buf)

        b_adv.sub_(b_adv.mean()).div_(b_adv.std() + 1e-8)

        model.train()
        total_env_steps += steps_per_update

        pg_sum.zero_()
        v_sum.zero_()
        ent_sum.zero_()

        if use_cuda_graph and update >= 2:
            if ppo_graph is None:
                torch.cuda.synchronize()
                try:
                    ppo_graph = torch.cuda.CUDAGraph()
                    with torch.cuda.graph(ppo_graph):
                        _run_ppo_epoch()
                except RuntimeError:
                    ppo_graph = None
                    use_cuda_graph = False
            if ppo_graph is not None:
                for _ in range(num_epochs):
                    ppo_graph.replay()
            else:
                for _ in range(num_epochs):
                    _run_ppo_epoch()
        else:
            for _ in range(num_epochs):
                _run_ppo_epoch()

        # Refresh self-play pool periodically
        if selfplay and update % 10 == 0:
            opp_pool.append({k: v.detach().clone() for k, v in model.state_dict().items()})
            if len(opp_pool) > 8:
                opp_pool.pop(0)

        # Single coalesced GPU->CPU scalar read per update
        stats_cpu = torch.stack([
            count_done,
            sum_ep_ret,
            sum_ep_len,
            ep_ret.mean(),
            ep_len.mean(),
            pg_sum,
            v_sum,
            ent_sum,
            sum_wins,
            sum_losses,
            sum_off,
        ]).cpu().tolist()
        (
            done_n,
            sum_ret_v,
            sum_len_v,
            cur_ret_v,
            cur_len_v,
            pg_sum_v,
            v_sum_v,
            ent_sum_v,
            sum_wins_v,
            sum_losses_v,
            sum_off_v,
        ) = stats_cpu

        mean_ret = (sum_ret_v / done_n) if done_n > 0 else cur_ret_v
        mean_len = (sum_len_v / done_n) if done_n > 0 else cur_len_v

        new_best = False
        if (done_n > 0 or update >= max(4, num_updates // 4)) and mean_ret > best_mean_ret:
            best_mean_ret = mean_ret
            best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
            new_best = True

        elapsed = max(1e-6, time.perf_counter() - t_start)
        fps = total_env_steps / elapsed

        last_metrics = {
            "update": update,
            "num_updates": num_updates,
            "steps": total_env_steps,
            "fps": fps,
            "lr": cur_lr,
            "pg_loss": pg_sum_v / max(1, mb_count),
            "v_loss": v_sum_v / max(1, mb_count),
            "entropy": ent_sum_v / max(1, mb_count),
            "mean_ep_return": mean_ret,
            "best_mean_ep_return": best_mean_ret if best_mean_ret > -float("inf") else mean_ret,
            "mean_ep_len": mean_len,
            "done_episodes": int(done_n),
            "win_rate": (sum_wins_v / max(1.0, done_n)) if selfplay and done_n > 0 else None,
            "loss_rate": (sum_losses_v / max(1.0, done_n)) if selfplay and done_n > 0 else None,
            "off_track_rate": (sum_off_v / done_n) if (not selfplay) and done_n > 0 else (0.0 if not selfplay else None),
            "actor_params": count_actor_params(model.actor_net),
        }
        history.append(last_metrics)

        now_t = time.perf_counter()
        if snapshot_callback is not None and hasattr(env, "get_render_snapshot") and (
            update == 1 or update == num_updates or (now_t - last_snap_t) >= snapshot_interval_s
        ):
            last_snap_t = now_t
            snap = env.get_render_snapshot(k=4)
            try:
                snap["nn"] = _extract_nn_snapshot(model, obs[0:1], env_name, target, update)
            except Exception:
                pass
            snapshot_callback(snap)

        if live_export_callback is not None and (
            update == 1 or (now_t - last_live_t) >= live_export_interval_s or update == num_updates
        ):
            last_live_t = now_t
            src_state = best_state if best_mean_ret > -float("inf") else model.state_dict()
            live_ckpt = {
                "env_name": env_name,
                "target": target,
                "obs_dim": env.obs_dim,
                "act_dim": env.act_dim,
                "dt": env.dt,
                "vmax": float(getattr(getattr(env, "sim", None), "max_speed", 0.90)),
                "actor_hidden": list(model.actor_hidden),
                "critic_hidden": list(model.critic_hidden),
                "sensors_cfg": dict(getattr(env, "sensors_cfg", {}) or {}),
                "challenges_cfg": dict(getattr(env, "challenges_cfg", {}) or {}),
                "model_state": {k: v.detach().cpu() for k, v in src_state.items()},
                "metrics": last_metrics,
                "best_mean_ep_return": best_mean_ret if best_mean_ret > -float("inf") else mean_ret,
            }
            live_export_callback(live_ckpt, mean_ret, update)

        if log_callback is not None and (
            log_every_update or update == 1 or update == num_updates or update % max(1, num_updates // 10) == 0
        ):
            log_callback(last_metrics)

    # Restore best policy if we collected completed episodes
    if best_mean_ret > -float("inf"):
        model.load_state_dict(best_state)

    return {
        "env_name": env_name,
        "target": target,
        "obs_dim": env.obs_dim,
        "act_dim": env.act_dim,
        "dt": env.dt,
        "vmax": float(getattr(getattr(env, "sim", None), "max_speed", 0.90)),  # velocidade usada no treino (vai para o .ino)
        "misto_opts": dict(getattr(env, "misto_opts", {}) or {}),
        "actor_hidden": list(model.actor_hidden),
        "critic_hidden": list(model.critic_hidden),
        "sensors_cfg": dict(getattr(env, "sensors_cfg", {}) or {}),
        "challenges_cfg": dict(getattr(env, "challenges_cfg", {}) or {}),
        "actor_params": count_actor_params(model.actor_net),
        "model_state": {k: v.cpu() for k, v in model.state_dict().items()},
        "metrics": last_metrics,
        "history": history,
        "best_mean_ep_return": best_mean_ret if best_mean_ret > -float("inf") else last_metrics.get("mean_ep_return", 0.0),
    }
