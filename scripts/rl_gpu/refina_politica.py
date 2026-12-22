"""Refina o ator PPO por busca evolutiva em lotes de arenas independentes.
Treino sem acesso aos mapas de validacao. Preserva a arquitetura e a placa.
Ex.: python scripts/rl_gpu/refina_politica.py --out output/refino assets/rl-melhores/slalom*.pt
"""
import argparse
from pathlib import Path
import time
import torch
from env_line import LineFollowerEnv
from export_ino import export_checkpoint_to_ino


@torch.no_grad()
def refine(path, args):
    c = torch.load(path, map_location="cpu", weights_only=False)
    # Há checkpoints da galeria treinados como ESP32 e reexportados para Nano.
    if path.stem.endswith(("_arduino","_esp32")):
        c["target"] = path.stem.rsplit("_", 1)[1]
    name = c["env_name"]
    p, b, n = args.population, args.batch, args.steps
    device = torch.device("cuda")
    torch.manual_seed(args.seed)
    env = LineFollowerEnv(p*b, device, dt=c["dt"], max_steps=1200, curriculum=False,
                          challenges=c["challenges_cfg"], sensors=c["sensors_cfg"], mode_preset=name)
    assert env.obs_dim == c["obs_dim"] and name in ("line","resgate","labirinto","slalom")
    keys = [f"actor_net.{i}.{k}" for i in (0,2,4) for k in ("weight","bias")]
    center = [c["model_state"][k].to(device) for k in keys]
    print(path, "envs", p*b, flush=True)
    for g in range(args.generations):
        t = time.monotonic()
        # Perturbações nos pesos e nas sensibilidades dos grupos de sensores.
        sigma = 1 - 0.65*g/args.generations
        pop = []
        for j,w in enumerate(center):
            noise = torch.randn((p,*w.shape),device=device) * (.012 if j%2==0 else .025)
            if j == 0:
                gain = torch.randn((p,1,w.shape[1]),device=device)*.055
                for start,end in [(0,8),(8,10),(11,14),(14,16),(16,25),(25,30)]:
                    gain[:,:,start:end] += torch.randn((p,1,1),device=device)*.11
                noise += gain*w
            elif j==4:
                noise += torch.randn((p,1,1),device=device)*.09*w
            noise[0].zero_()
            pop.append(w + sigma*noise)
        obs = env.reset()
        seen = torch.zeros_like(env.obs_cleared)
        cleared = seen.clone()
        stats = torch.zeros((4,p*b),device=device)
        for _ in range(n):
            x = obs.view(p,b,-1)
            for i in (0,2,4):
                x = torch.baddbmm(pop[i+1][:,None,:],x,pop[i].transpose(1,2)).tanh_()
            near = (env.sim.x[:,None]-env.obs_x).square() + (env.sim.y[:,None]-env.obs_y).square()
            new = (near < .45**2) & ~seen & env.env_has_obst[:,None]
            stats[0] += new.sum(1)
            obs,rew,done,info = env.step(x.reshape(-1,2))
            valid = ~done[:,None]
            stats[1] += (env.obs_cleared & ~cleared & valid).sum(1)
            stats[2] += info["off_track"]
            stats[3] += rew
            cleared = (cleared | env.obs_cleared) & valid
            seen = (seen | new) & valid
        visits,passes,deaths,ret = stats.view(4,p,b).mean(2)
        # Maximiza a taxa de passagem com incentivo ao progresso e à sobrevivência.
        pct = 100*passes/visits.clamp_min(.01)
        score = pct + 3*passes - 6*deaths + .025*ret
        best = score.argmax().item()
        elite = score.topk(max(2,p//5)).indices
        print(g, "pct,passes,deaths,ret", [[round(float(v[i]),3) for v in (pct,passes,deaths,ret)] for i in (0,best)],round(time.monotonic()-t,2),flush=True)
        center = [.55*w[best] + .45*w[elite].mean(0) for w in pop]
        c["model_state"].update({k:w.cpu() for k,w in zip(keys,center)})
        c["vmax"] = env.sim.max_speed
        c["refinement"] = dict(source=str(path),seed=args.seed,population=p,batch=b,steps=n,generations=g+1)
        dest = args.out / (path.stem + f"_g{g+1}")
        torch.save(c,dest.with_suffix(".pt"))
        export_checkpoint_to_ino(c,dest.with_suffix(".ino"),target=c["target"])


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths",nargs="+",type=Path)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--seed",type=int,default=741)
    parser.add_argument("--generations",type=int,default=7)
    parser.add_argument("--population",type=int,default=16)
    parser.add_argument("--batch",type=int,default=512)
    parser.add_argument("--steps",type=int,default=480)
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    for path in args.paths:
        refine(path,args)
        torch.cuda.empty_cache()
