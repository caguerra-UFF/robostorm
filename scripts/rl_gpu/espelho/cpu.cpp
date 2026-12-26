#include "mundo.h"
#include <omp.h>
extern "C" {
int tam_world(){return sizeof(World);} int tam_est(){return sizeof(Est);} int tam_campo(){return GX*GY*2;} int nobs(){return NOBS;} int npriv(){return NPRIV;}
// tipo: 0 fixa 1 chicane 2 paredes 3 rampa 4 aleatoria(obst) 5 fixa+obst+gargalo 6 aleat+obst+gargalo 7 inf 8 inf+obst+garg 9 misto 10 sorteio livre de extras 11 aleat sem extras
int faz_mundo(World*W,uint16_t*F,uint32_t seed,int tipo,int so_viavel){
  for(int t=0;t<50;t++){ bool ok=true; uint32_t s=seed+t*1000003u;
    switch(tipo){case 0:mundoArena(*W,s,false,0,-1);break;case 1:mundoArena(*W,s,false,3,1);break;case 2:mundoArena(*W,s,false,5,2);break;case 3:mundoArena(*W,s,false,9,3);break;case 4:mundoArena(*W,s,true,1,-1);break;
      case 5:mundoArena(*W,s,false,3,-1);break;case 6:mundoArena(*W,s,true,3,-1);break;case 7:mundoInf(*W,s,false,false);break;case 8:mundoInf(*W,s,true,true);break;case 9:ok=mundoMisto(*W,s);break;
      case 10:{Rng r(s^0x55aa);int ex=(int)(r()*16);mundoArena(*W,s,r()<.7,ex,-1);break;} default:mundoArena(*W,s,true,0,-1);}
    if(!ok)continue; bool c=caminho(*W,F); if(c)return 1; if(!so_viavel)return 0; }
  return 0; }
void faz_lote(char*W,char*F,int n,const uint32_t*seeds,const int*tipos,int so){
  #pragma omp parallel for schedule(dynamic,4)
  for(int i=0;i<n;i++)faz_mundo((World*)W+i,(uint16_t*)F+(size_t)i*GX*GY,seeds[i],tipos[i],so); }
void inicia(const World*W,int nW,const uint16_t*F,Est*E,int n,const Cfg*C,const int*fixo,int sorteia,uint32_t seed,float*O,float*P){
  #pragma omp parallel for
  for(int i=0;i<n;i++){E[i].r=seed*2654435761u+i*40503u+7;rn(E[i].r);rn(E[i].r);reinicia(W,nW,F,E[i],*C,fixo?fixo[i]:-1,sorteia);sentidos(W[E[i].w],E[i],*C,0,O+i*NOBS);if(P)priv(W[E[i].w],F+(size_t)E[i].w*GX*GY,E[i],*C,P+i*NPRIV);} }
void anda(const World*W,int nW,const uint16_t*F,Est*E,int n,const Cfg*C,const float*A,float*O,float*P,float*R,float*D,float*info,int auto_,int sorteia){
  #pragma omp parallel for schedule(static)
  for(int i=0;i<n;i++){Est&e=E[i];if(!auto_&&e.fim){R[i]=0;D[i]=e.fim;continue;}float dts;R[i]=passo(W,F,e,*C,A[2*i],A[2*i+1],dts);D[i]=e.fim;
    if(info){info[4*i]=e.x;info[4*i+1]=e.t;info[4*i+2]=e.wi;info[4*i+3]=e.ret;}
    if(e.fim&&auto_){reinicia(W,nW,F,e,*C,-1,sorteia);dts=0;} sentidos(W[e.w],e,*C,dts,O+i*NOBS); if(P)priv(W[e.w],F+(size_t)e.w*GX*GY,e,*C,P+i*NPRIV); } }
void ver_mundo(const World*W,float*o){int k=0;o[k++]=W->nob;for(int i=0;i<W->nob;i++){o[k++]=W->ox[i];o[k++]=W->oy[i];o[k++]=W->hw[i]*2;o[k++]=W->hh[i]*2;}o[k++]=W->nseg;for(int i=0;i<W->nseg;i++){o[k++]=W->sa[i];o[k++]=W->st[i];}o[k++]=W->nwp;for(int i=0;i<W->nwp;i++){o[k++]=W->wx[i];o[k++]=W->wy[i];}o[k++]=W->nzon;for(int i=0;i<W->nzon;i++){o[k++]=W->nx[i];o[k++]=W->ny[i];o[k++]=W->nw[i];}}
float lum(const World*W,float x,float y){return lumPiso(*W,x,y);}
float us(const World*W,float x,float y,float th,float corte,uint32_t s){int l[40];int n=vizinhos(*W,x,(corte+4)/.45f+40,l,40);return ultra(*W,l,n,x,y,th,corte,s);}
void traj(const World*W,const uint16_t*F,Est*E,const Cfg*C,const float*A,int n,float*o){float d;for(int i=0;i<n;i++){if(!E->fim)passo(W,F,*E,*C,A[2*i],A[2*i+1],d);o[5*i]=E->x;o[5*i+1]=E->y;o[5*i+2]=E->th;o[5*i+3]=E->fim;o[5*i+4]=E->wi;}}
}
