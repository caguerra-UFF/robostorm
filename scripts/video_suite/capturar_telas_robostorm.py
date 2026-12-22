# -*- coding: utf-8 -*-
"""Captura telas reais do RoboStorm em 1920x1080 usando Playwright Chromium.

Gera os takes em H:\\SITEROBOSTORM\\video_sandbox\\work_robostorm\\takes\\:
  - ato1_portal.webm       (portal inicial + categoria Segue-Linha + card 3D)
  - ato2_codigo_tabs.webm  (Editor .ino -> Comentado -> Esquema)
  - ato2_codigo_xray.webm  (Raio-X interativo + configuração de hardware/sensores)
  - ato2_lab.webm          (Construtor de Lógica Arduino rodando na pista infinita, sem IA)
  - ato3_inf_linha.webm    (Pista infinita em paisagem: Segue-Linha -> Labirinto)
  - ato3_inf_fim.webm      (Pista infinita encerrando com FIM DO PERCURSO + recorde)
  - ato4_ml_cfg.webm       (Aba Treino IA: alvo, permissões e modos Parâmetros vs Lógica)
  - ato4_ml_rew.webm       (Painel de Recompensas/Penalidades + enxame/mutação)
  - ato5_base.webm         (Início em pista infinita exigente mostrando limite do código base)
  - ato5_enxame.webm       (Treino em enxame evoluindo do zero por várias gerações na pista infinita)
  - ato5_duelo.webm        (Aplicar IA no Robô 2 + Competir: Meu Código vs IA ao vivo)
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SUITE_DIR = Path(__file__).resolve().parent
if str(SUITE_DIR) not in sys.path:
    sys.path.insert(0, str(SUITE_DIR))

from common import CHROME_ARGS, FFPROBE, H, W, WORK  # noqa: E402

TAKES_DIR = WORK / "takes"
BASE_URL = "http://127.0.0.1:4173/index.html"


def probe_dur(p: Path) -> float:
    out = subprocess.check_output(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(p)],
        text=True,
    ).strip()
    return float(out or 0.0)


def _save_video(pg, br, ctx, tmp_dir: Path, dest_webm: Path) -> Path:
    vid = pg.video
    pg.close()
    ctx.close()
    br.close()
    src = Path(vid.path())
    dest_webm.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest_webm)
    for f in tmp_dir.glob("*"):
        try:
            f.unlink()
        except OSError:
            pass
    d = probe_dur(dest_webm)
    print(f"[TAKE] {dest_webm.name:24s} -> {d:5.2f}s", flush=True)
    return dest_webm


def _new_rec(pw, tmp_dir: Path):
    tmp_dir.mkdir(parents=True, exist_ok=True)
    for f in tmp_dir.glob("*"):
        try:
            f.unlink()
        except OSError:
            pass
    br = pw.chromium.launch(channel="chrome", headless=True, args=CHROME_ARGS)
    ctx = br.new_context(
        viewport={"width": W, "height": H},
        device_scale_factor=1,
        record_video_dir=str(tmp_dir),
        record_video_size={"width": W, "height": H},
    )
    pg = ctx.new_page()
    pg.add_init_script("localStorage.removeItem('robostorm_api_key_v1');")
    errors: list[str] = []
    pg.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
    return br, ctx, pg, errors


def _open_stormline(pg, url: str = f"{BASE_URL}?reload=20"):
    pg.goto(url, wait_until="load")
    pg.wait_for_selector("[data-cat-id='segue-linha']", timeout=10000)
    pg.wait_for_timeout(500)
    pg.locator("[data-cat-id='segue-linha']").click()
    pg.wait_for_selector("[data-open-code][data-robo-idx='0']", timeout=10000)
    pg.wait_for_timeout(400)
    pg.locator("[data-open-code][data-robo-idx='0']").first.click()
    pg.wait_for_selector("#simPistaInfinita", state="visible", timeout=10000)
    pg.wait_for_timeout(500)


def record_ato1_portal(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    pg.goto(f"{BASE_URL}?reload=20", wait_until="load")
    pg.wait_for_selector("[data-cat-id='segue-linha']", timeout=10000)
    pg.wait_for_timeout(2400)
    pg.locator("[data-cat-id='segue-linha']").click()
    pg.wait_for_selector(".robo-card[data-robo-idx='0']", timeout=10000)
    pg.wait_for_timeout(1600)
    # Roda suavemente o viewer 3D no primeiro card de robô
    card = pg.locator(".robo-card[data-robo-idx='0']").first
    if card.count():
        box = card.bounding_box()
        if box:
            pg.mouse.move(box["x"] + box["width"] * 0.45, box["y"] + box["height"] * 0.30)
            pg.mouse.down()
            pg.mouse.move(box["x"] + box["width"] * 0.72, box["y"] + box["height"] * 0.28, steps=20)
            pg.mouse.up()
    pg.wait_for_timeout(3400)
    assert not errs, f"Erros em ato1_portal: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato1_portal.webm")


def record_ato2_codigo_tabs(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.wait_for_timeout(2200)
    pg.locator("[data-code-tab='comentado']").click()
    pg.wait_for_timeout(2600)
    pg.locator("[data-code-tab='esquema']").click()
    pg.wait_for_timeout(3400)
    assert not errs, f"Erros em ato2_codigo_tabs: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato2_codigo_tabs.webm")


def record_ato2_codigo_xray(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPistaInfinita").click()
    pg.wait_for_timeout(700)
    # Abre gaveta Avançado do Raio-X (Tração, Motor, Bateria e arranjos de sensores)
    pg.locator("#btnHwAdv").click()
    pg.wait_for_timeout(1400)
    btns = pg.locator("#simXrayPresets [data-xray-preset]")
    btns.nth(1).click()  # Em V
    pg.wait_for_timeout(1900)
    btns.nth(0).click()  # Linha
    pg.wait_for_timeout(1600)
    pg.locator("#btnHwAdv").click()  # recolhe para destacar chassi + lista de sensores
    pg.wait_for_timeout(800)
    xray = pg.locator("#simXrayCanvas").first
    if xray.count():
        box = xray.bounding_box()
        if box:
            pg.mouse.move(box["x"] + box["width"] * 0.50, box["y"] + box["height"] * 0.25)
            pg.wait_for_timeout(1400)
    assert not errs, f"Erros em ato2_codigo_xray: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato2_codigo_xray.webm")


def record_ato2_lab(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    pg.goto(f"{BASE_URL}?lab=1", wait_until="load")
    pg.wait_for_selector("[data-act='aba'][data-aba='sim']", timeout=10000)
    pg.wait_for_timeout(800)
    pg.locator("[data-act='aba'][data-aba='sim']").click()
    pg.wait_for_selector("#labPistaInf", state="visible", timeout=10000)
    pg.wait_for_timeout(700)
    pg.locator("#labPistaInf").click()
    pg.wait_for_timeout(700)
    pg.locator("[data-act='simRodar']").click()
    pg.wait_for_timeout(6800)
    assert not errs, f"Erros em ato2_lab: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato2_lab.webm")


def record_ato3_inf_linha(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPistaInfinita").click()
    pg.locator("#simVel").select_option("2")
    pg.wait_for_timeout(3800)
    pg.locator("#simPreset").select_option("labirinto")
    pg.wait_for_timeout(4200)
    assert not errs, f"Erros em ato3_inf_linha: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato3_inf_linha.webm")


def record_ato3_inf_fim(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPistaInfinita").click()
    pg.locator("#simVel").select_option("2")
    pg.wait_for_timeout(2000)
    # Gira 90 graus para forçar saída limpa da linha e mostrar o banner FIM DO PERCURSO + recorde
    pg.locator("#simGirar").click()
    pg.wait_for_timeout(150)
    pg.locator("#simGirar").click()
    pg.wait_for_timeout(5600)
    assert not errs, f"Erros em ato3_inf_fim: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato3_inf_fim.webm")


def record_ato4_ml_cfg(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(1800)
    # Alterna permissoes visualmente: Só parâmetros <-> Lógica evolutiva
    pg.locator("#aiOptLogic").click()
    pg.wait_for_timeout(1800)
    pg.locator("#aiOptLogic").click()
    pg.wait_for_timeout(1400)
    pg.locator("#aiOptSensorPos").click()
    pg.wait_for_timeout(1600)
    pg.locator("#aiOptAddSensors").click()
    pg.wait_for_timeout(2200)
    assert not errs, f"Erros em ato4_ml_cfg: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato4_ml_cfg.webm")


def record_ato4_ml_rew(pw, tmp_dir: Path):
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(800)
    pg.locator("#aiBtnRewards").click()
    pg.wait_for_timeout(2600)
    # Mostra presets de recompensas/penalidades (Prudente -> Padrão) e fecha para focar enxame/mutação
    pg.locator("[data-rew-preset='prudente']").click()
    pg.wait_for_timeout(1800)
    pg.locator("[data-rew-preset='padrao']").click()
    pg.wait_for_timeout(1200)
    pg.locator("#aiBtnRewards").click()
    pg.wait_for_timeout(1000)
    pg.locator("#aiPopSelect").select_option("24")
    pg.locator("#aiMutSelect").select_option("0.45")
    pg.wait_for_timeout(1800)
    assert not errs, f"Erros em ato4_ml_rew: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato4_ml_rew.webm")


def record_ato5_seq(pw, tmp_dir: Path):
    """Grava sequência contínua em pista exigente (90 graus infinita): base -> enxame evoluindo -> Aplicar IA -> Competir."""
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPreset").select_option("segue-linha-90")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(1200)
    # 1) Código base (Gen 1)
    pg.locator("#aiBtnGen1").click()
    pg.wait_for_timeout(2600)
    assert not errs, f"Erros em ato5_base: {errs}"
    _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato5_base.webm")

    # 2) Nova sessão contínua gravando enxame ao vivo evoluindo até ganhar bem do base
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPreset").select_option("segue-linha-90")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(600)
    pg.locator("#aiPopSelect").select_option("24")
    pg.locator("#aiMutSelect").select_option("0.28")
    pg.locator("#aiBtnLive").click()
    pg.wait_for_timeout(8600)
    pg.locator("#aiBtnLive").click()  # pausa no pico
    pg.wait_for_timeout(600)
    assert not errs, f"Erros em ato5_enxame: {errs}"
    _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato5_enxame.webm")

    # 3) Turbo +5 rápido -> Aplicar IA no Robô 2 -> Competir ao vivo
    br, ctx, pg, errs = _new_rec(pw, tmp_dir)
    _open_stormline(pg)
    pg.locator("#simPreset").select_option("segue-linha-90")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(500)
    pg.locator("#aiBtnTurbo5").click()
    pg.wait_for_timeout(2400)
    pg.locator("#aiBtnLoadR2").click()
    pg.wait_for_timeout(1200)
    pg.locator("#aiBtnDuel").click()
    pg.wait_for_timeout(5200)
    assert not errs, f"Erros em ato5_duelo: {errs}"
    return _save_video(pg, br, ctx, tmp_dir, TAKES_DIR / "ato5_duelo.webm")


def main():
    force = "--force" in sys.argv
    TAKES_DIR.mkdir(parents=True, exist_ok=True)
    tmp_dir = WORK / "_tmp_rec"
    with sync_playwright() as pw:
        if force or not (TAKES_DIR / "ato1_portal.webm").exists():
            record_ato1_portal(pw, tmp_dir)
        if force or not (TAKES_DIR / "ato2_codigo_tabs.webm").exists():
            record_ato2_codigo_tabs(pw, tmp_dir)
        record_ato2_codigo_xray(pw, tmp_dir)
        record_ato2_lab(pw, tmp_dir)
        record_ato3_inf_linha(pw, tmp_dir)
        record_ato3_inf_fim(pw, tmp_dir)
        record_ato4_ml_cfg(pw, tmp_dir)
        record_ato4_ml_rew(pw, tmp_dir)
        record_ato5_seq(pw, tmp_dir)
    info = {p.name: round(probe_dur(p), 2) for p in sorted(TAKES_DIR.glob("*.webm"))}
    (WORK / "takes_durations.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    print("\n[TAKES CONCLUÍDOS]", json.dumps(info, indent=2), flush=True)


if __name__ == "__main__":
    main()
