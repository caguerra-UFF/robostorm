// Mede .ino no site de verdade (página do projeto, relógio controlado 60 Hz, ruído por semente).
// node sitio.mjs site saida.json segundos sementes(a-b) mapas(,) nomes|arquivo.ino...
import {open,sl,fs} from './lib.mjs'; import path from 'path';
const [,,site,out,secs,sd,maps,...mods]=process.argv;const [a,z]=sd.split('-').map(Number);const RES=[];
const o=await open(site,{seed:1,w:1100,h:760});const p=o.p;
await p.click('#btnAbrirSimDireto');await sl(300);await p.click('#dlgFluxoSimulador .fl-vcard[data-mode="manual"]');await sl(300);await p.click(`[data-fl-map="slm-fixa"]`);await sl(300);await p.click('.fl-code-card');await sl(700);
const T0=Date.now();
const MAP={'slm-fixa':['slalom','fixa',{}],'slm-chicane':['slalom','fixa',{gargalo:true,obst:true,prioridade:'gargalo'}],'slm-lab':['slalom','fixa',{labirinto:true,obst:true,prioridade:'labirinto'}],'slm-rampa':['slalom','fixa',{rampa:true,obst:true,prioridade:'rampa'}],'slm-rand':['slalom','aleatoria',{obst:true}],'slm-inf':['slalom','infinita',{}],'mx-inf':['misto','infinita',{}]};
let virt=false;
for(const m of mods){
 // aplica pelo mesmo caminho do botão → R1 (montagem, kit) e lê a montagem que ficou
 const env=/misto/.test(path.basename(m))?'misto':'slalom';
 if(virt)throw 1;
 const ino=m.endsWith('.ino')?fs.readFileSync(m,'utf8'):fs.readFileSync(site+'/assets/rl-melhores/'+m+'.ino','utf8');
 const kit=await p.evaluate(async({ino,env})=>{ // cartao provisorio com o mesmo botao
   window.RL_INO=window.RL_INO||{};const nome='medir_'+Math.random().toString(36).slice(2);window.RL_INO[nome]=ino;
   const b=document.querySelector("#rlGpuMelhores [data-rl-best='2'][data-rl-role='r1']");const i=2;const g=RL_MELHORES[i];const av=g.arquivo,ev=g.env;g.arquivo=nome;g.env=env;b.click();await new Promise(r=>setTimeout(r,900));g.arquivo=av;g.env=ev;
   const h=__rs.getHardwareConfig(0);return{hw:JSON.parse(JSON.stringify(h)),st:document.getElementById('simStatus').textContent,ex:__rs.getInfExtras(),rede:/ROBOSTORM RL GPU/.test(__rs.robots[0].code)+(h.sensors.some(s=>s.typeId==='mpu6050')?' com giro':' sem giro')};},{ino,env});
 console.log(path.basename(m),JSON.stringify([kit.st,kit.hw.motorId,kit.hw.sensors.filter(s=>s.typeId==='hcsr04').map(s=>[s.fwd,s.lat,s.angleDeg]),kit.rede]));
RES.push({m:path.basename(m),ino,hw:kit.hw,env,ex:kit.ex});
}
await p.evaluate(()=>{const S=__rs;S._drawFrame=()=>{if(S.mundo){S.camX=Math.max(0,S.robots[0].x-300);S.obstacles=S.mundo.obstaculosEntre(S.camX-100,S.camX+1250);}};S.onTelemetry=()=>{};S.onSerial=()=>{};window.__vOn();});
const TAB=[];
for(const r0 of RES)for(const mp of maps.split(',')){ if((mp==='mx-inf')!==(r0.env==='misto'))continue; const cab=mp.endsWith('+');const mm=cab?mp.slice(0,-1):mp;const [pr,mo,ex]=MAP[mm];const L=[];
 for(let s=a;s<=z;s++){L.push(await p.evaluate(async({r0,pr,mo,ex,cab,s,secs})=>{const S=__rs;__seed(s*7919);S.setPreset(pr);S.infExtras={};S.setModoPista(mo,s);S.setInfExtras(cab?Object.assign({},ex,{obst:true,gargalo:true}):ex,s);__seed(s*7919+1);
  S.setHardwareConfig(JSON.parse(JSON.stringify(Object.assign({},r0.hw,{sensorsCustomized:true}))),0,true);S.rechargeBattery(0);S.resetRobot();S.loadAndRun(r0.ino,{});S.resetRobot&&0;
  const info=S.getArenaInfo(),wps=info.infinito?null:RoboStormAILab.getWaypointsForPreset(info.preset,null,info.waypoints);let i=0,t=null;const r=S.robots[0];const tr=[];
  for(let n=0;n<secs*60;n++){await __vStep(1,1000/60);if(n%10===0)tr.push([Math.round(r.x),Math.round(r.y)]);if(wps){const w=wps[i];if(w&&Math.hypot(r.x-w[0],r.y-w[1])<=56){i++;if(i>=wps.length){t=(n+1)/60;break;}}}if(r.morto){t=(n+1)/60;break;}if(!r.running)return{s,ok:false,morto:'ERRO '+r.status.message,cp:0,m:0,tr};}
  return{s,cp:wps?i:null,nw:wps?wps.length:null,ok:wps?i>=wps.length:!r.morto,t,morto:r.morto||null,m:r.inf&&r.inf.dist?+(r.inf.dist*.0045).toFixed(2):null,trecho:S.mundo&&S.mundo.trechoEm?S.mundo.trechoEm(r.x).tipo:null,tr};},{r0:{ino:r0.ino,hw:r0.hw},pr,mo,ex,cab,s,secs:+secs}));}
 const ok=L.filter(r=>r.ok).length,ms=L.map(r=>r.m).filter(x=>x!==null).sort((x,y)=>x-y);TAB.push({modelo:r0.m,mapa:mp,L});
 console.log(r0.m.slice(0,38),mp,ok+'/'+L.length,ms.length?'med '+ms[ms.length>>1]+' m':'pontos '+(L.reduce((x,r)=>x+r.cp,0)/L.length).toFixed(1),JSON.stringify(L.reduce((x,r)=>{const k=r.morto||(r.ok?'ok':'tempo');x[k]=(x[k]||0)+1;return x},{})),((Date.now()-T0)/1000).toFixed(0)+'s');}
fs.writeFileSync(out,JSON.stringify(TAB));if(o.err.length)console.log(o.err.slice(0,3));await o.close();
