"""Compila o .ino no computador, alimenta com as leituras do espelho e compara a saida da rede. uso: confere_ino.py rede.pt rede.ino tipo"""
import sys,subprocess,ctypes,tempfile,os
from diag import *
DET=len(sys.argv)>4
IPSI=7+4+1+5+1+2+2+3+30+3
def confere(pt,ino,tipo,n=6,passos=600):
    d=tempfile.mkdtemp(); open(d+'/Arduino.h','w').write("""#pragma once
#include <math.h>
#include <stdint.h>
typedef bool boolean; enum{A0=100,A1,A2,A3,A4,A5,A6,A7}; 
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define constrain(x,a,b) ((x)<(a)?(a):((x)>(b)?(b):(x)))
#define max(a,b) ((a)>(b)?(a):(b))
#define min(a,b) ((a)<(b)?(a):(b))
extern float g_giro; inline float lerGiroGraus(){return g_giro;} inline void zerarGiro(){}
extern double g_ms; extern float g_ir[8]; extern unsigned long g_us[3];
inline unsigned long millis(){return (unsigned long)g_ms;} inline void pinMode(int,int){} inline void digitalWrite(int,int){} inline void analogWrite(int,int){} inline void delay(int){} inline void delayMicroseconds(int){}
inline int analogRead(int p){return (int)g_ir[p-100];} inline unsigned long pulseIn(int p,int,unsigned long){return p==4?g_us[0]:p==8?g_us[1]:g_us[2];}
struct S_{void begin(long){} template<class T>void print(T){} template<class T>void println(T){}}; static S_ Serial;
""")
    open(d+'/a.cpp','w').write('#include "Arduino.h"\ndouble g_ms=0; float g_giro=0; float g_ir[8]; unsigned long g_us[3];\n'+''.join(l for l in open(ino))+"""
extern "C" void giro(float v){g_giro=v;} extern "C" void ini(){g_ms=0;setup();} extern "C" void volta(double ms,const float*ir,const unsigned long*us,float*a){g_ms=ms;for(int i=0;i<8;i++)g_ir[i]=ir[i];for(int i=0;i<3;i++)g_us[i]=us[i];loop();a[0]=prevUL;a[1]=prevUR;} extern "C" void impoe(float x,float y){prevUL=x;prevUR=y;moverMotores(0.20f+0.80f*x,0.20f+0.80f*y);}""")
    src=open(d+'/a.cpp').read(); src=__import__('re').sub(r'  float obs\[(\d+)\];',r'  float* obs=g_obs;',src).replace('unsigned long g_us[3];','unsigned long g_us[3]; extern "C" { float g_obs[64]; }',1)
    protos='void moverMotores(float,float);\n' ; src=src.replace('#include <Arduino.h>\n','#include "Arduino.h"\n'+protos,1); open(d+'/a.cpp','w').write(src)
    subprocess.run(['g++','-O1','-I',d,'-shared','-fPIC','-o',d+'/a.so',d+'/a.cpp'],check=True)
    m,k=carrega(pt); W=pesos(m); pior=0; med=[]
    import shutil
    for i in range(n):
        shutil.copy(d+'/a.so',d+f'/a{i}.so'); A=ctypes.CDLL(d+f'/a{i}.so'); M=Mundos([700000+i],[tipo]); c=cfg(us_max=k['us_max'],us_corte_cm=k['corte'],rnd=0,modo_dt=0,tmax_arena=60,tmax_inf=60,giro=k.get('giro',0))
        E=np.zeros((1,SE),np.uint8);O=np.zeros((1,NOBS),np.float32);R=np.zeros(1,np.float32);D=np.zeros(1,np.float32);I=np.zeros((1,4),np.float32); L.inicia(p(M.W),1,p(M.F),p(E),1,C.byref(c),None,0,5,p(O),None); A.ini(); mm=np.zeros((1,W[-1][0].shape[1]-2),np.float32)
        for t in range(passos):
            o=O[0]; ir=np.round(o[:8]*695+150).astype(np.float32); us=np.array([0 if v<=0 else round((1-v)*k['us_max']/0.01715) for v in o[11:14]],np.uint64); a=np.zeros(2,np.float32)
            A.giro(ctypes.c_float(np.rad2deg(float(np.frombuffer(E[0].tobytes(),np.float32)[IPSI])))); A.volta(ctypes.c_double(t*1000/30),p(ir),p(us),p(a)); O_=O.copy(); x=roda(W,O,mm); df=np.abs(x[0]-a).max(); med.append(df); A.impoe(ctypes.c_float(float(np.clip(x[0,0],-1,1))),ctypes.c_float(float(np.clip(x[0,1],-1,1)))); pior=max(pior,df);
            if DET and df>.05 and sum(1 for q in med if q>.05)<9: g=np.array((ctypes.c_float*64).in_dll(A,'g_obs'))[:O.shape[1]]; z=np.abs(g-O_[0]); print(i,t,round(float(df),3),[(int(j),round(float(g[j]),3),round(float(O_[0][j]),3)) for j in np.argsort(-z)[:4]])
            L.anda(p(M.W),1,p(M.F),p(E),1,C.byref(c),p(x),p(O),None,p(R),p(D),p(I),0,0)
            if D[0]>0: break
    return pior,float(np.mean(med)),len(med)
if __name__=='__main__': print('maior diferenca %.4f, media %.5f, %d voltas'%confere(sys.argv[1],sys.argv[2],int(sys.argv[3])))
