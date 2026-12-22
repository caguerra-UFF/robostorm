# -*- coding: utf-8 -*-
"""Captura telas reais 1920x1080 do site RoboStorm para a continuação V2 do vídeo."""
from __future__ import annotations

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "video_sandbox" / "work_robostorm_curso_v2" / "telas"
OUT_DIR.mkdir(parents=True, exist_ok=True)

URL = (ROOT / "index.html").as_uri()

SUMO_ESP32_INO = """// Sumo RL GPU
#ifdef ESP32
const int ENA = 25; const int IN1 = 26; const int IN2 = 27;
const int ENB = 14; const int IN3 = 12; const int IN4 = 13;
const float IR_MIN = 600.0f; const float IR_MAX = 3600.0f;
const int BORDA_E = 36; const int BORDA_D = 39;
const int TRIG_E = 16; const int ECHO_E = 17;
const int TRIG_C = 18; const int ECHO_C = 19;
const int TRIG_D = 21; const int ECHO_D = 22;
#else
const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const float IR_MIN = 150.0f; const float IR_MAX = 845.0f;
const int BORDA_E = A0; const int BORDA_D = A1;
const int TRIG_E = 2; const int ECHO_E = 4;
const int TRIG_C = 7; const int ECHO_C = 8;
const int TRIG_D = 12; const int ECHO_D = 13;
#endif
const bool BORDA_BRANCA_ALTO = false;
const float MAX_DIST_CM = 160.0f;
const int VEL_MAX_PWM = 245;
const unsigned long LOOP_MS = 25;
void setup() {}
void loop() {}
"""

SOCCER_ESP32_INO = """// Futebol RL GPU
#ifdef ESP32
const int ENA = 25; const int IN1 = 26; const int IN2 = 27;
const int ENB = 14; const int IN3 = 12; const int IN4 = 13;
const int TRIG_US = 16;
const int ECHO_E  = 17; const int ECHO_C  = 18; const int ECHO_D  = 19;
const int ECHO_AE = 32; const int ECHO_AC = 33; const int ECHO_AD = 23;
#else
const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const int TRIG_US = 2;
const int ECHO_E  = 4;  const int ECHO_C  = 8;  const int ECHO_D  = 12;
const int ECHO_AE = A2; const int ECHO_AC = A3; const int ECHO_AD = A4;
#endif
const float MAX_DIST_CM = 160.0f;
const int VEL_MAX_PWM = 225;
const unsigned long LOOP_MS = 25;
float lerGiroGraus() { return 0.0f; }
void setup() {}
void loop() {}
"""

CHROME_ARGS = [
    "--force-device-scale-factor=1",
    "--use-angle=d3d11",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--hide-scrollbars",
]


def main() -> None:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chrome", headless=True, args=CHROME_ARGS)
        pg = br.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        pg.goto(URL, wait_until="domcontentloaded")
        pg.wait_for_timeout(1200)

        # 1. Fluxo guiado (passo 1)
        pg.click("#btnAbrirSimDireto")
        pg.wait_for_selector("#dlgFluxoSimulador[open]", timeout=8000)
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(OUT_DIR / "tela_fluxo_3passos.png"))
        print("OK tela_fluxo_3passos.png")

        # 2. Passo 2 (mapas) -> abrir robô real
        pg.click('#dlgFluxoSimulador .fl-vcard[data-mode="manual"]')
        pg.wait_for_selector("#dlgFluxoSimulador .fl-map-card", timeout=5000)
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(OUT_DIR / "tela_fluxo_mapas.png"))
        print("OK tela_fluxo_mapas.png")

        pg.click("#dlgFluxoSimulador .fl-map-card >> nth=0")
        pg.wait_for_selector("#dlgFluxoSimulador .fl-code-card", timeout=5000)
        cat_card = pg.locator('#dlgFluxoSimulador .fl-code-card[data-kind="cat"]').first
        if cat_card.count():
            cat_card.click()
        else:
            pg.locator("#dlgFluxoSimulador .fl-code-card").first.click()
        pg.wait_for_selector("#dlgCodigo[open]", timeout=8000)
        pg.wait_for_timeout(700)

        # 3. Aba Otimização (7 etapas + parada)
        pg.click('[data-code-tab="treino"]')
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(OUT_DIR / "tela_otim_7etapas.png"))
        print("OK tela_otim_7etapas.png")

        # 4. Aba RL GPU (lista 14 pré-treinados)
        pg.click('[data-code-tab="rlgpu"]')
        pg.wait_for_timeout(700)
        # Scroll a bit down inside left pane so pre-trained cards show clearly
        pg.evaluate("""() => {
            const p = document.getElementById('rlGpuMelhores');
            if (p) p.scrollIntoView({block: 'nearest'});
        }""")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT_DIR / "tela_rl_aba.png"))
        print("OK tela_rl_aba.png")

        # 5. Aplicar modelo pré-treinado em R1 + ativar aba Rede no Raio-X
        pg.evaluate("() => { const b = document.querySelector('#rlGpuMelhores [data-rl-best=\"0\"][data-rl-role=\"r1\"]'); if (b) b.click(); }")
        pg.wait_for_timeout(1200)
        pg.evaluate("""() => {
            const tab = document.querySelector('[data-xray-view="rede"], [data-xray-tab="rede"]');
            if (tab) { tab.click(); return; }
            for (const b of document.querySelectorAll('#dlgCodigo button')) {
                if (/^rede$/i.test(b.textContent.trim()) || b.getAttribute('data-view') === 'rede') {
                    b.click(); break;
                }
            }
        }""")
        pg.wait_for_timeout(1500)
        pg.screenshot(path=str(OUT_DIR / "tela_rl_rede_vivo.png"))
        print("OK tela_rl_rede_vivo.png")

        # 6. Mapa Misto no seletor de arenas
        pg.evaluate("""() => {
            const sel = document.getElementById('simArenaSelect') || document.querySelector('#dlgCodigo select');
            if (!sel) return;
            for (const opt of sel.options) {
                if (/misto/i.test(opt.text) || /misto/i.test(opt.value)) {
                    sel.value = opt.value;
                    sel.dispatchEvent(new Event('change', {bubbles: true}));
                    break;
                }
            }
        }""")
        pg.wait_for_timeout(1200)
        pg.screenshot(path=str(OUT_DIR / "tela_mapa_misto.png"))
        print("OK tela_mapa_misto.png")

        # 7. Ficha de montagem (azul quadriculado)
        pg.evaluate("() => { const b = document.querySelector('#rlGpuMelhores [data-rl-ficha=\"0\"]'); if (b) b.click(); }")
        pg.wait_for_selector("#dlgFicha[open] .carimbo", timeout=8000)
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(OUT_DIR / "tela_ficha_azul.png"))
        print("OK tela_ficha_azul.png")

        # 8. Ficha de montagem (tema branco)
        pg.click('[data-ficha-acao="tema"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT_DIR / "tela_ficha_branco.png"))
        print("OK tela_ficha_branco.png")

        # Voltar para azul e abrir Futebol dinâmico
        pg.click('[data-ficha-acao="tema"]')
        pg.evaluate(
            "([code]) => window.RoboFicha.abrirTexto({ titulo: 'FUTEBOL · ESP32 [32,16]', arquivo: 'soccer_esp32.ino', alvo: 'esp32', env: 'soccer' }, code, null)",
            [SOCCER_ESP32_INO],
        )
        pg.wait_for_selector("#dlgFicha[open] .carimbo", timeout=8000)
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(OUT_DIR / "tela_ficha_sumo_futebol.png"))
        print("OK tela_ficha_sumo_futebol.png")

        br.close()


if __name__ == "__main__":
    main()
