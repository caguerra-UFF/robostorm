"""Treino em lote na placa. uso: python lote.py nome modo semente passos_M [chave=valor...]"""
import sys,time,json,base64,io
import numpy as np,torch
from treina import *
from placa import *
def poe(nome,modo,seed,passos,**k):
    h=[int(v) for v in str(k.get('h','32,16')).split(',')];us=float(k.get('us',70));ct=float(k.get('corte',89));nm=int(k.get('mundos',4096));r=np.random.default_rng(int(k.get('pool',5))+seed*0)
    PS={'slalom':([0,1,2,3,4,5,6,10,11],[.05,.09,.09,.09,.14,.18,.2,.12,.04],[0,1,2,3,4,5,6]),'sinf':([7,8],[.5,.5],[7,8]),'slalomtudo':([0,1,2,3,4,5,6,10,11,7,8],[.03,.06,.06,.06,.09,.12,.12,.08,.03,.17,.18],[0,1,2,3,4,5,6,7,8]),'misto':([9],[1.],[9]),'campos':([9,7,8],[.7,.15,.15],[9,7,8])}
    a,b,t=PS[modo]; tp=r.choice(a,nm,p=b); tv=np.repeat(t,300//len(t) if len(t)>2 else 200); t0=time.time(); M=Mundos(r.integers(1000000,2**31,nm),tp); Mv=Mundos(500000+np.arange(len(tv)),tv); print(nome,'mundos',round(time.time()-t0,1),'s',flush=True)
    fl={q:float(k[q]) for q in('morte','contato','tempo','w_lat','p_ini','rnd','deriva','p_ent','raio','giro') if q in k}; c=cfg(us_max=us,us_corte_cm=ct,**fl); cv=cfg(giro=fl.get('giro',0),us_max=us,us_corte_cm=ct,rnd=0,modo_dt=0,tmax_arena=60,tmax_inf=60)
    ini=torch.load(k['ini'],weights_only=False)['net'] if 'ini' in k else None
    treina(GpuMundos(M),Mv,list(tv),c,cv,h=h,n=int(k.get('n',16384)),T=int(k.get('T',64)),passos=passos*1e6,seed=seed,saida=f'out/{nome}.pt',Env=GpuEnv,dev='cuda',mb=int(k.get('mb',65536)),ep=int(k.get('ep',4)),lr=float(k.get('lr',6e-4)),gamma=float(k.get('gamma',.995)),ent=float(k.get('ent',.004)),cada=int(k.get('cada',25)),hc=(256,128),giro=fl.get('giro',0),ini=ini,mem=int(k.get('mem',0)))
if __name__=='__main__':
    a=sys.argv; poe(a[1],a[2],int(a[3]),float(a[4]),**dict(x.split('=',1) for x in a[5:]))
