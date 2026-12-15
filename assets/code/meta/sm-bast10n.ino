/*
 * ROBÔ META · código de outra equipe, publicado aqui sem alterações.
 * Robô: Project BAST10N
 * Autor: Carlo Palanca
 * Origem: https://github.com/CarloPalanca/Project-BAST10N (commit d3ce159, arquivo sketch_BAST10N.ino)
 * Sem ligação com a equipe RoboStorm.
 *
 * Licença do autor:
 *
 * MIT License
 *
 * Copyright (c) 2025 Carlo Palanca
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

#include <AFMotor.h> // Adafruit V1 motor shield library

#define forwardSpeed 255
#define turnSpeed    255
#define attackSpeed  255
#define attackDistance 20  // distance in cm to trigger attack

// Motor setup
AF_DCMotor motor1(4, MOTOR34_1KHZ);
AF_DCMotor motor2(1, MOTOR12_1KHZ);

// Ultrasonic sensor pins
#define trigPin 9
#define echoPin 8

// Function to measure distance
long getDistance() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  
  long duration = pulseIn(echoPin, HIGH);
  long distance = duration * 0.034 / 2; // Convert to cm
  return distance;
}

void setup() {
  pinMode(A0, INPUT);
  pinMode(A1, INPUT);
  pinMode(A2, INPUT);

  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
}

void loop() {
  int AINL = digitalRead(A0);
  int AINC = digitalRead(A1);
  int AINR = digitalRead(A2);

  long distance = getDistance();

  // ATTACK MODE: if object is close
  if (distance > 0 && distance <= attackDistance) {
    motor1.setSpeed(attackSpeed);
    motor2.setSpeed(attackSpeed);
    motor1.run(FORWARD);
    motor2.run(FORWARD);
    delay(100);
    return; // skip rest of logic to prioritize attack
  }

  // LINE SENSOR LOGIC
  if (!AINL && AINC && !AINR) { // 010
    motor1.setSpeed(forwardSpeed);
    motor2.setSpeed(forwardSpeed);
    motor1.run(FORWARD);
    motor2.run(FORWARD);
  }
  else if (AINL && AINC && !AINR) { // 110
    motor1.setSpeed(turnSpeed);
    motor2.setSpeed(turnSpeed);
    motor1.run(FORWARD);
    motor2.run(RELEASE);
  }
  else if (!AINL && AINC && AINR) { // 011
    motor1.setSpeed(turnSpeed);
    motor2.setSpeed(turnSpeed);
    motor1.run(RELEASE);
    motor2.run(FORWARD);
  }
  else if (AINL && !AINC && !AINR) { // 100
    motor1.setSpeed(turnSpeed);
    motor2.setSpeed(turnSpeed);
    motor1.run(FORWARD);
    motor2.run(BACKWARD);
  }
  else if (!AINL && !AINC && AINR) { // 001
    motor1.setSpeed(turnSpeed);
    motor2.setSpeed(turnSpeed);
    motor1.run(BACKWARD);
    motor2.run(FORWARD);
  }
}
