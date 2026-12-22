window.RL_REFINADOS = {
 "misto_seletor_calibrado_esp32": {
  "env": "misto",
  "titulo": "Mapa Misto · seletor calibrado · campo ajustado · refino",
  "nota": "Calibra o IR na largada sobre a linha. 48 pistas × piso claro ou escuro × IR ideal ou descalibrado. 60 de 192 corridas completaram 60 s. Original nas mesmas pistas 56/192. Ganho pequeno, sem confirmação em placa física. Ultrassons a 22 px à frente do centro e ±10 px nas laterais.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "misto_seletor_calibrado_esp32_refino",
  "sem_pt": true,
  "acerto": 31.25,
  "mortes": 132,
  "episodios": 192,
  "params": 4662,
  "fps": 0,
  "ino_dif": 0.0009,
  "ino_ok": true
 },
 "lineobst_32x16_s1_60M_esp32": {
  "env": "line",
  "titulo": "Segue-Linha com obstáculos · ESP32 [32,16] · 60M · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123. Ultrassons a 18 px à frente do centro e ±10 px nas laterais. No TT200, 57 retornos à largada em 64 tentativas com essa montagem e 16 com a antiga. Menor tempo sobre a linha.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "lineobst_32x16_s1_60M_esp32_refino",
  "acerto": 91.9,
  "mortes": 4208,
  "episodios": 5851,
  "falha_bloco": 12.4,
  "params": 1106,
  "fps": 452159,
  "ino_dif": 0.003,
  "ino_ok": true,
  "blocos": {
   "superados": 15527,
   "encontrados": 16889
  }
 },
 "lineobst_20x12_s1_arduino": {
  "env": "line",
  "titulo": "Segue-Linha com obstáculos · Arduino UNO/Nano [20,12] · destilado",
  "nota": "Rede de 618 parâmetros treinada para imitar o ESP32 60M refinado. Ultrassons a 18 px à frente do centro e ±10 px nas laterais. Blocos em 4.096 arenas por 30 s, semente 123. Na pista clássica TT200, passou pelos marcos em ordem e retornou à largada em 60 de 64 corridas de 40 s.",
  "quando": "2026-12-21 07:57",
  "alvo": "arduino",
  "arquivo": "lineobst_20x12_s1_arduino_refino",
  "acerto": 92.3,
  "mortes": 4247,
  "episodios": 5889,
  "falha_bloco": 11.9,
  "params": 618,
  "fps": 0,
  "ino_dif": 0.0032,
  "ino_ok": true,
  "blocos": {
   "superados": 15558,
   "encontrados": 16851
  }
 },
 "lineobst_32x16_s1_20M_esp32": {
  "env": "line",
  "titulo": "Segue-Linha com obstáculos · ESP32 [32,16] · 20M · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123. Ultrassons a 18 px à frente do centro e ±10 px nas laterais.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "lineobst_32x16_s1_20M_esp32_refino",
  "acerto": 89.8,
  "mortes": 6178,
  "episodios": 7454,
  "falha_bloco": 11.1,
  "params": 1106,
  "fps": 220201,
  "ino_dif": 0.0021,
  "ino_ok": true,
  "blocos": {
   "superados": 15736,
   "encontrados": 17526
  }
 },
 "slalom_20x12_s1_arduino": {
  "env": "slalom",
  "titulo": "Slalom · Arduino UNO/Nano [20,12] · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123. Ultrassons a 18 px à frente do centro e ±14 px nas laterais.",
  "quando": "2026-12-21 07:44",
  "alvo": "arduino",
  "arquivo": "slalom_20x12_s1_arduino_refino",
  "acerto": 90.8,
  "mortes": 2313,
  "episodios": 4828,
  "falha_bloco": 16.3,
  "params": 898,
  "fps": 193215,
  "ino_dif": 0.0014,
  "ino_ok": true,
  "blocos": {
   "superados": 15880,
   "encontrados": 17480
  }
 },
 "slalom_64x32_s2_esp32": {
  "env": "slalom",
  "titulo": "Slalom · ESP32 rede grande [64,32] · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "slalom_64x32_s2_esp32_refino",
  "acerto": 91.5,
  "mortes": 1872,
  "episodios": 4622,
  "falha_bloco": 9.9,
  "params": 4130,
  "fps": 190495,
  "ino_dif": 0.0017,
  "ino_ok": true,
  "blocos": {
   "superados": 15053,
   "encontrados": 16447
  }
 },
 "labirinto_64x32_s1_esp32": {
  "env": "labirinto",
  "titulo": "Labirinto · ESP32 rede grande [64,32] · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123. Ultrassons a 18 px à frente do centro e ±14 px nas laterais.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "labirinto_64x32_s1_esp32_refino",
  "acerto": 82.2,
  "mortes": 5065,
  "episodios": 6753,
  "falha_bloco": 30.9,
  "params": 4130,
  "fps": 189866,
  "ino_dif": 0.0038,
  "ino_ok": true,
  "blocos": {
   "superados": 18393,
   "encontrados": 22369
  }
 },
 "resgate_32x16_s1_esp32": {
  "env": "resgate",
  "titulo": "Resgate OBR · ESP32 [32,16] · refino",
  "nota": "PPO + 7 gerações de ajuste. Avaliação em 4.096 arenas por 30 s, semente 123. Verde simulado. A placa física ainda requer integração dos sensores de cor. Ultrassons a 18 px à frente do centro e ±14 px nas laterais. Mais avanço, contato com blocos um pouco maior.",
  "quando": "2026-12-21 07:44",
  "alvo": "esp32",
  "arquivo": "resgate_32x16_s1_esp32_refino",
  "acerto": 79.4,
  "mortes": 16502,
  "episodios": 16866,
  "falha_bloco": 16.0,
  "params": 1170,
  "fps": 291558,
  "ino_dif": 0.0023,
  "ino_ok": true,
  "blocos": {
   "superados": 25178,
   "encontrados": 31722
  }
 }
};
