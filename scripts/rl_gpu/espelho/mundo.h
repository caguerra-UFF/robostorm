// Gerador dos mapas: porte direto de criarMundoInfinito / criarMundoMisto / pistaSlalom / aplicarDesafiosFixos (robo-sim.js)
#pragma once
#include "nucleo.h"
#include <vector>
#include <algorithm>
#include <functional>
#include <queue>
#include <string.h>
struct Rng{ uint32_t a; Rng(uint32_t s):a(s?s:1){} double operator()(){ a+=0x6D2B79F5u; uint32_t t=a; t=(t^(t>>15))*(t|1u); t^=t+(t^(t>>7))*(t|61u); return ((t^(t>>14)))/4294967296.0; } 
  double s(double x,double y){return x+(*this)()*(y-x);} int si(int x,int y){return std::min(y,(int)floor(s(x,y+1)));} };
struct Ob{double x,y,w,h;};
static double dcl(double v,double a,double b){return v<a?a:(v>b?b:v);}
static const double LCL[5]={0.96343,0.94353,0.95727,0.93835,0.93780}, LES[4]={0.0,0,0,0};
static double lumHex(unsigned n){return (0.299*((n>>16)&255)+0.587*((n>>8)&255)+0.114*(n&255))/255;}
static const unsigned PC[5]={0xf3f6fb,0xf4f1e8,0xeef6f1,0xf1eef8,0xf7efe9},PE[4]={0x11151d,0x121a17,0x1a1512,0x15121c};
struct Sub{ bool linha; int tipo; /*0 linha(obst+curva90) 1 labirinto 2 slalom*/ Rng rng; std::vector<double> vx,vy,vs; std::vector<Ob> ob; std::vector<std::pair<double,double>> zo; double cx=40,cy=294,cs=0,colX=380; int niv=0; std::vector<int> fila; bool xobst,xgarg;
  Sub(int t,uint32_t seed,bool obst_,bool garg_):linha(t==0),tipo(t),rng(seed),xobst(obst_),xgarg(garg_){ if(linha){fila={0,1};} else {if(xobst)fila.push_back(0); if(xgarg)fila.push_back(2);} }
  void zona(double x,int n){ if(n<=niv)return; niv=n; zo.push_back({x,lumHex(linha?PC[(n-1)%5]:PE[(n-1)%4])}); }
  void V(double x,double y){ if(vx.size()){double d=hypot(x-vx.back(),y-vy.back()); if(d<.01)return; cs+=d;} vx.push_back(x);vy.push_back(y);vs.push_back(cs);cx=x;cy=y; }
  void reta(double L){int n=std::max(1,(int)ceil(L/6));double x0=cx;for(int k=1;k<=n;k++)V(x0+L*k/n,cy);}
  double rMin(int n){return std::max(45.0,170.0-n*16);}
  double alvoY(double amp){bool sobe=cy>294?rng()<.7:rng()<.3;double a=dcl(cy+(sobe?-amp:amp),90,498);return a-cy;}
  void curvaS(int n){double dy=alvoY(rng.s(60,110+n*25));if(fabs(dy)<30){reta(120);return;}double L=std::max(sqrt(rMin(n)*M_PI*M_PI*fabs(dy)/2),fabs(dy)*1.1)*rng.s(1,1.3);double x0=cx,y0=cy;int m=ceil(L/6);for(int k=1;k<=m;k++){double t=(double)k/m;V(x0+L*t,y0+dy*(1-cos(M_PI*t))/2);}}
  void onda(int n){int no=(n>=4&&rng()<.5)?2:1;double A=rng.s(40,60+n*12);int lado=cy>294?-1:1;if(cy+lado*A<90||cy+lado*A>498)A=std::max(30.0,lado<0?cy-90:498-cy);double L=sqrt(rMin(n)*2*M_PI*M_PI*no*no*A)*rng.s(1,1.25);double x0=cx,y0=cy;int m=ceil(L/6);for(int k=1;k<=m;k++){double t=(double)k/m;V(x0+L*t,y0+lado*A*(1-cos(2*M_PI*no*t))/2);}}
  void degrau(int n,double dy){if(fabs(dy)<60){reta(100);return;}double r=rng()<std::min(.85,.35+n*.1)?0:rng.s(22,40);int sg=dy>0?1:-1;reta(40);double x0=cx,y0=cy;if(r>0)for(int k=1;k<=8;k++){double a=k/8.0*M_PI/2;V(x0+r*sin(a),y0+sg*r*(1-cos(a)));}double y1=cy,y2=y0+dy-sg*r;int m=std::max(1,(int)ceil(fabs(y2-y1)/6));for(int k=1;k<=m;k++)V(cx,y1+(y2-y1)*k/m);if(r>0){double xa=cx,ya=cy;for(int k=1;k<=8;k++){double a=k/8.0*M_PI/2;V(xa+r*(1-cos(a)),ya+sg*r*sin(a));}}reta(60);}
  void obstL(int n){double x0=cx,y0=cy;reta(340);ob.push_back({x0+160,y0,30,30});if(n>=3||rng()<.45){double yy=dcl(y0+(rng()<.5?-36:36),86,502);ob.push_back({x0+275,yy,22,22});}}
  void z90(int n){double d=alvoY(rng.s(90,165));degrau(n,d);double f=rng.s(.72,1);degrau(n,-d*f);}
  void pecaL(){int n=std::min(8,1+(int)floor(cs/1400));zona(cx,n);if(vx.empty()){V(cx,cy);reta(180);return;}int e;/*0 obst 1 curva90 2 reta 3 s 4 onda*/
    if(fila.size()){e=fila[0];fila.erase(fila.begin());}
    else{std::vector<std::pair<int,double>> l={{2,2},{3,3}};if(n>=2)l.push_back({4,2});l.push_back({0,4});l.push_back({1,4});double tot=0;for(auto&p:l)tot+=p.second;double q=rng()*tot;e=l[0].first;for(auto&p:l){q-=p.second;if(q<=0){e=p.first;break;}}}
    if(e==0)obstL(n);else if(e==1)z90(n);else if(e==2)reta(std::max(70.0,rng.s(140,320)*(1-.07*(n-1))));else if(e==3)curvaS(n);else onda(n);
    reta(std::max(24.0,80.0-n*8));}
  void gargalo(double gy,int n,bool prior){double g=dcl(gy,139,449);double a[3];if(prior){a[0]=168;a[1]=130;a[2]=std::max(96,106-n*2);}else{a[0]=166;a[1]=128;a[2]=98;}double p=prior?90:88;for(int i=0;i<3;i++){double gx=colX+i*p,t=std::max(24.0,g-a[i]/2),b=std::min(564.0,g+a[i]/2);ob.push_back({gx,t/2,22,t});ob.push_back({gx,(b+588)/2,22,588-b});}colX+=prior?295:290;}
  void coluna(){int n=std::min(8,1+(int)floor(colX/1400));zona(zo.size()?colX:0,n);double ab=std::max(90,175-n*11);double gy=rng.s(74+ab/2,514-ab/2);int nat=(xobst?1:0)+(xgarg?1:0);
    if(fila.size()&&nat){int ex=fila[0];fila.erase(fila.begin());if(ex==2){gargalo(gy,n,true);return;}}
    if(nat&&rng()<.45){int pick=(int)floor(rng()*nat);int ex=(xobst&&pick==0)?0:2;if(ex==2){gargalo(gy,n,false);return;}}
    bool lab=tipo==1;double r=rng();
    if(lab?r<.55:r<.2){bool so=rng()<(lab?.45:.6);double t=gy-ab/2,b=gy+ab/2;if(!so||rng()<.5)ob.push_back({colX,t/2,24,t});if(!so||(so&&ob.size()&&ob.back().x!=colX))ob.push_back({colX,(b+588)/2,24,588-b});}
    else{int q=1+n/2+(lab?0:1);std::vector<double> ps;for(int t=0;t<q*4&&(int)ps.size()<q;t++){double y=rng.s(58,530);if(fabs(y-gy)<ab/2+14)continue;bool z=false;for(double p:ps)if(fabs(p-y)<50)z=true;if(z)continue;ps.push_back(y);}std::sort(ps.begin(),ps.end());for(double y:ps){bool co=lab?rng()<.3:rng()<.8;double jx=rng.s(-18,18);ob.push_back({colX+jx,y,co?22.:30.,co?22.:30.});}}
    colX+=std::max(170,300-(n-1)*19)*rng.s(.9,1.2);}
  void ate(double x){ if(linha)while(cx<x+400)pecaL();else while(colX<x+400)coluna(); std::stable_sort(ob.begin(),ob.end(),[](const Ob&a,const Ob&b){return a.x<b.x;}); }
};
static void poeOb(World&W,std::vector<Ob>&o){ std::stable_sort(o.begin(),o.end(),[](const Ob&a,const Ob&b){return a.x<b.x;}); W.nob=std::min((int)o.size(),(int)MAXOB); for(int i=0;i<W.nob;i++){W.ox[i]=o[i].x;W.oy[i]=o[i].y;W.hw[i]=o[i].w/2;W.hh[i]=o[i].h/2;} }
static void mundoInf(World&W,uint32_t seed,bool obst,bool garg){ memset(&W,0,sizeof W);W.kind=1;W.seed=seed;W.xfim=GX*CEL-10;Sub s(2,seed,obst,garg);s.ate(W.xfim);W.nseg=1;W.sa[0]=0;W.st[0]=2;std::vector<Ob> o;for(auto&b:s.ob)if(b.x<W.xfim+200)o.push_back(b);poeOb(W,o);W.nz=0;for(auto&z:s.zo)if(W.nz<MAXZ){W.zx[W.nz]=z.first;W.zl[W.nz++]=z.second;}W.px=90;W.py=294; }
static bool mundoMisto(World&W,uint32_t seed){ memset(&W,0,sizeof W);W.kind=2;W.seed=seed;W.xfim=GX*CEL-10;Rng r(seed);double fim=0;int ult=-1;std::vector<Ob> o;
  for(int k=0;fim<W.xfim+300&&k<MAXSEG;k++){int tp=0;if(k>0){int op[2],n=0;for(int t=0;t<3;t++)if(t!=ult)op[n++]=t;tp=op[(int)floor(r()*2)];}
    double L=floor(r.s(1300,2300)+.5),ad=std::min(k,7)*700.0,off=k==0?0:(tp==0?40+ad:200+ad);Sub s(tp,(uint32_t)((uint64_t)seed*31u+(uint64_t)k*7919u),false,false);s.ate(off+L+60);
    double a=fim;int g=W.nseg++;W.sa[g]=a;W.st[g]=tp;
    double lo=a+(tp==0?120:150),hi=a+L-(tp==0?60:40);for(auto&b:s.ob){double x=b.x+a-off;if(x>=lo&&x<=hi)o.push_back({x,b.y,b.w,b.h});}
    double za=-1;for(auto&z:s.zo){double x=z.first+a-off;if(x<=a){za=z.second;}else if(x<a+L){if(za>=0&&W.nz<MAXZ){W.zx[W.nz]=a;W.zl[W.nz++]=za;za=-1;}if(W.nz<MAXZ){W.zx[W.nz]=x;W.zl[W.nz++]=z.second;}}}
    if(za>=0&&W.nz<MAXZ){W.zx[W.nz]=a;W.zl[W.nz++]=za;}
    W.sv0[g]=W.nv;if(tp==0)for(size_t i=0;i<s.vx.size();i++){double x=s.vx[i]+a-off;if(x<a-330||x>a+L+330)continue;if(W.nv>=MAXV)return false;W.vx[W.nv]=x;W.vy[W.nv]=s.vy[i];W.vs[W.nv++]=s.vs[i];}W.sv1[g]=W.nv;
    fim+=L;ult=tp;}
  if(o.size()>MAXOB)return false;poeOb(W,o);W.px=110;W.py=294;return true; }
// extras: bit0 obst bit1 gargalo bit2 labirinto bit3 rampa; prior = bit do prioritario ou -1
static bool mundoArena(World&W,uint32_t seed,bool rand_,int ex,int prior){ memset(&W,0,sizeof W);W.kind=0;W.seed=seed;W.xfim=900;W.px=110;W.py=245;std::vector<Ob> o;std::vector<std::pair<double,double>> wp;
  if(rand_){Rng r(seed);int k=r.si(4,6);bool c1=r()<.5;for(int i=0;i<k;i++){double x=240+i*(520.0/(k-1))+r.s(-18,18);bool c=(i%2==0)==c1;double y=c?r.s(195,230):r.s(360,395);x=floor(x+.5);y=floor(y+.5);o.push_back({x,y,36,36});wp.push_back({x,y<294?y+100:y-100});}wp.push_back({835,294});}
  else{double c[6][2]={{240,205},{370,385},{500,205},{630,385},{755,220},{755,400}},w[6][2]={{240,310},{370,250},{500,325},{630,245},{755,310},{835,310}};for(auto&p:c)o.push_back({p[0],p[1],36,36});for(auto&p:w)wp.push_back({p[0],p[1]});}
  if(ex){Rng r(seed*7u+13u);std::vector<std::pair<double,double>> cd;for(int y=80;y<508;y+=20)for(int x=90;x<810;x+=20){if(hypot(x-110,y-245)<=105||hypot(x-110,y-350)<=105)continue;bool l=true;for(auto&b:o)if(fabs(x-b.x)<=b.w/2+46&&fabs(y-b.y)<=b.h/2+46)l=false;if(l)cd.push_back({(double)x,(double)y});}
    for(int i=(int)cd.size()-1;i>0;i--){int j=(int)floor(r()*(i+1));std::swap(cd[i],cd[j]);}std::vector<std::pair<double,double>> es;
    auto pega=[&](double&x,double&y){for(auto&c:cd){bool q=false;for(auto&e:es)if(hypot(c.first-e.first,c.second-e.second)<125)q=true;if(q)continue;es.push_back(c);x=c.first;y=c.second;return true;}return false;};
    auto par=[&](double x,double y,bool hz,double L){double cx=floor(x+.5),cy=floor(y+.5),w=hz?L:14,h=hz?14:L;double x0=std::max(36.0,cx-w/2),x1=std::min(864.0,cx+w/2),y0=std::max(36.0,cy-h/2),y1=std::min(552.0,cy+h/2);if(x1-x0<10||y1-y0<10)return;o.push_back({floor((x0+x1)/2+.5),floor((y0+y1)/2+.5),floor(x1-x0+.5),floor(y1-y0+.5)});};
    // ordem de INF_EXTRA_KEYS: obst, labirinto, rampa, gargalo
    std::vector<int> at;if(ex&1)at.push_back(0);if(ex&4)at.push_back(2);if(ex&8)at.push_back(3);if(ex&2)at.push_back(1);std::vector<int> od;int q=at.size()<=2?2:1;for(int i=0;i<q;i++)od.insert(od.end(),at.begin(),at.end());if(prior>=0&&q==1)od.insert(od.begin(),prior);
    for(int k:od){double x,y;if(!pega(x,y))continue;if(k==0){double t=r()<.5?34:30;r();o.push_back({floor(x+.5),floor(y+.5),t,t});}else if(k==2){bool v=r()<.6;par(x,y,!v,130);}else if(k==1){par(x,y-70,false,84);par(x,y+70,false,84);}else{W.nx[W.nzon]=x;W.ny[W.nzon]=y;W.nw[W.nzon++]=(r()<.5?-1:1)*.22;}}}
  W.nwp=wp.size();for(int i=0;i<W.nwp;i++){W.wx[i]=wp[i].first;W.wy[i]=wp[i].second;}poeOb(W,o);return true; }
// distancia que falta contornando obstaculos (Dijkstra em grade de 10 px, folga preferida)
static bool caminho(World&W,uint16_t*F){ int nx=W.kind?GX:90;std::vector<float> cu(nx*GY);
  for(int i=0;i<nx;i++)for(int j=0;j<GY;j++){float x=(i+.5f)*CEL,y=(j+.5f)*CEL,d=W.kind?fminf(y-4,584-y):fminf(fminf(x-4,896-x),fminf(y-4,584-y));d=fminf(d,60);cu[i*GY+j]=d;}
  for(int o=0;o<W.nob;o++){int i0=std::max(0,(int)((W.ox[o]-W.hw[o]-60)/CEL)),i1=std::min(nx-1,(int)((W.ox[o]+W.hw[o]+60)/CEL)),j0=std::max(0,(int)((W.oy[o]-W.hh[o]-60)/CEL)),j1=std::min(GY-1,(int)((W.oy[o]+W.hh[o]+60)/CEL));for(int i=i0;i<=i1;i++)for(int j=j0;j<=j1;j++){float x=(i+.5f)*CEL,y=(j+.5f)*CEL,dx=fmaxf(fabsf(x-W.ox[o])-W.hw[o],0),dy=fmaxf(fabsf(y-W.oy[o])-W.hh[o],0);cu[i*GY+j]=fminf(cu[i*GY+j],sqrtf(dx*dx+dy*dy));}}
  for(int i=0;i<nx;i++)for(int j=0;j<GY;j++){float d=cu[i*GY+j],y=(j+.5f)*CEL;float c=d<19?40:(d<36?1+(36-d)*.12f:1);if(W.kind&&(y<56||y>532))c+=2;cu[i*GY+j]=c;}
  int n=W.kind?1:W.nwp;std::vector<float> D(nx*GY);bool ok=true;
  for(int k=0;k<n;k++){std::fill(D.begin(),D.end(),1e9f);typedef std::pair<float,int> P;std::priority_queue<P,std::vector<P>,std::greater<P>> q;
    for(int i=0;i<nx;i++)for(int j=0;j<GY;j++){float x=(i+.5f)*CEL,y=(j+.5f)*CEL;bool alvo=W.kind?i==nx-1:hypot(x-W.wx[k],y-W.wy[k])<=46&&cu[i*GY+j]<10;if(alvo){D[i*GY+j]=0;q.push({0,i*GY+j});}}
    while(!q.empty()){P p=q.top();q.pop();if(p.first>D[p.second])continue;int i=p.second/GY,j=p.second%GY;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){if(!a&&!b)continue;int u=i+a,v=j+b;if(u<0||v<0||u>=nx||v>=GY)continue;float d=p.first+CEL*(a&&b?1.4142f:1)*.5f*(cu[p.second]+cu[u*GY+v]);if(d<D[u*GY+v]){D[u*GY+v]=d;q.push({d,u*GY+v});}}}
    for(int i=0;i<nx*GY;i++)F[k*90*GY+i]=(uint16_t)std::min(65000.f,D[i]);}
  if(W.kind==0){W.wr[n-1]=0;for(int k=n-2;k>=0;k--)W.wr[k]=W.wr[k+1]+campoA(F,k+1,W.wx[k],W.wy[k]);for(int k=0;k<n;k++){float x=k?W.wx[k-1]:W.px,y=k?W.wy[k-1]:W.py;if(campoA(F,k,x,y)>1500)ok=false;}}
  return ok; }
