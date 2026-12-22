"""Testa .ino do Mapa Misto em 4 cenarios do site: campo escuro/branco x IR ideal/descalibrado.

Roda numa COPIA do site (nao mexe em assets/rl-melhores) e reinicia o programa em toda corrida (setup + calibracao),
como ligar o robo de novo. IR descalibrado: cada sensor de cada pista ganha branco 60-330 e preto 520-980
(o ideal do site e 150/845). Campo branco: modo de teste campoClaro (sem regra de saida da faixa; so paredes).

Uso: python testa_robustez.py <pasta_trabalho> <saida.json> <sementes a,b,c> nome=arq.ino [nome=arq.ino ...] [seg=60]
"""
import json, os, shutil, subprocess, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
trab, saida, sementes = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
seg = "60"
cands = []
for a in sys.argv[4:]:
    n, v = a.split("=", 1)
    if n == "seg":
        seg = v
    else:
        cands.append((n, Path(v)))
site = trab / "site"
if site.exists():
    shutil.rmtree(site)
shutil.copytree(RAIZ / "assets", site / "assets", ignore=shutil.ignore_patterns("rl-melhores"))
shutil.copy(RAIZ / "index.html", site / "index.html")
(site / "scripts/rl_gpu").mkdir(parents=True)
shutil.copy(RAIZ / "scripts/rl_gpu/empacota_melhores.py", site / "scripts/rl_gpu/")
mel = site / "assets/rl-melhores"
mel.mkdir(parents=True)
lista = []
for n, ino in cands:
    shutil.copy(ino, mel / f"{n}.ino")
    lista.append({"env": "misto", "titulo": n, "nota": "", "quando": "", "alvo": "esp32", "arquivo": n, "acerto": 0, "mortes": 0,
                  "episodios": 0, "params": 0, "fps": 0, "ino_dif": 0, "ino_ok": True})
(mel / "melhores.js").write_text("window.RL_MELHORES = " + json.dumps(lista) + ";\n", encoding="utf-8")
subprocess.run([sys.executable, str(site / "scripts/rl_gpu/empacota_melhores.py")], check=True)

JS = """(()=>{ const s=window.__sim, r=s.robots[0];
  if (%(ruim)s && !window.__irRuim) { window.__irRuim = true; const P=Object.getPrototypeOf(s), o=P._evaluateSensor;
    const u=(a,b)=>{ const v=Math.sin(a*12.9898+b*78.233)*43758.5453; return v-Math.floor(v); };
    P._evaluateSensor=function(rb,x){ o.call(this,rb,x);
      if (x.typeId==='tcrt5000'||x.typeId==='qtr1a') { const i=Number(String(x.pin).replace(/\\D/g,'')), sd=(this.mundo||{}).seed||0;
        const w=60+270*u(sd,i+1), b=520+460*u(sd,i+31);
        x.lastAnalog=Math.max(0,Math.min(1023,Math.round(w+(x.lastAnalog-150)*(b-w)/695))); }
      return x; }; }
  s.applyCodeToRobot(0, r.code); s.mundo.campoClaro=%(claro)s; })()"""
cen = {"escuro_ideal": (0, 0), "branco_ideal": (1, 0), "escuro_ruim": (0, 1), "branco_ruim": (1, 1)}
LOTES = 3  # as pistas sao independentes: cada cenario roda em 3 processos (12 no total)
sem = sementes.split(",")
lotes = [x for x in (sem[j::LOTES] for j in range(LOTES)) if x]
procs = {}
for k, (c, (claro, ruim)) in enumerate(cen.items()):
    for j, lote in enumerate(lotes):
        out = trab / f"{c}_{j}"
        out.mkdir(parents=True, exist_ok=True)
        if not os.environ.get("RL_RETOMA"):
            (out / "resultado.json").unlink(missing_ok=True)
        elif (out / "resultado.json").exists():
            continue  # RL_RETOMA=1: aproveita os lotes que ja terminaram (mesmos modelos e pistas)
        env = dict(os.environ, PYTHONIOENCODING="utf-8", RL_PORT=str(8830 + k * LOTES + j),
                   RL_JS_EXTRA=JS % {"ruim": "true" if ruim else "false", "claro": "true" if claro else "false"})
        procs[c, j] = subprocess.Popen([sys.executable, str(RAIZ / "scripts/rl_gpu/testa_na_plataforma.py"), str(site), str(out), seg, "", "", ",".join(lote)],
                                       env=env, stdout=open(out / "log.txt", "w", encoding="utf-8"), stderr=subprocess.STDOUT)
for p in procs.values():
    p.wait()
res = {}
for c, j in [(c, j) for c in cen for j in range(len(lotes))]:
    out = trab / f"{c}_{j}"
    if not (out / "resultado.json").exists():
        raise SystemExit(f"FALHOU {c} lote {j}: " + (out / "log.txt").read_text(encoding="utf-8")[-800:])
    for m in json.loads((out / "resultado.json").read_text(encoding="utf-8")):
        ps = m["por_semente"]
        v = res.setdefault(m["arquivo"], {}).setdefault(c, {"semente": [], "avanco": [], "morto": [], "morreu_em": [], "trechos": [], "erros": []})
        v["semente"] += [x["semente"] for x in ps]
        v["avanco"] += [x.get("avanco_m", 0) for x in ps]
        v["morto"] += [x["morto"] for x in ps]
        v["morreu_em"] += [x.get("morreu_em") for x in ps]
        v["trechos"] += [x.get("trechos_completos", []) for x in ps]
        v["erros"] += m["erros"]
saida.write_text(json.dumps({"sementes": sementes, "res": res}, ensure_ascii=False, indent=1), encoding="utf-8")
for n, cs in res.items():
    for c, v in cs.items():
        N = len(v["avanco"])
        print(f"{n:14s} {c:13s} avanco {sum(v['avanco'])/N:5.1f} m | completam {sum(1 for x in v['morto'] if x is None):2d}/{N} | trechos {sum(map(len, v['trechos']))/N:.2f} {v['erros'] or ''}")
