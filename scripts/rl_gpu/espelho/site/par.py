# Confere o espelho com o site: node par.mjs <pasta do site> (grava par.json) e depois python par.py
import sys,json,collections;from pathlib import Path;sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from esp import *
L.lum.restype=C.c_float;L.lum.argtypes=[C.c_void_p,C.c_float,C.c_float];L.us.restype=C.c_float;L.us.argtypes=[C.c_void_p]+[C.c_float]*4+[C.c_uint32]
R=json.load(open('par.json'));S=collections.defaultdict(list)
for r in R:
    m=Mundos([r['s']],[r['t']],0);v=m.ver(0);a=np.array(sorted(map(tuple,r['ob'])));b=np.array(sorted(map(tuple,v['ob'].tolist())))
    a=a[a[:,0]<9000];b=b[b[:,0]<9000]
    S[r['t'],'ob'].append(len(a)==len(b) and np.abs(a-b).max()<.02)
    if r['z']:S[r['t'],'zona'].append(np.allclose([[z['x'],z['y'],z['desvioOmega']] for z in r['z']],v['zon'],atol=1e-3))
    if r['wp']:S[r['t'],'wp'].append(np.allclose(r['wp'],v['wp']))
    W=p(m.W);d=np.array([abs(L.lum(W,x,y)-l)*790 for x,y,l in r['lum']]);S[r['t'],'lum>20'].append((d>20).mean())
    e=[]
    for x,y,th,pu in r['us']:
        c=pu/58; k=L.us(W,x,y,th,89,1)
        # semente nao zera o gauss: compara com folga
        e.append(abs(min(c,95)-min(k,95))>max(4,.05*c) if min(c,k)<89 else 0)
    S[r['t'],'us_dif'].append(np.mean(e))
    E=np.zeros(SE,np.uint8);c=cfg(rnd=0,modo_dt=0,tmax_arena=999,tmax_inf=999);O=np.zeros(NOBS,np.float32)
    L.inicia(p(m.W),1,p(m.F),p(E),1,C.byref(c),None,0,1,p(O),None)
    A=np.array(r['A'],np.float32);T=np.zeros((len(A),5),np.float32);L.traj(p(m.W),p(m.F),p(E),C.byref(c),p(A),len(A),p(T))
    J=np.array([q[:3] for q in r['tr']]);n=len(J)
    fj=r['tr'][-1][3]; fc=int(T[-1,3]); k=np.where((T[:,3]==1))[0]; n2=k[0] if len(k) else n
    S[r['t'],'traj_max'].append(np.abs(J[:n2,:2]-T[:n2,:2]).max().round(2)); S[r['t'],'fim'].append((fj,fc,n))
for k in sorted(S,key=str): 
    v=S[k]; print(k, v if k[1] in('fim','traj_max') else np.mean(v).round(4))
