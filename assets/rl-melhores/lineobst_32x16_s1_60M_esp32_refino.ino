/*
  ROBOSTORM RL GPU -> FIRMWARE EXPORTADO
  Modalidade : LINE
  Plataforma : ESP32
  Arquitetura: 16 -> 32 -> 16 -> 2 (tanh)
  Desafios   : obst
  Sensores+  : ultrassom
  Montagem US (px): 18, 10 (frente, lateral)
  Parametros : 1106 floats (~4424 bytes Flash | ~256 bytes SRAM buffers)
  Refino do ator apos PPO. Dados do PPO de origem:
  Melhor ret.: 152.64 | Passos treino: 60030976
*/

#include <Arduino.h>
#include <math.h>

#define RL_MEM
#define RL_READ_F(ptr) (*(ptr))

const int RL_NUM_LAYERS = 3;
const int RL_MAX_WIDTH = 32;

// Camada 0: 16 -> 32
const float RL_W0[512] RL_MEM = {
  0.252613f, -0.284361f, -0.133486f, -0.111804f, 0.197600f, 0.147533f, 0.288961f, 0.078859f,
  -0.335496f, 0.070597f, 0.104071f, 0.583313f, 0.447052f, -0.514136f, 0.123308f, 0.023014f,
  0.161778f, -0.151929f, 0.063601f, 0.097905f, 0.210925f, -0.229247f, -0.114103f, 0.171112f,
  0.065414f, -0.125560f, -0.121491f, -0.549224f, -0.466145f, 1.161236f, -0.013659f, -0.174506f,
  -0.001940f, 0.209288f, 0.174770f, 0.012096f, 0.114254f, 0.021661f, 0.272221f, 0.131401f,
  -0.209385f, 0.205270f, -0.805846f, -1.054316f, 0.873852f, 0.364649f, 0.426659f, 0.177919f,
  0.136549f, 0.088978f, 0.025678f, -0.055172f, -0.028634f, -0.008368f, -0.505946f, -0.036658f,
  -0.195697f, -0.081811f, -0.509731f, -0.460374f, 0.413442f, 1.057490f, 0.303670f, -0.013227f,
  0.114024f, -0.155028f, 0.158924f, -0.118191f, 0.043007f, -0.110585f, 0.037934f, 0.379120f,
  0.145601f, 0.030676f, 0.192227f, 0.683199f, -0.591860f, -0.995770f, -0.218381f, -0.004786f,
  -0.135147f, 0.269742f, 0.089244f, 0.044421f, 0.124211f, -0.137379f, -0.223986f, -0.018866f,
  0.005528f, 0.070113f, -0.017897f, -0.844003f, 0.708319f, 0.589009f, -0.300555f, 0.002740f,
  -0.418168f, 0.053420f, 0.224479f, 0.127534f, -0.078526f, -0.627908f, -0.465241f, -0.093048f,
  0.512622f, -0.336207f, -0.193709f, -0.356865f, -1.778164f, 0.784038f, -0.100836f, -0.032585f,
  0.075322f, -0.043325f, 0.353744f, -0.005352f, -0.066396f, -0.225803f, -0.209092f, -0.072414f,
  -0.249465f, -0.110748f, -0.039551f, -0.666729f, 0.451020f, 0.776386f, 0.009006f, -0.206323f,
  -0.085831f, 0.381138f, -0.015081f, 0.262769f, -0.417872f, 0.354485f, 0.230090f, 0.398714f,
  0.131722f, 0.152740f, 0.086973f, 0.124432f, 0.022324f, -0.319184f, -0.272652f, -0.052210f,
  0.137830f, -0.124166f, -0.140559f, -0.008602f, 0.051336f, 0.271557f, 0.296537f, -0.332492f,
  -0.155306f, 0.008954f, -0.142917f, 0.264489f, -0.298051f, -0.382612f, 0.121087f, -0.110037f,
  -0.012262f, 0.321905f, 0.071635f, 0.014589f, 0.050464f, 0.128927f, 0.219221f, -0.008931f,
  0.053005f, -0.224270f, -0.387946f, 0.180025f, -0.409059f, -0.522074f, -0.066961f, -0.134976f,
  -0.118852f, 0.394558f, 0.519972f, -0.367060f, -0.216596f, 0.089391f, -0.001514f, -0.042094f,
  -0.063137f, 0.150374f, -0.025583f, -0.776822f, 0.725936f, 0.671366f, 0.049301f, -0.024963f,
  0.273637f, 0.037583f, -0.588486f, -0.373324f, -0.479087f, -0.446840f, -0.793126f, -0.895916f,
  0.193454f, -0.106239f, 0.494536f, 0.841640f, -0.190798f, -0.886853f, -0.032353f, -0.027137f,
  0.002748f, -0.604371f, 0.090296f, 0.073528f, 0.022138f, -0.142795f, 0.026159f, -0.021562f,
  0.156353f, 0.066455f, -0.113850f, 0.385351f, -0.807827f, -0.340850f, 0.004991f, 0.094207f,
  0.019834f, 0.051238f, -0.624310f, -0.640662f, -0.387792f, -0.197535f, -0.778524f, -1.241729f,
  0.001254f, 0.208272f, 0.171795f, 0.538240f, 0.063494f, -0.471913f, -0.098540f, 0.044037f,
  -0.067094f, -0.015148f, -0.263670f, -0.048170f, 0.067501f, 0.222473f, 0.311815f, 0.082227f,
  -0.109377f, 0.182962f, 0.027598f, 0.299327f, -0.149373f, -0.528981f, -0.037985f, 0.287180f,
  0.196115f, 0.008787f, -0.076900f, -0.044890f, 0.242974f, 0.076005f, -0.078441f, -0.047752f,
  -0.082851f, -0.078660f, -0.049237f, -0.612717f, 0.738959f, 1.031430f, -0.025138f, -0.028806f,
  -0.002710f, 0.256363f, -0.071380f, -0.124052f, -0.183311f, -0.307669f, -0.206038f, -0.016255f,
  0.132531f, -0.103243f, -0.317249f, -0.890364f, 0.088820f, 0.622672f, 0.043821f, 0.160577f,
  0.089365f, -0.354219f, 0.024807f, 0.215937f, 0.015825f, -0.139739f, 0.000717f, 0.240188f,
  0.037096f, -0.096768f, 0.040243f, 0.668453f, -0.934191f, 0.003714f, -0.349807f, 0.156717f,
  0.017372f, -0.198020f, -0.191018f, 0.061644f, 0.153674f, 0.185597f, 0.047354f, 0.233578f,
  -0.086772f, -0.291005f, -0.195007f, 0.681794f, -0.958116f, -0.611399f, 0.133604f, -0.314860f,
  0.035785f, -0.325582f, -0.150755f, 0.188893f, -0.172904f, -0.040728f, 0.103766f, 0.362426f,
  -0.070702f, -0.216122f, 0.111454f, 0.754164f, -0.698671f, -0.276849f, -0.039632f, -0.093815f,
  0.061344f, -0.346411f, 0.085964f, -0.091813f, -0.000449f, 0.106471f, -0.116315f, 0.272748f,
  -0.068633f, -0.173166f, 0.121542f, 0.647144f, -0.665259f, -0.258091f, -0.071823f, -0.099541f,
  -0.071785f, -0.176402f, 0.013587f, -0.257080f, -0.194389f, 0.035815f, -0.277714f, 0.322600f,
  0.177699f, 0.002965f, 0.046148f, -0.245339f, -0.425524f, 0.578036f, -0.153262f, 0.113804f,
  0.067599f, 0.203331f, 0.165426f, 0.110083f, 0.033492f, 0.156147f, 0.068089f, -0.140737f,
  0.031581f, -0.067912f, -0.017638f, 0.106926f, 0.548511f, -0.066795f, 0.036394f, 0.159173f,
  -0.163144f, 0.413518f, 0.061250f, -0.063128f, 0.049153f, -0.242080f, -0.026448f, -0.025551f,
  -0.068651f, -0.217851f, 0.039288f, -0.491371f, 0.068379f, 0.730795f, -0.017938f, -0.060720f,
  -0.124338f, -0.462456f, -0.179793f, -0.105572f, 0.022089f, 0.119662f, -0.216015f, 0.098472f,
  -0.051516f, 0.000044f, 0.206302f, -0.250599f, -0.155492f, 0.060320f, -0.029490f, -0.244205f,
  -0.077833f, 0.297904f, 0.196253f, 0.058626f, -0.071441f, 0.224966f, 0.020131f, -0.054364f,
  0.078858f, -0.353146f, -0.046703f, -0.624269f, 0.856685f, 0.494064f, -0.029669f, 0.278787f,
  -0.329067f, -0.360834f, 0.018845f, 0.076763f, 0.028895f, -0.142957f, -0.292324f, -0.101042f,
  -0.245331f, 0.185289f, -0.091301f, 0.611254f, -0.832179f, -0.086206f, 0.083353f, -0.013816f,
  0.180510f, 0.483880f, -0.058362f, -0.101492f, -0.172921f, 0.023917f, -0.033206f, -0.319446f,
  -0.309012f, 0.131676f, -0.194392f, -0.744935f, 0.749359f, 0.343412f, -0.002908f, -0.039749f,
  0.024047f, -0.299844f, -0.016623f, 0.077992f, 0.091835f, 0.082185f, -0.148808f, -0.126021f,
  0.105211f, -0.137512f, 0.318973f, 0.773070f, -0.781004f, -0.403890f, -0.166076f, -0.137608f,
  0.137486f, -0.289906f, 0.110242f, 0.003828f, 0.182693f, 0.085929f, 0.152232f, -0.227863f,
  0.076143f, -0.027153f, -0.134088f, 0.669750f, -0.739619f, -0.533964f, 0.164459f, -0.189724f,
  -0.109672f, -0.391102f, -0.068197f, -0.159733f, 0.246940f, -0.117620f, -0.005636f, 0.100378f,
  0.025033f, -0.040206f, -0.158360f, 0.674204f, -0.537482f, -0.174152f, -0.014714f, -0.074485f
};
const float RL_B0[32] RL_MEM = {
  0.231487f, 0.164313f, 0.075080f, -0.056809f, -0.174096f, -0.011842f, -0.089098f, 0.131800f,
  -0.187895f, -0.018490f, -0.346984f, -0.021858f, -0.019058f, 0.312687f, -0.020391f, -0.054967f,
  0.098406f, 0.057519f, 0.066662f, -0.196309f, 0.192096f, 0.190255f, 0.105099f, -0.218912f,
  0.033429f, 0.190803f, 0.009831f, 0.097614f, -0.187191f, 0.009962f, 0.063830f, 0.233736f
};

// Camada 1: 32 -> 16
const float RL_W1[512] RL_MEM = {
  0.172974f, 0.260818f, -0.094775f, 0.184087f, -0.251478f, -0.322476f, -0.531236f, 0.167717f,
  -0.522096f, 0.202373f, 0.085989f, -0.279093f, 0.524287f, 0.478216f, 0.306505f, -0.140036f,
  0.192651f, -0.123452f, -0.011289f, 0.323962f, 0.058775f, 0.315244f, -0.007398f, -0.281360f,
  -0.228206f, 0.118565f, -0.433945f, 0.317394f, -0.115448f, 0.166231f, 0.460546f, 0.766969f,
  -0.477050f, -0.195726f, 0.105090f, -0.048045f, -0.220911f, 0.223076f, 0.322319f, 0.139786f,
  0.362133f, -0.082835f, -0.057715f, 0.126481f, -0.313616f, -0.253328f, 0.214118f, 0.256797f,
  -0.058967f, 0.206015f, 0.206301f, -0.007961f, -0.088786f, -0.266494f, 0.160039f, 0.293448f,
  0.148575f, -0.194948f, 0.302756f, 0.074298f, -0.021761f, -0.266772f, -0.321141f, -0.146614f,
  -0.585313f, -0.435036f, 0.253948f, 0.043862f, -0.103021f, 0.383699f, 0.222820f, -0.091230f,
  0.436551f, -0.110406f, -0.025385f, 0.435872f, -0.271911f, -0.442981f, -0.107775f, -0.028831f,
  -0.036753f, 0.065621f, -0.040839f, -0.174856f, -0.227023f, -0.205707f, 0.251427f, 0.033831f,
  0.239184f, -0.006999f, 0.122866f, -0.493448f, 0.175957f, -0.174532f, -0.596864f, -0.502520f,
  -0.103229f, -0.481037f, -0.217614f, 0.156089f, 0.198053f, 0.141024f, 0.257549f, 0.200876f,
  -0.079502f, -0.113761f, -0.668519f, 0.413199f, -0.112671f, -0.039813f, -0.479790f, -0.174121f,
  -0.025809f, 0.130966f, 0.029518f, -0.386966f, 0.137277f, 0.140110f, -0.030887f, -0.220927f,
  -0.092345f, 0.453128f, -0.146815f, 0.044792f, -0.042457f, -0.001351f, -0.236774f, 0.103180f,
  0.479985f, -0.716191f, -0.005780f, -0.279664f, -0.258227f, -0.213273f, -0.809814f, -0.269990f,
  0.007239f, 0.309584f, 0.072680f, 0.136410f, 0.090059f, 0.028799f, 0.382935f, 0.631629f,
  0.275973f, 0.113176f, -0.257675f, -0.131390f, -0.240638f, -0.122236f, -0.263544f, 0.180597f,
  -0.398114f, -0.341248f, 0.172016f, -0.385102f, 0.126236f, -0.173453f, 0.179584f, -0.143290f,
  0.356141f, -0.086957f, -0.805229f, -0.580008f, 0.639261f, -0.493412f, -0.677614f, -0.163492f,
  0.244223f, -0.004312f, 0.016002f, -0.676152f, 0.694109f, 0.480091f, 0.394260f, 0.257974f,
  -0.152609f, -0.586859f, 0.269344f, 0.390449f, 0.693909f, 0.655645f, 0.284667f, -0.162056f,
  -0.296105f, 0.203863f, -0.625448f, 0.370059f, -0.744396f, 0.571127f, 0.324132f, 0.172021f,
  0.175886f, 0.499972f, -0.138194f, 0.213937f, 0.053310f, -0.101931f, -0.123326f, 0.048770f,
  0.098232f, 0.021104f, -0.256082f, -0.158930f, -0.193820f, 0.232160f, -0.332948f, -0.027466f,
  0.051522f, -0.139914f, 0.004713f, 0.183998f, 0.427254f, 0.335889f, -0.077848f, -0.240978f,
  0.221572f, 0.084805f, -0.038571f, -0.113738f, -0.228555f, -0.084990f, 0.359622f, 0.236371f,
  0.012048f, -0.046051f, -0.200211f, 0.141876f, -0.096799f, 0.012114f, 0.272725f, 0.141833f,
  -0.252201f, -0.144102f, -0.550134f, 0.147566f, -0.297140f, -0.222052f, -0.574481f, -0.219466f,
  -0.247011f, -0.150003f, -0.078301f, -0.093771f, 0.024403f, -0.038577f, 0.024369f, -0.024633f,
  -0.021664f, 0.335261f, 0.086438f, -0.369883f, -0.008739f, -0.111771f, -0.527251f, -0.090941f,
  -0.112971f, -0.276937f, 0.054130f, 0.435792f, 0.149740f, 0.222950f, 0.442175f, -0.099379f,
  -0.023320f, -0.282563f, -0.437170f, 0.159118f, -0.205075f, -0.208968f, -0.637087f, 0.034709f,
  -0.030728f, -0.067249f, 0.147459f, -0.182002f, 0.223531f, 0.090473f, 0.250450f, 0.188900f,
  0.135777f, -0.005778f, 0.294398f, -0.400292f, 0.324083f, -0.003122f, -0.474365f, -0.084498f,
  -0.397180f, -0.267411f, 0.123905f, -0.000446f, -0.010930f, 0.058645f, 0.312503f, 0.185152f,
  0.378608f, -0.128134f, -0.032827f, 0.513356f, -0.173908f, -0.702267f, -0.259221f, -0.129228f,
  -0.160212f, -0.237350f, -0.013025f, 0.087587f, -0.094366f, -0.001321f, -0.201734f, 0.184439f,
  0.165022f, -0.147426f, 0.415464f, -0.344567f, 0.500911f, 0.053358f, -0.284862f, -0.673203f,
  0.383729f, 0.352726f, -0.224275f, -0.005685f, -0.197549f, -0.221043f, -0.208979f, 0.114809f,
  -0.306992f, -0.239447f, 0.017113f, -0.165788f, -0.001626f, 0.521944f, -0.135719f, -0.078636f,
  -0.106153f, 0.035329f, 0.271918f, 0.098239f, 0.260875f, 0.255194f, 0.461750f, -0.346114f,
  -0.240287f, 0.203269f, -0.252501f, 0.182485f, -0.404014f, 0.098153f, 0.498059f, 0.474010f,
  -0.084363f, -0.325985f, -0.124982f, -0.009376f, 0.337742f, 0.310311f, 0.309943f, 0.035548f,
  0.111678f, -0.216928f, -0.341480f, 0.286907f, -0.294812f, 0.178174f, -0.480264f, 0.110031f,
  -0.215319f, 0.132760f, 0.154089f, -0.239241f, -0.256466f, 0.373526f, 0.187008f, -0.040289f,
  0.182144f, 0.007770f, 0.248720f, -0.059650f, 0.110186f, -0.028223f, -0.573243f, -0.291282f,
  -0.114119f, -0.129322f, -0.006443f, 0.075382f, 0.068411f, 0.248632f, -0.003032f, -0.344402f,
  0.012842f, 0.343655f, 0.265019f, 0.125409f, -0.125932f, -0.152559f, 0.429991f, 0.008715f,
  -0.213545f, -0.026990f, 0.194889f, -0.008248f, -0.054238f, -0.166911f, 0.012539f, 0.129773f,
  0.080277f, -0.268620f, 0.181041f, -0.002541f, 0.145877f, -0.059319f, 0.086541f, -0.192300f,
  0.081469f, -0.091620f, -0.768841f, -0.828523f, 0.440572f, -0.444673f, -0.474511f, -0.637047f,
  0.473246f, -0.045965f, -0.017496f, -1.051866f, 1.009463f, 0.392764f, 0.535112f, 0.278908f,
  -0.482881f, -0.368318f, 0.824529f, 0.489264f, 0.680725f, 0.489422f, -0.014908f, -0.299625f,
  -0.449361f, 0.190827f, -0.432871f, -0.021874f, -0.814777f, 0.703283f, 0.327747f, 0.269672f,
  -0.197969f, -0.060307f, 1.057291f, 0.606733f, -0.656040f, 0.349935f, 0.460824f, 0.403211f,
  -0.443120f, -0.108607f, -0.158444f, 1.308083f, -1.013733f, -0.417228f, -0.252221f, -0.433786f,
  0.510202f, 0.334167f, -0.396994f, -0.478617f, -0.608415f, -0.814340f, -0.152868f, 0.344763f,
  0.517900f, -0.604408f, 0.421136f, -0.079527f, 0.903549f, -0.768734f, -0.513566f, -0.426343f,
  -0.114445f, -0.031878f, 0.047904f, -0.024560f, 0.179955f, 0.481525f, -0.126869f, 0.233095f,
  0.316538f, 0.019235f, 0.423040f, 0.090117f, -0.077183f, -0.155443f, 0.131817f, -0.035551f,
  0.049226f, -0.142294f, 0.182195f, 0.171462f, -0.166750f, -0.210678f, -0.100039f, 0.323139f,
  0.017802f, -0.673292f, 0.387710f, -0.327525f, -0.018544f, -0.260327f, -0.119309f, -0.232085f
};
const float RL_B1[16] RL_MEM = {
  0.138481f, -0.215490f, -0.239262f, 0.240793f, -0.006300f, 0.031593f, 0.158704f, 0.172422f,
  0.158074f, -0.245908f, 0.268575f, 0.133075f, -0.308412f, -0.068146f, 0.013039f, -0.266457f
};

// Camada 2: 16 -> 2
const float RL_W2[32] RL_MEM = {
  1.110314f, -0.601444f, -1.106067f, 0.074740f, -0.066962f, 0.749832f, 0.390457f, -0.031435f,
  -0.276890f, -0.839086f, 0.603544f, -0.152663f, -0.323658f, 0.600466f, -0.666889f, -0.348108f,
  -0.188772f, -0.282577f, 0.010881f, 0.659212f, -0.773829f, -0.486158f, 0.437792f, 0.911028f,
  0.608292f, 0.041201f, 0.103013f, 0.637190f, -0.315238f, -0.745959f, 0.571273f, -0.377059f
};
const float RL_B2[2] RL_MEM = {
  0.172840f, 0.282418f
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
  static float bufA[32];
  static float bufB[32];
  for (int i = 0; i < 16; i++) bufA[i] = obs[i];
  rlForwardLayer(bufA, bufB, RL_W0, RL_B0, 16, 32);
  rlForwardLayer(bufB, bufA, RL_W1, RL_B1, 32, 16);
  rlForwardLayer(bufA, bufB, RL_W2, RL_B2, 16, 2);
  for (int i = 0; i < 2; i++) actOut[i] = bufB[i];
}

#ifdef ESP32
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
const int ENA = 3;  // PWM Motor Esquerdo (L298N)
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
#endif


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
  RESUMO DE SENSORES E PINAGEM (LINE · ESP32)
================================================================================
  SENSORES IR (barra frontal, esquerda -> direita):
    GPIOs ADC: 36, 39, 34, 35, 32, 33, 4, 15 (Simulador: A0..A7)

  ULTRASSOM 3x (HC-SR04): TRIG D2 | ECHO_E D4 (+50°), ECHO_C D8 (0°), ECHO_D D12 (-50°)
  PONTE H L298N:
    Motor Esquerdo   : ENA = GPIO 25 | IN1 = GPIO 26 | IN2 = GPIO 27 (Sim: D3, D5, D6)
    Motor Direito    : ENB = GPIO 14 | IN3 = GPIO 12 | IN4 = GPIO 13 (Sim: D11, D9, D10)
================================================================================
*/
