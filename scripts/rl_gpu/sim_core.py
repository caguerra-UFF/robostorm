"""Vectorized 2D differential-drive physics and sensor math on PyTorch GPU."""

from __future__ import annotations

import math
from typing import Optional

import torch


class DiffDriveSim:
    """Batched 2D differential-drive robot kinematics with basic sim-to-real noise.

    All state tensors have shape ``(N,)`` on ``device`` so ``N`` environments run
    simultaneously without Python loops.
    """

    def __init__(
        self,
        num_envs: int,
        device: torch.device,
        dt: float = 0.02,
        wheelbase: float = 0.14,
        max_speed: float = 1.2,
        randomize: bool = True,
    ) -> None:
        self.num_envs = int(num_envs)
        self.device = device
        self.dt = float(dt)
        self.wheelbase = float(wheelbase)
        self.max_speed = float(max_speed)
        self.randomize = bool(randomize)

        self.x = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.y = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.theta = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.v_l = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.v_r = torch.zeros(self.num_envs, device=device, dtype=torch.float32)

        # Per-env randomized physical parameters (updated on reset)
        self.tau = torch.full((self.num_envs,), 0.07, device=device, dtype=torch.float32)
        self.gain_l = torch.ones(self.num_envs, device=device, dtype=torch.float32)
        self.gain_r = torch.ones(self.num_envs, device=device, dtype=torch.float32)
        self.speed_scale = torch.ones(self.num_envs, device=device, dtype=torch.float32)
        self._alpha = torch.clamp(self.dt / (self.tau + self.dt), 0.05, 1.0)
        self._vmax = self.max_speed * self.speed_scale

    def reset_indices(
        self,
        idx: torch.Tensor,
        x0: torch.Tensor | float = 0.0,
        y0: torch.Tensor | float = 0.0,
        theta0: torch.Tensor | float = 0.0,
    ) -> None:
        """Reset selected environments given by 1D LongTensor ``idx``."""
        n_rst = int(idx.numel())
        if n_rst == 0:
            return
        self.x[idx] = x0 if isinstance(x0, torch.Tensor) else float(x0)
        self.y[idx] = y0 if isinstance(y0, torch.Tensor) else float(y0)
        self.theta[idx] = theta0 if isinstance(theta0, torch.Tensor) else float(theta0)
        self.v_l[idx] = 0.0
        self.v_r[idx] = 0.0

        if self.randomize:
            self.tau[idx] = torch.empty(n_rst, device=self.device).uniform_(0.04, 0.12)
            self.gain_l[idx] = torch.empty(n_rst, device=self.device).uniform_(0.95, 1.05)
            self.gain_r[idx] = torch.empty(n_rst, device=self.device).uniform_(0.95, 1.05)
            self.speed_scale[idx] = torch.empty(n_rst, device=self.device).uniform_(0.90, 1.10)
        else:
            self.tau[idx] = 0.07
            self.gain_l[idx] = 1.0
            self.gain_r[idx] = 1.0
            self.speed_scale[idx] = 1.0

        self._alpha[idx] = torch.clamp(self.dt / (self.tau[idx] + self.dt), 0.05, 1.0)
        self._vmax[idx] = self.max_speed * self.speed_scale[idx]

    def reset_mask(
        self,
        mask: torch.Tensor,
        x0: torch.Tensor | float = 0.0,
        y0: torch.Tensor | float = 0.0,
        theta0: torch.Tensor | float = 0.0,
    ) -> None:
        """Reset selected environments where ``mask`` is True."""
        idx = torch.nonzero(mask, as_tuple=False).squeeze(-1)
        if idx.numel() == 0:
            return
        x0_s = x0[idx] if isinstance(x0, torch.Tensor) else float(x0)
        y0_s = y0[idx] if isinstance(y0, torch.Tensor) else float(y0)
        th0_s = theta0[idx] if isinstance(theta0, torch.Tensor) else float(theta0)
        self.reset_indices(idx, x0_s, y0_s, th0_s)

    def step(
        self,
        u_l: torch.Tensor,
        u_r: torch.Tensor,
        slip_std: float = 0.03,
        max_speed_override: Optional[torch.Tensor] = None,
        linear_speed_mult: Optional[torch.Tensor] = None,
        omega_bias: Optional[torch.Tensor] = None,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        """Advance kinematics by ``dt`` using normalized wheel commands in ``[-1, 1]``.

        Returns ``(v_linear, omega)`` for convenience.
        """
        u_l_c = torch.clamp(u_l, -1.0, 1.0)
        u_r_c = torch.clamp(u_r, -1.0, 1.0)

        vmax = max_speed_override if max_speed_override is not None else self._vmax
        target_l = u_l_c * vmax * self.gain_l
        target_r = u_r_c * vmax * self.gain_r

        alpha = self._alpha
        self.v_l = self.v_l + alpha * (target_l - self.v_l)
        self.v_r = self.v_r + alpha * (target_r - self.v_r)

        if self.randomize and slip_std > 0.0:
            noise_l = torch.randn_like(self.v_l) * (slip_std * vmax)
            noise_r = torch.randn_like(self.v_r) * (slip_std * vmax)
            v_l_eff = self.v_l + noise_l
            v_r_eff = self.v_r + noise_r
        else:
            v_l_eff = self.v_l
            v_r_eff = self.v_r

        v = 0.5 * (v_l_eff + v_r_eff)
        omega = (v_r_eff - v_l_eff) / self.wheelbase
        if linear_speed_mult is not None:
            v = v * linear_speed_mult
        if omega_bias is not None:
            omega = omega + omega_bias

        theta_mid = self.theta + 0.5 * omega * self.dt
        self.x = self.x + v * torch.cos(theta_mid) * self.dt
        self.y = self.y + v * torch.sin(theta_mid) * self.dt
        self.theta = wrap_angle(self.theta + omega * self.dt)
        return v, omega

    def local_to_world(
        self,
        local_x: torch.Tensor,
        local_y: torch.Tensor,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        """Transform local robot-frame points ``(...,)`` to world coordinates.

        ``local_x`` and ``local_y`` can be ``(N, K)`` while robot pose is ``(N,)``.
        """
        c = torch.cos(self.theta).unsqueeze(-1) if local_x.ndim > 1 else torch.cos(self.theta)
        s = torch.sin(self.theta).unsqueeze(-1) if local_x.ndim > 1 else torch.sin(self.theta)
        x0 = self.x.unsqueeze(-1) if local_x.ndim > 1 else self.x
        y0 = self.y.unsqueeze(-1) if local_x.ndim > 1 else self.y
        wx = x0 + local_x * c - local_y * s
        wy = y0 + local_x * s + local_y * c
        return wx, wy


def wrap_angle(angle: torch.Tensor) -> torch.Tensor:
    """Wrap angles into ``[-pi, pi]``."""
    return (angle + math.pi) % (2.0 * math.pi) - math.pi


def ray_circle_distance(
    ray_ox: torch.Tensor,
    ray_oy: torch.Tensor,
    ray_dx: torch.Tensor,
    ray_dy: torch.Tensor,
    cx: torch.Tensor,
    cy: torch.Tensor,
    radius: float,
    max_range: float,
) -> torch.Tensor:
    """Vectorized ray-circle intersection returning distance in ``[0, max_range]``.

    Supports broadcasting: e.g. ``ray_*`` of shape ``(N, K)`` and ``cx, cy`` of shape ``(N, 1)``.
    """
    oc_x = ray_ox - cx
    oc_y = ray_oy - cy

    b = 2.0 * (oc_x * ray_dx + oc_y * ray_dy)
    c = (oc_x * oc_x + oc_y * oc_y) - (radius * radius)
    disc = b * b - 4.0 * c

    hit = disc >= 0.0
    sqrt_disc = torch.sqrt(torch.clamp(disc, min=0.0))
    t1 = 0.5 * (-b - sqrt_disc)
    t2 = 0.5 * (-b + sqrt_disc)

    # Smallest non-negative intersection
    inf = torch.full_like(t1, max_range)
    t = torch.where(hit & (t1 >= 0.0), t1, torch.where(hit & (t2 >= 0.0), t2, inf))
    return torch.clamp(t, 0.0, max_range)


def ray_segment_distance(
    ray_ox: torch.Tensor,
    ray_oy: torch.Tensor,
    ray_dx: torch.Tensor,
    ray_dy: torch.Tensor,
    ax: torch.Tensor,
    ay: torch.Tensor,
    bx: torch.Tensor,
    by: torch.Tensor,
    max_range: float,
) -> torch.Tensor:
    """Vectorized 2D ray-segment intersection returning distance in ``[0, max_range]``."""
    v1x = ray_ox - ax
    v1y = ray_oy - ay
    v2x = bx - ax
    v2y = by - ay
    denom = ray_dx * v2y - ray_dy * v2x
    valid_d = denom.abs() > 1e-6
    denom_safe = torch.where(valid_d, denom, torch.ones_like(denom))
    t = (v2x * v1y - v2y * v1x) / denom_safe
    u = (ray_dx * v1y - ray_dy * v1x) / denom_safe
    valid = valid_d & (t >= 0.0) & (u >= 0.0) & (u <= 1.0)
    return torch.clamp(torch.where(valid, t, torch.full_like(t, max_range)), 0.0, max_range)
