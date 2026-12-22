# Relatório de Mudanças, Ganhos e Perdas — RoboStorm

> **Documento vivo.** Regra permanente: toda mudança no projeto deve ser registrada aqui e em [metricas/mudancas.csv](metricas/mudancas.csv)
> (ver [.agents/rules/relatorio-mudancas.md](../.agents/rules/relatorio-mudancas.md)).
> Base para relatório e vídeo. Última atualização: **2026-12-19**.

Convenções: **pp** = pontos percentuais (diferença absoluta entre duas taxas); **Δ%** = variação relativa (`(depois − antes) / antes`).
Veredito: **GANHO**, **PERDA**, **NEUTRO** (dentro da variação), **DESCARTADO** (testado e não adotado).

---

## 1. Números gerais do projeto

| Indicador | Valor | Fonte |
|---|---|---|
| Commits no repositório | 56 (05/12 a 16/12/2026) | `git log` |
| Commits por dia | 05/12: 1 · 06/12: 15 · 07/12: 12 · 08/12: 6 · 09/12: 3 · 10/12: 4 · 12/12: 2 · 14/12: 1 · 16/12: 12 | `git log` |
| Alterações ainda sem commit | 3 arquivos, +3.327 / −175 linhas (`robo-sim.js`, `robo-ai-lab.js`, `index.html`) + pastas `scripts/`, `docs/`, `assets/img/fluxo/` novas | `git diff --stat` |
| Tamanho do código | `index.html` 9.026 · `robo-sim.js` 7.124 · `robo-ai-lab.js` 7.190 linhas | contagem de linhas |
| Código do treino RL GPU (`scripts/rl_gpu/`) | 11 arquivos Python, 4.062 linhas (`env_line.py` 1.229 · `export_ino.py` 723 · `ppo.py` 449 · `dashboard.py` 432 …) | contagem de linhas |
| Hardware de treino | NVIDIA RTX 3060 (CUDA) | logs |
| Velocidade de treino observada | 126–178 mil passos/s (linha); 246–252 mil (labirinto); ~275 mil (sumô); ~348 mil (futebol) | logs de treino |

---

## 2. Linha do tempo do desenvolvimento (git)

| Período | Entregas principais |
|---|---|
| 05–06/12 | Portal RoboStorm, visualizador 3D, simulador Arduino com raio-X; hardware configurável, 2º robô, esquema de fiação; sincronização automática de motores/sensores a partir do código `.ino` |
| 07/12 | Aba **Treino IA** (enxame + APIs de IA), arenas 900×588, evolução híbrida neuro → `.ino`, oficina CAD, 5 opções de liberdade de treino |
| 08/12 | Firebase, nova interface do simulador, balança de recompensas/penalidades, bloco de obstáculos no Resgate OBR (contorno em 6 fases), Lab didático |
| 09–10/12 | **Pista infinita** com desafios modulares (verde, rampa, beco, gargalo, sombra), velocidade de treino ao vivo (Lento/1×/3×/Turbo), fotos reais de sensores |
| 12–14/12 | Futebol com bola e times, rival do sumô, estoque da equipe, sensores laterais/traseiros, orçamento de sensores |
| 16/12 | Seletor estilo Street Fighter (18 mapas), parada automática da otimização, até 6 ultrassons, campeão herdado sem contaminação |
| 16–19/12 | **RL GPU** (PPO na RTX 3060): obstáculos, memória, exportação `.ino`; fluxo inicial em cartas; auditoria sim-to-sim |

### 2.1 Sequência cronológica completa (dia e hora)

Commits (`git log --date=format:"%Y-%m-%d %H:%M"`):

| Data e hora | Commit | Descrição |
|---|---|---|
| 2026-12-05 23:47 | `4276b00` | Publica portal RoboStorm com visualizador 3D, simulador Arduino e raio-X |
| 2026-12-06 10:48 | `fb03af6` | Adiciona modelos 3D do RoboStorm Sumô V1 e molde da roda |
| 2026-12-06 16:28 | `52d98ae` | Cards de categoria em estilo painel, medalhas nos campeonatos e topo sem textos de acervo |
| 2026-12-06 16:36 | `a6bc057` | Remove o rótulo Histórico de resultados da seção Campeonatos |
| 2026-12-06 16:38 | `5872c0c` | Cards sem barra de peso, sem botão Detalhes e sem códigos RS- |
| 2026-12-06 16:43 | `c0253ce` | Logos RoboStorm e UFCI RJ no cabeçalho; robôs sem códigos ROB-/PEC- |
| 2026-12-06 17:10 | `ff1eb6a` | Adiciona seção Competições e outros documentos (TJR 2020 e documentos de arbitragem) |
| 2026-12-06 17:52 | `14c2dd9` | Cabeçalho no mesmo padrão da página de vídeos: logo à esquerda, nome, UFCI RJ à direita |
| 2026-12-06 18:01 | `ecb638a` | Remove a seção Campeonatos |
| 2026-12-06 18:28 | `39d3307` | Adiciona hardware configurável, catálogo de sensores/bateria e 2º robô ao simulador |
| 2026-12-06 18:39 | `1d7132c` | Remove barra de rolagem duplicada e ajusta altura do estúdio no modal |
| 2026-12-06 18:56 | `3c461ec` | Add dynamic wiring schematic tab (Nano/ESP32) and eliminate modal body scrollbar |
| 2026-12-06 19:14 | `72ff762` | Auto-sync motors, 4WD, sensors, and basic actuators from Arduino code |
| 2026-12-06 19:34 | `2cf6c99` | Mirror exact per-side wheel/motor counts from Arduino code |
| 2026-12-06 21:00 | `a5e25a4` | Scale arena and X-ray canvases inside flex containers without clipping |
| 2026-12-06 21:08 | `305162e` | Auto-hide duplicated header/footer when embedded in iframe and bust script cache |
| 2026-12-07 12:47 | `bdd8684` | Add enlarged rotating 3D model and Photos hover preview popups |
| 2026-12-07 13:25 | `8985245` | Add Treino IA tab (Swarm, Gemini API refinement, Robot 2 load, Competition mode) |
| 2026-12-07 13:58 | `f5569e6` | feat(ai-lab): support DeepSeek, OpenAI, OpenRouter and Gemini API keys with auto-detection |
| 2026-12-07 15:33 | `11ed90d` | fix(ai-lab): prevent setup delay deadlock and add timeout, cancel, and live timer |
| 2026-12-07 16:10 | `b8edb26` | feat(sim+ai-lab): 900x588 arenas, 10px lines, 9 tracks, target selector, and visual swarm |
| 2026-12-07 18:51 | `6110906` | fix(ai-lab): evolve from AI code, restart swarm on arena change, longer generations |
| 2026-12-07 19:13 | `41e5061` | feat(ai-lab): add 5-option training freedom checklist (params, logic, sensors pos, +sensors, drive) |
| 2026-12-07 19:29 | `6f9efbe` | fix(ai-lab): bump max_tokens to 4096, add maze progress scoring, stagnation notice, and 3-step UI |
| 2026-12-07 20:18 | `c5c39c2` | Implement hybrid Neuro-to-.ino evolution, rotated waypoints, maze/sumo FSM parity, and API quality gate |
| 2026-12-07 20:49 | `d6de0df` | Add 3-US prudent fan obstacle steering, pose generalization, and zero-US isolation for non-wall arenas |
| 2026-12-07 21:40 | `4a4d5a1` | Add Option C 3-column CAD Robot Workshop modal and fix stale eliteSensors in Labirinto L298N |
| 2026-12-07 22:16 | `8610148` | Add always-visible Robô 1/2 X-Ray switcher, live swarm US cones, and auto-select R2 on IA completion |
| 2026-12-08 01:10 | `383832f` | Integrate Firebase Firestore and Cloud Storage sync (duapp-ea6a8) |
| 2026-12-08 19:44 | `466cff5` | Redesign Simulator UI (Option C angular HUD, icon tooltips, Avançado drawers, team logo) |
| 2026-12-08 20:26 | `8c16112` | Add icon-only balance scale drawer for adjustable AI rewards, penalties, presets, and sim-to-real noise |
| 2026-12-08 20:55 | `9e3552d` | Add arena obstacle placement tool/selector and 6-phase evolvable bypass for Resgate OBR |
| 2026-12-08 21:00 | `a3b01b9` | Remove cloud status button from category header bar |
| 2026-12-08 22:31 | `f6802de` | Add hidden Lab: didactic Arduino logic builder (no AI) |
| 2026-12-09 19:58 | `4055100` | feat: adiciona pista infinita em paisagem, pista aleatória e lógica evolutiva |
| 2026-12-09 20:29 | `1e42e91` | feat: adiciona desafios modulares aleatórios na pista infinita |
| 2026-12-09 21:34 | `9617bff` | Pista infinita: ícones p/ modo de pista, bandeja recolhível Desafios e 5 novos módulos (verde, rampa, beco, gargalo, sombra) |
| 2026-12-10 07:30 | `5aab17b` | Pista infinita: loop cursivo assimétrico, sensores IR assimétricos, desempate de bifurcação e pontuação ilimitada ao vivo |
| 2026-12-10 12:35 | `f0080dc` | Treino IA: controle de velocidade ao vivo sem interromper (Lento / 1x / 3x / Turbo) |
| 2026-12-10 18:44 | `52b6933` | Sensores: fotos reais na escolha/lista e silhuetas distintas no Raio-X |
| 2026-12-10 19:40 | `a681dba` | Simulador: remove tarja central de fim de percurso para canto superior direito discreto |
| 2026-12-12 16:16 | `777fc88` | Otimização/IA: orçamento de sensores, IA testa o próprio código em rodadas e etapas do fluxo com status |
| 2026-12-12 22:20 | `c09f560` | Simulador: futebol com bola e times, rival do sumô, desafios em mapas fixos e montagem real dos sensores |
| 2026-12-14 22:05 | `71ca446` | Estoque da equipe, robôs meta, realismo do simulador e sensores laterais/traseiros |
| 2026-12-16 13:20 | `133e967` | Seletor de Arena e Robôs estilo Street Fighter: mapa com versões, fundo temático, filtro de robôs P1 x P2 e atalho para Otimização |
| 2026-12-16 13:35 | `232ce43` | Seletor SF: trava manual P1/P2, cards limpos com prêmio Meta, Robô Base e + Novo |
| 2026-12-16 14:46 | `2b99a58` | Seletor SF: sobe botões Simular e Otimizar para faixa dos robôs ocupar 100% da largura |
| 2026-12-16 14:51 | `40774bc` | Seletor SF: miniaturas visuais dos mapas e versões na barra superior |
| 2026-12-16 14:59 | `f809eb1` | Seletor SF: 18 mapas jogáveis e miniaturas/fundos próprios para Resgate OBR, Labirinto e Slalom |
| 2026-12-16 17:26 | `b680072` | Otimização (Opção B): fluxo vertical limpo de 7 etapas sem caixa em status e ações direitas |
| 2026-12-16 18:30 | `b0260a7` | Otimização: parada automática (Auto/Rápida/Profunda) e trava anti-memorização de sensores |
| 2026-12-16 19:00 | `eba793f` | Otimização: herança real do campeão sem contaminação no elitePool e reengate de linha pós-obstáculo |
| 2026-12-16 20:21 | `1b0b9e6` | Otimização: só encerra por platô após completar a prova e aplica choque de diversidade quando trava |
| 2026-12-16 20:25 | `b9d2e01` | Otimização: duplo clique no botão Otimizar ativa treino sem limite (infinito) |
| 2026-12-16 21:07 | `d87487e` | Otimização: visão frontal garantida, checkpoint com obstáculo, escolha anti-parede e recompensa por passagem paralela |
| 2026-12-16 21:46 | `4531f6e` | fix(ai-lab): unlock up to 6 ultrasonics with lateral side-tracking and deterministic multi-lap obstacle bypass |

Arquivos modificados após o último commit (última modificação local em disco):

| Data e hora | Arquivo | Contexto |
|---|---|---|
| 2026-12-17 09:06 | `assets/js/robo-ai-lab.js` | Ajustes pós-commit na otimização |
| 2026-12-17 22:13 | `assets/js/robo-sim.js` | Ordem/ângulos dos 3 ultrassons, `lerVerdeEsq/Dir()`, funções `fmaxf/sinf/cosf`, eco da borda no Sumô |
| 2026-12-17 23:06 | `scripts/rl_gpu/ppo.py` | Reset do melhor checkpoint pós-currículo e otimizações PPO |
| 2026-12-18 19:41 | `index.html` | Texto "Peso máx." → "Máx." nos cards e cabeçalho de categoria |
| 2026-12-18 20:45 | `scripts/rl_gpu/sim_core.py` | `linear_speed_mult` e `omega_bias` (física de rampa) |
| 2026-12-18 20:53 | `scripts/rl_gpu/env_sumo.py` | Escala real do dohyô (2,23 m) e cone de 3 sub-raios |
| 2026-12-18 20:58 | `scripts/rl_gpu/env_soccer.py` | Campo real 3,73 × 2,32 m, obs unificada e recompensa sem punição por bola recuando |
| 2026-12-19 05:25 | `scripts/rl_gpu/export_ino.py` | Exportação `.ino` alinhada (sinal do giroscópio, `IR_MAX=845`, `verde`, `detourYaw`, `usHist`) |
| 2026-12-19 07:31 | `scripts/rl_gpu/env_line.py` | Física/sensores sim-to-sim, memória curta/longa, campo de distância |
| 2026-12-19 08:14 | `docs/RL-GPU-OBSTACULOS.md` | Consolidação dos invariantes e métricas de obstáculos/slalom/labirinto |

---

## 3. Ganhos e perdas do RL GPU — obstáculos, slalom e labirinto (16/12)

Todas as taxas = **blocos superados em avaliação determinística de 30 s** (ESP32 [32,16], 60M passos, salvo indicação). Origem: [RL-GPU-OBSTACULOS.md](RL-GPU-OBSTACULOS.md).

| ID | Mudança | Métrica | Antes | Depois | Δ pp | Δ% | Veredito |
|---|---|---|---|---|---|---|---|
| R01 | Memória de desvio + leque US 124° + bônus de retorno à linha + PPO 64/0,995 | Obstáculos superados | 16,6% | 92,9% | +76,3 | +459,6% | **GANHO** |
| R01b | idem | Mortes em obstáculos | 97,9% | 16,0% | −81,9 | −83,7% | **GANHO** |
| R02 | CUDAGraph, fila de pistas, reset parcial | Velocidade de treino | 1,0× | 2,4× | — | +140% | **GANHO** |
| R03 | Memória curta (slalom) | Superados | 42,5% | 53,8% | +11,3 | +26,6% | **GANHO** |
| R03b | Memória curta (labirinto) | Superados | 51,7% | 47,4% | −4,3 | −8,3% | **NEUTRO** |
| R04 | Correção da contramão (sem memória) | Slalom | 26,4% | 42,5% | +16,1 | +61,0% | **GANHO** |
| R04b | Correção da contramão (com memória) | Slalom | 33,3% | 42,0% | +8,7 | +26,1% | **GANHO** |
| R05 | Ultrassom fiel às paredes | Labirinto | 22,0% | 38,7% | +16,7 | +75,9% | **GANHO** |
| R05b | idem | Slalom | 42,0% | 55,0% | +13,0 | +31,0% | **GANHO** |
| R05c | idem (custo) | Passos/s | 217 mil | 191 mil | −26 mil | −12,0% | **PERDA** aceita |
| R06 | Sem punição de eco central (sem linha) | Labirinto (média 2 sem.) | 38,7% | 75,9% | +37,2 | +96,1% | **GANHO** |
| R06b | idem | Slalom (média 2 sem.) | 55,05% | 84,5% | +29,45 | +53,5% | **GANHO** |
| R06c | idem | Mortes no labirinto | 32 mil | 7,6 mil | −24,4 mil | −76,3% | **GANHO** |
| R07 | Memória longa (obs 30) | Labirinto | 75,9% | 80,6% | +4,7 | +6,2% | **GANHO** |
| R07b | idem | Slalom | 84,5% | 90,3% | +5,8 | +6,9% | **GANHO** |
| R07c | Memória temporal × nenhuma | Labirinto | 43,8% | 80,6% | +36,8 | +84,0% | **GANHO** |
| R07d | idem | Slalom | 55,6% | 90,3% | +34,7 | +62,4% | **GANHO** |
| R08 | Arduino UNO [20,12] vs ESP32 [32,16] | Labirinto / Slalom | 80,6 / 90,3% | 80,4 / 90,4% | −0,2 / +0,1 | ≈0% | **EQUIVALENTE** |
| R11 | 6M → 60M passos | Labirinto | 45,0% | 79,5% | +34,5 | +76,7% | **GANHO** |
| R11b | 6M → 60M passos | Slalom | 60,2% | 90,3% | +30,1 | +50,0% | **GANHO** |
| R11c | 2.048 → 8.192 robôs paralelos | Tempo de treino | ~10 min | ~3 min | −7 min | −70% | **GANHO** |
| R12 | Equivalência modelo × `.ino` | Diferença máxima de ação | — | 0,003 | — | — | **VERIFICADO** |

### Testado e descartado (não adotar sem nova medição)

| ID | Experimento | Resultado (labirinto) | Referência | Δ pp | Veredito |
|---|---|---|---|---|---|
| R09 | 2 ultrassons laterais extras (±90°) | 82,2% | 80,6% | +1,6 | **DESCARTADO** (não compensa fiação/tempo no UNO) |
| R10 | Entropia decrescente | 72,8% | 75,9% | −3,1 | **DESCARTADO** |
| R10b | 120M passos (memória curta) | 64,2% | 75,9% | −11,7 | **DESCARTADO** (piorou) |
| R10c | Punição de batida ×3 | 68,0% | 80,6% | −12,6 | **DESCARTADO** (piorou) |
| R10d | Sem currículo | 81,9% | 80,6% | +1,3 | **NEUTRO** |

---

## 4. Sessão de 17/12 — desvio de obstáculo e auditoria sim-to-sim

### 4.1 Robô batia no primeiro obstáculo (causas e efeito medido)

| ID | Mudança | Métrica | Antes | Depois | Δ | Δ% | Veredito |
|---|---|---|---|---|---|---|---|
| S01 | Ordem/ângulos dos 3 ultrassons por nome (`D4/D8/D12` = −25°/0°/+25°) em `robo-sim.js` | Colisão no 1º obstáculo (teste ao vivo) | sim (1/1) | não (0) | −1 | −100% | **GANHO** |
| S02 | Correção do exploit de ficar parado | Velocidade média no teste | 0,008 m/s | 0,467 m/s | +0,459 | +5.737% | **GANHO** |
| S03 | Cone de 3 sub-raios por HC-SR04 | Episódios encerrados (512 robôs × 600 passos) | 1.705 | 1.443 | −262 | −15,4% | **GANHO** |
| S03b | idem | Velocidade média | 0,467 | 0,399 m/s | −0,068 | −14,6% | **PERDA** (mais cautela) |
| S04 | 2M → 5M passos | Retorno final | 35,11 | 49,43 | +14,32 | +40,8% | **GANHO** (pico 73,08) |

Causas corrigidas: (1) sensores embaralhados `[D12,D4,D8]` no simulador; (2) recompensa permitia ficar parado diante do obstáculo; (3) o "melhor checkpoint" era gravado na fase fácil do currículo.

### 4.2 Auditoria sim-to-sim (treino GPU × simulador JS) — bugs encontrados

| Área | Bug | Efeito | Correção |
|---|---|---|---|
| Giroscópio | Sinal invertido (Python anti-horário +, canvas horário +) | Giro lido ao contrário | Inversão em `export_ino.py`; `lastOmega` após desvio da rampa |
| IR base | Barra/perfil diferentes; `IR_MAX=900` comprimia o preto | Rede treinada em sinal diferente do real | `IR_MAX=845`, perfil *flat-top*, geometria da barra igual |
| `falha` | Zerava os 8 sensores pelo centro do robô | Lacuna irreal | Máscara por sensor |
| `invertida` | `lastErr` invertia o sinal | Perda da memória de linha | Detecção de fundo invertido |
| `cruzamento` | Pico falso de +0,22 | Rede explorava artefato | Cruzamento geométrico |
| `ramif`, `loop` | Bifurcação inexistente; teleporte de waypoint | Desafio não treinado | Ramo auxiliar; busca local |
| `rampa` | Velocidade e giro escalados juntos; sem desvio lateral | Física diferente | `linear_speed_mult` + `omega_bias` |
| Bumper | Só valia no passo terminal e era zerado no reset | Rede nunca via `1,0` | Bumper frontal antecipado |
| `verde` | Exportado sempre `0,0` | Sensor morto | `lerVerdeEsq/Dir()` no simulador |
| Sumô | Arena do treino 2,9× menor; eco fantasma da parede externa | Rede errava distâncias | Escala real; eco da parede bloqueado |
| Futebol | `fmaxf/sinf/cosf` inexistentes; sinais invertidos | **Travava ao iniciar (100%)** | Funções adicionadas; sinais corrigidos |

### 4.3 Bateria de treinos da auditoria (RTX 3060)

| ID | Modalidade | Tentativa | Retorno | Detalhe | Veredito |
|---|---|---|---|---|---|
| S05 | Pista IR (9 desafios + gyro + verde, 3M) | única | pico **+258,34** | duração 1.007; fora da pista 100% → 21,8% | **GANHO** |
| S06 | Sumô (escala real, 2,5M) | única | +47,26 | vitórias 0% → **96,9%**; derrotas 0,0% (oscilou: 6,9% na atualização 36) | **GANHO** |
| S07 | Labirinto | 1: corredor curto | +3,51 | duração 117 | — |
| S07 | Labirinto | 2: corredor contínuo + penalidade lateral | −30,62 | penalizava paredes laterais | **PERDA** |
| S07b | Labirinto | 3: penalidade só no eco central | **+16,53** (pico 21,32) | duração 199 | **GANHO** |
| S08 | Futebol | 1: campo real | −32,46 | duração 256 | — |
| S08 | Futebol | 2: curriculum mais suave | −38,73 | duração 682, fora 33% | **PERDA** |
| S08b | Futebol | 3: sem punição por bola recuando | **−2,76** | duração 666 | **GANHO** (ainda negativo) |

Observação: o retorno negativo do Futebol e do Labirinto (taxa "fora da pista" ≈ 99%) **não** significa fracasso de aprendizado em si — a métrica "off" inclui colisão/gol sofrido — mas indica que ambos ainda precisam de mais passos ou ajuste antes de serem considerados prontos.

### 4.4 Validação ao vivo no simulador (0 erros de console nos 4 modelos)

| Modelo | Sensores detectados | Comportamento observado |
|---|---|---|
| Pista IR | `A0..A7` + `I2C` (MPU-6050) | Cruzou falhas, rampa e faixa invertida |
| Labirinto | `A0..A7`, `D4/D8/D12`, `D7` (bumper) | Navegou pelas paredes com 3 cones |
| Sumô | `A0/A1`, `D4/D8/D13` | Sem eco fantasma; venceu 4 × 0 contra o Rival Fácil |
| Futebol | `D4/D8/D12`, `I2C` | Moveu-se ativamente; sem `ReferenceError` |

---

## 5. Interface (sem métrica numérica)

| Data | Mudança |
|---|---|
| 16–19/12 | Fluxo inicial em cartas (Manual / Otimizar / RL GPU), seleção de mapa, código inicial; home com cartas Duelo e Simulador sem caixas internas; seletor tema claro/escuro (lua/sol); cards de categoria |
| 18/12 | Texto "Peso máx." → "Máx." nos cards e no cabeçalho de categoria (`index.html`); grama é massa, e a unidade já indica a grandeza |

---

## 6. Pendências e riscos conhecidos

- Futebol ainda com retorno negativo (−2,76) e Labirinto com "fora da pista" ≈ 99% na bateria de 17/12 — **não foi feita nova validação visual depois da última rodada** (limite pedido: não rodar mais treinos).
- Os logs brutos da bateria de 17/12 (`output/rl/audit_*`) foram **apagados**; os números acima vêm dos logs exibidos na sessão e estão preservados em [metricas/mudancas.csv](metricas/mudancas.csv).
- Medições de R03–R11 vêm do documento `RL-GPU-OBSTACULOS.md` (sementes 1–3); a variação entre sementes é de ≈ ±1 pp em 60M passos.
- O documento `RL-GPU-OBSTACULOS.md` cita memória temporal valendo "~30 pontos"; a conta direta com os mesmos números dá 36,8 pp (labirinto) e 34,7 pp (slalom).

---

## 7. Como alimentar este relatório

1. Acrescente uma linha em [metricas/mudancas.csv](metricas/mudancas.csv) com: `id,data,area,mudanca,metrica,antes,depois,delta_pp_ou_abs,delta_pct,veredito,fonte`.
2. Reflita a mudança na seção correspondente deste arquivo (tabela com antes/depois, Δ e veredito).
3. Perdas, descartes e custos (ex.: queda de velocidade) entram com a mesma importância dos ganhos.
4. Mudança sem métrica (visual/texto) vai na seção 5, com data e descrição.
