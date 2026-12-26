// §1.5: primeiro uso no site a 1x, cliques visiveis, relogio e desenho normais, com video.
// node um.mjs site saida mapa arquivo_da_galeria segundos [n]
import {open,sl,fs} from './lib.mjs';
const [,,site,out,map,arq,secs,rot='1']=process.argv;const dir=`${out}/${map}-${rot}`;fs.mkdirSync(dir,{recursive:true});
const o=await open(site,{video:dir,w:1536,h:960});const p=o.p;
await p.click('#btnAbrirSimDireto');await sl(500);await p.click('#dlgFluxoSimulador .fl-vcard[data-mode="rl"]');await sl(500);await p.click(`[data-fl-map="${map}"]`);await sl(500);
await p.locator('.fl-code-card[data-kind="cat"]').first().click();await sl(900);
const i=await p.evaluate(a=>RL_MELHORES.findIndex(m=>m.arquivo===a),arq);if(i<0)throw 'sem cartao';
const b=p.locator(`#rlGpuMelhores [data-rl-best="${i}"][data-rl-role="r1"]`);await b.scrollIntoViewIfNeeded();await sl(500);
await p.evaluate(()=>{window.__tr=[];const S=__rs,f=S._stepPhysics;S._stepPhysics=function(d){f.call(this,d);const r=S.robots[0];__tr.push([+r.x.toFixed(1),+r.y.toFixed(1),d,r.morto||0]);};});
await p.evaluate(()=>{window.__tr=[];});await b.click();await sl(300);await p.evaluate(()=>{const i=__tr.length;window.__i0=i;});await p.mouse.move(4,4);await p.screenshot({path:dir+'/inicio.png'});
const t1=Date.now();let fim=null;
while(Date.now()-t1<secs*1000){await sl(400);fim=await p.evaluate(()=>{const S=__rs,r=S.robots[0],q=S.getArenaInfo(),w=q.infinito?null:RoboStormAILab.getWaypointsForPreset(q.preset,null,q.waypoints);let k=0;if(w)for(const a of __tr)if(k<w.length&&Math.hypot(a[0]-w[k][0],a[1]-w[k][1])<=56)k++;return r.morto||(w&&k>=w.length?'completou':null);});if(fim)break;}
await sl(1200);
const r=await p.evaluate(()=>{const S=__rs,r=S.robots[0],q=S.getArenaInfo(),w=q.infinito?null:RoboStormAILab.getWaypointsForPreset(q.preset,null,q.waypoints);let k=0;if(w)for(const a of __tr)if(k<w.length&&Math.hypot(a[0]-w[k][0],a[1]-w[k][1])<=56)k++;
 return{semente:q.seed,resumo:q.resumo,morto:r.morto||null,m:r.inf&&r.inf.dist?+(r.inf.dist*.0045).toFixed(2):null,pontos:w?k+'/'+w.length:null,sim_s:+__tr.reduce((a,x)=>a+x[2],0).toFixed(1),passos:__tr.length,vel:document.getElementById('simVel').value,status:document.getElementById('simStatus').textContent,extras:S.getInfExtras(),motor:document.getElementById('simHwMotor').value,tr:__tr.filter((_,i)=>i%6===0).map(x=>[Math.round(x[0]),Math.round(x[1])])};});
await p.screenshot({path:dir+'/fim.png'});const el=(Date.now()-t1)/1000;Object.assign(r,{fim,parede_s:+el.toFixed(1),fps:+(r.passos/el).toFixed(1),mapa:map,arquivo:arq,erros:o.err});fs.writeFileSync(dir+'/corrida.json',JSON.stringify(r));
console.log(JSON.stringify({...r,tr:r.tr.length}));await o.close();
