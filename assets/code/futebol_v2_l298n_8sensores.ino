/*
  ROBO AUTONOMO - DESVIO DE BRANCO
  ARDUINO NANO + MINI L298N

  SENSORES:
  D1 = A0
  D2 = A1
  D3 = A2
  D4 = A3
  D5 = A4
  D6 = A5
  D7 = A6
  D8 = A7

  ULTRASSOM (BOLA): TRIG = D11 · ECHO_E = D12 · ECHO_D = D7

  MOTORES:
  IN1 = D5
  IN2 = D6
  IN3 = D9
  IN4 = D10
*/

// ==================== MOTORES ====================

const int IN1 = 5;
const int IN2 = 6;
const int IN3 = 9;
const int IN4 = 10;

// ==================== SENSORES ====================

const int sensores[8] = {
  A0, A1, A2, A3,
  A4, A5, A6, A7
};

int limite = 500;

// ==================== VELOCIDADES ====================

int velocidade = 180;
int velocidadeRe = 180;
int velocidadeCurva = 180;

// ==================== TEMPOS ====================

int tempoRe = 200;
int tempoCurva = 250;

// ==================== ULTRASSOM (BOLA) ====================
// 2 HC-SR04 na frente, um de cada lado: o lado que mede menos é o lado da bola.

#define TRIG 11
#define ECHO_E 12
#define ECHO_D 7

int distBola = 80;        // cm: mais perto que isso = bola
int desvioBola = 70;      // quanto a roda do lado da bola desacelera para virar
int velocidadeBusca = 110;
int tempoBusca = 900;     // ms girando sem achar antes de avançar
int lado = 1;             // último lado em que viu a bola (-1 esq., 1 dir.)
unsigned long inicioBusca = 0;

// ==================== SETUP ====================

void setup() {

  Serial.begin(9600);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  pinMode(TRIG, OUTPUT);
  pinMode(ECHO_E, INPUT);
  pinMode(ECHO_D, INPUT);

  parar();

}

// ==================== MOVIMENTOS ====================

void frente() {

  analogWrite(IN1, velocidade);
  digitalWrite(IN2, LOW);

  analogWrite(IN3, velocidade);
  digitalWrite(IN4, LOW);
}

void re() {

  digitalWrite(IN1, LOW);
  analogWrite(IN2, velocidadeRe);

  digitalWrite(IN3, LOW);
  analogWrite(IN4, velocidadeRe);
}

void virarDireita() {

  analogWrite(IN1, velocidadeCurva);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  analogWrite(IN4, velocidadeCurva);
}

void virarEsquerda() {

  digitalWrite(IN1, LOW);
  analogWrite(IN2, velocidadeCurva);

  analogWrite(IN3, velocidadeCurva);
  digitalWrite(IN4, LOW);
}

void parar() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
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
  if (vE >= 0) { analogWrite(IN1, vE); digitalWrite(IN2, LOW); }
  else { digitalWrite(IN1, LOW); analogWrite(IN2, -vE); }
  if (vD >= 0) { analogWrite(IN3, vD); digitalWrite(IN4, LOW); }
  else { digitalWrite(IN3, LOW); analogWrite(IN4, -vD); }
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

  bool branco[8];

  // LER OS 8 SENSORES

  for (int i = 0; i < 8; i++) {

    int valor = analogRead(sensores[i]);

    branco[i] = valor < limite;

    Serial.print("D");
    Serial.print(i + 1);
    Serial.print(": ");
    Serial.print(valor);
    Serial.print(branco[i] ? " BRANCO | " : " PRETO | ");
  }

  Serial.println();

  // ==================== GRUPOS ====================

  bool brancoEsquerda =
    branco[0] || branco[1] ||
    branco[2] || branco[3];

  bool brancoDireita =
    branco[4] || branco[5] ||
    branco[6] || branco[7];

  // ==================== OS DOIS LADOS BRANCOS ====================

  if (brancoEsquerda && brancoDireita) {

    re();
    delay(tempoRe);

    parar();

  }

  // ==================== LADO ESQUERDO BRANCO ====================

  else if (brancoEsquerda) {

    re();
    delay(tempoRe);

    virarDireita();
    delay(tempoCurva);
    lado = 1;   // borda à esquerda: procura a bola girando para dentro (direita)

  }

  // ==================== LADO DIREITO BRANCO ====================

  else if (brancoDireita) {

    re();
    delay(tempoRe);

    virarEsquerda();
    delay(tempoCurva);
    lado = -1;  // borda à direita: procura a bola girando para dentro (esquerda)

  }

  // ==================== TODOS NO PRETO: PROCURA E EMPURRA A BOLA ====================

  else {

    seguirBola();

  }
}
