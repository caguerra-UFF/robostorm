"""Testa os cartões locais, a métrica, o empacotamento e a aplicação de R1 e R2."""
from pathlib import Path
import json,re
from playwright.sync_api import sync_playwright
from pista_chrome import HOOK,ARGS

ROOT=Path(__file__).resolve().parents[2]
ASSETS=ROOT/'assets/rl-melhores'

def read(file):
    return json.loads((ASSETS/file).read_text(encoding='utf-8').split('=',1)[1].strip().rstrip(';'))

def main():
    cards=read('melhores.js')
    assert len(cards)==len({m['arquivo'] for m in cards})
    assert len([m for m in cards if 'completas' not in m])==len({(m['env'],m['alvo']) for m in cards if 'completas' not in m})
    assert {m['arquivo'] for m in cards if m['env']=='line'}=={
        'lineobst_32x16_s1_60M_esp32_refino','lineobst_20x12_s1_arduino_refino'}
    for m in cards:
        stem=m['arquivo']
        if 'completas' in m:
            assert round(100*m['completas']/m['episodios'],1)==m['acerto'],stem
        elif m['env']!='misto':
            v=m['blocos']
            assert round(100*v['superados']/v['encontrados'],1)==m['acerto'],stem
        if not m.get('sem_pt'):
            assert (ASSETS/(stem+'.pt')).is_file(),stem
        ino=(ASSETS/(stem+'.ino')).read_text(encoding='utf-8')
        assert 'Plataforma : '+m['alvo'].upper() in ino or m.get('sem_pt'),stem
        assert json.loads((ASSETS/(stem+'.ino.js')).read_text(encoding='utf-8').split('] = ',1)[1].strip().rstrip(';'))==ino,stem
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=ARGS)
        pg=browser.new_page(viewport={'width':1500,'height':950})
        errors=[]
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.add_init_script(HOOK)
        pg.goto((ROOT/'index.html').as_uri())
        pg.wait_for_function("document.querySelectorAll('[data-rl-best]').length>0")
        assert pg.locator('#rlVersoes, #rlVersoesBox, script[src*="refinados.js"]').count()==0
        assert pg.locator('#rlGpuMelhores > div').count()==len(cards)
        assert pg.evaluate('window.RL_MELHORES')==cards
        for i,m in enumerate(cards):
            ino=(ASSETS/(m['arquivo']+'.ino')).read_text(encoding='utf-8')
            links=pg.locator('#rlGpuMelhores > div').nth(i).locator('a[download]').evaluate_all('a=>a.map(x=>x.getAttribute("href"))')
            assert links==['assets/rl-melhores/'+m['arquivo']+ext for ext in (['.ino'] if m.get('sem_pt') else ['.ino','.pt'])]
            mo=re.search(r'Montagem US \(px\): (\d+), (\d+)',ino)
            f,l=map(int,mo.groups()) if mo else (24,14)
            for role,indices in [('r1',[0]),('r2',[1]),('both',[0,1])]:
                btn=f'[data-rl-best="{i}"][data-rl-role="{role}"]'
                pg.eval_on_selector(btn,'b=>b.click()')
                pg.wait_for_function("b=>document.querySelector(b).textContent!=='…'&&window.__sim",arg=btn,timeout=10000)
                state=pg.evaluate("""code=>window.__sim.robots.map(r=>[r.running,r.code===code,r.sensors.filter(x=>x.typeId==='hcsr04').map(x=>[x.angleDeg,x.fwd,x.lat])])""",ino)
                for j in indices:
                    running,same,us=state[j]
                    assert running and same and sorted(us)==[[-50,f,-l],[0,f,0],[50,f,l]],(i,role,state)
            pg.eval_on_selector(f'[data-rl-ficha="{i}"]','e=>e.click()')
            text=pg.inner_text('#fichaFolha')
            assert 'Eixo ao ultrassom: '+f'{(f+10)*.45:.1f}'.replace('.',',') in text,(i,text[:350])
            pg.evaluate("document.getElementById('dlgFicha').close()")
            print(i,m['arquivo'],'OK',flush=True)
        assert not errors,errors
        browser.close()

if __name__=='__main__':main()
