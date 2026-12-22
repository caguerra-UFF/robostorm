"""Vectorized GPU environment for Mini-Sumo with self-play support."""

from __future__ import annotations

import math
from typing import Optional

import torch

from sim_core import DiffDriveSim, ray_circle_distance, wrap_angle


class SumoEnv:
    """Batched 2D Mini-Sumo ring environment (agent vs. scripted/self-play opponent).

    Dohyo: circle of radius ``0.385 m`` (77 cm), white border ring at ``r >= 0.360 m``.
    Robots: radius ``0.065 m`` (13 cm), differential drive.

    Observation (dim = 9):
      - [0..1]: front-left & front-right edge IR sensors (1.0 on white border, 0.0 inside)
      - [2..4]: 3 front distance rays (left +25 deg, center 0 deg, right -25 deg),
                normalized closeness in [0, 1] (1.0 = very close, 0.0 = max range/unseen)
      - [5..6]: previous normalized motor commands (u_l, u_r) in [-1, 1]
      - [7]: normalized time since opponent last detected in [0, 1]
      - [8]: contact flag (1.0 when colliding with opponent)

    Action (dim = 2):
      - (u_l, u_r) in [-1, 1]
    """

    obs_dim = 9
    act_dim = 2

    DOHYO_RADIUS = 1.116
    BORDER_INNER_RADIUS = 1.008
    ROBOT_RADIUS = 0.085
    MAX_RAY_RANGE = 1.60

    def __init__(
        self,
        num_envs: int,
        device: torch.device,
        dt: float = 0.02,
        randomize: bool = True,
        max_steps: int = 750,
    ) -> None:
        self.num_envs = int(num_envs)
        self.device = device
        self.dt = float(dt)
        self.randomize = bool(randomize)
        self.max_steps = int(max_steps)

        self.agent = DiffDriveSim(
            num_envs=self.num_envs,
            device=device,
            dt=self.dt,
            wheelbase=0.153,
            max_speed=0.72,
            randomize=self.randomize,
        )
        self.opp = DiffDriveSim(
            num_envs=self.num_envs,
            device=device,
            dt=self.dt,
            wheelbase=0.153,
            max_speed=0.72,
            randomize=self.randomize,
        )

        # Edge IR sensors on front corners matching robo-sim.js (22, +-12 px = 0.099, +-0.054 m)
        self.edge_lx = torch.tensor([[0.099, 0.099]], device=device, dtype=torch.float32)
        self.edge_ly = torch.tensor([[0.054, -0.054]], device=device, dtype=torch.float32)

        # 3 HC-SR04 beams (+25 deg left, 0, -25 deg right) with 3-subray cone (-8, 0, +8 deg)
        deg25 = math.radians(25.0)
        self.ray_angles = torch.tensor([deg25, 0.0, -deg25], device=device, dtype=torch.float32)
        self.cone_offsets = torch.tensor([-8.0 * math.pi / 180.0, 0.0, 8.0 * math.pi / 180.0], device=device, dtype=torch.float32)
        self.ray_ox_local = torch.full((1, 3), 0.108, device=device, dtype=torch.float32)
        self.ray_oy_local = torch.tensor([[0.063, 0.0, -0.063]], device=device, dtype=torch.float32)

        self.prev_u_agent = torch.zeros((self.num_envs, 2), device=device, dtype=torch.float32)
        self.prev_u_opp = torch.zeros((self.num_envs, 2), device=device, dtype=torch.float32)
        self.unseen_agent = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.unseen_opp = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.contact = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)

        self.reset()

    def reset(self) -> torch.Tensor:
        mask = torch.ones(self.num_envs, device=self.device, dtype=torch.bool)
        self._reset_mask(mask)
        return self.get_obs(self.agent, self.opp, self.prev_u_agent, self.unseen_agent)

    def _reset_mask(self, mask: torch.Tensor) -> None:
        n = int(mask.sum().item())
        if n == 0:
            return

        # Random initial ring placement (opposite halves, scaled to 2.23m arena)
        base_ang = torch.empty(n, device=self.device).uniform_(0.0, 2.0 * math.pi)
        r_a = torch.empty(n, device=self.device).uniform_(0.30, 0.68)
        r_o = torch.empty(n, device=self.device).uniform_(0.30, 0.68)

        ax0 = self.agent.x.clone()
        ay0 = self.agent.y.clone()
        ath0 = self.agent.theta.clone()
        ox0 = self.opp.x.clone()
        oy0 = self.opp.y.clone()
        oth0 = self.opp.theta.clone()

        ax0[mask] = r_a * torch.cos(base_ang)
        ay0[mask] = r_a * torch.sin(base_ang)
        ox0[mask] = r_o * torch.cos(base_ang + math.pi)
        oy0[mask] = r_o * torch.sin(base_ang + math.pi)

        if self.randomize:
            ath0[mask] = wrap_angle(base_ang + math.pi + torch.empty(n, device=self.device).uniform_(-1.4, 1.4))
            oth0[mask] = wrap_angle(base_ang + torch.empty(n, device=self.device).uniform_(-1.4, 1.4))
        else:
            ath0[mask] = wrap_angle(base_ang + math.pi)
            oth0[mask] = wrap_angle(base_ang)

        self.agent.reset_mask(mask, ax0, ay0, ath0)
        self.opp.reset_mask(mask, ox0, oy0, oth0)
        self.prev_u_agent[mask] = 0.0
        self.prev_u_opp[mask] = 0.0
        self.unseen_agent[mask] = 0.5
        self.unseen_opp[mask] = 0.5
        self.contact[mask] = 0.0
        self.steps[mask] = 0

    def get_obs(
        self,
        ego: DiffDriveSim,
        target: DiffDriveSim,
        prev_u: torch.Tensor,
        unseen_timer: torch.Tensor,
    ) -> torch.Tensor:
        """Compute 9-dim observation for ``ego`` observing ``target``."""
        # 1. Edge IR sensors
        ex, ey = ego.local_to_world(
            self.edge_lx.expand(self.num_envs, 2),
            self.edge_ly.expand(self.num_envs, 2),
        )
        er = torch.sqrt(ex * ex + ey * ey)
        edge = torch.sigmoid((er - self.BORDER_INNER_RADIUS) * 80.0)
        if self.randomize:
            edge = torch.clamp(edge + torch.randn_like(edge) * 0.03, 0.0, 1.0)

        # 2. Three front HC-SR04 cones (3 sub-rays each) against opponent circle
        ox, oy = ego.local_to_world(
            self.ray_ox_local.expand(self.num_envs, 3),
            self.ray_oy_local.expand(self.num_envs, 3),
        )
        base_ang = ego.theta.unsqueeze(1) + self.ray_angles.unsqueeze(0)  # (N, 3)
        sub_ang = (base_ang.unsqueeze(2) + self.cone_offsets.view(1, 1, 3)).reshape(self.num_envs, 9)
        ox9 = ox.unsqueeze(2).expand(-1, -1, 3).reshape(self.num_envs, 9)
        oy9 = oy.unsqueeze(2).expand(-1, -1, 3).reshape(self.num_envs, 9)
        dx = torch.cos(sub_ang)
        dy = torch.sin(sub_ang)

        sub_dist = ray_circle_distance(
            ox9, oy9, dx, dy,
            target.x.unsqueeze(1), target.y.unsqueeze(1),
            self.ROBOT_RADIUS,
            self.MAX_RAY_RANGE,
        )
        dist = sub_dist.view(self.num_envs, 3, 3).min(dim=2).values
        if self.randomize:
            dist = torch.clamp(dist + torch.randn_like(dist) * 0.015, 0.0, self.MAX_RAY_RANGE)

        closeness = 1.0 - dist / self.MAX_RAY_RANGE
        unseen_norm = torch.clamp(unseen_timer / 2.0, 0.0, 1.0).unsqueeze(1)

        return torch.cat([edge, closeness, prev_u, unseen_norm, self.contact.unsqueeze(1)], dim=-1)

    def get_opp_obs(self) -> torch.Tensor:
        return self.get_obs(self.opp, self.agent, self.prev_u_opp, self.unseen_opp)

    def get_scripted_opp_actions(self, opp_obs: torch.Tensor) -> torch.Tensor:
        """Simple reactive sumo baseline controller (edge avoid + seek + ram)."""
        edge_l = opp_obs[:, 0]
        edge_r = opp_obs[:, 1]
        c_l = opp_obs[:, 2]
        c_c = opp_obs[:, 3]
        c_r = opp_obs[:, 4]

        # Default: spin search
        u_l = torch.full((self.num_envs,), 0.45, device=self.device)
        u_r = torch.full((self.num_envs,), -0.45, device=self.device)

        # Target seen: steer & ram
        seen_c = c_c > 0.12
        seen_l = (c_l > 0.12) & (c_l > c_r)
        seen_r = (c_r > 0.12) & (c_r >= c_l)

        u_l = torch.where(seen_l, torch.full_like(u_l, 0.45), u_l)
        u_r = torch.where(seen_l, torch.full_like(u_r, 0.95), u_r)

        u_l = torch.where(seen_r, torch.full_like(u_l, 0.95), u_l)
        u_r = torch.where(seen_r, torch.full_like(u_r, 0.45), u_r)

        u_l = torch.where(seen_c, torch.full_like(u_l, 1.0), u_l)
        u_r = torch.where(seen_c, torch.full_like(u_r, 1.0), u_r)

        # Edge avoidance overrides attack
        on_edge_l = edge_l > 0.55
        on_edge_r = edge_r > 0.55
        u_l = torch.where(on_edge_l, torch.full_like(u_l, -0.55), u_l)
        u_r = torch.where(on_edge_l, torch.full_like(u_r, -0.95), u_r)
        u_l = torch.where(on_edge_r & (~on_edge_l), torch.full_like(u_l, -0.95), u_l)
        u_r = torch.where(on_edge_r & (~on_edge_l), torch.full_like(u_r, -0.55), u_r)

        return torch.stack([u_l, u_r], dim=-1)

    def _resolve_collisions(self) -> None:
        dx = self.opp.x - self.agent.x
        dy = self.opp.y - self.agent.y
        dist = torch.sqrt(dx * dx + dy * dy + 1e-8)
        min_d = 2.0 * self.ROBOT_RADIUS
        colliding = dist < min_d
        self.contact = colliding.float()

        if not torch.any(colliding):
            return

        nx = dx / dist
        ny = dy / dist
        overlap = torch.clamp(min_d - dist, min=0.0)

        # Forward velocity projection along collision normal
        va_fwd = 0.5 * (self.agent.v_l + self.agent.v_r)
        vo_fwd = 0.5 * (self.opp.v_l + self.opp.v_r)
        push_a = va_fwd * (torch.cos(self.agent.theta) * nx + torch.sin(self.agent.theta) * ny)
        push_o = vo_fwd * (torch.cos(self.opp.theta) * (-nx) + torch.sin(self.opp.theta) * (-ny))

        # Relative push advantage shifts separation ratio
        adv = torch.tanh((push_a - push_o) * 1.5)  # [-1, 1]
        sep_a = 0.5 - 0.25 * adv
        sep_o = 0.5 + 0.25 * adv

        self.agent.x = torch.where(colliding, self.agent.x - nx * overlap * sep_a, self.agent.x)
        self.agent.y = torch.where(colliding, self.agent.y - ny * overlap * sep_a, self.agent.y)
        self.opp.x = torch.where(colliding, self.opp.x + nx * overlap * sep_o, self.opp.x)
        self.opp.y = torch.where(colliding, self.opp.y + ny * overlap * sep_o, self.opp.y)

        # Momentum damping on impact + symmetric push displacement + oblique deflection
        push_step = (push_a - push_o) * self.dt * 0.85
        self.agent.x = torch.where(colliding, self.agent.x + nx * push_step, self.agent.x)
        self.agent.y = torch.where(colliding, self.agent.y + ny * push_step, self.agent.y)
        self.opp.x = torch.where(colliding, self.opp.x + nx * push_step, self.opp.x)
        self.opp.y = torch.where(colliding, self.opp.y + ny * push_step, self.opp.y)

        # Symmetric angular deflection when struck off-axis/flank
        side_o = torch.cos(self.opp.theta) * ny - torch.sin(self.opp.theta) * nx
        side_a = torch.cos(self.agent.theta) * (-ny) - torch.sin(self.agent.theta) * (-nx)
        dth_o = torch.clamp(push_a, min=0.0) * side_o * self.dt * 2.5
        dth_a = torch.clamp(push_o, min=0.0) * side_a * self.dt * 2.5
        self.opp.theta = torch.where(colliding, wrap_angle(self.opp.theta + dth_o), self.opp.theta)
        self.agent.theta = torch.where(colliding, wrap_angle(self.agent.theta + dth_a), self.agent.theta)

        # Slight wheel speed damping for the robot losing the push exchange
        a_losing = colliding & (push_a < push_o)
        o_losing = colliding & (push_o < push_a)
        self.agent.v_l = torch.where(a_losing, self.agent.v_l * 0.85, self.agent.v_l)
        self.agent.v_r = torch.where(a_losing, self.agent.v_r * 0.85, self.agent.v_r)
        self.opp.v_l = torch.where(o_losing, self.opp.v_l * 0.85, self.opp.v_l)
        self.opp.v_r = torch.where(o_losing, self.opp.v_r * 0.85, self.opp.v_r)

    def step(
        self,
        actions: torch.Tensor,
        opp_actions: Optional[torch.Tensor] = None,
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, dict]:
        actions = torch.clamp(actions, -1.0, 1.0)
        if opp_actions is None:
            opp_obs_cur = self.get_opp_obs()
            opp_actions = self.get_scripted_opp_actions(opp_obs_cur)
        else:
            opp_actions = torch.clamp(opp_actions, -1.0, 1.0)

        prev_dist_ao = torch.sqrt((self.opp.x - self.agent.x) ** 2 + (self.opp.y - self.agent.y) ** 2 + 1e-8)
        prev_r_opp = torch.sqrt(self.opp.x ** 2 + self.opp.y ** 2)

        self.agent.step(actions[:, 0], actions[:, 1], slip_std=0.03)
        self.opp.step(opp_actions[:, 0], opp_actions[:, 1], slip_std=0.03)
        self._resolve_collisions()
        self.steps += 1

        self.prev_u_agent = actions.detach()
        self.prev_u_opp = opp_actions.detach()

        obs_a = self.get_obs(self.agent, self.opp, self.prev_u_agent, self.unseen_agent)
        obs_o = self.get_opp_obs()

        # Update unseen timers from ray closeness
        saw_a = obs_a[:, 2:5].max(dim=1).values > 0.08
        saw_o = obs_o[:, 2:5].max(dim=1).values > 0.08
        self.unseen_agent = torch.where(saw_a, torch.zeros_like(self.unseen_agent), self.unseen_agent + self.dt)
        self.unseen_opp = torch.where(saw_o, torch.zeros_like(self.unseen_opp), self.unseen_opp + self.dt)

        r_agent = torch.sqrt(self.agent.x ** 2 + self.agent.y ** 2)
        r_opp = torch.sqrt(self.opp.x ** 2 + self.opp.y ** 2)
        dist_ao = torch.sqrt((self.opp.x - self.agent.x) ** 2 + (self.opp.y - self.agent.y) ** 2 + 1e-8)

        agent_out = r_agent > self.DOHYO_RADIUS
        opp_out = r_opp > self.DOHYO_RADIUS
        timeout = self.steps >= self.max_steps
        done = agent_out | opp_out | timeout

        win = opp_out & (~agent_out)
        loss = agent_out & (~opp_out)

        approach = prev_dist_ao - dist_ao
        push_out = (r_opp - prev_r_opp) * self.contact
        near_own_border = torch.clamp((r_agent - (self.BORDER_INNER_RADIUS - 0.05)) / 0.12, min=0.0, max=1.0)

        reward = (
            torch.where(win, torch.full_like(r_agent, 25.0), torch.zeros_like(r_agent))
            - torch.where(loss, torch.full_like(r_agent, 25.0), torch.zeros_like(r_agent))
            + 0.6 * approach
            + 6.0 * push_out
            - 0.08 * near_own_border
            - 0.025
        )

        info = {
            "win": win,
            "loss": loss,
            "timeout": timeout & (~win) & (~loss),
        }

        if torch.any(done):
            self._reset_mask(done)
            obs_a = self.get_obs(self.agent, self.opp, self.prev_u_agent, self.unseen_agent)

        return obs_a, reward, done, info

    def get_render_snapshot(self, k: int = 4) -> dict:
        """Return lightweight CPU snapshot of the first ``k`` dohyos for visualization."""
        m = min(int(k), self.num_envs)
        with torch.no_grad():
            ax = self.agent.x[:m].detach().cpu().tolist()
            ay = self.agent.y[:m].detach().cpu().tolist()
            at = self.agent.theta[:m].detach().cpu().tolist()
            ox = self.opp.x[:m].detach().cpu().tolist()
            oy = self.opp.y[:m].detach().cpu().tolist()
            ot = self.opp.theta[:m].detach().cpu().tolist()
            ct = self.contact[:m].detach().cpu().tolist()
        arenas = []
        for i in range(m):
            arenas.append({
                "ax": round(ax[i], 3),
                "ay": round(ay[i], 3),
                "at": round(at[i], 3),
                "ox": round(ox[i], 3),
                "oy": round(oy[i], 3),
                "ot": round(ot[i], 3),
                "contact": bool(ct[i] > 0.5),
            })
        return {
            "env": "sumo",
            "dohyo_r": self.DOHYO_RADIUS,
            "border_r": self.BORDER_INNER_RADIUS,
            "robot_r": self.ROBOT_RADIUS,
            "arenas": arenas,
        }
