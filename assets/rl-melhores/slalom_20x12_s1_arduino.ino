/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : SLALOM
  Plataforma : ARDUINO
  Arquitetura: 30 -> 20 -> 12 -> 2 (tanh)
  Desafios   : obst, gargalo
  Sensores+  : ultrassom
  Parametros : 898 floats (~3592 bytes Flash | ~240 bytes SRAM buffers)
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
  -0.010222f, -0.154266f, -0.157681f, 0.042645f, 0.059225f, -0.018205f, 0.107145f, 0.209227f,
  0.108764f, -0.153753f, -0.143373f, -0.307471f, -0.625966f, -0.326020f, -0.057660f, -0.429449f,
  -0.143353f, 0.263090f, -0.046630f, 0.133467f, -0.033873f, 0.122751f, -0.017713f, 0.125557f,
  0.378164f, -0.218404f, -0.203648f, 0.088633f, -0.096383f, 0.283583f, 0.082051f, 0.118186f,
  0.185176f, 0.049779f, 0.064272f, 0.142251f, 0.146125f, 0.097543f, 0.155625f, -0.290070f,
  0.254183f, -0.104272f, -0.397112f, -0.489978f, -0.487226f, 0.777547f, 0.516275f, -0.459611f,
  -0.286489f, 0.364103f, -0.345352f, -0.216195f, -0.134596f, -0.469233f, -0.155919f, 0.485297f,
  -0.775036f, 0.285499f, -0.266053f, -0.207522f, -0.003312f, 0.070239f, 0.030317f, -0.062172f,
  -0.036480f, -0.035788f, -0.013026f, 0.135044f, -0.088978f, -0.205453f, 0.018519f, 0.501234f,
  0.550766f, 0.204258f, -0.007270f, 0.330654f, 0.014117f, 0.198186f, -0.194074f, 0.016594f,
  -0.000451f, -0.174120f, -0.222878f, 0.262088f, -0.306316f, 0.051993f, 0.329816f, -0.295098f,
  -0.070370f, -0.347697f, -0.184767f, 0.028570f, 0.142913f, 0.043947f, -0.120383f, -0.001442f,
  0.237504f, 0.098448f, 0.152001f, -0.034918f, 0.159342f, -0.412786f, -0.408870f, 0.199273f,
  0.001153f, -0.785488f, -0.166257f, -0.238852f, 0.170545f, -0.048743f, -0.156265f, 0.187506f,
  -0.005208f, 0.066890f, -0.035108f, -0.497671f, -0.034992f, -0.175483f, -0.056837f, 0.021744f,
  -0.072131f, -0.209668f, -0.027265f, 0.262798f, -0.051430f, -0.124726f, -0.078615f, -0.112185f,
  -0.025197f, -0.101050f, 0.042196f, 0.162804f, 0.362959f, 0.418162f, -0.033178f, -0.493764f,
  -0.340968f, 0.182976f, 0.326228f, -0.146570f, 0.308286f, 0.176715f, 0.069427f, -0.106403f,
  -0.074948f, -0.844852f, 0.128154f, -0.303247f, -0.139540f, 0.042058f, 0.025216f, 0.009700f,
  -0.065338f, -0.132078f, 0.010332f, 0.138229f, -0.053972f, -0.048233f, -0.032850f, 0.035016f,
  -0.146755f, 0.395678f, 0.696324f, 0.500275f, -0.009497f, -0.071354f, 0.432291f, 0.106393f,
  -0.138716f, -0.218554f, -0.146886f, -0.215970f, -0.162398f, -0.219909f, -0.247365f, 0.074888f,
  -0.289253f, -0.158821f, -0.078074f, -0.132101f, 0.161062f, -0.026783f, 0.045583f, 0.034158f,
  0.074295f, 0.146611f, 0.064492f, 0.163191f, -0.384947f, 0.370512f, 0.164631f, -0.079809f,
  1.488727f, -0.244368f, 0.293986f, 0.607644f, -0.082732f, 1.082921f, -0.396905f, 0.026892f,
  0.530950f, -0.142992f, -0.205501f, 0.066080f, -0.277357f, 0.763062f, 0.027347f, -0.017670f,
  0.038126f, -0.591479f, 0.040447f, 0.063240f, 0.212575f, -0.027070f, -0.015761f, -0.263736f,
  -0.261500f, 0.306891f, -0.084651f, -0.049417f, 0.001237f, -0.000049f, 0.500473f, -0.063219f,
  -0.176777f, -0.232388f, 0.022864f, 0.157874f, -0.331994f, -0.256678f, 0.048295f, -0.137345f,
  -0.196158f, -0.236690f, -0.101407f, 0.962102f, 0.051646f, 0.107776f, -0.064776f, -0.244896f,
  -0.172995f, -0.155238f, -0.005782f, -0.176736f, -0.021949f, -0.173502f, -0.008681f, 0.027154f,
  0.204081f, -0.076374f, -0.141646f, -0.052918f, 0.979514f, 0.057191f, -0.280084f, -0.317567f,
  -0.357781f, 0.249023f, -0.156006f, -0.038082f, 0.011776f, -0.430442f, -0.096970f, -0.043070f,
  -0.338448f, 0.370957f, -0.521203f, -0.234423f, 0.019384f, -0.314510f, 0.197893f, -0.090258f,
  0.093410f, -0.055046f, 0.126942f, 0.048225f, -0.032415f, 0.152129f, -0.214697f, 0.068071f,
  -0.103611f, -0.041721f, -0.827005f, 0.140816f, 0.009141f, 0.441257f, 0.260665f, -0.252561f,
  0.238980f, 0.259243f, -0.074690f, 0.059257f, 0.427724f, 0.078903f, 0.066755f, 0.099947f,
  0.152059f, 0.044024f, -0.034728f, 0.294711f, -0.151786f, 0.052122f, 0.020817f, -0.183136f,
  0.027220f, -0.145885f, -0.113161f, 0.027282f, 0.472322f, -0.143320f, 0.114899f, 0.133049f,
  -0.865633f, -0.816282f, -0.332525f, 0.818554f, 0.028701f, -0.205452f, -0.522617f, -0.031825f,
  -0.009127f, -0.621645f, 0.242270f, 0.282392f, -0.127006f, -1.256701f, -0.418097f, 0.195502f,
  -0.067685f, -0.177167f, 0.012753f, -0.060634f, -0.108040f, -0.090124f, -0.051731f, 0.007297f,
  -0.060083f, -0.192084f, 0.075657f, -0.089474f, -0.046998f, 0.610846f, 0.299641f, 0.153154f,
  -0.300116f, 0.650825f, 0.222968f, 0.056045f, -0.379521f, 0.225971f, 0.135816f, -0.123378f,
  -0.083969f, 0.032240f, 0.092590f, 0.801495f, -0.150022f, 0.464953f, 0.186551f, -0.039792f,
  -0.104779f, 0.114334f, 0.054264f, 0.073130f, -0.116402f, 0.055319f, -0.414050f, -0.187947f,
  0.085182f, 0.067892f, 0.101291f, 0.543427f, -0.139884f, 0.383668f, -0.127619f, -0.204954f,
  0.110938f, -0.052562f, 0.235035f, -0.043103f, -0.252625f, -0.068734f, -0.202156f, 0.008481f,
  -0.245673f, -0.139111f, -0.205718f, -0.169255f, -0.013530f, 0.149192f, -0.126629f, -0.028396f,
  -0.002020f, 0.082276f, -0.037459f, 0.126477f, 0.101606f, 0.032771f, 0.221114f, -0.283284f,
  -0.067988f, 0.282257f, -0.109101f, -0.361220f, -0.687543f, 1.479842f, 0.496656f, -0.005879f,
  -0.516535f, -0.118014f, -0.051024f, -0.056062f, 0.193534f, 0.135441f, -0.044875f, 0.852699f,
  -0.539669f, 0.321210f, 0.053544f, -0.340032f, 0.102021f, -0.123402f, -0.260554f, -0.142411f,
  -0.039587f, -0.292376f, -0.116913f, -0.076786f, 0.040749f, 0.078552f, 0.005569f, 0.301847f,
  0.211410f, 0.320347f, 0.059436f, 0.239265f, 0.392281f, 0.113834f, 0.252819f, -0.102588f,
  -0.083969f, -0.106213f, -0.231731f, -0.018513f, -0.085196f, 0.211718f, 0.014644f, -0.010379f,
  0.273542f, -0.333585f, 0.179292f, 0.076051f, -0.153298f, 0.236448f, -0.174306f, 0.036369f,
  -0.014395f, 0.117574f, -0.122261f, 0.134683f, -0.103283f, -0.641186f, -0.819570f, -0.257087f,
  0.402543f, -0.132656f, -0.169083f, -0.362850f, 0.065741f, -0.233737f, -0.107345f, 0.148491f,
  -0.071990f, 0.385419f, 0.033994f, 0.650383f, 0.139839f, 0.477635f, -0.056928f, 0.225935f,
  0.230656f, 0.020383f, 0.041934f, 0.120543f, -0.080176f, -0.157017f, 0.163419f, -0.042879f,
  -0.081466f, -0.029033f, 0.034958f, 0.135976f, -0.611093f, -0.240016f, 0.028791f, -0.113901f,
  0.456599f, -0.200818f, -0.165599f, 0.292253f, -0.002588f, 0.281573f, 0.448203f, 0.165200f,
  0.077638f, 0.371935f, -0.384361f, 0.348160f, 0.122365f, 0.083847f, -0.161510f, -0.162603f,
  0.019172f, -0.033630f, 0.031663f, 0.178601f, 0.071081f, 0.047022f, 0.040970f, 0.011191f,
  0.112321f, 0.275540f, 0.432278f, 0.379923f, -0.171282f, -0.414508f, -0.042591f, 0.322884f,
  0.162184f, 0.036497f, -0.241078f, -0.073258f, -0.036708f, -0.322272f, -0.467736f, -0.593405f,
  0.151963f, -0.046407f, -0.076975f, -0.094760f, 0.083621f, 0.270695f, -0.047004f, -0.132418f,
  -0.077356f, -0.140777f, 0.111715f, 0.065717f, -0.163428f, 0.156874f, 0.147450f, -0.018726f,
  0.132246f, 0.797992f, 0.289904f, -0.631242f, -0.149031f, 0.170036f, 0.238536f, -0.075966f,
  -0.097801f, 0.163747f, 0.016417f, -0.085741f, -0.078971f, -0.057618f, -0.023439f, 0.020254f,
  -0.188140f, 0.065908f, 0.164465f, 0.205722f, 0.100169f, 0.094055f, 0.023324f, 0.043162f,
  0.080486f, -0.038245f, 0.022795f, -0.119983f, 0.015301f, -0.486240f, 0.657910f, -0.291910f,
  -0.594146f, -0.468580f, -0.522341f, 0.526872f, -0.025877f, 0.041077f, 0.061791f, 0.088542f,
  0.072989f, 0.185191f, 0.075768f, -0.979685f, 0.207044f, -0.320385f, 0.214457f, 0.100576f
};
const float RL_B0[20] RL_MEM = {
  -0.023015f, 0.069369f, 0.047402f, 0.001590f, 0.001457f, -0.021863f, 0.063749f, -0.039906f,
  0.021842f, 0.024634f, -0.047160f, -0.053496f, -0.023118f, 0.033675f, -0.032464f, -0.021695f,
  0.042394f, 0.077455f, 0.046895f, 0.089934f
};

// Camada 1: 20 -> 12
const float RL_W1[240] RL_MEM = {
  -0.716852f, -0.384180f, 0.802510f, -0.491863f, 0.246984f, 0.700662f, -0.378811f, -0.022277f,
  -0.059875f, -0.083220f, 0.206308f, 0.176170f, 0.026408f, -0.449649f, 0.331958f, -0.767776f,
  -0.519266f, 0.343947f, 0.020938f, 0.016568f, -0.298711f, 1.078668f, -0.053852f, -0.457651f,
  -1.467535f, 0.282106f, 0.606243f, 0.212356f, 0.408794f, 0.374804f, -0.229941f, 0.715104f,
  -0.139752f, 1.532247f, 0.062050f, 0.364909f, 0.578839f, -0.970282f, -0.760889f, -0.594014f,
  0.607834f, 0.558182f, -0.158534f, 0.134384f, -0.793417f, -0.402352f, 0.587016f, 0.177564f,
  0.025288f, 0.256516f, -0.208022f, 0.393044f, -0.677798f, 0.848296f, -0.237592f, 0.676214f,
  0.418714f, -0.649458f, -0.150348f, -0.454138f, -0.334659f, 0.006108f, -0.036929f, -0.423301f,
  -0.046966f, 0.531956f, -0.218187f, -0.308570f, 0.144383f, -0.241151f, -0.208778f, 0.171590f,
  0.162088f, 0.090672f, 0.121742f, 0.191576f, 0.003351f, -0.040038f, 0.376271f, -0.754598f,
  -0.405478f, 0.167763f, -0.044102f, -0.177219f, -0.255256f, 0.547803f, 0.191652f, 0.430784f,
  0.135918f, -0.093776f, -0.420929f, 0.407695f, 0.386092f, 0.352297f, 0.203926f, 0.050457f,
  -0.332298f, 0.281138f, 0.405694f, -0.766518f, 0.107567f, 0.017512f, 0.179158f, 0.272721f,
  0.077704f, 0.685959f, 0.204195f, 0.178875f, 0.787729f, -0.770663f, -0.260416f, -0.162755f,
  0.030773f, 0.603036f, 0.136657f, -0.330905f, -0.220040f, 0.427637f, 0.186574f, -0.402304f,
  -0.230238f, 0.216942f, -0.041709f, 0.308541f, 0.139137f, 1.002238f, -0.146208f, 0.436806f,
  0.558099f, -0.611437f, -0.333135f, 0.193967f, -0.065770f, 0.298867f, 0.123442f, -0.136222f,
  -0.136672f, 0.063190f, 0.450952f, -0.114608f, 0.610282f, 0.754210f, -0.282307f, 0.619982f,
  -0.120885f, -0.707890f, 0.009392f, -0.531168f, -0.351653f, 0.501700f, -0.089541f, -0.329095f,
  0.408402f, 0.250798f, -0.393258f, 0.153919f, 0.819122f, -0.237929f, 0.183104f, -0.018551f,
  0.141423f, 0.271989f, -0.262203f, 0.304032f, -0.612902f, -0.503520f, 0.263250f, -0.251850f,
  -0.227397f, 0.140618f, 0.337610f, -0.019498f, -0.354601f, -0.339494f, -0.200812f, -0.010152f,
  0.121438f, -0.033073f, -0.280811f, 0.169734f, -0.141181f, -0.351886f, 0.451117f, -0.224243f,
  0.002574f, 0.236549f, -0.738167f, -0.019380f, 0.388122f, -0.059067f, -0.204660f, 0.017149f,
  0.154845f, -0.166634f, -0.062226f, -0.026213f, -0.343892f, 0.273487f, 0.204271f, 0.297869f,
  0.007941f, 0.062305f, -0.175030f, -0.052770f, -0.301168f, -0.179772f, 0.899273f, 0.278320f,
  0.138430f, 0.158131f, -0.074426f, -0.420988f, -0.913663f, 0.234112f, -0.280671f, 0.013204f,
  0.002828f, -0.158326f, -0.274086f, 0.082034f, -0.017975f, -0.733517f, 0.038070f, 0.438262f,
  0.475203f, -0.331203f, -0.600311f, -0.516074f, -0.797600f, 0.339969f, 0.973272f, -1.143024f,
  -0.097384f, -0.737954f, -0.422864f, 0.011124f, -0.437850f, 0.567457f, 0.168600f, 0.729300f
};
const float RL_B1[12] RL_MEM = {
  -0.112777f, 0.143987f, 0.056452f, -0.034494f, -0.026220f, -0.043366f, 0.015218f, 0.087231f,
  -0.007666f, -0.047399f, 0.054183f, 0.106818f
};

// Camada 2: 12 -> 2
const float RL_W2[24] RL_MEM = {
  -0.877487f, 0.734969f, 0.888671f, -0.343691f, -0.016719f, -0.026584f, -0.182642f, 0.632876f,
  0.412220f, -1.054206f, 1.070734f, -0.500963f, 0.207480f, -0.661155f, -0.392139f, -0.810534f,
  -1.229135f, -0.743741f, -0.808490f, 0.282973f, 0.472312f, -0.236505f, 0.234597f, 1.052572f
};
const float RL_B2[2] RL_MEM = {
  0.228843f, 0.239187f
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
