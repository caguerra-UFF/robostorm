# Pesquisa — IA que ajuda a evoluir o código de robôs de competição

Data: 2026-12-07
Escopo: Segue-Linha, Sumô, Resgate. Pergunta: alguém já treinou uma IA para auxiliar/evoluir o código via treinamento de ML?

## Veredito curto

Sim, nas três camadas, mas **não** como produto pronto para firmware de competição:

1. **Política aprendida (RL)** — existe e é reprodutível para segue-linha e sumô, quase sempre em simulação.
2. **Código evoluído por LLM com avaliador** — existe e é maduro (AlphaEvolve, OpenEvolve, Eureka), mas aplicado a algoritmos/kernels/recompensas, não a firmware de robô de competição.
3. **Agente que escreve, testa e repara código de robô** — é literalmente o tema de um survey de nov/2026 ("When the World Is the Test Suite"). A lacuna declarada é exatamente: falta um "CI físico" barato e confiável.

Ou seja: a ideia não é original, mas a aplicação a um portal de competição (RoboStorm) com avaliador próprio é território aberto.

## 1. Segue-linha

- **gym-line-follower** (simulador PyBullet + OpenAI Gym, tese de mestrado em Ljubljana): agente DDPG aprende a seguir a linha em ~100k passos; pista gerada aleatoriamente por episódio; observação = 8 pontos da linha ou imagem de câmera; ação = potência das duas rodas. Traz reward shaping explícito e randomização de pista.
  https://github.com/nplan/gym-line-follower
- **Tese UFU 2026** — Fabio Romero de Souza Júnior, "Comparação entre algoritmos de aprendizado por reforço profundo e controlador PID aplicados ao seguimento de linha": DDPG, TD3, SAC, PPO, A2C e MBRL vs PID, com visão computacional, em Gazebo/ROS 2, 3 cenários e 2 velocidades. Resultado: **DDPG melhor equilíbrio precisão/taxa de conclusão**; PID competitivo em condição estável e com menor esforço de controle, mas sensível ao aumento de velocidade.
  https://repositorio.ufu.br/items/295d1704-ea50-4856-b27c-8fdee8150cb7 (bitstream do PDF: c12c743b-6ba6-4723-82fe-4a33144de50a)
- **Prática de competição**: o padrão de mercado no Brasil continua sendo PID/PD com ganhos ajustados à mão (tutoriais RoboCore, regras de Seguidor de Linha). Não há evidência pública de equipe vencedora usando RL em pista real.

## 2. Sumô

- **Robot-Sumo-RL** (Brzustowicz, 2026): SAC/PPO/A2C em espaço de ação contínuo com **self-play** contra modelo "Master" e versões históricas; vetor de estado de 11 dimensões (velocidade, posição, distância/ângulo ao oponente, distância à borda, direção ao centro); reward shaping agressivo (penaliza ré, giro, incentiva colisão frontal); liga com ELO. SAC ~378 episódios para convergir; PPO ~1.049; A2C 10k–24k. Autor lista explicitamente ruído de sensor, saturação de motor e escorregamento como pendências de sim-to-real.
  https://github.com/sebastianbrzustowicz/Robot-Sumo-RL
- **Isaac Sim robot sumo** (Vitalify): dois robôs humanoides aprendendo sumô com domain randomization. As estratégias degeneraram em "lariat", chutes e combate aéreo — exemplo didático de que o agente **explora falhas do simulador**, não necessariamente a regra real.
  https://www.vitalify.asia/en/blog/nvidia-isaac-sim-robot-sumo-reinforcement-learning
- Fórum: o autor do Robot-Sumo-RL divulgou no r/reinforcementlearning (jan/2026) pedindo benchmark/feedback — comunidade ativa, mas pequena.

## 3. Resgate

- **RoboCupJunior Rescue Maze / Rescue Line** é a referência internacional. Rescue Maze não tem linha: o robô precisa **explorar** o labirinto, achar vítimas (fonte de calor/cor) e entregar kit; pontuação por vítima e por posição. Rescue Line mantém linha com obstáculos, rampas, gaps e marcadores verdes.
  https://junior.robocup.org/rcj-rescue-maze/ · https://junior.robocup.org/rescue/
- Predomina abordagem clássica (máquina de estados + sensores). Não encontrei trabalho publicado de RL ponta a ponta para Rescue de competição; o custo de avaliar (campo físico, vítimas, resets) é o gargalo óbvio. Um survey de 2025 mapeia o estado da arte de segue-linha e aponta direções futuras.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC11935780/

## 4. IA que evolui o código (o núcleo da pergunta)

- **AlphaEvolve** (DeepMind, 2025): pipeline de LLMs que edita código e é selecionado por avaliadores automáticos, em loop evolutivo. Achou algoritmo 4x4 com 48 multiplicações (primeira melhoria em 56 anos sobre Strassen), otimizou escalonamento de datacenter e acelerou treino do próprio LLM.
  https://arxiv.org/abs/2506.13131
- **OpenEvolve**: implementação open-source, MAP-Elites + ilhas, blocos `EVOLVE-BLOCK-START/END`, feedback de erro do avaliador no prompt da próxima geração. É a peça que dá para rodar hoje na máquina local apontando para um problema que você saiba pontuar.
  https://github.com/algorithmicsuperintelligence/openevolve
- **Eureka** (NVIDIA/UPenn): LLM escreve e evolui **funções de recompensa** a partir do código do ambiente + descrição da tarefa; superou recompensa humana em 83% das 29 tarefas. É o padrão "LLM evolui o que o RL otimiza".
  https://eureka-research.github.io/
- **"When the World Is the Test Suite"** (arXiv 2611.22291, nov/2026, 83 páginas): survey exatamente sobre agentes que escrevem/testam/reparam programas para o mundo físico. Tese central: **escrever código ficou barato; evidência confiável ficou caro**. Enumera o que falta: critério de sucesso, variância entre tentativas, reset, orçamento de testes, limites de comando seguro, observabilidade. Conclui que o avanço depende de um "CI físico".
  https://arxiv.org/abs/2611.22291 · https://physicalworldagent.github.io/
- **Deploy em MCU**: série "Reinforcement Learning for Robotics" (DigiKey, ago/2026) converte a rede do ator para C e roda inferência em ESP32 — caminho realista para levar política treinada ao robô (página bloqueou scraping por Cloudflare; referência mantida pela série).

## 5. Lacuna real (o que ninguém publicou)

Não encontrei trabalho público que una:

> portal/catálogo de robôs de competição + avaliador barato (sim ou bancada) + LLM evoluindo o **firmware** (Arduino/ESP32) + histórico versionado de runs/pontuação.

O que existe são peças separadas: RL em sim (segue-linha, sumô), LLM+avaliador em código genérico (OpenEvolve), e survey dizendo que é isso que falta. A fusão para o contexto de competição brasileira é oportunidade, não commodity.

## 6. Desenho proposto para o RoboStorm

Três níveis, do mais barato ao mais caro — cada um entrega valor sozinho:

- **N0 — Telemetria e score (pré-requisito de tudo).** Cada robô do portal ganha `runs/` com: pista/cenário, tempo, número de saídas de linha, pontuação, vídeo/log. Sem avaliador não existe evolução — só opinião.
- **N1 — Evolução de parâmetros (dias).** OpenEvolve ou busca bayesiana ajustando ganhos PID/PD, tabela de velocidade por curvatura, limiares de sensor. Avaliador = simulador 2D do portal ou 20 voltas cronometradas na bancada. Barato, ganho imediato, zero risco nas regras.
- **N2 — Evolução de código por LLM (semanas).** Bloco evoluível = `loop()`, máquina de estados, filtro de sensor. Avaliador = mesmo N1 + testes de regressão (não pode perder habilidade antiga). Prompt recebe log do erro, não só o código.
- **N3 — Política RL + destilação para MCU (meses).** Treina em Gym/PyBullet ou Isaac, exporta rede pequena para C no ESP32. Guardar política como artefato do robô no portal, igual ao `.stl` e ao código.

Regras de segurança do loop: limite de comandos por iteração, orçamento de runs, comparação sempre nas **mesmas pistas semente**, e nunca promover código que só ganha no simulador (ver o caso do sumô aéreo).

## 7. Riscos e armadilhas

- **Overfitting ao simulador**: agente explora bug de física. Mitigação: domain randomization + validação em bancada + múltiplas pistas.
- **Custo de evidência**: cada candidato custa execução. Sem simulador rápido, o loop LLM não fecha.
- **Regras**: a prova exige robô autônomo; aprendizado é necessariamente offline (treino antes, inferência congelada na prova). Confirmar no regulamento de cada modalidade antes de prometer "aprende durante a competição".
- **Sim-to-real**: atrito, slip, saturação de motor e ruído de sensor são os pontos citados pelos próprios autores dos projetos.

## Fontes consultadas (2026-12-07)

1. gym-line-follower — https://github.com/nplan/gym-line-follower
2. Souza Júnior, F. R. — tese UFU 2026, RL profundo vs PID em seguimento de linha — https://repositorio.ufu.br/items/295d1704-ea50-4856-b27c-8fdee8150cb7
3. Robot-Sumo-RL — https://github.com/sebastianbrzustowicz/Robot-Sumo-RL
4. Vitalify — Isaac Sim robot sumo — https://www.vitalify.asia/en/blog/nvidia-isaac-sim-robot-sumo-reinforcement-learning
5. RoboCupJunior Rescue Maze — https://junior.robocup.org/rcj-rescue-maze/
6. AlphaEvolve — https://arxiv.org/abs/2506.13131
7. OpenEvolve — https://github.com/algorithmicsuperintelligence/openevolve
8. Eureka — https://eureka-research.github.io/
9. When the World Is the Test Suite — https://arxiv.org/abs/2611.22291
10. RoboCore — tutorial seguidor de linha e regras — https://www.robocore.net/tutorials/robo-seguidor-de-linha
