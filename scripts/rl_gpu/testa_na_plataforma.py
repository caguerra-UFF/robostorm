"""Ensaio controlado dos treinos prontos (assets/rl-melhores/melhores.js) na plataforma (index.html).
Para validar o uso normal com relógio e renderização do Chrome, executar também valida_navegador.py.
cada modelo numa pagina nova, aplicado pelo botao real "-> R1" (e depois "-> R2"), simulado a 60 quadros/s
exatos (16,67 ms por quadro, velocidade 1x), sem depender do requestAnimationFrame do Chrome headless.

Uso:  python scripts/rl_gpu/testa_na_plataforma.py <raiz_do_site> <pasta_saida> [segundos=60] [indices=0,1,..|""] [motorId|""] [sementes=101,102,103,104,105]
Cada semente fixa a posicao dos desafios (blocos etc.): todos os modelos correm nas MESMAS pistas.
Saida: uma imagem por modelo com o rastro completo (verde = largada) e resultado.json com:
  dist_m (distancia percorrida), parado_s (tempo em janelas de 3 s com < 1,8 cm de deslocamento),
  primeiro_travamento_s, casas (casas de 13,5 cm visitadas = progresso real), contato_bloco_frac (amostras com o centro a < 10,8 cm de um bloco),
  angulos dos ultrassons aplicados (R1 e R2) e erros da pagina.
Requer: playwright + Google Chrome."""
import base64, json, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1]
OUT = sys.argv[2]
SIM_S = float(sys.argv[3]) if len(sys.argv) > 3 else 60
ONLY = [int(x) for x in sys.argv[4].split(",")] if len(sys.argv) > 4 and sys.argv[4] else None
MOTOR = sys.argv[5] if len(sys.argv) > 5 else ""
import os
# montagem dos ultrassons (opcional): RL_US_MONTAGEM='{"D4":{"fwd":18,"lat":0,"angleDeg":-50},...}' (px; 1 px = 0,45 cm)
MONTAGEM = json.loads(os.environ.get("RL_US_MONTAGEM", "null") or "null")
JS_EXTRA = os.environ.get("RL_JS_EXTRA", "")  # JS rodado apos montar cada pista (experimentos de regra)
SEEDS = [int(x) for x in sys.argv[6].split(",")] if len(sys.argv) > 6 and sys.argv[6] else [101, 102, 103, 104, 105]
PORT = int(os.environ.get("RL_PORT", "8813"))  # portas diferentes permitem rodar testes em paralelo
from pista_chrome import ARGS, HOOK, RUN, DRAW, metricas

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=ROOT,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)
todos = []
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel="chrome", headless=True, args=ARGS)
        n = None
        i = 0
        while True:
            if ONLY is not None and i not in ONLY:
                i += 1
                if n is not None and i >= n:
                    break
                continue
            pg = br.new_page(viewport={"width": 1500, "height": 950})
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.add_init_script(HOOK)
            pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load", timeout=180000)
            pg.wait_for_function("window.RL_MELHORES && document.querySelectorAll('#rlGpuMelhores [data-rl-best]').length > 0")
            meta = pg.evaluate(f"window.RL_MELHORES[{i}]")
            n = pg.evaluate("window.RL_MELHORES.length")
            pg.evaluate(f"document.querySelector(\"#rlGpuMelhores [data-rl-best='{i}'][data-rl-role='r1']\").click()")
            pg.wait_for_function("window.__sim && (window.__sim.robots[0].code||'').indexOf('rlInfer')>=0", timeout=15000)
            time.sleep(0.3)
            st = pg.evaluate("document.getElementById('simStatus').textContent")
            if MOTOR:
                pg.evaluate(f"window.__sim.robots[0].motorId = '{MOTOR}'")
            if MONTAGEM:
                pg.evaluate("""(mo)=>{const s=window.__sim; s.getHardwareConfig(0).sensors.forEach(x=>{ if(x.typeId==='hcsr04' && mo[x.pin]) s.updateSensor(x.uid, mo[x.pin], 0); });}""", MONTAGEM)
            t0 = time.time()
            por_semente = []
            for seed in SEEDS:
                pg.evaluate(f"(()=>{{var s=window.__sim; s.setInfExtras(s.getInfExtras(), {seed}); s.resetRobot();}})()")
                if JS_EXTRA:
                    pg.evaluate(JS_EXTRA)
                res = pg.evaluate(RUN, {"simS": SIM_S})
                m = metricas(res)
                png = pg.evaluate(DRAW, res["pts"])
                open(f"{OUT}/m{i:02d}_s{seed}_{meta['arquivo']}.png", "wb").write(base64.b64decode(png.split(",")[1]))
                por_semente.append({"semente": seed, "simS": round(res["simS"], 1), "morto": res["morto"], "n_obst": len(res["obs"]),
                                    "contato_bloco_frac": res["contactFrac"], "motor_medio": round(res["motorMean"], 2), **m})
            # botao R2 tambem
            pg.evaluate(f"document.querySelector(\"#rlGpuMelhores [data-rl-best='{i}'][data-rl-role='r2']\").click()")
            time.sleep(1.5)
            r2 = pg.evaluate("(()=>{var s=window.__sim; return {on:s.isSecondRobotEnabled(), code:(s.robots[1].code||'').indexOf('rlInfer')>=0, us:s.getHardwareConfig(1).sensors.filter(x=>x.typeId==='hcsr04').map(x=>x.angleDeg)}})()")
            trav = [x for x in por_semente if x["primeiro_travamento_s"] is not None]
            linha = {"i": i, "arquivo": meta["arquivo"], "env": meta["env"], "acerto_pub": meta["acerto"], "status_aplicar": st,
                     "preset": res["preset"], "extras": res["extras"], "nIr": res["nIr"], "nUs": res["nUs"], "usAng": res["usAng"],
                     "motor": MOTOR or "padrao", "sim_s_por_semente": SIM_S, "sementes": SEEDS,
                     "travou_em": f"{len(trav)}/{len(por_semente)}",
                     "casas_media": round(sum(x["casas"] for x in por_semente) / len(por_semente), 1),
                     "dist_media_m": round(sum(x["dist_m"] for x in por_semente) / len(por_semente), 1),
                     "parado_medio_s": round(sum(x["parado_s"] for x in por_semente) / len(por_semente), 1),
                     "por_semente": por_semente, "r2": r2, "erros": errs[:3], "wall_s": round(time.time()-t0, 1)}
            print(json.dumps(linha, ensure_ascii=False), flush=True)
            todos.append(linha)
            pg.close()
            i += 1
            if i >= n:
                break
        br.close()
finally:
    srv.terminate()
json.dump(todos, open(f"{OUT}/resultado.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
