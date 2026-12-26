// Espelho do simulador do site (assets/js/robo-sim.js) para treino em lote: mesma cinematica, mesmos sensores,
// mesmas regras de fim e mesmos mapas (Slalom fixo/aleatorio/infinito e Mapa Misto). Unidades: px (1 px = 0,45 cm) e s.
#pragma once
#include <math.h>
#include <stdint.h>
#ifdef __CUDACC__
#define HD __host__ __device__ inline
#else
#define HD inline
#endif
enum { MAXOB=200, MAXV=3600, MAXSEG=14, MAXZ=72, MAXWP=8, GX=940, GY=59, NIR=8, NOBS=40, NPRIV=18, HIST=10 };
#define CEL 10.f
struct World {
  int kind;            // 0 arena, 1 slalom infinito, 2 misto
  int nob,nseg,nz,nv,nzon,nwp; float xfim;
  float ox[MAXOB],oy[MAXOB],hw[MAXOB],hh[MAXOB];
  float sa[MAXSEG]; int st[MAXSEG],sv0[MAXSEG],sv1[MAXSEG];   // trechos: 0 linha 1 labirinto 2 cones
  float zx[MAXZ],zl[MAXZ];
  float vx[MAXV],vy[MAXV],vs[MAXV];
  float nx[6],ny[6],nw[6];                 // zonas de piso (rampa) da arena
  float wx[MAXWP],wy[MAXWP],wr[MAXWP];     // pontos em ordem; wr = distancia que falta a partir do ponto
  float px,py,pth; uint32_t seed;
};
struct Cfg { float us_max, us_corte_cm, rnd, morte, tmax_arena, tmax_inf, p_ini; int modo_dt; float contato, tempo, w_lat, deriva, p_ent, raio, desvio, giro; };
struct Est {
  float x,y,th,vL,vR,uL,uR;                // fisica
  float gL,gR,tau,dt; int nt;              // variacoes do episodio
  float t,tFora,tPar,smax,smarco; float phi; int wi,seg0; float x0; float contato;
  float a0,a1,lastErr; float h[HIST][3]; float ema[3]; float psi,west,ye,xe,tsl,esc,yo,xo,xs,xm,tp,my[6],tha,gb,gs; int escuro; int prim;
  int w; uint32_t r; float ret; int fim; int nseg_ok;
};
HD uint32_t rn(uint32_t&s){ s=s*747796405u+2891336453u; uint32_t w=((s>>((s>>28)+4))^s)*277803737u; return (w>>22)^w; }
HD float ru(uint32_t&s){ return (rn(s)>>8)*(1.f/16777216.f); }
HD float cl(float v,float a,float b){ return v<a?a:(v>b?b:v); }
HD int prim(const float*a,int n,float v){ int lo=0,hi=n; while(lo<hi){int m=(lo+hi)>>1; if(a[m]<v)lo=m+1; else hi=m;} return lo; }
HD int segDe(const World&W,float x){ int i=prim(W.sa,W.nseg,x+1e-4f)-1; return i<0?0:i; }
// luminancia do piso
HD float lumPiso(const World&W,float x,float y){
  if(W.kind==0){
    float ix=cl(floorf(x+.5f),0,899),iy=cl(floorf(y+.5f),0,587);
    if(ix<32||iy<32||ix>=868||iy>=556) return 0.9635f;
    for(int i=0;i<W.nzon;i++){ float dx=ix-W.nx[i],dy=iy-W.ny[i]; if(dx>=-36&&dx<36&&dy>=-34&&dy<34){
      int f=(int)floorf((dx+36)/12.f); return (f%2==1)?0.2075f:0.1775f; } }   // f-3 par = ambar
    if(iy>=293&&iy<295&&ix>=110&&ix<800&&fmodf(ix-110.f,24.f)<12.f) return 0.1375f;
    return 0.0813f;
  }
  int s=segDe(W,x); int zi=prim(W.zx,W.nz,x+1e-4f)-1; float L=W.zl[zi<0?0:zi];
  if(W.st[s]!=0) return (y<44.f||y>544.f)?0.9635f:L;
  int n=W.sv1[s]; int i=W.sv0[s]+prim(W.vx+W.sv0[s],n-W.sv0[s],x-5.f)-1; if(i<W.sv0[s])i=W.sv0[s];
  for(;i<n-1&&W.vx[i]<=x+5.f;i++){
    float ax=W.vx[i],ay=W.vy[i],dx=W.vx[i+1]-ax,dy=W.vy[i+1]-ay,L2=dx*dx+dy*dy;
    float t=L2>0?((x-ax)*dx+(y-ay)*dy)/L2:0;
    if(t>=0&&t<=1){ float ex=x-(ax+t*dx),ey=y-(ay+t*dy); if(ex*ex+ey*ey<=25.f) return 0.0838f; }
    float bx=x-W.vx[i+1],by=y-W.vy[i+1]; if(bx*bx+by*by<=25.f) return 0.0838f;
  }
  return L;
}
// ponto da linha mais perto: s e distancia (ate raio R)
HD bool perto(const World&W,int sg,float x,float y,float R,float&s,float&d){
  int v0=W.sv0[sg],n=W.sv1[sg]; int i=v0+prim(W.vx+v0,n-v0,x-R)-1; if(i<v0)i=v0; float m=R*R; bool ok=false;
  for(;i<n-1&&W.vx[i]<=x+R;i++){
    float ax=W.vx[i],ay=W.vy[i],dx=W.vx[i+1]-ax,dy=W.vy[i+1]-ay,L2=dx*dx+dy*dy;
    float t=L2>0?cl(((x-ax)*dx+(y-ay)*dy)/L2,0,1):0; float ex=x-(ax+t*dx),ey=y-(ay+t*dy),q=ex*ex+ey*ey;
    if(q<m){m=q;ok=true;s=W.vs[i]+t*(W.vs[i+1]-W.vs[i]);}
  }
  d=sqrtf(m); return ok;
}
// ultrassom: 11 raios, passo 3,5 px a partir de 4 px, distancia inteira em cm, reflexao especular (medirFeixe)
HD float ultra(const World&W,const int*lst,int nl,float sx,float sy,float th,float maxcm,uint32_t&r){
  float d[11],g[11]; const float meio=0.26184f, mp=0.1745329f; float somaG=0; float maxpx=(maxcm+4.f)/0.45f+4.f;
  float lx1=W.kind==0?896.f:1e9f;
  for(int i=0;i<11;i++){
    float phi=-meio+2*meio*i/10.f; g[i]=exp2f(-(phi/mp)*(phi/mp)); somaG+=g[i];
    float c=cosf(th+phi),s=sinf(th+phi); float hit=1e9f;
    // bordas
    float tb=1e9f; if(c<0) tb=fminf(tb,(4.f-sx)/c); else if(c>0) tb=fminf(tb,(lx1-sx)/c);
    if(s<0) tb=fminf(tb,(4.f-sy)/s); else if(s>0) tb=fminf(tb,(584.f-sy)/s);
    if(tb<maxpx){ float k=ceilf((tb-4.f)/3.5f); if(k<0)k=0; hit=4.f+3.5f*k; }
    float ic=fabsf(c)>1e-7f?1.f/c:1e7f, is=fabsf(s)>1e-7f?1.f/s:1e7f;
    for(int j=0;j<nl;j++){ int o=lst[j];
      float a=(W.ox[o]-W.hw[o]-sx)*ic,b=(W.ox[o]+W.hw[o]-sx)*ic; float t0=fminf(a,b),t1=fmaxf(a,b);
      a=(W.oy[o]-W.hh[o]-sy)*is;b=(W.oy[o]+W.hh[o]-sy)*is; t0=fmaxf(t0,fminf(a,b)); t1=fminf(t1,fmaxf(a,b));
      if(t1<4.f||t0>t1||t0>hit) continue;
      float k=ceilf((t0-4.f)/3.5f); if(k<0)k=0; float q=4.f+3.5f*k; if(q<=t1&&q<hit) hit=q; }
    d[i]=hit<maxpx?fmaxf(2.f,floorf(hit*0.45f+.5f)):-1.f;
  }
  float e[11],a[11]; int ne=0;
  for(int k=0;k<11;k++){ if(d[k]<0) continue; float lim=fmaxf(4.f,d[k]*0.12f);
    int pa=(k>0&&d[k-1]>=0&&fabsf(d[k]-d[k-1])<=lim)?k-1:k, pb=(k<10&&d[k+1]>=0&&fabsf(d[k]-d[k+1])<=lim)?k+1:k; float ci=1;
    if(pa!=pb){ float fa=-meio+2*meio*pa/10.f,fb=-meio+2*meio*pb/10.f,fk=-meio+2*meio*k/10.f;
      float tx=d[pb]*cosf(fb)-d[pa]*cosf(fa),ty=d[pb]*sinf(fb)-d[pa]*sinf(fa),tl=sqrtf(tx*tx+ty*ty); if(tl==0)tl=1;
      float si=fabsf(cosf(fk)*tx+sinf(fk)*ty)/tl; ci=sqrtf(fmaxf(0.f,1-si*si)); }
    float c2=ci*ci,c4=c2*c2; float dm=fmaxf(1.f,d[k])/100.f; float am=(g[k]/somaG)*c4*c4/(dm*dm);
    int p=ne++; while(p>0&&e[p-1]>d[k]){e[p]=e[p-1];a[p]=a[p-1];p--;} e[p]=d[k];a[p]=am; }
  const float lim=1.f/(3.6f*3.6f);
  for(int i=0;i<ne;i++){ float so=0; for(int j=i;j<ne&&e[j]<=e[i]+3.4f;j++) so+=a[j]; float m=so/lim; if(m<1) continue;
    if(m<1.5f&&ru(r)<0.35f*(1.5f-m)/0.5f) continue;
    float sg=(0.3f+0.01f*e[i])*(1+1.5f*fmaxf(0.f,1.5f-m)/0.5f);
    float ga=sqrtf(-2*logf(fmaxf(1e-9f,ru(r))))*cosf(6.2831853f*ru(r));
    return cl(e[i]+ga*sg,2.f,400.f); }
  return 400.f;
}
HD float campo(const uint16_t*F,float x,float y){
  float fx=cl(x/CEL-.5f,0,GX-1.001f),fy=cl(y/CEL-.5f,0,GY-1.001f); int i=(int)fx,j=(int)fy; float a=fx-i,b=fy-j;
  const uint16_t*p=F+j+i*GY; return (p[0]*(1-a)+p[GY]*a)*(1-b)+(p[1]*(1-a)+p[GY+1]*a)*b;
}
// campo da arena: GX/90 = 10 fatias (uma por ponto)
HD float campoA(const uint16_t*F,int k,float x,float y){
  float fx=cl(x/CEL-.5f,0,88.99f),fy=cl(y/CEL-.5f,0,57.99f); int i=(int)fx,j=(int)fy; float a=fx-i,b=fy-j;
  const uint16_t*p=F+(k*90+i)*GY+j; return (p[0]*(1-a)+p[GY]*a)*(1-b)+(p[1]*(1-a)+p[GY+1]*a)*b;
}
HD float potencial(const World&W,const uint16_t*F,const Cfg&C,int wi,float x,float y,int&chave){
  if(W.kind==0){ if(wi>=W.nwp){chave=wi;return 0;} chave=wi; return -campoA(F,wi,x,y); }
  int s=segDe(W,x); chave=100+s;
  if(W.st[s]!=0) return -campo(F,x,y);
  float q=0,d=0; if(perto(W,s,x,y,150.f,q,d)||perto(W,s,x,y,480.f,q,d)) return q-C.w_lat*d; return x-C.w_lat*480.f;
}
HD int vizinhos(const World&W,float x,float R,int*l,int mx){
  int n=0; if(W.kind==0){ for(int i=0;i<W.nob&&n<mx;i++) l[n++]=i; return n; }
  int i=prim(W.ox,W.nob,x-R-140.f); for(;i<W.nob&&W.ox[i]<=x+R+40.f&&n<mx;i++) if(W.ox[i]+W.hw[i]>=x-R&&W.ox[i]-W.hw[i]<=x+R) l[n++]=i; return n;
}
HD void sentidos(const World&W,Est&e,const Cfg&C,float dts,float*o){
  float c=cosf(e.th),s=sinf(e.th); const float lat[8]={-17,-12.1f,-7.3f,-2.4f,2.4f,7.3f,12.1f,17};
  float ma=0,so=0,ws=0; int ne=0;
  for(int i=0;i<8;i++){ float L=lumPiso(W,e.x+c*22-s*lat[i],e.y+s*22+c*lat[i]);
    float raw=floorf(cl(910-L*790+(ru(e.r)-.5f)*14,25,1000)+.5f); float v=cl((raw-150)/695.f,0,1); o[i]=v; if(v>ma)ma=v; so+=v; ws+=v*(-1+2*i/7.f); if(v>.6f)ne++; }
  bool ve=false; if(so>4.5f){ float me=0,se=0,we=0; for(int i=0;i<8;i++){float q=1-o[i]; if(q>me)me=q; se+=q; we+=q*(-1+2*i/7.f);} if(me>.25f&&se>1e-4f){e.lastErr=we/se;ve=true;} }
  else if(ma>.25f&&so>1e-4f){ e.lastErr=ws/so; ve=true; }
  o[8]=e.a0;o[9]=e.a1;o[10]=e.lastErr;
  int l[40]; int n=vizinhos(W,e.x,(C.us_corte_cm+4)/0.45f+40,l,40); float u[3]; const float ang[3]={-0.8726646f,0,0.8726646f},la[3]={-14,0,14};
  for(int k=0;k<3;k++){ float cm=ultra(W,l,n,e.x+c*24-s*la[k],e.y+s*24+c*la[k],e.th+ang[k],C.us_corte_cm,e.r);
    float us=floorf(cm*58+.5f); u[k]=us>C.us_corte_cm*58.f?0.f:cl(1-us*0.01715f/C.us_max,0,1); }
  if(!e.prim){ for(int h=HIST-1;h>0;h--) for(int k=0;k<3;k++) e.h[h][k]=e.h[h-1][k]; for(int k=0;k<3;k++){ e.h[0][k]=u[k]; e.ema[k]+=cl(dts/0.5f,0,1)*(u[k]-e.ema[k]); }
    // rumo e deslocamento estimados so pelos comandos (modelo do motor no .ino)
    float wc=(e.uL-e.uR)*142.f/34.f, vc=(e.uL+e.uR)*71.f; float k=1-expf(-dts/0.10f);
    float w1=e.west+(wc-e.west)*k; float dpsi=wc*dts-(w1-e.west)*0.10f; e.west=w1; if(C.giro>0){ dpsi=(e.th-e.tha)*(1+e.gs)+e.gb*dts; e.west=dts>0?dpsi/dts:0; } e.tha=e.th; float pm=e.psi+.5f*dpsi; e.psi+=dpsi;
    e.ye+=vc*sinf(pm)*dts-e.ye*dts/8.f; e.xe+=vc*cosf(pm)*dts-e.xe*dts/2.f; float dx=vc*cosf(pm)*dts; e.yo+=vc*sinf(pm)*dts; e.xo+=dx; e.xs+=dx; if(e.xo-e.xm>=30){e.xm=e.xo;e.tp=0;for(int q=5;q>0;q--)e.my[q]=e.my[q-1];e.my[0]=e.yo;} else e.tp+=dts;
    e.tsl=ve?0:fminf(e.tsl+dts,2.f); e.esc+=((ne>=7?1.f:0.f)-e.esc)*cl(dts/0.30f,0,1); if(!e.escuro&&e.esc>.7f){e.escuro=1;e.xs=0;} else if(e.escuro&&e.esc<.3f){e.escuro=0;e.xs=0;} }
  e.prim=0;
  o[11]=u[0];o[12]=u[1];o[13]=u[2];o[14]=u[0]-u[2];
  for(int k=0;k<3;k++){o[15+k]=e.h[3][k];o[18+k]=e.h[6][k];o[21+k]=e.h[9][k];o[24+k]=e.ema[k];}
  o[27]=sinf(e.psi);o[28]=cosf(e.psi);o[29]=cl(e.ye/300.f,-1,1);o[30]=e.tsl/1.5f;o[31]=e.esc;o[32]=e.west/6.283185f;o[33]=cl(e.xe/200.f,-1,1);
  o[34]=cl(e.yo/300.f,-1,1);o[35]=cl(e.xs/900.f,-1,1);o[36]=fminf(e.tp/6.f,1.f);for(int q=0;q<3;q++)o[37+q]=cl((e.my[2*q+1]-e.yo)/150.f,-1,1);
}
HD void priv(const World&W,const uint16_t*F,const Est&e,const Cfg&C,float*o){
  for(int i=0;i<NPRIV;i++)o[i]=0; o[0]=sinf(e.th);o[1]=cosf(e.th);o[2]=(e.y-294)/300.f;
  int k; float p0=potencial(W,F,C,e.wi,e.x,e.y,k),px=potencial(W,F,C,e.wi,e.x+20,e.y,k),py=potencial(W,F,C,e.wi,e.x,e.y+20,k); o[3]=cl((px-p0)/40.f,-2,2);o[4]=cl((py-p0)/40.f,-2,2);
  o[5]=e.t/60.f;o[6]=e.tFora;o[7]=e.tPar/6.f;o[8]=e.contato; o[9]=(e.vL+e.vR)/200.f;o[10]=(e.vL-e.vR)/200.f; o[11]=e.dt*e.nt*20;
  if(W.kind==0){ o[12]=1; float rest=e.wi<W.nwp?-p0+W.wr[e.wi]:0; o[13]=rest/500.f; }
  else { int s=segDe(W,e.x); o[14+W.st[s]]=1; o[17]=fminf((e.x-W.sa[s])/1000.f,3.f); if(W.st[s]==0){float q,d=60;if(!perto(W,s,e.x,e.y,120,q,d))d=120;o[13]=d/60.f;} }
}
// reinicio. ini: 0 = largada do site; 1 = sorteada (treino)
HD void reinicia(const World*Ws,int nW,const uint16_t*Fs,Est&e,const Cfg&C,int fixoW,bool sorteia){
  uint32_t r=e.r; int w=fixoW>=0?fixoW:(int)(rn(r)%(uint32_t)nW); const World&W=Ws[w]; const uint16_t*F=Fs+(size_t)w*GX*GY; Est z; 
  char*p=(char*)&z; for(size_t i=0;i<sizeof(Est);i++)p[i]=0; e=z; e.w=w; e.r=r;
  e.x=W.px;e.y=W.py;e.th=W.pth; float rr=C.rnd;
  e.gL=e.gR=1; e.tau=0.10f; e.dt=1.f/60;
  if(rr>0){ float com=1+rr*0.05f*(2*ru(e.r)-1); float dv=C.deriva*(C.giro>0?0.04f:0.015f*(ru(e.r)<.25f?1.f:.2f))*(2*ru(e.r)-1); if(C.giro>0){ e.gb=C.giro*0.0010f*(2*ru(e.r)-1); e.gs=C.giro*0.02f*(2*ru(e.r)-1); } e.gL=com*(1+dv); e.gR=com*(1-dv); e.tau=0.10f*(1+rr*0.3f*(2*ru(e.r)-1)); }
  if(C.desvio!=0){ float s=(e.r&1024)?1.f:-1.f; e.gL=1+s*C.desvio; e.gR=1-s*C.desvio; }
  if(C.modo_dt==1){ float q=ru(e.r); if(q<.35f) e.dt=1.f/(42+18*ru(e.r)); else if(q<.45f) e.dt=1.f/144; }
  e.nt=(int)ceilf(0.025f/e.dt-1e-4f);
  if(sorteia){
    if(W.kind==0){ if(ru(e.r)<.5f){ e.x+=20*(2*ru(e.r)-1); e.y+=35*(2*ru(e.r)-1); e.th+=0.2f*(2*ru(e.r)-1);} }
    else if(ru(e.r)<C.p_ini){ // comeca no meio do mundo, em lugar livre
      bool ent=W.kind==2&&ru(e.r)<C.p_ent; for(int t=0;t<12;t++){ int s=(int)(rn(e.r)%(uint32_t)W.nseg); float a=W.sa[s],b=s+1<W.nseg?W.sa[s+1]:W.xfim; if(W.kind==1){a=200;b=W.xfim*.8f;} if(b>W.xfim-900)b=W.xfim-900; if(b<=a+60)continue;
        if(ent){ if(s==0||W.st[s]!=0)continue; float x=a-10-110*ru(e.r),y=70+448*ru(e.r); bool ok=true; for(int o=0;o<W.nob;o++) if(fabsf(x-W.ox[o])<W.hw[o]+32&&fabsf(y-W.oy[o])<W.hh[o]+32) ok=false; if(!ok)continue; e.x=x;e.y=y;e.th=e.psi=1.2f*(2*ru(e.r)-1);e.yo=y-W.py;e.esc=1;e.escuro=1;e.xs=1500*ru(e.r); break; }
        float x=a+30+(b-a-60)*ru(e.r),y,th=0; bool ok=true;
        if(W.st[s]==0){ int v0=W.sv0[s],n=W.sv1[s]; int i=v0+prim(W.vx+v0,n-v0,x); if(i>=n-2)continue; x=W.vx[i];y=W.vy[i]; th=atan2f(W.vy[i+1]-y,W.vx[i+1]-x); }
        else { y=70+448*ru(e.r); th=0.6f*(2*ru(e.r)-1); }
        for(int o=0;o<W.nob;o++) if(fabsf(x-W.ox[o])<W.hw[o]+32&&fabsf(y-W.oy[o])<W.hh[o]+32) ok=false;
        if(!ok)continue; e.x=x;e.y=y;e.th=th;e.psi=th;e.yo=y-W.py; break; } }
    if(rr>0) e.psi+=0.05f*rr*(2*ru(e.r)-1);
  }
  for(int q=0;q<6;q++)e.my[q]=e.yo; e.tha=e.th; e.prim=1; int k; e.phi=potencial(W,F,C,0,e.x,e.y,k); e.seg0=k; e.x0=e.smax=e.smarco=e.x;
}
// um passo de controle. devolve recompensa; fim: 1 sucesso 2 bateu 3 saiu 4 parou 5 tempo
HD float passo(const World*Ws,const uint16_t*Fs,Est&e,const Cfg&C,float a0,float a1,float&dts){
  const World&W=Ws[e.w]; const uint16_t*F=Fs+(size_t)e.w*GX*GY; a0=cl(a0,-1,1);a1=cl(a1,-1,1);
  float jer=.5f*(fabsf(a0-e.a0)+fabsf(a1-e.a1)); e.a0=a0;e.a1=a1; float u=.2f+.8f*a0,v=.2f+.8f*a1;
  float pl=floorf(fabsf(u)*170)/255.f,pr=floorf(fabsf(v)*170)/255.f; e.uL=u>=0?pl:-pl; e.uR=v>=0?pr:-pr;
  float rew=0; int l[24]; int nl=vizinhos(W,e.x,W.kind==2?104.f:40.f,l,24); dts=e.dt*e.nt; bool linha=false; float tf=0.8f; int sgi=0; float cont=0;
  if(W.kind){ sgi=segDe(W,e.x); linha=W.st[sgi]==0; tf=linha?2.f:.8f; }
  float ki=1-expf(-e.dt/e.tau);
  for(int q=0;q<e.nt;q++){
    e.vL+=(e.uL*142*e.gL-e.vL)*ki; e.vR+=(e.uR*142*e.gR-e.vR)*ki; float vv=(e.vL+e.vR)*.5f,om=(e.vL-e.vR)/34.f;
    for(int i=0;i<W.nzon;i++){ float dx=e.x-W.nx[i],dy=e.y-W.ny[i]; if(dx*dx+dy*dy<=38*38){vv*=.62f;om+=W.nw[i];break;} }
    float c=cosf(e.th),s=sinf(e.th),ax=e.x-10*c+c*vv*e.dt,ay=e.y-10*s+s*vv*e.dt; float th=e.th+om*e.dt; float rx=ax+10*cosf(th),ry=ay+10*sinf(th);
    float xm=W.kind?1e9f:878.f; float antx=e.x,anty=e.y; bool emp=false; e.th=th; e.x=cl(rx,22,xm); e.y=cl(ry,22,566); bool col=rx<=22||ry<=22||ry>=566; bool bate=col||(W.kind==0&&rx>=xm);
    for(int j=0;j<nl;j++){ int o=l[j]; float cx=cl(e.x,W.ox[o]-W.hw[o],W.ox[o]+W.hw[o]),cy=cl(e.y,W.oy[o]-W.hh[o],W.oy[o]+W.hh[o]),dx=e.x-cx,dy=e.y-cy,d=sqrtf(dx*dx+dy*dy);
      if(d<18){ col=bate=true; float nx,ny,ov; if(d>.001f){nx=dx/d;ny=dy/d;ov=18-d;}else{nx=e.x>=W.ox[o]?1:-1;ny=0;ov=18;}
        if((e.x-antx)*nx+(e.y-anty)*ny<0) emp=true; e.x=cl(e.x+nx*ov,22,xm); e.y=cl(e.y+ny*ov,22,566); } }
    if(emp){e.x=antx;e.y=anty;} e.t+=e.dt; if(bate)cont+=1.f/e.nt;
    if(W.kind){ // regra do percurso infinito
      sgi=segDe(W,e.x); linha=W.st[sgi]==0; tf=linha?2.f:.8f; bool fora;
      if(!linha) fora=e.y<44||e.y>544; else { float q2,d; fora=!perto(W,sgi,e.x,e.y,40,q2,d)||d>28;
        if(fora&&sgi>0&&e.x-W.sa[sgi]<260) fora=false;
        if(fora) for(int j=0;j<nl;j++){int o=l[j];float dx=W.ox[o]-e.x,dy=W.oy[o]-e.y; if(dx*dx+dy*dy<1e4f){fora=false;break;}} }
      if(e.x>e.smax&&e.x-e.smax<=160) e.smax=e.x; if(e.smax-e.smarco>=30){e.smarco=e.smax;e.tPar=0;} else e.tPar+=e.dt;
      e.tFora=fora?e.tFora+e.dt:0; if(col)e.fim=2; else if(e.tFora>tf)e.fim=3; else if(e.tPar>6)e.fim=4; if(e.fim)break;
      if(e.x>W.xfim-600||e.t>=C.tmax_inf){e.fim=5;break;}
    } else { if(e.wi<W.nwp){float dx=e.x-W.wx[e.wi],dy=e.y-W.wy[e.wi]; if(dx*dx+dy*dy<=C.raio*C.raio){ e.wi++; rew+=1.5f; int k; e.phi=potencial(W,F,C,e.wi,e.x,e.y,k); e.seg0=k; if(e.wi>=W.nwp){rew+=8;e.fim=1;break;} } }
      if(e.t>=C.tmax_arena){e.fim=5;break;} }
  }
  int k; float ph=potencial(W,F,C,e.wi,e.x,e.y,k); if(k==e.seg0) rew+=cl(ph-e.phi,-14,14)/40.f; else rew+=0.05f; e.phi=ph; e.seg0=k;
  e.contato=cont; rew-=C.contato*cont*dts+C.tempo*dts+0.02f*jer; if(e.fim>=2&&e.fim<=4) rew-=C.morte; e.ret+=rew; return rew;
}
