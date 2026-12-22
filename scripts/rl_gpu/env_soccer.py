"""Vectorized GPU environment for Robot Soccer (Futebol 1x1 / 2x2) training."""

from __future__ import annotations

import math

import torch

from sim_core import DiffDriveSim, ray_circle_distance, wrap_angle


class SoccerEnv:
    """Batched 2D 1v1 robot soccer on PyTorch GPU.

    Field: ``1.80 m x 1.20 m`` centered at ``(0, 0)``, enemy goal at ``x = +0.90``,
    own goal at ``x = -0.90``, goal half-width ``0.24 m``.

    Observation (dim = 10):
      - [0]: ball proximity in [0, 1] (1.0 = touching ball)
      - [1..2]: sin(ball_rel_angle), cos(ball_rel_angle)
      - [3..4]: sin(enemy_goal_rel_angle), cos(enemy_goal_rel_angle)
      - [5..7]: 3x ultrasonic proximity (+25 deg, 0 deg, -25 deg) to opponent/walls [0, 1]
      - [8..9]: previous normalized motor commands (u_l, u_r) in [-1, 1]

    Action (dim = 2):
      - (u_l, u_r) in [-1, 1]
    """

    obs_dim = 10
    act_dim = 2

    def __init__(
        self,
        num_envs: int,
        device: torch.device,
        dt: float = 0.025,
        randomize: bool = True,
        max_steps: int = 800,
        curriculum: bool = True,
    ) -> None:
        self.num_envs = int(num_envs)
        self.device = device
        self.dt = float(dt)
        self.randomize = bool(randomize)
        self.max_steps = int(max_steps)
        self.curriculum = bool(curriculum)
        self.curriculum_ready = not self.curriculum
        self.opp_speed_scale = 0.15 if self.curriculum else 0.50

        self.sensors_cfg: dict[str, bool] = {"ultrassom": True, "gyro": True, "bumper": False, "verde": False}
        self.challenges_cfg: dict[str, bool] = {}

        # Match robo-sim.js 828x516 px field @ 0.45 cm/px -> 3.726 x 2.322 m
        self.half_w = 1.865
        self.half_h = 1.16
        self.goal_half_y = 0.36
        self.robot_radius = 0.085
        self.ball_radius = 0.05

        self.agent = DiffDriveSim(
            num_envs=self.num_envs,
            device=device,
            dt=self.dt,
            wheelbase=0.153,
            max_speed=0.75,
            randomize=self.randomize,
        )
        self.opp = DiffDriveSim(
            num_envs=self.num_envs,
            device=device,
            dt=self.dt,
            wheelbase=0.153,
            max_speed=0.65,
            randomize=self.randomize,
        )

        self.us_angles = torch.tensor([40.0 * math.pi / 180.0, 0.0, -40.0 * math.pi / 180.0], device=device)
        self.us_cone_offsets = torch.tensor([-12.0 * math.pi / 180.0, 0.0, 12.0 * math.pi / 180.0], device=device)
        self.us_max_range = 1.60

        self.ball_x = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.ball_y = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.ball_vx = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.ball_vy = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.prev_u = torch.zeros((self.num_envs, 2), device=device, dtype=torch.float32)
        self.steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)

        self.reset()

    def set_curriculum(self, progress: float) -> None:
        if not self.curriculum:
            self.opp_speed_scale = 0.50
            self.curriculum_ready = True
            return
        p = max(0.0, min(1.0, float(progress) / 0.40))
        self.opp_speed_scale = 0.15 + 0.40 * p
        self.curriculum_ready = float(progress) >= 0.40

    def reset(self) -> torch.Tensor:
        mask = torch.ones(self.num_envs, device=self.device, dtype=torch.bool)
        self._reset_mask(mask)
        return self._get_obs()

    def _reset_mask(self, mask: torch.Tensor) -> None:
        if not torch.any(mask):
            return
        n = int(mask.sum().item())
        ax0 = self.agent.x.clone()
        ay0 = self.agent.y.clone()
        at0 = self.agent.theta.clone()
        ox0 = self.opp.x.clone()
        oy0 = self.opp.y.clone()
        ot0 = self.opp.theta.clone()

        ax0[mask] = -0.75 + (torch.empty(n, device=self.device).uniform_(-0.25, 0.25) if self.randomize else 0.0)
        ay0[mask] = torch.empty(n, device=self.device).uniform_(-0.40, 0.40) if self.randomize else 0.0
        at0[mask] = torch.empty(n, device=self.device).uniform_(-0.45, 0.45) if self.randomize else 0.0

        ox0[mask] = 1.05 + (torch.empty(n, device=self.device).uniform_(-0.20, 0.20) if self.randomize else 0.0)
        oy0[mask] = torch.empty(n, device=self.device).uniform_(-0.45, 0.45) if self.randomize else 0.0
        ot0[mask] = math.pi + (torch.empty(n, device=self.device).uniform_(-0.4, 0.4) if self.randomize else 0.0)

        self.agent.reset_mask(mask, ax0, ay0, at0)
        self.opp.reset_mask(mask, ox0, oy0, ot0)

        self.ball_x[mask] = -0.15 + (torch.empty(n, device=self.device).uniform_(-0.28, 0.28) if self.randomize else 0.0)
        self.ball_y[mask] = torch.empty(n, device=self.device).uniform_(-0.32, 0.32) if self.randomize else 0.0
        self.ball_vx[mask] = 0.0
        self.ball_vy[mask] = 0.0
        self.prev_u[mask] = 0.0
        self.steps[mask] = 0

    def _compute_us_prox(self) -> tuple[torch.Tensor, torch.Tensor]:
        """Return (ball_prox, high_prox) using low (4 cm) vs high (9 cm) HC-SR04 differential."""
        base_ang = self.agent.theta.unsqueeze(1) + self.us_angles.unsqueeze(0)  # (N, 3)
        sub_ang = (base_ang.unsqueeze(2) + self.us_cone_offsets.view(1, 1, 3)).reshape(self.num_envs, 9)
        ray_dx = torch.cos(sub_ang)
        ray_dy = torch.sin(sub_ang)
        rox = (self.agent.x + 0.108 * torch.cos(self.agent.theta)).unsqueeze(1).expand(-1, 9)
        roy = (self.agent.y + 0.108 * torch.sin(self.agent.theta)).unsqueeze(1).expand(-1, 9)

        inf = torch.full_like(ray_dx, self.us_max_range)
        tx_pos = torch.where(ray_dx > 1e-4, (self.half_w - rox) / torch.clamp(ray_dx, min=1e-4), inf)
        tx_neg = torch.where(ray_dx < -1e-4, (-self.half_w - rox) / torch.clamp(ray_dx, max=-1e-4), inf)
        ty_pos = torch.where(ray_dy > 1e-4, (self.half_h - roy) / torch.clamp(ray_dy, min=1e-4), inf)
        ty_neg = torch.where(ray_dy < -1e-4, (-self.half_h - roy) / torch.clamp(ray_dy, max=-1e-4), inf)
        d_wall = torch.clamp(torch.minimum(torch.minimum(tx_pos, tx_neg), torch.minimum(ty_pos, ty_neg)), 0.0, self.us_max_range)

        d_opp = ray_circle_distance(
            rox, ray_oy=roy, ray_dx=ray_dx, ray_dy=ray_dy,
            cx=self.opp.x.unsqueeze(1), cy=self.opp.y.unsqueeze(1),
            radius=self.robot_radius, max_range=self.us_max_range,
        )
        d_ball = ray_circle_distance(
            rox, ray_oy=roy, ray_dx=ray_dx, ray_dy=ray_dy,
            cx=self.ball_x.unsqueeze(1), cy=self.ball_y.unsqueeze(1),
            radius=self.ball_radius, max_range=self.us_max_range,
        )
        d_high = torch.minimum(d_wall, d_opp).view(self.num_envs, 3, 3).min(dim=2).values
        d_low = torch.minimum(torch.minimum(d_wall, d_opp), d_ball).view(self.num_envs, 3, 3).min(dim=2).values
        prox_high = torch.clamp(1.0 - d_high / self.us_max_range, 0.0, 1.0)
        prox_low = torch.clamp(1.0 - d_low / self.us_max_range, 0.0, 1.0)
        ball_seen = d_low < (d_high - 0.02)
        ball_prox = torch.where(ball_seen, prox_low, torch.zeros_like(prox_low))
        return ball_prox, prox_high

    def _get_obs(self) -> torch.Tensor:
        # Match 10-dim vector: [max_ball, bE-bD, bC, sin(-theta), cos(-theta), hE, hC, hD, prevL, prevR]
        ball_prox, high_prox = self._compute_us_prox()
        b_e = ball_prox[:, 0]
        b_c = ball_prox[:, 1]
        b_d = ball_prox[:, 2]
        max_ball = ball_prox.max(dim=1).values
        rel_g = wrap_angle(-self.agent.theta)

        return torch.cat([
            max_ball.unsqueeze(1),
            (b_e - b_d).unsqueeze(1),
            b_c.unsqueeze(1),
            torch.sin(rel_g).unsqueeze(1),
            torch.cos(rel_g).unsqueeze(1),
            high_prox,
            self.prev_u,
        ], dim=-1)

    def _scripted_opp_actions(self) -> tuple[torch.Tensor, torch.Tensor]:
        # Chases ball while defending -x goal
        tgt_x = torch.clamp(self.ball_x + 0.10, -self.half_w + 0.12, self.half_w - 0.12)
        tgt_y = self.ball_y
        ang = wrap_angle(torch.atan2(tgt_y - self.opp.y, tgt_x - self.opp.x) - self.opp.theta)
        turn = torch.clamp(ang * 1.8, -0.7, 0.7)
        fwd = torch.clamp(torch.cos(ang), -0.2, 1.0) * self.opp_speed_scale
        return torch.clamp(fwd - turn, -1.0, 1.0), torch.clamp(fwd + turn, -1.0, 1.0)

    def step(self, actions: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, dict]:
        actions = torch.clamp(actions, -1.0, 1.0)
        u_l, u_r = actions[:, 0], actions[:, 1]
        opp_l, opp_r = self._scripted_opp_actions()

        prev_ball_goal_dist = torch.sqrt((self.half_w - self.ball_x) ** 2 + self.ball_y ** 2 + 1e-8)
        prev_agent_ball_dist = torch.sqrt((self.ball_x - self.agent.x) ** 2 + (self.ball_y - self.agent.y) ** 2 + 1e-8)

        va, _ = self.agent.step(u_l, u_r, slip_std=0.02)
        vo, _ = self.opp.step(opp_l, opp_r, slip_std=0.02)

        # Keep robots inside field boundaries
        lim_x = self.half_w - self.robot_radius
        lim_y = self.half_h - self.robot_radius
        self.agent.x = torch.clamp(self.agent.x, -lim_x, lim_x)
        self.agent.y = torch.clamp(self.agent.y, -lim_y, lim_y)
        self.opp.x = torch.clamp(self.opp.x, -lim_x, lim_x)
        self.opp.y = torch.clamp(self.opp.y, -lim_y, lim_y)

        # Robot-robot separation
        rx_d = self.agent.x - self.opp.x
        ry_d = self.agent.y - self.opp.y
        r_dist = torch.sqrt(rx_d * rx_d + ry_d * ry_d + 1e-8)
        min_rr = 2.0 * self.robot_radius
        overlap_rr = torch.clamp(min_rr - r_dist, min=0.0) * 0.5
        self.agent.x = self.agent.x + (rx_d / r_dist) * overlap_rr
        self.agent.y = self.agent.y + (ry_d / r_dist) * overlap_rr
        self.opp.x = self.opp.x - (rx_d / r_dist) * overlap_rr
        self.opp.y = self.opp.y - (ry_d / r_dist) * overlap_rr

        # Ball interaction (agent kick + opponent kick)
        min_rb = self.robot_radius + self.ball_radius
        for sim_r, spd_r in ((self.agent, va), (self.opp, vo)):
            bx_d = self.ball_x - sim_r.x
            by_d = self.ball_y - sim_r.y
            b_dist = torch.sqrt(bx_d * bx_d + by_d * by_d + 1e-8)
            hit = b_dist < min_rb
            nx = bx_d / b_dist
            ny = by_d / b_dist
            kick_v = torch.clamp(torch.abs(spd_r) * 1.45 + 0.55, 0.35, 1.85)
            self.ball_x = torch.where(hit, sim_r.x + nx * (min_rb + 0.004), self.ball_x)
            self.ball_y = torch.where(hit, sim_r.y + ny * (min_rb + 0.004), self.ball_y)
            self.ball_vx = torch.where(hit, nx * kick_v, self.ball_vx)
            self.ball_vy = torch.where(hit, ny * kick_v, self.ball_vy)

        # Ball physics step + wall bounces (except inside goals)
        self.ball_x = self.ball_x + self.ball_vx * self.dt
        self.ball_y = self.ball_y + self.ball_vy * self.dt
        self.ball_vx = self.ball_vx * 0.965
        self.ball_vy = self.ball_vy * 0.965

        in_y_goal = torch.abs(self.ball_y) < self.goal_half_y
        scored = (self.ball_x >= self.half_w) & in_y_goal
        conceded = (self.ball_x <= -self.half_w) & in_y_goal

        # Side walls bounce
        hit_top = self.ball_y > (self.half_h - self.ball_radius)
        hit_bot = self.ball_y < -(self.half_h - self.ball_radius)
        self.ball_y = torch.clamp(self.ball_y, -(self.half_h - self.ball_radius), self.half_h - self.ball_radius)
        self.ball_vy = torch.where(hit_top | hit_bot, -0.75 * self.ball_vy, self.ball_vy)

        # End walls outside goal bounce
        hit_rx = (self.ball_x > (self.half_w - self.ball_radius)) & (~in_y_goal)
        hit_lx = (self.ball_x < -(self.half_w - self.ball_radius)) & (~in_y_goal)
        self.ball_x = torch.where(hit_rx, torch.full_like(self.ball_x, self.half_w - self.ball_radius), self.ball_x)
        self.ball_x = torch.where(hit_lx, torch.full_like(self.ball_x, -(self.half_w - self.ball_radius)), self.ball_x)
        self.ball_vx = torch.where(hit_rx | hit_lx, -0.75 * self.ball_vx, self.ball_vx)

        self.steps += 1
        timeout = self.steps >= self.max_steps
        done = scored | conceded | timeout

        new_ball_goal_dist = torch.sqrt((self.half_w - self.ball_x) ** 2 + self.ball_y ** 2 + 1e-8)
        new_agent_ball_dist = torch.sqrt((self.ball_x - self.agent.x) ** 2 + (self.ball_y - self.agent.y) ** 2 + 1e-8)

        rew_approach = torch.clamp(prev_agent_ball_dist - new_agent_ball_dist, min=-0.03) * 6.0
        rew_ball_goal = torch.clamp(prev_ball_goal_dist - new_ball_goal_dist, min=-0.06, max=0.06) * 14.0
        in_contact = new_agent_ball_dist < (min_rb + 0.03)
        behind_ball = self.agent.x < (self.ball_x + 0.03)
        rew_touch = torch.where(in_contact & behind_ball, torch.full_like(rew_approach, 0.30), torch.zeros_like(rew_approach))
        rew_wrong_kick = torch.where(in_contact & (self.ball_vx < -0.15), torch.full_like(rew_approach, 0.10), torch.zeros_like(rew_approach))
        rew_goal = torch.where(scored, torch.full_like(rew_approach, 25.0), torch.zeros_like(rew_approach))
        rew_conc = torch.where(conceded, torch.full_like(rew_approach, 20.0), torch.zeros_like(rew_approach))
        wall_pen = ((torch.abs(self.agent.x) > (self.half_w - 0.14)) | (torch.abs(self.agent.y) > (self.half_h - 0.14))).float() * 0.04
        reward = rew_approach + rew_ball_goal + rew_touch - rew_wrong_kick + rew_goal - rew_conc - wall_pen - 0.015

        self.prev_u = actions.detach()

        info = {
            "off_track": conceded,
            "win": scored,
            "loss": conceded,
            "timeout": timeout,
            "scored": scored,
        }

        if torch.any(done):
            self._reset_mask(done)

        obs = self._get_obs()
        return obs, reward, done, info

    def get_render_snapshot(self, k: int = 4) -> dict:
        m = min(int(k), self.num_envs)
        with torch.no_grad():
            ax = self.agent.x[:m].detach().cpu().tolist()
            ay = self.agent.y[:m].detach().cpu().tolist()
            at = self.agent.theta[:m].detach().cpu().tolist()
            ox = self.opp.x[:m].detach().cpu().tolist()
            oy = self.opp.y[:m].detach().cpu().tolist()
            ot = self.opp.theta[:m].detach().cpu().tolist()
            bx = self.ball_x[:m].detach().cpu().tolist()
            by = self.ball_y[:m].detach().cpu().tolist()
        arenas = []
        for i in range(m):
            arenas.append({
                "ax": round(ax[i], 3),
                "ay": round(ay[i], 3),
                "at": round(at[i], 3),
                "ox": round(ox[i], 3),
                "oy": round(oy[i], 3),
                "ot": round(ot[i], 3),
                "bx": round(bx[i], 3),
                "by": round(by[i], 3),
            })
        return {"env": "soccer", "field_w": self.half_w * 2.0, "field_h": self.half_h * 2.0, "arenas": arenas}
