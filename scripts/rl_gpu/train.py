"""CLI entrypoint for RoboStorm GPU RL training and Arduino/ESP32 .ino export."""

from __future__ import annotations

import argparse
import random
import sys
from pathlib import Path

import numpy as np
import torch

# Ensure sibling imports work regardless of current working directory
THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from env_line import LineFollowerEnv
from env_soccer import SoccerEnv
from env_sumo import SumoEnv
from export_ino import export_checkpoint_to_ino
from ppo import train_ppo
from report import save_training_report

# ==============================================================================
# VARIAVEIS PADRAO DE CAMADAS E NEURONIOS (edite aqui ou passe via CLI)
# Exemplos: (20, 12) = 2 camadas ocultas; (48, 32, 16) = 3 camadas ocultas
# ==============================================================================
ARDUINO_DEFAULT_LAYERS = (20, 12)
ESP32_DEFAULT_LAYERS = (32, 16)
CRITIC_DEFAULT_LAYERS = (64, 64)

ARDUINO_DT = 0.025  # 40 Hz (compativel com loop 25ms do simulador)
ESP32_DT = 0.025    # 40 Hz (compativel com loop 25ms do simulador; ajuste LOOP_MS se quiser 10ms na placa fisica)


def parse_layers(spec: str) -> tuple[int, ...]:
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if not parts:
        raise argparse.ArgumentTypeError("Informe ao menos 1 camada, ex: 20,12 ou 48,32,16")
    vals: list[int] = []
    for p in parts:
        try:
            v = int(p)
        except ValueError as exc:
            raise argparse.ArgumentTypeError(f"Valor invalido em camadas: {p}") from exc
        if v <= 0:
            raise argparse.ArgumentTypeError(f"Numero de neuronios deve ser > 0: {v}")
        vals.append(v)
    return tuple(vals)


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def parse_flag_dict(spec: str | None) -> dict[str, bool]:
    if not spec:
        return {}
    return {k.strip(): True for k in spec.split(",") if k.strip()}


def run_target(
    env_name: str,
    target: str,
    actor_hidden: tuple[int, ...],
    critic_hidden: tuple[int, ...],
    args: argparse.Namespace,
    device: torch.device,
) -> dict:
    dt = ARDUINO_DT if target == "arduino" else ESP32_DT
    randomize = not args.no_randomize
    challenges = parse_flag_dict(getattr(args, "challenges", None))
    sensors = parse_flag_dict(getattr(args, "sensors", None))
    curriculum = not bool(getattr(args, "no_curriculum", False))

    if env_name in ("line", "resgate", "labirinto", "slalom", "misto"):
        max_steps = int(round(30.0 / dt))
        env = LineFollowerEnv(
            num_envs=args.num_envs,
            device=device,
            dt=dt,
            randomize=randomize,
            max_steps=max_steps,
            challenges=challenges,
            sensors=sensors,
            curriculum=curriculum,
            mode_preset=env_name,
        )
        selfplay = False
    elif env_name == "soccer":
        max_steps = int(round(20.0 / dt))
        env = SoccerEnv(
            num_envs=args.num_envs,
            device=device,
            dt=dt,
            randomize=randomize,
            max_steps=max_steps,
            curriculum=curriculum,
        )
        selfplay = False
    else:
        max_steps = int(round(15.0 / dt))
        env = SumoEnv(
            num_envs=args.num_envs,
            device=device,
            dt=dt,
            randomize=randomize,
            max_steps=max_steps,
        )
        selfplay = True

    print(
        f"\n=== Treinando {env_name.upper()} | alvo={target.upper()} | "
        f"actor={list(actor_hidden)} | critic={list(critic_hidden)} | "
        f"dt={dt}s | envs={args.num_envs} | device={device} ==="
    )

    def on_log(m: dict) -> None:
        extra = ""
        if m.get("win_rate") is not None:
            extra = f" | win={m['win_rate']*100:5.1f}% loss={m['loss_rate']*100:5.1f}%"
        elif m.get("off_track_rate") is not None:
            extra = f" | off={m['off_track_rate']*100:5.1f}%"
        print(
            f"  [upd {m['update']:3d}/{m['num_updates']}] "
            f"steps={m['steps']:9d} | fps={m['fps']:8.0f} | "
            f"ret={m['mean_ep_return']:7.2f} | len={m['mean_ep_len']:6.1f}{extra}"
        )

    has_obst_mode = env_name in ("slalom", "labirinto", "misto") or bool(
        challenges.get("obst") or challenges.get("beco")
    )
    gamma = args.gamma if args.gamma is not None else (0.995 if has_obst_mode else 0.99)
    ent_coef = args.ent_coef if args.ent_coef is not None else (0.01 if has_obst_mode else 0.005)

    ckpt = train_ppo(
        env=env,
        env_name=env_name,
        target=target,
        actor_hidden=actor_hidden,
        critic_hidden=critic_hidden,
        total_steps=args.steps,
        rollout_len=args.rollout_len,
        minibatch_size=args.minibatch_size,
        lr=args.lr,
        gamma=gamma,
        ent_coef=ent_coef,
        selfplay=selfplay,
        log_callback=on_log,
    )

    out_dir = Path(args.out) / target
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"robo_{env_name}_{target}"
    pt_path = out_dir / f"{stem}.pt"
    ino_path = out_dir / f"{stem}.ino"

    torch.save(ckpt, pt_path)
    summary = export_checkpoint_to_ino(ckpt, ino_path, target=target)
    _, report_path = save_training_report(summary, ckpt.get("history", []), out_dir)

    print(
        f"-> Exportado {ino_path} "
        f"({summary['total_floats']} floats, ~{summary['estimated_flash_bytes']} B Flash, "
        f"~{summary['estimated_sram_buffer_bytes']} B SRAM)"
    )
    print(f"-> Relatorio visual: {report_path}")
    if target == "arduino" and (
        summary["estimated_flash_bytes"] > 22000 or summary["estimated_sram_buffer_bytes"] > 1200
    ):
        print(
            "[AVISO] Rede grande para Arduino Uno/Nano (32 KB Flash / 2 KB SRAM). "
            "Considere reduzir --arduino-layers ou usar --target esp32."
        )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Treino RL em GPU (PyTorch/CUDA) para RoboStorm + exportacao .ino (Arduino/ESP32)."
    )
    parser.add_argument(
        "--env",
        choices=["line", "sumo", "resgate", "labirinto", "slalom", "soccer", "misto"],
        required=True,
        help="Modalidade: line, sumo, resgate, labirinto, slalom ou soccer",
    )
    parser.add_argument("--challenges", type=str, default=None, help="Desafios separados por virgula (ex: curva90,falha,obst)")
    parser.add_argument("--sensors", type=str, default=None, help="Sensores extras separados por virgula (ex: ultrassom,gyro,bumper,verde)")
    parser.add_argument("--no-curriculum", action="store_true", help="Desativa curriculo progressivo")
    parser.add_argument(
        "--target",
        choices=["arduino", "esp32", "both"],
        default="both",
        help="Placa alvo para treino separado (padrao: both)",
    )
    parser.add_argument(
        "--actor-layers",
        type=parse_layers,
        default=None,
        help="Sobrescreve camadas/neuronios do ator para o(s) alvo(s), ex: 32,16,8",
    )
    parser.add_argument(
        "--arduino-layers",
        type=parse_layers,
        default=ARDUINO_DEFAULT_LAYERS,
        help=f"Camadas ocultas do Arduino (padrao: {','.join(map(str, ARDUINO_DEFAULT_LAYERS))})",
    )
    parser.add_argument(
        "--esp32-layers",
        type=parse_layers,
        default=ESP32_DEFAULT_LAYERS,
        help=f"Camadas ocultas da ESP32 (padrao: {','.join(map(str, ESP32_DEFAULT_LAYERS))})",
    )
    parser.add_argument(
        "--critic-layers",
        type=parse_layers,
        default=CRITIC_DEFAULT_LAYERS,
        help=f"Camadas ocultas do critico na GPU (padrao: {','.join(map(str, CRITIC_DEFAULT_LAYERS))})",
    )
    parser.add_argument("--num-envs", type=int, default=2048, help="Ambientes paralelos na GPU (padrao: 2048)")
    parser.add_argument("--steps", type=int, default=6000000, help="Total de passos por alvo (padrao: 6000000)")
    parser.add_argument("--rollout-len", type=int, default=32, help="Passos por rollout PPO (padrao: 32)")
    parser.add_argument("--minibatch-size", type=int, default=4096, help="Tamanho do minibatch PPO (padrao: 4096)")
    parser.add_argument("--lr", type=float, default=5e-4, help="Taxa de aprendizado Adam (padrao: 5e-4)")
    parser.add_argument("--gamma", type=float, default=None, help="Fator de desconto PPO (padrao: 0.995 com obstaculos, 0.99 caso contrario)")
    parser.add_argument("--ent-coef", type=float, default=None, help="Coeficiente de entropia PPO (padrao: 0.01 com obstaculos, 0.005 caso contrario)")
    parser.add_argument("--seed", type=int, default=42, help="Seed aleatoria")
    parser.add_argument("--no-randomize", action="store_true", help="Desativa ruido/randomizacao basica sim-to-real")
    parser.add_argument("--cpu", action="store_true", help="Forca uso de CPU mesmo com CUDA disponivel")
    parser.add_argument("--out", type=str, default=None, help="Diretorio de saida (padrao: output/rl/<env>)")

    args = parser.parse_args()
    if args.out is None:
        args.out = str(Path("output") / "rl" / args.env)

    set_seed(args.seed)
    device = torch.device("cuda" if (torch.cuda.is_available() and not args.cpu) else "cpu")
    if device.type == "cuda":
        print(f"GPU ativa: {torch.cuda.get_device_name(0)}")
    else:
        print("Aviso: rodando em CPU (CUDA indisponivel ou --cpu informado).")

    targets = ["arduino", "esp32"] if args.target == "both" else [args.target]
    for tgt in targets:
        if args.actor_layers is not None:
            actor_layers = args.actor_layers
        else:
            actor_layers = args.arduino_layers if tgt == "arduino" else args.esp32_layers

        run_target(
            env_name=args.env,
            target=tgt,
            actor_hidden=actor_layers,
            critic_hidden=args.critic_layers,
            args=args,
            device=device,
        )


if __name__ == "__main__":
    main()
