"""Vectorized GPU environment for Line Follower, Resgate, Labirinto, and Slalom training."""

from __future__ import annotations

import json
import math
import os

import torch

from sim_core import DiffDriveSim, ray_circle_distance, ray_segment_distance, wrap_angle

ALL_CHALLENGE_KEYS = (
    "curva90",
    "falha",
    "obst",
    "cruzamento",
    "invertida",
    "sombra",
    "rampa",
    "loop",
    "ramif",
    "labirinto",
    "beco",
    "gargalo",
    "verde",
)

ALL_SENSOR_KEYS = ("ultrassom", "gyro", "bumper", "verde")


class LineFollowerEnv:
    """Batched 2D line/corridor/obstacle follower with configurable challenges and sensors.

    Base Observation (dim = 11):
      - [0..7]: 8 IR reflectance values in [0, 1]
      - [8..9]: previous normalized motor commands (u_l, u_r) in [-1, 1]
      - [10]: last_err in [-1, 1] (held when line is lost)

    Optional Extra Observations (appended in fixed order):
      - ultrassom (+5): 3x proximity beams (+50°, 0°, -50°) normalized [0, 1] (1 - d/0.70m) + detour_yaw + off_line_frac
      - gyro      (+2): [omega / (2*pi), wrap_angle(theta - start_theta) / pi] in [-1, 1]
      - bumper    (+1): frontal collision indicator in {0.0, 1.0}
      - verde     (+2): [left_green, right_green] OBR intersection cues in [0, 1]

    Action (dim = 2):
      - (u_l, u_r) in [-1, 1]
    """

    act_dim = 2

    def __init__(
        self,
        num_envs: int,
        device: torch.device,
        dt: float = 0.02,
        randomize: bool = True,
        max_steps: int = 1500,
        challenges: dict[str, bool] | None = None,
        sensors: dict[str, bool] | None = None,
        curriculum: bool = True,
        mode_preset: str = "line",
        us_memory: bool = True,
        long_memory: bool = True,
        custom_maps: list[dict] | None = None,
        custom_frac: float = 0.5,
    ) -> None:
        self.num_envs = int(num_envs)
        self.device = device
        self.dt = float(dt)
        self.randomize = bool(randomize)
        self.max_steps = int(max_steps)
        self.mode_preset = str(mode_preset or "line").lower()
        self.curriculum = bool(curriculum)
        self.curriculum_scale = 0.35 if self.curriculum else 1.0

        raw_ch = challenges or {}
        preset_defaults: dict[str, set[str]] = {
            "line": set(),
            "resgate": {"curva90", "falha", "obst", "verde", "rampa"},
            "labirinto": {"curva90", "labirinto", "beco", "gargalo"},
            "slalom": {"obst", "gargalo"},
            # Mapa Misto: trechos de segue-linha, labirinto (corredor sem linha) e cones na mesma pista
            "misto": {"obst", "labirinto", "gargalo", "curva90"},
        }
        p_def = preset_defaults.get(self.mode_preset, set())
        self.challenges_cfg: dict[str, bool] = {
            k: bool(raw_ch[k]) if k in raw_ch else (k in p_def)
            for k in ALL_CHALLENGE_KEYS
        }

        raw_sn = sensors or {}
        need_dist = any(
            self.challenges_cfg[k] for k in ("obst", "labirinto", "gargalo", "beco")
        ) or self.mode_preset in ("labirinto", "slalom", "misto")
        self.sensors_cfg: dict[str, bool] = {
            "ultrassom": bool(raw_sn["ultrassom"]) if "ultrassom" in raw_sn else need_dist,
            "gyro": bool(raw_sn.get("gyro", False)),
            "bumper": bool(raw_sn.get("bumper", False)),
            "verde": bool(raw_sn["verde"]) if "verde" in raw_sn else bool(self.challenges_cfg["verde"]),
        }

        self.line_free_mode = bool(self.mode_preset in ("labirinto", "slalom"))
        # Misto: "sem linha" passa a ser POR TRECHO (zona do waypoint atual), nao pelo episodio inteiro
        self.misto = self.mode_preset == "misto"
        # Opcoes do misto (variacoes de treino), por variavel de ambiente RL_MISTO_OPTS (JSON):
        #   campo: trechos sem linha = faixa escura aberta como no site (chao claro fora, 0,8 s fora = fim, portoes de parede)
        #   escala: aumenta a pista (campo precisa de espaco); zonas: trechos por volta (0 = sorteia 3..6, contra decorar ordem)
        #   so: -1 misto, 0/1/2 = so linha/labirinto/cones (especialistas); hw: meia-largura da faixa; vmax: velocidade (m/s)
        mo = dict(json.loads(os.environ.get("RL_MISTO_OPTS", "") or "{}")) if self.misto else {}
        self.misto_opts = mo
        self.mx_campo = bool(mo.get("campo", False))
        _esc = mo.get("escala", 2.0 if self.mx_campo else 1.0)
        # escala pode ser lista: cada pista sorteia uma (pequena = curvas fechadas da linha; grande = campo largo do site)
        self.mx_escalas = [float(v) for v in _esc] if isinstance(_esc, (list, tuple)) else [float(_esc)]
        self.mx_escala = self.mx_escalas[0]
        self.mx_zonas = int(mo.get("zonas", 3))
        self.mx_so = int(mo.get("so", -1))
        self.mx_hw = tuple(float(v) for v in mo.get("hw", (0.45, 0.70)))
        self.mx_vmax = float(mo.get("vmax", 0.43))
        self.mx_novo = self.misto and (self.mx_campo or self.mx_zonas != 3 or self.mx_so >= 0)
        # Campo igual ao site (todas opcionais; ausentes = comportamento antigo):
        #   borda: parede a esta distancia (m) alem da faixa escura (site: 0,18); obst_passo: waypoints entre candidatos
        #   a obstaculo (16 antigo; 8 = densidade do site); p_linha/p_cones/p_lab: chance de obstaculo por candidato;
        #   lat_obs: margem (m) do obstaculo ate a borda da faixa; portao_p/portao_w: chance e largura da passagem;
        #   trans_wp: waypoints de folga para achar a linha ao sair do campo (site: 1,17 m ~ 19 wp).
        self.mx_borda = mo.get("borda", None)
        self.mx_obst_passo = int(mo.get("obst_passo", 16))
        self.mx_p_linha = float(mo.get("p_linha", 0.25))
        self.mx_p_cones = float(mo.get("p_cones", 0.85))
        self.mx_p_lab = mo.get("p_lab", None)
        self.mx_lat_obs = float(mo.get("lat_obs", 0.15))
        self.mx_portao_p = float(mo.get("portao_p", 0.9))
        self.mx_portao_w = tuple(float(v) for v in mo.get("portao_w", (0.42, 0.58)))
        self.mx_trans_wp = int(mo.get("trans_wp", 12))
        self.mx_portao_passo = int(mo.get("portao_passo", 24))  # waypoints entre portoes
        # Espacamentos em metros (valem por pista, qualquer escala): obst_m, portao_m, trans_m; hw_larga: meia-largura
        # usada nas pistas com waypoint > 10 cm (escala grande). k_obs/n_portoes fixam o tamanho dos tensores.
        self.mx_obst_m = mo.get("obst_m", None)
        self.mx_portao_m = mo.get("portao_m", None)
        self.mx_trans_m = mo.get("trans_m", None)
        # campo_claro: chance de o chao do campo (labirinto/cones) ser BRANCO como o resto (arena real desconhecida);
        # nesse caso a borda nao aparece no IR e nao ha regra de "saiu da faixa" (so as paredes seguram o robo)
        self.mx_p_claro = float(mo.get("campo_claro", 0.0))
        self.mx_hw_larga = tuple(float(v) for v in mo["hw_larga"]) if "hw_larga" in mo else None
        self._mx_k_obs_m = int(mo.get("k_obs", 48))
        self._mx_n_portoes_m = int(mo.get("n_portoes", 16))
        # Memoria temporal (pilha de quadros) no slalom/labirinto: ultrassom de 3, 6 e 9 passos atras
        # (75/150/225 ms com dt=25 ms) + giro estimado pelos comandos + equilibrio E-D. False = obs antiga (16).
        self.us_memory = bool(us_memory) and (self.line_free_mode or self.misto) and self.sensors_cfg["ultrassom"]
        # Memoria longa (padrao no slalom/labirinto, exportada no .ino): giro acumulado com esquecimento
        # (tau 1 s e 3 s, estimado pelos comandos) + media lenta dos 3 ultrassons (tau 0,5 s). obs_dim 25 -> 30.
        # Medido: +5 a +6 pontos de blocos superados e muito menos variacao entre sementes.
        self.long_memory = bool(long_memory) and self.us_memory

        self.obs_dim = (
            11
            + (5 if self.sensors_cfg["ultrassom"] else 0)
            + (9 if self.us_memory else 0)
            + (5 if self.long_memory else 0)
            + (2 if self.sensors_cfg["gyro"] else 0)
            + (1 if self.sensors_cfg["bumper"] else 0)
            + (2 if self.sensors_cfg["verde"] else 0)
        )

        self.obst_steer_mode = bool(
            self.sensors_cfg["ultrassom"]
            or self.challenges_cfg["obst"]
            or self.challenges_cfg["beco"]
            or (self.mode_preset == "slalom")
        )

        self.sim = DiffDriveSim(
            num_envs=self.num_envs,
            device=device,
            dt=self.dt,
            wheelbase=0.153,
            max_speed=(self.mx_vmax if self.misto else (0.43 if self.mode_preset == "line" else 0.90)),  # misto/line: igual ao robo do site (TT, PWM 170)
            randomize=self.randomize,
        )

        # 8 IR sensors in a front bar matching robo-sim.js (fwd=22px=0.099m, span=34px=0.153m)
        y_offsets = torch.linspace(0.0765, -0.0765, 8, device=device, dtype=torch.float32)
        self.sensor_lx = torch.full((1, 8), 0.099, device=device, dtype=torch.float32)
        self.sensor_ly = y_offsets.unsqueeze(0)  # (1, 8) left (+y) to right (-y)
        self.ir_pos_weights = torch.linspace(-1.0, 1.0, 8, device=device, dtype=torch.float32).unsqueeze(0)
        self.max_off_line_steps = max(20, int(round(0.85 / self.dt)))

        # 3 Ultrasonic beams (+50 deg left, 0 deg center, -50 deg right), max_range = 0.70 m
        # Each beam models an HC-SR04 cone via 3 sub-rays (-12, 0, +12 deg) so obstacles stay visible on the side during bypass
        self.us_angles = torch.tensor([50.0 * math.pi / 180.0, 0.0, -50.0 * math.pi / 180.0], device=device)
        self.us_cone_offsets = torch.tensor([-12.0 * math.pi / 180.0, 0.0, 12.0 * math.pi / 180.0], device=device)
        self.us_max_range = 0.70
        self.robot_radius = 0.08
        self.curriculum_ready = not self.curriculum

        # Track discretization
        self.num_wp = 192
        self.phi = torch.linspace(0.0, 2.0 * math.pi, self.num_wp + 1, device=device)[:-1]
        self.track_x = torch.zeros((self.num_envs, self.num_wp), device=device, dtype=torch.float32)
        self.track_y = torch.zeros((self.num_envs, self.num_wp), device=device, dtype=torch.float32)
        self.track_dir = torch.ones(self.num_envs, device=device, dtype=torch.float32)
        # Mapas desenhados pelo usuario (editor da aba RL GPU): -1 = pista aleatoria
        self.track_cid = torch.full((self.num_envs,), -1, device=device, dtype=torch.long)
        self.track_rot = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.win_offsets = torch.arange(-8, 9, device=device, dtype=torch.long)
        self.local_wp_offsets = torch.arange(-14, 15, device=device, dtype=torch.long)
        self.loop_cross_offsets = torch.arange(-6, 7, device=device, dtype=torch.long)

        # Challenge state tensors
        self.k_obs = (max(12, 192 // max(1, self.mx_obst_passo)) if self.mx_novo else 4) if self.misto else 3
        if self.misto and self.mx_novo and self.mx_obst_m is not None:
            self.k_obs = self._mx_k_obs_m
        self.n_walls = (2 * max(8, -(-192 // max(1, self.mx_portao_passo)))) if self.mx_campo else 0
        if self.mx_campo and self.mx_portao_m is not None:
            self.n_walls = 2 * self._mx_n_portoes_m
        self.mx_trans_t = torch.full((self.num_envs,), self.mx_trans_wp, device=device, dtype=torch.long)
        self.mx_claro = torch.zeros(self.num_envs, device=device, dtype=torch.bool)
        self.mx_wall = torch.full((self.num_envs, max(1, self.n_walls), 4), 99.0, device=device, dtype=torch.float32)
        self._prepare_custom_maps(custom_maps, custom_frac)
        self.obs_x = torch.full((self.num_envs, self.k_obs), 99.0, device=device, dtype=torch.float32)
        self.obs_y = torch.full((self.num_envs, self.k_obs), 99.0, device=device, dtype=torch.float32)
        self.obs_r = torch.full((self.num_envs, self.k_obs), 0.05, device=device, dtype=torch.float32)
        self.obs_cleared = torch.zeros((self.num_envs, self.k_obs), device=device, dtype=torch.bool)
        # bloco so conta como superado se o robo esteve ANTES dele (no sentido da pista): evita bonus pela contramao
        self.obs_approached = torch.zeros((self.num_envs, self.k_obs), device=device, dtype=torch.bool)
        self.env_has_obst = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.gap_wp = torch.zeros((self.num_envs, 2), device=device, dtype=torch.long)
        self.gap_half = torch.full((self.num_envs,), 3, device=device, dtype=torch.long)
        self.env_has_falha = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.cross_wp = torch.zeros((self.num_envs, 2), device=device, dtype=torch.long)
        self.cross_ang_off = torch.zeros((self.num_envs, 2), device=device, dtype=torch.float32)
        self.env_has_cruz = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.inv_wp = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.env_has_inv = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.shadow_x = torch.full((self.num_envs, 3), 99.0, device=device, dtype=torch.float32)
        self.shadow_y = torch.full((self.num_envs, 3), 99.0, device=device, dtype=torch.float32)
        self.shadow_rad = torch.full((self.num_envs, 3), 0.12, device=device, dtype=torch.float32)
        self.env_has_sombra = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.ramp_wp = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.ramp_slope = torch.ones(self.num_envs, device=device, dtype=torch.float32)
        self.ramp_omega = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.env_has_rampa = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.corr_wp = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.corr_half_w = torch.full((self.num_envs,), 0.16, device=device, dtype=torch.float32)
        self.env_has_corr = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.green_wp = torch.zeros((self.num_envs, 2), device=device, dtype=torch.long)
        self.green_side = torch.ones((self.num_envs, 2), device=device, dtype=torch.float32)
        self.env_has_verde = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        self.ramif_x = torch.full((self.num_envs, 12), 99.0, device=device, dtype=torch.float32)
        self.ramif_y = torch.full((self.num_envs, 12), 99.0, device=device, dtype=torch.float32)
        self.env_has_ramif = torch.zeros(self.num_envs, device=device, dtype=torch.bool)

        # Per-env motion/sensor state
        self.prev_u = torch.zeros((self.num_envs, 2), device=device, dtype=torch.float32)
        self.last_err = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.detour_yaw = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.off_line_time = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.us_hist = torch.zeros((self.num_envs, 10, 3), device=device, dtype=torch.float32)
        self.yaw_f1 = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.yaw_f3 = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.us_ema = torch.zeros((self.num_envs, 3), device=device, dtype=torch.float32)
        self.awaiting_reacquire = torch.zeros(self.num_envs, device=device, dtype=torch.bool)
        self.prev_line_dist = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.start_theta = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.last_omega = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.last_bumper = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self.wp_idx = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.off_line_steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self.mx_far_steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)  # misto: tempo longe da linha
        self.mx_band_steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)  # campo: tempo fora da faixa
        self.wrong_way_steps = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        # Punicao por eco central proximo: DESLIGADA no slalom/labirinto. Ela valia ~4x a recompensa de avancar perto
        # do bloco e ensinava o robo a dar meia-volta ("freezing robot"); sem ela o robo supera ~2x mais blocos.
        self.center_pen_scale = 0.0 if (self.line_free_mode or self.misto) else 1.0
        # Misto: tipo de cada waypoint (0 linha, 1 labirinto, 2 cones) e largura dos dois corredores por episodio
        self.mx_kind = torch.zeros((self.num_envs, self.num_wp), device=device, dtype=torch.long)
        self.mx_hw_lab = torch.full((self.num_envs,), 0.29, device=device, dtype=torch.float32)
        self.mx_hw_cone = torch.full((self.num_envs,), 0.34, device=device, dtype=torch.float32)
        self.sensor_bias = torch.zeros((self.num_envs, 8), device=device, dtype=torch.float32)
        self.line_sigma = torch.full((self.num_envs, 1), 0.011, device=device, dtype=torch.float32)

        # Cached flags & constant device tensors (avoid per-step host->device copies/allocs)
        self._has_any_obst = bool(
            self.challenges_cfg["obst"] or self.challenges_cfg["beco"] or self.mode_preset == "slalom"
        )
        self._idx_range = torch.arange(self.num_envs, device=device, dtype=torch.long)
        self._zeros_n = torch.zeros(self.num_envs, device=device, dtype=torch.float32)
        self._zeros_long_n = torch.zeros(self.num_envs, device=device, dtype=torch.long)
        self._full_99_n = torch.full((self.num_envs,), 99.0, device=device, dtype=torch.float32)
        self._grace_base = torch.full((self.num_envs,), self.max_off_line_steps, device=device, dtype=torch.long)
        self._grace_gap = torch.full((self.num_envs,), self.max_off_line_steps + 12, device=device, dtype=torch.long)

        k_verts = 8
        seg_len = self.num_wp // k_verts
        self._v_angles = torch.linspace(0.0, 2.0 * math.pi, k_verts + 1, device=device)[:-1].unsqueeze(0)
        self._t_seg = torch.linspace(0.0, 1.0, seg_len + 1, device=device)[:-1].view(1, 1, seg_len)
        self._chicane_vx = torch.tensor([[-0.95, 0.85, 0.95, 0.35, 0.95, -0.85]], device=device, dtype=torch.float32)
        self._chicane_vy = torch.tensor([[-0.65, -0.65, -0.10, 0.05, 0.65, 0.65]], device=device, dtype=torch.float32)
        seg6 = self.num_wp // 6
        self._t6 = torch.linspace(0.0, 1.0, seg6 + 1, device=device)[:-1].view(1, 1, seg6)

        # Fresh vectorized track queue (each track consumed once; avoids per-step Python op dispatch)
        self._pool_size = max(4096, self.num_envs)
        self._pool_cursor = self._pool_size
        self._pool_tx: torch.Tensor | None = None
        self._pool_ty: torch.Tensor | None = None
        self._pool_dir: torch.Tensor | None = None
        self._pool_bias: torch.Tensor | None = None
        self._pool_sigma: torch.Tensor | None = None

        # Paredes do corredor para o ultrassom: campo de distancia ao eixo da pista (grade fixa, meia precisao),
        # calculado uma vez por pista do pool. Parede = ponto a mais de corr_half_w do eixo (mesmo criterio da colisao).
        self._use_df = bool(self.challenges_cfg["gargalo"] or self.challenges_cfg["labirinto"]) and not self.mx_campo
        self._df_half = 2.50
        self._df_res = 0.025
        self._df_n = int(round(2.0 * self._df_half / self._df_res))
        self._pool_df: torch.Tensor | None = None
        if self._use_df:
            self.track_df = torch.zeros((self.num_envs, self._df_n * self._df_n), device=device, dtype=torch.float16)
            self._us_step = 0.03
            self._us_march = torch.arange(1, int(round(self.us_max_range / self._us_step)) + 1, device=device, dtype=torch.float32) * self._us_step
            # janela de "pintura" do campo: so celulas a ate 44 cm do eixo importam (parede fica a <= 38 cm); o resto = longe
            self._df_far = 0.44
            rw = int(math.ceil(self._df_far / self._df_res))
            o = torch.arange(-rw, rw + 1, device=device, dtype=torch.long)
            oy_, ox_ = torch.meshgrid(o, o, indexing="ij")
            self._df_win = torch.stack([ox_.reshape(-1), oy_.reshape(-1)], dim=1)  # (K, 2)

        self.reset()

    @staticmethod
    def _resample_map(m: dict, num_wp: int = 192):
        """Pontos do desenho (circuito fechado, metros) -> num_wp pontos igualmente espacados, centrado. Valida tamanho."""
        pts = torch.tensor(m["pontos"], dtype=torch.float32)
        if pts.ndim != 2 or pts.shape[0] < 3:
            raise ValueError("Desenhe pelo menos 3 pontos de linha.")
        closed = torch.cat([pts, pts[:1]], dim=0)
        seg = torch.linalg.norm(closed[1:] - closed[:-1], dim=1)
        cum = torch.cat([torch.zeros(1), torch.cumsum(seg, 0)])
        total = float(cum[-1])
        if total < 1.0 or total > 16.0:
            raise ValueError(f"Comprimento da pista {total:.1f} m: precisa ficar entre 1 e 16 m.")
        s_q = torch.linspace(0.0, total, num_wp + 1)[:-1]
        k = torch.clamp(torch.searchsorted(cum, s_q, right=True) - 1, 0, len(seg) - 1)
        t = ((s_q - cum[k]) / torch.clamp(seg[k], min=1e-6)).unsqueeze(1)
        res = closed[k] * (1.0 - t) + closed[k + 1] * t
        c = 0.5 * (res.min(0).values + res.max(0).values)
        res = res - c
        if float(res.abs().max()) > 2.30:
            raise ValueError("Mapa maior que 4,6 m x 4,6 m (limite da grade do ultrassom).")
        return res, c

    @staticmethod
    def _check_map_static(m: dict) -> None:
        LineFollowerEnv._resample_map(m)

    def _prepare_custom_maps(self, maps: list[dict] | None, frac: float) -> None:
        """Mapas do editor -> eixo da pista reamostrado em num_wp pontos (circuito fechado, metros, centrado).
        Formato: {"pontos": [[x, y], ...], "blocos": [[x, y], ...] (ate 3), "corredor_cm": largura total ou 0}.
        A ordem dos pontos e o sentido da pista. O mapa entra rodado ao acaso (sensores nao dependem da orientacao)."""
        self.custom_frac = float(max(0.0, min(1.0, frac))) if maps else 0.0
        self._cm_n = 0
        if not maps:
            return
        txs, tys, bxy, bn, chw = [], [], [], [], []
        for m in maps:
            res, c = self._resample_map(m, self.num_wp)
            blk = torch.full((self.k_obs, 2), 99.0)
            bl = [b for b in (m.get("blocos") or [])][: self.k_obs]
            for i, b in enumerate(bl):
                blk[i] = torch.tensor(b, dtype=torch.float32) - c
            txs.append(res[:, 0]); tys.append(res[:, 1]); bxy.append(blk); bn.append(len(bl))
            chw.append(0.5 * float(m.get("corredor_cm") or 0.0) / 100.0)
        d = self.device
        self._cm_tx = torch.stack(txs).to(d); self._cm_ty = torch.stack(tys).to(d)
        self._cm_blk = torch.stack(bxy).to(d); self._cm_nb = torch.tensor(bn, device=d)
        self._cm_chw = torch.tensor(chw, device=d)
        self._cm_n = len(maps)

    def _apply_custom_maps(self, tx: torch.Tensor, ty: torch.Tensor, dirs: torch.Tensor):
        """Troca uma fracao custom_frac das pistas geradas por mapas do usuario (rodados ao acaso, sentido do desenho)."""
        n = int(tx.shape[0])
        cid = torch.full((n,), -1, device=self.device, dtype=torch.long)
        rot = torch.zeros(n, device=self.device)
        if self._cm_n == 0 or self.custom_frac <= 0.0:
            return tx, ty, dirs, cid, rot
        use = torch.rand(n, device=self.device) < self.custom_frac
        pick = torch.randint(0, self._cm_n, (n,), device=self.device)
        rot = torch.where(use, torch.rand(n, device=self.device) * 2.0 * math.pi, rot)
        cr, sr = torch.cos(rot).unsqueeze(1), torch.sin(rot).unsqueeze(1)
        mx, my = self._cm_tx[pick], self._cm_ty[pick]
        rx, ry = mx * cr - my * sr, mx * sr + my * cr
        u = use.unsqueeze(1)
        tx = torch.where(u, rx, tx); ty = torch.where(u, ry, ty)
        dirs = torch.where(use, torch.ones_like(dirs), dirs)
        cid = torch.where(use, pick, cid)
        return tx, ty, dirs, cid, rot

    def _distance_field(self, tx: torch.Tensor, ty: torch.Tensor) -> torch.Tensor:
        """(n, num_wp) eixo da pista -> (n, G*G) distancia de cada celula ao ponto mais proximo do eixo.
        Usa 1 a cada 2 pontos do eixo (~6 cm; erro <= 2 mm) e so pinta celulas a ate _df_far do eixo (scatter-min);
        as demais ficam em 1,0 m (fora de qualquer corredor)."""
        n = int(tx.shape[0]); G = self._df_n; GG = G * G
        tx = tx[:, ::2]; ty = ty[:, ::2]
        out = torch.empty((n, GG), device=self.device, dtype=torch.float16)
        K = int(self._df_win.shape[0]); W = int(tx.shape[1])
        offx = (self._df_win[:, 0].float() * self._df_res).view(1, 1, K)
        offy = (self._df_win[:, 1].float() * self._df_res).view(1, 1, K)
        offi = (self._df_win[:, 1] * G + self._df_win[:, 0]).view(1, 1, K)
        bs = 256
        for i in range(0, n, bs):
            b = min(bs, n - i)
            fx = (tx[i:i + b] + self._df_half) / self._df_res
            fy = (ty[i:i + b] + self._df_half) / self._df_res
            cx = torch.floor(fx); cy = torch.floor(fy)
            # vetor do ponto do eixo ate o centro da celula-base (cx, cy)
            bx = ((cx + 0.5) - fx) * self._df_res
            by = ((cy + 0.5) - fy) * self._df_res
            d = torch.sqrt((bx.unsqueeze(2) + offx) ** 2 + (by.unsqueeze(2) + offy) ** 2)  # (b, W, K)
            flat = ((cy * G + cx).long().unsqueeze(2) + offi).view(b, W * K).clamp_(0, GG - 1)
            buf = torch.full((b, GG), 1.0, device=self.device, dtype=torch.float32)
            buf.scatter_reduce_(1, flat, d.view(b, W * K), reduce="amin", include_self=True)
            out[i:i + b] = buf.to(torch.float16)
        return out

    def _df_sample(self, df: torch.Tensor, px: torch.Tensor, py: torch.Tensor) -> torch.Tensor:
        """Interpolacao bilinear do campo de distancia. df (n, G*G); px, py (n, ...) -> (n, ...)."""
        n = int(df.shape[0]); G = self._df_n
        fx = torch.clamp((px + self._df_half) / self._df_res - 0.5, 0.0, G - 1.001).reshape(n, -1)
        fy = torch.clamp((py + self._df_half) / self._df_res - 0.5, 0.0, G - 1.001).reshape(n, -1)
        x0 = fx.floor(); y0 = fy.floor()
        ax = fx - x0; ay = fy - y0
        i00 = (y0 * G + x0).long()
        idx4 = torch.cat([i00, i00 + 1, i00 + G, i00 + G + 1], dim=1)
        v = torch.gather(df, 1, idx4).float().view(n, 4, -1)
        d = (v[:, 0] * (1 - ax) + v[:, 1] * ax) * (1 - ay) + (v[:, 2] * (1 - ax) + v[:, 3] * ax) * ay
        return d.view(px.shape)

    def set_curriculum(self, progress: float) -> None:
        """Ramp challenge density/severity smoothly during PPO training."""
        if not self.curriculum:
            self.curriculum_scale = 1.0
            self.curriculum_ready = True
            return
        p = max(0.0, min(1.0, float(progress) / 0.40))
        self.curriculum_scale = 0.50 + 0.50 * p
        self.curriculum_ready = float(progress) >= 0.40

    def _wp_in_zone(self, wp: torch.Tensor, center_wp: torch.Tensor, half_span: torch.Tensor | int) -> torch.Tensor:
        """Check circular waypoint distance ``|wp - center_wp| <= half_span``."""
        diff = torch.abs(wp - center_wp)
        circ = torch.minimum(diff, self.num_wp - diff)
        return circ <= half_span

    def _generate_tracks_batch(
        self, n: int
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        phi = self.phi.unsqueeze(0)  # (1, M)
        if self.randomize:
            r0 = torch.empty((n, 1), device=self.device).uniform_(0.55, 1.05)
            a2 = torch.empty((n, 1), device=self.device).uniform_(0.06, 0.30)
            a3 = torch.empty((n, 1), device=self.device).uniform_(0.04, 0.22)
            a4 = torch.empty((n, 1), device=self.device).uniform_(0.02, 0.14)
            a5 = torch.empty((n, 1), device=self.device).uniform_(0.0, 0.08)
            p2 = torch.empty((n, 1), device=self.device).uniform_(0.0, 2.0 * math.pi)
            p3 = torch.empty((n, 1), device=self.device).uniform_(0.0, 2.0 * math.pi)
            p4 = torch.empty((n, 1), device=self.device).uniform_(0.0, 2.0 * math.pi)
            p5 = torch.empty((n, 1), device=self.device).uniform_(0.0, 2.0 * math.pi)
            rot = torch.empty((n, 1), device=self.device).uniform_(0.0, 2.0 * math.pi)
            dirs = torch.where(
                torch.rand(n, device=self.device) > 0.5,
                torch.ones(n, device=self.device),
                -torch.ones(n, device=self.device),
            )
            bias = torch.empty((n, 8), device=self.device).uniform_(-0.04, 0.04)
            sigma = torch.empty((n, 1), device=self.device).uniform_(0.004, 0.011)

            r_fourier = (
                r0
                + a2 * torch.cos(2.0 * phi + p2)
                + a3 * torch.cos(3.0 * phi + p3)
                + a4 * torch.cos(4.0 * phi + p4)
                + a5 * torch.cos(5.0 * phi + p5)
            )
            r_fourier = torch.clamp(r_fourier, min=0.32)
            ang = phi + rot
            fx = r_fourier * torch.cos(ang)
            fy = r_fourier * torch.sin(ang)

            # Polygon tracks with straightaways and 90-deg turns
            k_verts = 8
            v_radii = torch.empty((n, k_verts), device=self.device).uniform_(0.60, 1.15)
            notch_idx = torch.randint(0, k_verts, (n, 1), device=self.device)
            v_radii.scatter_(1, notch_idx, torch.empty((n, 1), device=self.device).uniform_(0.28, 0.48))
            vx = v_radii * torch.cos(self._v_angles + rot)
            vy = v_radii * torch.sin(self._v_angles + rot)
            vx_next = torch.roll(vx, shifts=-1, dims=1)
            vy_next = torch.roll(vy, shifts=-1, dims=1)
            t_seg = self._t_seg
            px = (vx.unsqueeze(2) * (1.0 - t_seg) + vx_next.unsqueeze(2) * t_seg).reshape(n, self.num_wp)
            py = (vy.unsqueeze(2) * (1.0 - t_seg) + vy_next.unsqueeze(2) * t_seg).reshape(n, self.num_wp)
            for _ in range(2):
                px = 0.25 * torch.roll(px, 1, dims=1) + 0.5 * px + 0.25 * torch.roll(px, -1, dims=1)
                py = 0.25 * torch.roll(py, 1, dims=1) + 0.5 * py + 0.25 * torch.roll(py, -1, dims=1)

            # RoboStorm-style rectangular loop with sharp 90-deg chicane / hairpin
            sc = torch.empty((n, 1), device=self.device).uniform_(0.70, 1.15)
            jitter_x = torch.empty((n, 6), device=self.device).uniform_(-0.10, 0.10)
            jitter_y = torch.empty((n, 6), device=self.device).uniform_(-0.10, 0.10)
            bvx = (self._chicane_vx + jitter_x) * sc
            bvy = (self._chicane_vy + jitter_y) * sc
            c_rot, s_rot = torch.cos(rot), torch.sin(rot)
            rvx = bvx * c_rot - bvy * s_rot
            rvy = bvx * s_rot + bvy * c_rot
            t6 = self._t6
            hx = (rvx.unsqueeze(2) * (1.0 - t6) + torch.roll(rvx, -1, dims=1).unsqueeze(2) * t6).reshape(n, self.num_wp)
            hy = (rvy.unsqueeze(2) * (1.0 - t6) + torch.roll(rvy, -1, dims=1).unsqueeze(2) * t6).reshape(n, self.num_wp)
            hx = 0.25 * torch.roll(hx, 1, dims=1) + 0.5 * hx + 0.25 * torch.roll(hx, -1, dims=1)
            hy = 0.25 * torch.roll(hy, 1, dims=1) + 0.5 * hy + 0.25 * torch.roll(hy, -1, dims=1)

            # Optional figure-8 / loop shape when "loop" challenge is enabled
            lx_base = 1.05 * torch.cos(phi) * sc
            ly_base = 0.58 * torch.sin(2.0 * phi) * sc
            lx = lx_base * c_rot - ly_base * s_rot
            ly = lx_base * s_rot + ly_base * c_rot

            kind_pick = torch.rand((n, 1), device=self.device)
            use_sharp = self.challenges_cfg["curva90"] or self.challenges_cfg["ramif"] or self.challenges_cfg["labirinto"]
            p_hx = 0.50 if use_sharp else 0.35
            p_px = 0.85 if use_sharp else 0.70

            tx_out = torch.where(kind_pick < p_hx, hx, torch.where(kind_pick < p_px, px, fx))
            ty_out = torch.where(kind_pick < p_hx, hy, torch.where(kind_pick < p_px, py, fy))

            if self.challenges_cfg["loop"]:
                loop_pick = torch.rand((n, 1), device=self.device) < 0.35
                tx_out = torch.where(loop_pick, lx, tx_out)
                ty_out = torch.where(loop_pick, ly, ty_out)

            return tx_out, ty_out, dirs, bias, sigma
        else:
            r0 = torch.full((n, 1), 0.90, device=self.device)
            a2 = torch.full((n, 1), 0.20, device=self.device)
            a3 = torch.full((n, 1), 0.12, device=self.device)
            a4 = torch.full((n, 1), 0.06, device=self.device)
            p2 = torch.zeros((n, 1), device=self.device)
            p3 = torch.full((n, 1), 1.1, device=self.device)
            p4 = torch.full((n, 1), 2.3, device=self.device)
            dirs = torch.ones(n, device=self.device)
            bias = torch.zeros((n, 8), device=self.device, dtype=torch.float32)
            sigma = torch.full((n, 1), 0.006, device=self.device, dtype=torch.float32)
            r = torch.clamp(
                r0 + a2 * torch.cos(2.0 * phi + p2) + a3 * torch.cos(3.0 * phi + p3) + a4 * torch.cos(4.0 * phi + p4),
                min=0.35,
            )
            return r * torch.cos(phi), r * torch.sin(phi), dirs, bias, sigma

    def _refill_track_pool(self) -> None:
        self._pool_tx, self._pool_ty, self._pool_dir, self._pool_bias, self._pool_sigma = (
            self._generate_tracks_batch(self._pool_size)
        )
        self._pool_tx, self._pool_ty, self._pool_dir, self._pool_cid, self._pool_rot = self._apply_custom_maps(
            self._pool_tx, self._pool_ty, self._pool_dir
        )
        if self.misto and (len(self.mx_escalas) > 1 or abs(self.mx_escala - 1.0) > 1e-6):
            esc_l = torch.tensor(self.mx_escalas, device=self._pool_tx.device, dtype=self._pool_tx.dtype)
            esc = esc_l[torch.randint(0, len(self.mx_escalas), (self._pool_tx.shape[0],), device=self._pool_tx.device)].unsqueeze(1)
            self._pool_tx = self._pool_tx * esc
            self._pool_ty = self._pool_ty * esc
        if self._use_df:
            self._pool_df = self._distance_field(self._pool_tx, self._pool_ty)
        self._pool_cursor = 0

    def _generate_tracks(self, idx: torch.Tensor) -> None:
        n = int(idx.numel())
        if n == 0:
            return
        if n > self._pool_size:
            tx, ty, dirs, bias, sigma = self._generate_tracks_batch(n)
            tx, ty, dirs, cid, rot = self._apply_custom_maps(tx, ty, dirs)
            self.track_cid[idx] = cid
            self.track_rot[idx] = rot
            self.track_x[idx] = tx
            self.track_y[idx] = ty
            self.track_dir[idx] = dirs
            self.sensor_bias[idx] = bias
            self.line_sigma[idx] = sigma
            if self._use_df:
                self.track_df[idx] = self._distance_field(tx, ty)
            return

        if self._pool_cursor + n > self._pool_size or self._pool_tx is None:
            self._refill_track_pool()
        s = self._pool_cursor
        e = s + n
        self._pool_cursor = e
        self.track_x[idx] = self._pool_tx[s:e]
        self.track_y[idx] = self._pool_ty[s:e]
        self.track_dir[idx] = self._pool_dir[s:e]
        self.track_cid[idx] = self._pool_cid[s:e]
        self.track_rot[idx] = self._pool_rot[s:e]
        self.sensor_bias[idx] = self._pool_bias[s:e]
        self.line_sigma[idx] = self._pool_sigma[s:e]
        if self._use_df:
            self.track_df[idx] = self._pool_df[s:e]

    def _populate_challenges(self, idx: torch.Tensor, start_wp: torch.Tensor) -> None:
        n = int(idx.numel())
        if n == 0:
            return
        prob = min(1.0, 0.30 + 0.70 * self.curriculum_scale)
        tx = self.track_x[idx]
        ty = self.track_y[idx]

        def pick_wp(offset_min: int, offset_max: int) -> torch.Tensor:
            off = torch.randint(offset_min, offset_max, (n,), device=self.device)
            return (start_wp + off) % self.num_wp

        # Obstacles / Beco / Slalom
        if self._has_any_obst and not self.misto:
            active = torch.rand(n, device=self.device) < prob
            self.env_has_obst[idx] = active
            w_o0 = pick_wp(28, 60)
            w_o1 = pick_wp(76, 114)
            w_o2 = pick_wp(128, 166)
            w_obs = torch.stack([w_o0, w_o1, w_o2], dim=1)  # (n, 3)
            ox = torch.gather(tx, 1, w_obs)
            oy = torch.gather(ty, 1, w_obs)
            if self.challenges_cfg["beco"] or self.mode_preset == "slalom":
                jitter_x = torch.empty((n, 3), device=self.device).uniform_(-0.07, 0.07)
                jitter_y = torch.empty((n, 3), device=self.device).uniform_(-0.07, 0.07)
                ox = ox + jitter_x
                oy = oy + jitter_y
            ox = torch.where(active.unsqueeze(1), ox, torch.full_like(ox, 99.0))
            oy = torch.where(active.unsqueeze(1), oy, torch.full_like(oy, 99.0))
            rad = 0.045 + 0.011 * self.curriculum_scale
            self.obs_x[idx] = ox
            self.obs_y[idx] = oy
            self.obs_r[idx] = rad
        else:
            self.env_has_obst[idx] = False
            self.obs_x[idx] = 99.0
            self.obs_y[idx] = 99.0
        # Mapa do usuario com blocos desenhados: usa exatamente esses blocos (rodados junto com o mapa)
        if self._has_any_obst and self._cm_n > 0:
            cid = self.track_cid[idx]
            own = (cid >= 0) & (self._cm_nb[cid.clamp(min=0)] > 0)
            if bool(own.any()):
                b = self._cm_blk[cid.clamp(min=0)]  # (n, 3, 2)
                rr = self.track_rot[idx].unsqueeze(1)
                bx = b[:, :, 0] * torch.cos(rr) - b[:, :, 1] * torch.sin(rr)
                by = b[:, :, 0] * torch.sin(rr) + b[:, :, 1] * torch.cos(rr)
                vazio = b[:, :, 0] > 90.0
                bx = torch.where(vazio, torch.full_like(bx, 99.0), bx)
                by = torch.where(vazio, torch.full_like(by, 99.0), by)
                o2 = own.unsqueeze(1)
                self.obs_x[idx] = torch.where(o2, bx, self.obs_x[idx])
                self.obs_y[idx] = torch.where(o2, by, self.obs_y[idx])
                self.env_has_obst[idx] = self.env_has_obst[idx] | own

        # Falha na linha (gaps)
        if self.challenges_cfg["falha"]:
            self.env_has_falha[idx] = torch.rand(n, device=self.device) < prob
            self.gap_wp[idx] = torch.stack([pick_wp(24, 72), pick_wp(104, 156)], dim=1)
            self.gap_half[idx] = 2
        else:
            self.env_has_falha[idx] = False

        # Cruzamentos (90 deg or +/-25 deg tilted X-crossings)
        if self.challenges_cfg["cruzamento"]:
            self.env_has_cruz[idx] = torch.rand(n, device=self.device) < prob
            self.cross_wp[idx] = torch.stack([pick_wp(20, 80), pick_wp(100, 165)], dim=1)
            tilt = torch.where(
                torch.rand((n, 2), device=self.device) < 0.45,
                torch.where(torch.rand((n, 2), device=self.device) > 0.5, 0.44, -0.44),
                0.0,
            )
            self.cross_ang_off[idx] = tilt
        else:
            self.env_has_cruz[idx] = False

        # Faixa invertida
        if self.challenges_cfg["invertida"]:
            self.env_has_inv[idx] = torch.rand(n, device=self.device) < prob
            self.inv_wp[idx] = pick_wp(40, 150)
        else:
            self.env_has_inv[idx] = False

        # Sombras IR
        if self.challenges_cfg["sombra"]:
            active_s = torch.rand(n, device=self.device) < prob
            self.env_has_sombra[idx] = active_s
            ws = torch.stack([pick_wp(18, 65), pick_wp(70, 120), pick_wp(125, 175)], dim=1)
            sx = torch.gather(tx, 1, ws) + torch.empty((n, 3), device=self.device).uniform_(-0.08, 0.08)
            sy = torch.gather(ty, 1, ws) + torch.empty((n, 3), device=self.device).uniform_(-0.08, 0.08)
            self.shadow_x[idx] = torch.where(active_s.unsqueeze(1), sx, torch.full_like(sx, 99.0))
            self.shadow_y[idx] = torch.where(active_s.unsqueeze(1), sy, torch.full_like(sy, 99.0))
            self.shadow_rad[idx] = torch.empty((n, 3), device=self.device).uniform_(0.08, 0.17)
        else:
            self.env_has_sombra[idx] = False

        # Rampa (robo-sim.js: linear mult ~0.62, constant yaw drift desvioOmega)
        if self.challenges_cfg["rampa"]:
            self.env_has_rampa[idx] = torch.rand(n, device=self.device) < prob
            self.ramp_wp[idx] = pick_wp(35, 155)
            self.ramp_slope[idx] = torch.empty(n, device=self.device).uniform_(0.56, 0.70)
            signs_r = torch.where(torch.rand(n, device=self.device) > 0.5, 1.0, -1.0)
            self.ramp_omega[idx] = signs_r * torch.empty(n, device=self.device).uniform_(0.15, 0.30)
        else:
            self.env_has_rampa[idx] = False

        # Corredor (Gargalo / Labirinto)
        if self.challenges_cfg["gargalo"] or self.challenges_cfg["labirinto"]:
            if self.mode_preset == "labirinto":
                self.env_has_corr[idx] = True
                self.corr_wp[idx] = pick_wp(45, 145)
                self.corr_half_w[idx] = torch.empty(n, device=self.device).uniform_(0.24, 0.34)
            elif self.mode_preset == "slalom":
                self.env_has_corr[idx] = True
                self.corr_wp[idx] = pick_wp(45, 145)
                self.corr_half_w[idx] = torch.empty(n, device=self.device).uniform_(0.30, 0.38)
            else:
                self.env_has_corr[idx] = torch.rand(n, device=self.device) < prob
                self.corr_wp[idx] = pick_wp(45, 145)
                base_w = 0.19 - 0.06 * self.curriculum_scale
                self.corr_half_w[idx] = base_w if self.challenges_cfg["gargalo"] else (base_w + 0.04)
        else:
            self.env_has_corr[idx] = False

        # Mapa do usuario com largura de corredor definida: usa essa largura
        if self._use_df and self._cm_n > 0:
            cid = self.track_cid[idx]
            hw = self._cm_chw[cid.clamp(min=0)]
            own_c = (cid >= 0) & (hw > 0.0)
            if bool(own_c.any()):
                self.corr_half_w[idx] = torch.where(own_c, hw, self.corr_half_w[idx])
                self.env_has_corr[idx] = self.env_has_corr[idx] | own_c

        # Marcadores Verdes OBR
        if self.challenges_cfg["verde"]:
            self.env_has_verde[idx] = torch.rand(n, device=self.device) < prob
            self.green_wp[idx] = torch.stack([pick_wp(28, 76), pick_wp(108, 158)], dim=1)
            self.green_side[idx] = torch.where(
                torch.rand((n, 2), device=self.device) > 0.5,
                torch.ones((n, 2), device=self.device),
                -torch.ones((n, 2), device=self.device),
            )
        else:
            self.env_has_verde[idx] = False

        # Bifurcacao / Ramificacao (auxiliary loop branch diverging laterally up to 0.16 m)
        if self.challenges_cfg["ramif"]:
            active_r = torch.rand(n, device=self.device) < prob
            self.env_has_ramif[idx] = active_r
            rw0 = pick_wp(28, 148)
            k_offs = torch.arange(12, device=self.device, dtype=torch.long).unsqueeze(0)
            r_wps = (rw0.unsqueeze(1) + k_offs) % self.num_wp  # (n, 12)
            r_next = (r_wps + 1) % self.num_wp
            rx = torch.gather(tx, 1, r_wps)
            ry = torch.gather(ty, 1, r_wps)
            rtx = torch.gather(tx, 1, r_next) - rx
            rty = torch.gather(ty, 1, r_next) - ry
            rn = torch.sqrt(rtx * rtx + rty * rty + 1e-8)
            nx_b = -rty / rn
            ny_b = rtx / rn
            bow = torch.sin(torch.linspace(0.0, math.pi, 12, device=self.device)).unsqueeze(0)
            side_r = torch.where(torch.rand((n, 1), device=self.device) > 0.5, 0.16, -0.16)
            self.ramif_x[idx] = torch.where(active_r.unsqueeze(1), rx + side_r * bow * nx_b, 99.0)
            self.ramif_y[idx] = torch.where(active_r.unsqueeze(1), ry + side_r * bow * ny_b, 99.0)
        else:
            self.env_has_ramif[idx] = False
            self.ramif_x[idx] = 99.0
            self.ramif_y[idx] = 99.0

    def _misto_layout(self, idx: torch.Tensor, start_wp: torch.Tensor) -> None:
        """Divide a pista fechada em 3 trechos (linha, labirinto, cones) em ordem e tamanhos sorteados."""
        if self.mx_novo:
            self._misto_layout_novo(idx, start_wp)
            return
        n = int(idx.numel())
        dev = self.device
        perms = torch.tensor([[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], device=dev, dtype=torch.long)
        order = perms[torch.randint(0, 6, (n,), device=dev)]  # (n, 3)
        lens = torch.empty((n, 3), device=dev).uniform_(0.8, 1.4)
        lens = lens / lens.sum(dim=1, keepdim=True) * self.num_wp
        b1 = lens[:, 0].round().long()
        b2 = (lens[:, 0] + lens[:, 1]).round().long()
        wp = torch.arange(self.num_wp, device=dev, dtype=torch.long).unsqueeze(0)
        # o robo nasce 6 waypoints dentro do 1o trecho
        off = (wp - start_wp.unsqueeze(1) + 6) % self.num_wp  # (n, M)
        kind = torch.where(off < b1.unsqueeze(1), order[:, 0:1], torch.where(off < b2.unsqueeze(1), order[:, 1:2], order[:, 2:3]))
        self.mx_kind[idx] = kind
        self.mx_hw_lab[idx] = torch.empty(n, device=dev).uniform_(0.24, 0.34)
        self.mx_hw_cone[idx] = torch.empty(n, device=dev).uniform_(0.30, 0.38)

        # inicio e tamanho de cada trecho (em waypoints, a partir de start_wp - 6)
        seg_start = torch.stack([torch.zeros_like(b1), b1, b2], dim=1)
        seg_len = torch.stack([b1, b2 - b1, self.num_wp - b2], dim=1)
        pos_of = torch.argsort(order, dim=1)  # pos_of[:, k] = posicao (0..2) do trecho de tipo k
        base = (start_wp - 6).unsqueeze(1)
        lr = torch.arange(n, device=dev)
        c_pos = pos_of[:, 2]
        c0 = seg_start[lr, c_pos]
        cl = seg_len[lr, c_pos]
        l_pos = pos_of[:, 0]
        l0 = seg_start[lr, l_pos]
        ll = seg_len[lr, l_pos]
        frac = torch.tensor([[0.25, 0.50, 0.75]], device=dev)
        w_c = (base + (c0.unsqueeze(1).float() + cl.unsqueeze(1).float() * frac).round().long()) % self.num_wp  # (n, 3)
        w_l = (base.squeeze(1) + (l0.float() + 0.5 * ll.float()).round().long()) % self.num_wp  # (n,)
        tx = self.track_x[idx]
        ty = self.track_y[idx]

        def ponto_e_normal(w: torch.Tensor):
            wn = (w + 1) % self.num_wp
            px = torch.gather(tx, 1, w)
            py = torch.gather(ty, 1, w)
            dx = torch.gather(tx, 1, wn) - px
            dy = torch.gather(ty, 1, wn) - py
            dn = torch.sqrt(dx * dx + dy * dy + 1e-8)
            return px, py, -dy / dn, dx / dn

        px, py, nx, ny = ponto_e_normal(w_c)
        lado = torch.where(torch.rand((n, 1), device=dev) > 0.5, 1.0, -1.0) * torch.tensor([[1.0, -1.0, 1.0]], device=dev)
        lat = lado * torch.empty((n, 3), device=dev).uniform_(0.0, 0.07) + torch.empty((n, 3), device=dev).uniform_(-0.03, 0.03)
        ox_c = px + lat * nx
        oy_c = py + lat * ny
        lx, ly, _, _ = ponto_e_normal(w_l.unsqueeze(1))
        tem_l = torch.rand((n, 1), device=dev) < 0.6
        ox_l = torch.where(tem_l, lx, torch.full_like(lx, 99.0))
        oy_l = torch.where(tem_l, ly, torch.full_like(ly, 99.0))
        self.obs_x[idx] = torch.cat([ox_c, ox_l], dim=1)
        self.obs_y[idx] = torch.cat([oy_c, oy_l], dim=1)
        cs = self.curriculum_scale
        r_cone = torch.full((n, 3), 0.050 + 0.006 * cs, device=dev)
        r_bloco = torch.full((n, 1), 0.070 + 0.008 * cs, device=dev)
        self.obs_r[idx] = torch.cat([r_cone, r_bloco], dim=1)
        self.env_has_obst[idx] = True
        self.env_has_corr[idx] = False
        self.mx_far_steps[idx] = 0
        self._mx_free(idx)

    def _misto_layout_novo(self, idx: torch.Tensor, start_wp: torch.Tensor) -> None:
        """Misto com variacoes: 3..6 trechos por volta sem repetir vizinho (nem na emenda), especialista de um tipo,
        e trechos sem linha em campo aberto com portoes (paredes) e blocos/cones espalhados."""
        n = int(idx.numel())
        dev = self.device
        M = self.num_wp
        lr = torch.arange(n, device=dev)
        wp = torch.arange(M, device=dev, dtype=torch.long).unsqueeze(0)
        off = (wp - start_wp.unsqueeze(1) + 6) % M  # (n, M): o robo nasce 6 waypoints dentro do 1o trecho
        if self.mx_so >= 0:
            kind = torch.full((n, M), self.mx_so, device=dev, dtype=torch.long)
        else:
            Z = 6
            nz = torch.randint(3, Z + 1, (n,), device=dev) if self.mx_zonas <= 0 else torch.full((n,), min(Z, max(2, self.mx_zonas)), device=dev, dtype=torch.long)
            seq = torch.zeros((n, Z), device=dev, dtype=torch.long)
            seq[:, 0] = torch.randint(0, 3, (n,), device=dev)
            for j in range(1, Z):
                seq[:, j] = (seq[:, j - 1] + torch.randint(1, 3, (n,), device=dev)) % 3
            li = nz - 1
            last = seq[lr, li]
            prev = seq[lr, li - 1]
            first = seq[:, 0]
            fix = torch.where(prev != first, 3 - prev - first, (prev + 1) % 3)
            seq[lr, li] = torch.where(last == first, fix, last)
            lens = torch.empty((n, Z), device=dev).uniform_(0.8, 1.4) * (torch.arange(Z, device=dev).unsqueeze(0) < nz.unsqueeze(1)).float()
            lens = lens / lens.sum(dim=1, keepdim=True) * M
            cum = torch.cumsum(lens, dim=1)
            zi = (off.unsqueeze(2).float() >= cum.unsqueeze(1)).sum(dim=2)
            zi = torch.minimum(zi, li.unsqueeze(1))
            kind = torch.gather(seq, 1, zi)
        self.mx_kind[idx] = kind
        self.mx_claro[idx] = torch.rand(n, device=dev) < self.mx_p_claro
        tx_ = self.track_x[idx]
        ty_ = self.track_y[idx]
        wp_len = torch.sqrt((tx_.roll(-1, 1) - tx_) ** 2 + (ty_.roll(-1, 1) - ty_) ** 2).mean(dim=1)  # (n,) m por waypoint
        if self.mx_trans_m is not None:
            self.mx_trans_t[idx] = torch.clamp(torch.round(float(self.mx_trans_m) / wp_len), 4, 40).long()
        if self.mx_campo:
            self.mx_hw_lab[idx] = torch.empty(n, device=dev).uniform_(self.mx_hw[0], self.mx_hw[1])
            if self.mx_hw_larga is not None:
                larga = torch.empty(n, device=dev).uniform_(self.mx_hw_larga[0], self.mx_hw_larga[1])
                self.mx_hw_lab[idx] = torch.where(wp_len > 0.10, larga, self.mx_hw_lab[idx])
            self.mx_hw_cone[idx] = self.mx_hw_lab[idx]
        else:
            self.mx_hw_lab[idx] = torch.empty(n, device=dev).uniform_(0.24, 0.34)
            self.mx_hw_cone[idx] = torch.empty(n, device=dev).uniform_(0.30, 0.38)
        hw = self.mx_hw_cone[idx].unsqueeze(1)
        tx = self.track_x[idx]
        ty = self.track_y[idx]

        def ponto_e_normal(w: torch.Tensor):
            wn = (w + 1) % M
            px = torch.gather(tx, 1, w)
            py = torch.gather(ty, 1, w)
            dx = torch.gather(tx, 1, wn) - px
            dy = torch.gather(ty, 1, wn) - py
            dn = torch.sqrt(dx * dx + dy * dy + 1e-8)
            return px, py, -dy / dn, dx / dn

        # obstaculos redondos: 12 candidatos a cada 16 waypoints
        K = self.k_obs
        j = torch.arange(K, device=dev)
        if self.mx_obst_m is not None:
            passo = torch.clamp(torch.round(float(self.mx_obst_m) / wp_len), min=1).long().unsqueeze(1)  # (n,1)
            pos = 14 + passo * j.unsqueeze(0)
            valido = pos < (M - 6)
            wc = (start_wp.unsqueeze(1) + torch.where(valido, pos, torch.zeros_like(pos) + 14)) % M
        else:
            valido = None
            wc = (start_wp.unsqueeze(1) + 14 + self.mx_obst_passo * j.unsqueeze(0)) % M
        kc = torch.gather(kind, 1, wc)
        px, py, nx, ny = ponto_e_normal(wc)
        u = torch.rand((n, K), device=dev)
        cs = self.curriculum_scale
        r_cone = 0.050 + 0.006 * cs
        r_bloco = 0.070 + 0.008 * cs
        cone = torch.rand((n, K), device=dev) < 0.5
        if self.mx_campo:
            lat_free = (torch.rand((n, K), device=dev) * 2.0 - 1.0) * torch.clamp(hw - self.mx_lat_obs, min=0.05)
            if self.mx_p_lab is None:
                p_lab = torch.where((j % 3 == 0).unsqueeze(0), 0.30, 0.0)  # longe dos portoes
            else:
                p_lab = torch.full((1, K), float(self.mx_p_lab), device=dev)
            tem = torch.where(kc == 0, u < self.mx_p_linha, torch.where(kc == 2, u < self.mx_p_cones, u < p_lab))
            lat = torch.where(kc == 0, torch.empty((n, K), device=dev).uniform_(-0.01, 0.01), lat_free)
            rad = torch.where(kc == 0, torch.full_like(u, r_bloco), torch.where(cone, torch.full_like(u, r_cone), torch.full_like(u, r_bloco)))
        else:
            sinal = torch.where((j % 2 == 0).unsqueeze(0), 1.0, -1.0) * torch.where(torch.rand((n, 1), device=dev) > 0.5, 1.0, -1.0)
            lat_c = sinal * torch.empty((n, K), device=dev).uniform_(0.0, 0.07) + torch.empty((n, K), device=dev).uniform_(-0.03, 0.03)
            tem = torch.where(kc == 0, u < 0.25, torch.where(kc == 2, u < 0.9, torch.zeros_like(u, dtype=torch.bool)))
            lat = torch.where(kc == 0, torch.zeros_like(u), lat_c)
            rad = torch.where(kc == 0, torch.full_like(u, r_bloco), torch.full_like(u, r_cone))
        if valido is not None:
            tem = tem & valido
        self.obs_x[idx] = torch.where(tem, px + lat * nx, torch.full_like(px, 99.0))
        self.obs_y[idx] = torch.where(tem, py + lat * ny, torch.full_like(py, 99.0))
        self.obs_r[idx] = rad
        # portoes (so no campo): 8 posicoes a cada 24 waypoints; parede de cada lado da passagem (as vezes so de um)
        if self.mx_campo:
            G = self.n_walls // 2
            g = torch.arange(G, device=dev)
            if self.mx_portao_m is not None:
                gp = torch.clamp(torch.round(float(self.mx_portao_m) / wp_len), min=1).long().unsqueeze(1)
                gpos = 26 + gp * g.unsqueeze(0)
                g_ok = gpos < (M - 6)
                wg = (start_wp.unsqueeze(1) + torch.where(g_ok, gpos, torch.zeros_like(gpos) + 26)) % M
            else:
                g_ok = None
                wg = (start_wp.unsqueeze(1) + 26 + self.mx_portao_passo * g.unsqueeze(0)) % M
            kg = torch.gather(kind, 1, wg)
            gx, gy, gnx, gny = ponto_e_normal(wg)
            tem_g = (kg == 1) & (torch.rand((n, G), device=dev) < self.mx_portao_p)
            if g_ok is not None:
                tem_g = tem_g & g_ok
            c = (torch.rand((n, G), device=dev) * 2.0 - 1.0) * torch.clamp(hw - 0.30, min=0.0)
            w = torch.empty((n, G), device=dev).uniform_(self.mx_portao_w[0], self.mx_portao_w[1])
            borda = hw + (float(self.mx_borda) if self.mx_borda is not None else 0.15)
            so_um = torch.rand((n, G), device=dev)
            tem_a = tem_g & (so_um > 0.125)
            tem_b = tem_g & ((so_um < 0.125) | (so_um > 0.25))
            a0, a1 = -borda.expand(-1, G), c - 0.5 * w
            b0, b1 = c + 0.5 * w, borda.expand(-1, G)

            def seg(l0, l1, ok):
                x0 = torch.where(ok, gx + l0 * gnx, torch.full_like(gx, 99.0))
                y0 = torch.where(ok, gy + l0 * gny, torch.full_like(gy, 99.0))
                x1 = torch.where(ok, gx + l1 * gnx, torch.full_like(gx, 99.0))
                y1 = torch.where(ok, gy + l1 * gny, torch.full_like(gy, 99.0))
                return torch.stack([x0, y0, x1, y1], dim=2)

            self.mx_wall[idx] = torch.cat([seg(a0, a1, tem_a), seg(b0, b1, tem_b)], dim=1)
        self.env_has_obst[idx] = True
        self.env_has_corr[idx] = False
        self.mx_far_steps[idx] = 0
        self.mx_band_steps[idx] = 0
        self._mx_free(idx)

    def _mx_wall_hit(self) -> torch.Tensor:
        """Campo: robo encostou numa parede de portao (distancia do centro ao segmento < raio do robo)."""
        wl = self.mx_wall
        d2 = self._seg_min_dist2(self.sim.x.unsqueeze(1), self.sim.y.unsqueeze(1), wl[:, :, 0], wl[:, :, 1], wl[:, :, 2], wl[:, :, 3])
        return d2.squeeze(1) < (self.robot_radius ** 2)

    def _mx_free(self, idx: torch.Tensor | None = None) -> torch.Tensor:
        """Misto: True quando o waypoint atual e trecho sem linha (labirinto/cones); ajusta a largura do corredor."""
        if idx is None:
            k = torch.gather(self.mx_kind, 1, self.wp_idx.unsqueeze(1)).squeeze(1)
            self.corr_half_w = torch.where(k == 1, self.mx_hw_lab, self.mx_hw_cone)
            return k > 0
        k = torch.gather(self.mx_kind[idx], 1, self.wp_idx[idx].unsqueeze(1)).squeeze(1)
        self.corr_half_w[idx] = torch.where(k == 1, self.mx_hw_lab[idx], self.mx_hw_cone[idx])
        return k > 0

    def reset(self) -> torch.Tensor:
        self._reset_indices(self._idx_range)
        return self._get_obs()

    def _reset_mask(self, mask: torch.Tensor) -> None:
        idx = torch.nonzero(mask, as_tuple=False).squeeze(-1)
        if idx.numel() > 0:
            self._reset_indices(idx)

    def _reset_indices(self, idx: torch.Tensor) -> None:
        n = int(idx.numel())
        if n == 0:
            return
        self._generate_tracks(idx)
        start_wp = torch.randint(0, self.num_wp, (n,), device=self.device)
        next_wp = (start_wp + self.track_dir[idx].long()) % self.num_wp

        tx = self.track_x[idx]
        ty = self.track_y[idx]
        local_range = torch.arange(n, device=self.device)
        x0 = tx[local_range, start_wp]
        y0 = ty[local_range, start_wp]
        dx = tx[local_range, next_wp] - x0
        dy = ty[local_range, next_wp] - y0
        theta0 = torch.atan2(dy, dx)

        if self.randomize:
            theta0 = wrap_angle(theta0 + torch.empty(n, device=self.device).uniform_(-0.15, 0.15))

        self.sim.reset_indices(idx, x0, y0, theta0)
        self.wp_idx[idx] = start_wp
        self.start_theta[idx] = theta0
        self.prev_u[idx] = 0.0
        self.last_err[idx] = 0.0
        self.detour_yaw[idx] = 0.0
        self.off_line_time[idx] = 0.0
        self.us_hist[idx] = 0.0
        self.yaw_f1[idx] = 0.0
        self.yaw_f3[idx] = 0.0
        self.us_ema[idx] = 0.0
        self.awaiting_reacquire[idx] = False
        self.prev_line_dist[idx] = 0.0
        self.last_omega[idx] = 0.0
        self.last_bumper[idx] = 0.0
        self.steps[idx] = 0
        self.off_line_steps[idx] = 0
        self.obs_cleared[idx] = False
        self.obs_approached[idx] = False
        self.wrong_way_steps[idx] = 0

        self._populate_challenges(idx, start_wp)
        if self.misto:
            self._misto_layout(idx, start_wp)

    def _track_tangent_and_lat_err(
        self, idx: torch.Tensor | None = None
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        """Return (nearest_wp, track_tangent_angle, signed_lateral_offset)."""
        if idx is None:
            sx = self.sim.x
            sy = self.sim.y
            track_x = self.track_x
            track_y = self.track_y
            track_dir = self.track_dir
            cur_wp = self.wp_idx
            idx_range = self._idx_range
        else:
            sx = self.sim.x[idx]
            sy = self.sim.y[idx]
            track_x = self.track_x[idx]
            track_y = self.track_y[idx]
            track_dir = self.track_dir[idx]
            cur_wp = self.wp_idx[idx]
            idx_range = torch.arange(int(idx.numel()), device=self.device, dtype=torch.long)

        if self.challenges_cfg["loop"]:
            cand_wp = (cur_wp.unsqueeze(1) + self.local_wp_offsets.unsqueeze(0)) % self.num_wp
            cx = torch.gather(track_x, 1, cand_wp)
            cy = torch.gather(track_y, 1, cand_wp)
            d2_loc = (cx - sx.unsqueeze(1)) ** 2 + (cy - sy.unsqueeze(1)) ** 2
            new_wp = torch.gather(cand_wp, 1, d2_loc.argmin(dim=1).unsqueeze(1)).squeeze(1)
        else:
            dx = track_x - sx.unsqueeze(1)
            dy = track_y - sy.unsqueeze(1)
            d2 = dx * dx + dy * dy
            new_wp = d2.argmin(dim=1)

        wx = track_x[idx_range, new_wp]
        wy = track_y[idx_range, new_wp]

        next_wp = (new_wp + track_dir.long()) % self.num_wp
        tx = track_x[idx_range, next_wp] - wx
        ty = track_y[idx_range, next_wp] - wy
        t_norm = torch.sqrt(tx * tx + ty * ty + 1e-8)
        tang_x = tx / t_norm
        tang_y = ty / t_norm
        tang_ang = torch.atan2(tang_y, tang_x)
        # Left normal (-tang_y, tang_x)
        lat_off = (sx - wx) * (-tang_y) + (sy - wy) * tang_x
        return new_wp, tang_ang, lat_off

    def _seg_min_dist2(
        self,
        wx: torch.Tensor,
        wy: torch.Tensor,
        ax: torch.Tensor,
        ay: torch.Tensor,
        bx: torch.Tensor,
        by: torch.Tensor,
        seg_mask_zero: torch.Tensor | None = None,
    ) -> torch.Tensor:
        """Compute squared min distance from ``(n, 8)`` points to ``(n, S)`` segments -> ``(n, 8)``."""
        abx = bx - ax
        aby = by - ay
        ab_len2 = torch.clamp(abx * abx + aby * aby, min=1e-8)
        px = wx.unsqueeze(2) - ax.unsqueeze(1)
        py = wy.unsqueeze(2) - ay.unsqueeze(1)
        t = torch.clamp((px * abx.unsqueeze(1) + py * aby.unsqueeze(1)) / ab_len2.unsqueeze(1), 0.0, 1.0)
        cx = ax.unsqueeze(1) + t * abx.unsqueeze(1)
        cy = ay.unsqueeze(1) + t * aby.unsqueeze(1)
        dist2 = (wx.unsqueeze(2) - cx) ** 2 + (wy.unsqueeze(2) - cy) ** 2
        if seg_mask_zero is not None:
            dist2 = torch.where(seg_mask_zero.unsqueeze(1), torch.full_like(dist2, 99.0), dist2)
        return dist2.min(dim=2).values

    def _compute_sensor_readings(
        self, idx: torch.Tensor | None = None
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor | None, torch.Tensor | None, torch.Tensor | None]:
        """Compute (8 IR, bar center dist, in_gap_mask, nearest_obs_clearance, obs_dx, obs_dy, od2)."""
        if idx is None:
            n = self.num_envs
            sx = self.sim.x
            sy = self.sim.y
            stheta = self.sim.theta
            track_x = self.track_x
            track_y = self.track_y
            wp_idx = self.wp_idx
            line_sigma = self.line_sigma
            sensor_bias = self.sensor_bias
            wx, wy = self.sim.local_to_world(
                self.sensor_lx.expand(n, 8),
                self.sensor_ly.expand(n, 8),
            )  # (N, 8)
        else:
            n = int(idx.numel())
            sx = self.sim.x[idx]
            sy = self.sim.y[idx]
            stheta = self.sim.theta[idx]
            track_x = self.track_x[idx]
            track_y = self.track_y[idx]
            wp_idx = self.wp_idx[idx]
            line_sigma = self.line_sigma[idx]
            sensor_bias = self.sensor_bias[idx]
            c = torch.cos(stheta).unsqueeze(-1)
            s = torch.sin(stheta).unsqueeze(-1)
            wx = sx.unsqueeze(-1) + self.sensor_lx.expand(n, 8) * c - self.sensor_ly.expand(n, 8) * s
            wy = sy.unsqueeze(-1) + self.sensor_lx.expand(n, 8) * s + self.sensor_ly.expand(n, 8) * c

        if self.line_free_mode:
            ir = torch.full((n, 8), 0.93, device=self.device, dtype=torch.float32)
            if self.randomize:
                ir = torch.clamp(ir + sensor_bias + torch.randn_like(ir) * 0.02, 0.0, 1.0)
            center_dist = torch.zeros(n, device=self.device, dtype=torch.float32)
            in_gap = torch.zeros(n, device=self.device, dtype=torch.bool)
        else:
            seg_idx = (wp_idx.unsqueeze(1) + self.win_offsets.unsqueeze(0)) % self.num_wp
            seg_next = (seg_idx + 1) % self.num_wp
            ax = torch.gather(track_x, 1, seg_idx)
            ay = torch.gather(track_y, 1, seg_idx)
            bx = torch.gather(track_x, 1, seg_next)
            by = torch.gather(track_y, 1, seg_next)

            # Challenge 1: Spatial per-sensor gap on segments inside [gap_wp - gap_half, gap_wp + gap_half]
            if self.challenges_cfg["falha"]:
                gap_wp = self.gap_wp if idx is None else self.gap_wp[idx]
                gap_half = self.gap_half if idx is None else self.gap_half[idx]
                env_has_falha = self.env_has_falha if idx is None else self.env_has_falha[idx]
                seg_gap0 = self._wp_in_zone(seg_idx, gap_wp[:, 0:1], gap_half.unsqueeze(1))
                seg_gap1 = self._wp_in_zone(seg_idx, gap_wp[:, 1:2], gap_half.unsqueeze(1))
                seg_in_gap = env_has_falha.unsqueeze(1) & (seg_gap0 | seg_gap1)
                g0 = self._wp_in_zone(wp_idx, gap_wp[:, 0], gap_half)
                g1 = self._wp_in_zone(wp_idx, gap_wp[:, 1], gap_half)
                in_gap = env_has_falha & (g0 | g1)
            else:
                seg_in_gap = None
                in_gap = torch.zeros(n, device=self.device, dtype=torch.bool)

            min_d2 = self._seg_min_dist2(wx, wy, ax, ay, bx, by, seg_mask_zero=seg_in_gap)

            # Loop self-crossing branch (~num_wp//2 away)
            if self.challenges_cfg["loop"]:
                opp_idx = (wp_idx.unsqueeze(1) + (self.num_wp // 2) + self.loop_cross_offsets.unsqueeze(0)) % self.num_wp
                opp_next = (opp_idx + 1) % self.num_wp
                oax = torch.gather(track_x, 1, opp_idx)
                oay = torch.gather(track_y, 1, opp_idx)
                obx = torch.gather(track_x, 1, opp_next)
                oby = torch.gather(track_y, 1, opp_next)
                loop_d2 = self._seg_min_dist2(wx, wy, oax, oay, obx, oby)
                min_d2 = torch.minimum(min_d2, loop_d2)

            # Bifurcation / Ramificacao auxiliary branch
            if self.challenges_cfg["ramif"]:
                env_has_r = self.env_has_ramif if idx is None else self.env_has_ramif[idx]
                rx_b = self.ramif_x if idx is None else self.ramif_x[idx]
                ry_b = self.ramif_y if idx is None else self.ramif_y[idx]
                r_d2 = self._seg_min_dist2(wx, wy, rx_b[:, :-1], ry_b[:, :-1], rx_b[:, 1:], ry_b[:, 1:])
                r_d2 = torch.where(env_has_r.unsqueeze(1), r_d2, torch.full_like(r_d2, 99.0))
                min_d2 = torch.minimum(min_d2, r_d2)

            min_dist = torch.sqrt(torch.clamp(min_d2, min=0.0))  # (n, 8)

            # Challenge 2: Geometric perpendicular / tilted X-crossing (no artificial center peak)
            if self.challenges_cfg["cruzamento"]:
                cross_wp = self.cross_wp if idx is None else self.cross_wp[idx]
                cross_ang_off = self.cross_ang_off if idx is None else self.cross_ang_off[idx]
                env_has_cruz = self.env_has_cruz if idx is None else self.env_has_cruz[idx]
                c_next = (cross_wp + 1) % self.num_wp
                cx_0 = torch.gather(track_x, 1, cross_wp)
                cy_0 = torch.gather(track_y, 1, cross_wp)
                cdx = torch.gather(track_x, 1, c_next) - cx_0
                cdy = torch.gather(track_y, 1, c_next) - cy_0
                c_ang = torch.atan2(cdy, cdx) + (0.5 * math.pi) + cross_ang_off
                ux = torch.cos(c_ang) * 0.18
                uy = torch.sin(c_ang) * 0.18
                cr_d2 = self._seg_min_dist2(wx, wy, cx_0 - ux, cy_0 - uy, cx_0 + ux, cy_0 + uy)
                cr_d2 = torch.where(env_has_cruz.unsqueeze(1), cr_d2, torch.full_like(cr_d2, 99.0))
                min_dist = torch.minimum(min_dist, torch.sqrt(torch.clamp(cr_d2, min=0.0)))

            # Flat-top boxcar line reflectance profile matching robo-sim.js 4.5 cm black tape
            ir = torch.exp(-0.5 * (torch.clamp(min_dist - 0.0225, min=0.0) / line_sigma) ** 2)

            # OBR green markers also reflect mid-gray on outer IR sensors in robo-sim.js
            if self.challenges_cfg["verde"]:
                gcues = self._compute_green_cues(idx=idx)
                ir_l = torch.where(gcues[:, 0:1] > 0.5, torch.maximum(ir[:, 0:1], torch.full_like(ir[:, 0:1], 0.50)), ir[:, 0:1])
                ir_r = torch.where(gcues[:, 1:2] > 0.5, torch.maximum(ir[:, 7:8], torch.full_like(ir[:, 7:8], 0.50)), ir[:, 7:8])
                ir = torch.cat([ir_l, ir[:, 1:7], ir_r], dim=1)

            # Challenge 3: Spatial inverted band (each sensor flips within 0.28 m of inv_wp)
            if self.challenges_cfg["invertida"]:
                inv_wp = self.inv_wp if idx is None else self.inv_wp[idx]
                env_has_inv = self.env_has_inv if idx is None else self.env_has_inv[idx]
                l_idx = torch.arange(n, device=self.device)
                ix_c = track_x[l_idx, inv_wp].unsqueeze(1)
                iy_c = track_y[l_idx, inv_wp].unsqueeze(1)
                in_inv_s = env_has_inv.unsqueeze(1) & (((wx - ix_c) ** 2 + (wy - iy_c) ** 2) < (0.28 ** 2))
                ir = torch.where(in_inv_s, 1.0 - ir, ir)

            # Challenge 4: Sombra IR (radial blend toward shadow gray)
            if self.challenges_cfg["sombra"]:
                sh_x = self.shadow_x if idx is None else self.shadow_x[idx]
                sh_y = self.shadow_y if idx is None else self.shadow_y[idx]
                sh_rad = self.shadow_rad if idx is None else self.shadow_rad[idx]
                env_has_sh = self.env_has_sombra if idx is None else self.env_has_sombra[idx]
                sd2 = (wx.unsqueeze(2) - sh_x.unsqueeze(1)) ** 2 + (wy.unsqueeze(2) - sh_y.unsqueeze(1)) ** 2
                in_sh = ((sd2 < (sh_rad.unsqueeze(1) ** 2)).any(dim=2)) & env_has_sh.unsqueeze(1)
                ir = torch.where(in_sh, ir * 0.52 + 0.42 * 0.48, ir)

            if self.randomize:
                ir = ir + sensor_bias + torch.randn_like(ir) * 0.025
            ir = torch.clamp(ir, 0.0, 1.0)
            center_dist = 0.5 * (min_dist[:, 3] + min_dist[:, 4])
            if self.misto:
                free = self._mx_free(idx)
                dark = torch.full_like(ir, 0.93)
                if self.mx_campo:
                    hw_s = self.corr_half_w if idx is None else self.corr_half_w[idx]
                    dark = torch.where(min_dist < hw_s.unsqueeze(1), dark, torch.full_like(dark, 0.08))
                    if self.mx_p_claro > 0:
                        claro_s = self.mx_claro if idx is None else self.mx_claro[idx]
                        dark = torch.where(claro_s.unsqueeze(1), torch.zeros_like(dark), dark)
                if self.randomize:
                    dark = torch.clamp(dark + sensor_bias + torch.randn_like(dark) * 0.02, 0.0, 1.0)
                ir = torch.where(free.unsqueeze(1), dark, ir)
                center_dist = torch.where(free, torch.zeros_like(center_dist), center_dist)

        # Robot clearance to nearest obstacle
        if self._has_any_obst:
            obs_x = self.obs_x if idx is None else self.obs_x[idx]
            obs_y = self.obs_y if idx is None else self.obs_y[idx]
            obs_r = self.obs_r if idx is None else self.obs_r[idx]
            obs_dx = sx.unsqueeze(1) - obs_x
            obs_dy = sy.unsqueeze(1) - obs_y
            od2 = obs_dx * obs_dx + obs_dy * obs_dy
            obs_dist = torch.sqrt(torch.clamp(od2, min=0.0)) - (self.robot_radius + obs_r)
            min_obs_clear = obs_dist.min(dim=1).values
        else:
            obs_dx = None
            obs_dy = None
            od2 = None
            min_obs_clear = self._full_99_n if idx is None else torch.full((n,), 99.0, device=self.device, dtype=torch.float32)

        return ir, center_dist, in_gap, min_obs_clear, obs_dx, obs_dy, od2

    def _compute_ultrasonic_prox(
        self,
        in_corr: torch.Tensor,
        tang_ang: torch.Tensor,
        lat_off: torch.Tensor,
        idx: torch.Tensor | None = None,
        angles: torch.Tensor | None = None,
    ) -> torch.Tensor:
        """Return (n, k_beams) normalized proximity [0, 1] for requested beam angles."""
        if idx is None:
            n = self.num_envs
            sx = self.sim.x
            sy = self.sim.y
            stheta = self.sim.theta
            obs_x = self.obs_x
            obs_y = self.obs_y
            obs_r = self.obs_r
            corr_hw = self.corr_half_w
        else:
            n = int(idx.numel())
            sx = self.sim.x[idx]
            sy = self.sim.y[idx]
            stheta = self.sim.theta[idx]
            obs_x = self.obs_x[idx]
            obs_y = self.obs_y[idx]
            obs_r = self.obs_r[idx]
            corr_hw = self.corr_half_w[idx]

        borda_on = None
        if self.mx_campo:
            if self.mx_borda is not None:
                borda_on = in_corr.clone()  # no trecho sem linha: parede alem da faixa branca (como no site)
            in_corr = torch.zeros_like(in_corr)  # a borda da faixa e chao, nao parede
        ang_use = self.us_angles if angles is None else angles
        k_beams = int(ang_use.numel())
        k_rays = k_beams * 3
        base_angles = stheta.unsqueeze(1) + ang_use.unsqueeze(0)  # (n, k_beams)
        sub_angles = (base_angles.unsqueeze(2) + self.us_cone_offsets.view(1, 1, 3)).reshape(n, k_rays)  # (n, k_rays)
        ray_dx = torch.cos(sub_angles)
        ray_dy = torch.sin(sub_angles)
        rox = sx + 0.08 * torch.cos(stheta)
        roy = sy + 0.08 * torch.sin(stheta)
        ray_ox = rox.unsqueeze(1).expand(-1, k_rays)
        ray_oy = roy.unsqueeze(1).expand(-1, k_rays)

        min_dist = torch.full((n, k_rays), self.us_max_range, device=self.device, dtype=torch.float32)

        if self._has_any_obst:
            d_obs = ray_circle_distance(
                ray_ox.unsqueeze(2),
                ray_oy.unsqueeze(2),
                ray_dx.unsqueeze(2),
                ray_dy.unsqueeze(2),
                obs_x.unsqueeze(1),
                obs_y.unsqueeze(1),
                obs_r.unsqueeze(1),
                self.us_max_range,
            )  # (n, 9, K_OBS)
            min_dist = torch.minimum(min_dist, d_obs.min(dim=2).values)

        if self.mx_campo:
            wl = self.mx_wall if idx is None else self.mx_wall[idx]
            d_w = ray_segment_distance(
                ray_ox.unsqueeze(2), ray_oy.unsqueeze(2), ray_dx.unsqueeze(2), ray_dy.unsqueeze(2),
                wl[:, :, 0].unsqueeze(1), wl[:, :, 1].unsqueeze(1), wl[:, :, 2].unsqueeze(1), wl[:, :, 3].unsqueeze(1),
                self.us_max_range,
            )
            min_dist = torch.minimum(min_dist, d_w.min(dim=2).values)
            if borda_on is not None:
                # paredes laterais em lat = +-(hw + borda), retas paralelas a tangente local
                W = (corr_hw + float(self.mx_borda)).unsqueeze(1)
                lat_o = (lat_off + 0.08 * torch.sin(stheta - tang_ang)).unsqueeze(1)
                sl = torch.sin(sub_angles - tang_ang.unsqueeze(1))
                big = torch.full_like(sl, self.us_max_range)
                d_esq = torch.where(sl > 1e-3, (W - lat_o) / sl.clamp(min=1e-3), big)
                d_dir = torch.where(sl < -1e-3, (-W - lat_o) / sl.clamp(max=-1e-3), big)
                d_b = torch.clamp(torch.minimum(d_esq, d_dir), 0.0, self.us_max_range)
                min_dist = torch.where(borda_on.unsqueeze(1), torch.minimum(min_dist, d_b), min_dist)

        if self._use_df:
            # Marcha do raio (passo 3 cm + interpolacao no cruzamento) no campo de distancia ao eixo: parede onde a distancia passa de corr_half_w.
            df = self.track_df if idx is None else self.track_df[idx]
            st = self._us_march.view(1, 1, -1)
            px = ray_ox.unsqueeze(2) + ray_dx.unsqueeze(2) * st
            py = ray_oy.unsqueeze(2) + ray_dy.unsqueeze(2) * st
            dax = self._df_sample(df, px, py)  # (n, k_rays, S)
            d_org = self._df_sample(df, ray_ox[:, :1], ray_oy[:, :1])  # (n, 1)
            hw = corr_hw.view(n, 1, 1)
            outside = dax > hw
            has = outside.any(dim=2)
            k = outside.float().argmax(dim=2)  # primeira amostra fora do corredor
            d1 = torch.gather(dax, 2, k.unsqueeze(2)).squeeze(2)
            d0 = torch.where(k > 0, torch.gather(dax, 2, (k - 1).clamp(min=0).unsqueeze(2)).squeeze(2), d_org.expand(-1, k_rays))
            t = torch.clamp((corr_hw.view(n, 1) - d0) / torch.clamp(d1 - d0, min=1e-4), 0.0, 1.0)
            d_hit = (k.float() + t) * self._us_step  # amostra k esta a (k+1)*passo; a anterior a k*passo
            d_hit = torch.where(d_org.expand(-1, k_rays) > corr_hw.view(n, 1), torch.zeros_like(d_hit), d_hit)
            d_wall = torch.where(has, d_hit, torch.full_like(d_hit, self.us_max_range))
            min_dist = torch.where(in_corr.unsqueeze(1), torch.minimum(min_dist, d_wall), min_dist)

        beam_dist = min_dist.view(n, k_beams, 3).min(dim=2).values
        prox = torch.clamp(1.0 - (beam_dist / self.us_max_range), 0.0, 1.0)
        if self.randomize:
            prox = torch.clamp(prox + torch.randn_like(prox) * 0.015, 0.0, 1.0)
        return prox

    def _compute_green_cues(self, idx: torch.Tensor | None = None) -> torch.Tensor:
        """Return (n, 2) [left_green, right_green] in [0, 1]."""
        n = self.num_envs if idx is None else int(idx.numel())
        out = torch.zeros((n, 2), device=self.device, dtype=torch.float32)
        if not self.challenges_cfg["verde"]:
            return out
        env_has_verde = self.env_has_verde if idx is None else self.env_has_verde[idx]
        wp_idx = self.wp_idx if idx is None else self.wp_idx[idx]
        green_wp = self.green_wp if idx is None else self.green_wp[idx]
        green_side = self.green_side if idx is None else self.green_side[idx]
        z0 = env_has_verde & self._wp_in_zone(wp_idx, green_wp[:, 0], 2)
        z1 = env_has_verde & self._wp_in_zone(wp_idx, green_wp[:, 1], 2)
        s0 = green_side[:, 0]
        s1 = green_side[:, 1]
        left = (z0 & (s0 > 0)) | (z1 & (s1 > 0))
        right = (z0 & (s0 < 0)) | (z1 & (s1 < 0))
        out[:, 0] = left.float()
        out[:, 1] = right.float()
        return out

    def _update_last_err(self, ir: torch.Tensor, idx: torch.Tensor | None = None) -> torch.Tensor:
        inv_bg = ir.sum(dim=1) > 4.5
        eff = torch.where(inv_bg.unsqueeze(1), 1.0 - ir, ir)
        eff_max = eff.max(dim=1).values
        sees_line = eff_max > 0.25
        eff_sum = torch.clamp(eff.sum(dim=1), min=1e-4)
        err = (eff * self.ir_pos_weights).sum(dim=1) / eff_sum
        if idx is None:
            self.last_err = torch.where(sees_line, err, self.last_err)
        else:
            self.last_err[idx] = torch.where(sees_line, err, self.last_err[idx])
        return eff_max

    def _build_obs(
        self,
        ir: torch.Tensor,
        in_corr: torch.Tensor,
        tang_ang: torch.Tensor,
        lat_off: torch.Tensor,
        us_prox: torch.Tensor | None = None,
        idx: torch.Tensor | None = None,
    ) -> torch.Tensor:
        if idx is None:
            prev_u = self.prev_u
            last_err = self.last_err
            detour_yaw = self.detour_yaw
            off_line_time = self.off_line_time
            last_omega = self.last_omega
            stheta = self.sim.theta
            start_theta = self.start_theta
            last_bumper = self.last_bumper
        else:
            prev_u = self.prev_u[idx]
            last_err = self.last_err[idx]
            detour_yaw = self.detour_yaw[idx]
            off_line_time = self.off_line_time[idx]
            last_omega = self.last_omega[idx]
            stheta = self.sim.theta[idx]
            start_theta = self.start_theta[idx]
            last_bumper = self.last_bumper[idx]

        parts = [ir, prev_u, last_err.unsqueeze(1)]
        if self.sensors_cfg["ultrassom"]:
            if us_prox is None:
                us_prox = self._compute_ultrasonic_prox(in_corr, tang_ang, lat_off, idx=idx)
            parts.append(us_prox)
            if self.us_memory:
                # giro estimado pelos ultimos comandos (o robo real nao tem giroscopio): igual ao .ino exportado
                omega_est = 0.80 * (prev_u[:, 1] - prev_u[:, 0]) * (self.sim.max_speed / 0.153)
                omega_norm = torch.clamp(omega_est / (2.0 * math.pi), -1.0, 1.0).unsqueeze(1)
                us_bal = (us_prox[:, 0] - us_prox[:, 2]).unsqueeze(1)
                h = self.us_hist if idx is None else self.us_hist[idx]
                parts.extend([omega_norm, us_bal, h[:, 3, :], h[:, 6, :], h[:, 9, :]])
                if self.long_memory:
                    y1 = self.yaw_f1 if idx is None else self.yaw_f1[idx]
                    y3 = self.yaw_f3 if idx is None else self.yaw_f3[idx]
                    ue = self.us_ema if idx is None else self.us_ema[idx]
                    parts.extend([torch.clamp(y1 / math.pi, -1.0, 1.0).unsqueeze(1),
                                  torch.clamp(y3 / math.pi, -1.0, 1.0).unsqueeze(1), ue])
            else:
                dy_norm = torch.clamp(detour_yaw / (0.5 * math.pi), -1.0, 1.0).unsqueeze(1)
                olt_norm = torch.clamp(off_line_time / 1.5, 0.0, 1.0).unsqueeze(1)
                parts.extend([dy_norm, olt_norm])
        if self.sensors_cfg["gyro"]:
            g_vel = torch.clamp(last_omega / (2.0 * math.pi), -1.0, 1.0).unsqueeze(1)
            g_yaw = torch.clamp(wrap_angle(stheta - start_theta) / math.pi, -1.0, 1.0).unsqueeze(1)
            parts.extend([g_vel, g_yaw])
        if self.sensors_cfg["bumper"]:
            parts.append(last_bumper.unsqueeze(1))
        if self.sensors_cfg["verde"]:
            parts.append(self._compute_green_cues(idx=idx))
        return torch.cat(parts, dim=-1)

    def _get_obs(self, idx: torch.Tensor | None = None) -> torch.Tensor:
        ir, _, _, _, _, _, _ = self._compute_sensor_readings(idx=idx)
        self._update_last_err(ir, idx=idx)
        _, tang_ang, lat_off = self._track_tangent_and_lat_err(idx=idx)
        if self.challenges_cfg["gargalo"] or self.challenges_cfg["labirinto"]:
            env_has_corr = self.env_has_corr if idx is None else self.env_has_corr[idx]
            wp_idx = self.wp_idx if idx is None else self.wp_idx[idx]
            corr_wp = self.corr_wp if idx is None else self.corr_wp[idx]
            if self.misto:
                in_corr = self._mx_free(idx)
            else:
                in_corr = env_has_corr if self.mode_preset in ("labirinto", "slalom") else (env_has_corr & self._wp_in_zone(wp_idx, corr_wp, 24))
        else:
            n = self.num_envs if idx is None else int(idx.numel())
            in_corr = torch.zeros(n, device=self.device, dtype=torch.bool)
        return self._build_obs(ir, in_corr, tang_ang, lat_off, idx=idx)

    def step(self, actions: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, dict]:
        actions = torch.clamp(actions, -1.0, 1.0)
        if self.obst_steer_mode:
            u_l = 0.20 + 0.80 * actions[:, 0]
            u_r = 0.20 + 0.80 * actions[:, 1]
        else:
            u_l = 0.35 + 0.65 * actions[:, 0]
            u_r = 0.35 + 0.65 * actions[:, 1]

        # Rampa challenge matches robo-sim.js: linear velocity mult ~0.62 + constant yaw drift
        lin_mult = None
        w_bias = None
        if self.challenges_cfg["rampa"]:
            in_ramp = self.env_has_rampa & self._wp_in_zone(self.wp_idx, self.ramp_wp, 12)
            lin_mult = torch.where(in_ramp, self.ramp_slope, torch.ones_like(self.ramp_slope))
            w_bias = torch.where(in_ramp, self.ramp_omega, torch.zeros_like(self.ramp_omega))

        v, omega = self.sim.step(
            u_l, u_r, slip_std=0.025, linear_speed_mult=lin_mult, omega_bias=w_bias
        )
        self.last_omega = omega
        self.steps += 1

        new_wp, tang_ang, lat_off = self._track_tangent_and_lat_err()
        robot_line_dist = torch.abs(lat_off)
        v_along = v * torch.cos(self.sim.theta - tang_ang)
        self.wp_idx = new_wp

        if self.challenges_cfg["gargalo"] or self.challenges_cfg["labirinto"]:
            if self.misto:
                in_corr = self._mx_free(None)
                in_corr_vis = in_corr
            elif self.mode_preset in ("labirinto", "slalom"):
                in_corr = self.env_has_corr
                in_corr_vis = self.env_has_corr
            else:
                in_corr = self.env_has_corr & self._wp_in_zone(self.wp_idx, self.corr_wp, 18)
                in_corr_vis = self.env_has_corr & self._wp_in_zone(self.wp_idx, self.corr_wp, 24)
            wall_hit = in_corr & (robot_line_dist > (self.corr_half_w - self.robot_radius))
            if self.mx_campo:
                wall_hit = self._mx_wall_hit()
                if self.mx_borda is not None:
                    wall_hit = wall_hit | (in_corr & (robot_line_dist > (self.corr_half_w + float(self.mx_borda) - self.robot_radius)))
        else:
            in_corr = torch.zeros(self.num_envs, device=self.device, dtype=torch.bool)
            in_corr_vis = in_corr
            wall_hit = in_corr

        ir, bar_center_dist, in_gap, min_obs_clear, obs_dx, obs_dy, near_obst = self._compute_sensor_readings()
        eff_max = self._update_last_err(ir)
        sees_line_now = eff_max > 0.25
        if self.line_free_mode:
            self.detour_yaw = self._zeros_n
            self.off_line_time = self._zeros_n
        else:
            # Giro estimado pelos comandos dos motores (o robo real nao tem giroscopio), igual ao .ino exportado.
            # Antes usava o giro verdadeiro do simulador: a rede aprendia com informacao que o robo fisico nao tem.
            omega_cmd = 0.80 * (actions[:, 1] - actions[:, 0]) * (self.sim.max_speed / 0.153)
            self.detour_yaw = torch.where(
                sees_line_now,
                self._zeros_n,
                torch.clamp(self.detour_yaw + omega_cmd * self.dt, -math.pi, math.pi),
            )
            self.off_line_time = torch.where(
                sees_line_now,
                self._zeros_n,
                torch.clamp(self.off_line_time + self.dt, 0.0, 2.0),
            )
        obs_hit = min_obs_clear <= 0.0

        # Observable frontal bumper whisker (~11.5 cm ahead of center, fires before chassis collision)
        if self.sensors_cfg["bumper"]:
            bx = self.sim.x + 0.115 * torch.cos(self.sim.theta)
            by = self.sim.y + 0.115 * torch.sin(self.sim.theta)
            b_hit = self._zeros_n > 1.0  # all False
            if self._has_any_obst:
                bd2 = (bx.unsqueeze(1) - self.obs_x) ** 2 + (by.unsqueeze(1) - self.obs_y) ** 2
                b_hit = b_hit | ((bd2 < ((self.obs_r + 0.03) ** 2)).any(dim=1) & self.env_has_obst)
            if self.challenges_cfg["gargalo"] or self.challenges_cfg["labirinto"]:
                b_lat = torch.abs(lat_off + 0.115 * torch.sin(self.sim.theta - tang_ang))
                b_hit = b_hit | (in_corr & (b_lat > (self.corr_half_w - 0.025)))
            self.last_bumper = b_hit.float()
        else:
            self.last_bumper = (obs_hit | wall_hit).float()

        us_prox = None
        if self.sensors_cfg["ultrassom"]:
            us_prox = self._compute_ultrasonic_prox(in_corr_vis, tang_ang, lat_off)
            if self.us_memory:
                self.us_hist = torch.cat([us_prox.unsqueeze(1), self.us_hist[:, :-1, :]], dim=1)
            if self.long_memory:
                self.us_ema = self.us_ema + (self.dt / 0.5) * (us_prox - self.us_ema)

        dt_scale = self.dt / 0.02
        mx_lf = None
        if self.misto:
            # trecho sem linha (labirinto/cones) x trecho de linha, escolhido pelo waypoint atual de cada robo
            mx_lf = in_corr
            behind = (self.wp_idx - self.mx_trans_t * self.track_dir.long()) % self.num_wp
            mx_trans = (~mx_lf) & (torch.gather(self.mx_kind, 1, behind.unsqueeze(1)).squeeze(1) > 0)  # acabou de sair do corredor
            near_min = near_obst.min(dim=1).values
            bypass_zone = (near_min < (0.44 ** 2)) & self.env_has_obst
            max_us_c = us_prox[:, 1] if us_prox is not None else self._zeros_n
            max_us = us_prox.max(dim=1).values if us_prox is not None else self._zeros_n
            moving = (v_along > 0.02).float()
            blocked_f = bypass_zone & (max_us_c > 0.15)
            on_f = torch.where(blocked_f, self._zeros_n, torch.clamp(1.0 - robot_line_dist / 0.16, min=0.0) * 0.10 * dt_scale * moving)
            blocked_l = bypass_zone & (max_us > 0.12)
            on_l = torch.where(blocked_l, self._zeros_n, torch.clamp(1.0 - bar_center_dist / 0.04, min=0.0) * 0.15 * dt_scale * moving)
            max_lat = torch.where(mx_lf, self.corr_half_w + (0.40 if self.mx_campo else 0.12), torch.where(mx_trans, (self.corr_half_w + 0.40) if self.mx_campo else 0.50, torch.where(bypass_zone, 0.50, 0.28)))
            lost_now = (~mx_lf) & (~mx_trans) & (eff_max < 0.16) & (robot_line_dist > 0.08) & (~bypass_zone)
            blocked_ahead = torch.where(mx_lf, blocked_f, blocked_l)
            on_line_bonus = torch.where(mx_lf, on_f, on_l)
            lost_mask = torch.where(mx_lf | mx_trans, self._zeros_n, ((eff_max < 0.18) & (~in_gap) & (~bypass_zone)).float())
        elif self.line_free_mode:
            bypass_zone = ((near_obst.min(dim=1).values < (0.44 ** 2)) & self.env_has_obst) if self._has_any_obst else None
            lost_now = self._zeros_n > 1.0
            max_lat = torch.where(in_corr, self.corr_half_w + 0.12, torch.full_like(robot_line_dist, 0.60))
            max_us_c = us_prox[:, 1] if us_prox is not None else self._zeros_n
            blocked_ahead = (bypass_zone & (max_us_c > 0.15)) if bypass_zone is not None else (max_us_c > 0.25)
            on_line_bonus = torch.where(
                blocked_ahead,
                self._zeros_n,
                torch.clamp(1.0 - robot_line_dist / 0.16, min=0.0) * 0.10 * dt_scale * (v_along > 0.02).float(),
            )
            lost_mask = self._zeros_n
        elif self._has_any_obst:
            # Near obstacle bypass allowance so robot can steer around obstacle cleanly
            bypass_zone = (near_obst.min(dim=1).values < (0.44 ** 2)) & self.env_has_obst
            max_lat = torch.where(bypass_zone, 0.50, 0.28)
            lost_now = (eff_max < 0.16) & (robot_line_dist > 0.08) & (~bypass_zone)
            max_us = us_prox.max(dim=1).values if us_prox is not None else self._zeros_n
            blocked_ahead = bypass_zone & (max_us > 0.12)
            on_line_bonus = torch.where(
                blocked_ahead,
                self._zeros_n,
                torch.clamp(1.0 - bar_center_dist / 0.04, min=0.0) * 0.15 * dt_scale * (v_along > 0.02).float(),
            )
            lost_mask = ((eff_max < 0.18) & (~in_gap) & (~bypass_zone)).float()
        else:
            bypass_zone = None
            max_lat = 0.28
            lost_now = (eff_max < 0.16) & (robot_line_dist > 0.08)
            on_line_bonus = torch.clamp(1.0 - bar_center_dist / 0.04, min=0.0) * 0.15 * dt_scale
            lost_mask = ((eff_max < 0.18) & (~in_gap)).float()

        self.off_line_steps = torch.where(lost_now, self.off_line_steps + 1, self._zeros_long_n)
        grace_steps = torch.where(in_gap, self._grace_gap, self._grace_base) if self.challenges_cfg["falha"] else self._grace_base

        # Contramao: rumo a mais de 110 graus do sentido da pista por mais de 1 s encerra como falha
        wrong_way = torch.abs(wrap_angle(self.sim.theta - tang_ang)) > 1.92
        self.wrong_way_steps = torch.where(wrong_way, self.wrong_way_steps + 1, self._zeros_long_n)
        went_back = self.wrong_way_steps >= max(1, int(round(1.0 / self.dt)))
        off_track = (robot_line_dist > max_lat) | (self.off_line_steps >= grace_steps) | went_back
        if self.misto:
            longe = (~mx_lf) & (~mx_trans) & (robot_line_dist > 0.126)
            self.mx_far_steps = torch.where(longe, self.mx_far_steps + 1, self._zeros_long_n)
            off_track = off_track | (self.mx_far_steps >= int(round(2.0 / self.dt)))
            if self.mx_campo:
                fora_faixa = mx_lf & (robot_line_dist > self.corr_half_w) & (~self.mx_claro)
                self.mx_band_steps = torch.where(fora_faixa, self.mx_band_steps + 1, self._zeros_long_n)
                off_track = off_track | (self.mx_band_steps >= int(round(0.8 / self.dt)))
        crashed = obs_hit | wall_hit
        timeout = self.steps >= self.max_steps
        done = off_track | crashed | timeout

        progress_rew = torch.clamp(v_along, min=-0.4) * self.dt * 20.0
        desired_turn = torch.clamp(omega * (-self.last_err), min=-6.0, max=6.0) / 6.0
        pivot_rew = lost_mask * (desired_turn * 0.16) * (v >= -0.02).float() * dt_scale

        # Subtle directional turn bonus on OBR green intersection markers
        if self.challenges_cfg["verde"] and self.sensors_cfg["verde"]:
            gc = self._compute_green_cues()
            g_dir = gc[:, 0] - gc[:, 1]
            green_rew = (torch.abs(g_dir) > 0.5).float() * torch.clamp(omega * g_dir / 3.0, -1.0, 1.0) * 0.22 * dt_scale
        else:
            green_rew = self._zeros_n

        # Ultrasonic cone warning: in corridors / line-free mode, only penalize close center echoes (side beams naturally see walls)
        if us_prox is not None:
            weighted_prox = torch.maximum(us_prox[:, 1], 0.70 * torch.maximum(us_prox[:, 0], us_prox[:, 2]))
            center_pen = (torch.clamp(us_prox[:, 1] - 0.18, min=0.0) ** 1.3) * (0.30 + 0.70 * torch.clamp(v, min=0.0, max=1.0)) * 3.0 * dt_scale
            side_wall_pen = torch.where(
                in_corr & (us_prox[:, 1] <= 0.25),
                torch.clamp(torch.maximum(us_prox[:, 0], us_prox[:, 2]) - 0.80, min=0.0) * 2.5 * dt_scale,
                self._zeros_n,
            )
            open_pen = (weighted_prox ** 1.4) * (0.30 + 0.70 * torch.clamp(v, min=0.0, max=1.0)) * 1.8 * dt_scale
            corr_or_lf = in_corr | self.line_free_mode
            obst_approach_pen = torch.where(corr_or_lf, self.center_pen_scale * center_pen + side_wall_pen, open_pen)
        else:
            weighted_prox = self._zeros_n
            obst_approach_pen = self._zeros_n

        if self._has_any_obst:
            obst_near_pen = torch.where(
                min_obs_clear < 0.08,
                (0.08 - min_obs_clear) * 2.5 * dt_scale,
                self._zeros_n,
            )
            safe_bypass = bypass_zone & (weighted_prox < 0.35) & (min_obs_clear > 0.04) & (v_along > 0.12)
            bypass_rew = torch.where(safe_bypass, 0.25 * dt_scale, 0.0)
            dot_along = obs_dx * torch.cos(tang_ang).unsqueeze(1) + obs_dy * torch.sin(tang_ang).unsqueeze(1)
            self.obs_approached = self.obs_approached | (
                self.env_has_obst.unsqueeze(1) & (near_obst < (0.60 ** 2)) & (dot_along < -0.04)
            )
            newly_cleared = (
                self.env_has_obst.unsqueeze(1)
                & self.obs_approached
                & (~self.obs_cleared)
                & (~obs_hit.unsqueeze(1))
                & (near_obst < (0.45 ** 2))
                & (dot_along > 0.06)
            )
            self.obs_cleared = self.obs_cleared | newly_cleared
            if mx_lf is not None:
                clear_bonus = newly_cleared.float().sum(dim=1) * torch.where(mx_lf, 6.0, 2.5)
            else:
                clear_bonus = newly_cleared.float().sum(dim=1) * (6.0 if self.line_free_mode else 2.5)
            self.awaiting_reacquire = self.awaiting_reacquire | newly_cleared.any(dim=1)
            reacquired = self.awaiting_reacquire & (eff_max > 0.35) & (bar_center_dist < 0.06)
            reacquire_bonus = torch.where(reacquired, 6.0, 0.0)
            self.awaiting_reacquire = self.awaiting_reacquire & (~reacquired)
            return_prog = torch.where(
                self.awaiting_reacquire,
                torch.clamp(self.prev_line_dist - robot_line_dist, -0.05, 0.05) * 12.0,
                self._zeros_n,
            )
            self.prev_line_dist = robot_line_dist.detach()
            if mx_lf is not None:
                dist_lat_use = torch.where(mx_lf, torch.clamp(robot_line_dist, max=0.22) * 0.25, torch.clamp(bar_center_dist, max=0.20) * 0.45)
            else:
                dist_lat_use = torch.clamp(robot_line_dist, max=0.22) * 0.25 if self.line_free_mode else torch.clamp(bar_center_dist, max=0.20) * 0.45
            lat_pen = torch.where(bypass_zone, self._zeros_n, dist_lat_use * dt_scale)
        else:
            obst_near_pen = self._zeros_n
            bypass_rew = self._zeros_n
            clear_bonus = self._zeros_n
            reacquire_bonus = self._zeros_n
            return_prog = self._zeros_n
            lat_pen = (torch.clamp(robot_line_dist, max=0.22) * 0.25 * dt_scale) if self.line_free_mode else (torch.clamp(bar_center_dist, max=0.20) * 0.45 * dt_scale)

        reverse_pen = torch.clamp(0.12 - v, min=0.0) * 2.0 * dt_scale
        jerk = torch.abs(actions - self.prev_u).mean(dim=1)
        jerk_pen = jerk * 0.04 * dt_scale
        fail_pen = torch.where(
            crashed,
            10.0,
            torch.where(off_track, 7.0, 0.0),
        )

        reward = (
            progress_rew
            + on_line_bonus
            + pivot_rew
            + green_rew
            + bypass_rew
            + clear_bonus
            + reacquire_bonus
            + return_prog
            - reverse_pen
            - lat_pen
            - jerk_pen
            - obst_approach_pen
            - obst_near_pen
            - fail_pen
        )
        self.prev_u = actions.detach()
        if self.long_memory:
            om = 0.80 * (self.prev_u[:, 1] - self.prev_u[:, 0]) * (self.sim.max_speed / 0.153)
            self.yaw_f1 = self.yaw_f1 * (1.0 - self.dt / 1.0) + om * self.dt
            self.yaw_f3 = self.yaw_f3 * (1.0 - self.dt / 3.0) + om * self.dt

        info = {
            "off_track": off_track | crashed,
            "timeout": timeout,
        }

        obs = self._build_obs(ir, in_corr_vis, tang_ang, lat_off, us_prox=us_prox)
        done_idx = torch.nonzero(done, as_tuple=False).squeeze(-1)
        if done_idx.numel() > 0:
            self._reset_indices(done_idx)
            obs[done_idx] = self._get_obs(done_idx)

        return obs, reward, done, info

    def get_render_snapshot(self, k: int = 4) -> dict:
        """Return lightweight CPU snapshot of the first ``k`` arenas for visualization."""
        m = min(int(k), self.num_envs)
        with torch.no_grad():
            ir, _, _, _, _, _, _ = self._compute_sensor_readings(idx=self._idx_range[:m])
            step = max(1, self.num_wp // 64)
            tx = self.track_x[:m, ::step].detach().cpu().tolist()
            ty = self.track_y[:m, ::step].detach().cpu().tolist()
            rx = self.sim.x[:m].detach().cpu().tolist()
            ry = self.sim.y[:m].detach().cpu().tolist()
            rt = self.sim.theta[:m].detach().cpu().tolist()
            ir_list = ir.detach().cpu().tolist()
            ox = self.obs_x[:m].detach().cpu().tolist()
            oy = self.obs_y[:m].detach().cpu().tolist()
            orad = self.obs_r[:m].detach().cpu().tolist()
            has_o = self.env_has_obst[:m].detach().cpu().tolist()
        arenas = []
        for i in range(m):
            obs_pts = []
            if has_o[i]:
                for j in range(len(ox[i])):
                    if abs(ox[i][j]) < 10.0:
                        obs_pts.append([round(ox[i][j], 3), round(oy[i][j], 3), round(orad[i][j], 3)])
            arenas.append({
                "track_x": [round(v, 3) for v in tx[i]],
                "track_y": [round(v, 3) for v in ty[i]],
                "x": round(rx[i], 3),
                "y": round(ry[i], 3),
                "theta": round(rt[i], 3),
                "ir": [round(v, 2) for v in ir_list[i]],
                "obstacles": obs_pts,
            })
        return {"env": self.mode_preset, "arenas": arenas}
