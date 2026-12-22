/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : LINE
  Plataforma : ARDUINO
  Arquitetura: 16 -> 20 -> 12 -> 2 (tanh)
  Desafios   : curva90, obst
  Sensores+  : ultrassom
  Parametros : 618 floats (~2472 bytes Flash | ~160 bytes SRAM buffers)
  Melhor ret.: 37.54 | Passos treino: 20185088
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
  0.089778f, 0.096511f, 0.010903f, -0.191403f, -0.110505f, 0.261919f, -0.273183f, 0.141218f,
  -0.065799f, -0.131837f, 0.078546f, 0.320751f, 0.281871f, -0.032781f, 0.057316f, 0.006287f,
  -0.265150f, -0.124255f, 0.010279f, 0.008717f, 0.070139f, -0.217423f, -0.191197f, -0.363783f,
  -0.159109f, -0.245854f, -0.184122f, -0.708340f, 0.119129f, 0.547046f, -0.049590f, -0.235503f,
  0.034055f, -0.436464f, -0.239065f, -0.004812f, 0.019410f, 0.218257f, -0.061836f, 0.072562f,
  -0.271135f, 0.157618f, 0.127079f, 0.430876f, -0.334173f, -0.803553f, -0.136315f, 0.087100f,
  0.167271f, -0.081641f, -0.142602f, 0.287042f, -0.073923f, 0.117568f, -0.127136f, -0.040535f,
  0.085381f, -0.255070f, 0.158990f, 0.718398f, -0.123453f, -0.198068f, -0.310898f, -0.045065f,
  -0.046862f, 0.122990f, -0.392911f, 0.015972f, 0.090571f, 0.253160f, -0.171443f, -0.049594f,
  0.282643f, -0.005076f, 0.059349f, 0.953352f, -0.073919f, -0.784978f, -0.300187f, 0.000042f,
  0.210766f, 0.112924f, -0.251758f, 0.108059f, -0.303278f, -0.177848f, -0.239738f, -0.054525f,
  -0.069981f, -0.002881f, 0.074363f, 0.466016f, -0.023943f, -0.527281f, 0.003815f, 0.105892f,
  -0.049475f, 0.041768f, -0.159708f, 0.151206f, 0.093088f, 0.005940f, -0.006129f, 0.022461f,
  0.235740f, -0.005705f, 0.043899f, 0.407620f, 0.192608f, -0.638738f, 0.319188f, -0.080818f,
  0.295660f, 0.163309f, -0.182851f, 0.145496f, 0.216719f, 0.059383f, -0.112970f, -0.148194f,
  -0.180459f, 0.139418f, 0.212992f, 0.937170f, 0.224225f, -0.657005f, 0.011364f, 0.031978f,
  -0.224818f, 0.275837f, 0.001546f, -0.132176f, -0.170196f, -0.001044f, -0.087450f, -0.632876f,
  0.102507f, 0.115243f, 0.480389f, -0.052892f, 0.154919f, -0.042009f, -0.115499f, 0.122245f,
  -0.189426f, 0.120845f, 0.319799f, 0.214208f, -0.179765f, -0.339383f, -0.002512f, 0.183353f,
  -0.001456f, 0.071861f, 0.074658f, -0.902508f, 0.252521f, 0.514770f, -0.185159f, -0.320866f,
  -0.102060f, 0.122853f, -0.171347f, -0.105081f, 0.236614f, -0.134128f, 0.317385f, -0.031378f,
  -0.071776f, -0.105838f, -0.077721f, 0.479247f, 0.246489f, -0.446801f, -0.148263f, 0.021396f,
  -0.085527f, 0.029611f, 0.063102f, -0.178565f, 0.155840f, 0.086007f, 0.023832f, 0.040795f,
  0.010597f, 0.234022f, 0.194228f, -0.288435f, 0.152057f, 0.316864f, -0.016999f, -0.393926f,
  -0.127747f, 0.022428f, 0.002463f, 0.106570f, -0.056954f, 0.347897f, 0.068784f, 0.070425f,
  -0.138949f, -0.167171f, 0.176666f, 0.835477f, 0.145609f, -0.943733f, 0.034725f, 0.171460f,
  0.085587f, 0.438216f, -0.067668f, -0.003711f, -0.018556f, 0.190044f, 0.198744f, -0.008512f,
  -0.106948f, -0.130431f, 0.073114f, -0.468583f, -0.231873f, 0.053189f, -0.103452f, -0.137380f,
  -0.081434f, 0.099682f, 0.069927f, -0.062902f, 0.082988f, -0.271743f, -0.086430f, 0.290728f,
  -0.124029f, 0.017049f, -0.012096f, -0.682827f, -0.056245f, 0.718312f, -0.146118f, 0.348987f,
  -0.244526f, 0.191653f, 0.105051f, 0.063998f, 0.196574f, -0.014741f, -0.123338f, 0.131518f,
  -0.138522f, 0.035678f, -0.198492f, -0.643904f, 0.057013f, 0.548138f, 0.092086f, -0.059573f,
  0.127129f, 0.017594f, -0.110257f, -0.317036f, -0.012273f, -0.079135f, -0.199690f, 0.110506f,
  0.000388f, -0.129687f, 0.027481f, 0.593900f, -0.235759f, -0.750122f, -0.149879f, -0.147834f,
  -0.240759f, 0.098649f, 0.238845f, -0.086144f, -0.211784f, 0.067239f, 0.058791f, -0.145829f,
  0.081163f, 0.145614f, -0.527007f, -0.779125f, 0.364529f, 0.451473f, -0.178788f, -0.057573f,
  0.137817f, -0.112196f, 0.001654f, 0.011594f, 0.285772f, 0.017607f, -0.045650f, 0.126721f,
  0.110055f, -0.019804f, 0.031820f, -0.749472f, 0.299371f, 0.356313f, -0.022918f, 0.191423f,
  -0.000113f, -0.121315f, 0.395945f, -0.052844f, 0.158103f, -0.269626f, -0.232050f, 0.030129f,
  -0.039460f, -0.009565f, -0.160331f, -0.594881f, -0.465256f, 0.785318f, -0.184339f, 0.196734f
};
const float RL_B0[20] RL_MEM = {
  -0.222722f, -0.179742f, 0.092626f, 0.212939f, -0.098926f, -0.132227f, -0.224215f, 0.088396f,
  -0.277865f, -0.208771f, -0.199602f, -0.287227f, -0.076649f, -0.242257f, 0.190218f, 0.060877f,
  0.227268f, -0.203900f, 0.088259f, 0.025866f
};

// Camada 1: 20 -> 12
const float RL_W1[240] RL_MEM = {
  0.154567f, 0.172636f, -0.309098f, -0.026583f, -0.225683f, -0.077172f, -0.109145f, -0.169718f,
  0.069135f, 0.454810f, -0.157507f, -0.061283f, -0.343885f, -0.016238f, 0.231673f, 0.630458f,
  -0.201080f, 0.366702f, 0.026063f, 0.178393f, -0.182516f, -0.480548f, -0.042587f, 0.180304f,
  0.130845f, -0.230941f, -0.120357f, 0.448967f, -0.495477f, -0.236659f, -0.301575f, -0.324812f,
  -0.024087f, -0.183345f, 0.254214f, -0.018523f, 0.054635f, -0.228429f, 0.370318f, 0.166509f,
  0.330587f, 0.270717f, -0.332242f, -0.256322f, -0.034718f, -0.178330f, -0.074991f, -0.331151f,
  0.373733f, 0.286013f, 0.393053f, 0.128899f, -0.194145f, 0.200119f, -0.037696f, -0.038916f,
  -0.266228f, 0.062077f, 0.277908f, 0.096079f, 0.133334f, 0.426978f, -0.090033f, -0.243743f,
  0.027231f, 0.129784f, 0.004985f, 0.101282f, 0.255916f, 0.536360f, -0.009207f, 0.094155f,
  -0.347764f, 0.052859f, -0.029339f, -0.259641f, -0.094539f, 0.308729f, -0.091522f, 0.024944f,
  0.314825f, -0.451936f, 0.261325f, 0.391263f, 0.678144f, 0.182113f, 0.097753f, 0.361685f,
  0.363371f, -0.265832f, 0.226260f, -0.016672f, 0.302705f, 0.151346f, -0.162685f, -0.289481f,
  0.335649f, -0.445505f, -0.290426f, -0.351753f, -0.032879f, 0.069141f, 0.377745f, 0.491289f,
  0.487458f, 0.105088f, 0.461896f, 0.463909f, 0.148535f, -0.157159f, 0.275882f, -0.113924f,
  0.471198f, -0.143907f, -0.501497f, -0.197139f, 0.142358f, -0.574094f, 0.028556f, -0.303545f,
  -0.254922f, 0.126172f, -0.088287f, 0.238500f, -0.253036f, -0.039132f, -0.103909f, -0.354373f,
  -0.171969f, 0.229701f, -0.465988f, 0.006516f, -0.474326f, 0.162468f, 0.583923f, 0.092225f,
  0.176537f, -0.049649f, 0.154534f, 0.369077f, -0.343256f, 0.105066f, -0.273271f, 0.026336f,
  -0.252455f, 0.115368f, -0.313327f, -0.058065f, 0.026042f, -0.027111f, -0.219147f, 0.084509f,
  -0.426942f, -0.259890f, 0.533026f, 0.198911f, -0.336868f, -0.226031f, 0.075943f, 0.173639f,
  0.415932f, 0.196337f, -0.408526f, -0.102771f, 0.059368f, 0.073979f, 0.400532f, -0.063405f,
  0.111766f, 0.189502f, 0.054656f, 0.305743f, 0.225182f, 0.159445f, -0.147437f, -0.201658f,
  -0.309944f, 0.244217f, -0.142493f, -0.192469f, 0.114695f, -0.084229f, 0.063460f, 0.079721f,
  0.210791f, 0.088114f, 0.165795f, 0.355372f, 0.091610f, -0.243491f, -0.076182f, -0.230028f,
  0.431211f, -0.127079f, -0.383077f, -0.134673f, 0.564346f, -0.442559f, 0.038390f, -0.610445f,
  -0.041627f, 0.128494f, -0.346457f, -0.305236f, -0.473581f, -0.029440f, -0.011882f, 0.001172f,
  0.391319f, 0.434196f, -0.027825f, 0.439720f, -0.193395f, 0.345352f, 0.155931f, 0.117761f,
  -0.097788f, 0.260884f, 0.181535f, 0.371181f, -0.005139f, 0.157835f, 0.012106f, -0.037099f,
  -0.536565f, -0.364664f, -0.236859f, -0.029388f, -0.228929f, 0.116771f, -0.186756f, -0.076497f,
  -0.251624f, -0.171020f, 0.592813f, 0.030593f, 0.001227f, -0.183694f, -0.210450f, 0.416159f
};
const float RL_B1[12] RL_MEM = {
  -0.110019f, 0.316282f, -0.255056f, -0.293030f, -0.018325f, 0.040743f, 0.183450f, 0.164337f,
  -0.252717f, 0.067817f, -0.159845f, 0.192750f
};

// Camada 2: 12 -> 2
const float RL_W2[24] RL_MEM = {
  -0.351642f, 0.178295f, -0.304465f, -0.174181f, 0.319460f, 0.342364f, -0.036823f, -0.037563f,
  -0.216583f, 0.367566f, -0.437355f, -0.023282f, 0.153834f, 0.149947f, -0.126883f, -0.089849f,
  -0.408068f, -0.254889f, 0.442025f, 0.353326f, -0.241705f, -0.245115f, 0.074524f, 0.410156f
};
const float RL_B2[2] RL_MEM = {
  0.188239f, 0.187698f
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
