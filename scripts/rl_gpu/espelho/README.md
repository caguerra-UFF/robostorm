# Espelho do simulador do site para treino RL (Slalom e Mapa Misto)

O treino antigo do Slalom usava um corredor estreito, e a rede não passava os cones na pista aberta do site. Aqui a física, os sensores, os mapas e as regras de fim são uma cópia do `assets/js/robo-sim.js`, escrita uma vez só (`nucleo.h`, `mundo.h`) e usada no processador e na placa NVIDIA. Tudo é simulação.

**Se mudar a física, os sensores ou os mapas do `robo-sim.js`, repita a conferência abaixo antes de treinar.**

| Arquivo | O que faz |
|---|---|
| `nucleo.h` | robô, motores, IR, ultrassom, giroscópio, regras de fim, entradas da rede e recompensa |
| `mundo.h` | gera as mesmas pistas do site pela semente e mede o caminho livre |
| `cpu.cpp`, `gpu.cu` | as duas versões da biblioteca |
| `esp.py`, `placa.py` | acesso pelo Python |
| `treina.py` | PPO; o ator vai para o `.ino`, o crítico vê o estado verdadeiro e fica fora do robô |
| `lote.py` | o mesmo treino na placa (Colab) |
| `diag.py`, `robusto.py` | medem em pistas novas; largada torta e motores diferentes |
| `export_rumo.py`, `confere_ino.py` | gera o `.ino` e compara a saída dele com a rede |
| `site/par.*` | compara o espelho com o site, corrida a corrida |
| `site/sitio.mjs` | mede um `.ino` na página do site, em relógio controlado |
| `site/um.mjs` | grava uma corrida a 1x pelos cliques do usuário (§1.5) |

## Uso

```bash
g++ -O3 -march=native -ffast-math -fopenmp -shared -fPIC -o libesp.so cpu.cpp        # processador
nvcc -O3 -use_fast_math --shared -Xcompiler -fPIC -o libgpu.so gpu.cu                # placa, opcional
mkdir -p out

# Mapa Misto (rede escolhida): do zero e depois o ajuste com giroscópio e motores desiguais
python treina.py --modo misto --passos 150e6 --cada 60 --p_ini .7 --p_ent .4 --w_lat 3 --gamma .998 --h 64,32 --mundos 3000 --seed 2 --saida out/misto_a.pt
python treina.py --modo misto --passos 80e6 --cada 60 --p_ini .7 --p_ent .4 --w_lat 3 --gamma .998 --h 64,32 --mundos 3000 --seed 11 --giro 1 --lr 3e-4 --ini out/misto_a.pt --saida out/misto.pt

# Slalom: a primeira rede é a das pistas com chegada; a segunda parte dela e aprende também o Slalom infinito. --mem 6 liga a memória
python treina.py --modo slalom --passos 300e6 --cada 60 --deriva 1 --giro 1 --gamma .998 --raio 50 --h 64,32 --mundos 10000 --mem 6 --seed 31 --saida out/slalom_a.pt
python treina.py --modo slalomtudo --passos 200e6 --cada 60 --deriva 1 --giro 1 --gamma .998 --raio 50 --h 64,32 --mundos 10000 --mem 6 --seed 51 --lr 4e-4 --ini out/slalom_a.pt --saida out/slalom.pt

python robusto.py out/misto.pt 9
python export_rumo.py out/misto.pt misto.ino misto
python confere_ino.py out/misto.pt misto.ino 9
CHROME=/caminho/do/chrome node site/sitio.mjs ../../.. saida.json 60 3001-3090 mx-inf misto.ino
```

Mapas no `diag.py` e no `robusto.py`: 0 Cones Clássico, 1 Chicane, 2 Paredes, 3 Escorregadia, 4 Aleatório, 5 e 6 os mesmos com obstáculo e gargalo, 7 e 8 Slalom infinito sem e com gargalo, 9 Mapa Misto. No `sitio.mjs`, o `+` no fim do mapa liga obstáculo e gargalo, como o botão → R1 faz.

## Conferência com o site

`node site/par.mjs <pasta do site>` e `python site/par.py`. Em 25/12/2026, em 108 pistas (9 tipos, 12 sementes): obstáculos e pontos iguais, e trajetos com até 2 px (0,9 cm) de diferença.

## Entradas da rede (40)

8 IR, último comando, erro da linha, 3 ultrassons com histórico e média, rumo desde a largada, desvio lateral e avanço estimados, tempo sem linha, piso escuro, tempo parado e o rastro das últimas marcas. O rumo vem do giroscópio MPU-6050 (`--giro 1`); o deslocamento vem dos comandos dos motores. Nenhuma posição do simulador entra na rede. Com `--mem N`, a rede ganha N saídas extras que voltam como entradas na volta seguinte: é a memória do Slalom.
