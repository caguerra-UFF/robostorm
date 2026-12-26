"""PPO no espelho do site (CPU ou placa). Ator pequeno (vai para o .ino); critico ve o estado verdadeiro e nao e exportado."""
import argparse,json,math,os,sys,time
import numpy as np, torch, torch.nn as nn
from esp import *
class CpuEnv:
    def __init__(s,M,n,c,seed,sorteia=1):
        s.M,s.n,s.c,s.so=M,n,c,sorteia; s.E=np.zeros((n,SE),np.uint8); s.O=np.zeros((n,NOBS),np.float32); s.P=np.zeros((n,NPRIV),np.float32); s.R=np.zeros(n,np.float32); s.D=np.zeros(n,np.float32); s.I=np.zeros((n,4),np.float32)
        L.inicia(p(M.W),M.n,p(M.F),p(s.E),n,C.byref(c),None,sorteia,seed,p(s.O),p(s.P))
        s.o,s.pv,s.r,s.d,s.i=[torch.from_numpy(a) for a in(s.O,s.P,s.R,s.D,s.I)]
    def step(s,a):
        a=a.numpy(); L.anda(p(s.M.W),s.M.n,p(s.M.F),p(s.E),s.n,C.byref(s.c),p(a),p(s.O),p(s.P),p(s.R),p(s.D),p(s.I),1,s.so)
PM=.2   # memoria aprendida: cada celula anda 20% por volta na direcao da saida extra da rede
def mlp(i,h,o,t):
    l=[];
    for k in h: l+=[nn.Linear(i,k),nn.Tanh()]; i=k
    l.append(nn.Linear(i,o)); 
    if t:l.append(nn.Tanh())
    m=nn.Sequential(*l)
    for q in m:
        if isinstance(q,nn.Linear): nn.init.orthogonal_(q.weight,.7 if t else 1.); nn.init.zeros_(q.bias)
    if t: nn.init.orthogonal_([q for q in m if isinstance(q,nn.Linear)][-1].weight,.05)
    return m
class AC(nn.Module):
    def __init__(s,h,hc=(128,128),mem=0):
        super().__init__(); s.h=tuple(h); s.ator=mlp(NOBS+mem,h,2+mem,True); s.crit=mlp(NOBS+mem+NPRIV,hc,1,False); s.ls=nn.Parameter(torch.tensor([-.35]*2+[-1.]*mem))
    def std(s): return s.ls.clamp(-2.5,.5).exp()
def roda(W,O,m):
    """rede em numpy; m = memoria (n,K) atualizada no lugar"""
    K=W[-1][0].shape[1]-2; x=O[:,:W[0][0].shape[0]-K]
    if K: x=np.concatenate([x,m],1)
    for w,b in W: x=np.tanh(x@w+b)
    if K: m+=PM*(x[:,2:]-m)
    return np.ascontiguousarray(x[:,:2],np.float32)
def pesos(ator): W=[(q.weight.detach().numpy().T.copy(),q.bias.detach().numpy().copy()) for q in ator if isinstance(q,nn.Linear)]; return W
def avalia(ator,M,c,rep=1,seed=99,dev='cpu'):
    """um episodio por robo, largada do site, politica deterministica"""
    n=M.n*rep; fixo=np.tile(np.arange(M.n,dtype=np.int32),rep); E=np.zeros((n,SE),np.uint8);O=np.zeros((n,NOBS),np.float32);R=np.zeros(n,np.float32);D=np.zeros(n,np.float32);I=np.zeros((n,4),np.float32)
    L.inicia(p(M.W),M.n,p(M.F),p(E),n,C.byref(c),p(fixo),0,seed,p(O),None); W=pesos(ator); mm=np.zeros((n,W[-1][0].shape[1]-2),np.float32)
    while True:
        x=roda(W,O,mm); L.anda(p(M.W),M.n,p(M.F),p(E),n,C.byref(c),p(x),p(O),None,p(R),p(D),p(I),0,0)
        if (D>0).all(): break
    return D.reshape(rep,M.n).astype(int),I.reshape(rep,M.n,4).copy()
def resumo(M,tipos,D,I):
    out={}
    for t in sorted(set(tipos)):
        k=np.array(tipos)==t; d=D[:,k]; i=I[:,k]
        if t in(7,8,9): out[t]=dict(vivo=float((d==5).mean().round(3)),m=round(float(np.median(i[...,0]-100)*.0045),1),bateu=float((d==2).mean().round(3)),saiu=float((d==3).mean().round(3)),parou=float((d==4).mean().round(3)))
        else: out[t]=dict(ok=float((d==1).mean().round(3)),t=round(float(np.median(i[...,1][d==1])),1) if (d==1).any() else None,pts=round(float(i[...,2].mean()),1))
    return out
def treina(M,Mv,tv,c,cv,h=(32,16),n=2048,T=64,passos=20e6,seed=1,lr=6e-4,gamma=.995,lam=.95,ep=4,mb=16384,ent=.004,ini=None,saida=None,log=print,cada=20,Env=CpuEnv,dev='cpu',hc=(128,128),clip=.2,tmax_s=1e9,lsmin=-2.5,mem=0,giro=0):
    torch.manual_seed(seed); np.random.seed(seed); net=AC(h,hc,mem).to(dev); NO=NOBS+mem; mm=torch.zeros(n,mem,device=dev)
    if ini: net.load_state_dict(ini)
    env=Env(M,n,c,seed); opt=torch.optim.Adam(net.parameters(),lr=lr,eps=1e-5); U=int(passos//(n*T)); 
    o=torch.zeros(T,n,NO+NPRIV,device=dev);A=torch.zeros(T,n,2+mem,device=dev);LP=torch.zeros(T,n,device=dev);R=LP.clone();Dn=LP.clone();To=LP.clone();V=torch.zeros(T+1,n,device=dev); t0=time.time(); best=-1e9; bst=None; hist=[]
    acc=[]
    for u in range(1,U+1):
        for g in opt.param_groups: g['lr']=lr*max(.1,1-u/U)
        with torch.no_grad():
            sd=net.std()
            for t in range(T):
                o[t,:,:NOBS]=env.o;o[t,:,NOBS:NO]=mm;o[t,:,NO:]=env.pv; m=net.ator(o[t,:,:NO]); V[t]=net.crit(o[t]).squeeze(-1); a=m+sd*torch.randn_like(m); A[t]=a; LP[t]=(-((a-m)/sd)**2/2-sd.log()).sum(-1)
                env.step(a[:,:2].contiguous()); R[t]=env.r; Dn[t]=(env.d>0).float()
                if mem: mm=(mm+PM*(a[:,2:].clamp(-1,1)-mm))*(1-Dn[t])[:,None]
                To[t]=(env.d==5).float()
                if t%8==0: acc.append(((env.d==1).sum(),(env.d>0).sum()))
            x=torch.cat([env.o,mm,env.pv],-1); V[T]=net.crit(x).squeeze(-1); R+=gamma*V[:T]*To   # tempo esgotado nao e falha
            adv=torch.zeros_like(R); g=torch.zeros(n,device=dev)
            for t in range(T-1,-1,-1):
                nt=1-Dn[t]; g=R[t]+gamma*V[t+1]*nt-V[t]+gamma*lam*nt*g; adv[t]=g
            ret=(adv+V[:T]).view(-1); ad=((adv-adv.mean())/(adv.std()+1e-8)).view(-1); X=o.view(-1,NO+NPRIV);Av=A.view(-1,2+mem);Lv=LP.view(-1); vs=ret.std().clamp(min=1)
        N=n*T
        for _ in range(ep):
            pm=torch.randperm(N,device=dev)
            for k in range(0,N,mb):
                b=pm[k:k+mb]; xb=X[b]; m=net.ator(xb[:,:NO]); sd=net.std(); lp=(-((Av[b]-m)/sd)**2/2-sd.log()).sum(-1); r=(lp-Lv[b]).exp(); a_=ad[b]
                pg=-torch.min(a_*r,a_*r.clamp(1-clip,1+clip)).mean(); vl=(((net.crit(xb).squeeze(-1)-ret[b])/vs)**2).mean(); l=pg+.5*vl-ent*sd.log().sum()
                opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(),.5); opt.step()
        if u%cada==0 or u==U:
            at=nn.Sequential(*[q for q in net.ator]).cpu() if dev=='cpu' else AC(h,hc,mem); 
            if dev!='cpu': at.load_state_dict({k:v.cpu() for k,v in net.state_dict().items()}); at=at.ator
            Dv,Iv=avalia(at,Mv,cv); rs=resumo(Mv,tv,Dv,Iv); nota=np.mean([ (q['ok']+.02*q['pts']) if 'ok' in q else (q['vivo']+.02*q['m']) for q in rs.values()])
            if nota>best: best=nota; bst={k:v.detach().cpu().clone() for k,v in net.state_dict().items()}
            hist.append((u*N,float(nota),rs))
            if saida: torch.save(dict(giro=giro,mem=mem,net=bst,h=list(h),hc=list(hc),nota=float(best),hist=hist,seed=seed,passos=u*N,us_max=c.us_max,corte=c.us_corte_cm,ult={k:v.detach().cpu() for k,v in net.state_dict().items()}),saida+'.parcial')
            log(f"{u*N/1e6:.0f}M {time.time()-t0:.0f}s nota {nota:.3f} std {net.std().mean().item():.2f} "+' '.join(f"{k}:{v}" for k,v in rs.items()),flush=True)
        if time.time()-t0>tmax_s: break
    if saida: torch.save(dict(giro=giro,mem=mem,net=bst,h=list(h),hc=list(hc),nota=float(best),hist=hist,seed=seed,passos=u*N,us_max=c.us_max,corte=c.us_corte_cm,fim=({k:v.detach().cpu() for k,v in net.state_dict().items()})),saida)
    return bst,best
if __name__=='__main__':
    a=argparse.ArgumentParser(); a.add_argument('--modo',default='slalom');a.add_argument('--passos',type=float,default=15e6);a.add_argument('--seed',type=int,default=1);a.add_argument('--h',default='32,16');a.add_argument('--n',type=int,default=2048);a.add_argument('--T',type=int,default=64);a.add_argument('--mundos',type=int,default=1024);a.add_argument('--us',type=float,default=70);a.add_argument('--corte',type=float,default=89);a.add_argument('--saida');a.add_argument('--th',type=int,default=4);a.add_argument('--gamma',type=float,default=.995);a.add_argument('--ent',type=float,default=.004);a.add_argument('--lr',type=float,default=6e-4); a.add_argument('--cada',type=int,default=20);a.add_argument('--p_ent',type=float,default=0);a.add_argument('--deriva',type=float,default=1);a.add_argument('--p_ini',type=float,default=.6);a.add_argument('--ini');a.add_argument('--giro',type=float,default=0);a.add_argument('--lr2',type=float,default=0);a.add_argument('--raio',type=float,default=56);a.add_argument('--mem',type=int,default=0);a.add_argument('--w_lat',type=float,default=.7)
    q=a.parse_args(); torch.set_num_threads(q.th); r=np.random.default_rng(5)
    if q.modo=='slalom': tp=r.choice([0,1,2,3,4,5,6,10,11],q.mundos,p=[.06,.1,.1,.1,.14,.16,.14,.14,.06]); tv=np.repeat([0,1,2,3,4,5,6],40)
    elif q.modo=='sinf': tp=r.choice([7,8],q.mundos); tv=np.repeat([7,8],80)
    elif q.modo=='slalomtudo': tp=r.choice([0,1,2,3,4,5,6,10,11,7,8],q.mundos,p=[.04,.07,.07,.07,.1,.1,.09,.1,.04,.16,.16]); tv=np.repeat([0,1,2,3,4,5,6,7,8],40)
    else: tp=np.full(q.mundos,9); tv=np.repeat([9],160)
    M=Mundos(r.integers(1000000,2**31,q.mundos),tp); Mv=Mundos(500000+np.arange(len(tv)),tv)
    c=cfg(us_max=q.us,us_corte_cm=q.corte,p_ent=q.p_ent,deriva=q.deriva,p_ini=q.p_ini,w_lat=q.w_lat,raio=q.raio,giro=q.giro); cv=cfg(giro=q.giro,us_max=q.us,us_corte_cm=q.corte,rnd=0,modo_dt=0,tmax_arena=60,tmax_inf=60)
    treina(M,Mv,list(tv),c,cv,h=[int(v) for v in q.h.split(',')],n=q.n,T=q.T,passos=q.passos,seed=q.seed,ini=(torch.load(q.ini,weights_only=False)['net'] if q.ini else None),giro=q.giro,mem=q.mem,saida=q.saida,gamma=q.gamma,ent=q.ent,lr=q.lr,cada=q.cada)
