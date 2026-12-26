import ctypes as C, torch, os
from esp import *
import esp
G=C.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),'libgpu.so'))
q=lambda t:C.c_void_p(t.data_ptr())
class GpuMundos:
    def __init__(s,M): s.n=M.n; s.W=torch.from_numpy(M.W.copy()).cuda(); s.F=torch.from_numpy(M.F.copy()).cuda()
class GpuEnv:
    def __init__(s,M,n,c,seed,sorteia=1):
        s.M=M if isinstance(M,GpuMundos) else GpuMundos(M); s.n,s.c=n,c; z=lambda *a:torch.zeros(*a,device='cuda')
        s.E=torch.zeros(n*SE,dtype=torch.uint8,device='cuda'); s.o=z(n,NOBS); s.pv=z(n,NPRIV); s.r=z(n); s.d=z(n)
        G.g_ini(q(s.M.W),s.M.n,q(s.M.F),q(s.E),n,C.byref(c),C.c_uint32(seed),q(s.o),q(s.pv)); torch.cuda.synchronize(); assert G.g_erro()==0
    def step(s,a): G.g_anda(q(s.M.W),s.M.n,q(s.M.F),q(s.E),s.n,C.byref(s.c),q(a),q(s.o),q(s.pv),q(s.r),q(s.d))
