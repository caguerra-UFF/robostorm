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

// ==================== SETUP ====================

void setup() {

  Serial.begin(9600);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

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

  }

  // ==================== LADO DIREITO BRANCO ====================

  else if (brancoDireita) {

    re();
    delay(tempoRe);

    virarEsquerda();
    delay(tempoCurva);

  }

  // ==================== TODOS NO PRETO ====================

  else {

    frente();

  }
}
