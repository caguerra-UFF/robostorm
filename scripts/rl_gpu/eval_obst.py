"""Deterministic obstacle & line evaluation script for RoboStorm GPU RL checkpoints."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import torch


def evaluate_checkpoint(
    ckpt_path: Path,
    num_envs: int = 4096,
    seconds: float = 30.0,
    code_dir: Path | None = None,
    seed: int = 123,
    custom_maps: list | None = None,
    custom_frac: float = 0.0,
    line_curve90: bool | None = None,
) -> dict:
    """Load checkpoint and evaluate deterministically in LineFollowerEnv."""
    rl_dir = code_dir.resolve() if code_dir is not None else Path(__file__).resolve().parent
    if str(rl_dir) not in sys.path:
        sys.path.insert(0, str(rl_dir))

    from env_line import LineFollowerEnv
    from ppo import ActorCritic

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    torch.manual_seed(seed)
    if device.type == "cuda":
        torch.cuda.manual_seed_all(seed)

    ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
    dt = float(ckpt.get("dt", 0.025))
    max_steps = max(1, int(round(float(seconds) / dt)))
    env_name = str(ckpt.get("env_name", "line"))
    challenges = dict(ckpt.get("challenges_cfg") or {})
    if line_curve90 is not None:
        if env_name != "line":
            raise ValueError("A opção --line-curve90 só vale para segue-linha")
        challenges["curva90"] = line_curve90
    sensors = dict(ckpt.get("sensors_cfg") or {})

    def make_env(us_memory: bool, long_memory: bool = False) -> LineFollowerEnv:
        return LineFollowerEnv(
            num_envs=int(num_envs),
            device=device,
            dt=dt,
            max_steps=max_steps,
            challenges=challenges,
            sensors=sensors,
            curriculum=False,
            mode_preset=env_name,
            us_memory=us_memory,
            long_memory=long_memory,
            custom_maps=custom_maps,
            custom_frac=custom_frac,
        )

    env = make_env(True)
    if env.obs_dim != int(ckpt["obs_dim"]):
        env = make_env(True, True)  # memoria longa (experimental)
    if env.obs_dim != int(ckpt["obs_dim"]):
        env = make_env(False)  # checkpoint antigo, sem pilha de quadros
    model = ActorCritic(
        obs_dim=int(ckpt["obs_dim"]),
        act_dim=int(ckpt.get("act_dim", 2)),
        actor_hidden=ckpt["actor_hidden"],
        critic_hidden=ckpt["critic_hidden"],
    ).to(device)
    model.load_state_dict(ckpt["model_state"])
    model.eval()

    obs = env.reset()
    tot_done = 0
    fail_obst = 0
    fail_other = 0
    timeouts = 0
    obs_encountered = 0
    obs_cleared = 0
    seen_obs = torch.zeros((env.num_envs, env.k_obs), device=device, dtype=torch.bool)
    cleared_obs = torch.zeros((env.num_envs, env.k_obs), device=device, dtype=torch.bool)
    ep_ret_acc = torch.zeros(env.num_envs, device=device, dtype=torch.float32)
    sum_ret = 0.0

    for _ in range(max_steps + 5):
        with torch.no_grad():
            action = model.act_deterministic(obs)
        near_sq = (env.sim.x.unsqueeze(1) - env.obs_x) ** 2 + (env.sim.y.unsqueeze(1) - env.obs_y) ** 2
        near = torch.sqrt(torch.clamp(near_sq.min(dim=1).values, min=0.0))
        new_seen = env.env_has_obst.unsqueeze(1) & (near_sq < (0.45 ** 2)) & (~seen_obs)
        obs_encountered += int(new_seen.sum().item())
        seen_obs |= new_seen

        obs, reward, done, info = env.step(action)
        ep_ret_acc += reward

        new_clr = (~done.unsqueeze(1)) & env.obs_cleared & (~cleared_obs)
        obs_cleared += int(new_clr.sum().item())
        cleared_obs |= new_clr

        if torch.any(done):
            tot_done += int(done.sum().item())
            ot = info["off_track"]
            fail_obst += int((done & ot & (near < 0.20)).sum().item())
            fail_other += int((done & ot & (near >= 0.20)).sum().item())
            timeouts += int((done & info["timeout"] & (~ot)).sum().item())
            sum_ret += float(ep_ret_acc[done].sum().item())
            ep_ret_acc[done] = 0.0
            seen_obs[done] = False
            cleared_obs[done] = False

    mean_ret = (sum_ret / tot_done) if tot_done > 0 else float(ep_ret_acc.mean().item())
    clear_pct = (100.0 * obs_cleared / obs_encountered) if obs_encountered > 0 else 0.0
    obst_fail_pct = (100.0 * fail_obst / tot_done) if tot_done > 0 else 0.0
    return {
        "ckpt": str(ckpt_path),
        "tot_done": tot_done,
        "fail_obst": fail_obst,
        "fail_other": fail_other,
        "timeouts": timeouts,
        "obst_fail_pct": obst_fail_pct,
        "obs_cleared": obs_cleared,
        "obs_encountered": obs_encountered,
        "clear_pct": clear_pct,
        "mean_ret": mean_ret,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate RL GPU checkpoint on obstacle tracks.")
    parser.add_argument("--ckpt", required=True, help="Path to .pt checkpoint")
    parser.add_argument("--envs", type=int, default=4096)
    parser.add_argument("--seconds", type=float, default=30.0)
    parser.add_argument("--code-dir", type=str, default=None, help="Optional directory containing env_line.py/ppo.py")
    parser.add_argument("--seed", type=int, default=123)
    parser.add_argument("--line-curve90", type=int, choices=(0, 1), help="Fixar curvas de 90 graus independentemente do treino")
    args = parser.parse_args()

    res = evaluate_checkpoint(
        ckpt_path=Path(args.ckpt),
        num_envs=args.envs,
        seconds=args.seconds,
        code_dir=Path(args.code_dir) if args.code_dir else None,
        seed=args.seed,
        line_curve90=None if args.line_curve90 is None else bool(args.line_curve90),
    )
    print(
        f"EVAL ckpt={res['ckpt']} | done={res['tot_done']} | "
        f"fail_obst(<20cm)={res['fail_obst']} ({res['obst_fail_pct']:.1f}%) | "
        f"fail_other={res['fail_other']} | timeouts={res['timeouts']} | "
        f"cleared={res['obs_cleared']}/{res['obs_encountered']} ({res['clear_pct']:.1f}%) | "
        f"eval_ret={res['mean_ret']:.1f}"
    )


if __name__ == "__main__":
    main()
