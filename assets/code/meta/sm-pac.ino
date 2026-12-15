/*
 * ROBÔ META · código de outra equipe, publicado aqui sem alterações.
 * Robô: PAC Sumo · Verdinho 420 km/h
 * Autor: CodyKoInABox
 * Origem: https://github.com/CodyKoInABox/sumoRobot (commit f32d85d, arquivo arduino/evenNewerCode.ino)
 * Sem ligação com a equipe RoboStorm.
 *
 * Licença do autor:
 *
 * MIT License
 *
 * Copyright (c) 2023 CodyKoInABox | Team Verdinho 420km/h
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// OS VALORES SECRET SERAO PRIVADOS ATE O DIA DA BATALHA (17/05), APOS A BATALHA, OS VALORES SERAO PUBLICOS
// OS VALORES SECRET PODEM SER ENCONTRADOS AQUI -> https://www.invertexto.com/sumorobotsecret (protegidos por senha)

#define SECRET_1 130
#define SECRET_2 60
#define SECRET_3 420
#define SECRET_4 120
#define SECRET_5 500

#define MotorEsquerdoTras 5
#define MotorEsquerdoFrente 6

#define MotorDireitoFrente 10
#define MotorDireitoTras 9

#define MotorDireitoDefine 11
#define MotorEsquerdoDefine 7

#define SensorFrente A2
#define SensorDireito A1
#define SensorEsquerdo A0

// LUZ = THRESHOLD DA LINHA BRANCA (menor que isso = esta na branca)
#define LUZ SECRET_5

// DISTANCIA = THRESHOLD DA DISTANCIA PRO SENSOR FRONTAL
#define DISTANCIA SECRET_4

void setup(){
  Serial.begin(9600);
  motorSetup(MotorDireitoDefine, MotorEsquerdoDefine);
 
}

void loop(){

  Serial.println(readSensor(SensorDireito));
  Serial.println(" ");
  Serial.println(readSensor(SensorEsquerdo));

 firstT();
 mainFunction();
  
}

// inicio das funcoes basicas !!NAO MEXER!!

int readSensor(int sensorPIN){
  return analogRead(sensorPIN);
}

void motorSetup(int motorENA, int motorENB){
   digitalWrite(motorENA, HIGH);
   digitalWrite(motorENB, HIGH);
  }

void motorOn(int motorPIN){
   digitalWrite(motorPIN, HIGH);
}

void motorOff(int motorPIN){
   digitalWrite(motorPIN, LOW);
}

bool estaNaLinhaBranca(int leituraSensor, int luz){
  return leituraSensor <= luz;
}

bool temAlgoNaFrente(int leituraSensor, int distancia){
  return leituraSensor >= distancia;
}


// fim das funcoes basicas !!NAO MEXER!!


void girarOn(int motorFrente, int motorTras){
  motorOn(motorFrente);
  motorOn(motorTras);
}

void girarOff(int motorFrente, int motorTras){
  motorOff(motorFrente);
  motorOff(motorTras);
}

void girarEnquantoNaoTemNadaNaFrente(bool temAlgoNaFrente, int motorFrente, int motorTras){
  if(temAlgoNaFrente == 1){
    girarOff(motorFrente, motorTras);
    motorOn(MotorDireitoFrente);
    motorOn(MotorEsquerdoFrente);
  }
  else{
    motorOff(MotorDireitoFrente);
    motorOff(MotorEsquerdoFrente);
    girarOn(motorFrente, motorTras);
  }
}

// girar ate encontrar outro robo e entao ir reto
// caso encontre linha branca, dar a re e voltar a girar

bool vez = true;

void firstT(){
    if(vez){
      delay(500);
      vez = false;
      }
}

bool firstTime = true;

void mainFunction(){

    if(!estaNaLinhaBranca(readSensor(SensorEsquerdo), LUZ) || !estaNaLinhaBranca(readSensor(SensorDireito), LUZ)){
        motorOff(MotorDireitoTras);
        motorOff(MotorEsquerdoTras);
      

          if(!temAlgoNaFrente( readSensor(SensorFrente), DISTANCIA)){
        motorOff(MotorDireitoFrente);
        motorOff(MotorEsquerdoFrente);
        
        //girarOn(MotorDireitoFrente, MotorEsquerdoTras);
         analogWrite(MotorDireitoFrente, SECRET_1);
         analogWrite(MotorEsquerdoTras, SECRET_1);

         firstTime = true;
        
         }
         else{

         if(firstTime){
          girarOff(MotorDireitoFrente, MotorEsquerdoTras);

          girarOn(MotorDireitoTras, MotorEsquerdoFrente);
          delay(SECRET_2);
          girarOff(MotorDireitoTras, MotorEsquerdoFrente);
         }
       
         firstTime = false;
      
              motorOn(MotorDireitoFrente);
              motorOn(MotorEsquerdoFrente);
              
      }

     
    }else{
      //ELSE = ESTA NA LINHA BRANCA

      
        motorOff(MotorDireitoFrente);
        motorOff(MotorEsquerdoFrente);
        girarOff(MotorDireitoFrente, MotorEsquerdoTras);

        motorOn(MotorDireitoTras);
        motorOn(MotorEsquerdoTras);
        delay(SECRET_3);
    
    }
  
  }
