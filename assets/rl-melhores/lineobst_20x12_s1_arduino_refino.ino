/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : LINE
  Plataforma : ARDUINO
  Arquitetura: 16 -> 20 -> 12 -> 2 (tanh)
  Desafios   : obst
  Sensores+  : ultrassom
  Montagem US (px): 18, 10 (frente, lateral)
  Parametros : 618 floats (~2472 bytes Flash | ~160 bytes SRAM buffers)
  Refino do ator apos PPO. Dados do PPO de origem:
  Melhor ret.: 120.62 | Passos treino: 20185088
*/

#include <Arduino.h>
#include <math.h>

#ifdef __AVR__
#include <avr/pgmspace.h>
#define RL_MEM PROGMEM
#define RL_READ_F(ptr) pgm_read_float(ptr)
#else
#define RL_MEM
#define RL_READ_F(ptr) (*(ptr))
#endif

const int RL_NUM_LAYERS = 3;
const int RL_MAX_WIDTH = 20;

// Camada 0: 16 -> 20
const float RL_W0[320] RL_MEM = {
  0.096699f, 0.559947f, 0.277004f, 0.111000f, -0.107409f, -0.033133f, 0.151820f, -0.031112f,
  0.079342f, 0.037581f, -0.199978f, 0.187375f, 0.375637f, -0.214387f, -0.063775f, 0.284175f,
  0.153382f, -0.266093f, 0.111772f, -0.153457f, 0.375766f, -0.339776f, -0.290466f, -0.306475f,
  -0.177164f, -0.164139f, -0.217611f, -0.465879f, 0.209255f, 0.781667f, 0.318866f, -0.001165f,
  -0.082210f, -0.434346f, -0.144840f, -0.003204f, 0.052837f, -0.108185f, -0.153005f, 0.025120f,
  -0.194957f, 0.189825f, 0.057231f, 0.776011f, -0.904785f, -0.404818f, 0.048933f, -0.230704f,
  0.068316f, -0.206035f, 0.155611f, 0.321742f, 0.047663f, -0.011702f, 0.103731f, 0.537713f,
  0.064180f, -0.166788f, 0.221242f, 0.426397f, -0.621936f, -0.175604f, -0.152934f, -0.146873f,
  0.006632f, -0.171246f, -0.323439f, 0.157123f, 0.077681f, 0.070198f, 0.220762f, 0.068635f,
  0.289119f, -0.043376f, 0.306365f, 0.677212f, -0.571441f, -0.828633f, -0.133161f, 0.125042f,
  -0.072280f, -0.151776f, -0.190006f, 0.168437f, 0.057816f, -0.074556f, -0.035622f, -0.034726f,
  0.011071f, 0.073279f, -0.180899f, 0.400104f, -0.551395f, -0.314594f, -0.067767f, 0.162602f,
  0.212431f, -0.023017f, -0.215476f, 0.050144f, -0.233579f, -0.206760f, -0.018185f, 0.044332f,
  0.176521f, -0.229195f, 0.190930f, 0.592290f, -0.135991f, -0.727846f, 0.179033f, 0.068937f,
  0.405465f, -0.154088f, -0.229301f, -0.114488f, 0.164761f, 0.466836f, 0.362119f, 0.074405f,
  -0.502439f, 0.257521f, 0.167330f, 0.488921f, 1.372292f, -0.730927f, 0.101665f, -0.009679f,
  0.111253f, 0.068091f, -0.570243f, -0.518355f, -0.416063f, -0.296186f, -0.763434f, -1.045345f,
  0.079077f, 0.072947f, 0.294086f, 0.616864f, 0.002285f, -0.607550f, -0.070251f, 0.023675f,
  -0.083560f, 0.381450f, 0.116658f, -0.035223f, -0.220012f, 0.008103f, -0.069878f, -0.004284f,
  0.067959f, 0.102420f, 0.058404f, -0.877650f, 0.707677f, 0.561885f, -0.082144f, 0.099862f,
  0.062445f, 0.336347f, 0.037356f, 0.117863f, 0.168247f, 0.110135f, 0.344459f, -0.204064f,
  -0.035953f, -0.173759f, -0.302094f, 0.124752f, 0.107834f, -0.343677f, 0.032818f, -0.023924f,
  -0.001635f, 0.584292f, -0.027048f, -0.103595f, -0.134494f, 0.176411f, 0.052293f, -0.175559f,
  -0.157155f, 0.086825f, 0.016765f, -0.454427f, 1.043663f, -0.083900f, 0.012568f, 0.079142f,
  -0.009994f, -0.121466f, -0.168875f, 0.039598f, -0.015437f, 0.247027f, 0.051466f, -0.014939f,
  -0.083316f, 0.060624f, 0.204406f, 0.714471f, 0.173562f, -1.102092f, 0.035616f, 0.154226f,
  -0.013373f, 0.584691f, 0.024157f, 0.004313f, -0.135388f, 0.064290f, -0.062648f, -0.070069f,
  -0.129507f, -0.055677f, 0.048545f, -0.480615f, 0.315296f, 0.521355f, -0.121756f, -0.047267f,
  -0.144188f, 0.211048f, -0.108282f, -0.052901f, -0.091671f, -0.175799f, -0.267109f, 0.275725f,
  -0.042807f, -0.027261f, 0.124524f, -0.550195f, 0.559881f, 0.489906f, -0.246853f, 0.163994f,
  0.044046f, 0.295045f, -0.023011f, -0.141133f, -0.046077f, -0.060112f, -0.199082f, -0.095361f,
  -0.203704f, -0.017188f, -0.272139f, -0.655209f, 0.691635f, 0.858557f, 0.135841f, 0.022600f,
  0.012748f, -0.440550f, -0.078056f, -0.137216f, 0.028091f, -0.029422f, -0.083300f, 0.350709f,
  0.024395f, -0.098292f, 0.028401f, 0.759947f, -0.784913f, -0.401909f, -0.149082f, 0.060981f,
  -0.028276f, 0.185234f, 0.167802f, 0.031317f, 0.120085f, 0.028912f, 0.245492f, 0.128144f,
  -0.177994f, 0.198505f, -0.628349f, -0.881543f, 0.795087f, 0.291573f, 0.352973f, 0.121246f,
  -0.026044f, -0.087801f, 0.118240f, -0.041838f, -0.107456f, -0.196698f, -0.199383f, -0.111879f,
  0.035116f, 0.250757f, 0.310767f, -0.305295f, 0.639124f, 0.443869f, -0.047209f, 0.221477f,
  -0.200341f, -0.008158f, 0.205030f, 0.052206f, 0.028977f, -0.532087f, -0.552422f, -0.058929f,
  0.219307f, -0.302370f, -0.205874f, -0.430687f, -0.792933f, 0.802115f, -0.004697f, -0.155213f
};
const float RL_B0[20] RL_MEM = {
  -0.298932f, 0.163573f, 0.080559f, -0.029982f, -0.003854f, 0.018563f, -0.349785f, 0.137929f,
  -0.022821f, -0.066925f, -0.369035f, -0.320459f, -0.119244f, -0.309927f, 0.010616f, 0.006995f,
  0.241489f, 0.062879f, 0.302651f, 0.089129f
};

// Camada 1: 20 -> 12
const float RL_W1[240] RL_MEM = {
  0.371679f, 0.529194f, -0.985466f, -0.643567f, -0.211609f, -0.106437f, -0.265808f, -0.705218f,
  -0.899492f, 1.040524f, 0.166595f, 0.697485f, -0.339177f, -0.000789f, 0.245311f, 1.567284f,
  -1.026478f, 1.124843f, 0.255785f, 0.437230f, -0.176739f, -0.139420f, 0.392056f, 0.881127f,
  -0.330712f, -0.165635f, -0.148568f, -0.598140f, -0.547362f, -0.389487f, -0.561044f, -0.241452f,
  -0.526637f, 0.404654f, 0.268866f, 0.033492f, 0.298389f, -0.165460f, 0.145066f, 1.614510f,
  0.283200f, -0.193665f, -0.096456f, -0.524229f, -0.088502f, 0.113201f, -0.465050f, -0.464387f,
  0.584642f, 0.537529f, 0.249281f, 0.349652f, 0.549619f, 0.061249f, 0.255847f, -0.097865f,
  -0.378392f, 0.217974f, 0.073035f, -0.107020f, 0.259225f, -0.341548f, -0.431106f, -0.325820f,
  -0.065392f, 0.043364f, -0.347670f, -0.578046f, -0.222761f, 1.029727f, 0.007768f, 0.632922f,
  -0.197140f, 0.341533f, 0.675005f, -0.100033f, -0.112939f, 0.397738f, -0.019652f, 0.082324f,
  -0.177776f, -0.724043f, 1.070793f, 1.090294f, 1.309441f, 0.680100f, 0.474854f, 0.503037f,
  1.478752f, -1.059435f, -0.166965f, -0.775745f, 0.480780f, -0.406602f, -0.279770f, -1.576244f,
  1.147658f, -1.368550f, -0.696081f, -0.201812f, -0.147749f, -0.741167f, 1.112759f, 1.122600f,
  0.844605f, 0.344919f, 0.575522f, 0.448458f, 1.397887f, -0.887554f, 0.002380f, -0.855998f,
  0.358597f, -0.354784f, -0.713162f, -1.053475f, 1.450008f, -1.260206f, -0.395957f, -0.539420f,
  -0.148935f, 0.165902f, 0.315385f, 0.304244f, 0.021379f, 0.606261f, 0.203551f, -0.954547f,
  -0.498000f, 0.024738f, -0.371699f, 0.120757f, -0.499798f, 0.110873f, 0.208157f, -0.307396f,
  0.409045f, -0.285932f, -0.054992f, 0.986753f, -0.066118f, -0.032602f, 0.353582f, -0.194867f,
  0.201061f, 0.369935f, -0.082707f, 0.401445f, 0.890728f, -0.588926f, 0.100973f, -0.171222f,
  -0.323383f, -0.169716f, -0.526775f, -0.090437f, -0.431802f, 0.060993f, -0.559374f, -0.167170f,
  0.460309f, -0.059130f, -0.807607f, 0.486428f, -0.365549f, -0.080525f, 0.101733f, -0.099466f,
  -0.097932f, 0.424433f, 0.161566f, 0.376747f, 0.348788f, 0.271732f, 0.241466f, -0.127641f,
  -0.811713f, -0.031703f, -0.367492f, -0.059005f, 0.148813f, 0.299620f, 0.400901f, -0.179303f,
  -0.067571f, 0.532107f, -0.079702f, 0.506150f, 0.519092f, -0.748784f, -0.191196f, -1.196005f,
  -0.086030f, -0.481195f, -0.369750f, -0.257879f, 0.460029f, -0.137830f, -0.196593f, -0.085295f,
  0.197739f, -0.606743f, -0.701900f, 0.291468f, -0.063960f, 0.146407f, 0.066516f, -0.505274f,
  -0.670392f, 1.134498f, -0.168867f, 0.878355f, 0.173322f, 0.714270f, 0.174511f, -0.142965f,
  -0.041467f, 0.331538f, 0.350872f, 0.122707f, -0.351837f, 0.141006f, 0.231526f, 0.117294f,
  -0.382839f, -0.353180f, 0.069806f, -0.134301f, -0.553807f, 0.242558f, -0.546620f, 0.096854f,
  0.189315f, -0.294610f, 0.377220f, -0.052533f, -0.275029f, -0.251627f, 0.298542f, -0.040437f
};
const float RL_B1[12] RL_MEM = {
  -0.128570f, -0.138186f, -0.344281f, -0.407340f, 0.041164f, 0.092748f, -0.088863f, -0.118211f,
  -0.188225f, 0.168924f, -0.132131f, 0.145975f
};

// Camada 2: 12 -> 2
const float RL_W2[24] RL_MEM = {
  -0.670663f, 0.081099f, -0.853326f, -0.956699f, 0.567320f, 0.859462f, -0.030743f, 0.459545f,
  -0.829492f, 1.023650f, -1.474088f, 0.252561f, 0.457559f, 0.509896f, -0.598666f, -0.323106f,
  -0.809253f, -0.552135f, 0.305393f, -1.645570f, -0.492428f, -0.291314f, 0.236075f, 1.252134f
};
const float RL_B2[2] RL_MEM = {
  0.220140f, 0.398267f
};

void rlForwardLayer(const float* inBuf, float* outBuf, const float* W, const float* B, int inDim, int outDim) {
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
  static float bufA[20];
  static float bufB[20];
  for (int i = 0; i < 16; i++) bufA[i] = obs[i];
  rlForwardLayer(bufA, bufB, RL_W0, RL_B0, 16, 20);
  rlForwardLayer(bufB, bufA, RL_W1, RL_B1, 20, 12);
  rlForwardLayer(bufA, bufB, RL_W2, RL_B2, 12, 2);
  for (int i = 0; i < 2; i++) actOut[i] = bufB[i];
}

// Pinos L298N para Arduino Uno/Nano (compativel com simulador RoboStorm)
const int ENA = 3;  // PWM velocidade Motor Esquerdo
const int IN1 = 5;  // Motor Esquerdo sentido frente
const int IN2 = 6;  // Motor Esquerdo sentido re
const int ENB = 11; // PWM velocidade Motor Direito
const int IN3 = 9;  // Motor Direito sentido frente
const int IN4 = 10; // Motor Direito sentido re
const float IR_MIN = 150.0f;
const float IR_MAX = 845.0f;
const int SENSORES_IR[8] = {A0, A1, A2, A3, A4, A5, A6, A7};
const int TRIG_US = 2;  // Trigger HC-SR04
const int ECHO_E  = 4;  // Ultrassom Esquerdo (+50 deg)
const int ECHO_C  = 8;  // Ultrassom Central  (  0 deg)
const int ECHO_D  = 12; // Ultrassom Direito  (-50 deg)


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
const bool LINHA_ESCURA = true;      // true = linha preta em piso branco
const int VEL_MAX_PWM = 170;         // limite de PWM (0..255)
const unsigned long LOOP_MS = 25;

float prevUL = 0.0f;
float prevUR = 0.0f;
float lastErr = 0.0f;
// re de seguranca (fora da rede): destrava quando o robo encosta e fica insistindo
const float US_CONTATO = 1.0f - 5.0f / US_MAX_DIST_CM;  // proximidade equivalente a 5 cm
const int RE_VOLTAS = (int)(350 / LOOP_MS);
const int GIRO_VOLTAS = (int)(300 / LOOP_MS);
float presoS = 0.0f;
float presoRef = -1.0f;
int manobraVoltas = 0;
bool giroDireita = true;
float detourYaw = 0.0f;
float offLineTime = 0.0f;
int ladoInicial = 0;
int validade = 0;
float perda = 0.0f;
bool ecoTardio = false;
int busca = 0;
bool pelaEsquerda = false;
const float IR_POS_W[8] = {-1.0f, -0.714286f, -0.428571f, -0.142857f, 0.142857f, 0.428571f, 0.714286f, 1.0f};

void moverMotores(float uL, float uR) {
  int pwmL = constrain((int)(fabsf(uL) * VEL_MAX_PWM), 0, 255);
  int pwmR = constrain((int)(fabsf(uR) * VEL_MAX_PWM), 0, 255);

  digitalWrite(IN1, uL >= 0.0f ? HIGH : LOW);
  digitalWrite(IN2, uL >= 0.0f ? LOW : HIGH);
  analogWrite(ENA, pwmL);

  digitalWrite(IN3, uR >= 0.0f ? HIGH : LOW);
  digitalWrite(IN4, uR >= 0.0f ? LOW : HIGH);
  analogWrite(ENB, pwmR);
}

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  for (int i = 0; i < 8; i++) {
    pinMode(SENSORES_IR[i], INPUT);
  }
  pinMode(TRIG_US, OUTPUT);
  pinMode(ECHO_E, INPUT);
  pinMode(ECHO_C, INPUT);
  pinMode(ECHO_D, INPUT);
}

void loop() {
  unsigned long t0 = millis();
  float obs[16];
  float maxIr = 0.0f;
  float sumIr = 0.0f;
  float wSum = 0.0f;
  for (int i = 0; i < 8; i++) {
    float raw = (float)analogRead(SENSORES_IR[i]);
    float norm = constrain((raw - IR_MIN) / (IR_MAX - IR_MIN), 0.0f, 1.0f);
    float val = LINHA_ESCURA ? norm : (1.0f - norm);
    obs[i] = val;
    if (val > maxIr) maxIr = val;
    sumIr += val;
    wSum += val * IR_POS_W[i];
  }
  bool seesLine = false;
  if (sumIr > 4.5f) {
    float maxEff = 0.0f;
    float sumEff = 0.0f;
    float wEff = 0.0f;
    for (int i = 0; i < 8; i++) {
      float eff = 1.0f - obs[i];
      if (eff > maxEff) maxEff = eff;
      sumEff += eff;
      wEff += eff * IR_POS_W[i];
    }
    if (maxEff > 0.25f && sumEff > 0.0001f) {
      lastErr = wEff / sumEff;
      seesLine = true;
    }
  } else if (maxIr > 0.25f && sumIr > 0.0001f) {
    lastErr = wSum / sumIr;
    seesLine = true;
  }
    const float dtSec = LOOP_MS * 0.001f;
  if (seesLine) {
    detourYaw = 0.0f;
    offLineTime = 0.0f;
  } else {
    float omegaEst = (0.80f * (prevUR - prevUL)) * (0.43f / 0.153f);
    detourYaw = constrain(detourYaw + omegaEst * dtSec, -3.14159f, 3.14159f);
    offLineTime = constrain(offLineTime + dtSec, 0.0f, 2.0f);
  }
  obs[8] = prevUL;
  obs[9] = prevUR;
  obs[10] = lastErr;
  int idx = 11;
  obs[idx++] = lerProxCm(TRIG_US, ECHO_E);
  obs[idx++] = lerProxCm(TRIG_US, ECHO_C);
  obs[idx++] = lerProxCm(TRIG_US, ECHO_D);
  obs[idx++] = constrain(detourYaw / 1.570796f, -1.0f, 1.0f);
  obs[idx++] = constrain(offLineTime / 1.5f, 0.0f, 1.0f);

  float act[2];
  rlInfer(obs, act);
  // Memoriza o lado do obstaculo enquanto o IR ainda ve a linha.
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
  // ---- re de seguranca ----
  float usPerto = fmaxf(obs[11], fmaxf(obs[12], obs[13]));
  if (manobraVoltas > 0) {
    if (manobraVoltas > GIRO_VOLTAS) { act[0] = -1.0f; act[1] = -1.0f; }  // re reta
    else if (giroDireita) { act[0] = 0.5f; act[1] = -1.0f; }            // gira para longe do obstaculo
    else { act[0] = -1.0f; act[1] = 0.5f; }
    manobraVoltas--;
  } else if (usPerto >= US_CONTATO && (act[0] + act[1]) > -0.125f) {
    if (presoRef < 0.0f || fabsf(usPerto - presoRef) >= 0.03f) { presoRef = usPerto; presoS = 0.0f; }
    else presoS += LOOP_MS * 0.001f;
    if (presoS >= 0.4f) {
      manobraVoltas = RE_VOLTAS + GIRO_VOLTAS;
      giroDireita = obs[11] > obs[13];  // obstaculo mais perto a esquerda -> gira para a direita
      presoS = 0.0f; presoRef = -1.0f;
    }
  } else { presoS = 0.0f; presoRef = -1.0f; }
  prevUL = act[0];
  prevUR = act[1];

  float uL = 0.20f + 0.80f * act[0];
  float uR = 0.20f + 0.80f * act[1];
  moverMotores(uL, uR);

#if defined(__AVR__) || defined(ESP32)
  unsigned long elapsed = millis() - t0;
  if (elapsed < LOOP_MS) delay(LOOP_MS - elapsed);
#endif
}

/*
================================================================================
  RESUMO DE SENSORES E PINAGEM (LINE · ARDUINO)
================================================================================
  SENSORES IR (barra frontal, esquerda -> direita):
    S1..S8           : A0..A7

  ULTRASSOM 3x (HC-SR04): TRIG D2 | ECHO_E D4 (+50°), ECHO_C D8 (0°), ECHO_D D12 (-50°)
  PONTE H L298N:
    Motor Esquerdo   : ENA = D3 (PWM) | IN1 = D5 | IN2 = D6
    Motor Direito    : ENB = D11 (PWM)| IN3 = D9 | IN4 = D10
================================================================================
*/
