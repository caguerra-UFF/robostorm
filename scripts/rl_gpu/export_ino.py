"""Export trained PyTorch RL actor networks (arbitrary MLP layers) to .ino."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import torch
import torch.nn as nn

from ppo import ActorCritic

LINE_LIKE_ENVS = ("line", "resgate", "labirinto", "slalom", "misto")


def _extract_linear_layers(actor_net: nn.Module) -> list[tuple[torch.Tensor, torch.Tensor]]:
    layers: list[tuple[torch.Tensor, torch.Tensor]] = []
    for m in actor_net.modules():
        if isinstance(m, nn.Linear):
            layers.append((m.weight.detach().cpu().float(), m.bias.detach().cpu().float()))
    return layers


def _fmt_float_array(values: list[float], per_line: int = 8) -> str:
    chunks: list[str] = []
    for i in range(0, len(values), per_line):
        row = ", ".join(f"{v:.6f}f" for v in values[i : i + per_line])
        chunks.append("  " + row)
    return ",\n".join(chunks)


def _render_weights_block(
    layers: list[tuple[torch.Tensor, torch.Tensor]],
    use_progmem: bool,
) -> tuple[str, int, int]:
    """Render C arrays for all layers and return (code_str, total_floats, max_width)."""
    lines: list[str] = []
    if use_progmem:
        lines.append("#ifdef __AVR__")
        lines.append("#include <avr/pgmspace.h>")
        lines.append("#define RL_MEM PROGMEM")
        lines.append("#define RL_READ_F(ptr) pgm_read_float(ptr)")
        lines.append("#else")
        lines.append("#define RL_MEM")
        lines.append("#define RL_READ_F(ptr) (*(ptr))")
        lines.append("#endif")
    else:
        lines.append("#define RL_MEM")
        lines.append("#define RL_READ_F(ptr) (*(ptr))")

    lines.append("")
    dims = [layers[0][0].shape[1]] + [w.shape[0] for w, _ in layers]
    max_width = max(dims)
    total_floats = 0

    lines.append(f"const int RL_NUM_LAYERS = {len(layers)};")
    lines.append(f"const int RL_MAX_WIDTH = {max_width};")
    lines.append("")

    for idx, (w, b) in enumerate(layers):
        out_d, in_d = w.shape
        w_flat = w.reshape(-1).tolist()
        b_flat = b.reshape(-1).tolist()
        total_floats += len(w_flat) + len(b_flat)

        lines.append(f"// Camada {idx}: {in_d} -> {out_d}")
        lines.append(f"const float RL_W{idx}[{len(w_flat)}] RL_MEM = {{")
        lines.append(_fmt_float_array(w_flat))
        lines.append("};")
        lines.append(f"const float RL_B{idx}[{len(b_flat)}] RL_MEM = {{")
        lines.append(_fmt_float_array(b_flat))
        lines.append("};")
        lines.append("")

    lines.append("void rlForwardLayer(const float* inBuf, float* outBuf, const float* W, const float* B, int inDim, int outDim) {")
    lines.append("  for (int i = 0; i < outDim; i++) {")
    lines.append("    float acc = RL_READ_F(&B[i]);")
    lines.append("    int row = i * inDim;")
    lines.append("    for (int j = 0; j < inDim; j++) {")
    lines.append("      acc += RL_READ_F(&W[row + j]) * inBuf[j];")
    lines.append("    }")
    lines.append("    outBuf[i] = tanhf(acc);")
    lines.append("  }")
    lines.append("}")
    lines.append("")
    lines.append("void rlInfer(const float* obs, float* actOut) {")
    lines.append(f"  static float bufA[{max_width}];")
    lines.append(f"  static float bufB[{max_width}];")
    lines.append(f"  for (int i = 0; i < {dims[0]}; i++) bufA[i] = obs[i];")
    for idx, (w, _) in enumerate(layers):
        out_d, in_d = w.shape
        src = "bufA" if idx % 2 == 0 else "bufB"
        dst = "bufB" if idx % 2 == 0 else "bufA"
        lines.append(f"  rlForwardLayer({src}, {dst}, RL_W{idx}, RL_B{idx}, {in_d}, {out_d});")
    final_buf = "bufB" if (len(layers) - 1) % 2 == 0 else "bufA"
    lines.append(f"  for (int i = 0; i < {dims[-1]}; i++) actOut[i] = {final_buf}[i];")
    lines.append("}")

    return "\n".join(lines), total_floats, max_width


def _render_pins_and_motors(
    env_name: str,
    target: str,
    obs_dim: int = 11,
    sensors_cfg: dict[str, Any] | None = None,
    dt: float | None = None,
    line_recovery: bool = False,
    right_hairpin: bool = False,
    wide_echo_filter: bool = False,
) -> str:
    is_esp32 = target == "esp32"
    scfg = sensors_cfg or {}
    has_us = bool(scfg.get("ultrassom", False))
    has_gyro = bool(scfg.get("gyro", False))
    has_bumper = bool(scfg.get("bumper", False))
    has_verde = bool(scfg.get("verde", False))
    # pilha de quadros (memoria temporal) so quando o checkpoint foi treinado com ela (obs com +9 entradas)
    extras_dim = (2 if has_gyro else 0) + (1 if has_bumper else 0) + (2 if has_verde else 0)
    is_lf_hist = bool(has_us and env_name in ("labirinto", "slalom", "misto") and int(obs_dim) in (11 + 5 + 9 + extras_dim, 11 + 5 + 9 + 5 + extras_dim))
    is_lf_long = bool(is_lf_hist and int(obs_dim) == 11 + 5 + 9 + 5 + extras_dim)
    # o loop da placa tem de durar o mesmo passo do treino: o historico (3/6/9 voltas) e o giro integrado dependem dele
    loop_ms = int(round(float(dt) * 1000.0)) if dt else (10 if is_esp32 else 20)
    if line_recovery and not (env_name == "line" and has_us and obs_dim == 16 and not extras_dim and loop_ms == 25):
        raise ValueError("A recuperação de linha requer o Segue-Linha de 16 entradas, 3 ultrassons e ciclo de 25 ms")
    if right_hairpin and not (line_recovery and target == "arduino"):
        raise ValueError("A curva fechada à direita requer o firmware Arduino com recuperação de linha")
    if wide_echo_filter and not line_recovery:
        raise ValueError("O filtro de eco amplo exige o Segue-Linha com recuperação de linha")

    if env_name in LINE_LIKE_ENVS:
        # Motor + IR pins
        if is_esp32:
            pin_lines = [
                "#ifdef ESP32",
                "// Pinos L298N para ESP32 fisica (ajuste conforme sua placa)",
                "const int ENA = 25; // PWM velocidade Motor Esquerdo",
                "const int IN1 = 26; // Motor Esquerdo sentido frente",
                "const int IN2 = 27; // Motor Esquerdo sentido re",
                "const int ENB = 14; // PWM velocidade Motor Direito",
                "const int IN3 = 12; // Motor Direito sentido frente",
                "const int IN4 = 13; // Motor Direito sentido re",
                "const float IR_MIN = 600.0f;",
                "const float IR_MAX = 3600.0f;",
                "const int SENSORES_IR[8] = {36, 39, 34, 35, 32, 33, 4, 15};",
            ]
            if has_us:
                pin_lines += [
                    "const int TRIG_US = 16; // Trigger compartilhado 3x HC-SR04",
                    "const int ECHO_E  = 17; // Ultrassom Esquerdo (+50 deg)",
                    "const int ECHO_C  = 18; // Ultrassom Central  (  0 deg)",
                    "const int ECHO_D  = 19; // Ultrassom Direito  (-50 deg)",
                ]
            if has_bumper:
                pin_lines += ["const int BUMPER_PIN = 23; // Chave Bumper frontal"]
            pin_lines += [
                "#else",
                "// Pinos virtuais para o simulador RoboStorm no navegador",
                "const int ENA = 3;  // PWM Motor Esquerdo (L298N)",
                "const int IN1 = 5;  // Motor Esquerdo frente",
                "const int IN2 = 6;  // Motor Esquerdo re",
                "const int ENB = 11; // PWM Motor Direito (L298N)",
                "const int IN3 = 9;  // Motor Direito frente",
                "const int IN4 = 10; // Motor Direito re",
                "const float IR_MIN = 150.0f;",
                "const float IR_MAX = 845.0f;",
                "const int SENSORES_IR[8] = {A0, A1, A2, A3, A4, A5, A6, A7};",
            ]
            if has_us:
                pin_lines += [
                    "const int TRIG_US = 2;  // Trigger HC-SR04",
                    "const int ECHO_E  = 4;  // Ultrassom Esquerdo (+50 deg)",
                    "const int ECHO_C  = 8;  // Ultrassom Central  (  0 deg)",
                    "const int ECHO_D  = 12; // Ultrassom Direito  (-50 deg)",
                ]
            if has_bumper:
                pin_lines += ["const int BUMPER_PIN = 7; // Chave Bumper frontal"]
            pin_lines.append("#endif")
        else:
            pin_lines = [
                "// Pinos L298N para Arduino Uno/Nano (compativel com simulador RoboStorm)",
                "const int ENA = 3;  // PWM velocidade Motor Esquerdo",
                "const int IN1 = 5;  // Motor Esquerdo sentido frente",
                "const int IN2 = 6;  // Motor Esquerdo sentido re",
                "const int ENB = 11; // PWM velocidade Motor Direito",
                "const int IN3 = 9;  // Motor Direito sentido frente",
                "const int IN4 = 10; // Motor Direito sentido re",
                "const float IR_MIN = 150.0f;",
                "const float IR_MAX = 845.0f;",
                "const int SENSORES_IR[8] = {A0, A1, A2, A3, A4, A5, A6, A7};",
            ]
            if has_us:
                pin_lines += [
                    "const int TRIG_US = 2;  // Trigger HC-SR04",
                    "const int ECHO_E  = 4;  // Ultrassom Esquerdo (+50 deg)",
                    "const int ECHO_C  = 8;  // Ultrassom Central  (  0 deg)",
                    "const int ECHO_D  = 12; // Ultrassom Direito  (-50 deg)",
                ]
            if has_bumper:
                pin_lines += ["const int BUMPER_PIN = 7; // Chave Bumper frontal"]

        pins_block = "\n".join(pin_lines)

        us_helper = ""
        if has_us:
            us_helper = """
const float US_MAX_DIST_CM = 70.0f;
float lerProxCm(int trigP, int echoP) {
  digitalWrite(trigP, LOW);
  delayMicroseconds(2);
  digitalWrite(trigP, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigP, LOW);
  unsigned long dur = pulseIn(echoP, HIGH, 5200);
  if (dur == 0) return 0.0f;
  float cm = dur * 0.01715f;
  float prox = 1.0f - (cm / US_MAX_DIST_CM);
  if (prox < 0.0f) prox = 0.0f;
  if (prox > 1.0f) prox = 1.0f;
  return prox;
}
"""
        gyro_vars = "float gyroZeroDeg = 0.0f;\n" if has_gyro else ""
        if is_lf_hist:
            gyro_vars += "float usHist[30];  // 10 leituras x 3 ultrassons (E, C, D), mais nova primeiro\n"
            gyro_vars += "bool primeiraVolta = true;  // como no treino: a leitura inicial nao entra na memoria\n"
            if is_lf_long:
                gyro_vars += (
                    "float yawF1 = 0.0f;  // giro acumulado que esquece em ~1 s (estimado pelos comandos)\n"
                    "float yawF3 = 0.0f;  // giro acumulado que esquece em ~3 s\n"
                    "float usEma[3];      // media lenta (~0,5 s) dos 3 ultrassons\n"
                )
        elif has_us:
            gyro_vars += "float detourYaw = 0.0f;\nfloat offLineTime = 0.0f;\n"

        setup_extras = []
        if has_us:
            setup_extras += [
                "  pinMode(TRIG_US, OUTPUT);",
                "  pinMode(ECHO_E, INPUT);",
                "  pinMode(ECHO_C, INPUT);",
                "  pinMode(ECHO_D, INPUT);",
            ]
            if is_lf_hist:
                setup_extras += [
                    "  for (int h = 0; h < 30; h++) usHist[h] = 0.0f;",
                ]
                if is_lf_long:
                    setup_extras += ["  for (int h = 0; h < 3; h++) usEma[h] = 0.0f;"]
        if has_bumper:
            setup_extras += ["  pinMode(BUMPER_PIN, INPUT);"]
        if has_gyro:
            setup_extras += [
                "#if !defined(__AVR__) && !defined(ESP32)",
                "  gyroZeroDeg = lerGiroGraus();",
                "#endif",
            ]
        setup_extra_str = ("\n" + "\n".join(setup_extras)) if setup_extras else ""

        obs_extras: list[str] = ["  int idx = 11;"]
        if has_us:
            if is_lf_hist:
                obs_extras += [
                    "  float usE = lerProxCm(TRIG_US, ECHO_E);",
                    "  float usC = lerProxCm(TRIG_US, ECHO_C);",
                    "  float usD = lerProxCm(TRIG_US, ECHO_D);",
                    "  if (!primeiraVolta) {",
                    "    for (int h = 29; h > 2; h--) usHist[h] = usHist[h - 3];  // empurra o historico uma volta para tras",
                    "    usHist[0] = usE; usHist[1] = usC; usHist[2] = usD;",
                    "  }",
                    "  obs[idx++] = usE;",
                    "  obs[idx++] = usC;",
                    "  obs[idx++] = usD;",
                    "  obs[idx++] = constrain((0.80f * (prevUR - prevUL)) * (0.90f / 0.153f) / 6.283185f, -1.0f, 1.0f);",
                    "  obs[idx++] = usE - usD;",
                    "  // memoria temporal: as mesmas leituras 3, 6 e 9 voltas atras (75/150/225 ms com LOOP_MS = 25)",
                    "  obs[idx++] = usHist[9];  obs[idx++] = usHist[10]; obs[idx++] = usHist[11];",
                    "  obs[idx++] = usHist[18]; obs[idx++] = usHist[19]; obs[idx++] = usHist[20];",
                    "  obs[idx++] = usHist[27]; obs[idx++] = usHist[28]; obs[idx++] = usHist[29];",
                ]
                if is_lf_long:
                    obs_extras += [
                        "  // memoria longa: quanto o robo girou no ultimo ~1 s e ~3 s e a media lenta dos ultrassons",
                        "  float dtS = LOOP_MS * 0.001f;",
                        "  float omegaEst = (0.80f * (prevUR - prevUL)) * (0.90f / 0.153f);",
                        "  yawF1 = yawF1 * (1.0f - dtS / 1.0f) + omegaEst * dtS;",
                        "  yawF3 = yawF3 * (1.0f - dtS / 3.0f) + omegaEst * dtS;",
                        "  if (!primeiraVolta) {",
                        "    usEma[0] = usEma[0] + (dtS / 0.5f) * (usE - usEma[0]);",
                        "    usEma[1] = usEma[1] + (dtS / 0.5f) * (usC - usEma[1]);",
                        "    usEma[2] = usEma[2] + (dtS / 0.5f) * (usD - usEma[2]);",
                        "  }",
                        "  obs[idx++] = constrain(yawF1 / 3.141593f, -1.0f, 1.0f);",
                        "  obs[idx++] = constrain(yawF3 / 3.141593f, -1.0f, 1.0f);",
                        "  obs[idx++] = usEma[0]; obs[idx++] = usEma[1]; obs[idx++] = usEma[2];",
                    ]
                obs_extras += ["  primeiraVolta = false;"]
            else:
                obs_extras += [
                    "  obs[idx++] = lerProxCm(TRIG_US, ECHO_E);",
                    "  obs[idx++] = lerProxCm(TRIG_US, ECHO_C);",
                    "  obs[idx++] = lerProxCm(TRIG_US, ECHO_D);",
                    "  obs[idx++] = constrain(detourYaw / 1.570796f, -1.0f, 1.0f);",
                    "  obs[idx++] = constrain(offLineTime / 1.5f, 0.0f, 1.0f);",
                ]
        if has_gyro:
            obs_extras += [
                "#if defined(__AVR__) || defined(ESP32)",
                "  obs[idx++] = 0.0f; // vel angular MPU-6050 I2C",
                "  obs[idx++] = 0.0f; // yaw relativo MPU-6050 I2C",
                "#else",
                "  obs[idx++] = constrain(-lerGiroVel() / 360.0f, -1.0f, 1.0f);",
                "  float yawRel = -(lerGiroGraus() - gyroZeroDeg);",
                "  while (yawRel > 180.0f) yawRel -= 360.0f;",
                "  while (yawRel < -180.0f) yawRel += 360.0f;",
                "  obs[idx++] = constrain(yawRel / 180.0f, -1.0f, 1.0f);",
                "#endif",
            ]
        if has_bumper:
            obs_extras += ["  obs[idx++] = (digitalRead(BUMPER_PIN) == HIGH) ? 1.0f : 0.0f;"]
        if has_verde:
            obs_extras += [
                "#if defined(__AVR__) || defined(ESP32)",
                "  obs[idx++] = 0.0f; // marcador verde esquerdo (sensor RGB/TCS34725)",
                "  obs[idx++] = 0.0f; // marcador verde direito",
                "#else",
                "  obs[idx++] = (float)lerVerdeEsq();",
                "  obs[idx++] = (float)lerVerdeDir();",
                "#endif",
            ]
        obs_extras_str = "\n".join(obs_extras)
        detour_update_str = (
            "  const float dtSec = LOOP_MS * 0.001f;\n"
            "  if (seesLine) {\n"
            "    detourYaw = 0.0f;\n"
            "    offLineTime = 0.0f;\n"
            "  } else {\n"
            "    float omegaEst = (0.80f * (prevUR - prevUL)) * (0.90f / 0.153f);\n"
            "    detourYaw = constrain(detourYaw + omegaEst * dtSec, -3.14159f, 3.14159f);\n"
            "    offLineTime = constrain(offLineTime + dtSec, 0.0f, 2.0f);\n"
            "  }\n  "
        ) if (has_us and not is_lf_hist) else ""

        recovery_logic = ""
        echo_logic = ""
        if line_recovery:
            gyro_vars += """int ladoInicial = 0;
int validade = 0;
float perda = 0.0f;
bool ecoTardio = false;
"""
            if right_hairpin:
                gyro_vars += """int janelaRamal = 0;
int janelaPonta = 0;
int giroPonta = 0;
"""
            if wide_echo_filter:
                gyro_vars += "int ecoLargo = 0;\n"
                # O eco de uma superfície larga pode induzir o desvio para o
                # lado oposto ao IR. Janela de 32 ciclos de 25 ms, renovada
                # só com evidência da faixa. Abaixo de 30,8 cm, usar os
                # três ecos originais no mesmo ciclo, inclusive na ré.
                echo_logic = """  // Eco amplo e distante em dois feixes, com a faixa ainda visivel.
  float lateralUS = fmaxf(obs[11], obs[13]);
  float frenteUS = obs[12];
  if (ecoLargo > 0) ecoLargo--;
  bool apontaLado = (lastErr > 0.07f && obs[13] > 0.06f) || (lastErr < -0.07f && obs[11] > 0.06f);
  if (seesLine && apontaLado && frenteUS > 0.10f && fabsf(frenteUS - lateralUS) < 0.22f && frenteUS < 0.45f && lateralUS < 0.45f) ecoLargo = 32;
  if (fmaxf(frenteUS, lateralUS) > 0.56f) ecoLargo = 0;
  if (ecoLargo > 0) {
    obs[11] = 0.0f;
    obs[12] = 0.0f;
    obs[13] = 0.0f;
  }
"""
            gyro_vars += """int busca = 0;
bool pelaEsquerda = false;
"""
            # Os índices 11/12/13 são os ecos esquerdo, central e direito.
            # A ré de segurança é avaliada depois e continua tendo prioridade.
            recovery_logic = """  // Memoriza o lado do obstaculo enquanto o IR ainda ve a linha.
  if (validade > 0) validade--;
  if (seesLine && perda < 0.1f && fmaxf(obs[11],obs[13]) > 0.36f) {
    ladoInicial = obs[11] > obs[13] ? -1 : 1;
    validade = (int)(6000 / LOOP_MS);
  }
  if (!seesLine) {
    perda += dtSec;
    if (perda > 0.6f && obs[12] > 0.25f) ecoTardio = true;
  } else {
    // Apos perda longa com eco frontal, corrige se a faixa reaparecer no lado oposto.
    if (perda > 2.2f && ecoTardio && validade > 0 && ladoInicial * lastErr < -0.55f && sumIr < 3.5f) {
      busca = 22;
      validade = 0;
      pelaEsquerda = lastErr < 0.0f;
    }
    perda = 0.0f;
    ecoTardio = false;
  }
  // Giro limitado a 22 ciclos. Se houver obstaculo frontal proximo, devolve o comando.
  if (busca > 0) {
    if (obs[12] > 0.78f) busca = 0;
    else {
      act[0] = pelaEsquerda ? -0.58f : 1.0f;
      act[1] = pelaEsquerda ? 1.0f : -0.58f;
      busca--;
    }
  }
"""
        if right_hairpin:
            # A 25 ms, confirmar o padrão em 250 ms e aguardar o fim da
            # faixa por até 1,35 s. Limitar o pivô a 1,6 s. A transformação
            # u = 0,20 + 0,80 * act resulta em potências simétricas ±0,48.
            recovery_logic += """  // Ponta fechada: o centro e o extremo direito leem preto com piso
  // claro entre eles. Exige o alargamento da faixa logo depois.
  if (janelaRamal > 0) janelaRamal--;
  if (janelaPonta > 0) janelaPonta--;
  bool centroIR = obs[3] > 0.55f || obs[4] > 0.55f;
  bool ramalDir = obs[7] > 0.55f && (obs[5] < 0.20f || obs[6] < 0.20f);
  if (obs[12] >= 0.42f || obs[13] >= 0.60f || busca > 0 || manobraVoltas > 0) {
    janelaRamal = 0;
    janelaPonta = 0;
    giroPonta = 0;
  } else if (giroPonta == 0) {
    if (janelaRamal > 0 && centroIR && sumIr > 3.5f) janelaPonta = 54;
    if (centroIR && ramalDir && sumIr < 4.5f) janelaRamal = 10;
    if (!seesLine) {
      // So gira se a linha acabar quando ainda estava perto do centro.
      if (janelaPonta > 0 && fabsf(lastErr) < 0.58f) giroPonta = 64;
      janelaRamal = 0;
      janelaPonta = 0;
    }
  }
  // Rodas em sentidos opostos. Devolve o controle ao recuperar a faixa.
  if (giroPonta > 0) {
    if (seesLine && centroIR && giroPonta < 52) {
      giroPonta = 0;
    } else {
      act[0] = 0.35f;
      act[1] = -0.85f;
      giroPonta--;
    }
  }
"""
        # Re de seguranca (fora da rede, so com ultrassom): sem encoder, "preso" = algum ultrassom a <= 5 cm,
        # leitura quase parada por 0,4 s e a rede mandando ir para frente -> re 0,35 s, giro 0,3 s para o lado livre.
        # As acoes da manobra entram em prevUL/prevUR, entao a memoria de giro da rede continua coerente.
        guard_vars = (
            "// re de seguranca (fora da rede): destrava quando o robo encosta e fica insistindo\n"
            "const float US_CONTATO = 1.0f - 5.0f / US_MAX_DIST_CM;  // proximidade equivalente a 5 cm\n"
            "const int RE_VOLTAS = (int)(350 / LOOP_MS);\n"
            "const int GIRO_VOLTAS = (int)(300 / LOOP_MS);\n"
            "float presoS = 0.0f;\n"
            "float presoRef = -1.0f;\n"
            "int manobraVoltas = 0;\n"
            "bool giroDireita = true;\n"
        ) if has_us else ""
        guard_logic = (
            "  // ---- re de seguranca ----\n"
            "  float usPerto = fmaxf(obs[11], fmaxf(obs[12], obs[13]));\n"
            "  if (manobraVoltas > 0) {\n"
            "    if (manobraVoltas > GIRO_VOLTAS) { act[0] = -1.0f; act[1] = -1.0f; }  // re reta\n"
            "    else if (giroDireita) { act[0] = 0.5f; act[1] = -1.0f; }            // gira para longe do obstaculo\n"
            "    else { act[0] = -1.0f; act[1] = 0.5f; }\n"
            "    manobraVoltas--;\n"
            "  } else if (usPerto >= US_CONTATO && (act[0] + act[1]) > -0.125f) {\n"
            "    if (presoRef < 0.0f || fabsf(usPerto - presoRef) >= 0.03f) { presoRef = usPerto; presoS = 0.0f; }\n"
            "    else presoS += LOOP_MS * 0.001f;\n"
            "    if (presoS >= 0.4f) {\n"
            "      manobraVoltas = RE_VOLTAS + GIRO_VOLTAS;\n"
            "      giroDireita = obs[11] > obs[13];  // obstaculo mais perto a esquerda -> gira para a direita\n"
            "      presoS = 0.0f; presoRef = -1.0f;\n"
            "    }\n"
            "  } else { presoS = 0.0f; presoRef = -1.0f; }\n"
        ) if has_us else ""

        loop_body = f"""{us_helper}const bool LINHA_ESCURA = true;      // true = linha preta em piso branco
const int VEL_MAX_PWM = 170;         // limite de PWM (0..255)
const unsigned long LOOP_MS = {loop_ms};

float prevUL = 0.0f;
float prevUR = 0.0f;
float lastErr = 0.0f;
{guard_vars}{gyro_vars}const float IR_POS_W[8] = {{-1.0f, -0.714286f, -0.428571f, -0.142857f, 0.142857f, 0.428571f, 0.714286f, 1.0f}};

void moverMotores(float uL, float uR) {{
  int pwmL = constrain((int)(fabsf(uL) * VEL_MAX_PWM), 0, 255);
  int pwmR = constrain((int)(fabsf(uR) * VEL_MAX_PWM), 0, 255);

  digitalWrite(IN1, uL >= 0.0f ? HIGH : LOW);
  digitalWrite(IN2, uL >= 0.0f ? LOW : HIGH);
  analogWrite(ENA, pwmL);

  digitalWrite(IN3, uR >= 0.0f ? HIGH : LOW);
  digitalWrite(IN4, uR >= 0.0f ? LOW : HIGH);
  analogWrite(ENB, pwmR);
}}

void setup() {{
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  for (int i = 0; i < 8; i++) {{
    pinMode(SENSORES_IR[i], INPUT);
  }}{setup_extra_str}
}}

void loop() {{
  unsigned long t0 = millis();
  float obs[{obs_dim}];
  float maxIr = 0.0f;
  float sumIr = 0.0f;
  float wSum = 0.0f;
  for (int i = 0; i < 8; i++) {{
    float raw = (float)analogRead(SENSORES_IR[i]);
    float norm = constrain((raw - IR_MIN) / (IR_MAX - IR_MIN), 0.0f, 1.0f);
    float val = LINHA_ESCURA ? norm : (1.0f - norm);
    obs[i] = val;
    if (val > maxIr) maxIr = val;
    sumIr += val;
    wSum += val * IR_POS_W[i];
  }}
  bool seesLine = false;
  if (sumIr > 4.5f) {{
    float maxEff = 0.0f;
    float sumEff = 0.0f;
    float wEff = 0.0f;
    for (int i = 0; i < 8; i++) {{
      float eff = 1.0f - obs[i];
      if (eff > maxEff) maxEff = eff;
      sumEff += eff;
      wEff += eff * IR_POS_W[i];
    }}
    if (maxEff > 0.25f && sumEff > 0.0001f) {{
      lastErr = wEff / sumEff;
      seesLine = true;
    }}
  }} else if (maxIr > 0.25f && sumIr > 0.0001f) {{
    lastErr = wSum / sumIr;
    seesLine = true;
  }}
  {detour_update_str}obs[8] = prevUL;
  obs[9] = prevUR;
  obs[10] = lastErr;
{obs_extras_str}

{echo_logic}  float act[2];
  rlInfer(obs, act);
{recovery_logic}{guard_logic}  prevUL = act[0];
  prevUR = act[1];

  float uL = {("0.20f + 0.80f" if (has_us or env_name in ("labirinto", "slalom")) else "0.35f + 0.65f")} * act[0];
  float uR = {("0.20f + 0.80f" if (has_us or env_name in ("labirinto", "slalom")) else "0.35f + 0.65f")} * act[1];
  moverMotores(uL, uR);

#if defined(__AVR__) || defined(ESP32)
  unsigned long elapsed = millis() - t0;
  if (elapsed < LOOP_MS) delay(LOOP_MS - elapsed);
#endif
}}"""
        return f"{pins_block}\n\n{loop_body}\n\n{_render_footer_summary(env_name, target, scfg)}"

    if env_name == "soccer":
        if is_esp32:
            pins_block = """#ifdef ESP32
const int ENA = 25; const int IN1 = 26; const int IN2 = 27;
const int ENB = 14; const int IN3 = 12; const int IN4 = 13;
const int TRIG_US = 16;
// Ultrassons BAIXOS (4 cm: bola + paredes + rival, +40 / 0 / -40 deg)
const int ECHO_E  = 17; const int ECHO_C  = 18; const int ECHO_D  = 19;
// Ultrassons ALTOS (9 cm: passa sobre a bola, ve paredes + rival)
const int ECHO_AE = 32; const int ECHO_AC = 33; const int ECHO_AD = 23;
#else
const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const int TRIG_US = 2;
const int ECHO_E  = 4;  const int ECHO_C  = 8;  const int ECHO_D  = 12;
const int ECHO_AE = A2; const int ECHO_AC = A3; const int ECHO_AD = A4;
#endif"""
        else:
            pins_block = """const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const int TRIG_US = 2;
// Ultrassons BAIXOS (4 cm: bola + paredes + rival, +40 / 0 / -40 deg)
const int ECHO_E  = 4;  const int ECHO_C  = 8;  const int ECHO_D  = 12;
// Ultrassons ALTOS (9 cm: passa sobre a bola, ve paredes + rival)
const int ECHO_AE = A2; const int ECHO_AC = A3; const int ECHO_AD = A4;"""

        loop_body = f"""const float MAX_DIST_CM = 160.0f;
const int VEL_MAX_PWM = 225;
const unsigned long LOOP_MS = {loop_ms};

float prevUL = 0.0f;
float prevUR = 0.0f;
float gyroZeroDeg = 0.0f;

float lerDistCm(int trigP, int echoP) {{
  digitalWrite(trigP, LOW);
  delayMicroseconds(2);
  digitalWrite(trigP, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigP, LOW);
  unsigned long dur = pulseIn(echoP, HIGH, 10000);
  if (dur == 0) return MAX_DIST_CM;
  float cm = dur * 0.01715f;
  return (cm > MAX_DIST_CM) ? MAX_DIST_CM : cm;
}}

float distParaProx(float cm) {{
  float prox = 1.0f - (cm / MAX_DIST_CM);
  if (prox < 0.0f) prox = 0.0f;
  if (prox > 1.0f) prox = 1.0f;
  return prox;
}}

void moverMotores(float uL, float uR) {{
  int pwmL = constrain((int)(fabsf(uL) * VEL_MAX_PWM), 0, 255);
  int pwmR = constrain((int)(fabsf(uR) * VEL_MAX_PWM), 0, 255);
  digitalWrite(IN1, uL >= 0.0f ? HIGH : LOW);
  digitalWrite(IN2, uL >= 0.0f ? LOW : HIGH);
  analogWrite(ENA, pwmL);
  digitalWrite(IN3, uR >= 0.0f ? HIGH : LOW);
  digitalWrite(IN4, uR >= 0.0f ? LOW : HIGH);
  analogWrite(ENB, pwmR);
}}

void setup() {{
  pinMode(ENA, OUTPUT); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(TRIG_US, OUTPUT);
  pinMode(ECHO_E, INPUT); pinMode(ECHO_C, INPUT); pinMode(ECHO_D, INPUT);
  pinMode(ECHO_AE, INPUT); pinMode(ECHO_AC, INPUT); pinMode(ECHO_AD, INPUT);
#if !defined(__AVR__) && !defined(ESP32)
  gyroZeroDeg = lerGiroGraus();
#endif
}}

void loop() {{
  unsigned long t0 = millis();
  float obs[10];
  float dLowE  = lerDistCm(TRIG_US, ECHO_E);
  float dLowC  = lerDistCm(TRIG_US, ECHO_C);
  float dLowD  = lerDistCm(TRIG_US, ECHO_D);
  float dHighE = lerDistCm(TRIG_US, ECHO_AE);
  float dHighC = lerDistCm(TRIG_US, ECHO_AC);
  float dHighD = lerDistCm(TRIG_US, ECHO_AD);

  float bE = (dLowE < dHighE - 2.0f) ? distParaProx(dLowE) : 0.0f;
  float bC = (dLowC < dHighC - 2.0f) ? distParaProx(dLowC) : 0.0f;
  float bD = (dLowD < dHighD - 2.0f) ? distParaProx(dLowD) : 0.0f;
  float hE = distParaProx(dHighE);
  float hC = distParaProx(dHighC);
  float hD = distParaProx(dHighD);

  obs[0] = fmaxf(bC, fmaxf(bE, bD));
  obs[1] = bE - bD;
  obs[2] = bC;
#if defined(__AVR__) || defined(ESP32)
  obs[3] = 0.0f;
  obs[4] = 1.0f;
#else
  float goalAngRad = (lerGiroGraus() - gyroZeroDeg) * 0.01745329f;
  obs[3] = sinf(goalAngRad);
  obs[4] = cosf(goalAngRad);
#endif
  obs[5] = hE;
  obs[6] = hC;
  obs[7] = hD;
  obs[8] = prevUL;
  obs[9] = prevUR;

  float act[2];
  rlInfer(obs, act);
  prevUL = act[0];
  prevUR = act[1];
  moverMotores(act[0], act[1]);

#if defined(__AVR__) || defined(ESP32)
  unsigned long elapsed = millis() - t0;
  if (elapsed < LOOP_MS) delay(LOOP_MS - elapsed);
#endif
}}"""
        return f"{pins_block}\n\n{loop_body}\n\n{_render_footer_summary(env_name, target, scfg)}"

    # Sumo
    if is_esp32:
        motor_pins = """#ifdef ESP32
const int ENA = 25; const int IN1 = 26; const int IN2 = 27;
const int ENB = 14; const int IN3 = 12; const int IN4 = 13;
const float IR_MIN = 600.0f; const float IR_MAX = 3600.0f;
const int BORDA_E = 36; const int BORDA_D = 39;
const int TRIG_E = 16; const int ECHO_E = 17;
const int TRIG_C = 18; const int ECHO_C = 19;
const int TRIG_D = 21; const int ECHO_D = 22;
#else
const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const float IR_MIN = 150.0f; const float IR_MAX = 845.0f;
const int BORDA_E = A0; const int BORDA_D = A1;
const int TRIG_E = 2; const int ECHO_E = 4;
const int TRIG_C = 7; const int ECHO_C = 8;
const int TRIG_D = 12; const int ECHO_D = 13;
#endif"""
    else:
        motor_pins = """const int ENA = 3;  const int IN1 = 5;  const int IN2 = 6;
const int ENB = 11; const int IN3 = 9;  const int IN4 = 10;
const float IR_MIN = 150.0f; const float IR_MAX = 845.0f;
const int BORDA_E = A0; const int BORDA_D = A1;
const int TRIG_E = 2; const int ECHO_E = 4;
const int TRIG_C = 7; const int ECHO_C = 8;
const int TRIG_D = 12; const int ECHO_D = 13;"""

    loop_body = f"""const bool BORDA_BRANCA_ALTO = false;
const float MAX_DIST_CM = 160.0f;
const int VEL_MAX_PWM = 245;
const unsigned long LOOP_MS = {loop_ms};

float prevUL = 0.0f;
float prevUR = 0.0f;
float tempoSemVerS = 0.5f;

float lerBorda(int pino) {{
  float raw = (float)analogRead(pino);
  float norm = constrain((raw - IR_MIN) / (IR_MAX - IR_MIN), 0.0f, 1.0f);
  return BORDA_BRANCA_ALTO ? norm : (1.0f - norm);
}}

float lerDistanciaProximidade(int trigPin, int echoPin) {{
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  unsigned long dur = pulseIn(echoPin, HIGH, 10000);
  if (dur == 0) return 0.0f;
  float cm = dur * 0.01715f;
  float prox = 1.0f - (cm / MAX_DIST_CM);
  if (prox < 0.0f) prox = 0.0f;
  if (prox > 1.0f) prox = 1.0f;
  return prox;
}}

void moverMotores(float uL, float uR) {{
  int pwmL = constrain((int)(fabsf(uL) * VEL_MAX_PWM), 0, 255);
  int pwmR = constrain((int)(fabsf(uR) * VEL_MAX_PWM), 0, 255);
  digitalWrite(IN1, uL >= 0.0f ? HIGH : LOW);
  digitalWrite(IN2, uL >= 0.0f ? LOW : HIGH);
  analogWrite(ENA, pwmL);
  digitalWrite(IN3, uR >= 0.0f ? HIGH : LOW);
  digitalWrite(IN4, uR >= 0.0f ? LOW : HIGH);
  analogWrite(ENB, pwmR);
}}

void setup() {{
  pinMode(ENA, OUTPUT); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT); pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(BORDA_E, INPUT); pinMode(BORDA_D, INPUT);
  pinMode(TRIG_E, OUTPUT); pinMode(ECHO_E, INPUT);
  pinMode(TRIG_C, OUTPUT); pinMode(ECHO_C, INPUT);
  pinMode(TRIG_D, OUTPUT); pinMode(ECHO_D, INPUT);
}}

void loop() {{
  unsigned long t0 = millis();
  float obs[9];
  obs[0] = lerBorda(BORDA_E);
  obs[1] = lerBorda(BORDA_D);
  obs[2] = lerDistanciaProximidade(TRIG_E, ECHO_E);
  obs[3] = lerDistanciaProximidade(TRIG_C, ECHO_C);
  obs[4] = lerDistanciaProximidade(TRIG_D, ECHO_D);
  obs[5] = prevUL;
  obs[6] = prevUR;
  bool viuOponente = (obs[2] > 0.08f || obs[3] > 0.08f || obs[4] > 0.08f);
  if (viuOponente) {{
    tempoSemVerS = 0.0f;
  }} else {{
#if defined(__AVR__) || defined(ESP32)
    tempoSemVerS += (LOOP_MS / 1000.0f);
#else
    tempoSemVerS += 0.025f;
#endif
    if (tempoSemVerS > 2.0f) tempoSemVerS = 2.0f;
  }}
  obs[7] = tempoSemVerS / 2.0f;
  obs[8] = (obs[3] > 0.94f) ? 1.0f : 0.0f;
  float act[2];
  rlInfer(obs, act);
  prevUL = act[0];
  prevUR = act[1];
  moverMotores(act[0], act[1]);
#if defined(__AVR__) || defined(ESP32)
  unsigned long elapsed = millis() - t0;
  if (elapsed < LOOP_MS) delay(LOOP_MS - elapsed);
#endif
}}"""
    return f"{motor_pins}\n\n{loop_body}\n\n{_render_footer_summary(env_name, target, scfg)}"


def _render_footer_summary(env_name: str, target: str, sensors_cfg: dict[str, Any] | None = None) -> str:
    scfg = sensors_cfg or {}
    if env_name in LINE_LIKE_ENVS:
        extra_lines = []
        if scfg.get("ultrassom"):
            extra_lines.append("  ULTRASSOM 3x (HC-SR04): TRIG D2 | ECHO_E D4 (+50°), ECHO_C D8 (0°), ECHO_D D12 (-50°)")
        if scfg.get("gyro"):
            extra_lines.append("  GIROSCOPIO (MPU-6050): I2C SDA/SCL (Simulador: lerGiroVel + lerGiroGraus)")
        if scfg.get("bumper"):
            extra_lines.append("  BUMPER FRONTAL        : D7 (ESP32: GPIO 23)")
        if scfg.get("verde"):
            extra_lines.append("  MARCADOR VERDE OBR    : 2 canais (esq/dir)")
        extra_txt = ("\n" + "\n".join(extra_lines) + "\n") if extra_lines else "\n"
        if target == "esp32":
            sensores_txt = f"""  SENSORES IR (barra frontal, esquerda -> direita):
    GPIOs ADC: 36, 39, 34, 35, 32, 33, 4, 15 (Simulador: A0..A7)
{extra_txt}  PONTE H L298N:
    Motor Esquerdo   : ENA = GPIO 25 | IN1 = GPIO 26 | IN2 = GPIO 27 (Sim: D3, D5, D6)
    Motor Direito    : ENB = GPIO 14 | IN3 = GPIO 12 | IN4 = GPIO 13 (Sim: D11, D9, D10)"""
        else:
            sensores_txt = f"""  SENSORES IR (barra frontal, esquerda -> direita):
    S1..S8           : A0..A7
{extra_txt}  PONTE H L298N:
    Motor Esquerdo   : ENA = D3 (PWM) | IN1 = D5 | IN2 = D6
    Motor Direito    : ENB = D11 (PWM)| IN3 = D9 | IN4 = D10"""
    elif env_name == "soccer":
        sensores_txt = """  SENSORES FUTEBOL (3x HC-SR04 BAIXO 4cm + 3x ALTO 9cm + MPU-6050 I2C):
    Ultrassom BAIXO  : TRIG D2 | ECHO_E D4 (+40°), ECHO_C D8 (0°), ECHO_D D12 (-40°)  [bola+paredes+rival]
    Ultrassom ALTO   : TRIG D2 | ECHO_AE A2 (+40°), ECHO_AC A3 (0°), ECHO_AD A4 (-40°) [paredes+rival]
    ESP32 ALTO       : ECHO_AE 32, ECHO_AC 33, ECHO_AD 23
    Giroscopio       : I2C SDA/SCL (lerGiroGraus)"""
    else:
        sensores_txt = """  SENSORES DE BORDA + 3x ULTRASSOM HC-SR04:
    Borda E/D        : A0 / A1 (ESP32: GPIO 36 / 39)
    Ultrassom        : E (D2/D4), C (D7/D8), D (D12/D13)"""

    return f"""/*
================================================================================
  RESUMO DE SENSORES E PINAGEM ({env_name.upper()} · {target.upper()})
================================================================================
{sensores_txt}
================================================================================
*/"""


def render_checkpoint_to_ino_str(
    ckpt: dict[str, Any],
    target: str | None = None,
) -> tuple[str, dict[str, Any]]:
    """Render a checkpoint dictionary into an Arduino/ESP32 sketch string and summary in memory."""
    env_name = ckpt["env_name"]
    tgt = target or ckpt.get("target", "arduino")
    obs_dim = int(ckpt["obs_dim"])
    act_dim = int(ckpt["act_dim"])
    actor_hidden = [int(x) for x in ckpt["actor_hidden"]]
    critic_hidden = [int(x) for x in ckpt["critic_hidden"]]
    sensors_cfg = dict(ckpt.get("sensors_cfg") or {})
    challenges_cfg = dict(ckpt.get("challenges_cfg") or {})

    model = ActorCritic(
        obs_dim=obs_dim,
        act_dim=act_dim,
        actor_hidden=actor_hidden,
        critic_hidden=critic_hidden,
    )
    model.load_state_dict(ckpt["model_state"])
    layers = _extract_linear_layers(model.actor_net)

    use_progmem = tgt == "arduino"
    weights_code, total_floats, max_width = _render_weights_block(layers, use_progmem=use_progmem)
    flash_bytes = total_floats * 4
    sram_buf_bytes = 2 * max_width * 4

    arch_str = " -> ".join([str(obs_dim)] + [str(h) for h in actor_hidden] + [str(act_dim)])
    metrics = ckpt.get("metrics", {})
    best_ret = ckpt.get("best_mean_ep_return", metrics.get("mean_ep_return", 0.0))
    active_ch = [k for k, v in challenges_cfg.items() if v]
    active_sn = [k for k, v in sensors_cfg.items() if v]

    header = f"""/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : {env_name.upper()}
  Plataforma : {tgt.upper()}
  Arquitetura: {arch_str} (tanh)
  Desafios   : {", ".join(active_ch) if active_ch else "Padrao"}
  Sensores+  : {", ".join(active_sn) if active_sn else "Nenhum extra"}
  Parametros : {total_floats} floats (~{flash_bytes} bytes Flash | ~{sram_buf_bytes} bytes SRAM buffers)
  Melhor ret.: {best_ret:.2f} | Passos treino: {metrics.get("steps", 0)}
*/

#include <Arduino.h>
#include <math.h>

"""
    mount = ckpt.get("us_mount_px")
    if mount:
        fwd, lat = mount
        if not (0 < fwd <= 32 and 0 < lat <= 28 and int(fwd) == fwd and int(lat) == lat):
            raise ValueError("Montagem dos HC-SR04 fora dos limites do simulador")
        header = header.replace("  Parametros :", f"  Montagem US (px): {int(fwd)}, {int(lat)} (frente, lateral)\n  Parametros :")
    if ckpt.get("refinement"):
        header = header.replace("  Melhor ret.:", "  Refino do ator apos PPO. Dados do PPO de origem:\n  Melhor ret.:")
    sketch = header + weights_code + "\n\n" + _render_pins_and_motors(
        env_name, tgt, obs_dim=obs_dim, sensors_cfg=sensors_cfg, dt=ckpt.get("dt"),
        line_recovery=bool(ckpt.get("line_recovery", False)),
        right_hairpin=bool(ckpt.get("right_hairpin", False)) and tgt == "arduino",
        wide_echo_filter=bool(ckpt.get("wide_echo_filter", False)),
    ) + "\n"
    # estimador de giro do .ino usa a velocidade maxima do treino (0,90 m/s; misto v2 = 0,43 m/s, igual ao robo do site)
    vmax = float(ckpt.get("vmax", 0.90))
    if abs(vmax - 0.90) > 1e-6:
        sketch = sketch.replace("(0.90f / 0.153f)", f"({vmax:.2f}f / 0.153f)")

    summary = {
        "env": env_name,
        "target": tgt,
        "obs_dim": obs_dim,
        "act_dim": act_dim,
        "dt": ckpt.get("dt"),
        "actor_hidden": actor_hidden,
        "critic_hidden": critic_hidden,
        "sensors_cfg": sensors_cfg,
        "challenges_cfg": challenges_cfg,
        "total_floats": total_floats,
        "estimated_flash_bytes": flash_bytes,
        "estimated_sram_buffer_bytes": sram_buf_bytes,
        "best_mean_ep_return": best_ret,
        "metrics": metrics,
    }
    return sketch, summary


def export_checkpoint_to_ino(
    ckpt: dict[str, Any],
    out_ino_path: str | Path,
    target: str | None = None,
) -> dict[str, Any]:
    """Export a checkpoint dictionary to standalone .ino + companion .json."""
    out_ino = Path(out_ino_path)
    out_ino.parent.mkdir(parents=True, exist_ok=True)
    sketch, summary = render_checkpoint_to_ino_str(ckpt, target=target)
    out_ino.write_text(sketch, encoding="utf-8")
    summary["ino_file"] = str(out_ino)
    out_json = out_ino.with_suffix(".json")
    out_json.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    return summary
