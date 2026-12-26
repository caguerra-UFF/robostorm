import sys; from diag import *
import ctypes
torch.set_num_threads(1); GI=float(sys.argv[3]) if len(sys.argv)>3 else 0
def corre(f,tipo,n,graus,**kw):
    m,k=carrega(f); M=Mundos(700000+np.arange(n),[tipo]*n); c=cfg(us_max=k['us_max'],us_corte_cm=k['corte'],**{**dict(rnd=0,modo_dt=0,tmax_arena=60,tmax_inf=60,giro=k.get('giro',0) or GI),**kw})
    if graus: # largada torta: o robo nao sabe
        b=np.frombuffer(M.W.tobytes(),np.uint8).reshape(n,-1).copy(); f32=b.view(np.float32); s=np.where(np.arange(n)%2,1,-1)*np.deg2rad(graus); f32[:,-2]=s; M.W=np.frombuffer(b.tobytes(),M.W.dtype).reshape(M.W.shape).copy()
    D,I=avalia(m,M,c); return resumo(M,[tipo]*n,D,I)[tipo]
if __name__=='__main__':
    f=sys.argv[1]
    for t in map(int,sys.argv[2].split(',')):
        for g in(0,3,6): print(t,'torto',g,corre(f,t,200,g),flush=True)
        for q in(.005,.01,.02,.04): print(t,'motores diferentes +-',q,corre(f,t,200,0,desvio=q),flush=True)
        print(t,'motores e largada variados',corre(f,t,200,0,rnd=1,deriva=1),flush=True)
