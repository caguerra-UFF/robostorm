# Treino RL em GPU (PyTorch/CUDA) para RoboStorm

Pipeline de Aprendizado por Reforço (PPO) em simulador 2D vetorizado na GPU com **realismo básico sim-to-real** (atraso de motor `tau`, diferença de ganho entre rodas, deslizamento e ruído de sensor), exportando firmware `.ino` pronto para **Arduino Uno/Nano** e **ESP32**.

## Validação obrigatória no navegador

Antes de aprovar um treino, aplicar o [§1.5 do relatório mestre](../../docs/RELATORIO-MESTRE.md). Guardar os resultados da GPU e comparar versões nas mesmas pistas. Executar também o fluxo normal no Chrome e revisar visualmente as corridas. Se faltar essa etapa, marcar o candidato como **pendente de validação no navegador**.

Para cartões locais de R1, com Google Chrome, Playwright para Python e FFmpeg do Playwright instalados, executar a partir da raiz do projeto. Exemplos de coleta inicial:

```powershell
python scripts/rl_gpu/valida_navegador.py --placa esp32 --mapa sl-inf --tentativas 3
python scripts/rl_gpu/valida_navegador.py --placa arduino --mapa sl-classica
```

Cada tentativa abre um perfil limpo, clica pelos controles da página, confere o código carregado e grava a tela por até 60 s de relógio após o clique ou até o fim indicado pelo simulador. A pasta única `output/rl/validacao_navegador/<lote>/<tentativa>/` guarda o vídeo WebM, capturas e `registro.json`. O programa não modifica a galeria. Use `--raiz` para apontar para uma cópia local do site com o cartão candidato. Para outra duração de prova use `--segundos`. Uma janela curta serve apenas para diagnóstico.

Use os identificadores de mapa do fluxo guiado, por exemplo `sl-90`, `sl-rand`, `rg-inf`, `slm-inf`, `lb-inf` e `mx-inf`. Para jogos, R2, R1+R2, importação ou outros fluxos fora dessa coleta, percorrer a interface e registrar a prova correspondente.

Saída 0 indica que a janela terminou, 1 indica fim de percurso e 2 indica erro de validação ou configuração. **Nenhum código aprova o robô.** Assistir ao vídeo, conferir retomadas, direção e avanço, registrar a decisão no §14 e preservar todas as tentativas. `verifica_galeria.py` verifica integração. `testa_na_plataforma.py` e `compara_site.py` usam tempo controlado. Esses ensaios complementam a prova pela interface.

## Slalom e Mapa Misto na pista do site

As redes "Slalom em pista aberta", "Slalom infinito" e "Mapa Misto · rede única" foram treinadas em [`espelho/`](espelho/README.md), uma cópia da física, dos sensores e das pistas do simulador do site. Os `.pt` delas abrem com `espelho/treina.py`, não com `train.py`.

## Painel Visual ao Vivo (Gráficos + Simulação + Estatísticas)

Para acompanhar o treino em tempo real no navegador (com 4 arenas rodando ao vivo na GPU, gráficos de retorno/duração/win-rate/losses e controles de camadas e neurônios):

```powershell
python scripts/rl_gpu/dashboard.py
```

Ele abre automaticamente `http://127.0.0.1:8795/` (e também serve o simulador com a aba **🧠 RL GPU** em `http://127.0.0.1:8795/index.html`). Por lá você escolhe **Segue-Linha** ou **Sumô**, edita as camadas do Arduino/ESP32/Crítico, acompanha o treino ao vivo e baixa os `.ino` e relatórios direto pela interface.

## Treinar na placa do Google Colab

Na aba **🧠 RL GPU**, o botão **☁ Treinar no Colab** abre `scripts/rl_gpu/colab_robostorm.ipynb`. Clique em **Executar tudo** (a T4 já vem escolhida) e use a plataforma que aparece dentro do caderno. Cada treino é baixado num `.zip` com o `.ino`, e a máquina desliga depois de 20 minutos sem treino (`DESLIGAR_APOS_MIN`).

O caderno marca a cópia da página na máquina do Colab, para ela treinar no próprio endereço em vez de `127.0.0.1:8795`. No uso local, nada muda. O Colab gasta créditos enquanto a máquina estiver ligada, e usar a plataforma dentro dele exige saldo positivo.

## Perfis separados por placa

Por padrão (`--target both`), o script treina **dois modelos independentes** para você escolher qual gravar:

- **`arduino`** (Uno/Nano — AVR 16 MHz, 2 KB SRAM):
  - Rede compacta padrão: `(20, 12)` (`~500` floats, salva em `PROGMEM` na Flash).
  - Ciclo de controle: `50 Hz` (`dt = 0.02s`).
- **`esp32`** (240 MHz, 520 KB SRAM):
  - Rede maior padrão: `(64, 32)` (`~2.800` floats, ADC 12 bits).
  - Ciclo de controle: `100 Hz` (`dt = 0.01s`).

## Como personalizar camadas e neurônios

Você pode alterar de **duas formas**:

1. **Direto na linha de comando** (quantas camadas quiser, separadas por vírgula):
   ```powershell
   # Exemplo com 3 camadas ocultas no ESP32 e 2 no Arduino
   python scripts/rl_gpu/train.py --env line --target both --arduino-layers 16,12 --esp32-layers 48,32,16

   # Exemplo treinando só ESP32 com rede customizada
   python scripts/rl_gpu/train.py --env sumo --target esp32 --actor-layers 64,64,32 --critic-layers 128,128
   ```
2. **Editando as variáveis no topo de `scripts/rl_gpu/train.py`**:
   - `ARDUINO_DEFAULT_LAYERS = (20, 12)`
   - `ESP32_DEFAULT_LAYERS = (64, 32)`
   - `CRITIC_DEFAULT_LAYERS = (64, 64)`

O exportador `.ino` gera automaticamente todas as matrizes `RL_W0..RL_Wn` e buffers ping-pong para **qualquer quantidade de camadas**.

## Comandos de treino

### Segue-Linha velocista (8 sensores IR)
```powershell
python scripts/rl_gpu/train.py --env line --target both --num-envs 2048 --steps 2000000
```

### Sumô com Self-Play (2 sensores de borda + 3 sensores de distância)
```powershell
python scripts/rl_gpu/train.py --env sumo --target both --num-envs 2048 --steps 2000000
```

### Arquivos gerados
Em `output/rl/<env>/`:
- `arduino/robo_<env>_arduino.ino` + `.pt` + `.json` + `history.json` + `relatorio_treino.html`
- `esp32/robo_<env>_esp32.ino` + `.pt` + `.json` + `history.json` + `relatorio_treino.html`

Você pode abrir `relatorio_treino.html` a qualquer momento no navegador para rever os gráficos e estatísticas completas do treino.

## Como usar o `.ino` gerado

### No simulador HTML/JS do RoboStorm (navegador)
1. Abra o **Simulador** no portal (`index.html`), escolha a arena desejada (Segue-Linha ou Sumô) e abra o editor de código.
2. Clique no botão **`↑ .ino`** ao lado de **Aplicar** e selecione o arquivo `.ino` gerado (para simular no navegador, use preferencialmente a versão **`arduino`**, que já usa os pinos virtuais `A0..A7` e `D3/D5/D6/D9/D10/D11`).
3. O código é carregado e aplicado automaticamente no robô da arena.

### No robô físico (Arduino IDE)
1. Abra o `.ino` correspondente (`arduino` ou `esp32`) na Arduino IDE.
2. Confira as constantes de pinagem e calibração no topo do sketch (`LINHA_ESCURA`, `BORDA_BRANCA_ALTO`, `VEL_MAX_PWM`).
3. Compile e envie para o Arduino Uno/Nano ou ESP32.
