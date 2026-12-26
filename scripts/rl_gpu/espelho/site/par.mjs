import {open,sl,fs} from './lib.mjs';
const o=await open(process.argv[2],{seed:1,w:1300,h:900});const p=o.p;
await p.click('#btnAbrirSimDireto');await sl(300);await p.click('#dlgFluxoSimulador .fl-vcard[data-mode="manual"]');await sl(300);await p.click('[data-fl-map="slm-fixa"]');await sl(300);await p.click('.fl-code-card');await sl(700);
await p.evaluate(()=>document.querySelector(`#rlGpuMelhores [data-rl-best='7'][data-rl-role='r1']`).click());await sl(900);
const R=await p.evaluate(()=>{const S=__rs;S._drawFrame=()=>{};window.__vOn();const T={0:['slalom','fixa',{}],1:['slalom','fixa',{gargalo:true,obst:true,prioridade:'gargalo'}],2:['slalom','fixa',{labirinto:true,obst:true,prioridade:'labirinto'}],3:['slalom','fixa',{rampa:true,obst:true,prioridade:'rampa'}],4:['slalom','aleatoria',{obst:true}],5:['slalom','fixa',{gargalo:true,obst:true}],7:['slalom','infinita',{}],8:['slalom','infinita',{gargalo:true,obst:true}],9:['misto','infinita',{}]};const out=[];
 let q=12345;const rnd=()=>{q=(Math.imul(q,1103515245)+12345)>>>0;return (q>>>8)/16777216;};
 const mr=Math.random;
 for(const t in T){const[pr,mo,ex]=T[t];for(let s=1;s<=12;s++){S.setPreset(pr);S.infExtras={};S.setModoPista(mo,s);S.setInfExtras(ex,s);S.resetRobot();
  const r=S.robots[0],inf=!!S.mundo;const ob=(inf?S.mundo.obstaculosEntre(0,9390):S.obstacles).map(b=>[b.x,b.y,b.w,b.h]);
  const lum=[],us=[],tr=[];const X=inf?8800:895;
  for(let i=0;i<400;i++){const x=5+rnd()*X,y=5+rnd()*578;lum.push([x,y,S._sampleFloorLuminance(x,y)]);}
  if(inf&&pr==='misto'){for(let x=120;x<8000;x+=37){for(let y=60;y<530;y+=7){const l=S._sampleFloorLuminance(x,y);if(l<.09){lum.push([x,y,l]);}}}}
  // ultrassom sem ruido: media de gauss 0
  const gs=r.sensors.find(z=>z.typeId==='hcsr04');
  Math.random=()=>.75; // cos(2pi*.75)=0
  for(let i=0;i<150;i++){r.x=30+rnd()*(X-60);r.y=30+rnd()*520;r.theta=rnd()*6.283;const w=S._sensorWorldPos(r,gs);S._evaluateSensor(r,gs);us.push([w.x,w.y,w.rayTheta,gs.lastPulsoUs]);}
  Math.random=mr;
  S.resetRobot();r.running=true;r.morto=null;r.inf={};if(inf)S.obstacles=S.mundo.obstaculosEntre(-100,9390);const A=[];let a=[.5,.5];
  for(let i=0;i<900&&!r.morto;i++){if(i%20===0)a=[rnd()*1.6-.6,rnd()*1.6-.6];const u=.2+.8*Math.max(-1,Math.min(1,a[0])),v=.2+.8*Math.max(-1,Math.min(1,a[1]));A.push([Math.max(-1,Math.min(1,a[0])),Math.max(-1,Math.min(1,a[1]))]);
   const P=z=>(z>=0?1:-1)*Math.floor(Math.abs(z)*170)/255;r.leftPower=P(u);r.rightPower=P(v);S._stepSingleRobot(r,1/60);if(!r.morto)S._stepSingleRobot(r,1/60);tr.push([r.x,r.y,r.theta,r.morto||0]);}
  r.running=false;
  out.push({t:+t,s,ob,lum,us,A,tr,z:S.desafiosFixos?S.desafiosFixos.zonas:null,motor:r.motorId,wp:inf?null:RoboStormAILab.getWaypointsForPreset(pr,null,S.getArenaInfo().waypoints)});}}
 return out;});
fs.writeFileSync('par.json',JSON.stringify(R));console.log(R.length,R[0].motor,o.err);await o.close();
