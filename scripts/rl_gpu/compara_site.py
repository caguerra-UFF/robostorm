"""Comparação pareada em index.html, com o botão R1 e uma largada a frio por pista.
python scripts/rl_gpu/compara_site.py saida.jsonl 0 1 --seeds 101:106
Candidatos locais sem trocar arquivos do site: 0=caminho.ino
Para reproduzir o ensaio de 21/12, use os índices antigos com --original ou --refined.
"""
import argparse
import base64
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from pista_chrome import ARGS, HOOK, RUN, metricas

ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = ROOT/'output/rl/historico/2026-12-21_galeria'

def usar_galeria_arquivada(pg, refined):
    """Substitui os recursos apenas na página do teste, sem mudar a galeria do site."""
    def read(name):
        return json.loads((ARCHIVE/name).read_text(encoding='utf-8').split('=',1)[1].strip().rstrip(';'))
    cards=read('melhores.js')
    if refined:
        variants=read('refinados.js')
        cards=[variants.get(m['arquivo'],m) for m in cards]
    script='window.RL_MELHORES = '+json.dumps(cards)+';'
    pg.route('**/rl-melhores/melhores.js*',lambda route:route.fulfill(body=script,content_type='application/javascript'))
    def firmware(route):
        file=route.request.url.split('?')[0].rsplit('/',1)[-1]
        route.fulfill(path=ARCHIVE/file,content_type='application/javascript')
    pg.route('**/rl-melhores/*.ino.js*',firmware)
    return cards
PISTAS = {
    "linha": ("segue-linha", {"obst":True}),
    "cotovelo": ("segue-linha", {"obst":True,"curva90":True}),
    "90": ("segue-linha-90", {"obst":True}),
    "quatro": ("segue-linha-90", dict(obst=True,curva90=True,falha=True,rampa=True)),
}
# Em triagem, omite só a pintura e a telemetria. Câmera e objetos da pista
# infinita são atualizados como em _drawFrame. Validação final com desenho.
FAST = """s=>{
s.onTelemetry=()=>{}; s.onSerial=()=>{};
s._drawFrame=function(){
 if(this.mundo){
 const vw=this.viewW;
 this.camX=Math.max(0,this.robots[0].x-vw*.28);
 this.obstacles=this.mundo.obstaculosEntre(this.camX-100,this.camX+vw+150);
 }
};
}"""


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("out",type=Path)
    ap.add_argument("models",nargs="+")
    ap.add_argument("--seeds",default="101:104",help="início:fim exclusivo")
    ap.add_argument("--seconds",type=int,default=25)
    ap.add_argument("--modes",default="click",help="click,direct,warm")
    ap.add_argument("--fast",action="store_true")
    ap.add_argument("--trajeto",action="store_true",help="Salva as posições e ângulos do chassi para análise da direção")
    ap.add_argument("--record",type=Path,help="Pasta para gravações do canvas a 10 fps")
    ap.add_argument("--cenario",choices=["escuro","branco","escuro_ruim","branco_ruim"],default="escuro")
    ap.add_argument("--maps",default="linha,90,quatro")
    ap.add_argument("--mount",help="Teste da montagem dos ultrassons, avanço e afastamento lateral em px")
    archive=ap.add_mutually_exclusive_group()
    archive.add_argument("--original",action="store_true",help="Reproduz a galeria original de 21/12")
    archive.add_argument("--refined",action="store_true",help="Reproduz os refinamentos de 21/12")
    args=ap.parse_args()
    if args.fast and args.record:
        ap.error("Gravação requer desenho completo")
    seeds=range(*map(int,args.seeds.split(":")))
    with sync_playwright() as pw, args.out.open("w",encoding="utf-8") as f:
        browser=pw.chromium.launch(channel="chrome",args=ARGS+["--disable-gpu"])
        for model in args.models:
            idx,_,path=model.partition("=")
            i=int(idx)
            pg=browser.new_page(viewport={"width":1500,"height":950})
            errors=[]
            pg.on("pageerror",lambda e:errors.append(str(e)))
            pg.add_init_script(HOOK)
            archived=usar_galeria_arquivada(pg,args.refined) if args.original or args.refined else None
            pg.goto((ROOT/"index.html").as_uri(),wait_until="load")
            pg.wait_for_function("document.querySelector('#rlGpuMelhores [data-rl-best]') !== null")
            meta=pg.evaluate("i=>RL_MELHORES[i]",i)
            if not meta:
                ap.error(f"Índice {i} ausente na galeria selecionada")
            if archived:
                assert meta==archived[i]
            if path:
                pg.evaluate("""([k,code])=>{window.RL_INO=window.RL_INO||{};window.RL_INO[k]=code}""",
                            [meta["arquivo"],Path(path).read_text(encoding="utf-8")])
            button=f'#rlGpuMelhores [data-rl-best="{i}"][data-rl-role="r1"]'
            def click():
                pg.eval_on_selector(button,"b=>b.click()")
                pg.wait_for_function("""b=>document.querySelector(b).textContent!=='…' &&
                   window.__sim && window.__sim.robots[0].code.includes('rlInfer')""",arg=button,timeout=15000)
            click()
            if args.mount:
                pg.evaluate("""([fwd,lat])=>{
                    const s=window.__sim, old=s.resetRobot.bind(s);
                    s.resetRobot=()=>{
                        for (const x of s.robots[0].sensors) if(x.typeId==='hcsr04'){
                            x.fwd=fwd; x.lat=lat*Math.sign(x.angleDeg)
                        }
                        old()
                    }
                }""",list(map(float,args.mount.split(','))))
            if args.cenario.endswith("_ruim"):
                pg.evaluate(r"""()=>{
                const s=window.__sim,fn=s._evaluateSensor;
                const u=(a,b)=>{const v=Math.sin(a*12.9898+b*78.233)*43758.5453;return v-Math.floor(v)};
                s._evaluateSensor=function(rb,x){
                    fn.call(this,rb,x);
                    if(x.typeId==='tcrt5000'||x.typeId==='qtr1a'){
                        const i=Number(String(x.pin).replace(/\D/g,'')), sd=(this.mundo||{}).seed||0;
                        const w=60+270*u(sd,i+1), b=520+460*u(sd,i+31);
                        x.lastAnalog=Math.max(0,Math.min(1023,Math.round(w+(x.lastAnalog-150)*(b-w)/695)));
                    }
                    return x;
                }
                }""")
            pg.evaluate("""()=>{let s=window.__sim;cancelAnimationFrame(s.rafId);
                window.requestAnimationFrame=()=>-1; s.rafId=-1; s.robots[0].motorId='tt200';
                // Semente do cenário não controla o ruído dos IR e dos ecos.
                window.seedNoise=sd=>{let a=(sd^0x5a1391)>>>0;
                    Math.random=()=>{a=(Math.imul(1664525,a)+1013904223)>>>0;return a/4294967296}};
                // Mesmo ruído na primeira leitura após a montagem pelo botão ou aplicação direta.
                const reset=s.resetRobot.bind(s);
                s.resetRobot=()=>{reset();window.seedNoise(window.sd)};
            }""")
            if args.fast:
                pg.evaluate("()=>("+FAST+")(window.__sim)")
            presets=args.maps.split(",") if meta["env"]=="line" else [meta["env"]]
            for key in presets:
                preset,extras=PISTAS.get(key,(None,None))
                for mode in args.modes.split(","):
                    for seed in seeds:
                        t0=pg.evaluate("""([p,extras,sd,coldStart])=>{
                            const s=window.__sim,r=s.robots[0];
                            // resetRobot reposiciona o chassi, mas preserva o consumo da bateria.
                            if (coldStart) r.usedMah=0;
                            window.sd=sd;window.seedNoise(sd);
                            if(p && p!==s.preset) s.setPreset(p);
                            s.setInfExtras(extras||s.getInfExtras(),sd);
                            // Após o clique, os desafios do cabeçalho não devem trocar a pista do par.
                            if(p) s.desafiosSuportados=()=>Object.keys(extras);
                            s.resetRobot();return r.simClockMs
                        }""",[preset,extras,seed,mode!='warm'])
                        if args.cenario.startswith("branco"):
                            pg.evaluate("()=>{window.__sim.mundo.campoClaro=true}")
                        if mode=="click":
                            click()
                        elif mode=="direct":
                            pg.evaluate("""()=>{const s=window.__sim; s.applyCodeToRobot(0,s.robots[0].code);
                                s.resetRobot()}""")
                        else:
                            assert mode=="warm"
                        start=pg.evaluate("""()=>{const s=window.__sim,r=s.robots[0];
                            return [r.simClockMs,r.x,r.y,r.theta,r.motorId,r.batteryId,r.driveId,s.modoPista]}""")
                        res=pg.evaluate(RUN,{"simS":args.seconds,"seed":seed,"record":bool(args.record)})
                        assert not extras or res["extras"]==extras
                        assert not errors and (res["running"] or res["morto"]), (errors,res["status"])
                        row=dict(model=model,seed=seed,map=key,mode=mode,start=start,prevClock=t0,cenario=args.cenario,
                                 **metricas(res),**{k:res[k] for k in ["morto","simS","usAng","lineSeen","contactFrac","preset","extras","obs"]})
                        if args.trajeto:
                            row["pts"]=res["pts"]
                        if args.record:
                            args.record.mkdir(exist_ok=True,parents=True)
                            label = Path(path).stem if path else f"base{i}"
                            dest = args.record/f"{label}_{key}_{seed}_{mode}_{args.cenario}.mjpg"
                            with dest.open("wb") as video:
                                for frame in res["frames"]:
                                    video.write(base64.b64decode(frame))
                            row["video"] = str(dest)
                        print(json.dumps(row,ensure_ascii=False),file=f,flush=True)
                        print(model,key,mode,seed,row["casas"],row["parado_s"],row.get("avanco_m"),row["morto"],flush=True)
            pg.close()
        browser.close()


if __name__ == "__main__":
    main()
