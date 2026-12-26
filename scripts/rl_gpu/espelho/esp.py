import ctypes as C, numpy as np, os
L=C.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),'libesp.so'))
class Cfg(C.Structure): _fields_=[('us_max',C.c_float),('us_corte_cm',C.c_float),('rnd',C.c_float),('morte',C.c_float),('tmax_arena',C.c_float),('tmax_inf',C.c_float),('p_ini',C.c_float),('modo_dt',C.c_int),('contato',C.c_float),('tempo',C.c_float),('w_lat',C.c_float),('deriva',C.c_float),('p_ent',C.c_float),('raio',C.c_float),('desvio',C.c_float),('giro',C.c_float)]
def cfg(**k):
    d=dict(us_max=70,us_corte_cm=89,rnd=1,morte=10,tmax_arena=45,tmax_inf=90,p_ini=.6,modo_dt=1,contato=1.5,tempo=.3,w_lat=.7,deriva=1,p_ent=0,raio=56,desvio=0,giro=0); d.update(k); return Cfg(**d)
NOBS,NPRIV,SW,SE,SF=L.nobs(),L.npriv(),L.tam_world(),L.tam_est(),L.tam_campo()
p=lambda a:a.ctypes.data_as(C.c_void_p) if a is not None else None
class Mundos:
    def __init__(s,seeds,tipos,so=1):
        s.n=len(seeds); s.W=np.zeros((s.n,SW),np.uint8); s.F=np.zeros((s.n,SF),np.uint8)
        L.faz_lote(p(s.W),p(s.F),s.n,p(np.asarray(seeds,np.uint32)),p(np.asarray(tipos,np.int32)),so)
    def linha(s,i):
        b=s.W[i].tobytes(); nv=int(np.frombuffer(b[16:20],np.int32)[0]); return np.stack([np.frombuffer(b[4032:4032+14400],np.float32)[:nv],np.frombuffer(b[18432:18432+14400],np.float32)[:nv]],1)
    def ver(s,i):
        o=np.zeros(4000,np.float32); L.ver_mundo(p(s.W[i]),p(o)); k=0
        def nx(m):
            nonlocal k; c=int(o[k]); k+=1; r=o[k:k+c*m].reshape(c,m); k+=c*m; return r
        return dict(ob=nx(4),seg=nx(2),wp=nx(2),zon=nx(3))
