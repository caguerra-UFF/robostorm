# Passagem de bastão: pista infinita em paisagem (RoboStorm Simulator)

> **ESTADO (2026-12-11): CONCLUÍDO.** A pista infinita foi implementada e commitada (commits 9617bff, 5aab17b e seguintes). Este documento é só histórico.

Data: 2026-12-09. Nada foi commitado. O último commit é `f6802de` (Lab escondido).

## 1. O que já está pronto (NÃO commitado, testado)

Arquivos modificados: `assets/js/robo-sim.js`, `assets/js/robo-ai-lab.js`, `assets/js/robo-lab.js`, `index.html` (scripts com `?v=20261209b`).

1. **Melhorias do treino de IA** (robo-ai-lab.js)
   - O kernel headless é compartilhado por três modos: treino, enxame ao vivo e avaliação do LLM. Funções: `novoAgente`, `prepararAgentes`, `passoKernel`, `simularEpisodio`, `episodiosExtras`.
   - Média de vários cenários (`episodiosPara`, `envDoEpisodio`).
   - O sensor do treino usa o mesmo modelo da arena (`RoboStormSensorModel.ler`).
   - Extrator de `const`/`#define`.
   - **Avaliação visível do código do LLM** contra o campeão (`avaliarCampeaoVsIa`): cronômetro, placar e cartão final com OK/Cancelar.
2. **Pista aleatória em todas as 9 arenas** (robo-sim.js, seção "2b. PISTAS ALEATÓRIAS")
   - `gerarPista(preset, seed)` e `ambientePista(preset, seed, two)`.
   - Exportado como `RoboStormPista = {gerar, ambiente, novaSemente, raycast}`.
   - Na interface: botões `#simPistaAleatoria` e `#simNovaPista` (index.html, `syncPistaUI`) e `#labPistaAleat` e `#labNovaPista` (robo-lab.js).
   - O treino troca de pista a cada geração (`spawnGen` chama `sim.novaPista()`).
   - Catraca do campeão reavaliado: `superouCampeao(..., aleatoria)`.
3. **Termo corrigido:** "Neuro" virou "Lógica evolutiva". "Treino IA" continua: é um algoritmo genético mais um LLM.

Testes (todos passaram na última execução) ficam no scratchpad da sessão anterior. Ele pode ter sido apagado; nesse caso, recrie a partir da seção 4.
- Arquivos: `teste-kernel.js`, `teste-lab.js`, `teste-pista.js`.
- Como rodar: `node arquivo "H:/SITEROBOSTORM"`.
- Testes no navegador: Chrome headless com rAF emulado.

## 1b. PROGRESSO DA PISTA INFINITA (atualizado em 2026-12-11)

Já escrito em `assets/js/robo-sim.js`, **ainda sem nenhum teste**:
- `raycastObstaculos(..., extraHit, lim)` ganhou o 7º parâmetro opcional `lim` com os limites `{x0, x1, y0, y1}`.
- Seção nova "2c. PISTA INFINITA", inserida antes de `defaultLayoutOffset`:
  - `criarMundoInfinito`, que gera os dois mundos, linha e obstáculos, como descrito em 2.1;
  - `passoRegraInfinita`;
  - `obterMundo`, com cache;
  - `ambienteInfinito(preset, seed, two)`, que devolve o env do kernel, com `limites`, `limitesToque`, `obstaculosPerto` e `infinito`;
  - `infinitoSuportado(preset)`;
  - as constantes `PX_PARA_M`, `LIM_MUNDO` e `LIM_MUNDO_ROBO`.

**Próximos passos, em ordem:**
1. Exportar em `global.RoboStormPista` (fim do arquivo): `mundo: obterMundo`, `regra: passoRegraInfinita`, `ambienteInfinito`, `infinitoSuportado`.
2. Escrever o teste Node do gerador (seção 4, item 1) e corrigir os bugs.
3. Integrar no simulador (2.2), no kernel (2.3) e na interface (2.4).

## 2. O que falta: pista infinita (pedido do usuário, já autorizado com "pode fazer")

Pedido: um segundo seletor, além do aleatório, que ligue um percurso **infinito**.
- O cenário e os desafios mudam ao longo do caminho.
- A visão é mais larga, em **paisagem**, para ver o que vem pela frente (estilo dinossauro do Chrome ou Mario).
- Sem pulos: o foco são competições de robôs.

Nenhuma linha da pista infinita foi escrita ainda.

### 2.1 Decisões de projeto (já fechadas)

**Arenas**
- Infinita só em: segue-linha, -8, -90, -gap, resgate (**mundo de linha**) e labirinto, slalom (**mundo de obstáculos**).
- Sumô e futebol são arenas fechadas por natureza. Nelas o botão ∞ fica desabilitado, com uma dica. Se o preset mudar para uma delas, o simulador age como pista aleatória.

**Mundo de linha: geração**
- Polilinha da linha central com vértices a cada ~6 px e `x` **não decrescente**.
- y fica em [80, 508]. A largada é uma reta de 40 a 300. O robô larga em (110, 294, θ=0).
- Peças (todas começam e terminam com direção 0):

  | Peça | Detalhe |
  |---|---|
  | reta | — |
  | curva em S | cosseno; raio mínimo `2L²/(Aπ²)` ≥ Rmin(nível) |
  | onda | — |
  | degrau 90° | canto vivo ou raio pequeno; trecho vertical com x constante |
  | ziguezague | — |
  | falha (gap) | vértices inseridos exatamente nas bordas; `segGap[i]` marca os segmentos da falha |
  | obstáculo na linha | resgate; bloco 30×30 "Obs" no meio de uma reta |

- Pesos por preset:

  | Preset | Peças (peso) |
  |---|---|
  | segue-linha | reta 2, S 3, onda 2 (nível ≥ 2) |
  | -8 | S 3, onda 3 |
  | -90 | degrau90 4, reta 2, S 1, ziguezague 2 (nível ≥ 3) |
  | -gap | falha 4, reta 2, S 2 |
  | resgate | degrau90 2, falha 2 (nível ≥ 2), obstáculo 2, reta 1, S 1 |

- Nível = 1 + floor(s / 1400), limitado a 8. Com o nível, o raio mínimo cai de 160 para 45, as retas ficam mais curtas e a falha cresce de 28 para 50 px.

**Mundo de linha: luminância analítica** (sem canvas)
- É preto se o ponto está a ≤ 5 px da linha e vale uma destas condições:
  - a projeção cai dentro de um segmento sem falha (t ∈ [0,1]);
  - está a ≤ 5 px de um vértice cujos dois segmentos vizinhos não são falha (junta redonda).
- Caso contrário, vale a luminância do piso da zona.
- Busca binária em `vx[]`, varrendo os segmentos com x ∈ [x−5, x+5].
- Desenho: um único `stroke` com `lineCap='butt'` e `lineJoin='round'`, pulando os segmentos de falha. Assim o desenho bate exatamente com a amostragem.

**Zonas e cenário**
- Cada nível é uma zona com cor de piso clara própria: `#f3f6fb`, `#f4f1e8`, `#eef6f1`, `#f1eef8`, `#f7efe9`. Todas têm luminância > 0,9; a luminância vem da tabela.
- Placa "NÍVEL N" em y≈14.
- Marcas de distância na borda inferior: a cada 1 m, com rótulo a cada 5 m.
- Escala: 1 px = 0,45 cm, ou seja, metros = px × 0,0045.

**Mundo de obstáculos (labirinto e slalom)**
- Piso escuro `#11151d`, faixas brancas em y < 44 e y > 544.
- A partir de x = 380, colunas a cada Δx, que cai de 300 para 170 com o nível. Cada coluna tem:
  - cones 22×22 ("Cone"), blocos 30×30;
  - paredes verticais com w 24, vindas de cima ou de baixo, com abertura de 170 caindo para 90 px.
- Slalom usa mais cones. Labirinto usa mais paredes e portões.
- Sempre fica uma abertura transitável.
- Largada em (90, 294, 0).

**Objeto mundo** (novo, em robo-sim.js; funciona sem `document` para rodar no Node)

`criarMundoInfinito(preset, seed)` → `{tipo, seed, ...}` com geração preguiçosa (`garantirAte(x)`) e estes métodos:

| Método | O que faz |
|---|---|
| `lum(x,y)` | luminância analítica (2.1) |
| `obstaculosEntre(x0,x1)` | lista ordenada por x, com busca binária |
| `raycast(x,y,th,maxCm,extraHit)` | usa `raycastObstaculos` com novo parâmetro de limites `{x0:4, x1:Infinity, y0:4, y1:ARENA_H-4}` |
| `progresso(x,y)` | linha: `{s, d, fora: d>28}` (ponto mais próximo num raio de 40); obstáculos: `{s:x, fora: faixa branca}` |
| `desenhar(ctx, x0, x1)` | desenha o trecho visível |
| `pose(idx, two)` | largada; R2 a 50 px atrás na linha, ou a ±70 em y no mundo de obstáculos |
| `nivelEm(x)` | nível no ponto x |

Parâmetros:
- `saltoMax`: 90 na linha, 320 no resgate. Avanço maior que isso não conta, o que impede atalhos.
- `tempoFora`: 2 s na linha, 4 s no resgate (desvio do obstáculo), 0,8 s no mundo de obstáculos.

**Regra compartilhada de fim de percurso** (exportar e usar no simulador e no kernel)

`passoRegraInfinita(m, est, x, y, dt, colidiu)` → `{ganho, morte}`:
- `est = {ini, max, marco, tFora, tParado}`.
- Ganho só quando `p.s > max` e `p.s - max <= saltoMax`.
- `tParado` zera quando `max - marco >= 30`.
- Mortes possíveis:
  - `colidiu` → 'bateu';
  - `tFora > tempoFora` → 'saiu da linha' ou 'saiu da pista';
  - `tParado > 6` → 'parou'.

**Exportar** em `RoboStormPista`: `mundo: criarMundoInfinito`, `regra: passoRegraInfinita`, `ambienteInfinito(preset, seed, two)`.

`ambienteInfinito` devolve um env para o kernel:
- `obstacles = m.obstaculosEntre(0, 2500)`, usado só para `arenaHasObstacles` e para o conjunto de sensores;
- `obstaculosPerto(x)`, `sampleFloor`, `raycast`, `initialPose`;
- `waypoints: null`, `goal: null`;
- `limites`;
- `infinito: m`.

Usar um cache de mundos por preset|seed.

### 2.2 Mudanças no simulador (robo-sim.js)

**Estado e API**
- `this.modoPista`: `'fixa' | 'aleatoria' | 'infinita'`, mais `this.mundo` e `this.camX`.
- `setModoPista(modo, seed)`, `getModoPista()`, `isPistaInfinita()`.
- `isPistaAleatoria()` deve devolver true também na infinita. O `spawnGen` e a catraca dependem disso.
- `novaPista()` sorteia uma nova semente do mundo.

**Limites**
- Trocar todos os `clamp(..., 22, ARENA_W - 22)` por um xMax que vale `Infinity` com mundo. Locais:
  - `_stepSingleRobot` (~3299–3330);
  - `_stepPhysics` robô×robô (~3371);
  - arrasto (~1929–1939).
- Inserir obstáculo fica desativado no modo infinito.

**Sensores**
- `_sampleFloorLuminance` usa `mundo.lum`.
- `_raycastDistanceCm` usa `mundo.raycast`.
- `lerSensorModelo` (para-choque, ~1767): aceitar `fonte.limites` em vez dos limites fixos de ARENA_W.

**Câmera e desenho**
- `viewW = clamp(588 × (largura/altura do wrap), 900, 1800)`, calculado com um ResizeObserver no pai. Ajustar `canvas.style.aspectRatio = viewW/588`; nos modos normais, `viewW = 900`.
- A câmera segue o foco (`setFocoCamera(x|null)`, usado pela IA) ou o robô mais à frente, deixando o alvo em ~28% da tela.
- `toLogical` (~1857): `x = camX + rel × viewW`.
- `_drawFrame` (~3578):
  - canvas com `viewW×588×dpr`;
  - `translate(-camX)`;
  - `mundo.desenhar` no lugar de `drawImage(arenaCanvas)`;
  - grade deslocada;
  - recalcular `this.obstacles = mundo.obstaculosEntre(...)` a cada quadro;
  - trilhas, robôs e overlay em coordenadas de mundo;
  - por fim, o HUD na tela com `"∞ 12,4 m · NÍVEL 3 · RECORDE 20,1 m"`, e o cartão "FIM DO PERCURSO: motivo · distância" quando o robô morrer e não houver overlay.

**Morte**
- Em `_stepSingleRobot`, se houver mundo e `r.running`, aplicar a regra.
- Ao morrer: `r.morto`, `running=false`, `runId++`, rejeitar timers, motores em 0, atualizar o recorde e avisar via `onStatus`. Verificar como index.html sincroniza o botão Rodar/Parar.
- `resetRobot` limpa `r.morto` e `r.inf`.

**Para a IA**
- `getArenaInfo` acrescenta `infinito` e `limites`.
- Criar `getViewport()` → `{x: camX, w: viewW, h: 588}`.

### 2.3 Mudanças no kernel de IA (robo-ai-lab.js)

- `buildEnv` (~2440): com `info.infinito`, usar `RoboStormPista.ambienteInfinito(preset, seed, two)` mesclado com `rewardCfg` etc.
- `episodiosPara` e `envDoEpisodio`: com `env.infinito`, os cenários são mundos de sementes sorteadas (as mesmas para todos os candidatos da geração).
- `stepVirtualAgent` (~1479):
  - limites vêm de `env.limites`; hoje `wallHit` e o clamp usam ARENA_W;
  - colisão com `env.obstaculosPerto ? env.obstaculosPerto(agent.x) : env.obstacles`;
  - com `env.infinito`, chamar a regra e **retornar antes** dos waypoints;
  - `score += ganho × rewAvanco`; `agent.distInf = max - ini`;
  - ao morrer: `agent.morto = motivo`, `agent.aborted = true` e o contador de erro correspondente (`errColisao`, `errLinha` ou `errBorda`, `errTravado`).
- `lerSensorKernel` (~197): passar `obstaculosPerto(x)` e `limites`.
- `novoAgente`: com `env.infinito`, `waypoints = null`. O fallback para `TRACK_WAYPOINTS` desenharia checkpoints errados.
- `simularEpisodio`: parar cedo quando todos estiverem `aborted`. O enxame ao vivo (`stepLiveFrameCore` ~3021) faz o mesmo: se todos morreram, `liveTickIdx = liveMaxTicks`.
- HUDs em coordenadas fixas: `drawSwarmOverlay` (~2856), `drawDuelOverlay` (~3844), `desenharAval` (~3320).
  - Desenhar em `vp.x + 14` com largura `vp.w - 28`, sendo `vp = sim.getViewport()`.
  - Esconder waypoints no modo infinito.
  - Mostrar metros (`distInf × 0,0045`).
  - Chamar `sim.setFocoCamera(líder.x)`, com o líder = o vivo mais à frente.
  - Agentes mortos aparecem esmaecidos com ✕.
- Duelo (`trackBot` ~3894): no modo infinito, pontos = distância.
- Prompt do LLM: avisar que a pista é infinita e que a nota é a distância percorrida antes de sair da linha ou bater.

### 2.4 Interface

- **index.html:** novo botão `#simPistaInfinita` ("∞ Infinita", `aria-pressed`, desabilitado em sumô/futebol) ao lado do 🎲. Incluí-lo em `syncPistaUI`. Botão "⛶ Paisagem" no `.sim-canvas-wrap`: `requestFullscreen` mais `screen.orientation.lock('landscape')` com try/catch.
- **robo-lab.js:** botão `#labPistaInf`, persistido em `st.infinita` dentro de `normalizar`. O Lab continua **sem IA**: o modo só muda o cenário.
- Subir a versão dos scripts (`?v=20261210a`).

## 3. Restrições (do usuário e da memória)

- **Não commitar nem dar push sem o usuário pedir.**
- Relatar em português.
- O Lab (`robo-lab.js`) **não pode ter IA**.
- Chave de API em localStorage puro e modelos fixos no código: aguardando decisão do usuário. Não mexer.

## 4. Testes a fazer depois de implementar

1. **Node**, com `global.window = globalThis` e carregando robo-sim.js:
   - o mundo é determinístico pela semente;
   - `lum` dá preto na linha central e branco a 8 px dela e dentro das falhas;
   - x dos vértices nunca decresce;
   - y fica em [80, 508];
   - a dificuldade cresce com x;
   - a regra mata quando sai da linha, bate ou para.
2. **Kernel:** uma geração headless numa pista infinita termina, dá notas diferentes de zero e para cedo quando todos morrem.
3. **Chrome headless** com rAF emulado:
   - capturas da visão em paisagem (linha e obstáculos);
   - enxame ao vivo no infinito com a câmera seguindo;
   - regressão de pista fixa e aleatória (avaliação, enxame, Lab 19/19).
4. Entregar os caminhos absolutos das capturas e lembrar que nada foi commitado.
