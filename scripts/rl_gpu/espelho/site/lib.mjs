import {createRequire} from 'module'; import {execFileSync} from 'child_process'; import http from 'http'; import fs from 'fs'; import path from 'path';
// Precisa de playwright-core instalado (npm i playwright-core) e do Chrome: CHROME=/caminho/do/chrome (sem isso usa o Chrome do sistema).
const require=createRequire(process.cwd()+'/x.js');
const pw=require('playwright-core');
export const sl=ms=>new Promise(r=>setTimeout(r,ms));
export {fs};
// relogio virtual + sementes (diagnostico)
const VT=(seed)=>{
  let s=seed>>>0||1; const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
  Math.random=rnd; window.__seed=v=>{s=v>>>0;};
  const rP=performance.now.bind(performance),rD=Date.now.bind(Date),rR=requestAnimationFrame.bind(window),rST=setTimeout.bind(window),rCT=clearTimeout.bind(window);
  let on=false,vt=0,d0=0,id=1e8; const raf=new Map(),tm=new Map();
  performance.now=()=>on?vt:rP(); Date.now=()=>on?d0+vt:rD();
  window.requestAnimationFrame=cb=>{const k=id++;raf.set(k,cb);if(!on)rR(ts=>{if(on)return;const c=raf.get(k);if(c){raf.delete(k);c(ts);}});return k;};
  window.cancelAnimationFrame=k=>{raf.delete(k);};
  window.setTimeout=(cb,ms,...a)=>{const k=id++;tm.set(k,{cb,a,due:(on?vt:rP())+(+ms||0)});if(!on)rST(()=>{if(on)return;if(tm.delete(k)&&typeof cb==='function')cb(...a);},ms);return k;};
  window.clearTimeout=k=>{tm.delete(k);};
  window.setInterval=(cb,ms,...a)=>{const k=id++,p=Math.max(4,+ms||4);tm.set(k,{cb,a,due:(on?vt:rP())+p,per:p});const go=()=>rST(()=>{if(on||!tm.has(k))return;cb(...a);const t=tm.get(k);if(t)t.due=rP()+p;go();},p);go();return k;};
  window.clearInterval=k=>{tm.delete(k);};
  const mc=new MessageChannel();let res=null;mc.port1.onmessage=()=>{const r=res;res=null;r&&r();};const macro=()=>new Promise(r=>{res=r;mc.port2.postMessage(0);});
  window.__vOn=()=>{vt=rP();d0=rD()-vt;on=true;};
  window.__vStep=async(n,dt)=>{for(let i=0;i<n;i++){vt+=dt;for(const[k,t]of[...tm]){if(t.due<=vt&&tm.has(k)){if(t.per)t.due+=t.per;else tm.delete(k);try{t.cb(...t.a);}catch(e){console.error(e);}}}
    await macro();const q=[...raf];raf.clear();for(const[,c]of q){try{c(vt);}catch(e){console.error(e);}}await macro();}return vt;};
};
const HOOK=()=>{
  let RS=null;Object.defineProperty(window,'RoboStormSimulator',{configurable:true,set(v){RS=function(o){const i=new v(o);window.__rs=i;return i;};Object.assign(RS,v);RS.prototype=v.prototype;},get(){return RS;}});
  // nuvem falsa: conta o que o site tentaria mandar; nada sai daqui
  window.__nuvem=0; window.RoboStormCloud={syncSave(){window.__nuvem++;},uploadStl:async()=>null,uploadPhoto:async()=>null};
};
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.ino':'text/plain','.json':'application/json'};
export async function open(site,{seed=null,w=1536,h=960,video=null}={}){
  const srv=http.createServer((q,r)=>{const f=path.join(site,decodeURIComponent(q.url.split('?')[0]));fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});r.end(d);});});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base='http://127.0.0.1:'+srv.address().port;
  const b=await pw.chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel:'chrome'}),args:['--no-sandbox','--disable-gpu','--hide-scrollbars','--no-proxy-server'],headless:true});
  const ctx=await b.newContext({viewport:{width:w,height:h}});
  const bloq=[],err=[];
  await ctx.route('**/*',r=>{const u=r.request().url();if(u.startsWith(base)&&!/robo-cloud\.js/.test(u))return r.continue();bloq.push(u.slice(0,90));return r.abort();});
  const p=await ctx.newPage();p.on('pageerror',e=>err.push(e.message.slice(0,200)));
  if(seed!==null)await p.addInitScript(VT,seed);
  await p.addInitScript(HOOK);
  await p.goto(base+'/index.html',{waitUntil:'load'});await sl(700);
  let fimV=async()=>{};
  if(video){const d=video+'/q';fs.mkdirSync(d,{recursive:true});const cdp=await ctx.newCDPSession(p),q=[];let n=0;
   cdp.on('Page.screencastFrame',f=>{const nm=String(n++).padStart(5,'0')+'.jpg';fs.writeFileSync(d+'/'+nm,Buffer.from(f.data,'base64'));q.push([nm,f.metadata.timestamp]);cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{});});
   await cdp.send('Page.startScreencast',{format:'jpeg',quality:72,maxWidth:w,maxHeight:h,everyNthFrame:4});
   fimV=async()=>{await cdp.send('Page.stopScreencast').catch(()=>{});await sl(200);const L=q.slice();fs.writeFileSync(video+'/tempos.json',JSON.stringify(L.map(x=>x[1])));
    fs.writeFileSync(d+'/l.txt',L.map(([f,t],i)=>`file '${f}'\nduration ${Math.max(.01,(L[i+1]?.[1]??t+.1)-t).toFixed(4)}`).join('\n'));
    execFileSync('ffmpeg',['-v','error','-y','-f','concat','-safe','0','-i',d+'/l.txt','-vf','fps=15','-c:v','libx264','-threads','2','-preset','veryfast','-crf','24','-pix_fmt','yuv420p',video+'/video.mp4']);};}
  return{b,ctx,p,err,bloq,base,close:async()=>{await fimV();await ctx.close();await b.close();srv.close();}};
}
