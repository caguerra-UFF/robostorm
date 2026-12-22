"""Verifica se o .ino exportado age igual a rede treinada (PyTorch).

Roda um episodio no simulador, grava as leituras de IR e ultrassom que a rede viu, compila o .ino em C++ no PC
(clang/g++ com funcoes do Arduino simuladas), reproduz as mesmas leituras e compara as acoes passo a passo.

Uso:  python verifica_ino.py --ckpt checkpoint.pt [--alvo esp32|arduino|ambos]
Depois de cada volta o .ino recebe a acao do modelo como "acao anterior" (prevUL/prevUR), para medir cada passo
sem acumular diferencas em cascata. Esperado: ~0,003 (arredondamento de 1 us do pulseIn); acima de ~0,02 = erro.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import torch

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))

from env_line import LineFollowerEnv  # noqa: E402
from export_ino import render_checkpoint_to_ino_str  # noqa: E402
from ppo import ActorCritic  # noqa: E402

ARDUINO_H = r"""
#pragma once
#include <math.h>
#include <stdint.h>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
enum { A0 = 100, A1, A2, A3, A4, A5, A6, A7 };
inline void pinMode(int, int) {}
inline void digitalWrite(int, int) {}
inline void analogWrite(int, int) {}
static unsigned long g_ms = 0;  // relogio falso: anda com delay() (a calibracao do IR espera o tempo passar)
inline void delay(unsigned long ms) { g_ms += ms; }
inline void delayMicroseconds(unsigned int) {}
inline unsigned long millis() { return g_ms; }
float analogRead(int pin);
unsigned long pulseIn(int pin, int lvl, unsigned long to);
template <class T> T constrain(T x, T a, T b) { return x < a ? a : (x > b ? b : x); }
struct SerialFalso { void begin(long) {} template <class T> void print(T) {} template <class T> void println(T) {} void println() {} };
static SerialFalso Serial;
"""

HARNESS = r"""
#include <stdio.h>
#include "Arduino.h"
float g_ir[8], g_us[3], g_green[2];
int lerVerdeEsq() { return g_green[0] > 0.5f; }
int lerVerdeDir() { return g_green[1] > 0.5f; }
// pinos do ramo "simulador" do .ino: IR em A0..A7 (150..845), ultrassom ECHO 4 / 8 / 12
float analogRead(int pin) { return 150.0f + g_ir[pin - A0] * (845.0f - 150.0f); }
unsigned long pulseIn(int pin, int, unsigned long to) {
  float p = pin == 4 ? g_us[0] : (pin == 8 ? g_us[1] : g_us[2]);
  if (p <= 0.0f) return 0;
  unsigned long d = (unsigned long)lroundf(((1.0f - p) * 70.0f) / 0.01715f);
  if (d < 1) d = 1;
  return d > to ? 0 : d;
}
#include "politica.cpp"
int main(int argc, char** argv) {
  FILE* f = fopen(argv[1], "r");
  setup();
  float a0, a1;
  while (fscanf(f, "%f %f %f %f %f %f %f %f %f %f %f %f %f %f %f", &g_ir[0], &g_ir[1], &g_ir[2], &g_ir[3], &g_ir[4],
                &g_ir[5], &g_ir[6], &g_ir[7], &g_us[0], &g_us[1], &g_us[2], &g_green[0], &g_green[1], &a0, &a1) == 15) {
    loop();
    printf("%.6f %.6f %.6f %.6f\n", prevUL, prevUR, a0, a1);
    // segue a acao do modelo como "acao anterior": mede cada passo sem acumular diferencas em cascata
    prevUL = a0; prevUR = a1;
  }
  return 0;
}
"""


def achar_compilador() -> str | None:
    for nome in ("clang++", "g++"):
        c = shutil.which(nome)
        if c:
            return c
    padrao = Path(r"C:\Program Files\LLVM\bin\clang++.exe")
    return str(padrao) if padrao.exists() else None


def gravar_episodio(ck: dict, semente: int) -> list[list[float]]:
    dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    torch.manual_seed(semente)
    os.environ["RL_MISTO_OPTS"] = json.dumps(ck.get("misto_opts") or {})  # mesmo ambiente do treino (misto campo etc.)

    def mk(nivel: int) -> LineFollowerEnv:
        return LineFollowerEnv(num_envs=8, device=dev, dt=float(ck["dt"]), max_steps=1200, curriculum=False,
                               mode_preset=ck["env_name"], challenges=dict(ck.get("challenges_cfg") or {}),
                               sensors=dict(ck.get("sensors_cfg") or {}), us_memory=nivel >= 1, long_memory=nivel >= 2)

    env = next((e for e in (mk(2), mk(1), mk(0)) if e.obs_dim == int(ck["obs_dim"])), None)
    if env is None:
        raise SystemExit("obs_dim do checkpoint nao bate com nenhuma configuracao do ambiente")
    if not env.sensors_cfg["ultrassom"] or env.sensors_cfg["gyro"] or env.sensors_cfg["bumper"]:
        raise SystemExit("verificador cobre IR + 3 ultrassons e marcadores verdes no simulador")
    # O giro estimado precisa seguir o firmware, inclusive em checkpoints anteriores à troca de motor.
    env.sim.max_speed = float(ck.get("vmax", env.sim.max_speed))
    model = ActorCritic(obs_dim=int(ck["obs_dim"]), act_dim=int(ck.get("act_dim", 2)),
                        actor_hidden=ck["actor_hidden"], critic_hidden=ck["critic_hidden"]).to(dev)
    model.load_state_dict(ck["model_state"])
    model.eval()
    obs = env.reset()
    linhas: list[list[list[float]]] = [[] for _ in range(8)]
    vivo = [True] * 8
    for _ in range(1200):
        with torch.no_grad():
            a = model.act_deterministic(obs)
        for k in range(8):
            if vivo[k]:
                o = obs[k].tolist()
                verde = o[-2:] if env.sensors_cfg["verde"] else [0., 0.]
                linhas[k].append(o[0:8] + o[11:14] + verde + a[k].tolist())
        obs, _, done, _ = env.step(a)
        for k in range(8):
            if bool(done[k]):
                vivo[k] = False
        if not any(vivo):
            break
    return max(linhas, key=len)  # o robo que sobreviveu mais tempo


def main() -> None:
    ap = argparse.ArgumentParser(description="Compara o .ino exportado com a rede treinada.")
    ap.add_argument("--ckpt", required=True)
    ap.add_argument("--alvo", default="ambos", choices=["esp32", "arduino", "ambos"])
    ap.add_argument("--semente", type=int, default=11)
    ap.add_argument("--ino", default=None, help="verifica este .ino pronto (ex.: seletor de especialistas) em vez de gerar")
    ap.add_argument("--forca", type=int, default=None, help="seletor: fixa o especialista (0 linha, 1 labirinto, 2 cones)")
    args = ap.parse_args()

    cc = achar_compilador()
    if cc is None:
        raise SystemExit("precisa de clang++ ou g++ (ex.: LLVM em C:\\Program Files\\LLVM)")
    ck = torch.load(args.ckpt, map_location="cpu", weights_only=False)
    seq = gravar_episodio(ck, args.semente)
    alvos = ["esp32", "arduino"] if args.alvo == "ambos" else [args.alvo]
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        (d / "Arduino.h").write_text(ARDUINO_H)
        (d / "harness.cpp").write_text(HARNESS)
        (d / "seq.txt").write_text("\n".join(" ".join("%.7f" % v for v in r) for r in seq))
        for alvo in alvos:
            if args.ino:
                ino = Path(args.ino).read_text(encoding="utf-8")
                if alvo != "esp32":
                    ino = ino.replace("#ifdef ESP32", "#if 0")
                if args.forca is not None:
                    ino = f"#define RL_FORCA_ESPECIALISTA {args.forca}\n" + ino
            else:
                ino, _ = render_checkpoint_to_ino_str(ck, target=alvo)
            (d / "politica.cpp").write_text(ino, encoding="utf-8")
            exe = d / "verifica.exe"
            r = subprocess.run([cc, "-O1", "-w", "-I", str(d), str(d / "harness.cpp"), "-o", str(exe)],
                               capture_output=True, text=True)
            if r.returncode:
                print(f"[{alvo}] FALHOU AO COMPILAR:\n{r.stderr[:2000]}")
                raise SystemExit(1)
            saida = subprocess.run([str(exe), str(d / "seq.txt")], capture_output=True, text=True, check=True).stdout
            dif = [max(abs(float(u0) - float(a0)), abs(float(u1) - float(a1)))
                   for u0, u1, a0, a1 in (ln.split() for ln in saida.splitlines() if ln.strip())]
            pior = max(dif) if dif else float("nan")
            situacao = "OK" if len(dif) == len(seq) and pior < 0.02 else "DIFERENTE"
            print(f"[{alvo}] {len(dif)} passos | maior diferenca nas acoes: {pior:.4f} -> {situacao}")
            if situacao != "OK":
                raise SystemExit(1)


if __name__ == "__main__":
    main()
