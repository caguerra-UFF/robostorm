# RL GPU — Superação de Obstáculos (Invariantes e Decisões)

Este documento registra as correções aplicadas para resolver a estagnação do treino RL GPU em obstáculos (taxa de superação subiu de **16,6% → 92,9%** e mortes em obstáculos caíram de **97,9% → 16,0%** em avaliação determinística de 30 s com `ESP32 [32,16]`).

> **Regra permanente:** toda mudança em `scripts/rl_gpu/` (ou no simulador/IA que afete treino) deve ser registrada, na mesma sessão,
> em [RELATORIO-MESTRE.md](RELATORIO-MESTRE.md) (antes → depois em %, FPS, régua de medição) e em
> [metricas/mudancas.csv](metricas/mudancas.csv) e [metricas/experimentos-rl-gpu.csv](metricas/experimentos-rl-gpu.csv). Placar atual: labirinto ~81% e slalom ~90% (seção 6 do relatório mestre).

**NÃO reverter nenhum dos itens abaixo** em refatorações ou revisões futuras:

---

## 1. Problema raiz identificado
Durante o contorno de um bloco na pista, o robô perdia todas as referências sensoriais:
- Ao sair da faixa preta, os **8 sensores IR** iam para `0`.
- Ao ficar paralelo ao bloco, os **3 ultrassons frontais (`±25°`)** também iam para `0`.
- Sem memória na MLP, a rede esquecia para qual lado havia desviado e quanto havia girado, não conseguindo desfazer o ângulo para retornar à linha.
- O bônus antigo premiava apenas passar ao lado do bloco (`clear_bonus = 4.0`), mesmo que o robô saísse da pista em seguida.
- O horizonte padrão (`rollout_len = 32`, `gamma = 0.99`) era curto demais para atribuir crédito entre o desvio e o retorno à faixa.

---

## 2. Invariantes obrigatórios (não desfazer)

Antes de promover um treino ou considerar uma correção verificada, aplicar a **validação obrigatória no navegador** do [§1.5 do relatório mestre](RELATORIO-MESTRE.md). Executar o fluxo do usuário e revisar as imagens da corrida inteira, inclusive falhas. Distinguir superação de blocos na GPU, retomada após desvio e conclusão de percurso no site. Ver [comandos de coleta](../scripts/rl_gpu/README.md).

### A. Memória de desvio (`obs_dim = 11 + 5 = 16` com ultrassom)
- **`scripts/rl_gpu/env_line.py`**:
  - `detour_yaw`: ângulo integrado (`omega * dt`, limitado a `[-pi, pi]`) enquanto o robô está fora da linha (`eff_max <= 0.25`); zera ao reencontrar a linha. Normalizado por `0.5 * pi`.
  - `off_line_time`: tempo acumulado fora da linha (`[0, 2.0]` s); zera ao reencontrar a linha. Normalizado por `1.5`.
- **`scripts/rl_gpu/export_ino.py`**:
  - Mantém exatamente as mesmas variáveis (`detourYaw`, `offLineTime`) e normalização no código C++ `.ino` gerado, garantindo paridade 1:1 entre o treino GPU e o simulador/placa física.

### B. Leque ultrassônico 124° (`±50°`, cone `±12°`)
- **`scripts/rl_gpu/env_line.py`**: `us_angles = [+50°, 0°, -50°]` e `us_cone_offsets = [-12°, 0°, +12°]` para manter o obstáculo visível na lateral durante o contorno.
- **`scripts/rl_gpu/export_ino.py`**: pinagem e comentários `ECHO_E (+50 deg)`, `ECHO_C (0 deg)`, `ECHO_D (-50 deg)`.

### C. Recompensa de retorno à linha (`reacquire_bonus`)
- **`scripts/rl_gpu/env_line.py`**:
  - `clear_bonus = 2.5` ao passar o bloco, marcando `awaiting_reacquire = True`.
  - `reacquire_bonus = 6.0` ao voltar a enxergar a linha (`eff_max > 0.35` e `bar_center_dist < 0.06`).
  - `return_prog`: shaping positivo enquanto `awaiting_reacquire` reduzindo `robot_line_dist`.
  - **Regra permanente do projeto:** nunca facilitar o mapa, tamanho/quantidade/posição de obstáculos ou penalidades de colisão/saída de pista.

### D. Hiperparâmetros PPO para obstáculos e performance
- **`scripts/rl_gpu/dashboard.py`**: quando `obst`, `beco` ou `slalom` está ativo, `train_ppo` usa por padrão `rollout_len = 64`, `gamma = 0.995` e `ent_coef = 0.01` (sem alterar o padrão `32 / 0.99 / 0.005` quando não há obstáculos).
- **`scripts/rl_gpu/ppo.py` e `sim_core.py`**: manter `CUDAGraph` (`cuda_graph=True`), `Normal(..., validate_args=False)`, fila vetorizada de pistas em `env_line.py` e reset parcial por índices (`reset_indices`), que não alteram a matemática do PPO e aceleram o treino em ~2,4× na RTX 3060.

### E. Memória temporal (pilha de quadros) no slalom/labirinto (`obs_dim = 11 + 5 + 9 = 25`)
- **`scripts/rl_gpu/env_line.py`** (`us_memory=True`, padrão): além dos 3 ultrassons atuais, a rede recebe
  o giro estimado pelos comandos (`0,80·(uR−uL)·0,90/0,153`, igual ao `.ino`; o robô real não tem giroscópio),
  o equilíbrio `usE − usD` e os 3 ultrassons de **3, 6 e 9 passos atrás** (75/150/225 ms com `dt = 25 ms`).
  `us_memory=False` volta à observação antiga de 16 entradas (só para comparação).
- **`scripts/rl_gpu/export_ino.py`**: `usHist[30]` em vetor simples (o transpilador do simulador não aceita matriz 2D);
  as leituras atrasadas são `usHist[9..11]`, `[18..20]`, `[27..29]`. O modo é detectado pelo `obs_dim` do checkpoint
  (checkpoints antigos de 16 entradas continuam exportando certo).
- **`LOOP_MS` = `dt` do treino** (25 ms): antes o `.ino` usava 10/20 ms, o que encurtava o histórico e o giro integrado na placa.
- Medido (ESP32 [32,16], avaliação determinística de 30 s, 60M passos):
  - slalom, 3 sementes: com memória 54,3 / 53,5 / 53,7% superados × 41,8 / 42,1 / 43,5% sem
    (média 53,8% × 42,5%); episódios encerrados por morte ≈ 11.400–11.550 × 22.400–25.800 (cerca de metade);
  - labirinto, semente 1: 47,4% × 51,7% (empate dentro da variação).
  - Com 20M passos a diferença ainda não aparece.
  - **Atenção:** esses percentuais foram medidos antes da correção F (contavam blocos "superados" pela contramão).

### F. Brecha da contramão (corrigida — não reverter)
- **Diagnóstico** (`slalom`/`labirinto`): aos 6 s, 90–93% dos robôs vivos andavam no sentido contrário da pista.
  O bônus de bloco superado (+6) era pago a quem estivesse a < 45 cm e "do lado de lá" do bloco, o que também vale para quem chega pela contramão;
  e o `on_line_bonus` valia nos dois sentidos. A rede aprendeu a dar meia-volta e colher bônus.
- **Correção em `scripts/rl_gpu/env_line.py`**:
  - `obs_approached`: o bloco só conta como superado se o robô esteve antes dele (`dot_along < -0,04` a < 60 cm);
  - `on_line_bonus` só com `v_along > 0,02` (andando para frente);
  - contramão (`|rumo − pista| > 110°`) por mais de 1 s encerra o episódio como falha (`wrong_way_steps`), como numa prova real.
- **Medição honesta** (avaliação de 30 s, 60M passos, ESP32 [32,16], 2 sementes):
  - slalom: campeões antigos 26,4% (sem memória) / 33,3% (com memória) → treinados após a correção **42,5% / 42,0%**;
  - labirinto: antigos ≈ 20% → após a correção 22,0% / 21,2% ([64,32]: 23,5% / 23,0%).
- **Ainda em aberto (labirinto):** 63% das mortes continuam sendo meia-volta (agora punida). A folga para passar ao lado
  do bloco existe (mediana 10,7 cm para o centro do robô; só 6% dos blocos com < 5 cm), então é comportamento, não mapa impossível.
- (A memória longa, descartada neste ponto, voltou a ser testada depois das correções G e H e foi adotada — ver I.)

### G. Ultrassom fiel às paredes do corredor (corrigido — não reverter)
- **Problema:** as paredes eram montadas só com os pontos da pista de −2 a +14 em relação ao robô (~6 cm atrás a ~42 cm à frente).
  Comparado a um ultrassom "verdade" (marcha do raio contra o corredor inteiro), o simulado errava ~10 cm olhando para frente
  e 14–21 cm virado para trás; 40–49% das leituras viradas viam > 10 cm mais longe que o real (parede inexistente atrás),
  e nas curvas fechadas havia paredes fantasmas e paredes faltando.
- **Correção em `scripts/rl_gpu/env_line.py`:** campo de distância ao eixo da pista (grade 5 × 5 m, 2,5 cm, `float16`),
  calculado uma vez por pista do pool (`_distance_field`, scatter-min só até 44 cm do eixo, 1 a cada 2 pontos);
  o raio do ultrassom marcha de 3 em 3 cm (`_df_sample`, bilinear) e interpola o cruzamento `distância > corr_half_w`
  (mesmo critério da colisão com a parede). Erro vs. verdade: < 1 cm nos dois sentidos.
- Custo: ~12% mais lento que o sensor antigo (191k × 217k passos/s nos primeiros 15M).
- Resultado (60M, ESP32 [32,16], 2 sementes): labirinto 22% → **38,7%**; slalom 42% → **55%**.

### H. Punição por eco central próximo desligada no slalom/labirinto (não reverter sem medir)
- `center_pen` valia ~0,9 por passo com o bloco a ~20 cm (≈ 4× a recompensa de avançar) e some ao dar meia-volta:
  ensinava o robô a fugir do bloco ("freezing robot problem"). Agora `center_pen_scale = 0` quando `line_free_mode`
  (os demais modos continuam com 1,0).
- Resultado (60M, ESP32 [32,16]): labirinto 41,6% / 35,8% → **77,5% / 74,3%**; slalom 54,2% / 55,9% → **82,4% / 86,6%**
  (×0,3 dava 50,2% / 68,7%). Mortes no labirinto caíram de ~32 mil para ~7,6 mil por avaliação; aos 6 s só ~4% dos robôs
  estão virados (antes 90%).

### I. Memória longa no slalom/labirinto (padrão; `obs_dim = 30`)
- **`scripts/rl_gpu/env_line.py`** (`long_memory=True`, padrão): além da memória curta (E), a rede recebe o giro acumulado
  com esquecimento (τ 1 s e 3 s, estimado pelos comandos, como o `.ino` — o robô não tem giroscópio) e a média lenta
  (τ 0,5 s) dos 3 ultrassons. Diz para que lado o robô já virou.
- **`scripts/rl_gpu/export_ino.py`**: detecta `obs_dim = 30` e gera `yawF1`, `yawF3`, `usEma[3]`. A primeira volta do
  `loop()` não entra no histórico nem na média (`primeiraVolta`), exatamente como no treino.
- Medido (60M, 2 sementes, após G e H): labirinto 75,9% → **80,6%** (80,0 / 81,1); slalom 84,5% → **90,3%** (90,3 / 90,3).
  Com [64,32] por cima: 81,6% / 91,0% (ganho de ~1 ponto; a [64,32] sozinha deu 80,4 / 67,6 e 88,4 / 88,4).
  Sem memória temporal nenhuma (mesma semente 1): 43,8% / 55,6% → memória longa 80,0% / 90,3% (**+36,2 / +34,7 p.p.**).
- Arduino UNO, rede padrão [20,12] (898 parâmetros) com memória longa: labirinto **80,4%**, slalom **90,4%** (1 semente) —
  igual ao ESP32 [32,16].
- Mortes restantes (labirinto): parede durante/logo após o desvio ~50%, raspão no bloco ~27%, contramão ~10%.
- Testado: 2 ultrassons laterais extras (±90°, cópia isolada, sem exportação): labirinto 82,2% / 82,2%, slalom 90,7% / 91,6%
  (+1 a +2 pontos). Não compensa a fiação extra nem o tempo de 5 leituras no UNO; a cegueira lateral não é o gargalo.

### J. Equivalência modelo × `.ino` (verificada)
- O `.ino` exportado foi compilado em C++ no PC (clang) com funções do Arduino simuladas, recebendo as mesmas leituras
  de IR e ultrassom de um episódio do simulador; as ações foram comparadas com as da rede no PyTorch.
- Resultado: diferença máxima **0,003** em 1.200 passos (30 s), ESP32 e Arduino, memória curta e longa — vem só do
  arredondamento de 1 µs do `pulseIn`. Os 8 `.ino` gerados passam no transpilador do simulador do site.
- Ferramenta permanente: `python scripts/rl_gpu/verifica_ino.py --ckpt X.pt` (precisa de clang++ ou g++). Depois de cada
  volta o `.ino` recebe a ação do modelo como ação anterior; sem isso, a diferença de 0,003 volta como entrada e, num
  ponto de decisão (escolher o lado do desvio), pode crescer em cascata — não é erro de exportação.

### K. Testado e descartado (após G e H)
- Bônus de entropia decrescente (0,01 → 0,001): a entropia caiu, mas sem ganho (72,8% / 86,9% com 1 semente).
- Normalização da recompensa pelo desvio do retorno (Engstrom et al.): 77,2% / 83,6% (igual à base); junto com a
  entropia decrescente, 74,3% / 80,8%.
- 120M passos (memória curta): labirinto 64,2%, slalom 88,3% — não melhorou; a entropia sobe durante o treino.
- Punição de batida/saída ×2 e ×3 (memória longa): 81,3% / 89,9% e 68,0% / 90,8% — sem ganho.
- Treino sem currículo: 81,9% / 90,8% — igual.

### M. Quantidade de treino (importante para o dashboard)
- Memória longa, [32,16], semente 1:

  | robôs paralelos | passos | labirinto | slalom | tempo |
  |---|---|---|---|---|
  | 2.048 (padrão do dashboard) | 6M (padrão do dashboard) | 45,0% | 60,2% | ~1 min |
  | 2.048 | 60M | 79,5% | 90,3% | ~10 min |
  | 4.096 | 60M | 80,0% | 90,3% | ~5 min |
  | 8.192 | 60M | 81,0% | 91,1% | ~3 min |

- O que pesa é o número de passos: com o padrão de 6M o robô supera metade dos blocos. Para slalom/labirinto use
  ≥ 60M passos; 8.192 robôs dá o mesmo resultado 1,75× mais rápido (~342k passos/s na RTX 3060).

### L. Observações de hardware (não implementadas)
- O `.ino` dispara o gatilho compartilhado 3 vezes por volta (uma por sensor); cada disparo faz os 3 HC-SR04 emitirem.
  Ler as 3 bordas de eco de um único disparo seria mais rápido e evitaria eco do disparo anterior, mas o simulador do
  site só simula o ultrassom via `pulseIn` — por isso não foi mudado.
- Tempo de volta estimado no Arduino UNO com [20,12]: ~10–12 ms de rede + ~6 ms de ultrassom (até ~16 ms sem eco);
  cabe em 25 ms na maior parte do tempo. A [64,32] é só para ESP32.
- Não há dado confiável do ângulo máximo de eco do HC-SR04 numa parede lisa (fontes citam só o feixe de 15°):
  vale medir na bancada os sensores a ±50° contra a parede real.

### N. Modos linha e resgate (sem regressão)
- As correções F (contramão encerra o episódio; bônus de linha só andando para frente; bloco só conta se o robô esteve
  antes dele) valem para todos os modos. Comparado com o código anterior (20M, 2 sementes, avaliados com as regras novas):
  resgate 77,5 / 78,3% × 80,0 / 78,4% de blocos superados; linha 2.287 / 2.203 × 2.179 / 2.303 mortes — empate.
- O seguidor de linha antigo, medido com as regras dele, tinha ~1.080 mortes; com a regra da contramão, ~2.180:
  ele também andava para trás às vezes.


---

## Relatório de evolução
Toda mudança em `scripts/rl_gpu/` deve ser registrada, com ganho/perda em %, em [RELATORIO-MESTRE.md](RELATORIO-MESTRE.md) (regra permanente do projeto).

## O. Giro no desvio estimado pelos comandos (2026-12-19 10:40) — NÃO DESFAZER
`detour_yaw` (segue-linha/resgate com ultrassom) usa `0,80·(u_dir − u_esq)·(v_max/0,153)` dos comandos, igual ao `.ino`. Antes usava o giro verdadeiro do
simulador (o robô real não tem giroscópio) e o `.ino` divergia da rede em até 0,40. Antes de publicar qualquer modelo com ultrassom: `verifica_ino.py`.

