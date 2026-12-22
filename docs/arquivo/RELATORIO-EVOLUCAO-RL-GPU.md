# Relatório de Evolução — RL GPU (RoboStorm)

> **Documento vivo.** Base para relatório técnico e vídeo. Regra permanente: **toda mudança em `scripts/rl_gpu/` (ambiente, recompensa, sensores, rede, PPO, exportação `.ino`, dashboard) deve gerar uma nova entrada neste arquivo, com antes/depois em %** (ver [Regra de manutenção](#regra-de-manutenção) e o modelo de entrada no final).
>
> Invariantes técnicos (o que NÃO pode ser desfeito): [RL-GPU-OBSTACULOS.md](RL-GPU-OBSTACULOS.md).
> Dados brutos de todos os treinos desta fase (87 linhas, abrir no Excel): [dados-experimentos-rl-gpu.csv](dados-experimentos-rl-gpu.csv).
> **Resumo para o vídeo:** no labirinto, de ~20% para ~81% de blocos superados; no slalom, de ~33% para ~90% — ver §7.

## 0. Condições de medição (leia antes de comparar números)

| Item | Valor |
| :--- | :--- |
| GPU / software | NVIDIA GeForce RTX 3060 · PyTorch 2.6.0+cu124 · CUDA 12.4 |
| Algoritmo | PPO próprio ([ppo.py](../scripts/rl_gpu/ppo.py)), `2048` robôs em paralelo, `seed=42` |
| Rede padrão | ESP32 ator `[32,16]` (1.106 parâmetros), crítico `[64,64]` · Arduino ator `[20,12]` (~518 parâmetros) |
| Avaliação | Determinística (`act_deterministic`), 4096 robôs, 30 s por episódio ([eval_obst.py](../scripts/rl_gpu/eval_obst.py)); sumô 15 s, futebol 20 s, 2048 robôs |
| Regra do projeto | **Nunca facilitar mapa, obstáculos, corredores, adversário ou penalidades de colisão.** Todas as melhorias abaixo são de percepção, memória, recompensa e velocidade. |

**Duas réguas de medição (importante para comparar):**
- **Régua antiga** (até o dia 18/12/2026): o avaliador contava um bloco como "superado" mesmo se o robô o ultrapassasse
  **andando na contramão**, e o treino pagava o mesmo bônus. Todos os números das seções 2 e 3 e a primeira parte da seção 7
  foram medidos assim. Eles servem para comparar versões entre si, **não** como taxa real de superação.
- **Régua honesta** (a partir da mudança F, §7): o bloco só conta se o robô chegou a ele no sentido da pista, e mais de 1 s
  na contramão encerra o episódio. Quando necessário, os checkpoints antigos foram **reavaliados** com a régua nova.
- A régua antiga **não foi refeita** para `line` com obstáculos (92,9%), `resgate` e `soccer`; ver a nota de regressão no §7.

**Condições da fase 2 (seção 7):** 4096 robôs em paralelo (8192 onde indicado), avaliação de 30 s com 4096 robôs, `seed=123`
na avaliação, sementes de treino 1, 2 e 3, 20M/60M/120M passos, recompensas e mapas como descritos em cada linha.

**Limitações honestas:**
- Na fase 1 (seções 2 e 3) cada número é **1 treino com 1 semente**; na fase 2 (seção 7) há 2 ou 3 sementes quando indicado.
  Diferenças de ~±3 p.p. podem ser ruído (a variação entre sementes medida foi de ~1 a 5 p.p., mais no labirinto).
- Alguns testes mudaram **mais de uma coisa ao mesmo tempo** (ex.: 10M → 20M passos junto com ajuste de recompensa); isso está marcado como *confundido*.
- "Superados" = obstáculos passados ÷ obstáculos encontrados. "Mortes no obstáculo" = fim de episódio por saída de pista/colisão a < 20 cm de um obstáculo.
- `best_ret`/`eval_ret` **não são comparáveis entre versões** quando a recompensa mudou.

---

## 1. Velocidade de treino (zero impacto na matemática do PPO)

Teste: modo `line`, 2048 robôs, 2.031.616 passos, `seed=42`.

| # | Mudança | FPS | Tempo p/ 2M | GPU média / pico | Δ FPS vs. base | Retorno |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: |
| 0 | **Linha de base** | 155.487 | 14,157 s | 34,2% / 42% | — | 71,3 |
| 1 | Grupo 1: sem `.item()`/`torch.any` no meio do loop, reset por índices, cache de `_alpha/_vmax`, snapshots a cada 0,25 s, Adam fused | 180.765 | 12,316 s | 32,5% / 40% | **+16,3%** | 95,4 |
| 2 | + `CUDAGraph` no PPO (`Adam capturable`), `Normal(validate_args=False)`, fila vetorizada de pistas | **380.123** | **6,403 s** | 40,7% / 64% | **+144,5%** (2,44×) | 82,0 (melhor 97,7) |

Outros modos (mesmas otimizações):

| Modo | FPS antes | FPS depois | Δ |
| :--- | :---: | :---: | :---: |
| `resgate` | 144.855 | 215.268 | +48,6% |
| `sumo` (self-play) | 167.150 | 236.024 | +41,2% |
| `soccer` | 203.045 | 301.046 | +48,3% |

Perfil por atualização do PPO (antes do CUDAGraph): PPO 189,3 ms (51,8% do tempo) · ambiente 145,2 ms (39,7%) · política 29,0 ms (7,9%) · GAE 1,9 ms (0,5%).
- `validate_args=False` sozinho: 189,3 → 156,9 ms/upd (**−17,1%**).
- `CUDAGraph`: 189,3 → 42,9 ms/upd (**−77,3%**).
- Passo isolado do ambiente: 464.237 FPS (4,41 ms/passo).

**Por que a GPU não passa de ~40–65%:** a rede tem ~1.100 parâmetros; cada multiplicação de matriz termina em microssegundos e o gargalo é o despacho Python→CUDA, não a computação.

**Teste de regressão (CUDAGraph):** ligado = 60,3% superados / 249.136 FPS · desligado = 65,0% / 165.464 FPS. Diferença −4,7 p.p. (dentro do ruído de 1 semente) com **+50,6% de FPS** → mantido.

**Botão "Treinar GPU" do navegador:** chama o mesmo `train_ppo` do servidor Python; diferença de velocidade pequena (só envio de snapshots/`.ino` ao vivo).

---

## 2. Modo `line` com obstáculos (6M passos, ESP32 `[32,16]`, salvo indicação)

Ponto de partida: checkpoint do dashboard — **16,6% superados, 97,9% das mortes no obstáculo, 125 timeouts, retorno −13,7**.

| # | Mudança | Superados | Mortes no obstáculo | Timeouts | Retorno eval | Δ superados |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: |
| 0 | Checkpoint do usuário | 16,6% | 97,9% | 125 | −13,7 | — |
| 1 | Treino novo, config antiga (`rollout 32`, γ 0,99, ent 0,005) | 60,3% | 31,4% | 18 | 33,3 | +43,7 p.p. |
| 2 | Horizonte maior (`rollout 64`, γ 0,995) | 70,2% | 36,2% | 36 | 44,9 | +9,9 p.p. vs 1 |
| 3 | Mais exploração (ent 0,01) | 63,9% | 31,9% | 37 | 37,1 | +3,6 p.p. vs 1 |
| 4 | Horizonte + exploração | 70,4% | 24,9% | 23 | 40,6 | +10,1 p.p. vs 1 |
| 5 | Idem, 20M passos | 73,9% | 29,8% | 51 | 47,5 | +3,5 p.p. vs 4 (platô) |
| 6 | **v3**: memória de desvio + leque 124° + bônus de retorno à linha (6M) | 79,5% | 31,1% | 52 | 35,2 | +9,1 p.p. vs 4 |
| 7 | **v3, 20M passos** | **92,9%** | **16,0%** | **709** | **98,3** | **+19,0 p.p. vs 5** · **+76,3 p.p. vs checkpoint** |

**Decomposição das mortes** (por que o v3 funciona):

| Causa | 20M v2 (sem memória) | 6M v3 |
| :--- | :---: | :---: |
| Colisão direta no bloco | 29,7% | 31,0% |
| Saiu da pista **durante** o desvio | **31,4%** | **7,0%** (−24,4 p.p.) |
| Saiu **depois** do bloco (não voltou) | 23,8% | 28,0% |
| Outras saídas | 14,8% | 33,3% |
| Completou 30 s | 0,3% | 0,2% |

**Causa raiz:** ao contornar o bloco os 8 IR zeram e os ultrassons ±25° perdem o bloco; a MLP não tem memória e esquece para que lado desviou. **Correção:** `detourYaw` + `offLineTime` (obs_dim 14→16), leque ultrassônico ±50° com cone ±12°, `reacquire_bonus +6,0` ao reencontrar a linha, `clear_bonus` 4,0→2,5 (para o retorno valer mais que só passar ao lado). Exportado 1:1 no `.ino` (`detourYaw`, `offLineTime`).

**Nota:** a mudança 7 (92,9%) usou 20M passos; o ganho de 6M→20M no v3 (79,5%→92,9%, +13,4 p.p.) é, ao contrário do v2, grande — a memória destravou a aprendizagem longa.

---

## 3. Outros modos

### 3.1 `resgate` (10M, rollout 64)
83,9% superados · 25,0% mortes no obstáculo · 284 timeouts · retorno 57,7 · 151.092 FPS. Herdou as correções do `line` (obs_dim 16). Não reotimizado.

### 3.2 `sumo` (self-play)

| # | Mudança | Resultado | Observação |
| :-: | :--- | :--- | :--- |
| 0 | Original (10M) | vitórias 0% · derrotas 1,4% · retorno 70,1 | **Reward hacking:** `+0,08·contato + 0,04·facing` = +0,12/passo ≈ +72 por episódio > +10 da vitória → robô fica abraçado ao rival |
| 1 | Recompensa: vitória/derrota ±25, remove farm de contato/facing, −0,025/passo | treino 3,2% vitórias · vs script 0,6% / 0,0% / **99,4% empate** | Reward hacking removido; sobrou deadlock físico |
| 2 | Física de colisão: empurrão 0,45→0,85, deflexão angular em impacto lateral, amortecimento de quem perde (simétrico) | treino 15,3% / 10,7% · **vs script 99,3% vitórias · 0,2% derrotas · 0,5% empate** (n=9.526) · 289.883 FPS | **+98,7 p.p.** de vitórias vs. o passo 1 |

### 3.2.1 `soccer`

| # | Mudança | Gols | Sofridos | Empate | Observação |
| :-: | :--- | :---: | :---: | :---: | :--- |
| 0 | Original (10M) | — | 43,7% | — | retorno 5,9 |
| 1 | Horizonte longo + toque só "atrás da bola" + penalidade de chute para trás + gol ±25/−20 | 0,9% | 55,9% | 43,2% | Ultrassom misturava `min(parede, rival, bola)`: parede mascarava a bola |
| 2 | **Separação do eco da bola** (ultrassom baixo 4 cm × alto 9 cm, bola = `dLow < dHigh − 2 cm`) + leque ±40° | **25,0%** | 27,4% | 47,6% | **+24,1 p.p.** de gols |
| 3 | + shaping de progresso (`min −0,06, max 0,06 × 14`), −0,015/passo, 20M passos, `.ino` baixo+alto sincronizado | **26,4%** | **19,9%** | 53,7% | `INO_OK` 296 linhas. *Confundido: 10M→20M + shaping* |

### 3.3 `slalom` e `labirinto` (sem faixa preta — `line_free_mode`)

| # | Mudança | slalom: superados / mortes / timeouts | labirinto: superados / mortes / timeouts | Obs. |
| :-: | :--- | :---: | :---: | :--- |
| 0 | Base 10M (labirinto rollout 32) | 47,3% / 1,6%* / 0 | 22,7% / 89,1% / 59 | *slalom: 0 timeouts e 1,6% de mortes no obstáculo = anda no escuro e sai do limite virtual; número enganoso |
| 1 | Horizonte maior (labirinto) | — | 16,4% / 87,2% / 59 | **−6,3 p.p. (piorou)** |
| 2 | Paredes contínuas no slalom (mapa **mais difícil**) | 21,3% / 91,8% / 53 | — | **Reinício de baseline:** o mapa mudou (−26,0 p.p. vs linha 0) |
| 3 | `side_wall_pen` (penalidade de proximidade lateral) | 23,8% / 92,4% / 53 | 18,3% / 86,4% / 66 | +2,5 p.p. / +1,9 p.p. (ruído) |
| 4 | **Raycast real nas paredes curvas** do corredor (antes: tubo reto, lia "livre" até bater na curva) | 44,8% / 83,1% / 96 | 28,9% / 83,3% / 162 | **+21,0 p.p. / +10,6 p.p.** vs passo 3 |
| 5 | **v5** (20M): zera ruído `detour` em modo sem linha, suprime bônus "na linha" com bloco à frente, `center_pen` a partir de 0,18, `clear_bonus` 6,0 | **57,5% / 46,3% / 289** | **44,9% / 53,8% / 93** | +12,7 / +16,0 p.p. *Confundido: 10M→20M* |
| 6 | Teste 5× ultrassom (±32° + laterais ±75°) | 48,5% / 77,1% / 169 | 37,3% / 77,4% / 37 | **−9,0 / −7,6 p.p. e −64% FPS** → **revertido** |
| 7 | Teste `center_pen` 0,12 (rede 32,16) | 55,8% / 46,9% / 213 | 37,0% / 68,1% / 111 | **−1,7 / −7,9 p.p.** → **revertido para 0,18** |
| 8 | Teste rede 10× maior `[128,64]` (10.562 params) @0,12 | 57,1% / 46,8% / 285 | 40,4% / 65,5% / 76 | **+1,3 / +3,4 p.p.** vs `[32,16]` mesmo teste |

**Conclusão dos testes de capacidade:** multiplicar a rede por 9,5× rende só +1,3 a +3,4 p.p. e custa 29–50% de FPS. **O gargalo não é o tamanho da rede nem a placa** (ESP32 comum já comporta `[128,64]` em ~42 KB); é **informação sensorial instantânea e falta de memória temporal**.

---

## 4. Situação consolidada (melhor versão mantida no repositório)

| Modo | Métrica principal | Passos | Estado |
| :--- | :--- | :---: | :--- |
| `sumo` | 99,3% vitórias vs. script | 10M | Resolvido |
| `line` + obstáculos | 92,9% superados | 20M | Resolvido |
| `resgate` | 83,9% superados | 10M | Bom |
| `slalom` | **90,3%** superados (régua honesta; 90,4% no Arduino [20,12]) | 60M | Resolvido (§7) |
| `labirinto` | **80,6%** superados (régua honesta; 80,4% no Arduino [20,12]) | 60M | Bom (§7) |
| `soccer` | 26,4% gols / 19,9% sofridos | 20M | Em andamento |

---

## 5. Pendências

1. ~~Memória temporal por empilhamento de quadros: medir~~ **Medida** (20M e 60M, §7 etapa E): com 20M passos não há diferença
   visível; com 60M a memória ajuda no slalom (+11 p.p. na régua antiga) e empata no labirinto. Os valores da tabela do
   modelo antigo (v5 → v6) ficam assim:

| Modo | v5 (sem memória, 20M, 2048 robôs) | v6 (com empilhamento, 20M, 4096 robôs, 2 sementes) | Δ |
| :--- | :---: | :---: | :---: |
| `slalom` superados | 57,5% | 49,3% / 51,6% | **não melhorou** (régua e robôs diferentes; ver §0) |
| `labirinto` superados | 44,9% | 38,5% / 33,3% | idem |

   (O v5 foi medido com 2048 robôs e outra régua; a comparação **justa** é a da §7, mesma régua e mesma semente.)
2. `soccer` e `sumo`: espelhar no simulador JS (`robo-sim.js`) os ângulos/sensores usados no treino.
3. **Dashboard:** o padrão (6M passos, 2048 robôs) dá só 45% no labirinto e 60% no slalom; a melhor configuração medida é
   60M passos com 8192 robôs (§7, etapa M). Ainda não foi alterado — decisão do usuário.
4. Medir na bancada o ângulo máximo de eco do HC-SR04 numa parede lisa (sensores laterais a ±50°).
5. Não testado: rede recorrente (GRU); `soccer` e `sumo` com as correções de contramão/memória.
6. **Nada disto está versionado:** `scripts/rl_gpu/` e `docs/` aparecem como não rastreados no git (`??`). Fazer commit só com pedido explícito.

---

## 6. Lições para o relatório/vídeo

1. **Diagnosticar antes de ajustar:** a "mortalidade em obstáculo" parecia problema de treino; era falta de memória (decomposição das mortes mostrou 55% *depois* de começar o desvio).
2. **Recompensa pode ser explorada:** o sumô "aprendeu" a abraçar o rival porque isso pagava mais do que vencer.
3. **Sensor errado vale mais que rede maior:** misturar parede+bola num só eco zerou os gols; separar (baixo/alto) deu +24 p.p. sem trocar de rede.
4. **Mais parâmetros ≠ melhor:** 9,5× parâmetros → +1 a +3 p.p.
5. **Otimização de engenharia rende como pesquisa:** 2,44× mais rápido com matemática idêntica.
6. **Testar e reverter:** 5× ultrassom e `center_pen` 0,12 pareciam boas ideias e pioraram (−8 a −9 p.p.); foram revertidos e registrados.

---

## 7. Fase 2 — `slalom` e `labirinto`: de ~20–33% para ~81–90% (régua honesta)

**Placar geral** (60M passos, ESP32 `[32,16]` salvo indicação, avaliação de 30 s, média das sementes; "superados" = blocos passados ÷ blocos encontrados):

| Etapa | O que mudou | Labirinto | Δ p.p. | Slalom | Δ p.p. |
| :-: | :--- | :---: | :---: | :---: | :---: |
| 0 | Campeões antigos (memória curta), **reavaliados na régua honesta** | 20,2% | — | 33,3% | — |
| F | Contramão deixa de render bônus e encerra o episódio | 21,6% | +1,4 | 42,3% | +8,9 |
| G | Ultrassom fiel às paredes do corredor | 38,7% | **+17,1** | 55,1% | **+12,8** |
| H | Desliga a punição por eco central próximo | 75,9% | **+37,2** | 84,5% | **+29,5** |
| I | Memória longa (`obs_dim` 25 → 30) | **80,6%** | +4,7 | **90,3%** | +5,8 |
| | **Acumulado** | **×4,0** | **+60,4** | **×2,7** | **+57,0** |

Cada linha foi medida com 2 sementes (1 e 2) sobre o ponto anterior; detalhes e brutos em [dados-experimentos-rl-gpu.csv](dados-experimentos-rl-gpu.csv).
O mapa, os blocos, os corredores e as punições de colisão **não foram alterados** em nenhuma etapa (regra permanente).

### Etapa E — Memória temporal curta (pilha de quadros) — régua antiga
`obs_dim` 16 → 25 (parâmetros do ator 1.106 → 1.394, **+26%**): ultrassom de 3, 6 e 9 passos atrás (75/150/225 ms) + giro estimado pelos comandos + equilíbrio E−D.
Velocidade de treino igual (~450 mil passos/s).

| Teste | Sem memória | Com memória | Δ |
| :--- | :---: | :---: | :---: |
| slalom 20M, 2 sementes | 50,2 / 44,3% | 49,3 / 51,6% | +3,2 p.p. (ruído) |
| labirinto 20M, 2 sementes | 31,8 / 32,1% | 38,5 / 33,3% | +3,9 p.p. (ruído) |
| slalom 60M, 3 sementes | 41,8 / 42,1 / 43,5% (média 42,5) | 54,3 / 53,5 / 53,7% (média 53,8) | **+11,3 p.p.** |
| slalom 60M, mortes (semente 1) | 25.795 | 11.449 | **−55,6%** |
| labirinto 60M, semente 1 | 51,7% | 47,4% | −4,3 p.p. (empate) |

Correções necessárias na exportação: `LOOP_MS` do `.ino` era 10/20 ms e o treino usa 25 ms (a "memória de 75 ms" viraria 30 ms na placa); matriz 2D `usHist[10][3]` não é aceita pelo transpilador do site → vetor `usHist[30]`; giro estimado pelos comandos (o robô real não tem giroscópio), igual no treino e no `.ino`.

### Etapa E1b — Tentativas no labirinto antes do diagnóstico (régua antiga, 60M)
Memória curta 47,4 / 39,4% · memória longa 42,4 / 43,4% · rede `[64,32]` 47,7 / 51,6% · 120M passos 47,2 / 48,5%.
**Nada saía de 39–52%**: o padrão de "tudo empata" indicava um problema de base, não de capacidade, memória ou tempo. Isso motivou o diagnóstico abaixo.

### Etapa F — A trapaça da contramão (+1,4 labirinto / +8,9 slalom)
- **Diagnóstico:** aos 6 s de prova, **90–93%** dos robôs vivos andavam no sentido contrário da pista (no labirinto, 70,7% do tempo total virados). Mediana da primeira meia-volta: 2,5 s.
  O bônus de bloco superado (+6) valia para quem estivesse "do lado de lá" do bloco — inclusive vindo pela contramão — e o bônus de linha valia nos dois sentidos.
- **Correção:** bloco só conta se o robô esteve antes dele; bônus de linha só com avanço; > 1 s com rumo a > 110° da pista encerra o episódio.
- **Efeito na avaliação dos antigos:** slalom 26,4% / 33,3% (sem / com memória) e labirinto 19,7% / 20,2% — **os campeões "de ~50%" na verdade superavam 20–33%**.
- Treinados de novo: slalom 42,5 / 42,0%, labirinto 22,0 / 21,2% (`[64,32]` 23,5 / 23,0%). Mortes por contramão passam a ser 63% (labirinto) e 45% (slalom) do total.
- Nota: o número de mortes por avaliação **sobe** (labirinto 10.838 → 41.436) porque agora a contramão encerra o episódio cedo; não é piora, é contabilidade diferente.

### Etapa G — Ultrassom fiel às paredes (+17,1 labirinto / +12,8 slalom)
- **Problema:** as paredes do corredor eram montadas só com os pontos da pista de −2 a +14 à frente do robô. Comparado a um ultrassom "verdade" (marcha do raio contra o corredor inteiro): erro médio de **10,1 / 10,3 / 10,4 cm** (E/C/D) olhando para frente e **20,7 / 14,1 / 20,5 cm** virado para trás; 29% (centro) das leituras frontais e 40–49% das traseiras viam > 10 cm mais longe que o real.
- **Correção:** mapa de distâncias ao eixo da pista (grade de 2,5 cm) + marcha do raio. Erro caiu para **0,3–0,8 cm**, 0% de leituras com > 10 cm de erro.
- Resultado (2 sementes): labirinto 41,6 / 35,8%, slalom 54,2 / 55,9%. Mortes por contramão: 63% → 49% (labirinto), 45% → 65% (slalom, em fração menor do total, que caiu 26%).
- **Custo:** −12% de velocidade de treino (217.337 → 191.024 passos/s num teste de 15M).

### Etapa H — Punição por eco central próximo (+37,2 labirinto / +29,5 slalom)
- **Causa:** `center_pen` valia ~0,9 por passo com o bloco a ~20 cm — cerca de **4× a recompensa de avançar** — e desaparece ao dar meia-volta. O robô aprendeu a fugir do bloco. A literatura chama isso de *freezing robot problem*.
- **Teste de dose (semente 1):** x1,0 → 41,6 / 54,2% · x0,3 → 50,2 / 68,7% · **x0 → 77,5 / 82,4%** (semente 2 com x0: 74,3 / 86,6%).
- **Efeito:** mortes (labirinto) 31.699 → 7.591 (**−76%**), slalom 21.813 → 5.362 (−75%); episódios que chegam aos 30 s: 98 → 1.143 (labirinto) e 233 → 1.607 (slalom); aos 6 s só ~4% dos robôs estão virados (antes 90%); tempo médio até morrer 3,1 → 5,7 s (labirinto).
- Mantida **só** no slalom/labirinto (`line_free_mode`); nos outros modos continua em 1,0.

### Etapa I — Memória longa (+4,7 labirinto / +5,8 slalom)
`obs_dim` 25 → 30 (parâmetros 1.394 → 1.554, **+11%**): giro acumulado que esquece em ~1 s e ~3 s + média lenta (0,5 s) dos 3 ultrassons.

| | Memória curta (2 sementes) | Memória longa (2 sementes) |
| :--- | :---: | :---: |
| labirinto | 77,5 / 74,3% (amplitude 3,2 p.p.) | **80,0 / 81,1%** (amplitude 1,1 p.p.) |
| slalom | 82,4 / 86,6% (amplitude 4,2 p.p.) | **90,3 / 90,3%** (amplitude 0,0 p.p.) |
| mortes, semente 1 | 7.591 (lab) · 5.362 (slalom) | 6.242 (**−17,8%**) · 2.341 (**−56,3%**) |

Sem **nenhuma** memória temporal (após G e H, semente 1): 43,8% / 55,6% → a memória vale **+33,7 / +26,8 p.p.** na mesma semente.
Arduino UNO com a rede padrão `[20,12]` (898 parâmetros): **80,4% / 90,4%** — igual ao ESP32.
Velocidade média do robô nos melhores modelos: **~0,75 m/s** (limite do modelo 0,90 m/s), ~2% virados ao longo da prova.

### Etapa J — Equivalência entre a rede (PyTorch) e o `.ino` exportado
Novo teste (`scripts/rl_gpu/verifica_ino.py`): o `.ino` é compilado em C++ no PC com as funções do Arduino simuladas e recebe as mesmas leituras de IR/ultrassom de um episódio de 30 s (1.200 passos). **Diferença máxima de 0,003** na ação (arredondamento de 1 µs do `pulseIn`), ESP32 e Arduino, memória curta e longa.
Isso achou e corrigiu um erro real: na primeira volta do `loop()` o `.ino` empurrava leituras para o histórico, o treino não (diferença de até 1,6 na ação). Os `.ino` gerados também passam no transpilador do simulador do site (8 de 8).

### Etapas K, L, M — Testes sem ganho e quantidade de treino (régua honesta)

| Experimento | Labirinto | Δ vs. base | Slalom | Δ vs. base | Decisão |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Rede `[64,32]` (3.810 params), memória curta | 80,4 / 67,6% (média 74,0) | −1,9 p.p. | 88,4 / 88,4% | +3,9 p.p. | não mantida |
| `[64,32]` + memória longa | 81,9 / 81,3% | +1,0 p.p. | 90,7 / 91,2% | +0,7 p.p. | não mantida (+1 p.p.) |
| 120M passos (memória curta, semente 1) | 64,2% | −13,3 p.p. | 88,3% | +5,9 p.p. | não mantida |
| Entropia decrescente 0,01 → 0,001 | 72,8% | −4,7 p.p. | 86,9% | +4,5 p.p. | não mantida (ruído) |
| Normalização da recompensa (Engstrom et al.) | 77,2% | −0,3 p.p. | 83,6% | +1,2 p.p. | não mantida |
| Normalização + entropia decrescente | 74,3% | −3,2 p.p. | 80,8% | −1,6 p.p. | não mantida |
| 2 ultrassons laterais extras (±90°), memória longa | 82,2 / 82,2% | +1,7 p.p. | 90,7 / 91,6% | +0,9 p.p. | **não mantida:** −23% de FPS e fiação extra |
| Punição de batida/saída ×2 | 81,3% | +1,3 p.p. | 89,9% | −0,4 p.p. | não mantida |
| Punição de batida/saída ×3 | 68,0% | **−12,0 p.p.** | 90,8% | +0,5 p.p. | não mantida (piora no labirinto) |
| Treino sem currículo | 81,9% | +1,9 p.p. | 90,8% | +0,5 p.p. | não mantida (ruído) |

(Base = memória curta com semente 1 para as linhas sem "longa"; memória longa semente 1 — 80,0 / 90,3% — para as demais.)

**Quantidade de treino e número de robôs em paralelo** (memória longa, `[32,16]`, semente 1):

| Robôs | Passos | Labirinto | Slalom | Passos/s | Tempo |
| :-: | :-: | :---: | :---: | :---: | :---: |
| 2.048 (padrão do dashboard) | 6M (padrão do dashboard) | 45,0% | 60,2% | ~100 mil | ~1 min |
| 2.048 | 60M | 79,5% | 90,3% | ~100 mil | ~10 min |
| 4.096 | 60M | 80,0% | 90,3% | ~190 mil | ~5 min |
| 8.192 | 60M | 81,0% | 91,1% | **342 mil** | **~3 min** |

O que pesa é o número de passos (6M → 60M: **+34,5 / +30,1 p.p.**); 8.192 robôs entregam o mesmo resultado com **~43% menos tempo** que 4.096.

### Etapa N — Regressão nos outros modos
As regras da contramão valem para todos os modos. Comparado ao código anterior (20M, 2 sementes, ambos avaliados com as regras novas):
`resgate` 77,5 / 78,3% (novo) × 80,0 / 78,4% (antigo) → empate · `line` 2.287 / 2.203 mortes × 2.179 / 2.303 → empate.
Observação: o seguidor de linha antigo, medido com as regras dele, mostrava ~1.080 mortes; com a regra da contramão, ~2.180 — ele também voltava para trás às vezes.

---

## 8. Simulador do site, IA do laboratório e estoque (histórico e métricas)

Esta parte não tem benchmark de GPU; as métricas são de **testes automatizados** e, onde não houver número, está dito. Fonte: `git log` do repositório (hashes entre parênteses) e os testes rodados em cada entrega.

| Data | Entrega | Evidência / métrica |
| :--- | :--- | :--- |
| 07–10/12 | Treino IA (enxame, Gemini/DeepSeek/OpenAI), arenas 900×588, 9 pistas, Oficina CAD, evolução híbrida neuro→`.ino`, Firebase, pista infinita, desafios modulares (verde, rampa, beco, gargalo, sombra) | sem métrica quantitativa registrada (≈ 25 commits, `bdd8684` … `a681dba`) |
| 08/12 | Laboratório didático de lógica Arduino (sem IA, geração determinística) | `f6802de`; acesso oculto, somente para teste |
| 12/12 | Futebol com bola e times, rival do sumô, mapas fixos, montagem real dos sensores; orçamento de sensores e IA que testa o próprio código | `c09f560`, `777fc88`; sem métrica quantitativa registrada |
| 14/12 | Estoque da equipe, robôs "meta" (5 códigos MIT de equipes reais, só para os mapas em que existem), realismo do simulador, sensores laterais/traseiros | `71ca446`; ver abaixo |
| 14/12 | Sensores traseiros (ultrassom e IR de borda) liberados no treino e na IA, com o código gerado sabendo usá-los | testes `nucleo`, `tpl`, `borda`, `simetria`, `evo-sim`: **0 falhas**; com ruído fixo, **0 divergência** modelo × código em 6 execuções × 12 agentes; com ruído real, ±4% (só pela ordem de leitura do gerador de números aleatórios); o treino explora sensores traseiros em 1–4 de 20 agentes por geração; o campeão manteve 2 IR + 1 US |
| 14/12 | Sumô: modelo × código divergiam | corrigidos: arredondamento da distância (`floor(pulso/58)` no código × `round` no modelo) e atraso de 1 passo na transição da fase 1→2; depois disso, 0 divergência (acima) |
| 16/12 | Seletor de arena e robôs estilo Street Fighter (18 mapas jogáveis, filtro P1×P2); fluxo de Otimização em 7 etapas; parada automática (Auto/Rápida/Profunda); trava anti-memorização; herança do campeão sem contaminação; duplo clique = treino sem limite; até 6 ultrassons com rastreio lateral e desvio determinístico em várias voltas | `133e967` … `4531f6e` (12 commits); sem métrica quantitativa registrada |
| 18/12 | Exportação `.ino` do RL: `LOOP_MS` = passo do treino, vetor `usHist`, memória longa, verificação em C++ | seção 7, etapas E e J |

**Decisões do usuário que moldam o projeto** (registradas aqui por serem requisitos, não detalhes): o estoque é só o padrão vendido — Arduino e ESP32, pontes H (inclusive shield L293D), sensores ultrassom, IR (TCRT5000) e chave de fim de curso/bumper; qualquer peça cara vai ao usuário para decidir compra antes de entrar no estoque; os sensores "especiais" existem somente no robô meta; o código gerado precisa funcionar no robô físico (simulador fiel ao real).

---

## 9. Perdas, reversões e lições da fase 2

**Perdas e reversões de todo o projeto**, em uma lista só:

| Experimento | Efeito | Fase |
| :--- | :--- | :---: |
| Horizonte maior no labirinto (rollout 64) isolado | −6,3 p.p. | 1 |
| 5 ultrassons (±32° + laterais ±75°) | −9,0 / −7,6 p.p. e **−64% FPS** | 1 |
| `center_pen` 0,12 (em vez de 0,18) | −1,7 / −7,9 p.p. | 1 |
| Rede 9,5× maior `[128,64]` | só +1,3 / +3,4 p.p. e −29 a −50% FPS | 1 |
| Memória longa antes de G/H (labirinto) | sem efeito (42,4 / 43,4%) | 2 |
| Punição de batida ×3 | −12,0 p.p. (labirinto) | 2 |
| Entropia decrescente, normalização da recompensa, 120M, sem currículo, `[64,32]` | dentro do ruído (±5 p.p.) | 2 |
| Sensor de corredor corrigido (G) | **−12% FPS** (custo aceito: +17 / +13 p.p.) | 2 |

**Lições novas para o relatório e o vídeo:**
7. **Quando tudo empata, o problema é de base.** Cinco ideias diferentes (memória, rede maior, mais passos, mais memória, mais robôs) ficaram todas na faixa de 39–52% — porque o robô estava dando meia-volta para ganhar bônus. Medir *onde* e *quando* ele morre (e para que lado está virado) achou a causa em minutos.
8. **Sua régua de medição também pode estar errada.** O avaliador contava a contramão como sucesso; os "campeões" de ~50% superavam 20–33%. Reavaliar os checkpoints antigos com a régua nova foi o que tornou o resto comparável.
9. **Sensor simulado errado ensina o robô errado:** o ultrassom do corredor errava até 21 cm; corrigi-lo valeu +17 p.p. no labirinto, mais do que qualquer mudança de rede.
10. **Uma punição bem-intencionada pode causar o problema que quer evitar:** punir "eco central perto" fazia o robô fugir do bloco (+37 p.p. ao desligar).
11. **Memória ajuda, e a longa reduz a variação:** a amplitude entre sementes caiu de 3–4 p.p. para 0–1 p.p., o que torna os resultados reproduzíveis.
12. **Teste de equivalência de hardware:** compilar o `.ino` no PC e comparar com a rede achou um erro que nenhum benchmark mostraria (diferença de até 1,6 na ação na primeira volta).
13. **Mais passos > rede maior > mais sensores**, nesta ordem, neste problema (§7, etapa K–M).

---

## 10. Linha do tempo (dia e hora) — rastreabilidade

Fuso -03:00. Os horários vêm da **data de modificação dos arquivos** (log de cada lote de treino = hora em que o lote terminou; scripts e código = última gravação), com precisão de minutos. Edições de código sem log próprio não têm hora exata e aparecem como "durante" o intervalo. Cada linha do CSV traz a coluna `fim_do_lote_data_hora_-03:00`.

| Data e hora | Evento | Resultado / referência |
| :--- | :--- | :--- |
| 2026-12-14 22:05 | Commit `71ca446`: estoque da equipe, robôs meta, realismo do simulador, sensores laterais/traseiros | §8 |
| 2026-12-18 (sem hora gravada) | Memória temporal curta no `env_line.py`/`export_ino.py`; `LOOP_MS` = passo do treino; vetor `usHist[30]` | etapa E |
| 2026-12-18 22:10 | Fim do lote 20M, memória × sem memória, 4 modos/2 sementes (`full.log`) | sem diferença visível |
| 2026-12-18 22:20 | Fim do lote 60M, sementes 1 (`longo.log`) | slalom +12,5 p.p.; labirinto empate |
| 2026-12-19 00:13 | Fim do lote 60M, slalom sementes 2 e 3 (`seeds.log`) | slalom +11,3 p.p. em 3 sementes |
| 2026-12-19 00:18 | Diagnóstico 2: "virado ao contrário" é meia-volta real, não salto de waypoint (`diag2.py`) | 5.547 mortes por parede viradas |
| 2026-12-19 01:03 | Fim das tentativas no labirinto: memória longa, `[64,32]`, 120M (`lab.log`, régua antiga) | tudo em 39–52% (etapa E1b) |
| 2026-12-19 01:04–01:10 | Diagnóstico 3–5 e reavaliação (`diag3/4/5.py`, `reeval.py`): **descoberta da contramão** (90–93% virados aos 6 s) e régua honesta | etapa F |
| 2026-12-19 01:28 | Fim do treino com a contramão corrigida (`fix.log`) | slalom 42,5/42,0%; labirinto 22,0/21,2% |
| 2026-12-19 01:30 | Folga ao lado do bloco (`folga.py`): mediana 10,7 cm, mapa não é impossível | §7 etapa F |
| 2026-12-19 01:39–01:44 | Onde começa a meia-volta (`diag6.py`) e validação do ultrassom contra a verdade (`usval.py`) | erro 10–21 cm → 0,3–0,8 cm |
| 2026-12-19 02:19 | Fim do treino com o ultrassom fiel (`us.log`) | labirinto 41,6/35,8%; slalom 54,2/55,9% (etapa G) |
| 2026-12-19 02:53 | Fim do teste da punição central ×0,3 e ×0 (`cps.log`) | labirinto 77,5%; slalom 82,4% (etapa H) |
| 2026-12-19 03:04–03:05 | Confirmação com a semente 2 (`cps2.log`); punição central desligada por padrão no slalom/labirinto; `eval_obst.py` aceita memória longa | 74,3 / 86,6% |
| 2026-12-19 04:01 | Fim: sem memória, `[64,32]`, memória longa, 120M (`r3.log`) | memória longa 80,0 / 90,3% |
| 2026-12-19 04:36 | Fim: entropia decrescente e normalização da recompensa (`r4.log`) | sem ganho (etapa K) |
| 2026-12-19 05:22 | Fim: confirmação da memória longa e `[64,32]` na semente 2 (`r5.log`) | 81,1 / 90,3% |
| 2026-12-19 05:25–05:31 | `export_ino.py` passa a gerar a memória longa; `verifica_ino.py` criado (compila o `.ino` no PC) | diferença máxima 0,003 (etapa J) |
| 2026-12-19 05:38 | Fim: Arduino `[20,12]` com memória longa (`r6.log`) | 80,4 / 90,4% |
| 2026-12-19 06:07 | Fim: 5 ultrassons (`us5.log`) | +1 a +2 p.p., −23% FPS — descartado |
| 2026-12-19 06:30 | Fim: punição de batida ×2 e ×3 (`fpen.log`) | sem ganho — descartado |
| 2026-12-19 06:49 | Fim: sem currículo e 8.192 robôs (`r7.log`) | 8.192 robôs = 342 mil passos/s |
| 2026-12-19 07:09–07:12 | Fim: padrão do dashboard, 2.048 robôs 60M e 6M (`r8.log`, `r8b.log`) | 6M passos = 45% / 60% |
| 2026-12-19 07:20–07:29 | Fim: regressão `line`/`resgate` nas sementes 1 e 2 (`reg.log`, `reg2.log`) | empate |
| 2026-12-19 07:31 | Última gravação de `env_line.py` (remoção de código morto) e verificação final do `.ino` | sensor 0,5 cm; `.ino` 0,0022 |
| 2026-12-19 08:14 | Relatório e documento de invariantes atualizados com tudo acima | este documento |

**Carimbos recuperados de `git log`, `output/rl/` e `scratch/*.log` (2026-12-16 a 2026-12-18 21:40, -03:00):**

| Data e hora (-03:00) | O que aconteceu | Resultado / arquivo |
| :--- | :--- | :--- |
| 2026-12-16 13:20–14:59 | Seletor Street Fighter (`133e967` → `f809eb1`) | 18 mapas jogáveis |
| 2026-12-16 17:26–21:46 | Fluxo 7 etapas, parada automática, herança, 6× US lateral (`b680072` → `4531f6e`) | último commit no git |
| 2026-12-16 21:27–23:09 | Smoke tests iniciais RL GPU (`smoke_sumo`, `smoke_line`, `smoke_vis`, `smoke_dash`) | `output/rl/smoke_*` |
| 2026-12-17 20:53 | Ajuste de camadas/dt em `train.py` | `scripts/rl_gpu/train.py` |
| 2026-12-17 22:48–22:55 | Treino do dashboard (Arduino e ESP32 `line` com obstáculos) | `output/rl/line/*/robo_line_*.pt` |
| 2026-12-17 23:02–23:06 | `ab_train.py` criado; toggle `cuda_graph` em `ppo.py` | `scripts/rl_gpu/ppo.py` |
| 2026-12-17 23:09–23:10 | A/B CUDAGraph ligado (`g1.log`) e desligado (`g0.log`), 6M passos | `g1` 60,3% / 249k FPS · `g0` 65,0% / 165k FPS |
| 2026-12-17 23:11–23:12 | Testes `rollout 64 / γ 0,995` (`fa.log`), `ent 0,01` (`fb.log`), ambos (`fab.log`), 6M | `fa` 70,2% · `fb` 63,9% · `fab` 70,4% |
| 2026-12-17 23:14 | `fab` com 20M passos (`f20.log`) | 73,9% superados (platô) |
| 2026-12-18 12:07 | **v3** (`detourYaw` + `offLineTime` + leque 124° + `reacquire_bonus`), 6M (`f6_v3.log`) | 79,5% superados |
| 2026-12-18 13:06 | **v3**, 20M passos (`f20_v3.log`) | 92,9% superados (pré-correção contramão) |
| 2026-12-18 13:12–13:15 | Avaliação de 5 modos, 10M cada (`all_modes.log`) | resgate 83,9% · lab 22,7% · slalom 47,3% · sumo 0% · soccer 43,7% sofridos |
| 2026-12-18 19:41 | Teste `labirinto` com `rollout 64 / γ 0,995 / ent 0,01` (`eval_labirinto_v2.pt`) | 16,4% superados |
| 2026-12-18 20:34–20:35 | Testes `slalom` paredes contínuas e `side_wall_pen` (`eval_*_v2/v3.pt`) | slalom 21,3→23,8% · lab 18,3% |
| 2026-12-18 20:45–20:48 | Raycast curvo (`sim_core.py`, `dashboard.py`) + 4 modos 10M (`all4_v4.log`) | slalom 44,8% · lab 28,9% · sumo 99,4% empate · soccer 0,9% gols |
| 2026-12-18 20:53–20:54 | Correção de colisão no `sumo` + separação de eco da bola no `soccer` (`sumo_soccer_v2.log`) | sumo 99,3% vitórias · soccer 25,0% gols |
| 2026-12-18 20:58–21:03 | Shaping `soccer` + `env_soccer.py` + `v5` 20M (`modes_20m_v5.log`) | slalom 57,5% · lab 44,9% · soccer 26,4% / 19,9% |
| 2026-12-18 21:10–21:14 | Teste 5× ultrassom (`lf_5us_20m.log`) — revertido | slalom 48,5% · lab 37,3% (−64% FPS) |
| 2026-12-18 21:28–21:40 | Benchmark 2×2 `center_pen` 0,12 × rede `[128,64]` (`cap_2x2.log`) — 0,12 revertido | `[128,64]` deu só +1,3 a +3,4 p.p. |

---

## Regra de manutenção

Qualquer mudança em `scripts/rl_gpu/` (ambientes, recompensas, sensores, rede, hiperparâmetros, PPO, exportação `.ino`, dashboard) ou no simulador que afete treino/avaliação **deve** ser registrada aqui, na mesma sessão, com:
1. Descrição da mudança e arquivo(s);
2. Medição **antes e depois** (mesma semente, mesmo nº de passos quando possível);
3. Δ em p.p. e/ou %, FPS e uma nota se estiver **confundida** com outra mudança;
4. Se foi **revertida**, dizer por quê.

5. **Gerar/atualizar a linha correspondente em [dados-experimentos-rl-gpu.csv](dados-experimentos-rl-gpu.csv)** (um treino = uma linha, com o log de origem);
6. Dizer em qual **régua** (antiga/honesta, §0) a medição foi feita; se a mudança altera a avaliação, **reavaliar os checkpoints anteriores** antes de comparar;
7. Mudanças no simulador do site ou na IA do laboratório entram na tabela da §8 (com métrica de teste, ou "sem métrica quantitativa registrada").

8. **Registrar sempre a data e a hora (fuso -03:00)** de cada entrada, lote de treino e mudança de código na linha do tempo da §10 e na coluna `fim_do_lote_data_hora_-03:00` do CSV; ao fim de cada lote, conferir a hora do arquivo de log;

Regra global (Gemini): `C:\Users\NOVO OFFLINE\.gemini\config\rules\regras_relatorio_evolucao_rl.md`.
Regra global (Claude Code): memória `relatorio-evolucao-obrigatorio` do projeto — valem as duas.

### Modelo de entrada

```
### AAAA-MM-DD HH:MM — <título curto>  (hora de término do lote ou da mudança, -03:00)
- Arquivos: ...
- O que mudou: ...
- Config de teste: modo, passos, rede, semente
- Antes → Depois: métrica X: a% → b% (Δ ±c p.p.) | FPS: a → b (±d%)
- Confundido com: (nada / outra mudança)
- Decisão: mantido / revertido (motivo)
```

---

## Registro cronológico de entradas novas

*(adicionar abaixo, mais recente por último)*

### 2026-12-18 22:10 → 2026-12-19 07:31 — Fase 2 (slalom/labirinto): memória, contramão, ultrassom, punição central, memória longa
- Arquivos: `scripts/rl_gpu/env_line.py`, `export_ino.py`, `eval_obst.py`, `verifica_ino.py` (novo); invariantes em `RL-GPU-OBSTACULOS.md` (F–N).
- O que mudou, Antes → Depois, decisão: tabelas completas na §7 (etapas E a N); dados brutos no CSV.
- Resumo: labirinto 20,2% → 80,6% (+60,4 p.p.), slalom 33,3% → 90,3% (+57,0 p.p.), Arduino `[20,12]` 80,4 / 90,4%; FPS −12% (sensor de corredor), 342 mil passos/s com 8.192 robôs.
- Confundido com: nada nas etapas F–I (cada uma medida sobre a anterior, mesmas sementes).
- Decisão: mantidos F, G, H (só slalom/labirinto), I; descartados os testes da etapa K.

