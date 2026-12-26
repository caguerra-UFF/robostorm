"""Exporta para .ino as redes treinadas no espelho do site (37 entradas, com rumo estimado pelos comandos).
uso: python export_rumo.py rede.pt saida.ino slalom|misto [esp32|arduino]"""
import sys, torch, numpy as np
def arr(nome, v, col=8):
    v = np.asarray(v, np.float32).ravel()
    return f"const float {nome}[{v.size}] RL_MEM = {{\n" + ",\n".join("  " + ", ".join(f"{x:.6f}f" for x in v[i:i+col]) for i in range(0, v.size, col)) + "\n};\n"
GIRO = """
#ifdef ESP32
// Giroscopio MPU-6050 (GY-521) em I2C: SDA 21, SCL 22, eixo Z para cima. Deixe o robo parado ao ligar: ele mede o desvio.
#include <Wire.h>
float giroZ = 0.0f;      // graus, positivo para a direita
float giroDesvio = 0.0f; // graus/s com o robo parado
unsigned long giroT = 0;
float lerGiroBruto() {
  Wire.beginTransmission(0x68);
  Wire.write(0x47);
  Wire.endTransmission(false);
  Wire.requestFrom(0x68, 2);
  int16_t v = (Wire.read() << 8) | Wire.read();
  return -v / 65.5f;     // faixa de 500 graus/s; o MPU conta positivo para a esquerda
}
float lerGiroGraus() {
  unsigned long t = micros();
  giroZ += (lerGiroBruto() - giroDesvio) * (t - giroT) * 1e-6f;
  giroT = t;
  return giroZ;
}
void zerarGiro() {
  Wire.begin();
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0x00); Wire.endTransmission(); // acorda
  Wire.beginTransmission(0x68); Wire.write(0x1B); Wire.write(0x08); Wire.endTransmission(); // 500 graus/s
  delay(100);
  float soma = 0.0f;
  for (int i = 0; i < 500; i++) { soma += lerGiroBruto(); delay(2); }
  giroDesvio = soma / 500.0f;
  giroZ = 0.0f;
  giroT = micros();
}
#endif
"""
def ino(ck, env, alvo):
    n = ck["net"]; W = []; i = 0; K = ck.get('mem', 0)
    while f"ator.{i}.weight" in n: W.append((n[f"ator.{i}.weight"].numpy(), n[f"ator.{i}.bias"].numpy())); i += 2
    dims = [W[0][0].shape[1]] + [w.shape[0] for w, _ in W]; npar = sum(w.size + b.size for w, b in W); mx = max(dims)
    desaf = {"slalom": "obst, gargalo", "misto": "curva90, obst, labirinto, gargalo"}[env]
    o = f"""/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : {env.upper()}
  Plataforma : {alvo.upper()}
  Arquitetura: {' -> '.join(map(str, dims))} (tanh)
  Desafios   : {desaf}
  Sensores+  : ultrassom{', giroscopio' if ck.get('giro', 0) else ''}
  Montagem US (px): 24, 14 (frente, lateral)
  Parametros : {npar} floats (~{npar*4} bytes Flash)
  Treino     : espelho do site, rumo {'do giroscopio MPU-6050' if ck.get('giro', 0) else 'estimado pelos comandos dos motores'}. Passos: {ck.get('passos', 0)}
*/

#include <Arduino.h>
#include <math.h>

"""
    if alvo == "arduino": o += "#ifdef __AVR__\n#include <avr/pgmspace.h>\n#define RL_MEM PROGMEM\n#define RL_READ_F(ptr) pgm_read_float(ptr)\n#else\n#define RL_MEM\n#define RL_READ_F(ptr) (*(ptr))\n#endif\n\n"
    else: o += "#define RL_MEM\n#define RL_READ_F(ptr) (*(ptr))\n\n"
    for k, (w, b) in enumerate(W): o += f"// Camada {k}: {dims[k]} -> {dims[k+1]}\n" + arr(f"RL_W{k}", w) + arr(f"RL_B{k}", b) + "\n"
    o += """void rlForwardLayer(const float* inBuf, float* outBuf, const float* W, const float* B, int inDim, int outDim) {
  for (int i = 0; i < outDim; i++) {
    float acc = RL_READ_F(&B[i]);
    int row = i * inDim;
    for (int j = 0; j < inDim; j++) {
      acc += RL_READ_F(&W[row + j]) * inBuf[j];
    }
    outBuf[i] = tanhf(acc);
  }
}

void rlInfer(const float* obs, float* actOut) {
"""
    o += f"  static float bufA[{mx}];\n  static float bufB[{mx}];\n  for (int i = 0; i < {dims[0]}; i++) bufA[i] = obs[i];\n"; a, b_ = "bufA", "bufB"
    for k in range(len(W)): o += f"  rlForwardLayer({a}, {b_}, RL_W{k}, RL_B{k}, {dims[k]}, {dims[k+1]});\n"; a, b_ = b_, a
    o += f"  for (int i = 0; i < {2+K}; i++) actOut[i] = {a}[i];\n}}\n\n"
    ard = """const int ENA = 3;  // PWM Motor Esquerdo (L298N)
const int IN1 = 5;  // Motor Esquerdo frente
const int IN2 = 6;  // Motor Esquerdo re
const int ENB = 11; // PWM Motor Direito (L298N)
const int IN3 = 9;  // Motor Direito frente
const int IN4 = 10; // Motor Direito re
const float IR_MIN = 150.0f;
const float IR_MAX = 845.0f;
const int SENSORES_IR[8] = {A0, A1, A2, A3, A4, A5, A6, A7};
const int TRIG_US = 2;  // Trigger HC-SR04
const int ECHO_E  = 4;  // Ultrassom Esquerdo (+50 deg)
const int ECHO_C  = 8;  // Ultrassom Central  (  0 deg)
const int ECHO_D  = 12; // Ultrassom Direito  (-50 deg)
"""
    o += ard if alvo == "arduino" else """#ifdef ESP32
// Pinos L298N para ESP32 fisica (ajuste conforme sua placa)
const int ENA = 25; // PWM velocidade Motor Esquerdo
const int IN1 = 26; // Motor Esquerdo sentido frente
const int IN2 = 27; // Motor Esquerdo sentido re
const int ENB = 14; // PWM velocidade Motor Direito
const int IN3 = 12; // Motor Direito sentido frente
const int IN4 = 13; // Motor Direito sentido re
const float IR_MIN = 600.0f;
const float IR_MAX = 3600.0f;
const int SENSORES_IR[8] = {36, 39, 34, 35, 32, 33, 4, 15};
const int TRIG_US = 16; // Trigger compartilhado 3x HC-SR04
const int ECHO_E  = 17; // Ultrassom Esquerdo (+50 deg)
const int ECHO_C  = 18; // Ultrassom Central  (  0 deg)
const int ECHO_D  = 19; // Ultrassom Direito  (-50 deg)
#else
// Pinos virtuais para o simulador RoboStorm no navegador
""" + ard + "#endif\n" + (GIRO if ck.get('giro', 0) else '')
    EXTRA = '' if dims[0] - K == 34 else '  obs[34] = constrain(ladoTotal / 1.35f, -1.0f, 1.0f);\n  obs[35] = constrain(avancoPiso / 4.05f, -1.0f, 1.0f);\n  obs[36] = fminf(semAvanco / 6.0f, 1.0f);\n' + ('' if dims[0] - K == 37 else '  for (int k = 0; k < 3; k++) obs[37 + k] = constrain((rastro[2 * k + 1] - ladoTotal) / 0.675f, -1.0f, 1.0f);\n')
    G = bool(ck.get('giro', 0))
    RUMO = ('''    float leitura = lerGiroGraus() * 0.01745329f;
    float dRumo = leitura - giroAnt;
    giroAnt = leitura;
    giroEst = dtS > 0.0f ? dRumo / dtS : 0.0f;
''' if G else '''    float giroCmd = (cmdL - cmdR) * VEL_MAX / ENTRE_RODAS;
    float novoGiro = giroEst + (giroCmd - giroEst) * (1.0f - expf(-dtS / TAU_MOTOR));
    float dRumo = giroCmd * dtS - (novoGiro - giroEst) * TAU_MOTOR;
    giroEst = novoGiro;
''')
    if K: EXTRA += f'  for (int k = 0; k < {K}; k++) obs[{dims[0]-K} + k] = memo[k];\n'
    MEM = f'float memo[{K}];                       // memoria aprendida pela rede\n' if K else ''
    MEMU = f'  for (int k = 0; k < {K}; k++) memo[k] = memo[k] + 0.2f * (act[2 + k] - memo[k]);\n' if K else ''
    o += f"""
const float US_MAX_DIST_CM = {ck['us_max']:.1f}f;
const unsigned long US_ESPERA = {int(ck['corte']*58)};  // us: eco alem de {ck['corte']:.0f} cm conta como livre
float lerProxCm(int trigP, int echoP) {{
  digitalWrite(trigP, LOW);
  delayMicroseconds(2);
  digitalWrite(trigP, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigP, LOW);
  unsigned long dur = pulseIn(echoP, HIGH, US_ESPERA);
  if (dur == 0) return 0.0f;
  float prox = 1.0f - (dur * 0.01715f / US_MAX_DIST_CM);
  return constrain(prox, 0.0f, 1.0f);
}}
const int VEL_MAX_PWM = 170;         // limite de PWM (0..255)
const unsigned long LOOP_MS = 33;    // a rede foi treinada com voltas de 25 a 45 ms
// Modelo do robo para estimar o rumo so pelos comandos (motor TT com 3S). Medir e ajustar no robo real.
const float VEL_MAX = 0.639f;        // m/s com PWM 255
const float ENTRE_RODAS = 0.153f;    // m
const float TAU_MOTOR = 0.10f;       // s

float prevUL = 0.0f;
float prevUR = 0.0f;
float cmdL = 0.0f;                   // comando que os motores receberam, -1 a 1
float cmdR = 0.0f;
float lastErr = 0.0f;
float usHist[30];                    // 10 leituras x 3 ultrassons (E, C, D), mais nova primeiro
float usEma[3];
{MEM}float rumo = 0.0f;                   // rad desde a largada, positivo para a direita
float giroEst = 0.0f;
{'float giroAnt = 0.0f;' + chr(10) if G else ''}float ladoEst = 0.0f;                // m, desvio lateral que esquece em 8 s
float frenteEst = 0.0f;              // m, avanco que esquece em 2 s
float semLinha = 0.0f;
float chaoEscuro = 0.0f;
float ladoTotal = 0.0f;              // m, desvio lateral desde a largada
float avanco = 0.0f;                 // m, avanco desde a largada
float rastro[6] = {{0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f}};  // m, desvio lateral nas ultimas marcas de 13,5 cm
float avancoPiso = 0.0f;             // m, avanco desde a ultima troca de piso
float avancoMarco = 0.0f;
float semAvanco = 0.0f;              // s sem avancar 13,5 cm
bool pisoEscuro = false;
bool primeiraVolta = true;
unsigned long tAnt = 0;
const float IR_POS_W[8] = {{-1.0f, -0.714286f, -0.428571f, -0.142857f, 0.142857f, 0.428571f, 0.714286f, 1.0f}};

void moverMotores(float uL, float uR) {{
  int pwmL = constrain((int)(fabsf(uL) * VEL_MAX_PWM), 0, 255);
  int pwmR = constrain((int)(fabsf(uR) * VEL_MAX_PWM), 0, 255);
  digitalWrite(IN1, uL >= 0.0f ? HIGH : LOW);
  digitalWrite(IN2, uL >= 0.0f ? LOW : HIGH);
  analogWrite(ENA, pwmL);
  digitalWrite(IN3, uR >= 0.0f ? HIGH : LOW);
  digitalWrite(IN4, uR >= 0.0f ? LOW : HIGH);
  analogWrite(ENB, pwmR);
  cmdL = uL >= 0.0f ? pwmL / 255.0f : -pwmL / 255.0f;
  cmdR = uR >= 0.0f ? pwmR / 255.0f : -pwmR / 255.0f;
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
  }}
  pinMode(TRIG_US, OUTPUT);
  pinMode(ECHO_E, INPUT);
  pinMode(ECHO_C, INPUT);
  pinMode(ECHO_D, INPUT);
  for (int h = 0; h < 30; h++) usHist[h] = 0.0f;
  for (int h = 0; h < 3; h++) usEma[h] = 0.0f;
{'  zerarGiro();' + chr(10) if G else ''}  tAnt = millis();
}}

void loop() {{
  unsigned long t0 = millis();
  float dtS = (t0 - tAnt) * 0.001f;
  tAnt = t0;
  float obs[{dims[0]}];
  float maxIr = 0.0f;
  float sumIr = 0.0f;
  float wSum = 0.0f;
  int nEsc = 0;
  for (int i = 0; i < 8; i++) {{
    float raw = (float)analogRead(SENSORES_IR[i]);
    float val = constrain((raw - IR_MIN) / (IR_MAX - IR_MIN), 0.0f, 1.0f);
    obs[i] = val;
    if (val > maxIr) maxIr = val;
    if (val > 0.6f) nEsc++;
    sumIr += val;
    wSum += val * IR_POS_W[i];
  }}
  bool veLinha = false;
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
      veLinha = true;
    }}
  }} else if (maxIr > 0.25f && sumIr > 0.0001f) {{
    lastErr = wSum / sumIr;
    veLinha = true;
  }}
  float usE = lerProxCm(TRIG_US, ECHO_E);
  float usC = lerProxCm(TRIG_US, ECHO_C);
  float usD = lerProxCm(TRIG_US, ECHO_D);
  if (!primeiraVolta) {{
    for (int h = 29; h > 2; h--) usHist[h] = usHist[h - 3];
    usHist[0] = usE; usHist[1] = usC; usHist[2] = usD;
    float kE = constrain(dtS / 0.5f, 0.0f, 1.0f);
    usEma[0] = usEma[0] + kE * (usE - usEma[0]);
    usEma[1] = usEma[1] + kE * (usC - usEma[1]);
    usEma[2] = usEma[2] + kE * (usD - usEma[2]);
    // rumo e deslocamento desde a largada
    float velCmd = (cmdL + cmdR) * 0.5f * VEL_MAX;
{RUMO}    float meio = rumo + 0.5f * dRumo;
    rumo = rumo + dRumo;
    ladoEst = ladoEst + velCmd * sinf(meio) * dtS - ladoEst * dtS / 8.0f;
    frenteEst = frenteEst + velCmd * cosf(meio) * dtS - frenteEst * dtS / 2.0f;
    ladoTotal = ladoTotal + velCmd * sinf(meio) * dtS;
    float dx = velCmd * cosf(meio) * dtS;
    avanco = avanco + dx;
    avancoPiso = avancoPiso + dx;
    if (avanco - avancoMarco >= 0.135f) {{
      avancoMarco = avanco;
      semAvanco = 0.0f;
      for (int q = 5; q > 0; q--) rastro[q] = rastro[q - 1];
      rastro[0] = ladoTotal;
    }}
    else semAvanco = semAvanco + dtS;
    semLinha = veLinha ? 0.0f : fminf(semLinha + dtS, 2.0f);
    chaoEscuro = chaoEscuro + ((nEsc >= 7 ? 1.0f : 0.0f) - chaoEscuro) * constrain(dtS / 0.30f, 0.0f, 1.0f);
    if (!pisoEscuro && chaoEscuro > 0.7f) {{ pisoEscuro = true; avancoPiso = 0.0f; }}
    else if (pisoEscuro && chaoEscuro < 0.3f) {{ pisoEscuro = false; avancoPiso = 0.0f; }}
  }}
  primeiraVolta = false;
  obs[8] = prevUL;
  obs[9] = prevUR;
  obs[10] = lastErr;
  obs[11] = usE;
  obs[12] = usC;
  obs[13] = usD;
  obs[14] = usE - usD;
  for (int k = 0; k < 3; k++) {{
    obs[15 + k] = usHist[9 + k];
    obs[18 + k] = usHist[18 + k];
    obs[21 + k] = usHist[27 + k];
    obs[24 + k] = usEma[k];
  }}
  obs[27] = sinf(rumo);
  obs[28] = cosf(rumo);
  obs[29] = constrain(ladoEst / 1.35f, -1.0f, 1.0f);
  obs[30] = semLinha / 1.5f;
  obs[31] = chaoEscuro;
  obs[32] = giroEst / 6.283185f;
  obs[33] = constrain(frenteEst / 0.90f, -1.0f, 1.0f);
{EXTRA}
  float act[{2+K}];
  rlInfer(obs, act);
{MEMU}  prevUL = act[0];
  prevUR = act[1];
  moverMotores(0.20f + 0.80f * act[0], 0.20f + 0.80f * act[1]);

#if defined(__AVR__) || defined(ESP32)
  unsigned long elapsed = millis() - t0;
  if (elapsed < LOOP_MS) delay(LOOP_MS - elapsed);
#endif
}}
"""
    return o
if __name__ == "__main__":
    ck = torch.load(sys.argv[1], weights_only=False); open(sys.argv[2], "w").write(ino(ck, sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else "esp32"))
