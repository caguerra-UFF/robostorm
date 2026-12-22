# -*- coding: utf-8 -*-
"""Grava takes reais longos e didáticos (1920x1080) para o Curso Completo RoboStorm."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SUITE_DIR = Path(__file__).resolve().parent
ROOT = SUITE_DIR.parents[1]
if str(SUITE_DIR) not in sys.path:
    sys.path.insert(0, str(SUITE_DIR))

from common import CHROME_ARGS, FFPROBE, H, W  # noqa: E402

WORK_CURSO = ROOT / "video_sandbox" / "work_robostorm_curso"
TAKES_DIR = WORK_CURSO / "takes"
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
    print(f"[TAKE-CURSO] {dest_webm.name:24s} -> {probe_dur(dest_webm):5.2f}s", flush=True)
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
    errs: list[str] = []
    pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    return br, ctx, pg, errs


def _open_stormline(pg, reload_v: int = 30):
    pg.goto(f"{BASE_URL}?reload={reload_v}", wait_until="load")
    pg.wait_for_selector("[data-cat-id='segue-linha']", timeout=10000)
    pg.wait_for_timeout(450)
    pg.locator("[data-cat-id='segue-linha']").click()
    pg.wait_for_selector("[data-open-code][data-robo-idx='0']", timeout=10000)
    pg.wait_for_timeout(400)
    pg.locator("[data-open-code][data-robo-idx='0']").first.click()
    pg.wait_for_selector("#simPistaInfinita", state="visible", timeout=10000)
    pg.wait_for_timeout(450)


def record_c_portal(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    pg.goto(f"{BASE_URL}?reload=30", wait_until="load")
    pg.wait_for_selector("[data-cat-id='segue-linha']", timeout=10000)
    pg.wait_for_timeout(2800)
    pg.locator("[data-cat-id='segue-linha']").click()
    pg.wait_for_selector(".robo-card[data-robo-idx='0']", timeout=10000)
    pg.wait_for_timeout(1600)
    card = pg.locator(".robo-card[data-robo-idx='0']").first
    box = card.bounding_box()
    if box:
        pg.mouse.move(box["x"] + box["width"] * 0.42, box["y"] + box["height"] * 0.30)
        pg.mouse.down()
        pg.mouse.move(box["x"] + box["width"] * 0.72, box["y"] + box["height"] * 0.28, steps=26)
        pg.mouse.up()
    pg.wait_for_timeout(3200)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_portal.webm")


def record_c_codigo_setup(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 31)
    ed = pg.locator("#dlgCodigoEditor")
    box = ed.bounding_box()
    if box:
        pg.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + 80)
    pg.wait_for_timeout(2600)
    # Rola suavemente mostrando setup() e loop() enquanto o robô segue a linha
    pg.evaluate("document.getElementById('dlgCodigoEditor').scrollTop = 260")
    pg.wait_for_timeout(3200)
    pg.evaluate("document.getElementById('dlgCodigoEditor').scrollTop = 520")
    pg.wait_for_timeout(3200)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_codigo_setup.webm")


def record_c_codigo_tabs(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 32)
    pg.locator("[data-code-tab='comentado']").click()
    pg.wait_for_timeout(4200)
    pg.locator("[data-code-tab='esquema']").click()
    pg.wait_for_timeout(4800)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_codigo_tabs.webm")


def record_c_raiox_hw(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 33)
    pg.locator("#btnHwAdv").click()
    pg.wait_for_timeout(2000)
    btns = pg.locator("#simXrayPresets [data-xray-preset]")
    btns.nth(1).click()  # Em V
    pg.wait_for_timeout(2200)
    btns.nth(2).click()  # Bordas
    pg.wait_for_timeout(1800)
    btns.nth(0).click()  # Linha
    pg.wait_for_timeout(1500)
    pg.locator("#btnHwAdv").click()
    pg.wait_for_timeout(2200)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_raiox_hw.webm")


def record_c_lab_modo(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    pg.goto(f"{BASE_URL}?lab=1", wait_until="load")
    pg.wait_for_selector("[data-act='aba'][data-aba='sim']", timeout=10000)
    pg.wait_for_timeout(1800)
    pg.locator("[data-act='aba'][data-aba='sim']").click()
    pg.wait_for_selector("#labPistaInf", state="visible", timeout=10000)
    pg.wait_for_timeout(900)
    pg.locator("#labPistaInf").click()
    pg.wait_for_timeout(700)
    pg.locator("[data-act='simRodar']").click()
    pg.wait_for_timeout(6500)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_lab_modo.webm")


def record_c_infinita_paisagem(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 34)
    pg.locator("#simPistaInfinita").click()
    pg.locator("#simVel").select_option("2")
    pg.wait_for_timeout(4800)
    pg.locator("#simPreset").select_option("labirinto")
    pg.wait_for_timeout(4800)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_infinita_paisagem.webm")


def record_c_infinita_fim(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 35)
    pg.locator("#simPistaInfinita").click()
    pg.locator("#simVel").select_option("2")
    pg.wait_for_timeout(2400)
    pg.locator("#simGirar").click()
    pg.wait_for_timeout(180)
    pg.locator("#simGirar").click()
    pg.wait_for_timeout(6200)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_infinita_fim.webm")


def record_c_ml_ajustes(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 36)
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(900)
    pg.locator("#aiBtnRewards").click()
    pg.wait_for_timeout(2800)
    pg.locator("[data-rew-preset='prudente']").click()
    pg.wait_for_timeout(2200)
    pg.locator("[data-rew-preset='velocista']").click()
    pg.wait_for_timeout(2000)
    pg.locator("[data-rew-preset='padrao']").click()
    pg.wait_for_timeout(1400)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ml_ajustes.webm")


def record_c_ex1_base(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 37)
    pg.locator("#simPreset").select_option("segue-linha-90")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(900)
    pg.locator("#aiBtnGen1").click()
    pg.wait_for_timeout(4800)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ex1_base.webm")


def record_c_ex1_enxame(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 38)
    pg.locator("#simPreset").select_option("segue-linha-90")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(600)
    pg.locator("#aiPopSelect").select_option("24")
    pg.locator("#aiMutSelect").select_option("0.28")
    pg.locator("#aiBtnLive").click()
    pg.wait_for_timeout(12000)
    pg.locator("#aiBtnLive").click()
    pg.wait_for_timeout(1000)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ex1_enxame.webm")


def record_c_ex2_lab_par(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 39)
    pg.locator("#simPreset").select_option("labirinto")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(600)
    # Desmarca Lógica para mostrar modo Só parâmetros travando sem sensores laterais
    pg.locator("#aiOptLogic").click()
    pg.wait_for_timeout(1400)
    pg.locator("#aiBtnTurbo5").click()
    pg.wait_for_timeout(4800)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ex2_lab_par.webm")


def record_c_ex2_lab_log(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 40)
    pg.locator("#simPreset").select_option("labirinto")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(500)
    pg.locator("#aiOptSensorPos").click()
    pg.locator("#aiOptAddSensors").click()
    pg.wait_for_timeout(600)
    pg.locator("#aiBtnTurbo5").click()
    pg.wait_for_timeout(2800)
    pg.locator("#aiBtnLive").click()
    pg.wait_for_timeout(6800)
    pg.locator("#aiBtnLive").click()
    pg.wait_for_timeout(900)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ex2_lab_log.webm")


def record_c_ex3_duelo(pw, tmp):
    br, ctx, pg, errs = _new_rec(pw, tmp)
    _open_stormline(pg, 41)
    pg.locator("#simPreset").select_option("segue-linha")
    pg.locator("#simPistaInfinita").click()
    pg.locator("[data-code-tab='treino']").click()
    pg.wait_for_timeout(500)
    pg.locator("#aiBtnTurbo5").click()
    pg.wait_for_timeout(2600)
    pg.locator("#aiBtnLoadR2").click()
    pg.wait_for_timeout(1200)
    pg.locator("#aiBtnDuel").click()
    pg.wait_for_timeout(6500)
    assert not errs, errs
    return _save_video(pg, br, ctx, tmp, TAKES_DIR / "c_ex3_duelo.webm")


def main():
    force = "--force" in sys.argv
    TAKES_DIR.mkdir(parents=True, exist_ok=True)
    tmp = WORK_CURSO / "_tmp_rec"
    recs = [
        ("c_portal.webm", record_c_portal),
        ("c_codigo_setup.webm", record_c_codigo_setup),
        ("c_codigo_tabs.webm", record_c_codigo_tabs),
        ("c_raiox_hw.webm", record_c_raiox_hw),
        ("c_lab_modo.webm", record_c_lab_modo),
        ("c_infinita_paisagem.webm", record_c_infinita_paisagem),
        ("c_infinita_fim.webm", record_c_infinita_fim),
        ("c_ml_ajustes.webm", record_c_ml_ajustes),
        ("c_ex1_base.webm", record_c_ex1_base),
        ("c_ex1_enxame.webm", record_c_ex1_enxame),
        ("c_ex2_lab_par.webm", record_c_ex2_lab_par),
        ("c_ex2_lab_log.webm", record_c_ex2_lab_log),
        ("c_ex3_duelo.webm", record_c_ex3_duelo),
    ]
    with sync_playwright() as pw:
        for fname, fn in recs:
            if not force and (TAKES_DIR / fname).exists():
                print(f"[REUSE-TAKE] {fname}", flush=True)
                continue
            fn(pw, tmp)
    info = {p.name: round(probe_dur(p), 2) for p in sorted(TAKES_DIR.glob("*.webm"))}
    (WORK_CURSO / "takes_durations.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    print("\n[TAKES CURSO CONCLUÍDOS]", json.dumps(info, indent=2), flush=True)


if __name__ == "__main__":
    main()
