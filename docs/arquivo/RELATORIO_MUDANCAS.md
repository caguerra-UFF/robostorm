# RoboStorm — Relatório vivo de mudanças, ganhos e perdas

> **Regra permanente:** toda mudança no projeto (código, treino, simulador, site, hardware, dados) deve gerar uma
> entrada neste relatório (seção 8) **na mesma sessão em que for feita**, com antes/depois e variação em % (e em pontos
> percentuais, pp, quando a métrica já é um %). Regra registrada em
> `C:\Users\NOVO OFFLINE\.gemini\config\rules\regras_relatorio_mudancas.md`.
> Base para o relatório final e o vídeo. Tabela de métricas em [relatorio_metricas.csv](relatorio_metricas.csv).

Gerado em 2026-12-19. Fonte dos dados e nível de confiança de cada número:

| Selo | Significado |
|---|---|
| **[M]** | Medido e registrado em arquivo do projeto (`history.json`, `*.json`, `docs/RL-GPU-OBSTACULOS.md`, `robo-meta.js`, `git`). |
| **[P]** | Visto em captura de tela enviada na conversa; o arquivo original foi sobrescrito por treino posterior. |
| **[C]** | Calculado aqui a partir de números [M]/[P] (fórmulas na seção 7). |
| **[—]** | Não foi medido. Não há número; **não foi estimado**. |

---

## 1. Resumo executivo

- **56 commits em 9 dias com atividade** (05→16/12/2026): 362.319 linhas inseridas e 3.690 removidas no histórico commitado [M]. Há ainda
  alterações **não commitadas** (+3.327 / −175 linhas em `index.html`, `robo-sim.js`, `robo-ai-lab.js`) [M].
- Maior ganho medido: **superação de obstáculos no RL GPU 16,6% → 92,9% (+76,3 pp, +459,6%)** e mortes em obstáculos
  **97,9% → 16,0% (−83,7%)** [M, `docs/RL-GPU-OBSTACULOS.md`].
- Maior alavanca isolada no labirinto: desligar a punição de eco central (item H): **38,7% → 75,9% (+37,2 pp, +96,1%)** [C].
- Maior perda medida: no último treino registrado, o retorno médio **caiu depois do pico** (ESP32 −82,6%; Arduino −91,7%) e o
  Arduino terminou com **0,7%** na pista (seção 5) [C].
- Maioria das mudanças de interface/simulador (commits de 06→14/12) **não tem métrica de desempenho** [—]: são entregas funcionais.

## 2. Sequência cronológica completa (dia e hora)

### 2.1 Commits no repositório (fonte: `git log --reverse`, 56 commits)

| # | Data e hora | Commit | Descrição |
|---|---|---|---|
| 1 | 2026-12-05 23:47 | `4276b00` | Publica portal RoboStorm com visualizador 3D, simulador Arduino e raio-X |
| 2 | 2026-12-06 10:48 | `fb03af6` | Adiciona modelos 3D do RoboStorm Sumô V1 e molde da roda |
| 3 | 2026-12-06 16:28 | `52d98ae` | Cards de categoria em estilo painel, medalhas nos campeonatos e topo sem textos de acervo |
| 4 | 2026-12-06 16:36 | `a6bc057` | Remove o rótulo Histórico de resultados da seção Campeonatos |
| 5 | 2026-12-06 16:38 | `5872c0c` | Cards sem barra de peso, sem botão Detalhes e sem códigos RS- |
| 6 | 2026-12-06 16:43 | `c0253ce` | Logos RoboStorm e UFCI RJ no cabeçalho; robôs sem códigos ROB-/PEC- |
| 7 | 2026-12-06 17:10 | `ff1eb6a` | Adiciona seção Competições e outros documentos (TJR 2020 e documentos de arbitragem) |
| 8 | 2026-12-06 17:52 | `14c2dd9` | Cabeçalho no mesmo padrão da página de vídeos: logo à esquerda, nome, UFCI RJ à direita |
| 9 | 2026-12-06 18:01 | `ecb638a` | Remove a seção Campeonatos |
| 10 | 2026-12-06 18:28 | `39d3307` | Adiciona hardware configurável, catálogo de sensores/bateria e 2º robô ao simulador |
| 11 | 2026-12-06 18:39 | `1d7132c` | Remove barra de rolagem duplicada e ajusta altura do estúdio no modal |
| 12 | 2026-12-06 18:56 | `3c461ec` | Add dynamic wiring schematic tab (Nano/ESP32) and eliminate modal body scrollbar |
| 13 | 2026-12-06 19:14 | `72ff762` | Auto-sync motors, 4WD, sensors, and basic actuators from Arduino code |
| 14 | 2026-12-06 19:34 | `2cf6c99` | Mirror exact per-side wheel/motor counts from Arduino code |
| 15 | 2026-12-06 21:00 | `a5e25a4` | Scale arena and X-ray canvases inside flex containers without clipping |
| 16 | 2026-12-06 21:08 | `305162e` | Auto-hide duplicated header/footer when embedded in iframe and bust script cache |
| 17 | 2026-12-07 12:47 | `bdd8684` | Add enlarged rotating 3D model and Photos hover preview popups |
| 18 | 2026-12-07 13:25 | `8985245` | Add Treino IA tab (Swarm, Gemini API refinement, Robot 2 load, Competition mode) |
| 19 | 2026-12-07 13:58 | `f5569e6` | feat(ai-lab): support DeepSeek, OpenAI, OpenRouter and Gemini API keys with auto-detection |
| 20 | 2026-12-07 15:33 | `11ed90d` | fix(ai-lab): prevent setup delay deadlock and add timeout, cancel, and live timer |
| 21 | 2026-12-07 16:10 | `b8edb26` | feat(sim+ai-lab): 900x588 arenas, 10px lines, 9 tracks, target selector, and visual swarm |
| 22 | 2026-12-07 18:51 | `6110906` | fix(ai-lab): evolve from AI code, restart swarm on arena change, longer generations |
| 23 | 2026-12-07 19:13 | `41e5061` | feat(ai-lab): add 5-option training freedom checklist (params, logic, sensors pos, +sensors, drive) |
| 24 | 2026-12-07 19:29 | `6f9efbe` | fix(ai-lab): bump max_tokens to 4096, add maze progress scoring, stagnation notice, and 3-step UI |
| 25 | 2026-12-07 20:18 | `c5c39c2` | Implement hybrid Neuro-to-.ino evolution, rotated waypoints, maze/sumo FSM parity, and API quality gate |
| 26 | 2026-12-07 20:49 | `d6de0df` | Add 3-US prudent fan obstacle steering, pose generalization, and zero-US isolation for non-wall arenas |
| 27 | 2026-12-07 21:40 | `4a4d5a1` | Add Option C 3-column CAD Robot Workshop modal and fix stale eliteSensors in Labirinto L298N |
| 28 | 2026-12-07 22:16 | `8610148` | Add always-visible Robô 1/2 X-Ray switcher, live swarm US cones, and auto-select R2 on IA completion |
| 29 | 2026-12-08 01:10 | `383832f` | Integrate Firebase Firestore and Cloud Storage sync (duapp-ea6a8) |
| 30 | 2026-12-08 19:44 | `466cff5` | Redesign Simulator UI (Option C angular HUD, icon tooltips, Avançado drawers, team logo) |
| 31 | 2026-12-08 20:26 | `8c16112` | Add icon-only balance scale drawer for adjustable AI rewards, penalties, presets, and sim-to-real noise |
| 32 | 2026-12-08 20:55 | `9e3552d` | Add arena obstacle placement tool/selector and 6-phase evolvable bypass for Resgate OBR |
| 33 | 2026-12-08 21:00 | `a3b01b9` | Remove cloud status button from category header bar |
| 34 | 2026-12-08 22:31 | `f6802de` | Add hidden Lab: didactic Arduino logic builder (no AI) |
| 35 | 2026-12-09 19:58 | `4055100` | feat: adiciona pista infinita em paisagem, pista aleatória e lógica evolutiva |
| 36 | 2026-12-09 20:29 | `1e42e91` | feat: adiciona desafios modulares aleatórios na pista infinita |
| 37 | 2026-12-09 21:34 | `9617bff` | Pista infinita: ícones p/ modo de pista, bandeja recolhível Desafios e 5 novos módulos (verde, rampa, beco, gargalo, sombra) |
| 38 | 2026-12-10 07:30 | `5aab17b` | Pista infinita: loop cursivo assimétrico, sensores IR assimétricos, desempate de bifurcação e pontuação ilimitada ao vivo |
| 39 | 2026-12-10 12:35 | `f0080dc` | Treino IA: controle de velocidade ao vivo sem interromper (Lento / 1x / 3x / Turbo) |
| 40 | 2026-12-10 18:44 | `52b6933` | Sensores: fotos reais na escolha/lista e silhuetas distintas no Raio-X |
| 41 | 2026-12-10 19:40 | `a681dba` | Simulador: remove tarja central de fim de percurso para canto superior direito discreto |
| 42 | 2026-12-12 16:16 | `777fc88` | Otimização/IA: orçamento de sensores, IA testa o próprio código em rodadas e etapas do fluxo com status |
| 43 | 2026-12-12 22:20 | `c09f560` | Simulador: futebol com bola e times, rival do sumô, desafios em mapas fixos e montagem real dos sensores |
| 44 | 2026-12-14 22:05 | `71ca446` | Estoque da equipe, robôs meta, realismo do simulador e sensores laterais/traseiros |
| 45 | 2026-12-16 13:20 | `133e967` | Seletor de Arena e Robôs estilo Street Fighter: mapa com versões, fundo temático, filtro de robôs P1 x P2 e atalho para Otimização |
| 46 | 2026-12-16 13:35 | `232ce43` | Seletor SF: trava manual P1/P2, cards limpos com prêmio Meta, Robô Base e + Novo |
| 47 | 2026-12-16 14:46 | `2b99a58` | Seletor SF: sobe botões Simular e Otimizar para faixa dos robôs ocupar 100% da largura |
| 48 | 2026-12-16 14:51 | `40774bc` | Seletor SF: miniaturas visuais dos mapas e versões na barra superior |
| 49 | 2026-12-16 14:59 | `f809eb1` | Seletor SF: 18 mapas jogáveis e miniaturas/fundos próprios para Resgate OBR, Labirinto e Slalom |
| 50 | 2026-12-16 17:26 | `b680072` | Otimização (Opção B): fluxo vertical limpo de 7 etapas sem caixa em status e ações direitas |
| 51 | 2026-12-16 18:30 | `b0260a7` | Otimização: parada automática (Auto/Rápida/Profunda) e trava anti-memorização de sensores |
| 52 | 2026-12-16 19:00 | `eba793f` | Otimização: herança real do campeão sem contaminação no elitePool e reengate de linha pós-obstáculo |
| 53 | 2026-12-16 20:21 | `1b0b9e6` | Otimização: só encerra por platô após completar a prova e aplica choque de diversidade quando trava |
| 54 | 2026-12-16 20:25 | `b9d2e01` | Otimização: duplo clique no botão Otimizar ativa treino sem limite (infinito) |
| 55 | 2026-12-16 21:07 | `d87487e` | Otimização: visão frontal garantida, checkpoint com obstáculo, escolha anti-parede e recompensa por passagem paralela |
| 56 | 2026-12-16 21:46 | `4531f6e` | fix(ai-lab): unlock up to 6 ultrasonics with lateral side-tracking and deterministic multi-lap obstacle bypass |

### 2.2 Trabalho ainda sem commit (fonte: `LastWriteTime` dos arquivos)

| Data e hora | Arquivo / artefato |
|---|---|
| 2026-12-16 23:08 | `scripts/rl_gpu/report.py` |
| 2026-12-16 23:09–23:36 | Smoke tests iniciais (`output/rl/smoke_*`) |
| 2026-12-17 08:19–08:24 | `scripts/rl_gpu/README.md`, `scripts/rl_gpu/dashboard.html` |
| 2026-12-17 09:06 | `assets/js/robo-ai-lab.js` (MPU-6050 anti-180°) |
| 2026-12-17 10:22–17:52 | Protótipos visuais (`preview-tela-otimizacao.html`, `preview-opcoes-cartas.html`, `preview-animacoes-ia.html`, `preview-cartas-estilo-a.html`, `preview-fluxo-simulador.html`, `preview-home-*.html`, `preview-fluxo-limpo.html`) |
| 2026-12-17 20:01–20:05 | `preview-rl-visual.html`, `preview-rl-opcoes.html` |
| 2026-12-17 20:53 | `scripts/rl_gpu/train.py` |
| 2026-12-17 22:13 | `assets/js/robo-sim.js` (correção `hw.exportPins` + MPU-6050) |
| 2026-12-17 22:48 | Treino B Arduino (`output/rl/line/arduino/*`, cópia em `output/rl/historico/`) |
| 2026-12-17 22:55 | Treino B ESP32 (`output/rl/line/esp32/*`, cópia em `output/rl/historico/`) |
| 2026-12-17 23:06 | `scripts/rl_gpu/ppo.py` |
| 2026-12-18 19:41 | `index.html` (gráficos Matplotlib + log PowerShell + cache-bust `?v=20261217a`) |
| 2026-12-18 20:45–20:58 | `scripts/rl_gpu/sim_core.py`, `dashboard.py`, `env_sumo.py`, `env_soccer.py` |
| 2026-12-19 03:05 | `scripts/rl_gpu/eval_obst.py` |
| 2026-12-19 05:25–05:31 | `scripts/rl_gpu/export_ino.py`, `verifica_ino.py` |
| 2026-12-19 07:31 | `scripts/rl_gpu/env_line.py` |
| 2026-12-19 08:12–08:14 | Consolidação dos relatórios e regras (`docs/RELATORIO_MUDANCAS.md`, `docs/relatorio_metricas.csv`, `docs/RELATORIO-MUDANCAS-E-RESULTADOS.md`, `docs/metricas/mudancas.csv`, `docs/RELATORIO-EVOLUCAO-RL-GPU.md`, `docs/dados-experimentos-rl-gpu.csv`, `docs/RL-GPU-OBSTACULOS.md`) |

Commits por dia (pico: 06/12 = 15; 07/12 = 12; 16/12 = 12) [M].

## 3. Mudanças de interface, simulador e site — efeito

| # | Mudança | Efeito medido |
|---|---|---|
| 3.1 | Sensor **giroscópio MPU-6050** + trava de yaw (`giroMaxGraus`, `lerGiroGraus()`, `zerarGiro()`) em `robo-sim.js`/`robo-ai-lab.js` | Verificado: `node --check` OK, 0 erros de console no navegador [M]. Ganho de desempenho no treino **[—]** (não comparado com/sem giro). |
| 3.2 | **Gráficos Matplotlib + log PowerShell** na aba RL GPU (`#simRlGpuPane`) | Canvases 191,5×112 px (≥95 px exigido), log 416×44 px, 0 erros JS [M]. Defeito corrigido no caminho: log com altura 11,6 px (−74% do mínimo de 42 px) por `white-space:pre` + flex; após correção 44,05 px [M]. |
| 3.3 | **Correção de pinos do motor no RL** (`hw.exportPins`) | Antes: `→ R1` em robô meta deixava `Motor E 0% / Motor D 0%` (**0%** de tração). Depois: `FRENTE 66% / 66%`, 356 mA de motor [M, navegador]. O robô meta volta a andar a 100%/100% ao clicar `↺ Manual` [M]. |
| 3.4 | Cache do `robo-sim.js` (`?v=20261214g` → `?v=20261217a`) | Sem ele, o navegador manteve a versão antiga e a correção 3.3 parecia falhar (falso negativo no 1º teste) [M]. |
| 3.5 | Catálogo de 3D (Futebol, Cabo de Guerra, Diversos), popovers de código v1/v2 | Entrega funcional; sem métrica de desempenho **[—]**. |
| 3.6 | Remoção do texto "Para treinar na sua GPU…" | `rg` sem ocorrências [M]. |

## 4. Desempenho dos robôs meta (simulador, `robo-meta.js`)

| Robô | Resultado registrado [M] | Variação [C] |
|---|---|---|
| lf-42bots (Arduino Line Follower, 6× IR) | Pista inteira em **11,2 s** (robô base: 15,6 s) | **−28,2%** no tempo (−4,4 s) |
| lf-un0038998 (2× IR digital) | Metade da pista: para no S onde os 2 sensores veem preto | falha parcial (não completa a pista) |
| sm-tegh25 (Sumô, 2× IR borda) | 3 lutas de 120 s: 3 pontos feitos, 1 sofrido | saldo +2 |
| sm-pac (Sumô, 2× IR + distância) | 2 feitos, 2 sofridos | saldo 0 |
| sm-bast10n (Sumô, 3× IR + HC-SR04) | 1 feito, 1 sofrido | saldo 0 |

## 5. RL GPU (PPO em CUDA, RTX 3060) — treinos registrados

### 5.1 Treino A — Segue-Linha, 8 IR, pista simples (capturas de tela) [P]
ESP32 [32,16]: 6M passos, 92 updates, **167.019 FPS**, melhor retorno **458,0**, último 318,6, **60,7%** na pista no último update, pico ≈95%
(updates 76–80). Arduino [20,12]: melhor retorno **480,7**. Perda no fim: retorno 458,0 → 318,6 = **−30,4%** [C]. Arquivos sobrescritos
por treinos B (por isso [P]).

### 5.2 Treino B — Segue-Linha + ultrassom + `curva90` + `obst` (`output/rl/line/*/history.json`) [M]
Config: `obs_dim = 14`, 60.030.976 passos, 916 updates, `sensors_cfg.ultrassom = true`, `challenges_cfg.curva90 = obst = true`.

| Ponto | ESP32 [32,16] retorno / na pista | Arduino [20,12] retorno / na pista |
|---|---|---|
| update 1 | −6 / 0,0% | −5 / 0,0% |
| update 10 | 20 / 0,0% | 18 / 0,0% |
| update 40 | **310 / 74,4%** (melhor retorno; é o `.ino` exportado) | **297 / 73,5%** |
| update 100 | 170 / 35,7% | 148 / 29,8% |
| update 400 | 81 / 19,5% | 97 / 21,1% |
| update 600 | 50 / 90,4% | 27 / 1,3% |
| update 916 | 54 / 92,2% | 25 / 0,7% |
| média dos últimos 50 | 50,7 / 90,0% | 23,9 / 0,5% |

Variações [C]: ESP32 pico→final retorno **−82,6%**, mas na pista **+17,8 pp** (74,4 → 92,2; melhor 98,2% no update 776);
Arduino pico→final retorno **−91,7%** e na pista **−72,8 pp** (73,5 → 0,7).
Velocidade: ESP32 131.001 FPS e Arduino 126.402 FPS contra 167.019 FPS do Treino A = **−21,6%** e **−24,3%**
(ambiente mais pesado: ultrassom + obstáculos; efeito não isolado).
Memória do `.ino`: ESP32 1.042 floats (~4.168 B flash); Arduino 578 floats (~2.312 B flash) [M].
Hipótese **não verificada**: o retorno cai porque a escala da recompensa muda com o currículo de obstáculos; o Arduino [20,12] parece não ter capacidade para o conjunto de desafios.

## 6. RL GPU — série de correções de obstáculos (`docs/RL-GPU-OBSTACULOS.md`) [M]

Avaliação determinística de 30 s, ESP32 [32,16], 60M passos, 2 sementes salvo indicação.

| Item | Mudança | Antes → Depois | Δ pp | Δ % [C] |
|---|---|---|---|---|
| Raiz | Memória de desvio, leque ultrassônico ±50°, bônus de retorno, PPO 64/0,995 | superação **16,6% → 92,9%** | +76,3 | **+459,6%** |
| Raiz | idem | mortes em obstáculos **97,9% → 16,0%** | −81,9 | **−83,7%** |
| Raiz | CUDAGraph + reset parcial | velocidade ~2,4× na RTX 3060 | — | +140% |
| E | Memória temporal (slalom) | 42,5% → 53,8% | +11,3 | +26,6% |
| F | Fecha brecha da contramão (slalom, sem memória) | 26,4% → 42,5% | +16,1 | +61,0% |
| F | idem (slalom, com memória) | 33,3% → 42,0% | +8,7 | +26,1% |
| F | idem (labirinto) | ≈20% → 22,0% | +2,0 | +10,0% |
| G | Ultrassom fiel às paredes (campo de distância) — labirinto | 22% → 38,7% | +16,7 | +75,9% |
| G | idem — slalom | 42% → 55% | +13,0 | +31,0% |
| G | custo | ~12% mais lento por passo | — | −12% |
| H | `center_pen` = 0 em linha livre — labirinto | 38,7% → 75,9% (médias das 2 sementes) | +37,2 | **+96,1%** |
| H | idem — slalom | 55,05% → 84,5% | +29,5 | +53,5% |
| H | mortes no labirinto | ~32.000 → ~7.600 | — | −76,3% |
| I | Memória longa — labirinto | 75,9% → 80,6% | +4,7 | +6,2% |
| I | idem — slalom | 84,5% → 90,3% | +5,8 | +6,9% |
| I | sem memória nenhuma (labirinto / slalom) | 43,8% / 55,6% | −36,8 / −34,7 vs com memória | −45,7% / −38,4% |
| M | 6M → 60M passos — labirinto | 45,0% → 79,5% | +34,5 | +76,7% |
| M | idem — slalom | 60,2% → 90,3% | +30,1 | +50,0% |
| M | 2.048 → 8.192 robôs (60M) | tempo 10 → ~3 min | — | −70% |
| J | Equivalência `.ino` × modelo | diferença máx. 0,003 em 1.200 passos | — | — |

**Testado e descartado (perda ou sem ganho) [M]:** 120M passos (labirinto 64,2% vs 80,6% = **−16,4 pp, −20,3%**); entropia
decrescente (72,8% / 86,9%, sem ganho); normalização de retorno (77,2% / 83,6%, igual); punição ×2/×3 (81,3%/89,9% e 68,0%/90,8%, sem ganho);
treino sem currículo (81,9% / 90,8%, igual); 2 ultrassons laterais extras (+1 a +2 pp, não compensa a fiação).

## 7. Fórmulas

- Δ pp = depois − antes (quando a métrica é %).
- Δ % = (depois − antes) / antes × 100.
- Tempo: (11,2 − 15,6) / 15,6 = −28,2%. FPS: (131.001 − 167.019) / 167.019 = −21,6%.
- Mortes: (16,0 − 97,9) / 97,9 = −83,7%. Superação: (92,9 − 16,6) / 16,6 = +459,6%.

## 8. Registro de mudanças (append-only — acrescentar ao final)

Modelo de entrada:

```
### AAAA-MM-DD · título curto
- Mudança: o que mudou, arquivos.
- Métrica: nome, unidade, como medir.
- Antes → Depois: X → Y (Δ pp, Δ %)  [selo M/P/C/—]
- Efeito colateral/perda: ...
- Verificação: comando/teste/screenshot.
```

### 2026-12-19 · Criação deste relatório
- Mudança: consolida git, `history.json`, `RL-GPU-OBSTACULOS.md`, `robo-meta.js`, capturas da conversa.
- Métrica: —. Antes → Depois: — [—].
- Regra criada: todo trabalho futuro acrescenta entrada aqui e linha em `relatorio_metricas.csv`.

## 9. Lacunas conhecidas (para medir antes do relatório final)

1. **Otimização (`robo-ai-lab.js`)**: os commits de 07→16/12 não têm pontuação antes/depois registrada; os resultados ficam em localStorage/Firestore. Exportar pontuação por geração para medir [—].
2. Treino A (458,0 / 480,7) só existe em captura; reexecutar e salvar `history.json` com nome por data.
3. Giroscópio MPU-6050: comparar taxa de "volta pela mesma linha" com e sem giro.
4. RL GPU: desafios `falha`, `cruzamento`, `invertida`, `rampa`, `loop`, `ramif`, `sombra`, `verde` ainda não treinados (só `curva90` e `obst`).
5. Treino B: investigar a queda de retorno depois do update 40 e o colapso do Arduino [20,12].
6. Guardar cada `history.json` em `output/rl/historico/AAAA-MM-DD_*.json` para não perder séries.
