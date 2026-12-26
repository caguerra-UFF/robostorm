# RoboStorm — Relatório Mestre de Mudanças, Ganhos e Perdas

> **Documento único e vivo.** É a base de verdade para o relatório final e para o vídeo.
> Última atualização: **2026-12-26 06:05** (fuso -03:00). Dados em [metricas/mudancas.csv](metricas/mudancas.csv) (resumo por mudança)
> e [metricas/experimentos-rl-gpu.csv](metricas/experimentos-rl-gpu.csv) (um treino por linha).
> Invariantes técnicos do RL (o que não pode ser desfeito): [RL-GPU-OBSTACULOS.md](RL-GPU-OBSTACULOS.md).
> Versões anteriores e fundidas neste documento: pasta [arquivo/](arquivo/).

## Índice
1. Como usar, regra de manutenção, selos e réguas
2. Resumo executivo
3. Linha do tempo (dia e hora)
4. RL GPU — velocidade de treino
5. RL GPU — seguidor de linha com obstáculos, resgate, sumô e futebol
6. RL GPU — slalom e labirinto (fase 1 e fase 2)
7. RL GPU — auditoria sim-to-sim e treinos de 17/12
8. Simulador do site, IA do laboratório, interface e robôs meta
9. Perdas, reversões e experimentos descartados
10. Situação consolidada
11. Pendências e lacunas de medição
12. Lições para o relatório e o vídeo
13. Fórmulas
14. Registro cronológico de entradas (append-only) e modelo

---

## 1. Como usar, regra de manutenção, selos e réguas

### 1.1 Regra permanente (única; vale para qualquer agente ou ferramenta)
Toda mudança no projeto — código, treino RL/Otimização, simulador, site, interface, texto, hardware, dados ou documentação — **deve ser registrada na mesma sessão**, assim:
1. **Entrada** no [§14](#14-registro-cronológico-de-entradas-append-only-e-modelo) (modelo no fim) e **linha(s)** em [metricas/mudancas.csv](metricas/mudancas.csv); cada treino/avaliação entra também em [metricas/experimentos-rl-gpu.csv](metricas/experimentos-rl-gpu.csv) com o log de origem.
2. **Dia e hora** (fuso -03:00) na linha do tempo do §3 e nas colunas `data`/`hora` das planilhas (hora = fim do lote, pela data do arquivo de log; edição sem log = intervalo).
3. **Conteúdo mínimo:** arquivos, configuração (modo, passos, rede, robôs em paralelo, semente), métrica e como foi medida, **antes → depois com Δ pp e Δ %**, FPS, se está **confundida** com outra mudança, **régua** de medição (§1.3), decisão (mantida/revertida e por quê) e verificação (comando, teste ou captura).
4. **Comparar sempre com a mesma semente e a mesma base.** Se a forma de avaliar mudar, **reavaliar os checkpoints anteriores** antes de comparar.
5. **Perdas, custos (queda de velocidade), neutros e descartados** entram com o mesmo peso dos ganhos.
6. **Honestidade:** só números medidos ou lidos de arquivos; usar os selos abaixo; nunca estimar sem avisar. O que não foi medido vai para o §11.
7. **Não perder séries:** antes de sobrescrever `history.json` ou `output/rl/...`, copiar para `output/rl/historico/AAAA-MM-DD_*`.
8. **Nunca facilitar** o mapa, os obstáculos, corredores, adversário ou as punições de colisão; se algo ficar mais difícil, registrar como "reinício de baseline".
9. **Commit só quando o usuário pedir.**
10. **Um relatório só:** não criar outros; ao encerrar uma tarefa, citar na resposta final a entrada do §14 que foi acrescentada.
11. **Validar no navegador** conforme o §1.5 antes de recomendar ou substituir um modelo, anunciar ganho na plataforma ou dar uma falha de pista como resolvida.

### 1.2 Selos de confiança
| Selo | Significado |
|---|---|
| **[M]** | Medido e registrado em arquivo do projeto (log, `history.json`, `.csv`, `git`, teste). |
| **[P]** | Visto em captura de tela enviada na conversa; o arquivo original foi sobrescrito. |
| **[C]** | Calculado a partir de números [M]/[P] (fórmulas no §13). |
| **[—]** | Não medido. Não há número; não foi estimado. |

Veredito nas planilhas: **GANHO**, **PERDA**, **NEUTRO** (dentro da variação), **DESCARTADO** (testado e não adotado), **VERIFICADO**, **EQUIVALENTE**.

### 1.3 Condições e réguas de medição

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
- **Régua honesta** (a partir da mudança F, §6): o bloco só conta se o robô chegou a ele no sentido da pista, e mais de 1 s
  na contramão encerra o episódio. Quando necessário, os checkpoints antigos foram **reavaliados** com a régua nova.
- A régua antiga **não foi refeita** para `line` com obstáculos (92,9%), `resgate` e `soccer`; ver a nota de regressão no §6.

**Condições da fase 2 (§6):** 4096 robôs em paralelo (8192 onde indicado), avaliação de 30 s com 4096 robôs, `seed=123`
na avaliação, sementes de treino 1, 2 e 3, 20M/60M/120M passos, recompensas e mapas como descritos em cada linha.

**Limitações honestas:**
- Na fase 1 (seções 2 e 3) cada número é **1 treino com 1 semente**; na fase 2 (seção 7) há 2 ou 3 sementes quando indicado.
  Diferenças de ~±3 p.p. podem ser ruído (a variação entre sementes medida foi de ~1 a 5 p.p., mais no labirinto).
- Alguns testes mudaram **mais de uma coisa ao mesmo tempo** (ex.: 10M → 20M passos junto com ajuste de recompensa); isso está marcado como *confundido*.
- "Superados" = obstáculos passados ÷ obstáculos encontrados. "Mortes no obstáculo" = fim de episódio por saída de pista/colisão a < 20 cm de um obstáculo.
- `best_ret`/`eval_ret` **não são comparáveis entre versões** quando a recompensa mudou.

### 1.4 Esquema das planilhas
- `metricas/mudancas.csv`: `id,data,hora,area,mudanca,metrica,antes,depois,delta_pp_ou_abs,delta_pct,veredito,selo,fonte`.
- `metricas/experimentos-rl-gpu.csv`: `etapa,log,tag,regua_de_medicao,passos_milhoes,obs_dim,parametros_ator,fps_treino,segundos_treino,blocos_superados_pct,mortes_no_obstaculo_pct_dos_episodios,mortes_total,timeouts_completou_30s,mortes_outras_longe_do_bloco,retorno_treino,observacao,fim_do_lote_data_hora_-03:00`.
- Logs brutos da fase 2: `%TEMP%\claude\...\scratchpad\rlbench\*.log` (cópia dos valores no CSV de experimentos).

### 1.5 Validação obrigatória no navegador

Aplica-se a RL GPU, Otimização, firmware exportado e correções do simulador que afetem uma corrida. Pode-se treinar e guardar candidatos. **Sem execução na interface e revisão visual, registrar “pendente de validação no navegador”**. Não aprovar, recomendar para competição ou promover o candidato a padrão da galeria. A validação de um modelo não se transfere a outra placa, firmware, montagem ou mapa.

1. **Definir o teste antes da largada.** Registrar versão, placa, motor, bateria, sensores, modalidade, mapas, desafios, duração, número de tentativas e critério de sucesso. Incluir pistas fáceis, difíceis e inéditas, além do caso relatado. Para Segue-Linha cobrir reta, curva, obstáculos consecutivos e cone dos dois lados, em modos fixo, aleatório e infinito quando aplicáveis. Separar os resultados por cenário. Verificar se o ganho no caso difícil preserva o desempenho nas pistas fáceis.
2. **Repetir o uso normal.** Abrir o site no Chrome em perfil limpo, percorrer os controles visíveis, escolher mapa e programa e clicar em R1 no cartão escolhido. Para outros fluxos, usar o botão ou a importação que o usuário utiliza. Testar R2 e ambos quando afetados. Confirmar código, kit, velocidade 1× e desafios carregados. Usar renderização e relógio naturais, ruído normal e sorteio do site. Preservar a primeira tentativa de cada modelo, inclusive falhas. Repetir em pistas novas. Se o problema ocorrer após trocar robô ou mapa, repetir também essa sequência sem recarregar a página.
3. **Observar a corrida.** Gravar vídeo ou capturas da largada, manobras, falhas e fim. Assistir ao material e conferir o trajeto com o placar. Examinar colisões, saída real ou indevida, retomada da faixa correta no sentido certo, contramão, travamentos e atalhos. Guardar semente quando disponível, tempo, distância, motivo do fim e caminhos das evidências. Uma divergência entre imagem e placar exige investigação e novo teste antes de aceitar a métrica.
4. **Medir o objetivo da prova.** Em circuito, exigir percurso completo na ordem e direção corretas. Na pista infinita, observar por 60 s ou até o fim, informar duração, avanço e falhas. Sobreviver parado não basta. Nos jogos, registrar o resultado contra o adversário definido. Separar blocos superados na GPU, retomadas locais e corridas bem-sucedidas no navegador, sempre com numerador e denominador. Não inferir uma taxa geral de uma única tentativa, de aberturas repetidas ou de trechos selecionados.
5. **Comparar e decidir.** Além da execução natural, comparar referência e candidato nos mesmos mapas, sementes e condições. Para RL com obstáculos manter também `eval_obst.py`. Ensaios com `_tick` controlado, renderização desligada, ruído fixado, injeção de código ou `applyCodeToRobot` direto servem para diagnóstico. Nenhum deles substitui o item 2. Investigar falhas, guardar perdas e tentativas inconclusivas e repetir o fluxo após ajustes. Se a regra mudar, reavaliar a referência. Registrar no §14 a decisão por cenário, limitações e evidências. Aprovação no simulador não comprova desempenho em placa física.

O [guia de treino](../scripts/rl_gpu/README.md) descreve a coleta automatizada. A revisão das imagens e a decisão continuam obrigatórias.

---

## 2. Resumo executivo

- **56 commits em 9 dias com atividade** (05→16/12/2026): 362.319 linhas inseridas e 3.690 removidas no histórico commitado [M]. Há ainda
  alterações **não commitadas** (+3.327 / −175 linhas em `index.html`, `robo-sim.js`, `robo-ai-lab.js`) [M].
- Maior ganho medido: **superação de obstáculos no RL GPU 16,6% → 92,9% (+76,3 pp, +459,6%)** e mortes em obstáculos
  **97,9% → 16,0% (−83,7%)** [M, `docs/RL-GPU-OBSTACULOS.md`].
- Maior alavanca isolada no labirinto: desligar a punição de eco central (item H): **38,7% → 75,9% (+37,2 pp, +96,1%)** [C].
- Maior perda medida: no último treino registrado, o retorno médio **caiu depois do pico** (ESP32 −82,6%; Arduino −91,7%) e o
  Arduino terminou com **0,7%** na pista (§7) [C].
- Maioria das mudanças de interface/simulador (commits de 06→14/12) **não tem métrica de desempenho** [—]: são entregas funcionais.

**Placar da fase 2 (slalom e labirinto, régua honesta, 60M passos, média de 2 sementes):**

| Modo | Antes (campeões antigos reavaliados) | Depois | Ganho |
|---|---|---|---|
| Labirinto | 20,2% | **80,6%** | +60,4 p.p. (×4,0) |
| Slalom | 33,3% | **90,3%** | +57,0 p.p. (×2,7) |

Arduino UNO com a rede padrão `[20,12]` (898 parâmetros): 80,4% / 90,4% — igual ao ESP32. Detalhes e causas no §6.

---

## 3. Linha do tempo (dia e hora)

### 3.1 Commits (`git log`, 56 commits)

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

Commits por dia: 05/12: 1 · 06/12: 15 · 07/12: 12 · 08/12: 6 · 09/12: 3 · 10/12: 4 · 12/12: 2 · 14/12: 1 · 16/12: 12 [M].

### 3.2 Trabalho sem commit (data de modificação dos arquivos)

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
| 2026-12-19 08:12–08:14 | Consolidação dos relatórios e regras (`docs/RELATORIO_MUDANCAS.md`, `docs/relatorio_metricas.csv`, `docs/RELATORIO-MUDANCAS-E-RESULTADOS.md`, `docs/metricas/mudancas.csv`, `docs/RELATORIO-EVOLUCAO-RL-GPU.md`, `docs/metricas/experimentos-rl-gpu.csv`, `docs/RL-GPU-OBSTACULOS.md`) |

Commits por dia (pico: 06/12 = 15; 07/12 = 12; 16/12 = 12) [M].

### 3.3 Sessão de RL GPU de 16 a 18/12 (carimbos recuperados de `git log`, `output/rl/` e `scratch/*.log`, -03:00)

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

### 3.4 Fase 2 — slalom e labirinto (lotes de 18/12 22:10 a 19/12 08:14; hora de término)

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
| 2026-12-19 01:30 | Folga ao lado do bloco (`folga.py`): mediana 10,7 cm, mapa não é impossível | §6 etapa F |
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
| 2026-12-19 17:05 | Aba RL: botões "→ R1/R2" dos treinos prontos, ultrassons a ±50° como no treino, obstáculos do treino na pista, treino com obstáculo força ultrassom | ver §14 |
| 2026-12-19 17:48 | Teste dos 11 treinos prontos dentro da plataforma (5 pistas fixas, 60 fps): todos travam na maioria das pistas | ver §14 |
| 2026-12-19 18:20 | Treinos prontos funcionando com o site aberto pelo disco (file://) | 0/33 → 33/33 botões |
| 2026-12-19 18:35 | Montagem dos ultrassons testada (6 posições, sem ganho) e "ré de segurança" nos `.ino` exportados | casas visitadas +9% |
| 2026-12-19 18:45 | Mapa Misto infinito (linha → labirinto → cones, sempre variando) no site e no treino da RL | ver §14 |
| 2026-12-19 18:54 | Treinos no Mapa Misto (60M, 200M e v2 com regras do site) e teste no site | 1,4 m → 14,6 m no site |
| 2026-12-19 19:55 | Misto "campo" no treino (faixa aberta, portões, 3–6 trechos sorteados, especialistas) e seletor de especialistas no `.ino` | ver §14 |
| 2026-12-19 20:02–20:50 | Bateria de 12 treinos no Mapa Misto (9 variações + 3 especialistas) | ver §14 |
| 2026-12-19 21:20 | Avaliação no site (24 pistas): v3 campo publicado; seletor publicado como experimental | 10,2 → 16,8 m (+65%) |
| 2026-12-19 22:45 | Diagnóstico das mortes do v3 no site (vídeos): meia-volta perto da borda branca e entrada no trecho de linha longe da linha | ver §14 |
| 2026-12-19 23:41 | Treino "campo igual ao site" (parede além da borda, 2,25 m, densidade de cones e portões do site) — 2 baterias, 9 treinos | cones: batidas −69%, trechos de cones +91%; linha piorou; v3 mantido |
| 2026-12-20 06:54 | Seletor v3 (linha) + J2 (campo) publicado no lugar do seletor antigo | avanço 16,0 → 17,0 m (+6%); completam 60 s 15 → 22 de 48 (+47%) |
| 2026-12-20 11:55 | Calibração do IR na largada + troca sem depender da cor do chão + treino com campo branco sorteado (seletor calibrado publicado) | 4 cenários: 8,3 → 13,6 m (+64%) sobre o v3 |
| 2026-12-20 12:04 | R2 no Mapa Misto: não vê mais o R1 como bloco na linha única e usa o mesmo motor do treino (TT) | R2 cair na largada: 100% → 0%; avanço do R2 1,0 → 11,5 m (v3) |
| 2026-12-20 12:06 | Aba RL: seção "Melhores treinos prontos (download)" passou a se chamar "Pré-treinados (prontos para carregar direto)" | só texto, sem métrica |
| 2026-12-21 20:28–20:29 | Primeiras tentativas no Chrome com os cartões atuais de Segue-Linha infinito | ESP32 bateu a 1,8 m. Arduino chegou a 21,0 m na janela de 60 s em outra pista. |
| 2026-12-21 20:32–20:35 | N70 · Validação obrigatória no navegador e coleta de vídeo por tentativa | §1.5 e §14. O Arduino saiu da linha em curva livre na clássica apesar de continuar ativo. |
| 2026-12-25 16:58 | N74 · StormLine V1 procura a linha quando nenhum sensor a vê | Primeira volta na clássica 0/80 → 75/80 e em Curvas 90° 0/20 → 20/20. Pode voltar pelo S no bico da clássica. Só simulação. |
| 2026-12-25 18:08 | N75 · Caderno do Colab com a plataforma dentro e botão na aba RL GPU | T4: 191 a 200 mil passos/s; dois alvos de 6 milhões de passos em 69 a 72 s |
| 2026-12-25 20:15 | N76 · "→ R1" do RL não grava a montagem da rede no cadastro do robô | A montagem salva continua igual depois de recarregar, e ↺ Manual a devolve. |
| 2026-12-25 20:15 | N77 · ▶ Otimizar na pista infinita encerra a geração em 120 s | Antes ficava na geração 1. Em 60 s na arena, 37,5 m → 54 m. |
| 2026-12-25 20:15 | N78 · Slalom liga Sensores quando o robô não tem ultrassom | Percurso completo na arena, em 4 pistas fixas, 0/120 → 55/120. O Slalom infinito ficou de fora. |
| 2026-12-25 20:15 | N79 · Mapa Misto treina como pista de linha com obstáculos | Avanço na arena 1,1 m → 12 a 15 m em 4 de 5 treinos. Nenhuma corrida aguentou 60 s. |
| 2026-12-25 22:45 | N80 · Treino do Slalom acaba na chegada | Antes a nota premiava dar voltas por fora dos cones depois da prova. |
| 2026-12-25 22:45 | N81 · Memória de direção no Slalom, com giroscópio | Percurso completo na arena, em 5 pistas, 165/450 → 391/450. Labirinto e chicane ainda falham em 3 de cada 10. |
| 2026-12-25 22:45 | N82 · Dois modos no Mapa Misto, linha e campo | Vivos aos 60 s, 2/90 → 60/90. Mediana de 2 a 13 m → 35 a 39 m. |
| 2026-12-25 22:45 | N83 · Slalom infinito com Sensores, e correção do N78 | Vivos aos 60 s, 0/90 → 47/90. O 18/30 do N78 estava errado. |
| 2026-12-25 22:45 | N84 · Oito tentativas descartadas no Slalom e no Misto | ver §14 |
| 2026-12-26 06:05 | N85 · Espelho do simulador do site para treinar RL | 108 pistas conferidas, trajetos com até 2 px de diferença. |
| 2026-12-26 06:05 | N86 · RL do Slalom em pista aberta | Percurso completo em 5 pistas, 15/150 → 130/150. Slalom infinito, 11/60 → 59/60 vivos aos 60 s. |
| 2026-12-26 03:20 | N87 · RL do Mapa Misto com rede única | Vivos aos 60 s em 90 pistas novas, 33/90 → 87/90. |
| 2026-12-26 06:05 | N88 · Tentativas descartadas na RL do Slalom e do Misto | ver §14 |
| 2026-12-26 06:05 | N89 · Cartões novos na galeria e giroscópio na ficha | As redes antigas continuam na galeria. |
---

## 4. RL GPU — velocidade de treino (zero impacto na matemática do PPO)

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

## 5. RL GPU — seguidor de linha com obstáculos, resgate, sumô e futebol

### Linha com obstáculos (6M passos, ESP32 `[32,16]`, salvo indicação) — régua antiga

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

### Resgate, sumô e futebol

### `resgate` (10M, rollout 64)
83,9% superados · 25,0% mortes no obstáculo · 284 timeouts · retorno 57,7 · 151.092 FPS. Herdou as correções do `line` (obs_dim 16). Não reotimizado.

### `sumo` (self-play)

| # | Mudança | Resultado | Observação |
| :-: | :--- | :--- | :--- |
| 0 | Original (10M) | vitórias 0% · derrotas 1,4% · retorno 70,1 | **Reward hacking:** `+0,08·contato + 0,04·facing` = +0,12/passo ≈ +72 por episódio > +10 da vitória → robô fica abraçado ao rival |
| 1 | Recompensa: vitória/derrota ±25, remove farm de contato/facing, −0,025/passo | treino 3,2% vitórias · vs script 0,6% / 0,0% / **99,4% empate** | Reward hacking removido; sobrou deadlock físico |
| 2 | Física de colisão: empurrão 0,45→0,85, deflexão angular em impacto lateral, amortecimento de quem perde (simétrico) | treino 15,3% / 10,7% · **vs script 99,3% vitórias · 0,2% derrotas · 0,5% empate** (n=9.526) · 289.883 FPS | **+98,7 p.p.** de vitórias vs. o passo 1 |

### `soccer`

| # | Mudança | Gols | Sofridos | Empate | Observação |
| :-: | :--- | :---: | :---: | :---: | :--- |
| 0 | Original (10M) | — | 43,7% | — | retorno 5,9 |
| 1 | Horizonte longo + toque só "atrás da bola" + penalidade de chute para trás + gol ±25/−20 | 0,9% | 55,9% | 43,2% | Ultrassom misturava `min(parede, rival, bola)`: parede mascarava a bola |
| 2 | **Separação do eco da bola** (ultrassom baixo 4 cm × alto 9 cm, bola = `dLow < dHigh − 2 cm`) + leque ±40° | **25,0%** | 27,4% | 47,6% | **+24,1 p.p.** de gols |
| 3 | + shaping de progresso (`min −0,06, max 0,06 × 14`), −0,015/passo, 20M passos, `.ino` baixo+alto sincronizado | **26,4%** | **19,9%** | 53,7% | `INO_OK` 296 linhas. *Confundido: 10M→20M + shaping* |

---

## 6. RL GPU — slalom e labirinto

### Fase 1 (régua antiga; 10M–20M passos, 2048 robôs)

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



### Fase 2 (régua honesta; 60M passos, 4096 robôs, 2 a 3 sementes)

**Placar geral** (60M passos, ESP32 `[32,16]` salvo indicação, avaliação de 30 s, média das sementes; "superados" = blocos passados ÷ blocos encontrados):

| Etapa | O que mudou | Labirinto | Δ p.p. | Slalom | Δ p.p. |
| :-: | :--- | :---: | :---: | :---: | :---: |
| 0 | Campeões antigos (memória curta), **reavaliados na régua honesta** | 20,2% | — | 33,3% | — |
| F | Contramão deixa de render bônus e encerra o episódio | 21,6% | +1,4 | 42,3% | +8,9 |
| G | Ultrassom fiel às paredes do corredor | 38,7% | **+17,1** | 55,1% | **+12,8** |
| H | Desliga a punição por eco central próximo | 75,9% | **+37,2** | 84,5% | **+29,5** |
| I | Memória longa (`obs_dim` 25 → 30) | **80,6%** | +4,7 | **90,3%** | +5,8 |
| | **Acumulado** | **×4,0** | **+60,4** | **×2,7** | **+57,0** |

Cada linha foi medida com 2 sementes (1 e 2) sobre o ponto anterior; detalhes e brutos em [metricas/experimentos-rl-gpu.csv](metricas/experimentos-rl-gpu.csv).
O mapa, os blocos, os corredores e as punições de colisão **não foram alterados** em nenhuma etapa (regra permanente).

#### Etapa E — Memória temporal curta (pilha de quadros) — régua antiga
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

#### Etapa E1b — Tentativas no labirinto antes do diagnóstico (régua antiga, 60M)
Memória curta 47,4 / 39,4% · memória longa 42,4 / 43,4% · rede `[64,32]` 47,7 / 51,6% · 120M passos 47,2 / 48,5%.
**Nada saía de 39–52%**: o padrão de "tudo empata" indicava um problema de base, não de capacidade, memória ou tempo. Isso motivou o diagnóstico abaixo.

#### Etapa F — A trapaça da contramão (+1,4 labirinto / +8,9 slalom)
- **Diagnóstico:** aos 6 s de prova, **90–93%** dos robôs vivos andavam no sentido contrário da pista (no labirinto, 70,7% do tempo total virados). Mediana da primeira meia-volta: 2,5 s.
  O bônus de bloco superado (+6) valia para quem estivesse "do lado de lá" do bloco — inclusive vindo pela contramão — e o bônus de linha valia nos dois sentidos.
- **Correção:** bloco só conta se o robô esteve antes dele; bônus de linha só com avanço; > 1 s com rumo a > 110° da pista encerra o episódio.
- **Efeito na avaliação dos antigos:** slalom 26,4% / 33,3% (sem / com memória) e labirinto 19,7% / 20,2% — **os campeões "de ~50%" na verdade superavam 20–33%**.
- Treinados de novo: slalom 42,5 / 42,0%, labirinto 22,0 / 21,2% (`[64,32]` 23,5 / 23,0%). Mortes por contramão passam a ser 63% (labirinto) e 45% (slalom) do total.
- Nota: o número de mortes por avaliação **sobe** (labirinto 10.838 → 41.436) porque agora a contramão encerra o episódio cedo; não é piora, é contabilidade diferente.

#### Etapa G — Ultrassom fiel às paredes (+17,1 labirinto / +12,8 slalom)
- **Problema:** as paredes do corredor eram montadas só com os pontos da pista de −2 a +14 à frente do robô. Comparado a um ultrassom "verdade" (marcha do raio contra o corredor inteiro): erro médio de **10,1 / 10,3 / 10,4 cm** (E/C/D) olhando para frente e **20,7 / 14,1 / 20,5 cm** virado para trás; 29% (centro) das leituras frontais e 40–49% das traseiras viam > 10 cm mais longe que o real.
- **Correção:** mapa de distâncias ao eixo da pista (grade de 2,5 cm) + marcha do raio. Erro caiu para **0,3–0,8 cm**, 0% de leituras com > 10 cm de erro.
- Resultado (2 sementes): labirinto 41,6 / 35,8%, slalom 54,2 / 55,9%. Mortes por contramão: 63% → 49% (labirinto), 45% → 65% (slalom, em fração menor do total, que caiu 26%).
- **Custo:** −12% de velocidade de treino (217.337 → 191.024 passos/s num teste de 15M).

#### Etapa H — Punição por eco central próximo (+37,2 labirinto / +29,5 slalom)
- **Causa:** `center_pen` valia ~0,9 por passo com o bloco a ~20 cm — cerca de **4× a recompensa de avançar** — e desaparece ao dar meia-volta. O robô aprendeu a fugir do bloco. A literatura chama isso de *freezing robot problem*.
- **Teste de dose (semente 1):** x1,0 → 41,6 / 54,2% · x0,3 → 50,2 / 68,7% · **x0 → 77,5 / 82,4%** (semente 2 com x0: 74,3 / 86,6%).
- **Efeito:** mortes (labirinto) 31.699 → 7.591 (**−76%**), slalom 21.813 → 5.362 (−75%); episódios que chegam aos 30 s: 98 → 1.143 (labirinto) e 233 → 1.607 (slalom); aos 6 s só ~4% dos robôs estão virados (antes 90%); tempo médio até morrer 3,1 → 5,7 s (labirinto).
- Mantida **só** no slalom/labirinto (`line_free_mode`); nos outros modos continua em 1,0.

#### Etapa I — Memória longa (+4,7 labirinto / +5,8 slalom)
`obs_dim` 25 → 30 (parâmetros 1.394 → 1.554, **+11%**): giro acumulado que esquece em ~1 s e ~3 s + média lenta (0,5 s) dos 3 ultrassons.

| | Memória curta (2 sementes) | Memória longa (2 sementes) |
| :--- | :---: | :---: |
| labirinto | 77,5 / 74,3% (amplitude 3,2 p.p.) | **80,0 / 81,1%** (amplitude 1,1 p.p.) |
| slalom | 82,4 / 86,6% (amplitude 4,2 p.p.) | **90,3 / 90,3%** (amplitude 0,0 p.p.) |
| mortes, semente 1 | 7.591 (lab) · 5.362 (slalom) | 6.242 (**−17,8%**) · 2.341 (**−56,3%**) |

Sem **nenhuma** memória temporal (após G e H, semente 1): 43,8% / 55,6% → a memória vale **+33,7 / +26,8 p.p.** na mesma semente.
Arduino UNO com a rede padrão `[20,12]` (898 parâmetros): **80,4% / 90,4%** — igual ao ESP32.
Velocidade média do robô nos melhores modelos: **~0,75 m/s** (limite do modelo 0,90 m/s), ~2% virados ao longo da prova.

#### Etapa J — Equivalência entre a rede (PyTorch) e o `.ino` exportado
Novo teste (`scripts/rl_gpu/verifica_ino.py`): o `.ino` é compilado em C++ no PC com as funções do Arduino simuladas e recebe as mesmas leituras de IR/ultrassom de um episódio de 30 s (1.200 passos). **Diferença máxima de 0,003** na ação (arredondamento de 1 µs do `pulseIn`), ESP32 e Arduino, memória curta e longa.
Isso achou e corrigiu um erro real: na primeira volta do `loop()` o `.ino` empurrava leituras para o histórico, o treino não (diferença de até 1,6 na ação). Os `.ino` gerados também passam no transpilador do simulador do site (8 de 8).

#### Etapas K, L, M — Testes sem ganho e quantidade de treino (régua honesta)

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

#### Etapa N — Regressão nos outros modos
As regras da contramão valem para todos os modos. Comparado ao código anterior (20M, 2 sementes, ambos avaliados com as regras novas):
`resgate` 77,5 / 78,3% (novo) × 80,0 / 78,4% (antigo) → empate · `line` 2.287 / 2.203 mortes × 2.179 / 2.303 → empate.
Observação: o seguidor de linha antigo, medido com as regras dele, mostrava ~1.080 mortes; com a regra da contramão, ~2.180 — ele também voltava para trás às vezes.

---

## 7. RL GPU — auditoria sim-to-sim e treinos de 17/12

### Robô batia no primeiro obstáculo (causas e efeito medido)

| ID | Mudança | Métrica | Antes | Depois | Δ | Δ% | Veredito |
|---|---|---|---|---|---|---|---|
| S01 | Ordem/ângulos dos 3 ultrassons por nome (`D4/D8/D12` = −25°/0°/+25°) em `robo-sim.js` | Colisão no 1º obstáculo (teste ao vivo) | sim (1/1) | não (0) | −1 | −100% | **GANHO** |
| S02 | Correção do exploit de ficar parado | Velocidade média no teste | 0,008 m/s | 0,467 m/s | +0,459 | +5.737% | **GANHO** |
| S03 | Cone de 3 sub-raios por HC-SR04 | Episódios encerrados (512 robôs × 600 passos) | 1.705 | 1.443 | −262 | −15,4% | **GANHO** |
| S03b | idem | Velocidade média | 0,467 | 0,399 m/s | −0,068 | −14,6% | **PERDA** (mais cautela) |
| S04 | 2M → 5M passos | Retorno final | 35,11 | 49,43 | +14,32 | +40,8% | **GANHO** (pico 73,08) |

Causas corrigidas: (1) sensores embaralhados `[D12,D4,D8]` no simulador; (2) recompensa permitia ficar parado diante do obstáculo; (3) o "melhor checkpoint" era gravado na fase fácil do currículo.

### Auditoria sim-to-sim (treino GPU × simulador JS) — bugs encontrados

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

### Bateria de treinos da auditoria (RTX 3060)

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

### Validação ao vivo no simulador (0 erros de console nos 4 modelos)

| Modelo | Sensores detectados | Comportamento observado |
|---|---|---|
| Pista IR | `A0..A7` + `I2C` (MPU-6050) | Cruzou falhas, rampa e faixa invertida |
| Labirinto | `A0..A7`, `D4/D8/D12`, `D7` (bumper) | Navegou pelas paredes com 3 cones |
| Sumô | `A0/A1`, `D4/D8/D13` | Sem eco fantasma; venceu 4 × 0 contra o Rival Fácil |
| Futebol | `D4/D8/D12`, `I2C` | Moveu-se ativamente; sem `ReferenceError` |

### Treinos A e B (segue-linha; capturas e `history.json`)

#### Treino A — Segue-Linha, 8 IR, pista simples (capturas de tela) [P]
ESP32 [32,16]: 6M passos, 92 updates, **167.019 FPS**, melhor retorno **458,0**, último 318,6, **60,7%** na pista no último update, pico ≈95%
(updates 76–80). Arduino [20,12]: melhor retorno **480,7**. Perda no fim: retorno 458,0 → 318,6 = **−30,4%** [C]. Arquivos sobrescritos
por treinos B (por isso [P]).

#### Treino B — Segue-Linha + ultrassom + `curva90` + `obst` (`output/rl/line/*/history.json`) [M]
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

---

## 8. Simulador do site, IA do laboratório, interface e robôs meta

### Histórico e métricas de teste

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

### Efeitos medidos de interface e simulador

| # | Mudança | Efeito medido |
|---|---|---|
| 3.1 | Sensor **giroscópio MPU-6050** + trava de yaw (`giroMaxGraus`, `lerGiroGraus()`, `zerarGiro()`) em `robo-sim.js`/`robo-ai-lab.js` | Verificado: `node --check` OK, 0 erros de console no navegador [M]. Ganho de desempenho no treino **[—]** (não comparado com/sem giro). |
| 3.2 | **Gráficos Matplotlib + log PowerShell** na aba RL GPU (`#simRlGpuPane`) | Canvases 191,5×112 px (≥95 px exigido), log 416×44 px, 0 erros JS [M]. Defeito corrigido no caminho: log com altura 11,6 px (−74% do mínimo de 42 px) por `white-space:pre` + flex; após correção 44,05 px [M]. |
| 3.3 | **Correção de pinos do motor no RL** (`hw.exportPins`) | Antes: `→ R1` em robô meta deixava `Motor E 0% / Motor D 0%` (**0%** de tração). Depois: `FRENTE 66% / 66%`, 356 mA de motor [M, navegador]. O robô meta volta a andar a 100%/100% ao clicar `↺ Manual` [M]. |
| 3.4 | Cache do `robo-sim.js` (`?v=20261214g` → `?v=20261217a`) | Sem ele, o navegador manteve a versão antiga e a correção 3.3 parecia falhar (falso negativo no 1º teste) [M]. |
| 3.5 | Catálogo de 3D (Futebol, Cabo de Guerra, Diversos), popovers de código v1/v2 | Entrega funcional; sem métrica de desempenho **[—]**. |
| 3.6 | Remoção do texto "Para treinar na sua GPU…" | `rg` sem ocorrências [M]. |

### Interface (sem métrica numérica)

| Data | Mudança |
|---|---|
| 16–19/12 | Fluxo inicial em cartas (Manual / Otimizar / RL GPU), seleção de mapa, código inicial; home com cartas Duelo e Simulador sem caixas internas; seletor tema claro/escuro (lua/sol); cards de categoria |
| 18/12 | Texto "Peso máx." → "Máx." nos cards e no cabeçalho de categoria (`index.html`); grama é massa, e a unidade já indica a grandeza |

### Desempenho dos robôs meta (`robo-meta.js`)

| Robô | Resultado registrado [M] | Variação [C] |
|---|---|---|
| lf-42bots (Arduino Line Follower, 6× IR) | Pista inteira em **11,2 s** (robô base: 15,6 s) | **−28,2%** no tempo (−4,4 s) |
| lf-un0038998 (2× IR digital) | Metade da pista: para no S onde os 2 sensores veem preto | falha parcial (não completa a pista) |
| sm-tegh25 (Sumô, 2× IR borda) | 3 lutas de 120 s: 3 pontos feitos, 1 sofrido | saldo +2 |
| sm-pac (Sumô, 2× IR + distância) | 2 feitos, 2 sofridos | saldo 0 |
| sm-bast10n (Sumô, 3× IR + HC-SR04) | 1 feito, 1 sofrido | saldo 0 |

---

## 9. Perdas, reversões e experimentos descartados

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

---

## 10. Situação consolidada (melhor versão mantida)

| Modo | Métrica principal | Passos | Estado |
| :--- | :--- | :---: | :--- |
| `sumo` | 99,3% vitórias vs. script | 10M | Resolvido |
| `line` + obstáculos | 92,9% superados | 20M | Resolvido |
| `resgate` | 83,9% superados | 10M | Bom |
| `slalom` | **90,3%** superados (régua honesta; 90,4% no Arduino [20,12]) | 60M | Resolvido (§6) |
| `labirinto` | **80,6%** superados (régua honesta; 80,4% no Arduino [20,12]) | 60M | Bom (§6) |
| `soccer` | 26,4% gols / 19,9% sofridos | 20M | Em andamento |

---

## 11. Pendências e lacunas de medição

1. ~~Memória temporal por empilhamento de quadros: medir~~ **Medida** (20M e 60M, §6 etapa E): com 20M passos não há diferença
   visível; com 60M a memória ajuda no slalom (+11 p.p. na régua antiga) e empata no labirinto. Os valores da tabela do
   modelo antigo (v5 → v6) ficam assim:

| Modo | v5 (sem memória, 20M, 2048 robôs) | v6 (com empilhamento, 20M, 4096 robôs, 2 sementes) | Δ |
| :--- | :---: | :---: | :---: |
| `slalom` superados | 57,5% | 49,3% / 51,6% | **não melhorou** (régua e robôs diferentes; ver §1) |
| `labirinto` superados | 44,9% | 38,5% / 33,3% | idem |

   (O v5 foi medido com 2048 robôs e outra régua; a comparação **justa** é a da §6, mesma régua e mesma semente.)
2. `soccer` e `sumo`: espelhar no simulador JS (`robo-sim.js`) os ângulos/sensores usados no treino.
3. **Dashboard:** o padrão (6M passos, 2048 robôs) dá só 45% no labirinto e 60% no slalom; a melhor configuração medida é
   60M passos com 8192 robôs (§6, etapa M). Ainda não foi alterado — decisão do usuário.
4. Medir na bancada o ângulo máximo de eco do HC-SR04 numa parede lisa (sensores laterais a ±50°).
5. Não testado: rede recorrente (GRU); `soccer` e `sumo` com as correções de contramão/memória.
6. **Nada disto está versionado:** `scripts/rl_gpu/` e `docs/` aparecem como não rastreados no git (`??`). Fazer commit só com pedido explícito.

### Lacunas conhecidas (medir antes do relatório final)

1. **Otimização (`robo-ai-lab.js`)**: os commits de 07→16/12 não têm pontuação antes/depois registrada; os resultados ficam em localStorage/Firestore. Exportar pontuação por geração para medir [—].
2. Treino A (458,0 / 480,7) só existe em captura; reexecutar e salvar `history.json` com nome por data.
3. Giroscópio MPU-6050: comparar taxa de "volta pela mesma linha" com e sem giro.
4. RL GPU: desafios `falha`, `cruzamento`, `invertida`, `rampa`, `loop`, `ramif`, `sombra`, `verde` ainda não treinados (só `curva90` e `obst`).
5. Treino B: investigar a queda de retorno depois do update 40 e o colapso do Arduino [20,12].
6. Guardar cada `history.json` em `output/rl/historico/AAAA-MM-DD_*.json` para não perder séries.

- Futebol ainda com retorno negativo (−2,76) e Labirinto com "fora da pista" ≈ 99% na bateria de 17/12 — **não foi feita nova validação visual depois da última rodada** (limite pedido: não rodar mais treinos).
- Os logs brutos da bateria de 17/12 (`output/rl/audit_*`) foram **apagados**; os números acima vêm dos logs exibidos na sessão e estão preservados em [metricas/mudancas.csv](metricas/mudancas.csv).

---

## 12. Lições para o relatório e o vídeo

1. **Diagnosticar antes de ajustar:** a "mortalidade em obstáculo" parecia problema de treino; era falta de memória (decomposição das mortes mostrou 55% *depois* de começar o desvio).
2. **Recompensa pode ser explorada:** o sumô "aprendeu" a abraçar o rival porque isso pagava mais do que vencer.
3. **Sensor errado vale mais que rede maior:** misturar parede+bola num só eco zerou os gols; separar (baixo/alto) deu +24 p.p. sem trocar de rede.
4. **Mais parâmetros ≠ melhor:** 9,5× parâmetros → +1 a +3 p.p.
5. **Otimização de engenharia rende como pesquisa:** 2,44× mais rápido com matemática idêntica.
6. **Testar e reverter:** 5× ultrassom e `center_pen` 0,12 pareciam boas ideias e pioraram (−8 a −9 p.p.); foram revertidos e registrados.

**Lições novas para o relatório e o vídeo:**
7. **Quando tudo empata, o problema é de base.** Cinco ideias diferentes (memória, rede maior, mais passos, mais memória, mais robôs) ficaram todas na faixa de 39–52% — porque o robô estava dando meia-volta para ganhar bônus. Medir *onde* e *quando* ele morre (e para que lado está virado) achou a causa em minutos.
8. **Sua régua de medição também pode estar errada.** O avaliador contava a contramão como sucesso; os "campeões" de ~50% superavam 20–33%. Reavaliar os checkpoints antigos com a régua nova foi o que tornou o resto comparável.
9. **Sensor simulado errado ensina o robô errado:** o ultrassom do corredor errava até 21 cm; corrigi-lo valeu +17 p.p. no labirinto, mais do que qualquer mudança de rede.
10. **Uma punição bem-intencionada pode causar o problema que quer evitar:** punir "eco central perto" fazia o robô fugir do bloco (+37 p.p. ao desligar).
11. **Memória ajuda, e a longa reduz a variação:** a amplitude entre sementes caiu de 3–4 p.p. para 0–1 p.p., o que torna os resultados reproduzíveis.
12. **Teste de equivalência de hardware:** compilar o `.ino` no PC e comparar com a rede achou um erro que nenhum benchmark mostraria (diferença de até 1,6 na ação na primeira volta).
13. **Mais passos > rede maior > mais sensores**, nesta ordem, neste problema (§6, etapa K–M).

---

---

## 13. Fórmulas
- Δ pp = depois − antes (quando a métrica é uma taxa em %).
- Δ % = (depois − antes) / antes × 100.
- Exemplos: tempo (11,2 − 15,6) / 15,6 = −28,2%; FPS (131.001 − 167.019) / 167.019 = −21,6%; mortes (16,0 − 97,9) / 97,9 = −83,7%; superação (92,9 − 16,6) / 16,6 = +459,6%.

---

## 14. Registro cronológico de entradas (append-only) e modelo

```
### AAAA-MM-DD HH:MM — <título curto>  (fim do lote ou da mudança, -03:00)
- Arquivos: ...
- O que mudou: ...
- Config de teste: modo, passos, rede, robôs em paralelo, semente
- Métrica e como foi medida: ...
- Antes → Depois: X → Y (Δ pp, Δ %) [selo M/P/C/—] | FPS: a → b (±d%)
- Régua: antiga / honesta
- Confundido com: (nada / outra mudança)
- Efeito colateral ou perda: ...
- Decisão: mantido / revertido (motivo)
- Verificação: comando / teste / captura
```

### 2026-12-19 07:31 (lotes de 2026-12-18 22:10 a 2026-12-19 07:29) — Fase 2 (slalom/labirinto): memória, contramão, ultrassom, punição central, memória longa
- Arquivos: `scripts/rl_gpu/env_line.py`, `export_ino.py`, `eval_obst.py`, `verifica_ino.py` (novo); invariantes em `RL-GPU-OBSTACULOS.md` (F–N).
- O que mudou, Antes → Depois, decisão: tabelas completas no §6 (etapas E a N); dados brutos no CSV.
- Resumo: labirinto 20,2% → 80,6% (+60,4 p.p.), slalom 33,3% → 90,3% (+57,0 p.p.), Arduino `[20,12]` 80,4 / 90,4%; FPS −12% (sensor de corredor), 342 mil passos/s com 8.192 robôs.
- Confundido com: nada nas etapas F–I (cada uma medida sobre a anterior, mesmas sementes).
- Decisão: mantidos F, G, H (só slalom/labirinto), I; descartados os testes da etapa K.

### 2026-12-19 08:45 — Unificação dos relatórios
- Arquivos: este documento; `metricas/mudancas.csv`; `metricas/experimentos-rl-gpu.csv`; versões anteriores em `arquivo/`.
- O que mudou: três relatórios e duas planilhas escritos em paralelo (`RELATORIO-EVOLUCAO-RL-GPU`, `RELATORIO_MUDANCAS`, `RELATORIO-MUDANCAS-E-RESULTADOS`) foram fundidos em um; as regras do projeto e as globais passaram a apontar para este arquivo.
- Correções de números (mesma semente e mesma base): contramão slalom 33,3 → 42,3% (antes 26,4 → 42,5%, que comparava um checkpoint sem memória com um treinado com memória); memória temporal × nenhuma, mesma semente (+36,2 labirinto / +34,7 slalom); testes K comparados com a base da mesma semente (§9); datas das etapas E–M corrigidas para as horas reais dos lotes.
- Verificação: números conferidos contra os logs (CSV de experimentos); selos [M/P/C/—] preservados.

### 2026-12-19 09:20 — Console RL GPU: padrão 60M/8.192 no slalom/labirinto, campo de robôs e botão "..." com recorde
- Arquivo: `index.html` (aba RL GPU). Antes: robôs fixos em 2.048 no código e 6M passos para todos os modos. Depois: campo "Robôs em paralelo (GPU)";
  ao escolher `slalom` ou `labirinto` o painel põe 60M passos e 8.192 robôs; os outros modos continuam 6M / 2.048.
- Base da decisão (§6, etapa M, semente 1): 6M → 60M = labirinto 45,0% → 79,5% (+34,5 p.p., +76,7%) e slalom 60,2% → 90,3% (+30,1 p.p., +50,0%) [M];
  8.192 robôs: 81,0% / 91,1% em ~3 min (342 mil passos/s) contra ~10 min com 2.048 [M].
- Botão "..." (sem caixa) ao lado de "Modalidade": mostra o mapa, o máximo medido e a configuração usada; "Aplicar" carrega essa configuração no console.
  Só números já medidos neste relatório; `soccer` não tem recorde confiável e mostra aviso.
- Verificação: teste no Chrome headless (troca de modo, abrir "...", Aplicar, fechar) e checagem de sintaxe dos scripts: OK. Sem commit.

### 2026-12-19 09:45 — Melhores treinos prontos para download na aba RL GPU
- Novo: `assets/rl-melhores/` com 8 modelos (`.pt` + `.ino`) e `melhores.js` (anotações); lista "Melhores treinos prontos" na aba RL GPU do `index.html`,
  com acerto, mortes (episódios encerrados por falha = episódios − tempo esgotado), falha em bloco, parâmetros, botões ⬇ .ino, ⬇ .pt e → R1.
- Modelos e números [M] (avaliação de 30 s, régua honesta): slalom ESP32 8.192 robôs 91,1% (1.947 mortes / 4.692 episódios); slalom Arduino [20,12] 90,4% (2.292/4.863);
  slalom [64,32] 91,2% (1.954/4.672); labirinto ESP32 8.192 81,0% (6.103/7.547); labirinto sem currículo 81,9% (5.734/7.272); labirinto Arduino 80,4% (6.515/7.884);
  labirinto [64,32] 81,9% (5.507/7.094); resgate ESP32 20M 78,3% (18.706/18.947).
- Verificação: `verifica_ino.py` em cada `.ino` de slalom/labirinto, diferença máxima 0,0015–0,0032 (OK); resgate não coberto pelo verificador (aviso na página).
  Os modelos com 5 ultrassons ficaram de fora: o código atual não tem mais esse sensor extra e o `.ino` não pôde ser verificado.
- Teste no Chrome (servidor local): 8 cartões, download do `.pt` (HTTP 200) e "→ R1" aplicou o `.ino` no simulador. Sem commit.
- 2026-12-19 10:00 (complemento): incluído o Segue-Linha ESP32 [32,16] só IR (20M, semente 2): 53.8% dos episódios chegaram aos 30 s
  (2203 mortes / 4773 episódios) [C]. O campeão de linha com obstáculos (92,9%, `f20_v3`, régua antiga) **não tem checkpoint salvo** — só o log.

### 2026-12-19 10:55 — Segue-linha com obstáculos retreinado; bug sim-to-real do giro no desvio (linha e resgate) corrigido
- **Bug achado pelo `verifica_ino.py`:** no segue-linha com ultrassom (e no resgate), a observação `detour_yaw` era integrada com o **giro verdadeiro
  do simulador**; o `.ino` estima o giro pelos comandos dos motores (o robô real não tem giroscópio). A rede aprendia com informação que o robô físico
  não tem. Diferença máxima rede × `.ino`: **0,13–0,40** [M] (limite 0,02). Correção em `env_line.py`: giro estimado pelos comandos (igual ao `.ino`).
  Depois: **0,0021–0,0029** [M]. Não afeta slalom/labirinto (lá `detour_yaw` é zero). Todos os modelos de `line`/`resgate` com ultrassom anteriores a
  esta correção (incluindo o 92,9% de 18/12, os do dashboard de 17/12 e os da regressão) têm esse defeito.
- **Retreino com o código atual** (avaliação de 30 s, 4.096 robôs, régua honesta; mortes = episódios − tempo esgotado):

| Modelo | Antes da correção (acerto) | Depois (acerto) | Mortes / episódios | Falha em bloco | `.ino` |
|---|---|---|---|---|---|
| Linha+obst ESP32 [32,16] 20M s1 | 90,3% | 90,8% | 9.852 / 10.699 | 22,0% | 0,0022 OK |
| Linha+obst ESP32 [32,16] 20M s2 | 90,8% | 90,3% | 8.855 / 9.778 | 30,9% | — |
| Linha+obst Arduino [20,12] 20M s1 | 91,9% | 91,2% | 9.852 / 10.773 | 12,0% | 0,0021 OK |
| Linha+obst ESP32 [32,16] 60M s1 | 92,6% | 90,6% | 7.312 / 8.504 | 5,8% | 0,0029 OK |
| Resgate ESP32 [32,16] 20M s1 | 77,5% | 78,7% | 19.067 / 19.336 | 16,0% | não coberto (verde) |
| Resgate ESP32 [32,16] 20M s2 | 78,3% | 77,0% | 23.439 / 23.498 | 37,6% | — |

  Leitura: a correção **não custou acerto** (variação dentro de ±2 p.p., igual ao ruído entre sementes) e torna o `.ino` fiel. 60M passos não melhorou o
  acerto no segue-linha (90,6% × 90,8%), mas reduziu a falha em bloco de 22,0% para 5,8% e as mortes de 9.852 para 7.312 (−25,8%) [C].
  A maioria das mortes no segue-linha é por perder a linha fora dos blocos (`fail_other`), não no obstáculo.
- Página: lista "Melhores treinos prontos" agora tem 11 modelos (3 segue-linha com obstáculos, resgate retreinado); saiu o segue-linha só IR.
- Lição: o "tentei tudo" de 19/12 madrugada cobriu só slalom/labirinto; o segue-linha com obstáculos não tinha sido retreinado. Rodar o
  `verifica_ino.py` em **todo** modo com ultrassom antes de publicar.

### 2026-12-19 16:10 — Editor de mapas de treino e base "+" (opção B escolhida pelo usuário)
- **Aba RL GPU (`index.html`):** seção "Mapas de treino" com cartões (miniatura, marcar/desmarcar, recorde no modo atual, editar, apagar) e "+".
  O "+" abre o editor em janela: ferramentas Linha (clicar/arrastar pontos; a pista fecha sozinha; a ordem é o sentido), Corredor (largura 48–80 cm),
  Bloco (até 3), Apagar, Suavizar, Desfazer, e modelos prontos (oval, retângulo 90°, slalom, labirinto). Mistura no treino: 30/50/70% mapas marcados.
- **Servidor (`dashboard.py`):** `/api/maps`, `/api/maps/save`, `/api/maps/delete`; mapas em `output/rl/mapas/*.json`. Ao fim de cada treino com mapas,
  avalia o modelo **só em cada mapa** (30 s, 2.048 robôs) e grava o recorde no próprio mapa (acerto, mortes, episódios, falha em bloco, configuração).
  Blocos desenhados no segue-linha ligam sozinhos o desafio de obstáculos e o ultrassom.
- **Treino (`env_line.py`):** `custom_maps`/`custom_frac`; o desenho vira 192 pontos igualmente espaçados (limites: 1–16 m de pista, 4,6 × 4,6 m);
  entra rodado ao acaso; blocos e largura do corredor exatamente como desenhados. `eval_obst.py` aceita os mesmos parâmetros.
- **Verificação:** sem mapas, o ambiente é **idêntico** ao anterior (150 passos, slalom e linha com obstáculos, diferença 0,0) [M]; com mapa, os blocos
  caem a 0,0 cm do eixo desenhado e a largura do corredor é respeitada [M]; teste completo no Chrome (abrir "+", modelo slalom, limite de 3 blocos,
  salvar, cartão marcado, treino curto de 0,4M passos e recorde gravado no mapa: 26,8% — número de teste, não é resultado). Artefatos do teste apagados.
- Corrigido junto: a caixa do "..." (recordes) e a janela do editor usavam `hidden` com `display:flex` no estilo, o que mantinha a caixa visível.

### 2026-12-19 17:05 — Aba RL: aplicar modelo no robô com os mesmos sensores e a mesma pista do treino
- Arquivos: `index.html` (aba RL GPU), `scripts/rl_gpu/dashboard.py`.
- Problema relatado: com o treino de obstáculos, o robô no simulador "nem via o obstáculo"; os botões "→ R1" dos treinos prontos pareciam não funcionar; não havia R2; um treino "com obstáculo" saía sem ultrassom.
- Causas encontradas:
  1. Ângulo dos ultrassons: o treino usa +50° / 0° / −50° (`env_line.py`), mas o simulador abria os 3 HC-SR04 em ±25°. A rede via o bloco no lugar errado.
  2. Pista: ao aplicar o modelo, a pista abria **sem** os desafios do treino (o robô nunca encontrava um bloco).
  3. Botão: qualquer falha (página aberta por `file://`, servidor offline, HTTP ≠ 200) saía em silêncio, sem mensagem.
  4. O último treino do usuário (2026-12-19 16:45, `output/rl/line/esp32/robo_line_esp32.json`) chegou ao servidor com `curva90` apenas: `obst=false`, `ultrassom=false`, obs_dim 11. Os chips de desafio do RL são separados da barra de desafios da arena.
- O que mudou: o `.ino` aplicado (pronto ou ao vivo) lê o cabeçalho `Desafios :` e liga os mesmos desafios na pista; lê o comentário `(±50 deg)` dos pinos `ECHO_*` e copia o ângulo para o sensor (sinal invertido: no simulador, negativo = esquerda); status mostra nº de ultrassons e desafios ou o motivo da falha; botões "→ R2" e "→ R1+R2" nos treinos prontos. Ao iniciar treino no segue-linha, obstáculo/beco/gargalo/labirinto ligados na arena entram no treino; o servidor força `ultrassom=true` sempre que houver um desses desafios.
- Config de teste: Chrome headless, `lineobst_32x16_s1_60M_esp32` → R1 e → R1+R2, velocidade 4×, ~120 s de simulação.
- Antes → Depois: ultrassons do R1 em −25/0/+25° → −50/0/+50° [M]; obstáculos na pista ao aplicar 0 → 2 [M]; R2 nos treinos prontos: não havia → ok [M]. Sem número de acerto novo (não houve treino).
- Régua: — (verificação funcional, não é avaliação de política).
- Efeito colateral ou perda: nenhum medido. **Lacuna aberta:** no simulador o robô agora desvia, mas em parte das voltas raspa a quina do bloco e fica preso (ultrassom direito 2 cm). Motivo: o treino usa **cilindro** de 9–11 cm de diâmetro e trata o toque como morte; o simulador (e a OBR) usa **bloco quadrado** de 13,5 cm (meia-diagonal 9,5 cm) e o toque não mata, só trava. Correção real = treinar com caixa quadrada no `env_line.py` (pendente de aprovação; exige retreino).
- Decisão: mantido.
- Verificação: script Playwright (`t_rl.py`/`t_r1.py`, no scratchpad), capturas do canvas; `python -m py_compile scripts/rl_gpu/dashboard.py`.

### 2026-12-19 17:48 — Teste dos 11 treinos prontos dentro da plataforma (não no ambiente de treino)
- Pedido do usuário: testar todos na plataforma antes de dizer que funcionam.
- Arquivos: `scripts/rl_gpu/testa_na_plataforma.py` (novo), `index.html` (leitura do ângulo dos ultrassons nos `.ino` de Arduino).
- Método: Chrome headless (Playwright); cada modelo numa página nova, aplicado pelo botão real "→ R1" e depois "→ R2"; simulação a 60 quadros/s exatos (16,67 ms/quadro, 1×), dirigida pelo script (sem rAF); 5 sementes fixas de desafios (101–105, as mesmas pistas para todos), 60 s por semente. "Travou" = alguma janela de 3 s com deslocamento < 1,8 cm.
- Bug achado e corrigido: nos 3 `.ino` de Arduino o primeiro `#else` é o do `PROGMEM`, então o ângulo dos ultrassons não era lido (ficava ±25°). Agora lê todos os ramos; os 11 modelos ficam em −50/0/+50° no R1 e no R2 [M].
- Resultado (acerto publicado = ambiente de treino; demais colunas = plataforma):

| # | Modelo | Acerto publicado | Travou (motor TT padrão) | Distância média | Travou (motor Coreless) | Distância média |
|---|---|---|---|---|---|---|
| 0 | `lineobst_32x16_s1_60M_esp32` | 90,6% | 5/5 | 1,8 m | 5/5 | 1,7 m |
| 1 | `lineobst_20x12_s1_arduino` | 91,2% | 3/5 | 11,2 m | 3/5 | 20,0 m |
| 2 | `lineobst_32x16_s1_20M_esp32` | 90,8% | 5/5 | 3,3 m | 4/5 | 6,8 m |
| 3 | `slalom_32x16_s1_n8192_esp32` | 91,1% | 1/5 | 19,1 m | 3/5 | 26,8 m |
| 4 | `slalom_20x12_s1_arduino` | 90,4% | 3/5 | 13,5 m | 3/5 | 28,0 m |
| 5 | `slalom_64x32_s2_esp32` | 91,2% | 3/5 | 11,6 m | 2/5 | 35,9 m |
| 6 | `labirinto_32x16_s1_n8192_esp32` | 81% | 4/5 | 14,1 m | 4/5 | 26,5 m |
| 7 | `labirinto_32x16_s1_semcurr_esp32` | 81,9% | 5/5 | 11,0 m | 3/5 | 25,1 m |
| 8 | `labirinto_20x12_s1_arduino` | 80,4% | 5/5 | 12,1 m | 4/5 | 28,8 m |
| 9 | `labirinto_64x32_s1_esp32` | 81,9% | 5/5 | 8,4 m | 4/5 | 16,4 m |
| 10 | `resgate_32x16_s1_esp32` | 78,7% | 3/5 | 12,8 m | 1/5 | 25,1 m |

- Leitura: **nenhum modelo é confiável na plataforma**. O acerto de 78–91% vale só para o ambiente do treino. Diferenças medidas entre treino e plataforma:
  1. **Velocidade:** treino 0,81–0,99 m/s com comando 1; no site, PWM 170 (limite do `.ino`) × motor TT 0,64 m/s ≈ 0,43 m/s. O estimador de giro no `.ino` assume 0,9 m/s. Com o motor rápido (≈0,77 m/s) a distância média sobe (ex.: slalom 64×32 11,6 → 35,9 m), mas os travamentos continuam.
  2. **Obstáculo:** treino = cilindro de 9–11 cm; site = bloco quadrado de 13,5 cm (a quina engata na lateral do robô). Toque = morte no treino, empaca no site (a rede nunca viu esse estado).
  3. **Mapas:** slalom e labirinto do site são campos abertos com cones/paredes; no treino são corredores de 48–76 cm. No site o robô de slalom só dá voltas pela arena (não faz o zigue-zague).
  4. **Posição dos blocos:** no site um bloco pode cair a ~45 cm da largada; no treino o 1º bloco fica a ≥15% da pista.
- Régua: plataforma (nova; não comparável com as anteriores).
- Decisão: mantido o script como teste obrigatório antes de publicar um treino pronto. Correção de fundo (pendente de aprovação): treinar com velocidade, bloco quadrado e mapas iguais aos do site e só publicar o que passar neste teste.
- Verificação: `python scripts/rl_gpu/testa_na_plataforma.py H:/SITEROBOSTORM <saida> 60` (e `"" coreless_pro` para o motor rápido); 0 erros de página nos 11.

### 2026-12-19 18:20 — Botões dos treinos prontos funcionando com o site aberto pelo disco (file://)
- Problema relatado: no navegador do usuário, "→ R1" não mudava nada. Causa: o site é aberto em `file:///H:/SITEROBOSTORM/index.html`, e o Chrome bloqueia `fetch()` de arquivo local; o `.ino` nunca era lido.
- Arquivos: `scripts/rl_gpu/empacota_melhores.py` (novo; gera `assets/rl-melhores/<nome>.ino.js` com `window.RL_INO[...]`), `index.html` (carrega o treino pronto por `<script>`, com o `fetch` como reserva), `scripts/rl_gpu/dashboard.py` (`Cache-Control: no-cache` nos arquivos do site, para não servir cópia antiga).
- Antes → Depois (file://): botões que aplicam o modelo 0/33 → 33/33 (11 modelos × R1, R2, R1+R2) [M]; 0 erros de página.
- Verificação: Playwright em `file://` clicando os 33 botões; demonstração em janela visível gravada em `output/videos/teste-botao-R1-RL-file.mp4` (e a versão pelo servidor em `teste-botao-R1-RL.mp4`).
- Regra nova: ao trocar ou adicionar um treino pronto, rodar `python scripts/rl_gpu/empacota_melhores.py`.

### 2026-12-19 18:35 — Montagem dos ultrassons e ré de segurança
- Pedido do usuário: o robô passa rente ao bloco e engata; mover o sensor resolveria? E uma ré para dar folga ao insistir.
- Experimento de montagem (sem a ré; 3 modelos de linha × 8 pistas, 60 s; travamentos): atual 19/24; igual ao treino 19/24; laterais mais abertas (±22 px) 17/24; ±40° 20/24; ±60° 18/24; treino ±40° 21/24 [M]. **Mover o sensor não resolve** — descartado (configuração G contaminada pela re-exportação, descartada).
- Arquivo: `scripts/rl_gpu/export_ino.py` — quando há ultrassom: se algum US lê ≤ 5 cm, estável por 0,4 s, com a rede mandando ir para a frente, o robô dá ré 0,35 s e gira 0,3 s para o lado livre; as ações da manobra entram na memória da rede.
- Os 11 `.ino` prontos foram re-exportados (pesos idênticos; +24 linhas). `verifica_ino`: 0,0029 / 0,0029 / 0,0015 (OK).
- Antes → Depois (11 modelos × 8 pistas, 60 s, motor TT): casas visitadas 677,7 → 739,5 (+9%); corridas com ≥ 10 s parado 61 → 53 de 88 (−13%) [M]. Resgate foi o que mais ganhou (46 → 68 casas).
- Decisão: mantido.

### 2026-12-19 18:45 — Mapa Misto infinito (site + treino)
- Pedido do usuário: mapa que é uma sequência de segue-linha, labirinto e cones, infinitamente, sempre variando; treinar a RL nele.
- Site (`assets/js/robo-sim.js`): `criarMundoMisto` monta trechos de 5,9–10,4 m (1300–2300 px); o 1º é sempre linha; o tipo nunca repete duas vezes seguidas; cada trecho reaproveita o mundo infinito do seu tipo (Segue-Linha com obstáculos e curvas de 90°, Labirinto, Slalom) e fica mais difícil a cada trecho. Marca "TRECHO n · NOME" na divisa. Regras de fim: linha 2 s fora (com 1,2 m de tolerância ao sair de um corredor, e contornar bloco até 45 cm dele não conta); labirinto e cones 0,8 s fora da faixa.
- Interface (`index.html`): cartão "Mapa Misto infinito" nos dois seletores de mapa, opção na lista de arenas, modalidade "Mapa Misto infinito" na aba RL (liga o ultrassom e acompanha a arena), etiqueta MISTO.
- Treino (`scripts/rl_gpu/env_line.py`, `train.py`, `dashboard.py`, `export_ino.py`, `ppo.py`): preset `misto` — pista fechada dividida em 3 trechos de ordem e tamanho sorteados; o labirinto é corredor de 48–68 cm; nos cones, 3 cones alternados num corredor; bloco na linha em 60% das pistas; IR lê escuro nos trechos sem linha. Verificação A/B: os presets antigos ficaram idênticos (diferença de observação 0,0).
- **v2 (regras do site):** só no `misto` — 0,43 m/s (motor TT com PWM 170, como no site), bloco de 13,5 cm e cone de 9,9 cm, e 2 s a mais de 12,6 cm da linha encerra. O checkpoint grava a velocidade (`vmax`), e o `.ino` usa esse valor no estimador de giro (os outros continuam em 0,90).

### 2026-12-19 18:54 — Treinos no Mapa Misto e teste no site
- Treinos (ESP32 [32,16], 8.192 robôs). Avaliação determinística no ambiente de treino com 4.096 robôs, 60 s; "passou" = entrou no trecho e não falhou nele:

| Treino | Retorno final | Completa 60 s | Passou linha | Passou labirinto | Passou cones |
|---|---|---|---|---|---|
| 60M, semente 1 | 156 | 20,1% | 58,9% | 89,7% | 54,9% |
| 200M, semente 2 | 214 | 31,9% | 72,5% | 87,5% | 60,3% |
| v2 (regras do site) 200M, semente 1 | 96 | 17,6% | 45,5% | 88,4% | 62,1% |

- `verifica_ino`: 0,0013 / 0,0019 / 0,0010 (OK). No v2 o primeiro teste deu "DIFERENTE" (1,49) porque o `.ino` supunha 0,9 m/s; corrigido com `vmax`.
- Teste no site (`testa_na_plataforma.py`, 8 pistas fixas 101–108, 60 s, motor TT): com a regra antiga, os três saem da linha nas 8 pistas em 1,4–1,6 m, logo no 1º bloco. O robô contorna e já volta, mas o contorno passa de 2 s a 0,43 m/s. Com a tolerância de contorno (45 cm do bloco, como no treino): v2 14,6 m de média e 3/8 completam os 60 s; 200M 13,3 m e 1/8; 60M 12,9 m e 1/8 [M].
- Limite ainda aberto: no trecho de labirinto do site (campo aberto com portões) o robô não acha a passagem e dá voltas; o treino usa corredor. Próximo passo: treinar com portões iguais aos do site.
- Decisão: publicado só o v2 nos treinos prontos (`misto_v2_32x16_s1_200M_esp32`); 60M e 200M ficam em `output/rl/misto*`.

### 2026-12-19 19:55 — Misto "campo", trechos sorteados, especialistas e seletor de especialistas
- Pedido do usuário: treinar variando o que for possível; numa tentativa, carregar um treino de cada tipo e usar o certo quando o robô identificar o tipo de trecho por alguma característica, sem decorar a ordem.
- Achado antes de mudar: no site, labirinto e cones são **campos escuros abertos** (~2,2 m de faixa) com blocos, cones e portões; no treino eram corredores estreitos com parede dos dois lados. Daí o robô do site se perder no labirinto.
- `scripts/rl_gpu/env_line.py` — opções do `misto` por `RL_MISTO_OPTS` (JSON), gravadas no checkpoint (`misto_opts`):
  - `campo`: trecho sem linha = faixa escura de 0,9–1,4 m (pista ampliada 2×), chão claro fora (o IR vê), 0,8 s fora da faixa = fim (igual ao site); portões = paredes (segmentos) com passagem de 42–58 cm, vistos pelo ultrassom e com colisão; blocos (13,5 cm) e cones (9,9 cm) espalhados na faixa.
  - `zonas: 0`: 3 a 6 trechos por volta, tipo sorteado sem repetir vizinho (nem na emenda) — a ordem muda em toda pista, então não dá para decorar.
  - `so: 0/1/2`: pista só de linha, só de labirinto ou só de cones (especialistas).
  - Sem a variável o ambiente é o v2 de antes (diferença 0).
- `scripts/rl_gpu/export_seletor.py` (novo): junta 3 redes num `.ino` (4.662 floats, ~18,6 KB de Flash no ESP32). O seletor decide só pelos sensores: chão (7–8 dos 8 IR escuros por ~0,3 s = trecho sem linha) e, sem linha, "parede × cone" pelo ultrassom (central e lateral veem a mesma superfície, lateral 1,1–2,1× mais longe). Avisa o especialista ativo no Monitor Serial.
- `verifica_ino.py`: aceita `--ino` pronto e `--forca k` (fixa o especialista); usa o `misto_opts` do checkpoint. `testa_na_plataforma.py`: mede avanço real (x máximo), trechos completados e acerto do seletor.
- `dashboard.py`: o misto passa a treinar em campo com 3–6 trechos e rollout 128 (melhor configuração medida).

### 2026-12-19 21:20 — Bateria de treinos do Mapa Misto e teste no site
- Treinos (ESP32, 8.192 robôs, 0,43 m/s, bloco 13,5 cm). Site = 8 pistas fixas (101–108), 60 s, motor TT; avanço = x máximo alcançado.

| Treino | Variação | Avanço médio no site | Trechos completos (8 pistas) | Sobreviveu 60 s |
|---|---|---|---|---|
| A | campo, 3–6 trechos, semente 1, 60M | 1,0 m | 0 | 0/8 |
| B | idem, semente 2 | 10,1 m | 6 | 1/8 |
| C | idem, rede [64,32] | 1,0 m | 0 | 0/8 |
| D | idem, lr 3e-4 | 0,9 m | 0 | 0/8 |
| **E** | **idem, rollout 128** | **17,4 m** | **12** | **3/8** |
| F | campo, sempre 3 trechos | 1,6 m | 0 | 0/8 |
| G | campo largo (2,5×, faixa 1,2–1,8 m) | 2,0 m | 0 | 0/8 |
| H | corredor, 3–6 trechos | 13,2 m | 11 | 3/8 |
| I | campo, sem currículo | 1,1 m | 0 | 0/8 |
| E2 | E com 200M | 11,4 m | 8 | 1/8 |
| S0 / S1 / S2 | especialistas linha / labirinto / cones (100M) | 2,9 / 0,8 / 3,3 m | 2 / 0 / 1 | — |
| v2 (publicado antes) | corredor, 3 trechos, 200M | 10,3 m | 9 | 2/8 |

- Seletores (8 pistas): S0+S1+S2 2,9 m (o especialista de linha bate no 1º bloco); E+S1+S2 13,0 m; **E+E+S2 14,8 m**; E+S1+E 12,8 m; E2+E2+S2 6,1 m; E2+S1+S2 11,6 m.
- Confirmação em 16 pistas novas (109–124): **E 16,5 m** (6/16 completam 60 s; passou o 1º trecho de linha em 16/16); seletor E+E+S2 13,9 m (3/16); H 8,5 m (2/16); v2 10,1 m (2/16).
- Total das 24 pistas: E 16,8 m × v2 10,2 m = **+65%** [M]; completam 60 s: 9/24 (37,5%) × 4/24 (16,7%).
- Acerto do seletor no site (amostras de 0,25 s, 24 pistas, E+E+S2): **linha × sem linha 99,6%** (pelo chão); dentro do trecho sem linha, cones reconhecido 54% e labirinto 37% — a regra "parede × cone" pelo ultrassom **não funciona**; os portões do site são esparsos e os blocos confundem.
- Leituras: (1) no ambiente de treino "campo" todos sobrevivem < 3% dos 60 s, mas no site o E vai melhor que tudo — o treino em campo ficou mais difícil que o site (bloco na linha a cada ~1 m); (2) mais passos (E2 200M) não melhorou no site; (3) seis das nove variações morrem no 1º trecho de linha do site (aprenderam mal a linha); (4) os especialistas não ganharam do generalista, porque o de linha é o elo fraco e a troca labirinto/cones erra metade das vezes.
- Decisão: publicado o **v3 campo (E)** no lugar do v2; o **seletor E+E+S2** fica nos treinos prontos como experimental (mostra a troca no Monitor Serial). Arquivos de todos os treinos em `output/rl/misto_sweep/` (`avaliacao_bateria.log`, `resultado_avaliacao.json`, `resultado_cands.json`).
- Verificação: `verifica_ino` OK em todos (0,0007–0,0018), inclusive o seletor com cada especialista forçado; botões dos novos treinos testados em `file://`, 0 erros de página.

### 2026-12-19 23:41 — Campo do treino igual ao site (paredes, largura, densidade) e retreino do Mapa Misto
- **Diagnóstico (22:45, vídeos dos últimos 25 s em `output/rl/misto_sweep/videos_parou/`)**: nenhum "parou" foi o robô preso num cone. Em todos ele **dá meia-volta e anda na contramão**. Isso acontece quando os cones o empurram até a borda branca (pista 109) ou quando entra no trecho de linha ~80 cm longe da linha e trata o chão claro como borda (pista 115). As batidas (106, 117) foram ao passar **entre o obstáculo e a borda** e raspar na parede. Regras do site: "saiu da linha" = centro a > 12,6 cm da linha por > 2 s (exceto até 45 cm de um obstáculo e no 1º 1,17 m do trecho); "saiu da pista" = centro sobre a faixa branca de ~20 cm por > 0,8 s; "parou" = não avançar 13,5 cm em 6 s.
- **Diferenças treino × site encontradas**: campo de 0,9–1,4 m no treino × **2,25 m** no site; **sem parede** além da borda no treino × parede a ~18 cm no site; cones 0,83/m × 1,66/m; passagem dos portões 42–58 cm × 64–74 cm; folga para achar a linha 0,74 m × 1,17 m.
- **Mudança em `scripts/rl_gpu/env_line.py`** (opções novas em `RL_MISTO_OPTS`; sem elas o treino é igual ao anterior): `borda` (parede lateral com colisão e visível ao ultrassom), `escala` em lista (cada pista sorteia o tamanho), `hw_larga`, `obst_m`/`obst_passo`, `p_linha`/`p_cones`/`p_lab`, `lat_obs`, `portao_p`/`portao_w`/`portao_m`/`portao_passo`, `trans_m`/`trans_wp`, `k_obs`, `n_portoes`. A observação da rede não mudou (30 entradas), e o .ino exportado é o mesmo formato.
- **Resultados no site** (24 pistas 101–124, 60 s; o simulador tem ruído aleatório, então o v3 foi rodado junto em cada teste):

| Treino | Variação | Avanço médio | Sobreviveu 60 s | Observação |
|---|---|---|---|---|
| v3 (publicado) | referência, 2 testes | 15,1 / 15,5 m | 8 / 4 de 24 | — |
| J1 | campo do site, escala 4,5, semente 1 | 13,9 m | 6/24 | 6 mortes na linha |
| **J2** | **idem, semente 2, 2 testes** | **16,0 / 15,7 m** | **10 / 9 de 24** | menos batidas nos cones, mais mortes na linha |
| J3 | escala 3,0 | 14,2 m | 8/24 | — |
| K | paredes + densidade, campo estreito antigo | 6,5 m | 5/24 | bate no 1º bloco da linha |
| J4 | J1 com 150M | 14,1 m | 5/24 | — |
| M1–M3 | pistas de 2 tamanhos (2,0 e 4,5) | 13,2–14,9 m | 6–9/24 | não recuperou a linha |
| M4 | M2 com 150M | 11,8 m | 7/24 | — |

- J2 × v3 somando os dois testes (48 corridas cada): avanço 15,85 × 15,3 m (**+4%**, dentro do ruído); completam 60 s 19 × 12 (**+58%**); batidas nos cones 4 × 13 (**−69%**); trechos de cones vencidos 21 × 11 (**+91%**); mas mortes no trecho de linha 13 × 5 (**+160%**). Na linha, o J2 erra as curvas de 90° (a pista ampliada deixa as curvas suaves) e erra ao entrar na linha longe dela, vindo do campo.
- **Decisão**: o **v3 continua publicado**. O J2 resolve o problema dos cones, mas troca por erro na linha e o ganho total fica dentro do ruído. Treinos em `output/rl/misto_site2/` (`progresso.txt`, `resultado_site.json`, `resultado_site2.json`). `verifica_ino` OK nos 9 (0,0007–0,0021).

### 2026-12-20 06:54 — Seletor v3 na linha + J2 no campo
- Junta o que cada treino faz melhor: o **v3** na linha (vence o 1º trecho de linha em 48/48) e o **J2** no campo (batidas nos cones −69%). A troca é automática pelo chão: 7 ou mais dos 8 IR vendo escuro por ~0,3 s → J2; chão claro → v3. Não usa ordem, tempo nem distância. `verifica_ino` OK com cada rede forçada (0,0006–0,0007).
- Site, 24 pistas × 2 rodadas (48 corridas, v3 e J2 rodados junto):

| Modelo | Avanço médio (rodada a / b) | Completam 60 s | Mortes: cones / labirinto / linha |
|---|---|---|---|
| v3 | 16,0 m (15,9 / 16,1) | 15/48 | 19 / 8 / 6 |
| J2 | 15,6 m (15,5 / 15,6) | 19/48 | 5 / 8 / 16 |
| **seletor v3+J2** | **17,0 m (16,7 / 17,4)** | **22/48** | **8 / 9 / 9** |

- Ganho sobre o v3: avanço **+6%** (melhor nas duas rodadas); completam 60 s **+47%**; mortes nos cones **−58%**. Troca linha × campo certa em 99,1% das amostras.
- **Limite**: depende do chão do campo ser escuro, como no site. A arena real é desconhecida; ~~para o robô real fica recomendado o v3 sozinho~~ (**corrigido em 2026-12-20 11:55**: errado, o v3 também piora com campo branco e sensores descalibrados; usar o seletor calibrado), até haver um seletor que não dependa da cor (proposta: "linha sumiu + ultrassom vê obstáculo") ou um treino com a cor do chão do campo sorteada.
- Publicado em `assets/rl-melhores/` como `misto_seletor_v3_J2_esp32` (o seletor antigo E+E+S2 foi retirado). Botões R1/R2 testados: aplicam e trocam de rede, 0 erros de página.

### 2026-12-20 11:55 — Robô que se calibra na largada e não depende da cor do chão
- **Motivo**: a arena real é desconhecida (cor do chão, altura e brilho dos sensores).
- **Mudanças**: `env_line.py` ganhou `campo_claro` (chance de o campo ser branco); `export_seletor.py` ganhou `--calibra` (gira ~1,7 s sobre a linha e guarda mín/máx de cada IR; sem contraste usa IR_MIN/IR_MAX) e `--troca contraste` (campo = tudo escuro por 0,3 s ou sem desenho de linha por 1,5 s); `robo-sim.js` ganhou `campoClaro`, modo só de teste, desligado por padrão e sem mudar o desenho; `verifica_ino.py` com relógio que anda; novo `testa_robustez.py` (cópia do site, 4 cenários em paralelo).
- **Treinos com campo sorteado** (sozinhos, pistas 101–124, campo escuro / branco): C1 10,9 / 10,8 m; **C2 16,1 / 13,5 m**; C3 (30% branco) 9,9 / 9,4 m; C4 (120M) 7,3 / 6,8 m; referência v3 16,5 / 12,7 m e J2 15,6 / 12,4 m.
- **Teste final**: 24 pistas novas (125–148), 60 s, programa reiniciado em toda corrida. Descalibrado = cada sensor com branco sorteado em 60–330 e preto em 520–980 (ideal 150/845); **essa faixa é uma suposição, não foi medida no robô**. No campo branco não há regra de "saiu da faixa", só paredes.

| Modelo | Escuro, ideal | Branco, ideal | Escuro, descalibrado | Branco, descalibrado | Média | Completam 60 s |
|---|---|---|---|---|---|---|
| v3 | 13,4 m | 12,6 m | 3,5 m | 3,7 m | 8,3 m | 10/96 |
| seletor v3+J2 | **15,7 m** | 11,8 m | 4,2 m | 4,1 m | 9,0 m | 15/96 |
| seletor v3+J2 + calibração | 14,9 m | 12,3 m | **14,8 m** | 11,1 m | 13,3 m | 25/96 |
| seletor v3+C2 sem calibração | 14,6 m | **14,4 m** | 5,0 m | 4,6 m | 9,7 m | 23/96 |
| **seletor v3+C2 + calibração** | 14,2 m | 13,8 m | 13,1 m | **13,2 m** | **13,6 m** | **26/96** |

- **Leitura**: a calibração é o ganho seguro (+6,9 a +10,5 m com sensores descalibrados, muito além do ruído de ±2 a ±3 m). O ganho no campo branco (+2,0 ± 2,4 m sobre o v3+J2) é provável, mas cabe no ruído. No site ideal, o v3+J2 segue na frente (−1,5 ± 2,0 m).
- **Correção de método**: nos testes anteriores o simulador só reiniciava o programa quando o robô tinha morrido na pista anterior; a memória da rede podia passar de uma pista para outra. Valia para todos os modelos, mas com isso os valores anteriores não são diretamente comparáveis a estes.
- Publicado `misto_seletor_calibrado_esp32` (indicado para o robô real); o v3+J2 continua como o melhor no site. Ainda **não testado em robô físico**. Dados: `output/rl/misto_site2/robustez_125_148.json`.

### 2026-12-20 12:04 — R2 saía da linha logo na largada (Mapa Misto com dois robôs)
- **Causa 1**: o R2 larga 23 cm atrás do R1, e o ultrassom dele via o R1 como bloco na linha. Os robôs já não colidiam entre si no simulador, só se "viam". Testado e descartado: largar 1,1 m à frente, tolerância para desviar do outro robô (o R2 passou a bater no R1) e largada com 4 ou 8 s de atraso (não morria na largada, mas caía com 4,6–6,3 m).
- **Causa 2**: o R2 vinha com motor N20 + bateria 2S (kit do segue-linha), mais rápido que o TT do treino.
- **Mudança**: em `robo-sim.js`, nos mapas **infinitos com linha** (Segue-Linha, Resgate e Misto) cada robô faz a sua prova e não enxerga o outro (`raiaUnica`); labirinto, cones, sumô e pistas fixas não mudam (conferido pelo ultrassom em misto, segue-linha, labirinto, cones e sumô). Em `index.html`, aplicar modelo do Mapa Misto monta o kit do treino (TT + 3S) e avisa no status.
- **Resultado** (R1 e R2 juntos, 40 s; antes: 16 pistas, depois: 24 pistas 125–148):

| Modelo | R2 antes | R2 depois | R1 depois |
|---|---|---|---|
| v3 | 1,0 m, 16/16 caíram na largada | 11,5 m, 17/24 completam | 11,3 m, 15/24 |
| seletor calibrado | 1,0 m, 16/16 caíram na largada | 10,8 m, 18/24 completam | 10,8 m, 17/24 |
| seletor v3+J2 | não medido nas 16 (caiu nas 8 do 1º teste) | 11,4 m, 19/24 completam | 11,5 m, 20/24 |

### 2026-12-20 13:25 — Ficha de montagem nos pré-treinados (desenho com medidas, pinos lidos do .ino, peças e passos)
- **Arquivos**: `index.html` (modal `#dlgFicha`, botão-símbolo no cartão de cada pré-treinado, sem caixa), `assets/js/ficha-montagem.js` e `assets/css/ficha-montagem.css` (gerados por `scripts/build_ficha.py` a partir de `preview-ficha-montagem.html`), `assets/rl-melhores/melhores.js` (títulos).
- **O que mudou**: cada um dos 14 pré-treinados abre uma prancha única, fundo azul quadriculado (botão `Fundo` troca para branco, `Imprimir` gera PDF): vista de cima e de lado com cotas em cm, diagrama de ligação, lista de peças, 9 passos de montagem e avisos. Os pinos são lidos do próprio `.ino` (ESP32: bloco depois de `#ifdef ESP32`). Títulos `Arduino UNO [20,12]` → `Arduino UNO/Nano [20,12]` (3 modelos); a ficha avisa que o UNO comum não tem A6/A7.
- **Medição** [M, navegador headless sobre `index.html`]: 14/14 fichas abrem; 3 modelos Arduino mostram A0–A7/D2–D12 e 11 de ESP32 mostram GPIO36…15/16–19; botão Fundo e Fechar funcionam; 0 erros de página (o único erro de console é o CORS de `robo-cloud.js` em `file://`, anterior a esta mudança).
- **Antes → depois**: fichas por modelo 0 → 14 [M]. Medidas de chassi (12 cm de largura) e roda (6,5 cm) são **sugestão** minha, não do simulador (13,5 cm / ~7,2 cm) [—]. Impressão/PDF **não testada**. Nada testado em robô físico [—].
- **Decisão**: mantido. Símbolo C (chip com pinos), prancha única, tema azul, conforme escolhido pelo usuário.

### 2026-12-20 15:30 — Ficha de montagem dinâmica (RL novos + Editor + Otimização)
- **Arquivos**: `assets/js/ficha-montagem.js` (`abrirTexto`, `parseInoSpec`, `vistaCimaDyn`, `vistaLadoDyn`, `ligacaoDyn`, `desenhaDyn`, mantendo o caminho original dos 14 pré-treinados; correções no `rodY` em px na vista de cima, mastro vertical para ultrassom acima de `6,5 cm` e rótulo `Placa, driver e bateria` na vista de lado) e `index.html` (botão sem caixa símbolo C `[data-ficha-ativo]` nas barras de `#simEditorPane`, `#simEsquemaPane` e `#simTreinoPane`; botão `[data-rl-exp-ficha]` nos cartões de `#rlGpuExports` buscando `/api/download?path=...` com aviso amigável se o servidor RL GPU estiver offline; cache-bust `ficha-montagem.js?v=20261220b`).
- **O que mudou**: além dos 14 pré-treinados, a prancha única técnica (azul quadriculado, alternância para branco e impressão) passa a ser gerada dinamicamente para: (1) modelos RL GPU recém-treinados em `#rlGpuExports`, cobrindo também Sumô (`BORDA_E/D`, `TRIG_E/C/D`, `ECHO_E/C/D` ±25°) e Futebol (`TRIG_US`, 3 ultrassons baixos 4 cm + 3 altos 9 cm em `ECHO_AE/AC/AD`, `MPU-6050`); e (2) o robô ativo no Editor/Esquema/Otimização, lendo `dlgCodigoEditor.value` e `simInstance.getRobotState(idx).hwConfig` (`2wd-traseira`, `2wd-dianteira`, `4wd`, `L298N`/`AFMotor`, sensores/alturas/ângulos reais).
- **Medição** [M, Chrome headless via Playwright sobre `index.html`]:
  - Pré-treinados (`verify_14_fichas.py`): 14/14 ok (11 ESP32, 3 Arduino UNO/Nano, `bad: []`).
  - Dinâmicos (`verify_dynamic_fichas.py`): Sumô ESP32 ok (14 GPIOs presentes, 0 `?`); Futebol ESP32 ok (13 GPIOs + MPU-6050, 0 `?`); robô real `StormLine V1 · Versão 1 (pid_follow_v1.ino)` aberto pelo fluxo `#dlgFluxoSimulador` → Editor, Esquema e Otimização abrem ficha com pinos/sensores reais (A0–A4, D5/D6/D9/D10; `?` somente em `ENA`/`ENB` ausentes no código); `#rlGpuExports` testado via mock CORS (online abre Sumô ESP32; offline exibe aviso amigável); `border-radius: 0px` em `.ficha-ico` e `.ficha-barra button`; `PAGE ERRORS: []`.
  - Visual [P]: capturas `ficha_sumo_rl.png`, `ficha_soccer_rl.png` e `ficha_otim_dinamica.png` inspecionadas — rodízio dentro do chassi, mastro vertical do ultrassom de 9 cm no Futebol e rótulo `Placa, driver e bateria` sem colisão com a roda. Observação menor: o traço central vertical passa levemente sobre o texto `US C` nos modelos com ultrassom central (legível).
- **Antes → depois**: contextos cobertos pela Ficha de montagem: 1 (14 pré-treinados) → 3 (14 pré-treinados + novos treinos RL GPU + robô ativo no Editor/Esquema/Otimização) [M]. Impressão/PDF e montagem física **não testadas** [—].
- **Decisão**: mantido. Sem commit (não solicitado). Nota: não rodar `scripts/build_ficha.py` sem atualizá-lo, pois `ficha-montagem.js` evoluiu além da prévia estática.

### 2026-12-20 16:13 — Vídeo explicativo RoboStorm Curso Completo V2 (emendado com RL GPU + atualizações)
- **Arquivos criados**: `scripts/video_suite/pronuncia_curso_v2.py`, `scripts/video_suite/tts_curso_v2.py`, `scripts/video_suite/capturar_telas_curso_v2.py`, `scripts/video_suite/cenas_curso_v2.html`, `scripts/video_suite/render_curso_v2.py`.
- **Saídas geradas (sem sobrescrever o vídeo original)**: `output/videos/robostorm_curso_completo_v2/RoboStorm_Curso_Completo_V2.mp4` (`521,60 s` = `8 min 41,6 s`) e `output/videos/robostorm_curso_completo_v2/RoboStorm_Curso_Completo_V2.srt` (`131` legendas).
- **O que mudou**: emenda do `RoboStorm_Curso_Completo.mp4` original cortado em `338,0 s` (legenda 87, removendo fechamento antigo) com 6 novos blocos didáticos (`183,61 s`, 15 cenas, 44 legendas): (7) RL GPU e ciclo PPO (8.192 robôs, 342 mil passos/s, 10 → 3 min), (8) memória temporal (`~81%` labirinto, `~91%` slalom) e C++ puro (`[20,12]` Arduino Nano / `[32,16]` ESP32, dif. ≤ `0,003`), (9) aba RL GPU real (14 pré-treinados + Rede neural ao vivo no Raio-X), (10) novo fluxo guiado em 3 passos, editor/Mapa Misto infinito e otimização em 7 etapas com parada Auto/∞, (11) ficha de montagem técnica (azul/branco, Futebol/Sumô e dinâmica), e (12) fechamento unificado.
- **Medição** [M]:
  - `ffprobe`: `h264`, `1920×1080`, `30 fps`, `bt709`, `aac 48 kHz` estéreo, vídeo `521,600000 s` / áudio `521,600000 s` (drift `0,000 s`).
  - `.srt`: `131` blocos, `0` sobreposições, `0` não monotônicos, `0` termos proibidos (`especialista`, `localhost`, `127.0.0.1`, etc.), fim `519,41 s`.
  - Visual [P]: 6 quadros extraídos do MP4 final; 1ª passada detectou legenda queimada grande demais (`FontSize=20` em PlayRes padrão) encobrindo números no rodapé → corrigida para `FontSize=12`, `BorderStyle=4` (faixa escura compacta), requeimada e re-inspecionada (`v2_fix_m7.png`, `v2_fix_mem.png`, `v2_fix_rede.png`) sem sobreposição.
- **Antes → depois**: duração do curso completo `356,4 s` (~`5:56`) → `521,6 s` (`8:41,6`, +`165,2 s` líquidos) [M]. Áudio normalizado em 2 passes (`-16 LUFS`, pico ≤ `-1,5 dBTP`).
- **Decisão**: entregue. Sem commit (não solicitado).

### 2026-12-20 16:25 — Animação de ativação e desativação de neurônios no cartão RL GPU (`drawRlC`)
- **Arquivo**: `index.html` (função `drawRlC` em `#dlgFluxoSimulador`, linhas 7858–7934).
- **O que mudou**: a mini rede neural `4-5-4-2` no cartão **RL GPU** deixou de apenas piscar contornos estáticos e passou a simular **ativação e desativação dinâmica de neurônios** (`[-1, 1]`) sincronizada com o tempo e o estado do robô na pista (`steer` e `wob`): neurônios ativos recebem preenchimento e halo suave (ciano/verde excitatório, âmbar inibitório) enquanto inativos ficam escuros com contorno cinza apagado; sinapses inativas somem (`alpha 0.05`) e as ativas destacam espessura, opacidade e pulso viajante até `vL`/`vR`.
- **Medição** [M, Chrome headless via Playwright]: `PAGE ERRORS: []`. Capturas `rl_nn_t1.png` e `rl_nn_t2.png` (intervalo ~0,95 s) confirmam neurônios desligando/ligando e conexões mudando de polaridade e intensidade [P].
- **Antes → depois**: visualização puramente estética (sem alteração de treino/simulação) — de contornos fixos para ativação/desativação visual por neurônio e sinapse [P].
- **Decisão**: mantido. Sem commit (não solicitado).

### 2026-12-20 16:33 — Limpeza da animação do cartão RL GPU (sem bolinhas viajantes e sem ziguezague)
- **Arquivo**: `index.html` (função `drawRlC` em `#dlgFluxoSimulador`, linhas 7858–7927).
- **O que mudou**: removidas as bolinhas viajantes da esquerda para a direita (`wv`, `ae` e pulso em arco sobre as sinapses) e removido o ziguezague lateral (`wob`) do robô; o carro agora segue firme e constante no centro da pista (`bx = pt.x`, `by = pt.y`, velocidade `(t * 0.22) % 1`), mantendo a ativação/desativação dinâmica dos neurônios e sinapses.
- **Medição** [M, Chrome headless via Playwright]: `PAGE ERRORS: []`; captura `rl_nn_clean.png` inspecionada [P] confirmando robô centralizado na faixa e ausência de bolinhas viajantes.
- **Antes → depois**: ajuste visual/comportamental (sem métrica de desempenho de treino) [P].
- **Decisão**: mantido. Sem commit (não solicitado).

### 2026-12-20 16:42 — Reorganização dos 3 cartões da Etapa 01 (`#dlgFluxoSimulador`)
- **Arquivo**: `index.html` (CSS linhas 1020–1033 e HTML linhas 2116–2153).
- **O que mudou**: nos cartões **Manual**, **Otimização JS** e **RL GPU**, subtítulo + título subiram para o topo (`.fl-vc-top`), a barra de status ao vivo (`01 · FIRMWARE / DIGITANDO`, `02 · ENXAME 26 / GEN...`, `03 · MLP 4-5-4-2 / EP...`) desceu para o rodapé (`.fl-vc-foot`, com `padding-top: 24px` para folga sob o emblema) e foram removidas as setinhas (`→`) e a linha inferior `.fl-vc-specs`.
- **Medição** [M, Chrome headless via Playwright]: `PAGE ERRORS: []`; captura `fluxo_cards_reorg.png` inspecionada [P] confirmando alinhamento limpo e ausência de sobreposição com o emblema.
- **Antes → depois**: ajuste de layout e hierarquia visual (sem métrica de desempenho) [P].
- **Decisão**: mantido. Sem commit (não solicitado).

### 2026-12-21 00:52 — Correção de eco da borda no Segue-Linha + treino `line` em `0,43 m/s` (`curva90,obst`)
- **Arquivos**: `.agents/rules/testar-hipoteses.md` (nova regra permanente), `scripts/rl_gpu/env_line.py` (`max_speed=0.43` para `mode_preset == "line"`), `scripts/rl_gpu/train.py` (`--gamma` e `--ent-coef` com padrão `0.995 / 0.01` em modos com obstáculos), `assets/js/robo-sim.js` (linha 3905: `ignorarBordas: true` também para `/^segue-linha/`), `assets/rl-melhores/lineobst_20x12_s1_arduino.{ino,pt,ino.js}` e `assets/rl-melhores/melhores.js`.
- **Diagnóstico e teste controlado antes de editar** (108 corridas, 25 s, 3 sementes 101/102/103):
  - `A_atual` (motor `tt200`, borda ativa): `ESP32 60M` travava `3/3` em `segue-linha+obst` (`15,0 s`, contato `71,3%`, `23,0%` na linha); `Arduino 20M` travava `3/3` em `curva90+4desafios` (`13,7 s`, contato `60,7%`, `35,7%` na linha).
  - `C_vel_treino` (`n20_1000` próximo a `0,90 m/s`, borda ativa): `ESP32 60M` foi para `0,0 s (0/3)` travado, `73,3` casas e `3,7%` contato em `segue-linha+obst`.
  - Após retreinar `line` em `0,43 m/s` (`curva90,obst`, 4.096 robôs, `rollout=64`, `gamma=0.995`, `ent_coef=0.01`), `verifica_ino.py` validou paridade exata (`0.0019` ESP32, `0.0006` Arduino, ambos com `(0.43f / 0.153f)`).
- **Comparação `A_com_borda` × `B_sem_borda` no motor padrão `tt200`** (25 s, sementes 101/102/103, 0 erros de página):
  - `ignorarBordas` em `/^segue-linha/` melhorou **12/12** combinações (4 modelos × 3 mapas) [M]:
    - `OLD_ESP32_60M_0.90`: `segue-linha+obst` `23,0% → 64,0%` na linha (+41,0 pp), travado `15,7 s (3/3) → 0,0 s (0/3)`, contato `72,3% → 2,3%`; `curva90+obst` `58,3% → 69,0%`, `0,0 s`; `curva90+4desafios` `51,3% → 65,0%`, `0,0 s`.
    - `NEW_ARD_20M_0.43`: `segue-linha+obst` `23,0% → 64,7%` (+41,7 pp), travado `15,3 s (3/3) → 0,0 s (0/3)`, contato `70,7% → 3,3%`; `curva90+obst` `58,7% → 78,3%` (+19,6 pp), `0,0 s`; `curva90+4desafios` `41,3% → 66,7%` (+25,4 pp), `0,0 s`.
    - `NEW_ESP32_60M_0.43`: `curva90+obst` subiu para `78,7%` (`0,0 s`), mas travou `1/3` em `segue-linha+obst` (`6,0 s`, contato `27,3%`), enquanto o `OLD_ESP32_60M_0.90` com `B_sem_borda` ficou em `0/3` travado (`2,3%` contato).
- **Decisão**:
  - Ativar `ignorarBordas: true` para `/^segue-linha/` em `assets/js/robo-sim.js` (ganho unânime 12/12).
  - Publicar **`NEW_ARD_20M_0.43`** em `assets/rl-melhores/lineobst_20x12_s1_arduino` (superou o antigo em todas as 3 pistas sob `B_sem_borda`: `segue-linha+obst` `12,3 s 2/3 → 0,0 s 0/3`, `curva90+obst` `67,0% → 78,3%`). Backup dos arquivos antigos em `output/rl/historico/2026-12-20_lineobst_v090_backup/`.
  - **Manter** `OLD_ESP32_60M_0.90` publicado até que um novo treino ESP32 em `0,43 m/s` supere `0/3` travamentos em `segue-linha+obst`.
- **Verificação**: `py_compile` OK, `node --check assets/js/robo-sim.js` OK, `verifica_ino.py` OK (`0.0019` / `0.0006`), `empacota_melhores.py` (`14 arquivos .ino.js`), `PAGE ERRORS: []`. Sem commit (não solicitado).

### 2026-12-21 00:56 — Correção de régua: `eval_obst.py` (mesma métrica) nos modelos antigos (`0,90`) × novos (`0,43`)
- **Motivo**: na entrada `00:52`, o campo `acerto` do `melhores.js` recebeu `onLinePct` (`78,3%`, tempo vendo a linha no navegador), que **não é a mesma régua** dos `90,6% / 91,2%` anteriores (`eval_obst.py`, % de blocos superados em 4.096 arenas × 30 s).
- **Medição direta (`eval_obst.py`, `env_line.py` em `0,43 m/s`, `seed=123`)** [M]:
  - `OLD_ARD_20M_0.90` (`obst`): `cleared = 82,2%` (`16.203/19.723`), `fail_obst = 37,6%` (`3.781`), `fail_other = 5.598`, `timeouts = 689`, `done = 10.068`, `eval_ret = 81,7`.
  - `NEW_ARD_20M_0.43` (`curva90,obst`): `cleared = 58,8%` (`12.561/21.362`, **−23,4 pp**), `fail_obst = 36,6%` (`7.160`), `fail_other = 12.377`, `timeouts = 43`, `done = 19.580`, `eval_ret = 29,6`.
  - `OLD_ESP32_60M_0.90` (`obst`): `cleared = 89,1%` (`15.793/17.731`), `fail_obst = 39,3%` (`2.467`), `fail_other = 2.304`, `timeouts = 1.507`, `done = 6.278`, `eval_ret = 148,3`.
  - `NEW_ESP32_60M_0.43` (`curva90,obst`): `cleared = 82,6%` (`17.017/20.590`, **−6,5 pp**), `fail_obst = 5,2%` (`614`, **−34,1 pp**), `fail_other = 10.874`, `timeouts = 420`, `done = 11.908`, `eval_ret = 75,4`.
- **Leitura honesta**:
  - Os dois modelos novos (`0,43 m/s` + `curva90,obst`) **perderam no geral** em `eval_obst.py` frente aos antigos (`0,90 m/s` + `obst`), principalmente por `fail_other` (perda de linha após curva/desvio), embora o `NEW_ESP32_60M_0.43` tenha derrubado `fail_obst` de `39,3%` para **`5,2%`**.
  - Em contrapartida, a correção **`ignorarBordas` em `assets/js/robo-sim.js`** segue confirmada (**12/12** melhorias no navegador sem depender de trocar o modelo).
- **Decisão pendente do usuário**: restaurar `OLD_ARD_20M_0.90` em `assets/rl-melhores/lineobst_20x12_s1_arduino` (com `acerto` correto de `eval_obst.py`) ou manter `NEW_ARD_20M_0.43` (que teve `0/3` travado nos 3 mapas do site) — e corrigir o campo `acerto` em `melhores.js`.

### 2026-12-21 00:59 — Passagem de bastão consolidada: Segue-Linha com obstáculos (`lineobst`)
> Consolidado na fonte única de verdade (sem criar relatório paralelo) para que o próximo agente retome com todos os números medidos, causas confirmadas, regressões e hipóteses em aberto.

#### 1. Estado atual dos arquivos
- **Produção modificada (sem commit):**
  - `assets/js/robo-sim.js` (linha 3905): `ignorarBordas: true` também para `/^segue-linha/` (antes era só `'sumo'`). `node --check` OK.
  - `scripts/rl_gpu/env_line.py` (linha 178): `max_speed = 0.43` quando `mode_preset == "line"` (antes `0.90`). `py_compile` OK.
  - `scripts/rl_gpu/train.py` (linhas 135–155): novos args `--gamma` e `--ent-coef` com padrão automático `0.995` / `0.01` em modos com obstáculos. `py_compile` OK.
  - `.agents/rules/testar-hipoteses.md`: regra permanente `always_on` (testar hipóteses de forma controlada e comparar números antes de sugerir mudanças).
- **Modelos em `assets/rl-melhores/`:**
  - `lineobst_32x16_s1_60M_esp32.{ino,pt,ino.js}`: **ainda é o antigo** (`0,90 m/s`, `obst`).
  - `lineobst_20x12_s1_arduino.{ino,pt,ino.js}`: foi substituído pelo novo (`0,43 m/s`, `curva90,obst`) em `00:52`. **ATENÇÃO:** `assets/rl-melhores/melhores.js` está com `acerto: 78.3` (`onLinePct` do navegador, **régua errada**!) — precisa ser corrigido para `58.8` (`eval_obst.py`) **ou** restaurado para o backup antigo (`82.2` em `eval_obst.py` / `91.2` na régua original).
  - `lineobst_32x16_s1_20M_esp32.{ino,pt,ino.js}`: antigo (`0,90 m/s`, `obst`), não mexido.
- **Backups e treinos disponíveis em disco:**
  - Backup dos originais (`0,90 m/s`): `output/rl/historico/2026-12-20_lineobst_v090_backup/` (`lineobst_20x12_s1_arduino.{ino,pt}`, `lineobst_32x16_s1_60M_esp32.{ino,pt}`).
  - Novos treinos (`0,43 m/s`, `curva90,obst`, `seed=1`, `4.096` envs, `rollout=64`, `gamma=0.995`, `ent_coef=0.01`):
    - `output/rl/lineobst_v043/esp32/robo_line_esp32.{pt,ino}` (`60M`, `421.972` FPS, `Melhor ret.: 70.35`, `verifica_ino = 0.0019`, `(0.43f / 0.153f)`).
    - `output/rl/lineobst_v043/arduino/robo_line_arduino.{pt,ino}` (`20M`, `381.899` FPS, `Melhor ret.: 37.54`, `verifica_ino = 0.0006`, `(0.43f / 0.153f)`).

#### 2. Tabela 1 — Ablação inicial antes de editar (`task-1936`, 108 corridas, 25 s, sementes `101, 102, 103`, Playwright)
> Nota de método: nesta ablação os ângulos dos 3 ultrassons já estavam em `±50°` via clique real em `-> R1` (`rlAjustarUltrassons`). `A` = `tt200` (`0,43 m/s`) com borda; `B` = `tt200` sem borda; `C` = `n20_1000` (mais perto de `0,90 m/s`) com borda; `D` = `n20_1000` sem borda.

| Modelo | Mapa | `A_atual` (linha / casas / travado / contato) | `B_sem_borda` | `C_vel_treino` | `D_ambos` |
|---|---|---|---|---|---|
| ESP32 60M | `segue-linha+obst` | 23,0% / 17,7 / 15,0 s (3/3) / 71,3% | 82,0% / 30,3 / 12,3 s (2/3) / 53,7% | 73,3% / 73,3 / **0,0 s (0/3)** / 3,7% | 69,3% / **78,0** / **0,0 s (0/3)** / **1,0%** |
| ESP32 60M | `curva90+obst` | 64,7% / 55,0 / 0,0 s (0/3) / 1,0% | 80,3% / 63,0 / 0,0 s (0/3) / 0,3% | 59,3% / 68,7 / 0,0 s (0/3) / 1,7% | 76,0% / **80,0** / 0,0 s (0/3) / **0,0%** |
| ESP32 60M | `curva90+4desafios` | 51,7% / 56,7 / 0,0 s (0/3) / 1,7% | 63,7% / 63,0 / 0,0 s (0/3) / **0,0%** | 50,3% / 62,0 / 0,0 s (0/3) / 0,3% | 64,3% / **79,3** / 1,7 s (1/3) / 8,3% |
| Arduino 20M | `segue-linha+obst` | 55,7% / 39,3 / 4,7 s (1/3) / 21,3% | 88,3% / 19,0 / 16,0 s (3/3) / 69,0% | 43,7% / 43,0 / 6,3 s (1/3) / 34,0% | 77,7% / **69,7** / **0,3 s (0/3)** / **4,7%** |
| Arduino 20M | `curva90+obst` | 56,3% / 26,7 / 11,7 s (2/3) / 52,7% | 62,3% / **40,7** / **5,7 s (1/3)** / **24,7%** | 71,0% / 30,7 / 12,7 s (2/3) / 54,7% | 63,7% / 29,3 / 12,3 s (2/3) / 53,7% |
| Arduino 20M | `curva90+4desafios` | 35,7% / 23,3 / 13,7 s (3/3) / 60,7% | 52,3% / 28,0 / 10,7 s (2/3) / 49,3% | 66,3% / 42,7 / 6,7 s (2/3) / 32,3% | 62,0% / **57,0** / **3,3 s (1/3)** / **14,7%** |
| ESP32 20M | `segue-linha+obst` | 45,0% / 30,0 / 8,7 s (2/3) / 43,3% | 88,3% / 19,3 / 16,0 s (3/3) / 69,0% | 66,0% / **78,0** / **0,3 s (0/3)** / **4,3%** | 78,7% / 38,7 / 11,3 s (2/3) / 52,3% |
| ESP32 20M | `curva90+obst` | 49,3% / 42,0 / 4,3 s (1/3) / 19,3% | 18,0% / 40,3 / 1,0 s (0/3) / 0,0% | 50,0% / **61,7** / **0,0 s (0/3)** / 5,0% | 24,3% / 57,7 / 0,7 s (0/3) / 0,7% |
| ESP32 20M | `curva90+4desafios` | 36,3% / 44,7 / 2,3 s (1/3) / 11,7% | 29,3% / 38,0 / 4,3 s (2/3) / 0,0% | 47,3% / **58,7** / 3,7 s (1/3) / 16,7% | 27,3% / 57,7 / **0,7 s (0/3)** / **0,0%** |

#### 3. Tabela 2 — Comparação no navegador (`task-1986`, motor padrão `tt200`, 25 s × 3 sementes, `0` erros de página)
> **Importante:** diferente da ablação `task-1936`, aqui os 4 modelos foram aplicados via `applyCodeToRobot` + ajuste explícito de `±50°` na mesma página limpa (`window.RL_MELHORES[3]` como base). Com isso, `B_sem_borda` **melhorou 12/12 combinações** (4 modelos × 3 mapas).

| Modelo | Mapa | `A_com_borda` (linha / casas / dist / travado / contato) | `B_sem_borda` (linha / casas / dist / travado / contato) |
|---|---|---|---|
| `OLD_ESP32_60M_0.90` | `segue-linha+obst` | 23,0% / 17,3 / 2,29 m / 15,7 s (3/3) / 72,3% | **64,0% / 63,7 / 8,16 m / 0,0 s (0/3) / 2,3%** |
| `OLD_ESP32_60M_0.90` | `curva90+obst` | 58,3% / 42,3 / 7,07 m / 1,0 s (0/3) / 1,7% | **69,0% / 64,7 / 8,15 m / 0,0 s (0/3) / 0,0%** |
| `OLD_ESP32_60M_0.90` | `curva90+4desafios` | 51,3% / 54,3 / 7,45 m / 0,0 s (0/3) / 1,0% | **65,0% / 64,7 / 8,31 m / 0,0 s (0/3) / 0,3%** |
| `NEW_ESP32_60M_0.43` | `segue-linha+obst` | 23,0% / 17,0 / 2,29 m / 15,7 s (3/3) / 72,7% | 72,7% / 49,3 / 6,19 m / 6,0 s (1/3) / 27,3% |
| `NEW_ESP32_60M_0.43` | `curva90+obst` | 59,7% / 54,0 / 7,73 m / 0,0 s (0/3) / 0,7% | **78,7% / 65,0 / 8,33 m / 0,0 s (0/3) / 0,7%** |
| `NEW_ESP32_60M_0.43` | `curva90+4desafios` | 53,7% / 46,0 / 7,50 m / 0,0 s (0/3) / 2,3% | **66,0% / 63,3 / 8,34 m / 0,0 s (0/3) / 0,0%** |
| `OLD_ARD_20M_0.90` | `segue-linha+obst` | 41,0% / 30,7 / 4,45 m / 9,7 s (2/3) / 46,7% | 84,0% / 33,0 / 4,00 m / 12,3 s (2/3) / 53,3% |
| `OLD_ARD_20M_0.90` | `curva90+obst` | 55,7% / 37,3 / 6,68 m / 2,3 s (1/3) / 12,3% | 67,0% / 59,7 / 8,18 m / 0,0 s (0/3) / 0,3% |
| `OLD_ARD_20M_0.90` | `curva90+4desafios` | 50,0% / 52,0 / 7,70 m / 0,0 s (0/3) / 0,3% | 66,7% / 63,7 / 8,32 m / 0,0 s (0/3) / 0,0% |
| `NEW_ARD_20M_0.43` | `segue-linha+obst` | 23,0% / 16,7 / 2,35 m / 15,3 s (3/3) / 70,7% | **64,7% / 61,0 / 8,16 m / 0,0 s (0/3) / 3,3%** |
| `NEW_ARD_20M_0.43` | `curva90+obst` | 58,7% / 51,0 / 7,80 m / 0,0 s (0/3) / 0,0% | **78,3% / 63,0 / 8,27 m / 0,0 s (0/3) / 0,0%** |
| `NEW_ARD_20M_0.43` | `curva90+4desafios` | 41,3% / 52,3 / 7,45 m / 0,0 s (0/3) / 1,3% | **66,7% / 66,7 / 8,38 m / 0,0 s (0/3) / 0,7%** |

#### 4. Tabela 3 — Mesma régua GPU (`eval_obst.py`, 4.096 arenas × 30 s, `seed=123`, `env_line.py` em `0,43 m/s`, `task-2018`)
| Modelo | `cleared` (blocos superados) | `fail_obst(<20cm)` | `fail_other` | `timeouts` (30 s) | `done` | `eval_ret` |
|---|---:|---:|---:|---:|---:|---:|
| `OLD_ARD_20M_0.90` (`obst`) | **82,2%** (16.203/19.723) | 37,6% (3.781) | **5.598** | **689** | **10.068** | **81,7** |
| `NEW_ARD_20M_0.43` (`curva90,obst`) | 58,8% (12.561/21.362) | 36,6% (7.160) | 12.377 | 43 | 19.580 | 29,6 |
| `OLD_ESP32_60M_0.90` (`obst`) | **89,1%** (15.793/17.731) | 39,3% (2.467) | **2.304** | **1.507** | **6.278** | **148,3** |
| `NEW_ESP32_60M_0.43` (`curva90,obst`) | 82,6% (17.017/20.590) | **5,2%** (614) | 10.874 | 420 | 11.908 | 75,4 |

#### 5. O que está confirmado, o que regrediu e o que investigar a seguir
- **Confirmado:**
  1. `ignorarBordas: true` em `/^segue-linha/` (`robo-sim.js:3905`) eliminou o eco fantasma da borda superior no `D4 (-50°)` e melhorou **12/12** combinações em `task-1986` (`0` erros de página).
  2. Os novos `.ino` (`0,43 m/s`) têm equivalência fiel PyTorch × C++ (`verifica_ino.py`: `0.0019` ESP32, `0.0006` Arduino).
  3. No `NEW_ESP32_60M_0.43`, `fail_obst` despencou de **39,3% → 5,2%**.
- **Regrediu / Pendente:**
  1. Nos dois modelos novos (`0,43 m/s` + `curva90,obst`), `fail_other` disparou em `eval_obst.py` (Arduino `5.598 → 12.377`; ESP32 `2.304 → 10.874`), derrubando o `cleared` geral (**82,2% → 58,8%** e **89,1% → 82,6%**). **Hipótese em aberto:** as variáveis **`max_speed = 0.43`** e **`curva90`** foram alteradas **juntas** no mesmo treino — precisa separar por ablação (2×2): `(0.43, obst)` vs `(0.90, curva90,obst)` vs `(0.43, curva90,obst)` vs `(0.90, obst)`.
  2. Em `assets/rl-melhores/melhores.js`, o campo `acerto` do `lineobst_20x12_s1_arduino` precisa voltar para a régua do `eval_obst.py` (decidir se restaura o `OLD_ARD_20M_0.90` do backup ou mantém o `NEW_ARD_20M_0.43` com `acerto: 58.8`).
  3. Também vale checar **por que** `task-1936` (clique real em `-> R1`) deu `B_sem_borda` pior que `task-1986` (`applyCodeToRobot` direto): verificar se há diferença de estado inicial (`r.sensors`, `r.legacyOffsets`, `setDesafiosFixos`, `resetRobot` ou `detourYaw`) entre o caminho de clique real e o `applyCodeToRobot` no benchmark.
  4. **Treinar `0,43 m/s` com `env_line.py` sem misturar `curva90`**, ou com **mais passos (ex.: 60M no Arduino / 120M no ESP32)** / currículo em `curva90`, e medir sempre **as duas réguas**: `eval_obst.py` (GPU) **E** `testa_na_plataforma.py` / Playwright (navegador, motor `tt200`).

### 2026-12-21 07:48 — Validação de 14 cartões RL, oito alternativas e 46 vídeos

[Resultados e biblioteca de vídeos](../output/rl/validacao_1221/RESULTADOS.html) · [Comparação lado a lado](../output/rl/validacao_1221/COMPARATIVO.mp4)

A galeria original permanece como padrão. **Mostrar versões refinadas** ativa oito alternativas locais em `assets/rl-melhores/refinados.js`. Desmarcar e reaplicar em R1 ou R2 recupera o programa original. Pesos e firmwares originais preservados, inclusive na cópia `output/rl/validacao_1221/antes/`. A lista agora distingue blocos superados e corridas completas. As três taxas de linha anteriores foram recalculadas com a velocidade vigente. Nada foi enviado a servidor ou placa física.

#### Comparação pareada

Blocos superados entre os encontrados no `eval_obst.py`, com 4.096 arenas, 30 s, semente 123. A segunda prova usa 2.048 arenas, semente 337. Os casos de linha usam 0,43 m/s e obst sem curva90 nas duas colunas da comparação. Na GPU, labirinto, slalom e resgate mantêm 0,90 m/s. O navegador usa TT200, 60 quadros/s, 25 s, pelo botão R1. Casas são células distintas de 13,5 cm. Parado mede janelas de 3 s com deslocamento inferior a 1,8 cm. As duas colunas do navegador incluem o efeito da montagem.

| Rede | Blocos (%) | Segunda prova (%) | Casas | Parado (s) | Versão opcional |
|---|---:|---:|---:|---:|---|
| Segue-Linha · ESP32 60M | 89,07 → 91,94 | 88,49 → 91,69 | 55,78 → 64,26 | 2,34 → 0,02 | Sim |
| Segue-Linha · Arduino | 59,94 → 91,24 | 59,93 → 90,78 | 33,88 → 47,44 | 5,74 → 2,12 | Sim |
| Segue-Linha · ESP32 20M | 69,03 → 89,79 | 68,28 → 89,58 | 33,19 → 44,74 | 5,45 → 3,17 | Sim |
| Slalom · ESP32 32×16 | 91,14 → 90,76 | — | 57,00 → 66,81 | 4,41 → 1,38 | Não |
| Slalom · Arduino | 90,35 → 90,85 | 90,52 → 91,18 | 65,38 → 68,48 | 0,85 → 0,43 | Sim |
| Slalom · ESP32 64×32 | 91,18 → 91,52 | 91,85 → 92,17 | 60,42 → 60,83 | 2,89 → 2,73 | Sim |
| Labirinto · ESP32 32×16 | 81,00 → 80,59 | 79,97 → 80,08 | 52,38 → 50,56 | 3,56 → 5,21 | Não |
| Labirinto · Sem currículo | 81,89 → 81,84 | — | 50,94 → 49,25 | 5,75 → 4,71 | Não |
| Labirinto · Arduino | 80,42 → 80,62 | 79,79 → 78,90 | 52,54 → 54,58 | 2,55 → 2,25 | Não |
| Labirinto · ESP32 64×32 | 81,94 → 82,23 | 81,08 → 82,09 | 51,15 → 53,73 | 3,90 → 2,85 | Sim |
| Resgate · ESP32 | 78,66 → 79,37 | 78,26 → 79,38 | 40,04 → 41,38 | 3,10 → 2,83 | Sim |

Sementes de pista 351–374, exceto Slalom Arduino e Labirinto 64×32 (451–498 após ajuste da montagem) e Slalom/Labirinto 32×16 (triagem 211–226). Linha usa três configurações por semente, com obst na pista simples, obst na pista de 90° e quatro desafios (obst, curva90, falha, rampa). O ESP32 60M progrediu mais e ficou menos tempo sobre a linha (72,94% → 66,75%). No Resgate o contato com blocos passou de 18,42% a 20,46%. O ganho do Slalom 64×32 é pequeno. O Labirinto Arduino perdeu na segunda prova. Por isso permanece o original.

#### Treino controlado e causa da divergência

- Quatro PPO de 20.185.088 passos cada no Arduino, semente 1, 4.096 ambientes, rollout 64, gamma 0,995 e entropia 0,01. Avaliação comum com obst, sem curva90, a 0,43 m/s. Treinando a 0,43, obteve-se 59,30% sem curva e 59,94% com curva. Treinando a 0,90, 82,15% e 75,18% respectivamente. Na avaliação nativa com curva os dois últimos modelos de curva dão 58,80% e 75,50%. O firmware 0,43 com curva foi idêntico ao original. 78,3% no cartão Arduino era presença na linha. Os 91,2% da captura usavam outra física. O novo 91,24% empata no arredondamento.
- A semente dos desafios não fixa o ruído de IR e ultrassom. Só reposicionar preserva o relógio e a memória do programa. Com ruído controlado e nova inicialização, clique e aplicação direta coincidiram nos 18 pares de indicadores. Reutilizando o estado divergiram nos 18 (`estado2.jsonl`).
- Refinamento evolutivo dos 11 atores PPO, com 7 gerações de 16 indivíduos × 512 arenas × 480 passos por modelo. Arduino de linha partiu do backup de 0,90 e recebeu mais 9 gerações de 16 × 768 × 640. A seleção pondera passagem, avanço, falhas e retorno. O cabeçalho guarda o posicionamento medido dos ultrassons. A ficha converte a distância do centro para o eixo traseiro. Slalom e Labirinto Arduino tinham metadados ESP32 no checkpoint, corrigidos na reexportação para os testes da galeria.
- No Misto, 10 variantes de ganhos dos pesos por cartão foram avaliadas nas pistas 101–112. No calibrado, o ajuste escolhido multiplicou por 0,93 as entradas ligadas aos ecos da rede de campo. Com 24 pistas (125–148) × dois pisos × dois estados dos IR, a conclusão em 60 s foi de 27/96 para 28/96. Na repetição 301–324, de 29/96 para 32/96. Total 56/192 → 60/192, ganho de 2,08 pp. Há dependência entre repetições de uma pista. A melhora é pequena, sobretudo com IR descalibrado. Com piso escuro e IR ideal, 19/48 → 18/48. O v3 e o seletor v3 + J2 foram mantidos. A antiga taxa de 27,1% do calibrado usou outro protocolo de ruído.
- Os resultados com diferentes números de encontros e reinícios não são probabilidades de completar uma volta. Não se demonstrou melhora universal ou significância estatística. O teste C++ reproduz o ramo do simulador, inclusive os marcadores verdes. Na placa do Resgate, a leitura dos marcadores ainda precisa ser integrada.

#### Reprodução e arquivos

Na raiz do projeto, use `python scripts/rl_gpu/verifica_galeria.py` para verificar os percentuais, pacotes offline, placas, fichas e botões. Exemplo de prova de pista com a versão opcional em `python scripts/rl_gpu/compara_site.py output/rl/prova.jsonl 3 --refined --seeds 351:375`. Para uma comparação idêntica na GPU, use `python scripts/rl_gpu/eval_obst.py --ckpt assets/rl-melhores/lineobst_20x12_s1_arduino_refino.pt --line-curve90 0`. A lista anterior é preservada na pasta de cópia, e os registros individuais estão em `output/rl/validacao_1221/` (base, test, extra, pair*, final*, rob_*, blind_*). Verificação numérica no C++ em confere.log, cpp.log e ardcheck.log.

Os 46 MP4 combinam os registros de quatro PPO, 12 refinamentos e 30 variantes do Misto com reproduções do Chrome na pista 201. Não são capturas contínuas do treino. O comparativo separado usa a montagem final e o botão da galeria em ambas as versões. As gravações ilustram uma única pista. A reprodução e o final de cada MP4 foram verificados no Chrome.

### 2026-12-21 08:01 — Verificação visual de R1, destilação do Arduino e teste da montagem

Esta etapa atualiza N53. Na pista 517, o Arduino de 91,24% voltou pela linha em sentido contrário depois do bloco direito. A distância acumulada escondia a falha. O primeiro refino passou por quatro marcos em ordem e retornou à largada em apenas 2/64 corridas, ante 0/64 do original ativo e 6/64 do backup de 0,90. Na mesma triagem das sementes 351–382 o ESP32 60M passou de 31/64 para 63/64 e o ESP32 20M de 0/64 para 4/64.

Treinei o Arduino [20,12] para imitar o ESP32 60M refinado. Foram 4.096 ambientes por 1.000 passos, 8.000 atualizações e 618 parâmetros no ator final. O código compilado no PC diferiu no máximo 0,0032 em 1.200 passos. A avaliação de blocos com obst sem curva90 deu 59,94% → 92,33% na semente 123 e 59,93% → 92,11% na 337. Em 72 provas de 25 s no Chrome, a média de casas foi de 33,88 para 65,11, o tempo parado de 5,74 para 0,03 s e a presença sobre a linha de 39,75% para 66,99%. A galeria usa essa rede apenas na opção refinada. Os originais continuam como padrão. O primeiro candidato e o comparativo anterior estão em `output/rl/validacao_1221/primeiro_refino/`.

#### Controle independente por posição no Chrome

Na pista clássica com TT200 e 2WD traseira, cada célula conta retornos em 32 corridas de 40 s, sementes 601–632. O Chrome executou o simulador sem pintura, com passo fixo de 1/60 s, obstáculos conferidos nos pares e ruído inicial controlado. Em cada trajeto, a primeira visita aos discos de 115 px em (680,100), (660,370), (330,490) e (87,220) deve seguir essa ordem. Em seguida o centro tem de cruzar x=250 para a direita a até 55 px de y=100. Esse indicador permite desvios e não garante uma volta sem infrações.

| Pista e rede | Original | Só rede nova | Só montagem nova | Ambos |
|---|---:|---:|---:|---:|
| ESP32 60M com blocos | 13 | 8 | 29 | 32 |
| ESP32 60M com blocos e curvas de 90° | 5 | 8 | 23 | 25 |
| Arduino com blocos | 0 | 9 | 0 | 31 |
| Arduino com blocos e curvas de 90° | 0 | 8 | 0 | 29 |

O avanço dos ultrassons a partir do centro mudou de 24 para 18 px e o deslocamento lateral de ±14 para ±10 px. No ESP32 a maior parte do ganho veio da montagem. Trocar apenas os pesos piorou o total. No Arduino foi essencial combinar a rede destilada e a montagem. Sem comprovação de ganho nos demais objetivos, evitar substituição geral. As medidas são de simulação local, sem placa física.

#### Evidência visual

`output/rl/validacao_1221/PISTAS.html` reúne 208 capturas de 36 corridas a 1× no Chrome, com relógio e ruído naturais, aplicação pelo botão R1 e rastros sobre a captura final dos mapas fixos. Na pista 517, o Arduino destilado cruzou a largada aos 33,7 s com blocos e cotovelos. O ESP32 60M refinado cruzou aos 32,2 s com blocos. Ambos abriram a trajetória no trecho inferior. Na prova do Resgate, os dois voltaram para perto do início. No Misto os dois sobreviveram 60 s e terminaram fora da faixa. No Labirinto nenhum entrou na zona verde em 25 s. As capturas isoladas documentam comportamentos e não estimam taxas.

Para repetir, use `compara_site.py` com `--trajeto --fast --maps linha,cotovelo --seconds 40 --seeds 601:633` e alterne `--refined` e `--mount 18,10` ou `--mount 24,14`. Os arquivos de prova estão na pasta de validação com os prefixos indep, mesma e antiga. Ali também estão indep.py, direcao.py, ao_vivo.py, destila.py e pistas_reais.py. RESULTADOS.html reúne 47 vídeos com reproduções e registros de ajuste. O comparativo de 59 s foi refeito com o Arduino destilado.

### 2026-12-21 08:15 — Galeria principal sem histórico

A galeria passa a ter oito cartões, um por modalidade e placa. O Segue-Linha usa o ESP32 60M refinado e o Arduino destilado. Slalom e Labirinto conservam os modelos padrão ESP32 e Arduino. Resgate mantém o ESP32 e Misto mantém o seletor calibrado. A tela não carrega o seletor de versões. O servidor lista somente as saídas locais atuais e a página também filtra respostas de servidores anteriores.

A cópia integral está em `output/rl/historico/2026-12-21_galeria/`. Para repetir os ensaios com os índices antigos, use `compara_site.py` com `--original` ou `--refined`. Sem essas opções a prova usa a lista ativa, com os índices 0 e 1 para os dois Segue-Linha. Os scripts de reprodução da galeria anterior gravam em pasta de ensaio separada.

Em Chrome, as oito fichas, os arquivos de download e os botões R1, R2 e R1+R2 passaram em `scripts/rl_gpu/verifica_galeria.py`. Uma resposta simulada com 96 ensaios e três treinos atuais exibiu apenas os três atuais na área de treinos locais. Captura em `output/rl/validacao_1221/galeria_atual.png`.

### 2026-12-21 13:06 — Recuperação de linha em desvios consecutivos e vídeo didático

Atualizei os dois Segue-Linha com obstáculos na galeria local. A rede neural conserva os pesos. A rotina de recuperação registra um eco lateral enquanto os IR veem a linha, exige um eco frontal durante a perda da faixa e só atua se ela reaparecer no extremo oposto após mais de 2,2 s estimados. O giro dura até 22 ciclos, pode ser interrompido por proximidade frontal e fica subordinado à ré de segurança. O tempo real no hardware ainda precisa de validação. O exportador lê a opção `line_recovery` do checkpoint apenas para a configuração de 16 entradas com ultrassom e ciclo de 25 ms. Os demais cartões não mudaram.

Na bateria válida, cada placa percorreu 1.120 configurações com 1.071 combinações distintas de pista, desafios e locais dos blocos. Foram 4.480 corridas de 50 s no Chrome a 60 Hz, com TT200, 2WD traseira, bateria 3S cheia a cada largada, programa reiniciado e mesma semente de ruído por par. As séries preliminares `corridas_*` e `validas_*` foram excluídas porque o reposicionamento preservava consumo ou a preparação do mapa podia alterar a primeira leitura. Só `pares_*` entra no relatório. Doze repetições com desenho ativo e o firmware carregado pelo R1 reproduziram as trajetórias da validação.

| Modelo | Retornos por 1.120 | Indícios de contramão | Tempo médio nos pares com ambos os retornos |
|---|---:|---:|---:|
| ESP32 60M | 827 → 860 | 151 → 120 | 33,278 → 33,303 s |
| Arduino destilado | 815 → 849 | 155 → 122 | 33,329 → 33,355 s |

O critério exige quatro setores em ordem seguidos pelo cruzamento da largada para a direita. Permite desvios. A contramão é estimada por deslocamento contrário de 45 px em um segundo em regiões retas. O total inclui situações difíceis de propósito. Nas 640 comparações com obstáculos próximos, 239 → 305 retornos e 335 tentativas ainda sem retorno. No recuo superior, o custo médio nos pares que completaram aumentou cerca de 0,3 s. Nenhuma perda de retorno na amostra. Em 800 pares de reta e clássica, posições e ângulos amostrados foram idênticos. Os percentuais de blocos da GPU na galeria continuam sendo da rede.

Relatório, vídeos e registros em `output/rl/validacao_recuperacao/`. O vídeo usa nova execução da destilação com semente 1129, 4.096 arenas e 8.000 ajustes, diferença máxima de pesos igual a zero. Inclui visualização dos dados capturados e corridas do Chrome da réplica de 90°. Os MP4 de 28 s e 44 s foram verificados em 1080p a 30 fps. Os testes C++ no PC passaram para as duas placas, inclusive gatilhos, limite e interrupção. A cópia em `antes/` preserva os arquivos anteriores. Para reverter os dois cartões juntos, restaurar dali os arquivos .ino, .ino.js e .pt dos dois Segue-Linha e as duas entradas correspondentes de melhores.js. Sem publicação externa ou gravação em placa física.

### 2026-12-21 19:23 — Contorno na pista infinita e falso fim em 0,8 m

No Segue-Linha infinito, o centro do robô a mais de 28 px da faixa acionava o limite de 2 s até durante o contorno obrigatório. Além disso, sem projeção a partir de 40 px de distância, o avanço acumulado podia ultrapassar o salto máximo de 90 px na retomada. Nesse caso, até o robô em movimento recebia “parou”.

Em `assets/js/robo-sim.js`, a reta gerada com obstáculo registra sua posição ao longo do percurso. Dentro de 100 px do bloco ou 65 px do cone lateral associado, o desvio é permitido e o avanço é projetado nessa reta. Os raios ficam contidos nos 340 px do trecho. Fora dessas regiões continuam os limites usuais. A regra vale para as variantes infinitas de Segue-Linha e Resgate que usam essa peça, inclusive no treino do navegador. O Misto mantém o recorte e a regra próprios. Nenhuma alteração nos pesos, no firmware, nas pistas fixas ou nas métricas da GPU.

Em 13 sementes (1–12 e 45), dois modelos e duas versões, foram 52 corridas no Chrome pelo botão R1 com TT200, 60 Hz, até 20 s, sem pintura na bateria. As posições e os ângulos amostrados a cada 250 ms coincidiram por par até a interrupção antiga. Antes, 26/26 encerravam no primeiro desvio. Agora, 26/26 passaram pelo primeiro bloco e retornaram a até 10 px do eixo entre x=500 e 665. Aos 20 s, 25 ainda rodavam. O Arduino colidiu aos 13,52 s no segundo cone da semente 45. Nessa semente, a disposição inicial reproduz a imagem, sem confirmação da semente original. Quatro repetições com desenho ativo confirmaram os dados. O ESP32 passou de 0,78 m aos 4,13 s para 5,97 m aos 20 s. Trata-se de uma correção na arbitragem da simulação. A amostra usa a mesma reta de abertura e não mede taxa geral de sucesso.

Teste automático com `node scripts/teste_contorno_infinito.js`. Evidências, cópia anterior, vídeo e scripts em `output/rl/validacao_contorno/`. Para repetir nessa pasta, executar `python chrome.py both fast`, `python chrome.py antes`, `python chrome.py` e `python validar.py`.

### 2026-12-21 20:35 — N70 · Validação obrigatória no navegador antes da aprovação

Os 91,9% do ESP32 e 92,3% do Arduino medem blocos no avaliador da GPU. N69 verificou uma manobra de abertura com relógio controlado. Nenhum desses resultados mede a chance de completar a corrida pelo fluxo normal do site.

A regra do §1.5 passa a exigir uso da interface e revisão visual antes da aprovação. Ela consta em `AGENTS.md`, `.agents/rules/validacao-navegador.md`, `docs/RL-GPU-OBSTACULOS.md` e `scripts/rl_gpu/README.md`. O cabeçalho de `testa_na_plataforma.py` esclarece o uso de tempo controlado. A nova coleta `scripts/rl_gpu/valida_navegador.py` grava o Chrome em perfil limpo, a 1×, desde a abertura até o encerramento ou o limite de observação. Confere o código carregado e registra o vídeo, as imagens, a montagem e as mensagens da interface. O log bruto indica revisão pendente ao sair do coletor. A decisão após examinar as imagens consta aqui.

| Hora | Configuração do R1 | Observação [M] | Evidência em `output/rl/` |
|---|---|---|---|
| 20:28 | ESP32 60M, infinita, semente 206046733 | Colisão com o cone a 1,8 m na primeira tentativa | `validacao_interface/esp32_inicial_fim.png` |
| 20:29 | Arduino destilado, infinita, semente 381276868 | Ativo aos 60 s, 21,0 m | `validacao_interface/arduino_inicial_fim.png` |
| 20:34 | ESP32 60M, `sl-inf`, semente 883323516 | 19,4 m em 60 s de relógio. Houve avanço e retomadas após os blocos. O último desvio ainda estava em curso no fim da coleta. | `validacao_navegador/20261221_203329_423909/001/` |
| 20:34 | Arduino destilado, `sl-classica`, dois blocos, semente indisponível na interface | Ativo aos 60 s. Nas duas passagens pela curva inferior direita sem bloco, o robô saiu da linha e depois a recuperou. Falha a investigar. | `validacao_navegador/20261221_203338_761133/001/`, incluindo `curva.png` |

Verificação com TT200, bateria 3S e ultrassons, pelos controles visíveis do Chrome. As duas gravações WebM foram decodificadas e inspecionadas por quadros a cada 2 s e em detalhe na curva. A amostra verifica a coleta, sem aprovar modelos. Pistas diferentes, sem comparação pareada nem estimativa de ganho. FPS de treino, passos e deltas não se aplicam. Nenhuma alteração de firmware, pesos, mapas, penalidades ou galeria.

### 2026-12-25 16:58 — N74 · StormLine V1 procura a linha em vez de seguir reto

- Arquivos: `index.html`, em `makeDefaultCodigoForRobot('segue-linha')` e `mergeWithDefaults`. Nenhuma mudança em pista, física, sensores, treinos ou galeria.
- Falha reproduzida: em `pid_follow_v1.ino`, sem nenhum IR na faixa o erro virava 0 e o robô seguia reto até a borda. Ocorria no bico da clássica, depois do S, e nas curvas de 90°. Em 8, Aleatória e Infinita sem desafios a linha não se perde e o resultado não mudou.
- O que mudou no `.ino`: se A0 ou A4 viu a faixa até 150 ms antes da perda, é curva fechada e o robô gira na hora para aquele lado. Caso contrário, segue reto por 350 ms, para atravessar falhas, dá ré por 150 ms e gira para o último lado visto. Velocidade, ganho e limite não mudaram.
- Quem recebe junto: o mesmo gerador fornece o código inicial do Robô 2 no Segue-Linha, do Robô Base e do botão Manual quando não há outro código. O StormLine V1 salvo no navegador ou vindo da nuvem é atualizado se estiver sem edição. Um código editado fica como está e apenas o “restaurar original” passa a trazer o corrigido. Robôs criados pelo usuário não são alterados.
- Config de teste: N20 1000 RPM, LiPo 2S 450 mAh, 2WD traseira, 5 TCRT5000, 1×. Bateria em relógio controlado a 60 Hz com variação de ±3 ms por quadro, largada deslocada em até ±20 px ao longo da faixa, ±3 px de lado e ±0,06 rad, e as mesmas sementes para as três versões. Os tempos foram escolhidos na clássica com as sementes 1–40. A tabela usa as sementes 101–180, reservadas para a conferência.
- Métrica: volta completa na ordem da pista, com salto máximo de 90 px. “Saiu” é passar de 28 px da faixa por mais de 2 s, a regra do site na infinita.

| Pista (relógio controlado) | Original | Só memória do último lado | N74 |
|---|---:|---:|---:|
| Clássica, primeira volta em 60 s | 0/80 | 0/80 | 75/80 |
| Curvas 90°, primeira volta em 40 s | 0/20 | 20/20 | 20/20 |
| Curvas 90° aleatória, primeira volta em 40 s | 0/30 | 30/30 | 30/30 |
| Curvas 90° infinita, ativo aos 60 s | 0/20 (9,8 m) | 20/20 (38,9 m) | 20/20 (38,8 m) |
| Com Falhas, primeira volta em 40 s | 20/20 | 18/20 | 20/20 |
| Com Falhas aleatória, primeira volta sem sair | 26/30 | 20/30 | 30/30 |
| Com Falhas infinita, ativo aos 60 s | 20/20 | 17/20 | 20/20 |
| Em 8 · Aleatória · Infinita | 20/20 · 30/30 · 20/20 | 20/20 · 30/30 · 20/20 | 20/20 · 30/30 · 20/20 |

- Hipóteses descartadas: guardar só o último lado não resolve o bico da clássica, porque a linha some com o sensor do meio, e piora as falhas. Escolher, na bifurcação, o ramo mais próximo do último erro piorou a clássica (2/40 com 350 ms, contra 8/40 sem a regra). Girar até o sensor do meio ver a linha também não ajudou. Sem a ré, o acerto na clássica oscilou de 8/40 a 35/40 conforme o tempo. Com ela, ficou entre 32/40 e 39/40 com 330–390 ms de reta e 100–200 ms de ré. Fora dessa faixa caiu até 15/40.
- O que continuou falhando: no bico da clássica a ida e a volta ficam quase sobrepostas. O robô reencontra a linha, mas às vezes volta pelo S, no sentido contrário. Em 60 s, 31 das 80 corridas tiveram isso em alguma das voltas, sem nenhuma saída da pista. Em Com Falhas aleatória houve 2/30.
- Navegador, §1.5 [M]: fluxo visível, desenho e relógio normais, 1×, 51 a 60 quadros por segundo, sem erro de página. Primeira tentativa na clássica: original parou na borda aos 10 s; N74 fez 2,7 voltas em 45 s. Outras duas tentativas de 60 s completaram a primeira volta e pegaram o S de volta uma vez cada, aos 59 s e aos 43 s. Ao todo, 8 de 10 passagens certas pelo bico. Uma corrida em cada uma das demais (Curvas 90°, Com Falhas, Em 8, Aleatória, Infinita e as variantes aleatória e infinita de 90° e Com Falhas) terminou na linha. O R2 recebeu o código novo e, com os dois robôs por 30 s, nenhum ficou mais de 0,87 s sem ver a linha. Todas as gravações do N74 foram revisadas por quadros.
- Também verificado: compilação do `.ino` em C++ com avisos ligados e nove casos de decisão, robôs salvos no navegador e recebidos da nuvem em quatro situações, e leitura dos novos tempos pela Otimização como parâmetros ajustáveis.
- Antes → Depois: clássica 0% → 93,75% (+93,75 pp) na primeira volta [M]. FPS de treino: não se aplica.
- Régua: honesta. Confundido com: nada.
- Efeito colateral ou perda: o robô para de seguir reto quando é largado fora da faixa: anda 350 ms, dá ré e fica girando.
- Decisão: publicado em 25/12/2026, a pedido do usuário depois de ver o resultado. Blocos e cones não foram testados, porque este robô não tem ultrassom.
- Limite: tudo em simulação. **Pendente de teste no robô real**, onde os tempos dependem do motor, da bateria e do piso.
- Evidências: vídeos, registros e scripts em `robostorm/stormline-v1/`, na pasta do projeto, fora do repositório. N71 a N73 estão reservados às entradas propostas dos três vídeos de 22 e 23/12.

### 2026-12-25 18:08 — N75 · Treinar na placa do Google Colab pela plataforma

Novo caderno `scripts/rl_gpu/colab_robostorm.ipynb`, que baixa o repositório, abre o `dashboard.py` e mostra a plataforma numa moldura. O caderno marca a cópia do `index.html` na máquina do Colab, e a página marcada treina no próprio endereço. Na aba RL GPU, o botão "☁ Treinar no Colab" abre o caderno. O uso local continua em `127.0.0.1:8795`, e o `dashboard.py` não mudou. O caderno baixa cada treino e desliga a máquina após 20 min sem treino.

- Verificação no Colab com a T4, pelos controles visíveis do Chrome, 1× [M]: Segue-Linha, Arduino [20,12] e ESP32 [32,16], 2.048 robôs, 6 milhões de passos por alvo. Primeira rodada: 69 s para os dois alvos, 200 mil passos/s no ESP32; a rede do Arduino foi aplicada no R1 e seguiu a linha na Clássica. Segunda rodada, com Curvas 90°, já com o caderno publicado aqui: 72 s, 191 mil passos/s.
- Desligamento sem treino testado com 1 min no lugar de 20: a máquina foi desligada e o Colab mostrou 0 sessões.
- Custo: a T4 gasta cerca de 1,32 crédito por hora.
- Caminho sem moldura: um `.ino` do mesmo exportador, treinado sem placa, foi importado no site publicado e seguiu a linha na Clássica.
- Limite: uma rodada de cada, para ver o fluxo e a velocidade, sem comparar modelos. Os treinos não são candidatos à galeria. A chegada do `.zip` ao computador não foi conferida na pasta.
- Mapas, obstáculos, penalidades, pesos e parâmetros de treino não mudaram.

### 2026-12-25 20:15 — N76 a N79 · Quatro defeitos achados no teste das 32 pistas

Comum às quatro: arquivos `index.html` e `assets/js/robo-ai-lab.js`; base `6e59f12`. Nenhuma pista, obstáculo, punição, física, rede ou peso de treino mudou. Tudo é simulação, sem teste no robô real. Régua: honesta. FPS de treino RL: não se aplica.

Como foi medido: em **relógio controlado**, a página do site roda a 60 Hz sem desenhar, com o ruído dos sensores sorteado por semente; serve para comparar. No **navegador (§1.5)**, os cliques são os do usuário, a 1×, com desenho, ruído e relógio normais, entre 43 e 59 quadros por segundo, gravados e revisados. "Percurso completo" no Slalom é passar pelos 6 pontos da pista na ordem, a até 56 px de cada um, em 40 s.

**N76 · "→ R1" do RL e a montagem salva**
- Falha reproduzida: aplicar uma rede no R1 gravava motor, bateria e sensores dela no StormLine V1 (N20 com 5 IR virava TT com 8 IR e 3 ultrassons), continuava depois de recarregar e chamava 7 gravações na nuvem. Se a montagem salva era própria, ela se perdia.
- O que mudou: enquanto o R1 roda uma rede (→ R1, → R1+R2, aplicação automática ou treino ao vivo), a montagem não vai para o cadastro nem para a nuvem. ↺ Manual e Restaurar original devolvem a montagem salva. A mensagem do → R1 avisa que ela não muda.
- Antes → Depois [M]: montagem salva preservada em 0/4 → 4/4 situações (→ R1, → R1+R2, → R1 e ↺ Manual, → R1 e Restaurar original). A montagem usada na corrida é a mesma de antes.
- Continua como era: editar ou importar código com a rede no R1 grava aquele código no robô aberto, e a montagem vai junto. "Aplicar em R1" da Otimização também grava. Montagem já trocada por versões anteriores não volta sozinha.

**N77 · ▶ Otimizar na pista infinita**
- Falha reproduzida: a geração ao vivo não tinha fim enquanto houvesse robô vivo. No Segue-Linha infinito, 0 gerações em 40 s de tela.
- O que mudou: a geração usa o mesmo prazo do Turbo (80 s simulados, crescendo se alguém sobrevive), com teto de 120 s no ▶ Otimizar. A nota na tela agora muda no fim de cada geração.
- Antes → Depois [M]: em 40 s no navegador, geração 1 sem fim → 3 gerações concluídas. O campeão de dois treinos fez 54,3 m e 53,9 m em 60 s na arena (mediana de 10 pistas), contra 37,5 m do código manual, com 10/10 vivos nos três casos. No navegador, 36,5 m em 40 s, vivo.
- Custo: mais voltas de treino para o mesmo tempo de tela, e a nota ao vivo deixou de crescer sem limite.

**N78 · Sensores no Slalom**
- Falha reproduzida: o robô de fábrica não tem ultrassom e Sensores vem desligado; 0/15 treinos completaram.
- O que mudou: ao abrir o Slalom com um robô sem ultrassom, Sensores liga sozinho e a tela mostra "Ligado pela pista". Desmarcar vale até trocar de pista, e a escolha guardada do usuário não muda. Fora do Slalom a opção volta ao que era.
- Treino [M]: percurso completo em 0/15 → 13/15 (cinco pistas, as mesmas sementes 1 a 3, até 22 s de tela).
- Arena, 10 corridas por treino, relógio controlado [M]:

| Pista | Antes (3 treinos) | Depois (3 treinos) |
|---|---:|---:|
| Cones Clássico | 0/30 | 14/30 (8, 3, 3) |
| Chicane Apertada | 0/30 | 9/30 (0, 7, 2) |
| Slalom c/ Paredes | 0/30 | 17/30 (4, 6, 7) |
| Pista Escorregadia | 0/30 | 15/30 (0, 9, 6) |
| Slalom Aleatório, pistas novas | 3/30 | 11/30 (6, 2, 3) |

- **Descartado, Slalom infinito:** com Sensores ligado o robô piorou. Em 30 pistas por 60 s, sem Sensores a mediana foi 33,7 a 43,0 m com 18/30 vivos; com Sensores, 11,0 a 11,8 m com 3/90 vivos. Ali a opção continua desligada, e o treino é idêntico ao anterior.
- Navegador, primeira tentativa de cada, preservadas [M]: Cones Clássico 1/6, 1/6 e 3/6 pontos; Chicane 2/6. Nenhuma completou. Em duas das três o robô cruzou o campo pelo meio dos cones sem bater, mas depois ficou contornando a pista por fora. Antes, seguia reto e parava no último cone.
- Decisão: a opção ligada é melhor que desligada, mas o Slalom **não está resolvido**. "Prova completa" no treino ainda não garante a corrida.

**N79 · Mapa Misto**
- Falha reproduzida: caía na lógica do futebol. Nota 233 em 60 gerações, igual à do código manual, e batida no 1º bloco.
- O que mudou: o Misto entra na lista das pistas de linha com obstáculos e liga Sensores como no N78. Depende do N78.
- Arena, 10 pistas por treino, 60 s, relógio controlado [M]: mediana de 1,1 m antes (manual e três treinos) → 14,7, 12,1, 14,6, 15,3 e 1,4 m em cinco treinos de 4 a 5 gerações. Melhor corrida: 24,9 m. Vivos aos 60 s: 0/50.
- Navegador [M]: antes, bateu a 1,1 m. Depois, bateu a 4,8 m, parou a 11,8 m, e seguia vivo aos 16,0 m quando a gravação acabou, aos 45 s.
- O que continua falhando: trava em paredes de labirinto e cones, e um treino em cinco ainda bate no 1º bloco. A rede de RL do Misto segue melhor na resistência (14/30 vivas aos 60 s no teste das 32 pistas).

**Outras pistas:** com a mesma semente, o treino das 22 pistas fixas e aleatórias de Segue-Linha, Sumô, Futebol, Resgate e Labirinto gerou código e sensores idênticos aos da base. Resgate e Labirinto infinitos deram o mesmo campeão. No navegador, Clássica 13/13 pontos e Regional OBR 8/8, com desvio dos três blocos.

- Decisão: publicado em 25/12/2026, a pedido do usuário depois de ver o resultado. Slalom e Mapa Misto seguem em aberto.
- Evidências: vídeos, trajetos, medidas e scripts em `robostorm/correcoes-pistas/`, na pasta do projeto, fora do repositório.

### 2026-12-25 22:45 — N80 a N84 · Slalom e Mapa Misto na Otimização

Comum a todas: arquivos `assets/js/robo-ai-lab.js` e `index.html` (só a versão do script); base `ef1aba1`. Nenhuma pista, obstáculo, punição ou física mudou. O que mudou no treino está em N80 e N81. Tudo é simulação, sem teste no robô real. Régua: honesta. FPS de treino RL: não se aplica.

Como foi medido: a arena do site (`robo-sim.js`) roda a 60 Hz em relógio controlado, com ruído dos sensores por semente e os obstáculos acompanhando o robô. Treino: o próprio ▶ Otimizar, sem tela, 24 robôs, 5 gerações, sementes 1 a 3. Conferência: sementes 3001 a 3030, que não foram usadas para escolher nada. Nas pistas fixas cada semente também sorteia o lugar dos desafios. "Percurso completo" é o mesmo do N78: os 6 pontos na ordem, a até 56 px, em 40 s.

**Causa medida [M]**
- Em 158 falhas das quatro pistas fixas, 154 vieram depois de o robô ficar mais de meio segundo virado para trás. Na aleatória, 34 de 35; no Misto, 66 de 97.
- Caminho livre existe: em 200 sorteios por pista, só a chicane teve 2 sem passagem.

**N80 · Treino do Slalom**
- O que mudou: a rodada de treino acaba na chegada, e o tempo que sobra dos 28 s conta como andado. Antes o robô continuava somando pontos depois da prova.
- Isolado, não foi medido na arena: [—].

**N81 · Memória de direção no Slalom**
- O que mudou: o código gerado passa a guardar o rumo da largada (giroscópio), quanto andou (comando dos motores × tempo) e os últimos 16 ecos do ultrassom como pontos no chão. A cada volta escolhe, entre 13 rumos de −90° a +90°, o livre mais perto da frente. Também aprende andando a diferença entre os dois motores.
- Só usa o que o robô real tem: MPU-6050, três HC-SR04 (frente e ±47°), os IR e o relógio. Nenhuma posição do simulador entra no código. O MPU-6050 já está na lista de estoque. Ele ocupa A4 e A5, e o IR que estava em A4 vai para A6: serve no Nano, mas o Uno não tem A6.
- Treino: os 3 melhores e o campeão atual correm mais 6 cenários iguais, e só troca quem ganha com folga (1,5 erro-padrão). Sem isso o treino piorava o robô: no Misto, 41/50 com os números de partida e 11 a 16/30 depois de treinar.
- Arena, 30 corridas por treino, relógio controlado [M]:

| Pista | Antes (3 treinos) | Depois (3 treinos) |
|---|---:|---:|
| Cones Clássico | 66/90 (10, 29, 27) | 90/90 (30, 30, 30) |
| Pista Escorregadia | 34/90 (14, 6, 14) | 89/90 (29, 30, 30) |
| Slalom Aleatório | 35/90 (9, 14, 12) | 87/90 (30, 29, 28) |
| Slalom c/ Paredes | 16/90 (1, 4, 11) | 61/90 (21, 18, 22) |
| Chicane Apertada | 14/90 (4, 4, 6) | 64/90 (19, 23, 22) |

- Na mesma montagem em que treinou, 10 corridas por treino, quatro pistas fixas [M]: 24/120 → 110/120. As 10 falhas são todas de um sorteio da chicane.
- O que continua falhando: passa pelo lado errado de uma parede e perde um dos 6 pontos, mesmo chegando ao fim; às vezes raspa na ponta da parede.

**N82 · Dois modos no Mapa Misto**
- O que mudou: o IR diz que chão é. Todo escuro por 0,1 s, modo campo, igual ao N81. Claro longe das bordas, modo linha: segue a faixa, guarda onde ela estava ao desviar de um bloco e atravessa a pista procurando a faixa quando sai do campo. A borda branca e a parede corrigem a posição e o desvio do giroscópio.
- Arena, 60 s [M]: vivos 2/90 (2, 0, 0) → 60/90 (21, 18, 21). Mediana por treino: 10,2, 13,0 e 2,0 m → 39,4, 35,4 e 39,4 m.
- O que continua falhando: sai da linha, para diante de paredes compridas e, menos vezes, bate.

**N83 · Slalom infinito com Sensores, e correção do N78**
- Erro do N78: a medida do Slalom infinito rodava sem desenhar, e sem o desenho os cones não acompanhavam o robô. Depois dos primeiros metros a pista ficava vazia. Os "33,7 a 43,0 m com 18/30 vivos" não valem. Medindo certo, os mesmos três treinos dão mediana de 5,4 m e 0/90 vivos. As outras medidas do N78 e as do N79 foram refeitas e não mudam.
- O que mudou: Sensores liga também no Slalom infinito, com a lógica do N81.
- Arena, 60 s [M]: vivos 0/90 → 47/90 (17, 13, 17). Mediana 5,3 m → 38 m.

**Erros de medida, com os números de partida, 30 corridas por caso [M]**

| Caso | Cones | Escorr. | Aleat. | Paredes | Chicane | Infinito | Misto |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sem erro | 30 | 30 | 30 | 22 | 22 | 17 | 21 |
| Giroscópio lê 5% a mais | 30 | 29 | 30 | 23 | 16 | 19 | 17 |
| Desvio de 0,03°/s e 1% | 30 | 30 | 30 | 21 | 19 | 14 | 20 |
| Desvio de 0,06°/s e 1% | 30 | 29 | 30 | 22 | 20 | 11 | 18 |
| Desvio de 0,2°/s e 2% | 30 | 30 | 30 | 21 | 20 | 12 | 0 |
| Desvio de 1°/s | 28 | 28 | 28 | 18 | 17 | 3 | 0 |
| Motores 8% para cada lado | 30 | 26 | 30 | 19 | 21 | 20 | 18 |
| Largada 1,5° torta | 29 | 28 | 30 | 19 | 19 | 14 | 9 |
| Largada 3° torta | 0 | 2 | 29 | 5 | 5 | 16 | 1 |
| Motor TT | 30 | 29 | 30 | 19 | 20 | 17 | 19 |
| Sem giroscópio | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Para o robô real: alinhar a largada, calibrar o giroscópio parado e medir a velocidade (`cmPorSeg`). As funções do MPU-6050 vão como comentário no código, prontas para a biblioteca MPU6050_light. O código passou no compilador C++ com funções de imitação do Arduino; não foi gravado numa placa.

**Navegador (§1.5), primeira tentativa de cada, preservadas [M]**
- Cones Clássico, Pista Escorregadia, Slalom c/ Paredes e Chicane Apertada: 6/6 pontos. Slalom Aleatório: 5/5. Um treino e uma corrida de cada, entre 57 e 59 quadros por segundo.
- Slalom infinito: 38,7 m, bateu aos 59 s.
- Mapa Misto, três corridas: 27,8 m, saiu da linha aos 41 s; depois 34,9 m e 42,3 m, vivo aos 60 s nas duas.
- Versão da base, mesmas telas: Cones Clássico 2/6, Slalom c/ Paredes 0/6, Slalom infinito bateu a 8,6 m, Mapa Misto parou a 1,9 m. A montagem da pista é sorteada a cada gravação.
- Pistas que não mudaram: Clássica 13/13. Regional OBR 5/8 em 40 s na primeira e 8/8 na segunda; a base, num treino, fez 0/8. A variação é do treino, não desta mudança.

**N84 · Tentativas descartadas [M]**
- Zigue-zague decorado para as pistas fixas: paredes 28 → 23 a 28 de 40, chicane 34 → 24 a 29 de 40.
- Centrar pelo meio entre os cones dos dois lados: ajuda na largada 3° torta (Cones 0 → 6 de 30), mas derruba paredes de 22 para 12.
- Puxar a média do rumo para zero na linha do Misto: 17 → 2 a 10 de 20 vivos.
- Lembrar da parede por 2 a 3,5 vezes mais tempo: sem ganho claro.
- Cinco ultrassons em vez de três: resultado parecido, com mais peças.
- Porta mais estreita no treino (44 px): um treino do Cones Clássico caiu para 10/30.
- Trocar de campeão com folga menor nas pistas fixas: junto com a porta estreita, no mesmo treino de 10/30.
- Estimar o rumo só pelos motores, sem giroscópio: com motores iguais, Cones 0/30, Aleatório 27/30 e Misto 18/30. Com 1% de diferença entre eles, 0/30 em todas.

**Outras pistas:** com a mesma semente, 24 treinos de Segue-Linha, Resgate, Labirinto, Sumô e Futebol (fixas, aleatórias e infinitas) deram nota, código e sensores idênticos aos da base.

- Decisão: publicado em 25/12/2026, a pedido do usuário depois de ver o resultado. Falta o teste no robô real.
- Evidências: vídeos, medidas e scripts em `robostorm/slalom-misto-otimizacao/`, na pasta do projeto, fora do repositório.

### 2026-12-26 06:05 — N85 a N89 · RL do Slalom e do Mapa Misto

Comum a todas: base `288dbf9`. Arquivos: `scripts/rl_gpu/espelho/` (novo), três cartões e três redes novas em `assets/rl-melhores/`, `index.html`, `assets/js/ficha-montagem.js` e `scripts/rl_gpu/verifica_galeria.py`. Nenhuma pista, obstáculo, punição ou física do site mudou. Tudo é simulação, sem teste no robô real. Régua: a própria arena do site, 60 s por corrida. FPS de treino: ver planilha (0,6 a 2,1 milhões de passos/s na L4 do Colab, 64 a 102 mil no processador).

Como foi medido: página do site a 60 Hz em relógio controlado, rede aplicada pelo botão → R1, ruído dos sensores por semente. "Percurso completo" é passar pelos pontos da pista na ordem, a até 56 px, em 60 s. Escolha das redes: sementes 500000 e 700000 no espelho e 2001 a 2048 no site. Confirmação: sementes 3001 a 3090 no Misto e 4001 a 4030 no Slalom, as mesmas para as redes antigas e as novas.

**N85 · Espelho do simulador**
- Causa: a RL do Slalom treinou em corredor estreito (`env_line.py`) e o site tem campo aberto. Lá ela superava 91% dos blocos, mas no site completava 0 a 10 de cada 30 corridas.
- O que mudou: física, IR, ultrassom, mapas e regras de fim do `robo-sim.js` foram copiados para um núcleo único, usado no processador e na placa. PPO com crítico que vê o estado verdadeiro e fica fora do `.ino`.
- Conferência em 108 pistas (9 tipos × 12 sementes) [M]: obstáculos e pontos iguais, ultrassom diferente em menos de 0,6% das leituras, trajetos com até 2 px (0,9 cm) de diferença e o mesmo motivo de fim. Um caso terminou 1 volta antes.
- O `.ino` foi comparado com a rede num compilador C++ [M]: diferença média de 0,002 na saída. A máxima, 0,13 a 0,27, aparece em voltas isoladas, quando uma marca de 13,5 cm cai uma volta antes. O ramo ESP32, com a leitura do MPU-6050, compila com funções de imitação; não foi gravado numa placa.

**N86 · Slalom: duas redes, ESP32 [64,32], 5.352 parâmetros cada**
- Entradas: 8 IR, 3 ultrassons com histórico, rumo do giroscópio, deslocamento pelos comandos dos motores, rastro das últimas marcas e 6 células de memória aprendidas. Nenhuma posição do simulador entra na rede.
- "Slalom em pista aberta": 300 milhões de passos nas pistas com chegada (semente 31). "Slalom infinito": a mesma rede com mais 200 milhões, já com as pistas sem fim (semente 51). 10.000 pistas, motores até 4% diferentes para cada lado. O raio dos pontos no treino é menor que no site (50 px em vez de 56), então a regra ficou mais difícil.
- Arena, sementes 4001 a 4030, com obstáculo e gargalo ligados em todas, como o → R1 faz [M]:

| Pista | Antes (ESP32 [32,16]) | Pista aberta | Infinito |
|---|---:|---:|---:|
| Cones Clássico | 1/30 | 29/30 | 24/30 |
| Chicane Apertada | 1/30 | 29/30 | 23/30 |
| Slalom c/ Paredes | 3/30 | 20/30 | 23/30 |
| Pista Escorregadia | 4/30 | 26/30 | 28/30 |
| Slalom Aleatório | 6/30 | 26/30 | 25/30 |
| **Total com chegada** | **15/150** | **130/150** | **123/150** |
| Slalom infinito, sem gargalo, vivos aos 60 s | 6/30 (13,8 m) | não serve (2/30) | 29/30 (23,2 m) |
| Slalom infinito com gargalo | 5/30 (9,2 m) | não serve (0/30) | 30/30 (22,6 m) |

- Nas sementes 3001 a 3030, usadas para escolher entre as duas: pista aberta 141/150, infinito 126/150, antes 17/150. Os dois números do infinito na rede de pista aberta são das sementes 2001 a 2030.
- O que continua falhando: parede em cima da passagem. O robô desvia, passa raspando fora de um ponto e chega ao fim sem ele.

**N87 · Mapa Misto: rede única, ESP32 [64,32], 4.770 parâmetros**
- Causa da falha que mais pesava: ao sair do campo o robô seguia quase reto e não achava a linha. No treino, andar para a frente valia mais que ir na direção da linha. Com o peso lateral maior, ele atravessa a pista procurando a faixa. No site, 34/48 → 37/48, medida confundida com seis entradas novas na rede.
- Treino: 150 milhões de passos (semente 2) e mais 80 milhões com giroscópio e motores diferentes (semente 11).
- Arena, vivos aos 60 s [M]: sementes 3001 a 3090, 33/90 (seletor calibrado, 15,8 m) → 87/90 (20,4 m). Sementes 2001 a 2048, 14/48 → 45/48.
- Substitui duas redes e a troca por cor do chão por uma só, e não precisa girar para calibrar o IR na largada.

**Erros de montagem, 200 corridas por caso, no espelho [M]**

| Caso | Misto | Paredes | Chicane | Infinito com gargalo |
|---|---:|---:|---:|---:|
| Sem erro (giroscópio com desvio de até 0,06°/s e 2%) | 96,5% | 85,5% | 93% | 98,5% |
| Largada 3° torta | 94% | 83% | 92% | 95,5% |
| Largada 6° torta | 88% | 82% | 91,5% | 77% |
| Motores 1% para cada lado | 95% | 84,5% | 93,5% | 99,5% |
| Motores 4% para cada lado | 92,5% | 82% | 91% | 97,5% |

**Navegador (§1.5), primeira tentativa de cada, a 1x, preservadas e revisadas [M]**
- Pista aberta, primeira de cada pista: Cones Clássico, Chicane, Paredes e Escorregadia 6/6 pontos em 10 a 11 s, Aleatório 7/7. Mais quatro repetições (Paredes duas vezes, Chicane e Aleatório), todas completas; numa das Paredes o robô deu uma volta e levou 29 s.
- Slalom infinito: 24,6 m, vivo aos 60 s.
- Misto, quatro corridas: 21,2, 19,9, 20,2 e 22,3 m, vivo aos 60 s nas quatro. Entre 50 e 60 quadros por segundo.
- Rede do infinito nas pistas com chegada, gravada antes da escolha: 8 de 10 completas; as duas falhas foram nas Paredes, 0/6 pontos, passando fora do primeiro.
- Redes antigas nas mesmas telas: Cones Clássico 1/6, Paredes 1/6, Aleatório 4/7, infinito parou a 2,3 m, Misto saiu da linha a 17 m. A pista é sorteada a cada gravação.
- Fora de comparação direta: o botão ▶ Otimizar (N81 a N83) usa outro motor e anda mais rápido. No Misto ele faz cerca de 38 m em 60 s, com 60/90 vivos.

**N88 · Tentativas descartadas [M]**
- Rumo só pelos comandos dos motores, sem giroscópio: 92,5% com motores iguais, 64,5% com 0,5% para cada lado e 7% com 1%. Por isso as redes finais pedem o MPU-6050.
- Ultrassom até 150 cm: 65,8% contra 65,8%. Trechos de treino de 128 passos: 57% contra 67%.
- Largada do treino já na entrada da linha, sem mudar o peso lateral: sem ganho.
- Uma rede só para todo o Slalom: perde 7 de 150 corridas nas sementes de confirmação e 15 de 150 nas de escolha. Ficaram duas.
- Slalom e Slalom infinito juntos desde o começo, sem memória: 99% no infinito, 61% nas paredes.
- Versão para Arduino Nano: não treinada. Os 8 IR ocupam A4 e A5, que são os pinos do giroscópio.
- Oito treinos de teste foram cortados antes do fim e não entraram na planilha.

**N89 · Galeria e ficha**
- Três cartões novos: "Slalom em pista aberta", "Slalom infinito" e "Mapa Misto · rede única", com a taxa de corridas completas no site no lugar da taxa de blocos. Os antigos continuam.
- A ficha de montagem mostra o MPU-6050, os pinos (SDA 21, SCL 22) e o cuidado de ligar o robô parado e apontado para a frente.
- Verificado [M]: → R1, → R2 e → R1+R2 dos 11 cartões aplicam o código certo, com o giroscópio só onde ele é usado, sem erro na página.

- Custo: 7 treinos na L4 do Colab, cerca de 25 min ligada a 2,73 unidades por hora, pouco mais de 1 unidade; o resto foi no processador, sem créditos.
- Decisão: publicado em 26/12/2026, a pedido do usuário depois de ver o resultado. Falta o teste no robô real.
- Evidências: vídeos, medidas, redes e registros em `robostorm/slalom-misto-rl/`, na pasta do projeto, fora do repositório.
