// Mesmo nucleo do site na placa: um fio da placa por robo.
#include "nucleo.h"
#include <cuda_runtime.h>
__global__ void k_ini(const World*W,int nW,const uint16_t*F,Est*E,int n,Cfg C,uint32_t seed,float*O,float*P){int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;Est e;e.r=seed*2654435761u+i*40503u+7;rn(e.r);rn(e.r);reinicia(W,nW,F,e,C,-1,true);sentidos(W[e.w],e,C,0,O+(size_t)i*NOBS);priv(W[e.w],F+(size_t)e.w*GX*GY,e,C,P+(size_t)i*NPRIV);E[i]=e;}
__global__ void k_anda(const World*W,int nW,const uint16_t*F,Est*E,int n,Cfg C,const float*A,float*O,float*P,float*R,float*D){int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;Est e=E[i];float dts;R[i]=passo(W,F,e,C,A[2*i],A[2*i+1],dts);D[i]=e.fim;if(e.fim){reinicia(W,nW,F,e,C,-1,true);dts=0;}sentidos(W[e.w],e,C,dts,O+(size_t)i*NOBS);priv(W[e.w],F+(size_t)e.w*GX*GY,e,C,P+(size_t)i*NPRIV);E[i]=e;}
extern "C"{
void g_ini(const World*W,int nW,const uint16_t*F,Est*E,int n,const Cfg*C,uint32_t s,float*O,float*P){k_ini<<<(n+127)/128,128>>>(W,nW,F,E,n,*C,s,O,P);}
void g_anda(const World*W,int nW,const uint16_t*F,Est*E,int n,const Cfg*C,const float*A,float*O,float*P,float*R,float*D){k_anda<<<(n+127)/128,128>>>(W,nW,F,E,n,*C,A,O,P,R,D);}
int g_erro(){return (int)cudaGetLastError();}
}
