import sys; from treina import *
def carrega(f):
    k=torch.load(f,weights_only=False,map_location='cpu'); m=mlp(k['net']['ator.0.weight'].shape[1],k['h'],2+k.get('mem',0),True); m.load_state_dict({a[5:]:b for a,b in k['net'].items() if a.startswith('ator')}); return m,k
def onde(f,tipo,n=400,s0=700000,rep=1,**kw):
    m,k=carrega(f); M=Mundos(s0+np.arange(n),[tipo]*n); c=cfg(us_max=k['us_max'],us_corte_cm=k['corte'],rnd=0,modo_dt=0,tmax_arena=60,tmax_inf=60,giro=k.get('giro',0)); D,I=avalia(m,M,c,rep); return M,D,I
if __name__=='__main__':
    torch.set_num_threads(2)
    for f in sys.argv[2:]:
        for t in map(int,sys.argv[1].split(',')):
            M,D,I=onde(f,t); r=resumo(M,[t]*M.n,D,I)[t]; ex={}
            if t in(7,8,9):
                nm=['linha','lab','cones']
                for i in range(M.n):
                    if D[0,i] in(2,3,4):
                        s=M.ver(i)['seg']; x=I[0,i,0]; j=np.searchsorted(s[:,0],x,side='right')-1; q=(nm[int(s[j,1])],{2:'bateu',3:'saiu',4:'parou'}[D[0,i]],'entrada' if x-s[j,0]<700 and j>0 else 'meio'); ex[q]=ex.get(q,0)+1
            print(f,t,r,sorted(ex.items(),key=lambda a:-a[1])[:8])
