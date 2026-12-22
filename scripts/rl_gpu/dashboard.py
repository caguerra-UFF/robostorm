"""Local live web dashboard for RoboStorm GPU RL training."""

from __future__ import annotations

import argparse
import json
import os
import mimetypes
import sys
import threading
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import torch

THIS_DIR = Path(__file__).resolve().parent
REPO_ROOT = THIS_DIR.parent.parent
OUTPUT_RL_ROOT = (REPO_ROOT / "output" / "rl").resolve()
MAPAS_DIR = OUTPUT_RL_ROOT / "mapas"  # base de mapas de treino desenhados no editor (um .json por mapa)
LINE_ENVS = ("line", "resgate", "labirinto", "slalom", "misto")


def _map_path(map_id: str) -> Path:
    safe = "".join(ch for ch in str(map_id) if ch.isalnum() or ch in "-_")
    if not safe:
        raise ValueError("id de mapa invalido")
    return MAPAS_DIR / f"{safe}.json"


def list_maps() -> list[dict[str, Any]]:
    out = []
    if MAPAS_DIR.is_dir():
        for p in sorted(MAPAS_DIR.glob("*.json"), key=lambda q: q.stat().st_mtime):
            try:
                out.append(json.loads(p.read_text(encoding="utf-8")))
            except Exception:
                continue
    return out


def save_map(m: dict[str, Any]) -> dict[str, Any]:
    import re
    import time
    nome = str(m.get("nome") or "Mapa").strip()[:40] or "Mapa"
    pontos = [[round(float(x), 4), round(float(y), 4)] for x, y in (m.get("pontos") or [])]
    blocos = [[round(float(x), 4), round(float(y), 4)] for x, y in (m.get("blocos") or [])][:3]
    if len(pontos) < 3:
        raise ValueError("Desenhe pelo menos 3 pontos de linha.")
    corredor = max(0.0, min(120.0, float(m.get("corredor_cm") or 0.0)))
    map_id = str(m.get("id") or "")
    if not map_id:
        slug = re.sub(r"[^a-z0-9]+", "-", nome.lower()).strip("-")[:24] or "mapa"
        map_id = f"{slug}-{int(time.time())}"
    path = _map_path(map_id)
    old = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    # teste de conversao: o treino precisa aceitar o mapa (comprimento, tamanho)
    LineFollowerEnv._check_map_static({"pontos": pontos})
    data = {"id": map_id, "nome": nome, "modo": str(m.get("modo") or "line"), "pontos": pontos, "blocos": blocos,
            "corredor_cm": corredor, "recordes": old.get("recordes", [])}
    MAPAS_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return data
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from env_line import LineFollowerEnv
from env_soccer import SoccerEnv
from env_sumo import SumoEnv
from export_ino import export_checkpoint_to_ino, render_checkpoint_to_ino_str
from ppo import train_ppo
from report import save_training_report
from train import ARDUINO_DEFAULT_LAYERS, ARDUINO_DT, CRITIC_DEFAULT_LAYERS, ESP32_DEFAULT_LAYERS, ESP32_DT, parse_layers, set_seed


class TrainingManager:
    """Thread-safe controller for background GPU RL runs and live state."""

    VALID_ENVS = ("line", "sumo", "resgate", "labirinto", "slalom", "soccer", "misto")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.stop_event = threading.Event()
        self.thread: threading.Thread | None = None
        self.live_ino: str = ""
        gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU (sem CUDA)"
        self.state: dict[str, Any] = {
            "status": "idle",
            "gpu": gpu_name,
            "cuda": bool(torch.cuda.is_available()),
            "current_env": None,
            "current_target": None,
            "target_index": 0,
            "target_total": 0,
            "config": None,
            "latest_metrics": None,
            "history": [],
            "snapshot": None,
            "exports": [],
            "live_version": 0,
            "live_return": 0.0,
            "live_update": 0,
            "live_target": None,
            "live_env": None,
            "error": None,
        }

    def _scan_saved_models(self) -> list[dict[str, Any]]:
        models: list[dict[str, Any]] = []
        if not OUTPUT_RL_ROOT.is_dir():
            return models
        # Só as saídas canônicas do painel. Ensaios, cópias e validações ficam fora da lista.
        for json_path in sorted(OUTPUT_RL_ROOT.glob("*/*/robo_*.json")):
            rel_parts = json_path.relative_to(OUTPUT_RL_ROOT).parts
            env, target, _ = rel_parts
            if env not in self.VALID_ENVS or json_path.stem != f"robo_{env}_{target}":
                continue
            ino_path = json_path.with_suffix(".ino")
            if not ino_path.is_file():
                continue
            try:
                meta = json.loads(json_path.read_text(encoding="utf-8"))
                ino_rel = str(ino_path.resolve().relative_to(REPO_ROOT)).replace("\\", "/")
                rep_path = json_path.parent / "relatorio_treino.html"
                rep_rel = str(rep_path.resolve().relative_to(REPO_ROOT)).replace("\\", "/") if rep_path.is_file() else ""
                models.append({
                    "target": meta.get("target", rel_parts[1]),
                    "env": meta.get("env", rel_parts[0]),
                    "actor_hidden": meta.get("actor_hidden", []),
                    "sensors_cfg": meta.get("sensors_cfg", {}),
                    "challenges_cfg": meta.get("challenges_cfg", {}),
                    "total_floats": meta.get("total_floats", 0),
                    "flash_bytes": meta.get("estimated_flash_bytes", 0),
                    "sram_bytes": meta.get("estimated_sram_buffer_bytes", 0),
                    "best_return": meta.get("best_mean_ep_return", 0.0),
                    "ino_rel": ino_rel,
                    "report_rel": rep_rel,
                })
            except Exception:
                continue
        return models

    def get_status(self) -> dict[str, Any]:
        with self.lock:
            snap = json.loads(json.dumps(self.state, ensure_ascii=False))
        snap["saved_models"] = self._scan_saved_models()
        return snap

    def get_live_ino(self) -> tuple[str, int]:
        with self.lock:
            return self.live_ino, int(self.state.get("live_version", 0))

    def request_stop(self) -> bool:
        with self.lock:
            if self.state["status"] != "running":
                return False
            self.stop_event.set()
            self.state["status"] = "stopping"
            return True

    def start(self, cfg: dict[str, Any]) -> tuple[bool, str]:
        with self.lock:
            if self.thread is not None and self.thread.is_alive():
                return False, "Já existe um treino em andamento."
            self.stop_event.clear()
            self.live_ino = ""
            self.state.update({
                "status": "running",
                "current_env": cfg["env"],
                "current_target": None,
                "target_index": 0,
                "target_total": 2 if cfg["target"] == "both" else 1,
                "config": cfg,
                "latest_metrics": None,
                "history": [],
                "snapshot": None,
                "exports": [],
                "live_version": 0,
                "live_return": 0.0,
                "live_update": 0,
                "live_target": None,
                "live_env": None,
                "error": None,
            })
            self.thread = threading.Thread(target=self._run_worker, args=(cfg,), daemon=True)
            self.thread.start()
            return True, "Treino iniciado."

    def _run_worker(self, cfg: dict[str, Any]) -> None:
        try:
            set_seed(int(cfg.get("seed", 42)))
            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            env_name = cfg["env"]
            targets = ["arduino", "esp32"] if cfg["target"] == "both" else [cfg["target"]]
            out_base = Path(cfg.get("out") or (OUTPUT_RL_ROOT / env_name))
            if not out_base.is_absolute():
                out_base = (REPO_ROOT / out_base).resolve()

            for idx, tgt in enumerate(targets, start=1):
                if self.stop_event.is_set():
                    break

                dt = ARDUINO_DT if tgt == "arduino" else ESP32_DT
                actor_hidden = tuple(cfg["arduino_layers"] if tgt == "arduino" else cfg["esp32_layers"])
                critic_hidden = tuple(cfg["critic_layers"])

                with self.lock:
                    self.state["current_target"] = tgt
                    self.state["target_index"] = idx
                    self.state["history"] = []
                    self.state["latest_metrics"] = None
                    self.state["snapshot"] = None

                custom_maps = cfg.get("custom_maps") or []
                if env_name in LINE_ENVS:
                    if env_name == "misto":
                        # melhor configuracao medida no site (19/12): faixa aberta com portoes e 3..6 trechos sorteados
                        os.environ["RL_MISTO_OPTS"] = json.dumps(cfg.get("misto_opts") or {"campo": True, "zonas": 0})
                    env = LineFollowerEnv(
                        custom_maps=custom_maps or None,
                        custom_frac=float(cfg.get("maps_frac", 0.5)),
                        num_envs=int(cfg["num_envs"]),
                        device=device,
                        dt=dt,
                        randomize=bool(cfg["randomize"]),
                        max_steps=int(round(30.0 / dt)),
                        challenges=cfg.get("challenges") or {},
                        sensors=cfg.get("sensors") or {},
                        curriculum=bool(cfg.get("curriculum", True)),
                        mode_preset=env_name,
                    )
                    selfplay = False
                elif env_name == "soccer":
                    env = SoccerEnv(
                        num_envs=int(cfg["num_envs"]),
                        device=device,
                        dt=dt,
                        randomize=bool(cfg["randomize"]),
                        max_steps=int(round(20.0 / dt)),
                        curriculum=bool(cfg.get("curriculum", True)),
                    )
                    selfplay = False
                else:
                    env = SumoEnv(
                        num_envs=int(cfg["num_envs"]),
                        device=device,
                        dt=dt,
                        randomize=bool(cfg["randomize"]),
                        max_steps=int(round(15.0 / dt)),
                    )
                    selfplay = True

                def on_log(m: dict[str, Any]) -> None:
                    with self.lock:
                        self.state["latest_metrics"] = m
                        self.state["history"].append(m)

                def on_snap(snap: dict[str, Any]) -> None:
                    with self.lock:
                        self.state["snapshot"] = snap

                def on_live_export(live_ckpt: dict[str, Any], mean_ret: float, upd: int) -> None:
                    try:
                        ino_str, _ = render_checkpoint_to_ino_str(live_ckpt, target=tgt)
                    except Exception:
                        return
                    with self.lock:
                        self.live_ino = ino_str
                        self.state["live_version"] = int(self.state.get("live_version", 0)) + 1
                        self.state["live_return"] = float(live_ckpt.get("best_mean_ep_return", mean_ret))
                        self.state["live_update"] = int(upd)
                        self.state["live_target"] = tgt
                        self.state["live_env"] = env_name

                use_long_horizon = bool(
                    (cfg.get("challenges") or {}).get("obst")
                    or (cfg.get("challenges") or {}).get("beco")
                    or env_name in ("slalom", "labirinto", "soccer", "misto")
                )
                ckpt = train_ppo(
                    env=env,
                    env_name=env_name,
                    target=tgt,
                    actor_hidden=actor_hidden,
                    critic_hidden=critic_hidden,
                    total_steps=int(cfg["steps"]),
                    rollout_len=int(cfg.get("rollout_len", 128 if env_name == "misto" else (64 if use_long_horizon else 32))),
                    minibatch_size=int(cfg.get("minibatch_size", 4096)),
                    lr=float(cfg.get("lr", 5e-4)),
                    gamma=float(cfg.get("gamma", 0.995 if use_long_horizon else 0.99)),
                    ent_coef=float(cfg.get("ent_coef", 0.01 if use_long_horizon else 0.005)),
                    selfplay=selfplay,
                    log_callback=on_log,
                    log_every_update=True,
                    snapshot_callback=on_snap,
                    stop_check=self.stop_event.is_set,
                    live_export_callback=on_live_export,
                )

                out_dir = out_base / tgt
                out_dir.mkdir(parents=True, exist_ok=True)
                stem = f"robo_{env_name}_{tgt}"
                pt_path = out_dir / f"{stem}.pt"
                ino_path = out_dir / f"{stem}.ino"

                torch.save(ckpt, pt_path)
                summary = export_checkpoint_to_ino(ckpt, ino_path, target=tgt)
                _, report_path = save_training_report(summary, ckpt.get("history", []), out_dir)

                try:
                    ino_rel = str(ino_path.resolve().relative_to(REPO_ROOT)).replace("\\", "/")
                    rep_rel = str(report_path.resolve().relative_to(REPO_ROOT)).replace("\\", "/")
                except ValueError:
                    ino_rel = str(ino_path)
                    rep_rel = str(report_path)

                # Recorde de cada mapa desenhado: avaliacao so naquele mapa (30 s, 2048 robos, deterministica)
                map_results = []
                if custom_maps and env_name in LINE_ENVS and not self.stop_event.is_set():
                    import time as _t
                    from eval_obst import evaluate_checkpoint
                    with self.lock:
                        self.state["status_detail"] = "avaliando nos mapas desenhados"
                    for m in custom_maps:
                        try:
                            ev = evaluate_checkpoint(pt_path, num_envs=2048, seconds=30.0, code_dir=THIS_DIR, seed=123,
                                                     custom_maps=[m], custom_frac=1.0)
                        except Exception as exc:  # mapa invalido para este modo: registra e segue
                            map_results.append({"id": m.get("id"), "erro": str(exc)})
                            continue
                        rec = {
                            "data": _t.strftime("%Y-%m-%d %H:%M"), "env": env_name, "alvo": tgt,
                            "camadas": list(actor_hidden), "passos": int(cfg["steps"]), "robos": int(cfg["num_envs"]),
                            "mistura": float(cfg.get("maps_frac", 0.5)),
                            "acerto": round(ev["clear_pct"], 1) if ev["obs_encountered"] > 0 else None,
                            "chegou_ao_fim_pct": round(100.0 * ev["timeouts"] / max(1, ev["tot_done"]), 1),
                            "mortes": ev["tot_done"] - ev["timeouts"], "episodios": ev["tot_done"],
                            "falha_bloco": round(ev["obst_fail_pct"], 1), "ino_rel": "",
                        }
                        try:
                            rec["ino_rel"] = str(ino_path.resolve().relative_to(REPO_ROOT)).replace("\\", "/")
                        except ValueError:
                            pass
                        p_m = _map_path(m.get("id", ""))
                        if p_m.is_file():
                            d_m = json.loads(p_m.read_text(encoding="utf-8"))
                            d_m.setdefault("recordes", []).append(rec)
                            p_m.write_text(json.dumps(d_m, ensure_ascii=False, indent=1), encoding="utf-8")
                        map_results.append({"id": m.get("id"), "nome": m.get("nome"), **rec})
                    with self.lock:
                        self.state["status_detail"] = None

                with self.lock:
                    self.state["exports"].append({
                        "maps": map_results,
                        "target": tgt,
                        "env": env_name,
                        "actor_hidden": summary["actor_hidden"],
                        "total_floats": summary["total_floats"],
                        "flash_bytes": summary["estimated_flash_bytes"],
                        "sram_bytes": summary["estimated_sram_buffer_bytes"],
                        "best_return": summary["best_mean_ep_return"],
                        "ino_rel": ino_rel,
                        "report_rel": rep_rel,
                    })

            with self.lock:
                self.state["status"] = "stopped" if self.stop_event.is_set() else "done"
        except Exception as exc:
            with self.lock:
                self.state["status"] = "error"
                self.state["error"] = f"{type(exc).__name__}: {exc}"


MANAGER = TrainingManager()


def make_handler(html_path: Path):
    class DashboardHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return  # keep console clean

        def _send_cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")

        def do_OPTIONS(self) -> None:
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_cors()
            self.end_headers()

        def _send_json(self, code: int, data: Any) -> None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self._send_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == "/":
                body = html_path.read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if parsed.path == "/api/maps":
                self._send_json(HTTPStatus.OK, {"maps": list_maps()})
                return

            if parsed.path == "/api/status":
                self._send_json(HTTPStatus.OK, MANAGER.get_status())
                return

            if parsed.path == "/api/live-ino":
                live_txt, live_ver = MANAGER.get_live_ino()
                if not live_txt:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Sem firmware live ainda."})
                    return
                body = live_txt.encode("utf-8")
                self.send_response(HTTPStatus.OK)
                self._send_cors()
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("X-RL-Live-Version", str(live_ver))
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

            if parsed.path == "/api/download":
                qs = urllib.parse.parse_qs(parsed.query)
                rel = (qs.get("path") or [""])[0]
                target_file = (REPO_ROOT / rel).resolve()
                try:
                    target_file.relative_to(OUTPUT_RL_ROOT)
                except ValueError:
                    self._send_json(HTTPStatus.FORBIDDEN, {"error": "Acesso permitido apenas dentro de output/rl/."})
                    return
                if not target_file.is_file():
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Arquivo nao encontrado."})
                    return
                data = target_file.read_bytes()
                ctype = "text/html; charset=utf-8" if target_file.suffix == ".html" else "text/plain; charset=utf-8"
                self.send_response(HTTPStatus.OK)
                self._send_cors()
                self.send_header("Content-Type", ctype)
                if target_file.suffix != ".html":
                    self.send_header("Content-Disposition", f'attachment; filename="{target_file.name}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

            # Serve RoboStorm static files (e.g. /index.html, /assets/...) safely within REPO_ROOT
            rel_path = urllib.parse.unquote(parsed.path.lstrip("/"))
            static_file = (REPO_ROOT / rel_path).resolve()
            try:
                static_file.relative_to(REPO_ROOT.resolve())
                in_repo = True
            except ValueError:
                in_repo = False
            if in_repo and static_file.is_file():
                ctype, _ = mimetypes.guess_type(str(static_file))
                data = static_file.read_bytes()
                self.send_response(HTTPStatus.OK)
                self._send_cors()
                self.send_header("Content-Type", ctype or "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                # site em desenvolvimento: o navegador sempre pede a versao atual (sem copia antiga em cache)
                self.send_header("Cache-Control", "no-cache, must-revalidate")
                self.end_headers()
                self.wfile.write(data)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Rota nao encontrada."})

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(raw.decode("utf-8"))
            except json.JSONDecodeError:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "JSON invalido."})
                return

            if parsed.path == "/api/maps/save":
                try:
                    self._send_json(HTTPStatus.OK, {"ok": True, "map": save_map(payload)})
                except Exception as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

            if parsed.path == "/api/maps/delete":
                try:
                    p_m = _map_path(payload.get("id", ""))
                    if p_m.is_file():
                        p_m.unlink()
                    self._send_json(HTTPStatus.OK, {"ok": True})
                except Exception as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

            if parsed.path == "/api/start":
                try:
                    env_name = str(payload.get("env", "line"))
                    if env_name not in TrainingManager.VALID_ENVS:
                        raise ValueError("Modalidade invalida.")
                    target = payload.get("target", "both")
                    if target not in ("arduino", "esp32", "both"):
                        raise ValueError("Alvo invalido.")
                    raw_ch = payload.get("challenges")
                    raw_sn = payload.get("sensors")
                    cfg = {
                        "env": env_name,
                        "target": target,
                        "arduino_layers": list(parse_layers(str(payload.get("arduino_layers", ",".join(map(str, ARDUINO_DEFAULT_LAYERS)))))),
                        "esp32_layers": list(parse_layers(str(payload.get("esp32_layers", ",".join(map(str, ESP32_DEFAULT_LAYERS)))))),
                        "critic_layers": list(parse_layers(str(payload.get("critic_layers", ",".join(map(str, CRITIC_DEFAULT_LAYERS)))))),
                        "num_envs": max(64, min(8192, int(payload.get("num_envs", 2048)))),
                        "steps": max(10000, int(payload.get("steps", 6000000))),
                        "lr": float(payload.get("lr", 5e-4)),
                        "randomize": bool(payload.get("randomize", True)),
                        "curriculum": bool(payload.get("curriculum", True)),
                        "challenges": {str(k): bool(v) for k, v in raw_ch.items()} if isinstance(raw_ch, dict) else {},
                        "sensors": {str(k): bool(v) for k, v in raw_sn.items()} if isinstance(raw_sn, dict) else {},
                        "seed": int(payload.get("seed", 42)),
                        "out": str(payload.get("out") or f"output/rl/{env_name}"),
                        "maps_frac": max(0.1, min(0.9, float(payload.get("maps_frac", 0.5)))),
                    }
                    # obstaculo sem ultrassom = robo cego: a rede nunca aprende a desviar
                    if env_name in LINE_ENVS and any(cfg["challenges"].get(k) for k in ("obst", "beco", "gargalo", "labirinto")):
                        cfg["sensors"]["ultrassom"] = True
                    ids = [str(x) for x in (payload.get("maps") or [])]
                    if ids and env_name in LINE_ENVS:
                        mm = []
                        for i in ids:
                            p_m = _map_path(i)
                            if p_m.is_file():
                                mm.append(json.loads(p_m.read_text(encoding="utf-8")))
                        cfg["custom_maps"] = mm
                        cfg["maps"] = [m["id"] for m in mm]
                        # blocos desenhados no segue-linha precisam do desafio de obstaculos e do ultrassom
                        if env_name == "line" and any(m.get("blocos") for m in mm):
                            cfg["challenges"]["obst"] = True
                            cfg["sensors"]["ultrassom"] = True
                except Exception as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                    return

                ok, msg = MANAGER.start(cfg)
                self._send_json(HTTPStatus.OK if ok else HTTPStatus.CONFLICT, {"ok": ok, "message": msg})
                return

            if parsed.path == "/api/stop":
                stopped = MANAGER.request_stop()
                self._send_json(HTTPStatus.OK, {"ok": stopped})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Rota nao encontrada."})

    return DashboardHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Painel visual ao vivo para treino RL GPU (RoboStorm).")
    parser.add_argument("--host", default="127.0.0.1", help="Host local (padrao: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8795, help="Porta HTTP (padrao: 8795)")
    parser.add_argument("--no-browser", action="store_true", help="Nao abrir navegador automaticamente")
    args = parser.parse_args()

    html_path = THIS_DIR / "dashboard.html"
    handler = make_handler(html_path)
    server = None
    last_exc = None
    candidate_ports = list(range(args.port, args.port + 31)) + [0]
    for port in candidate_ports:
        try:
            server = ThreadingHTTPServer((args.host, port), handler)
            break
        except OSError as exc:
            last_exc = exc
    if server is None:
        raise last_exc
    actual_port = server.server_address[1]
    if actual_port != args.port:
        print(f"Aviso: porta {args.port} ocupada/reservada pelo Windows; usando porta {actual_port}.")
    url = f"http://{args.host}:{actual_port}/"
    sim_url = f"http://{args.host}:{actual_port}/index.html"
    print(f"Painel RoboStorm RL GPU rodando em: {url}")
    print(f"Simulador RoboStorm (aba RL GPU) : {sim_url}")
    print("Pressione Ctrl+C para encerrar.")
    if not args.no_browser:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrando painel...")
        MANAGER.request_stop()
        server.shutdown()


if __name__ == "__main__":
    main()
