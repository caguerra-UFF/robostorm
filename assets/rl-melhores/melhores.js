window.RL_MELHORES = [
 {
  "env": "line",
  "titulo": "Segue-Linha com obstáculos · ESP32 [32,16] · 60M",
  "nota": "TT200 · Recuperação de linha após desvios consecutivos. Ultrassons a 18 px à frente do centro e ±10 px nas laterais. Taxa de blocos da rede em 4.096 arenas de 30 s, semente 123.",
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
  },
  "line_recovery": true
 },
 {
  "env": "line",
  "titulo": "Segue-Linha com obstáculos · Arduino UNO/Nano [20,12] · destilado",
  "nota": "TT200 · Recuperação de linha após desvios consecutivos. Ultrassons a 18 px à frente do centro e ±10 px nas laterais. Taxa de blocos da rede em 4.096 arenas de 30 s, semente 123.",
  "quando": "2026-12-21 07:57",
  "alvo": "arduino",
  "arquivo": "lineobst_20x12_s1_arduino_refino",
  "acerto": 92.3,
  "mortes": 4247,
  "episodios": 5889,
  "falha_bloco": 11.9,
  "params": 618,
  "fps": 0,
  "ino_dif": 0.0027,
  "ino_ok": true,
  "blocos": {
   "superados": 15558,
   "encontrados": 16851
  },
  "line_recovery": true
 },
 {
  "env": "slalom",
  "titulo": "Slalom · ESP32 [32,16]",
  "nota": "8.192 robôs, 60M passos, semente 1 · 4.096 arenas × 30 s, semente 123.",
  "quando": "2026-12-21 01:10",
  "alvo": "esp32",
  "arquivo": "slalom_32x16_s1_n8192_esp32",
  "acerto": 91.1,
  "mortes": 1947,
  "episodios": 4692,
  "falha_bloco": 8.5,
  "params": 1554,
  "fps": 340163,
  "ino_dif": 0.0016,
  "ino_ok": true,
  "blocos": {
   "superados": 15159,
   "encontrados": 16633
  }
 },
 {
  "env": "slalom",
  "titulo": "Slalom · Arduino UNO/Nano [20,12]",
  "nota": "4.096 robôs, 60M passos, semente 1 · 4.096 arenas × 30 s, semente 123.",
  "quando": "2026-12-21 01:10",
  "alvo": "arduino",
  "arquivo": "slalom_20x12_s1_arduino",
  "acerto": 90.4,
  "mortes": 2292,
  "episodios": 4863,
  "falha_bloco": 11.4,
  "params": 898,
  "fps": 193215,
  "ino_dif": 0.0015,
  "ino_ok": true,
  "blocos": {
   "superados": 15635,
   "encontrados": 17304
  }
 },
 {
  "env": "labirinto",
  "titulo": "Labirinto · ESP32 [32,16]",
  "nota": "8.192 robôs, 60M passos, semente 1 · 4.096 arenas × 30 s, semente 123.",
  "quando": "2026-12-21 01:10",
  "alvo": "esp32",
  "arquivo": "labirinto_32x16_s1_n8192_esp32",
  "acerto": 81.0,
  "mortes": 6103,
  "episodios": 7547,
  "falha_bloco": 33.8,
  "params": 1554,
  "fps": 342145,
  "ino_dif": 0.0022,
  "ino_ok": true,
  "blocos": {
   "superados": 19723,
   "encontrados": 24348
  }
 },
 {
  "env": "labirinto",
  "titulo": "Labirinto · Arduino UNO/Nano [20,12]",
  "nota": "4.096 robôs, 60M passos, semente 1 · 4.096 arenas × 30 s, semente 123.",
  "quando": "2026-12-21 01:10",
  "alvo": "arduino",
  "arquivo": "labirinto_20x12_s1_arduino",
  "acerto": 80.4,
  "mortes": 6515,
  "episodios": 7884,
  "falha_bloco": 35.6,
  "params": 898,
  "fps": 177311,
  "ino_dif": 0.0028,
  "ino_ok": true,
  "blocos": {
   "superados": 20238,
   "encontrados": 25165
  }
 },
 {
  "env": "resgate",
  "titulo": "Resgate OBR · ESP32 [32,16]",
  "nota": "4.096 robôs, 20M passos, semente 1; IR 8× + ultrassom 3× + verde · 4.096 arenas × 30 s, semente 123.",
  "quando": "2026-12-21 01:10",
  "alvo": "esp32",
  "arquivo": "resgate_32x16_s1_esp32",
  "acerto": 78.7,
  "mortes": 19067,
  "episodios": 19336,
  "falha_bloco": 16.0,
  "params": 1170,
  "fps": 291558,
  "ino_dif": null,
  "ino_ok": null,
  "blocos": {
   "superados": 25948,
   "encontrados": 32989
  }
 },
 {
  "env": "misto",
  "titulo": "Mapa Misto · seletor calibrado · ESP32",
  "nota": "Coloque o robô sobre a linha para calibrar os sensores IR. Troca automática de rede em piso claro ou escuro. Avaliado em 96 corridas, com avanço médio de 13,6 m.",
  "quando": "2026-12-20 11:55",
  "alvo": "esp32",
  "arquivo": "misto_seletor_calibrado_esp32",
  "sem_pt": true,
  "acerto": 27.1,
  "mortes": 70,
  "episodios": 96,
  "params": 4662,
  "fps": 0,
  "ino_dif": 0.0014,
  "ino_ok": true
 }
];
