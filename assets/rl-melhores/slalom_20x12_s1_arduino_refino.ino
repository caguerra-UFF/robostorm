/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : SLALOM
  Plataforma : ARDUINO
  Arquitetura: 30 -> 20 -> 12 -> 2 (tanh)
  Desafios   : obst, gargalo
  Sensores+  : ultrassom
  Montagem US (px): 18, 14 (frente, lateral)
  Parametros : 898 floats (~3592 bytes Flash | ~240 bytes SRAM buffers)
  Refino do ator apos PPO. Dados do PPO de origem:
  Melhor ret.: 260.41 | Passos treino: 60030976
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
const int RL_MAX_WIDTH = 30;

// Camada 0: 30 -> 20
const float RL_W0[600] RL_MEM = {
  -0.012726f, -0.146219f, -0.162446f, 0.056034f, 0.060455f, -0.022472f, 0.112575f, 0.190398f,
  0.128282f, -0.188301f, -0.149086f, -0.304594f, -0.633130f, -0.322184f, -0.067891f, -0.445647f,
  -0.126489f, 0.191149f, -0.036737f, 0.136408f, -0.032902f, 0.112179f, 0.002513f, 0.105547f,
  0.325573f, -0.233245f, -0.227556f, 0.088816f, -0.102677f, 0.293798f, 0.071377f, 0.098424f,
  0.169117f, 0.041606f, 0.051173f, 0.135518f, 0.165996f, 0.094248f, 0.184642f, -0.344593f,
  0.255590f, -0.106618f, -0.401567f, -0.495138f, -0.530943f, 0.784140f, 0.466992f, -0.390261f,
  -0.260803f, 0.353686f, -0.299204f, -0.208926f, -0.120154f, -0.411423f, -0.143179f, 0.520262f,
  -0.850838f, 0.340419f, -0.271459f, -0.221013f, 0.000162f, 0.069002f, 0.016336f, -0.059921f,
  -0.014975f, -0.041276f, -0.001986f, 0.136332f, -0.098333f, -0.231197f, 0.019350f, 0.485870f,
  0.554489f, 0.206708f, -0.008552f, 0.334132f, 0.017275f, 0.150891f, -0.164232f, 0.011963f,
  -0.002316f, -0.165663f, -0.207249f, 0.230643f, -0.277375f, 0.059420f, 0.364470f, -0.309525f,
  -0.093613f, -0.355931f, -0.197617f, 0.023362f, 0.141269f, 0.049332f, -0.121670f, -0.000239f,
  0.237458f, 0.098976f, 0.180282f, -0.051077f, 0.168910f, -0.395139f, -0.400882f, 0.199193f,
  -0.001410f, -0.802548f, -0.159011f, -0.177744f, 0.161501f, -0.035014f, -0.150578f, 0.187209f,
  -0.007079f, 0.057212f, -0.025886f, -0.518250f, -0.039451f, -0.186901f, -0.067244f, 0.007704f,
  -0.070134f, -0.180989f, -0.003288f, 0.273854f, -0.060716f, -0.123545f, -0.079329f, -0.107219f,
  -0.034847f, -0.112211f, 0.036353f, 0.155071f, 0.379224f, 0.421392f, -0.046464f, -0.491336f,
  -0.319884f, 0.163133f, 0.291479f, -0.124248f, 0.265451f, 0.176632f, 0.060314f, -0.114849f,
  -0.075977f, -0.912762f, 0.126721f, -0.330890f, -0.143209f, 0.054037f, 0.020518f, 0.015965f,
  -0.060673f, -0.137412f, 0.011103f, 0.136721f, -0.037927f, -0.044546f, -0.044535f, 0.027449f,
  -0.133296f, 0.386050f, 0.694364f, 0.507406f, -0.008686f, -0.066962f, 0.394655f, 0.092509f,
  -0.124407f, -0.234874f, -0.119752f, -0.209321f, -0.148529f, -0.170991f, -0.218160f, 0.074625f,
  -0.318344f, -0.175917f, -0.073233f, -0.137115f, 0.159074f, -0.016451f, 0.033551f, 0.032865f,
  0.062540f, 0.157508f, 0.068990f, 0.162466f, -0.435204f, 0.430612f, 0.156811f, -0.077271f,
  1.496228f, -0.244761f, 0.324286f, 0.611884f, -0.072668f, 0.917107f, -0.345491f, 0.015923f,
  0.475405f, -0.127683f, -0.198789f, 0.036337f, -0.244043f, 0.797151f, 0.029548f, -0.036251f,
  0.037722f, -0.634551f, 0.037076f, 0.074260f, 0.206187f, -0.039053f, -0.008302f, -0.257127f,
  -0.252137f, 0.282205f, -0.104325f, -0.049096f, 0.013511f, -0.012411f, 0.501949f, -0.053445f,
  -0.177961f, -0.238560f, 0.029333f, 0.124967f, -0.308405f, -0.233709f, 0.047662f, -0.143082f,
  -0.178180f, -0.199795f, -0.078771f, 1.017677f, 0.053464f, 0.107040f, -0.088091f, -0.241871f,
  -0.181609f, -0.126977f, -0.028382f, -0.182806f, -0.011815f, -0.172188f, -0.010440f, 0.027272f,
  0.245713f, -0.100033f, -0.123280f, -0.055625f, 0.989188f, 0.050437f, -0.290758f, -0.314600f,
  -0.332385f, 0.211800f, -0.119795f, -0.040610f, 0.007760f, -0.426383f, -0.089136f, -0.040960f,
  -0.300749f, 0.391059f, -0.570783f, -0.248222f, 0.045978f, -0.313085f, 0.204236f, -0.087303f,
  0.077381f, -0.058759f, 0.106434f, 0.039396f, -0.031800f, 0.149661f, -0.260138f, 0.087157f,
  -0.108493f, -0.029927f, -0.839199f, 0.143985f, -0.005841f, 0.452993f, 0.242892f, -0.202469f,
  0.217698f, 0.256987f, -0.060210f, 0.035861f, 0.402811f, 0.065167f, 0.063775f, 0.118951f,
  0.152319f, 0.055512f, -0.036537f, 0.301700f, -0.159063f, 0.041913f, 0.017574f, -0.185087f,
  0.040463f, -0.132254f, -0.131441f, 0.029991f, 0.570986f, -0.154418f, 0.125319f, 0.121030f,
  -0.852961f, -0.838559f, -0.349815f, 0.814986f, 0.023378f, -0.176309f, -0.473096f, -0.054803f,
  -0.019465f, -0.607716f, 0.220329f, 0.240766f, -0.117622f, -1.354310f, -0.437388f, 0.219876f,
  -0.068233f, -0.186079f, 0.020652f, -0.054120f, -0.111182f, -0.093428f, -0.056792f, 0.026315f,
  -0.052099f, -0.183578f, 0.083306f, -0.119991f, -0.039357f, 0.594993f, 0.317066f, 0.154848f,
  -0.319884f, 0.646710f, 0.195804f, 0.042818f, -0.348045f, 0.243637f, 0.138199f, -0.117031f,
  -0.070092f, 0.029367f, 0.072582f, 0.861750f, -0.157554f, 0.510104f, 0.187412f, -0.037335f,
  -0.099790f, 0.092549f, 0.033987f, 0.073160f, -0.131805f, 0.060697f, -0.421384f, -0.188425f,
  0.096232f, 0.081303f, 0.101389f, 0.530753f, -0.139791f, 0.374246f, -0.139788f, -0.222974f,
  0.100882f, -0.048451f, 0.220058f, -0.055451f, -0.215972f, -0.068998f, -0.193721f, 0.002332f,
  -0.205018f, -0.148915f, -0.224825f, -0.183114f, -0.011765f, 0.151770f, -0.131883f, -0.026550f,
  -0.010795f, 0.099017f, -0.037825f, 0.134479f, 0.091336f, 0.034148f, 0.259484f, -0.316934f,
  -0.087494f, 0.260033f, -0.118305f, -0.375095f, -0.722998f, 1.520582f, 0.465294f, 0.001727f,
  -0.461096f, -0.107204f, -0.048806f, -0.059263f, 0.178660f, 0.099942f, -0.047033f, 0.905890f,
  -0.579255f, 0.341289f, 0.066945f, -0.363395f, 0.115057f, -0.105685f, -0.261790f, -0.146479f,
  -0.045814f, -0.294724f, -0.119515f, -0.066485f, 0.039215f, 0.082084f, -0.002155f, 0.289829f,
  0.221434f, 0.330592f, 0.059527f, 0.230187f, 0.363338f, 0.080758f, 0.218246f, -0.105663f,
  -0.081148f, -0.104658f, -0.200461f, -0.019827f, -0.076037f, 0.216208f, 0.021100f, -0.027445f,
  0.295933f, -0.354858f, 0.180035f, 0.060688f, -0.163022f, 0.242344f, -0.178001f, 0.026898f,
  -0.011659f, 0.127436f, -0.130141f, 0.145363f, -0.108707f, -0.600392f, -0.823744f, -0.247272f,
  0.430699f, -0.137141f, -0.161407f, -0.321404f, 0.060073f, -0.239651f, -0.085910f, 0.148364f,
  -0.071069f, 0.308945f, 0.026852f, 0.691651f, 0.170876f, 0.493118f, -0.051948f, 0.245833f,
  0.226654f, 0.019468f, 0.038405f, 0.126645f, -0.086275f, -0.162183f, 0.164200f, -0.039029f,
  -0.100804f, -0.015937f, 0.033488f, 0.118924f, -0.615681f, -0.237823f, 0.024633f, -0.098286f,
  0.421805f, -0.164487f, -0.159525f, 0.299425f, -0.006469f, 0.264037f, 0.408317f, 0.131857f,
  0.074799f, 0.394346f, -0.411844f, 0.370959f, 0.129613f, 0.076330f, -0.153215f, -0.147844f,
  0.030919f, -0.033123f, 0.026660f, 0.158593f, 0.071290f, 0.031036f, 0.052963f, -0.004056f,
  0.115460f, 0.271237f, 0.438893f, 0.385423f, -0.186977f, -0.417524f, -0.051819f, 0.268540f,
  0.173161f, 0.030919f, -0.218917f, -0.071696f, -0.033625f, -0.284745f, -0.422133f, -0.631229f,
  0.154070f, -0.025397f, -0.096878f, -0.092340f, 0.076959f, 0.248468f, -0.035642f, -0.130672f,
  -0.060002f, -0.121035f, 0.124425f, 0.052912f, -0.200772f, 0.200942f, 0.140509f, -0.013698f,
  0.137639f, 0.795476f, 0.292562f, -0.642231f, -0.124331f, 0.146894f, 0.208797f, -0.065412f,
  -0.072262f, 0.164262f, 0.009195f, -0.049356f, -0.053372f, -0.050911f, -0.022618f, 0.025222f,
  -0.206865f, 0.074648f, 0.161511f, 0.208800f, 0.112010f, 0.108181f, 0.029465f, 0.044757f,
  0.074100f, -0.041015f, 0.029831f, -0.144699f, 0.017109f, -0.466835f, 0.679539f, -0.289602f,
  -0.635540f, -0.476463f, -0.464936f, 0.441831f, -0.030351f, 0.041112f, 0.077803f, 0.078572f,
  0.048651f, 0.160127f, 0.077863f, -1.037256f, 0.219961f, -0.353969f, 0.220038f, 0.107265f
};
const float RL_B0[20] RL_MEM = {
  -0.002387f, 0.027283f, 0.038895f, 0.005231f, 0.006712f, -0.035250f, 0.062483f, -0.045962f,
  0.024243f, 0.008636f, -0.025652f, -0.072376f, -0.032824f, 0.017270f, -0.063242f, -0.030105f,
  0.064386f, 0.096586f, 0.067465f, 0.082805f
};

// Camada 1: 20 -> 12
const float RL_W1[240] RL_MEM = {
  -0.726323f, -0.378589f, 0.796512f, -0.484082f, 0.252386f, 0.675893f, -0.382450f, -0.023299f,
  -0.045465f, -0.097007f, 0.206455f, 0.180691f, 0.020035f, -0.447979f, 0.326051f, -0.773249f,
  -0.523070f, 0.351361f, 0.020644f, 0.032987f, -0.305945f, 1.075595f, -0.044183f, -0.454862f,
  -1.462191f, 0.294209f, 0.610834f, 0.231296f, 0.404102f, 0.360664f, -0.225284f, 0.704544f,
  -0.132669f, 1.531647f, 0.057897f, 0.365060f, 0.570963f, -0.977125f, -0.755580f, -0.598346f,
  0.607465f, 0.552942f, -0.164524f, 0.141829f, -0.774448f, -0.401083f, 0.582930f, 0.177257f,
  0.024437f, 0.250562f, -0.191545f, 0.389033f, -0.672830f, 0.854380f, -0.224137f, 0.694799f,
  0.408990f, -0.640902f, -0.140538f, -0.451871f, -0.338288f, 0.009810f, -0.036850f, -0.432543f,
  -0.040924f, 0.537083f, -0.216553f, -0.312381f, 0.146188f, -0.241864f, -0.202446f, 0.154054f,
  0.151701f, 0.090322f, 0.116809f, 0.210131f, 0.009052f, -0.045572f, 0.380158f, -0.758295f,
  -0.404945f, 0.176931f, -0.046524f, -0.193143f, -0.259988f, 0.551190f, 0.195896f, 0.446449f,
  0.146589f, -0.090689f, -0.422701f, 0.405148f, 0.386954f, 0.351038f, 0.205071f, 0.053671f,
  -0.331837f, 0.282187f, 0.390231f, -0.772883f, 0.113278f, 0.020597f, 0.176709f, 0.271991f,
  0.080121f, 0.673757f, 0.201720f, 0.187964f, 0.778491f, -0.768138f, -0.254356f, -0.159726f,
  0.040991f, 0.590549f, 0.138487f, -0.344368f, -0.234629f, 0.407005f, 0.184223f, -0.405220f,
  -0.232350f, 0.220305f, -0.021719f, 0.302786f, 0.154710f, 0.990739f, -0.152599f, 0.428055f,
  0.549509f, -0.614965f, -0.325473f, 0.211582f, -0.077027f, 0.287654f, 0.128746f, -0.133798f,
  -0.133044f, 0.063035f, 0.453098f, -0.117525f, 0.616187f, 0.741010f, -0.289195f, 0.615234f,
  -0.107069f, -0.706213f, 0.004198f, -0.546713f, -0.347369f, 0.500296f, -0.102592f, -0.332266f,
  0.415017f, 0.277994f, -0.384811f, 0.153539f, 0.840572f, -0.234785f, 0.189122f, -0.025952f,
  0.158414f, 0.276485f, -0.250538f, 0.310589f, -0.608012f, -0.494756f, 0.259049f, -0.250617f,
  -0.230231f, 0.135236f, 0.328049f, -0.000063f, -0.353014f, -0.339712f, -0.186220f, -0.016720f,
  0.117707f, -0.032194f, -0.290287f, 0.183010f, -0.133980f, -0.352819f, 0.454968f, -0.206227f,
  -0.014812f, 0.228218f, -0.740892f, -0.023651f, 0.397225f, -0.045146f, -0.210931f, 0.017258f,
  0.164708f, -0.179185f, -0.061170f, 0.002736f, -0.342537f, 0.275342f, 0.195515f, 0.292227f,
  -0.006992f, 0.057962f, -0.176850f, -0.050104f, -0.308016f, -0.185241f, 0.899619f, 0.270902f,
  0.152552f, 0.156708f, -0.083729f, -0.417887f, -0.917236f, 0.229897f, -0.282806f, 0.016243f,
  -0.007526f, -0.162403f, -0.276486f, 0.074059f, -0.021004f, -0.718540f, 0.024806f, 0.432246f,
  0.480560f, -0.341130f, -0.599699f, -0.522105f, -0.785270f, 0.342396f, 0.968737f, -1.150821f,
  -0.103636f, -0.745780f, -0.422796f, 0.010235f, -0.425493f, 0.570178f, 0.171783f, 0.732339f
};
const float RL_B1[12] RL_MEM = {
  -0.135025f, 0.144765f, 0.038822f, -0.058100f, -0.029752f, -0.042232f, 0.012382f, 0.092540f,
  -0.019195f, -0.032733f, 0.050793f, 0.102486f
};

// Camada 2: 12 -> 2
const float RL_W2[24] RL_MEM = {
  -0.871187f, 0.723077f, 0.876724f, -0.335523f, -0.020838f, -0.025096f, -0.178580f, 0.624190f,
  0.412614f, -1.023615f, 1.052401f, -0.486572f, 0.221178f, -0.642901f, -0.384972f, -0.773492f,
  -1.189355f, -0.730698f, -0.774107f, 0.285159f, 0.475757f, -0.224399f, 0.240085f, 1.028808f
};
const float RL_B2[2] RL_MEM = {
  0.221096f, 0.248890f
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
  static float bufA[30];
  static float bufB[30];
  for (int i = 0; i < 30; i++) bufA[i] = obs[i];
  rlForwardLayer(bufA, bufB, RL_W0, RL_B0, 30, 20);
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
float usHist[30];  // 10 leituras x 3 ultrassons (E, C, D), mais nova primeiro
bool primeiraVolta = true;  // como no treino: a leitura inicial nao entra na memoria
float yawF1 = 0.0f;  // giro acumulado que esquece em ~1 s (estimado pelos comandos)
float yawF3 = 0.0f;  // giro acumulado que esquece em ~3 s
float usEma[3];      // media lenta (~0,5 s) dos 3 ultrassons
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
  for (int h = 0; h < 30; h++) usHist[h] = 0.0f;
  for (int h = 0; h < 3; h++) usEma[h] = 0.0f;
}

void loop() {
  unsigned long t0 = millis();
  float obs[30];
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
  obs[8] = prevUL;
  obs[9] = prevUR;
  obs[10] = lastErr;
  int idx = 11;
  float usE = lerProxCm(TRIG_US, ECHO_E);
  float usC = lerProxCm(TRIG_US, ECHO_C);
  float usD = lerProxCm(TRIG_US, ECHO_D);
  if (!primeiraVolta) {
    for (int h = 29; h > 2; h--) usHist[h] = usHist[h - 3];  // empurra o historico uma volta para tras
    usHist[0] = usE; usHist[1] = usC; usHist[2] = usD;
  }
  obs[idx++] = usE;
  obs[idx++] = usC;
  obs[idx++] = usD;
  obs[idx++] = constrain((0.80f * (prevUR - prevUL)) * (0.90f / 0.153f) / 6.283185f, -1.0f, 1.0f);
  obs[idx++] = usE - usD;
  // memoria temporal: as mesmas leituras 3, 6 e 9 voltas atras (75/150/225 ms com LOOP_MS = 25)
  obs[idx++] = usHist[9];  obs[idx++] = usHist[10]; obs[idx++] = usHist[11];
  obs[idx++] = usHist[18]; obs[idx++] = usHist[19]; obs[idx++] = usHist[20];
  obs[idx++] = usHist[27]; obs[idx++] = usHist[28]; obs[idx++] = usHist[29];
  // memoria longa: quanto o robo girou no ultimo ~1 s e ~3 s e a media lenta dos ultrassons
  float dtS = LOOP_MS * 0.001f;
  float omegaEst = (0.80f * (prevUR - prevUL)) * (0.90f / 0.153f);
  yawF1 = yawF1 * (1.0f - dtS / 1.0f) + omegaEst * dtS;
  yawF3 = yawF3 * (1.0f - dtS / 3.0f) + omegaEst * dtS;
  if (!primeiraVolta) {
    usEma[0] = usEma[0] + (dtS / 0.5f) * (usE - usEma[0]);
    usEma[1] = usEma[1] + (dtS / 0.5f) * (usC - usEma[1]);
    usEma[2] = usEma[2] + (dtS / 0.5f) * (usD - usEma[2]);
  }
  obs[idx++] = constrain(yawF1 / 3.141593f, -1.0f, 1.0f);
  obs[idx++] = constrain(yawF3 / 3.141593f, -1.0f, 1.0f);
  obs[idx++] = usEma[0]; obs[idx++] = usEma[1]; obs[idx++] = usEma[2];
  primeiraVolta = false;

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
  RESUMO DE SENSORES E PINAGEM (SLALOM · ARDUINO)
================================================================================
  SENSORES IR (barra frontal, esquerda -> direita):
    S1..S8           : A0..A7

  ULTRASSOM 3x (HC-SR04): TRIG D2 | ECHO_E D4 (+50°), ECHO_C D8 (0°), ECHO_D D12 (-50°)
  PONTE H L298N:
    Motor Esquerdo   : ENA = D3 (PWM) | IN1 = D5 | IN2 = D6
    Motor Direito    : ENB = D11 (PWM)| IN3 = D9 | IN4 = D10
================================================================================
*/
