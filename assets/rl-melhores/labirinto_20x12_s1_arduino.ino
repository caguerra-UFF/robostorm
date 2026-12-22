/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : LABIRINTO
  Plataforma : ARDUINO
  Arquitetura: 30 -> 20 -> 12 -> 2 (tanh)
  Desafios   : curva90, labirinto, beco, gargalo
  Sensores+  : ultrassom
  Parametros : 898 floats (~3592 bytes Flash | ~240 bytes SRAM buffers)
  Melhor ret.: 151.34 | Passos treino: 60030976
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
  0.006841f, -0.123320f, -0.125805f, 0.053518f, 0.088023f, 0.006551f, 0.133505f, 0.232755f,
  0.148610f, -0.150233f, -0.143373f, -0.330980f, -0.567323f, -0.385164f, -0.134393f, -0.386341f,
  -0.098093f, 0.348311f, -0.134278f, 0.118183f, 0.034342f, 0.026597f, -0.046401f, 0.163039f,
  0.219782f, -0.169587f, -0.403394f, 0.079579f, -0.034038f, 0.198003f, 0.108755f, 0.137673f,
  0.210744f, 0.059143f, 0.090926f, 0.165620f, 0.171511f, 0.127114f, 0.109167f, -0.331219f,
  0.254183f, 0.238630f, -0.743915f, -0.019425f, -0.497543f, 0.646937f, 0.459169f, -0.565359f,
  0.144997f, 0.223647f, -0.285924f, 0.103413f, -0.132903f, -0.303793f, 0.105199f, 0.286688f,
  -0.355201f, 0.337734f, -0.112323f, 0.137486f, 0.057225f, 0.120358f, 0.082152f, 0.007107f,
  0.018716f, 0.016528f, 0.039179f, 0.192052f, -0.101298f, -0.127178f, 0.018519f, 0.616824f,
  0.151894f, 0.708546f, 0.052843f, -0.019280f, 0.070113f, -0.256067f, 0.006470f, -0.080215f,
  -0.386691f, -0.061781f, -0.409222f, -0.047927f, -0.236842f, 0.047030f, 0.065290f, -0.181730f,
  -0.399454f, -0.345560f, -0.163728f, 0.057893f, 0.173937f, 0.061011f, -0.090989f, 0.026449f,
  0.266710f, 0.117928f, 0.178710f, -0.019930f, 0.159342f, -0.066696f, -0.450722f, 0.254119f,
  -0.035020f, -0.342338f, 0.066110f, -0.295324f, 0.248013f, 0.060656f, -0.214646f, 0.092524f,
  0.046590f, 0.102011f, -0.257737f, -0.470709f, -0.054985f, -0.163554f, 0.018710f, 0.032981f,
  -0.095360f, -0.229360f, -0.050799f, 0.256241f, -0.082698f, -0.154868f, -0.097676f, -0.138333f,
  -0.065983f, -0.085485f, 0.042196f, 0.049436f, 0.419721f, 0.424169f, 0.030740f, -0.795271f,
  -0.354965f, 0.192217f, 0.375606f, -0.162832f, 0.285096f, 0.134316f, 0.140831f, -0.082839f,
  -0.171398f, -0.819909f, 0.102872f, -0.162545f, -0.103758f, 0.022108f, 0.052688f, 0.024280f,
  -0.053942f, -0.097074f, 0.030167f, 0.159774f, -0.030300f, -0.024680f, -0.020171f, -0.076783f,
  -0.146755f, 0.316599f, 0.707114f, 0.624626f, -0.042136f, -0.435887f, 0.215938f, 0.099455f,
  0.032165f, -0.268277f, -0.164949f, -0.175512f, -0.207353f, -0.240270f, -0.221176f, -0.365904f,
  -0.224178f, -0.261130f, -0.110638f, -0.067586f, 0.032694f, -0.168524f, -0.084701f, -0.099881f,
  -0.051118f, 0.013731f, -0.060398f, 0.043117f, -0.161687f, 0.183756f, 0.164631f, 0.048858f,
  0.521796f, -0.072300f, -0.078771f, 0.458273f, -0.238616f, 0.360043f, -0.397330f, -0.031805f,
  0.219897f, -0.040385f, -0.197382f, 0.013813f, -0.041302f, 0.358605f, -0.219615f, 0.057079f,
  0.051161f, -0.375963f, 0.097437f, 0.110152f, 0.255934f, 0.016552f, 0.046780f, -0.197283f,
  -0.209642f, 0.364143f, -0.107437f, 0.028212f, 0.001237f, 0.249864f, 0.473388f, -0.190939f,
  -0.053421f, 0.545819f, 0.197533f, 0.189621f, -0.264721f, -0.122079f, 0.089986f, 0.058054f,
  -0.232121f, -0.226698f, 0.097860f, 0.922395f, 0.098919f, -0.015257f, -0.162071f, -0.218025f,
  -0.158560f, -0.151708f, -0.000725f, -0.161656f, -0.006910f, -0.160405f, 0.004396f, 0.041053f,
  0.207308f, -0.015354f, -0.141646f, 0.489436f, 0.801124f, 0.031988f, -0.113285f, 0.658366f,
  -0.078430f, 0.209224f, 0.075255f, 0.244811f, 0.111983f, -0.288348f, 0.192308f, 0.154798f,
  -0.188774f, 0.203413f, -0.147304f, -0.003100f, 0.135576f, -0.090658f, 0.235857f, -0.043565f,
  0.143182f, -0.027685f, 0.167458f, 0.091461f, 0.001517f, 0.192874f, -0.153822f, 0.112863f,
  -0.103611f, -0.073064f, -1.080259f, 0.304008f, -0.053159f, 0.202438f, 0.319027f, -0.483571f,
  0.306434f, 0.242574f, -0.211335f, 0.109871f, 0.396383f, -0.007938f, 0.013710f, 0.153828f,
  0.032325f, 0.025527f, -0.106548f, 0.317774f, -0.130094f, 0.083096f, 0.056290f, -0.151811f,
  0.043780f, -0.122870f, -0.083209f, 0.053967f, 0.413202f, -0.540543f, 0.114899f, -0.054181f,
  -0.967671f, -0.299392f, -0.585016f, 0.134630f, -0.120662f, -0.352276f, -0.232971f, -0.203808f,
  -0.198258f, -0.693774f, 0.067107f, 0.046933f, -0.444474f, -1.211964f, -0.388336f, 0.044057f,
  -0.232194f, -0.206544f, -0.040571f, -0.124143f, -0.172240f, -0.151243f, -0.105928f, -0.044274f,
  -0.118464f, -0.239644f, -0.013341f, 0.014985f, -0.046998f, 0.633508f, 0.172558f, 0.155550f,
  -0.120358f, 0.845680f, 0.124566f, -0.070697f, -0.312672f, 0.166978f, 0.098951f, -0.003534f,
  -0.207940f, -0.037897f, 0.161677f, 0.606664f, -0.113590f, 0.363877f, 0.043346f, -0.081315f,
  -0.140741f, 0.072380f, 0.007167f, 0.047376f, -0.160049f, 0.011928f, -0.449415f, -0.227748f,
  0.213348f, 0.132349f, 0.101291f, 0.407634f, -0.313587f, 0.365893f, -0.169489f, -0.289526f,
  0.024505f, -0.105351f, 0.327413f, -0.001271f, -0.255701f, -0.045261f, -0.087081f, 0.100376f,
  -0.263198f, -0.246694f, -0.233597f, -0.061149f, -0.006591f, 0.140608f, -0.166247f, -0.076384f,
  -0.044903f, 0.030409f, -0.073966f, 0.087045f, 0.062172f, -0.002220f, 0.045820f, -0.163573f,
  -0.067988f, 0.263576f, 0.031491f, -0.314722f, -0.388170f, 1.636070f, 0.371009f, 0.160986f,
  -0.458274f, -0.089240f, 0.160854f, 0.070948f, 0.262163f, 0.306277f, 0.091286f, 0.630752f,
  -0.511853f, 0.316828f, 0.191285f, -0.250697f, 0.160345f, -0.079389f, -0.216878f, -0.081461f,
  0.010960f, -0.238776f, -0.067751f, -0.022382f, 0.172451f, 0.003443f, 0.005569f, 0.410278f,
  0.366601f, 0.305557f, -0.059307f, 0.403564f, 0.278726f, 0.154413f, 0.315774f, -0.088912f,
  -0.109392f, -0.099645f, -0.182934f, -0.097932f, -0.052562f, 0.034456f, 0.246124f, -0.021616f,
  0.236546f, -0.294720f, 0.157482f, 0.051333f, -0.166874f, 0.207029f, -0.186020f, 0.023743f,
  -0.018265f, 0.106094f, -0.179314f, 0.239000f, -0.103283f, 0.081402f, -0.818331f, -0.197856f,
  0.530110f, 0.586667f, -0.026924f, -0.597166f, -0.142319f, -0.319817f, -0.443316f, -0.153288f,
  -0.320640f, -0.014581f, -0.188881f, 1.137931f, 0.074801f, 0.252286f, -0.162380f, 0.105527f,
  0.182229f, -0.022512f, 0.008622f, 0.063358f, -0.117898f, -0.195259f, 0.125415f, -0.079512f,
  0.131631f, -0.181896f, 0.034958f, 0.460300f, -0.261142f, -0.600691f, -0.359626f, 1.505531f,
  0.449469f, -0.089585f, -0.612541f, 0.212052f, -0.121695f, -0.030168f, 0.298920f, -0.145127f,
  -0.249358f, -0.000832f, -0.401700f, 0.056247f, -0.007303f, -0.203331f, -0.242733f, -0.245419f,
  -0.068557f, -0.099373f, -0.057754f, 0.092544f, -0.007878f, -0.038830f, 0.122461f, 0.023591f,
  0.112321f, 0.228301f, 0.104833f, 0.455362f, -0.223987f, -0.551412f, -0.077628f, 0.114800f,
  0.261668f, -0.025964f, -0.351976f, -0.026611f, -0.026695f, -0.289113f, -0.383648f, -0.369395f,
  0.453748f, 0.012891f, -0.112795f, 0.020779f, 0.062407f, 0.238133f, -0.087151f, -0.149727f,
  -0.101508f, -0.167887f, 0.087626f, 0.032639f, -0.116024f, 0.262602f, 0.147450f, -0.052762f,
  -0.030313f, 0.596977f, 0.446033f, -0.734519f, -0.156503f, 0.082521f, 0.491653f, 0.110272f,
  -0.214258f, 0.280955f, 0.260023f, -0.110614f, 0.074652f, -0.146668f, 0.127124f, 0.124433f,
  -0.155076f, 0.214292f, 0.164883f, 0.223454f, 0.115872f, 0.100696f, 0.029505f, 0.045679f,
  0.089106f, -0.030235f, -0.082747f, -0.132939f, 0.015301f, -0.432158f, 0.352571f, -0.196120f,
  -0.498375f, -0.485139f, -0.351794f, 0.409604f, -0.024905f, 0.070032f, 0.005085f, 0.047525f,
  0.080521f, 0.219145f, -0.029453f, -0.711450f, 0.265114f, -0.223411f, 0.229529f, 0.143282f
};
const float RL_B0[20] RL_MEM = {
  0.005922f, 0.091497f, 0.100146f, 0.032560f, -0.023271f, -0.003450f, -0.078069f, 0.015882f,
  0.032410f, 0.068625f, -0.017946f, -0.111897f, -0.064254f, -0.008917f, 0.016571f, -0.043400f,
  0.001325f, -0.008092f, 0.018434f, 0.102071f
};

// Camada 1: 20 -> 12
const float RL_W1[240] RL_MEM = {
  -0.122848f, -0.931736f, 0.419496f, 0.102311f, 1.087880f, 0.730577f, -0.187653f, -0.504779f,
  -0.404273f, -0.105550f, 0.346605f, -0.880859f, 0.263850f, -1.519193f, -0.057648f, -0.501047f,
  -1.217579f, 0.444918f, 0.791888f, 0.203013f, -0.113507f, 0.915987f, -0.037193f, -0.116706f,
  -1.151785f, -0.204165f, 0.204106f, 0.165502f, 0.308464f, 0.494067f, -0.109687f, 0.955374f,
  -0.120481f, 1.469931f, 0.226779f, 0.288009f, 1.127689f, -0.759611f, -1.010941f, -0.451848f,
  0.713284f, 0.383331f, 0.053476f, 0.072078f, -1.122817f, -0.569806f, -0.009573f, 0.295593f,
  -0.430989f, 0.362737f, -0.214279f, 0.513448f, -0.599851f, 0.707311f, -0.462699f, 0.711938f,
  0.449980f, -0.524749f, -0.355994f, -0.372446f, -0.051434f, -0.076244f, -0.474818f, -0.732923f,
  0.125586f, 0.775040f, 0.735788f, -0.370479f, 0.385840f, -1.056809f, -0.160519f, -0.114017f,
  0.018956f, 0.205048f, 0.036859f, 0.119727f, -0.031437f, -0.033263f, 0.207332f, -0.251539f,
  -0.381279f, 0.085530f, 0.513903f, -0.284025f, -0.124053f, 0.062790f, -0.002063f, 0.131764f,
  -0.231669f, -0.006282f, -0.334025f, 0.629009f, 0.289320f, 0.293126f, 0.288469f, 0.342817f,
  -0.350466f, 0.266350f, 0.241781f, -0.771585f, 0.007617f, 0.098736f, 0.761832f, 0.157866f,
  0.233463f, 0.882315f, 0.200574f, -0.271614f, 0.337871f, -0.694171f, -0.141061f, -0.236055f,
  0.332947f, 0.498528f, 0.277611f, -0.385822f, -0.249887f, 0.412513f, 0.131181f, -0.385667f,
  -0.667867f, 0.501356f, 1.166062f, 0.168962f, 0.170919f, 1.048342f, -0.047502f, 0.189649f,
  0.198076f, -0.456574f, -0.146934f, 0.202393f, 0.098592f, 0.150589f, 0.439356f, 0.260220f,
  -0.198664f, 0.311517f, 0.220738f, -0.413053f, 0.316474f, 0.749054f, 0.538981f, 0.693515f,
  -0.335182f, -0.526783f, -0.770061f, -0.200473f, -0.767213f, 1.168943f, -0.246427f, -0.218444f,
  0.066716f, 0.030222f, -0.484132f, 0.033270f, 0.432318f, -0.183214f, 0.286428f, -0.084798f,
  0.223285f, 0.052889f, -0.418370f, 0.458816f, -0.618392f, -0.522484f, -0.369551f, -0.181881f,
  -0.351612f, 0.529568f, 0.169690f, 0.107807f, -0.371232f, -0.450656f, -0.315786f, -0.064739f,
  0.128410f, -0.053827f, -0.052061f, 0.145079f, -0.190441f, -0.030129f, 0.677529f, -0.248853f,
  -0.119277f, 0.352180f, 0.051596f, -0.052458f, 0.600187f, -0.375676f, -0.234574f, 0.225242f,
  0.179788f, 0.215859f, 0.055403f, 0.199618f, -0.205311f, 0.112109f, 0.082700f, -0.148192f,
  0.020330f, -0.385643f, -0.528544f, -0.123475f, -0.359775f, -0.183811f, 0.096152f, 0.558592f,
  0.112016f, 0.286978f, -0.187027f, -0.310091f, -0.867848f, 0.073397f, -0.279324f, 0.104116f,
  0.063211f, -0.567700f, -0.216683f, -0.009801f, -0.060347f, -0.693503f, 0.240884f, 0.479258f,
  0.430827f, 0.034768f, -0.719886f, -0.442494f, -0.948738f, 0.535307f, 0.733862f, -1.399654f,
  0.053997f, -0.903339f, -0.319252f, 0.029900f, -0.940726f, 0.398316f, 0.673757f, 0.560408f
};
const float RL_B1[12] RL_MEM = {
  -0.096951f, 0.088612f, 0.126796f, -0.144348f, -0.102924f, -0.012744f, 0.012286f, 0.157686f,
  0.087265f, -0.106015f, 0.036745f, 0.146101f
};

// Camada 2: 12 -> 2
const float RL_W2[24] RL_MEM = {
  -0.579044f, 0.585932f, 0.846607f, -0.452304f, -0.333844f, -0.533063f, -0.957146f, 0.735218f,
  0.534145f, -0.446937f, 0.844140f, -0.437850f, 0.646902f, -0.553965f, -0.175563f, -0.655362f,
  -0.941115f, -0.837550f, -1.046269f, 0.527817f, 0.654773f, -0.792262f, 0.348431f, 0.906399f
};
const float RL_B2[2] RL_MEM = {
  0.288898f, 0.321985f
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
  RESUMO DE SENSORES E PINAGEM (LABIRINTO · ARDUINO)
================================================================================
  SENSORES IR (barra frontal, esquerda -> direita):
    S1..S8           : A0..A7

  ULTRASSOM 3x (HC-SR04): TRIG D2 | ECHO_E D4 (+50°), ECHO_C D8 (0°), ECHO_D D12 (-50°)
  PONTE H L298N:
    Motor Esquerdo   : ENA = D3 (PWM) | IN1 = D5 | IN2 = D6
    Motor Direito    : ENB = D11 (PWM)| IN3 = D9 | IN4 = D10
================================================================================
*/
