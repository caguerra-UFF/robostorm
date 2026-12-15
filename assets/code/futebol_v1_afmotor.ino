#include <AFMotor.h>

// ==================== MOTORES ====================

AF_DCMotor motorE(1);
AF_DCMotor motorD(3);

// ==================== SENSORES ====================

#define SENSOR_E A0
#define SENSOR_C A1
#define SENSOR_D A2

int limite = 400;

// ==================== ULTRASSOM (BOLA) ====================
// 2 HC-SR04 na frente, um de cada lado: o lado que mede menos é o lado da bola.

#define TRIG 9
#define ECHO_E 2
#define ECHO_D 13

int distBola = 80;        // cm: mais perto que isso = bola
int desvioBola = 70;      // quanto a roda do lado da bola desacelera para virar
int velocidadeBusca = 110;
int tempoBusca = 900;     // ms girando sem achar antes de avançar
int lado = 1;             // último lado em que viu a bola (-1 esq., 1 dir.)
unsigned long inicioBusca = 0;

// ==================== VELOCIDADES ====================

int velocidade = 150;
int velocidadeRe = 150;
int velocidadeCurva = 150;

// ==================== SETUP ====================

void setup() {

  Serial.begin(9600);

  motorE.setSpeed(velocidade);
  motorD.setSpeed(velocidade);

  pinMode(TRIG, OUTPUT);
  pinMode(ECHO_E, INPUT);
  pinMode(ECHO_D, INPUT);

}

// ==================== MOVIMENTOS ====================

void frente() {

  motorE.setSpeed(velocidade);
  motorD.setSpeed(velocidade);

  motorE.run(FORWARD);
  motorD.run(FORWARD);
}

void re() {

  motorE.setSpeed(velocidadeRe);
  motorD.setSpeed(velocidadeRe);

  motorE.run(BACKWARD);
  motorD.run(BACKWARD);
}

void virarDireita() {

  motorE.setSpeed(velocidadeCurva);
  motorD.setSpeed(velocidadeCurva);

  motorE.run(FORWARD);
  motorD.run(BACKWARD);
}

void virarEsquerda() {

  motorE.setSpeed(velocidadeCurva);
  motorD.setSpeed(velocidadeCurva);

  motorE.run(BACKWARD);
  motorD.run(FORWARD);
}

void parar() {

  motorE.run(RELEASE);
  motorD.run(RELEASE);
}

// ==================== ULTRASSOM (BOLA) ====================

void dispararTrig() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
}

int paraCm(long tempo) {
  if (tempo == 0) return 999; // nada no alcance
  return tempo / 58;
}

void andar(int vE, int vD) {
  motorE.setSpeed(abs(vE));
  motorD.setSpeed(abs(vD));
  if (vE >= 0) motorE.run(FORWARD); else motorE.run(BACKWARD);
  if (vD >= 0) motorD.run(FORWARD); else motorD.run(BACKWARD);
}

// Mediana das 3 últimas leituras de cada ultrassom: um eco perdido (999) ou
// falso isolado não faz o robô perder nem "inventar" a bola.
int histE[3] = { 999, 999, 999 };
int histD[3] = { 999, 999, 999 };
int idxEco = 0;

int mediana3(int a, int b, int c) {
  return max(min(a, b), min(max(a, b), c));
}

void seguirBola() {
  dispararTrig();
  int distE = paraCm(pulseIn(ECHO_E, HIGH, 25000));
  dispararTrig();
  int distD = paraCm(pulseIn(ECHO_D, HIGH, 25000));
  histE[idxEco] = distE;
  histD[idxEco] = distD;
  idxEco = (idxEco + 1) % 3;
  distE = mediana3(histE[0], histE[1], histE[2]);
  distD = mediana3(histD[0], histD[1], histD[2]);

  Serial.print("BOLA E: ");
  Serial.print(distE);
  Serial.print(" cm | D: ");
  Serial.print(distD);
  Serial.println(" cm");

  if (min(distE, distD) < distBola) {
    // bola à vista: vira para o lado mais perto e empurra
    lado = distE < distD ? -1 : 1;
    inicioBusca = millis();
    if (abs(distE - distD) <= 6) andar(velocidade, velocidade);
    else if (distE < distD) andar(velocidade - desvioBola, velocidade);
    else andar(velocidade, velocidade - desvioBola);
  } else if (millis() - inicioBusca > tempoBusca) {
    // girou e não achou: avança um pouco para procurar em outro lugar (a borda continua vigiada)
    andar(velocidade, velocidade);
    if (millis() - inicioBusca > tempoBusca + 450) inicioBusca = millis();
  } else {
    // gira no lugar procurando a bola
    andar(lado * velocidadeBusca, -lado * velocidadeBusca);
  }
}

// ==================== LOOP ====================

void loop() {

  int E = analogRead(SENSOR_E);
  int C = analogRead(SENSOR_C);
  int D = analogRead(SENSOR_D);

  bool brancoE = E < limite;
  bool brancoC = C < limite;
  bool brancoD = D < limite;

  // ==================== VISUALIZAÇÃO IR ====================

  Serial.print("ESQUERDO: ");
  Serial.print(E);
  Serial.print(brancoE ? " BRANCO" : " PRETO");

  Serial.print(" | CENTRO: ");
  Serial.print(C);
  Serial.print(brancoC ? " BRANCO" : " PRETO");

  Serial.print(" | DIREITO: ");
  Serial.print(D);
  Serial.println(brancoD ? " BRANCO" : " PRETO");

  // BRANCO NOS TRÊS SENSORES
  if (brancoE && brancoC && brancoD) {

    re();
    delay(250);

  }

  // ESQUERDA + CENTRO NO BRANCO
  else if (brancoE && brancoC) {

    virarDireita();
    delay(250);

  }

  // CENTRO + DIREITA NO BRANCO
  else if (brancoC && brancoD) {

    virarEsquerda();
    delay(250);

  }

  // SOMENTE CENTRO NO BRANCO
  else if (brancoC) {

    re();
    delay(250);

  }

  // SOMENTE ESQUERDA NO BRANCO
  else if (brancoE) {

    re();
    delay(200);

    virarDireita();
    delay(250);
    lado = 1;   // borda à esquerda: procura a bola girando para dentro (direita)

  }

  // SOMENTE DIREITA NO BRANCO
  else if (brancoD) {

    re();
    delay(200);

    virarEsquerda();
    delay(250);
    lado = -1;  // borda à direita: procura a bola girando para dentro (esquerda)

  }

  // TODOS NO PRETO: PROCURA E EMPURRA A BOLA
  else {

    seguirBola();

  }
}
