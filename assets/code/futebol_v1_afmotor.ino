#include <AFMotor.h>

// ==================== MOTORES ====================

AF_DCMotor motorE(1);
AF_DCMotor motorD(3);

// ==================== SENSORES ====================

#define SENSOR_E A0
#define SENSOR_C A1
#define SENSOR_D A2

int limite = 400;

// ==================== VELOCIDADES ====================

int velocidade = 150;
int velocidadeRe = 150;
int velocidadeCurva = 150;

// ==================== SETUP ====================

void setup() {

  Serial.begin(9600);

  motorE.setSpeed(velocidade);
  motorD.setSpeed(velocidade);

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

  }

  // SOMENTE DIREITA NO BRANCO
  else if (brancoD) {

    re();
    delay(200);

    virarEsquerda();
    delay(250);

  }

  // TODOS NO PRETO
  else {

    frente();

  }
}
