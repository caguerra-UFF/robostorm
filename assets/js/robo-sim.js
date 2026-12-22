(function (global) {
  'use strict';

  var ABORT_TAG = '__ROBOSTORM_ABORT__';

  function createAbortError() {
    var err = new Error(ABORT_TAG);
    err.isRoboStormAbort = true;
    return err;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  // ==================== 0. CATÁLOGOS DE HARDWARE & ENERGIA ====================

  var SENSORS_LIST = [
    { id: 'tcrt5000', estoque: true, nome: 'IR TCRT5000 (Linha/Borda)', curto: 'IR', ma: 15, kind: 'ir', modes: ['analog', 'digital'], defaultMode: 'analog', hasAngle: false, color: '#0EA5E9', img: 'assets/img/sensores/tcrt5000.jpg', desc: 'Seguidor de linha/borda IR · 2–15 mm' },
    { id: 'qtr1a', estoque: false, nome: 'IR QTR-1A Alta Resp.', curto: 'QTR', ma: 17, kind: 'ir', modes: ['analog', 'digital'], defaultMode: 'analog', hasAngle: false, color: '#38BDF8', img: 'assets/img/sensores/qtr1a.jpg', desc: 'IR analógico compacto de alta resposta' },
    { id: 'hcsr04', estoque: true, nome: 'Ultrassom HC-SR04', curto: 'US', ma: 15, kind: 'dist', maxCm: 400, minCm: 2, coneRad: 0.268, modes: ['pulse', 'analog', 'digital'], defaultMode: 'pulse', hasAngle: true, color: '#22D3EE', img: 'assets/img/sensores/hcsr04.jpg', desc: 'Ultrassom 2 olhos · 2–400 cm · cone 30°',
      // feixe: cone de 30° (datasheet "measuring angle 30°", "effectual angle <15°"); eco especular (som ricocheteia em parede inclinada)
      feixe: { raios: 11, meiaPotGraus: 10, alcanceRefCm: 360, reflexao: 'especular', ruidoCm: 0.3, ruidoRel: 0.01, semEcoUs: 38000 } },
    { id: 'vl53l0x', estoque: false, nome: 'Laser ToF VL53L0X', curto: 'ToF', ma: 19, kind: 'dist', maxCm: 200, minCm: 3, coneRad: 0.222, modes: ['analog', 'digital', 'pulse'], defaultMode: 'analog', hasAngle: true, color: '#A855F7', img: 'assets/img/sensores/vl53l0x.jpg', desc: 'Laser Time-of-Flight · 3–200 cm · campo de visão 25°',
      // feixe: FoV 25° (datasheet ST); luz infravermelha reflete difusa; erro ~3%
      feixe: { raios: 9, meiaPotGraus: 8, alcanceRefCm: 200, reflexao: 'difusa', ruidoCm: 0.5, ruidoRel: 0.03, semEcoUs: 0 } },
    { id: 'gp2y0a21', estoque: false, nome: 'IR Distância Sharp GP2Y0A21', curto: 'SHP', ma: 30, kind: 'dist', maxCm: 80, minCm: 10, coneRad: 0.09, modes: ['analog'], defaultMode: 'analog', hasAngle: true, color: '#F472B6', img: '', desc: 'IR analógico por triangulação · 10–80 cm · tensão sobe quando o alvo chega perto',
      // datasheet Sharp: ~2,3 V a 10 cm, ~0,4 V a 80 cm, pico ~3 V perto de 7 cm e queda abaixo disso; feixe estreito
      curva: 'sharp', feixe: { raios: 5, meiaPotGraus: 3, alcanceRefCm: 90, reflexao: 'difusa', ruidoCm: 0.5, ruidoRel: 0.02, semEcoUs: 0 } },
    { id: 'e18d80', estoque: false, nome: 'IR Obstáculo E18-D80NK', curto: 'OBS', ma: 25, kind: 'prox', triggerCm: 35, coneRad: 0.087, modes: ['digital', 'analog'], defaultMode: 'digital', hasAngle: true, color: '#F59E0B', img: 'assets/img/sensores/e18d80.jpg', desc: 'Tubo IR ajustável p/ obstáculos · até 35 cm (alvo claro e grande)',
      // feixe estreito com lente (±5°); dispara pela luz refletida: objeto pequeno só dispara mais perto
      feixe: { raios: 5, meiaPotGraus: 3, alcanceRefCm: 40, reflexao: 'difusa', ruidoCm: 0, ruidoRel: 0.03 } },
    { id: 'bumper', estoque: true, nome: 'Fim de Curso (Bumper)', curto: 'SW', ma: 1, kind: 'touch', modes: ['digital'], defaultMode: 'digital', hasAngle: false, color: '#10B981', img: 'assets/img/sensores/bumper.jpg', desc: 'Chave mecânica com haste de contato' },
    { id: 'mpu6050', estoque: true, nome: 'Giroscópio MPU-6050 (Yaw)', curto: 'GYRO', ma: 4, kind: 'gyro', modes: ['gyro', 'analog'], defaultMode: 'gyro', hasAngle: false, color: '#FACC15', img: '', desc: 'IMU 6 eixos (I2C) · mede ângulo acumulado (yaw) para evitar giro de 180°' }
  ];

  var MOTORS_LIST = [
    { id: 'tt200', nome: 'TT Amarelo 1:48 (200 RPM · 160mA)', speedPx: 142, pushForce: 1.0, stallMa: 160, idleMa: 15, tauS: 0.10 },
    { id: 'n20_1000', nome: 'N20 Metal (1000 RPM · 240mA)', speedPx: 215, pushForce: 0.85, stallMa: 240, idleMa: 20, tauS: 0.06 },
    { id: 'jga25_sumo', nome: 'JGA25 Alto Torque (Sumô · 650mA)', speedPx: 165, pushForce: 2.4, stallMa: 650, idleMa: 35, tauS: 0.15 },
    { id: 'coreless_pro', nome: 'Coreless Turbo (1500 RPM · 420mA)', speedPx: 255, pushForce: 1.25, stallMa: 420, idleMa: 25, tauS: 0.05 }
  ];

  var DRIVES_LIST = [
    { id: '2wd-traseira', nome: '2WD Traseira', axleFwd: -10, motorCount: 2, pushMult: 1.0 },
    { id: '2wd-dianteira', nome: '2WD Dianteira', axleFwd: 10, motorCount: 2, pushMult: 1.0 },
    { id: '4wd', nome: '4WD (4 Rodas)', axleFwd: 0, motorCount: 4, pushMult: 1.65 }
  ];

  var BATTERIES_LIST = [
    { id: 'lipo_2s_450', nome: 'LiPo 2S 450 mAh (7.4V)', mah: 450, volts: 7.4 },
    { id: 'lipo_3s_850', nome: 'LiPo 3S 850 mAh (11.1V)', mah: 850, volts: 11.1 },
    { id: 'liion_2s_2200', nome: '2x 18650 2200 mAh (7.4V)', mah: 2200, volts: 7.4 },
    { id: 'lipo_3s_2200', nome: 'LiPo 3S 2200 mAh (11.1V)', mah: 2200, volts: 11.1 },
    { id: 'aa_4x_1500', nome: '4x Pilhas AA 1500 mAh (6V)', mah: 1500, volts: 6.0 }
  ];

  var PINS_LIST = [
    'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7',
    'D2', 'D3', 'D4', 'D7', 'D8', 'D11', 'D12', 'D13', 'I2C'
  ];

  function indexById(arr) {
    var map = {};
    arr.forEach(function (it) { map[it.id] = it; });
    return map;
  }

  var SENSORS_BY_ID = indexById(SENSORS_LIST);
  var MOTORS_BY_ID = indexById(MOTORS_LIST);
  var DRIVES_BY_ID = indexById(DRIVES_LIST);
  var BATTERIES_BY_ID = indexById(BATTERIES_LIST);

  var uidSeq = 1;
  function nextUid() {
    return 's' + (uidSeq++);
  }

  function normalizePinLabel(pinArg, preferAnalog) {
    if (pinArg === undefined || pinArg === null || pinArg === false) return null;
    if (typeof pinArg === 'string') {
      var up = pinArg.trim().toUpperCase();
      if (up === 'I2C' || up === 'SDA' || up === 'SCL') return 'I2C';
      if (/^A[0-7]$/.test(up)) return up;
      if (/^D([0-9]|1[0-3])$/.test(up)) return up;
      var asNum = Number(up);
      if (!isNaN(asNum)) pinArg = asNum;
      else return null;
    }
    var n = Number(pinArg);
    if (isNaN(n)) return null;
    if (n >= 14 && n <= 21) return 'A' + (n - 14);
    if (preferAnalog && n >= 0 && n <= 7) return 'A' + n;
    if (n >= 0 && n <= 13) return 'D' + n;
    return null;
  }

  // ==================== 1. TRANSPILER ARDUINO -> JS ASYNC ====================

  var C_TYPES_RE = '(?:unsigned\\s+)?(?:void|int|float|double|bool|boolean|long|byte|char|short|String|uint8_t|uint16_t|int16_t|uint32_t|int32_t|size_t)';

  function stripCommentsAndMaskStrings(source) {
    var strings = [];
    var out = '';
    var i = 0;
    var n = source.length;
    while (i < n) {
      var ch = source[i];
      var next = i + 1 < n ? source[i + 1] : '';

      if (ch === '/' && next === '/') {
        i += 2;
        while (i < n && source[i] !== '\n') i++;
        continue;
      }

      if (ch === '/' && next === '*') {
        i += 2;
        while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
          if (source[i] === '\n') out += '\n';
          i++;
        }
        i += 2;
        continue;
      }

      if (ch === '"' || ch === "'") {
        var quote = ch;
        var lit = ch;
        i++;
        while (i < n) {
          var c = source[i];
          lit += c;
          i++;
          if (c === '\\' && i < n) {
            lit += source[i];
            i++;
            continue;
          }
          if (c === quote) break;
        }
        var idx = strings.length;
        strings.push(lit);
        out += '__RS_STR_' + idx + '__';
        continue;
      }

      out += ch;
      i++;
    }
    return { code: out, strings: strings };
  }

  function restoreStrings(code, strings) {
    return code.replace(/__RS_STR_(\d+)__/g, function (_, idx) {
      return strings[Number(idx)] || '""';
    });
  }

  function inferSensorFromHint(symName, pinLabel, accessMode) {
    var nm = symName || '';
    if (pinLabel === 'I2C' || accessMode === 'gyro' || /gyro|giro|mpu|imu|yaw/i.test(nm)) {
      return { typeId: 'mpu6050', mode: 'gyro' };
    }
    if (/bumper|fim|curso|chave|botao|button|switch|toque|colisao/i.test(nm)) {
      return { typeId: 'bumper', mode: 'digital' };
    }
    if (/obs|e18|prox/i.test(nm)) {
      return { typeId: 'e18d80', mode: accessMode === 'analog' ? 'analog' : 'digital' };
    }
    if (/tof|laser|vl53|lidar/i.test(nm)) {
      return { typeId: 'vl53l0x', mode: accessMode === 'digital' ? 'digital' : 'analog' };
    }
    if (/qtr/i.test(nm)) {
      return { typeId: 'qtr1a', mode: accessMode === 'digital' ? 'digital' : 'analog' };
    }
    if (/echo|ultra|sonar|\bus\b/i.test(nm) || accessMode === 'pulse') {
      return { typeId: 'hcsr04', mode: 'pulse' };
    }
    if (accessMode === 'pullup') {
      return { typeId: 'bumper', mode: 'digital' };
    }
    if (/^A[0-7]$/.test(pinLabel)) {
      return { typeId: 'tcrt5000', mode: accessMode === 'digital' ? 'digital' : 'analog' };
    }
    return { typeId: 'tcrt5000', mode: 'digital' };
  }

  function detectMetadata(rawSource) {
    var masked = preprocessar(stripCommentsAndMaskStrings(rawSource).code.replace(/\r\n?/g, '\n'));
    var pinSet = {};
    var symToPin = {};
    var pinToSym = {};

    function registerSym(sym, rawPin, preferAnalog) {
      if (!sym) return;
      var norm = normalizePinLabel(rawPin, preferAnalog);
      if (!norm) return;
      symToPin[sym] = norm;
      if (!pinToSym[norm]) pinToSym[norm] = sym;
    }

    var defRe = /#\s*define\s+([A-Za-z_]\w*)\s+((?:A[0-7])|(?:D\d+)|\d+)\b/g;
    var dm;
    while ((dm = defRe.exec(masked)) !== null) {
      registerSym(dm[1], dm[2], /^A[0-7]$/i.test(dm[2]));
    }

    var varPinRe = /\b(?:const\s+)?(?:int|byte|uint8_t)\s+([A-Za-z_]\w*)\s*=\s*((?:A[0-7])|(?:D\d+)|\d+)\b/g;
    var vm;
    while ((vm = varPinRe.exec(masked)) !== null) {
      registerSym(vm[1], vm[2], /^A[0-7]$/i.test(vm[2]));
    }

    function resolveArgToPin(argStr, preferAnalog) {
      var tok = String(argStr || '').trim();
      if (!tok) return { pin: null, sym: '' };
      if (/^LED_BUILTIN$/.test(tok)) return { pin: 'D13', sym: 'LED_BUILTIN' };
      if (symToPin[tok]) return { pin: symToPin[tok], sym: tok };
      var norm = normalizePinLabel(tok, preferAnalog);
      return { pin: norm, sym: pinToSym[norm] || '' };
    }

    var afMotorsList = [];
    var afRe = /\bAF_DCMotor\s+([A-Za-z_]\w*)\s*\(\s*(\d+)\s*(?:,[^)]*)?\)/g;
    var afm;
    while ((afm = afRe.exec(masked)) !== null) {
      var chNum = Number(afm[2]) || 1;
      var mName = afm[1];
      var mSide = (chNum === 1 || chNum === 2 || /E|esq|left|FL|RL|FE|TE/i.test(mName)) ? 'left' : 'right';
      afMotorsList.push({ name: mName, ch: chNum, side: mSide });
    }

    var hasExtraHBridge = /\b(?:IN[5-8]|M[34][AB])\b/.test(masked);
    var hasBasicHBridge = /\b(?:IN[1-4]|M[12][AB])\b/.test(masked);

    var leftCount = 0;
    var rightCount = 0;
    if (afMotorsList.length > 0) {
      afMotorsList.forEach(function (m) {
        if (m.side === 'left') leftCount++;
        else rightCount++;
      });
    } else if (hasBasicHBridge || hasExtraHBridge) {
      if (/\b(?:IN1|IN2|M1A|M1B)\b/.test(masked)) leftCount++;
      if (/\b(?:IN5|IN6|M3A|M3B)\b/.test(masked)) leftCount++;
      if (/\b(?:IN3|IN4|M2A|M2B)\b/.test(masked)) rightCount++;
      if (/\b(?:IN7|IN8|M4A|M4B)\b/.test(masked)) rightCount++;
    }

    var detectedMotorLayout = {
      leftCount: leftCount,
      rightCount: rightCount,
      total: leftCount + rightCount,
      afMotors: afMotorsList
    };

    var detectedDriveId = (leftCount >= 2 && rightCount >= 2)
      ? '4wd'
      : (detectedMotorLayout.total >= 1 ? '2wd' : null);

    var motorPinSet = {};
    ['IN1', 'IN2', 'IN3', 'IN4', 'IN5', 'IN6', 'IN7', 'IN8', 'ENA', 'ENB', 'ENC', 'END', 'M1A', 'M1B', 'M2A', 'M2B', 'M3A', 'M3B', 'M4A', 'M4B', 'TRIG', 'trigPin', 'TRIG_E', 'TRIG_C', 'TRIG_D', 'TRIG_L', 'TRIG_R', 'BUZZER', 'BUZ', 'buzzerPin'].forEach(function (mSym) {
      if (symToPin[mSym]) motorPinSet[symToPin[mSym]] = true;
    });

    var trigPin = symToPin.TRIG || symToPin.trigPin || null;
    if (!trigPin) {
      var trigMatch = masked.match(/\b(?:TRIG|trigPin)\s*=\s*(D?\d+)/);
      if (trigMatch) trigPin = normalizePinLabel(trigMatch[1], false);
    }

    var arrMatch = masked.match(/\b(?:sensores|SENSORES_IR)\s*\[\s*[^\]]*\]\s*=\s*\{([\s\S]*?)\}\s*;/i);
    var loopArrMatch = masked.match(/for\s*\([^;]*;\s*[A-Za-z_]\w*\s*<\s*(\d+)\s*;[^)]*\)\s*\{[\s\S]*?\banalogRead\s*\(\s*(?:sensores|SENSORES_IR)\s*\[/i);
    var maskedForPins = masked;
    if (arrMatch) {
      var arrPins = [];
      var itemRe = /\bA([0-7])\b/g;
      var am;
      while ((am = itemRe.exec(arrMatch[1])) !== null) {
        arrPins.push(Number(am[1]));
      }
      var limitCount = loopArrMatch ? clamp(Number(loopArrMatch[1]), 0, arrPins.length) : arrPins.length;
      for (var ai = 0; ai < limitCount; ai++) {
        pinSet[arrPins[ai]] = true;
      }
      maskedForPins = masked.replace(arrMatch[0], '');
    }

    var analogMatches = maskedForPins.match(/\bA([0-7])\b/g);
    if (analogMatches) {
      analogMatches.forEach(function (tok) {
        pinSet[Number(tok.slice(1))] = true;
      });
    }

    var loopOffsetRe = /for\s*\([^;]*;\s*[A-Za-z_]\w*\s*<\s*(\d+)\s*;[^)]*\)\s*\{[\s\S]*?\banalogRead\s*\(\s*A0\s*\+/g;
    var lm;
    while ((lm = loopOffsetRe.exec(masked)) !== null) {
      var n = clamp(Number(lm[1]), 0, 8);
      for (var k = 0; k < n; k++) pinSet[k] = true;
    }

    var sensorPins = Object.keys(pinSet).map(Number).sort(function (a, b) { return a - b; });
    var hasUltrasonic = /\bpulseIn\b|\bTRIG\b|\bECHO\b/i.test(masked);
    var echoPinLabel = symToPin.ECHO || symToPin.echoPin || null;
    if (!echoPinLabel) {
      var echoMatch = masked.match(/\b(?:ECHO|echoPin)\s*=\s*(D?\d+)/);
      echoPinLabel = echoMatch ? normalizePinLabel(echoMatch[1], false) : 'D12';
    }

    var sensorByPin = {};
    var detectedSensors = [];
    function upsertSensor(pinLabel, symName, accessMode) {
      if (!pinLabel || motorPinSet[pinLabel]) return;
      var guessed = inferSensorFromHint(symName || pinToSym[pinLabel] || '', pinLabel, accessMode);
      if (sensorByPin[pinLabel]) {
        if (sensorByPin[pinLabel].mode !== 'pulse' && guessed.typeId === 'bumper') {
          sensorByPin[pinLabel].typeId = 'bumper';
          sensorByPin[pinLabel].mode = 'digital';
        }
        return;
      }
      var entry = {
        pin: pinLabel,
        typeId: guessed.typeId,
        mode: guessed.mode,
        sym: symName || pinToSym[pinLabel] || ''
      };
      sensorByPin[pinLabel] = entry;
      detectedSensors.push(entry);
    }

    // 1. Analog pins (A0-A7)
    for (var si = 0; si < sensorPins.length; si++) {
      var aPin = 'A' + sensorPins[si];
      upsertSensor(aPin, pinToSym[aPin] || '', 'analog');
    }

    // 2. Ultrasonic pulseIn(...)
    var pulseRe = /\bpulseIn\s*\(\s*([A-Za-z0-9_]+)\s*,/g;
    var pm;
    while ((pm = pulseRe.exec(masked)) !== null) {
      var pRes = resolveArgToPin(pm[1], false);
      if (pRes.pin) {
        echoPinLabel = pRes.pin;
        upsertSensor(pRes.pin, pRes.sym || 'ECHO', 'pulse');
      }
    }

    // 3. digitalRead(...)
    var digRe = /\bdigitalRead\s*\(\s*([A-Za-z0-9_]+)\s*\)/g;
    var dr;
    while ((dr = digRe.exec(masked)) !== null) {
      var dRes = resolveArgToPin(dr[1], false);
      if (dRes.pin && (!sensorByPin[dRes.pin])) {
        upsertSensor(dRes.pin, dRes.sym, 'digital');
      }
    }

    // 4. pinMode(arg, INPUT_PULLUP | INPUT)
    var pmRe = /\bpinMode\s*\(\s*([A-Za-z0-9_]+)\s*,\s*(INPUT_PULLUP|INPUT)\s*\)/g;
    var pmm;
    while ((pmm = pmRe.exec(masked)) !== null) {
      var mRes = resolveArgToPin(pmm[1], false);
      if (mRes.pin) {
        upsertSensor(mRes.pin, mRes.sym, pmm[2] === 'INPUT_PULLUP' ? 'pullup' : 'digital');
      }
    }

    // Fallback: only add default ECHO pin if no distance sensor was found via pulseIn/digitalRead/pinMode
    var hasDistDetected = detectedSensors.some(function (s) {
      return s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80';
    });
    if (hasUltrasonic && !hasDistDetected && !sensorByPin[echoPinLabel]) {
      upsertSensor(echoPinLabel || 'D12', 'ECHO', 'pulse');
    }

    // 4b. Gyroscope (MPU-6050 / I2C yaw API)
    if (/\b(?:lerGiroGraus|gyroYaw|lerGiroVel|zerarGiro|gyroReset|MPU6050)\b/.test(masked)) {
      upsertSensor('I2C', 'MPU6050', 'gyro');
    }

    // 5. Extra basic actuators (LED / Buzzer)
    var detectedActuators = [];
    var actByKey = {};
    function addActuator(type, pinLabel, symName) {
      if (!pinLabel) return;
      var k = type + ':' + pinLabel;
      if (actByKey[k]) return;
      actByKey[k] = true;
      detectedActuators.push({ type: type, pin: pinLabel, name: symName || '' });
    }
    var toneRe = /\btone\s*\(\s*([A-Za-z0-9_]+)/g;
    var tm;
    while ((tm = toneRe.exec(masked)) !== null) {
      var tRes = resolveArgToPin(tm[1], false);
      if (tRes.pin) addActuator('buzzer', tRes.pin, tRes.sym || 'Buzzer');
    }
    var dwRe = /\b(?:digitalWrite|analogWrite)\s*\(\s*([A-Za-z0-9_]+)/g;
    var dwm;
    while ((dwm = dwRe.exec(masked)) !== null) {
      var argName = dwm[1];
      if (/^LED_BUILTIN$/i.test(argName) || /^LED/i.test(argName)) {
        var lRes = resolveArgToPin(argName, false);
        if (lRes.pin) addActuator('led', lRes.pin, lRes.sym || 'LED');
      } else if (/BUZ/i.test(argName)) {
        var bRes = resolveArgToPin(argName, false);
        if (bRes.pin) addActuator('buzzer', bRes.pin, bRes.sym || 'Buzzer');
      }
    }

    var driver = afMotorsList.length > 0
      ? 'AFMotor (Shield L293D)'
      : (hasBasicHBridge || hasExtraHBridge ? 'Ponte H (L298N)' : 'Genérico');

    return {
      sensorPins: sensorPins,
      sensorCount: detectedSensors.length,
      detectedSensors: detectedSensors,
      hasUltrasonic: hasUltrasonic,
      echoPinLabel: echoPinLabel || 'D12',
      trigPin: trigPin,
      driver: driver,
      detectedDriveId: detectedDriveId,
      detectedMotorLayout: detectedMotorLayout,
      motorCount: detectedMotorLayout.total || 2,
      afMotorsCount: afMotorsList.length,
      hasExtraHBridge: hasExtraHBridge,
      detectedActuators: detectedActuators
    };
  }

  function formatSensorsSummary(sensors) {
    if (!sensors || !sensors.length) return 'Nenhum sensor ativo';
    return sensors.length + (sensors.length === 1 ? ' sensor (' : ' sensores (') +
      sensors.map(function (s) { return s.pin; }).join(', ') + ')';
  }

  function formatRuntimeError(err) {
    var msg = err && err.message ? err.message : String(err);
    var refMatch = msg.match(/^([A-Za-z_]\w*)\s+is not defined$/);
    if (refMatch) {
      return "Erro em execução: '" + refMatch[1] + "' não está definido (verifique se removeu um sensor/variável que ainda está sendo usado no código).";
    }
    return 'Erro em execução: ' + msg;
  }

  function explainArduinoLine(trimmed) {
    if (!trimmed) return '';
    if (/^(\/\/|\/\*|\*|\*\/|\{|\}|else\s*\{?$|;$)/.test(trimmed)) {
      if (trimmed === 'else {' || trimmed === 'else') return 'Caso nenhuma condição anterior seja verdadeira';
      return '';
    }
    if (/^#\s*include\s*<AFMotor\.h>/.test(trimmed)) return 'Importa a biblioteca da Shield de motores L293D (AFMotor)';
    if (/^#\s*include/.test(trimmed)) return 'Importa biblioteca externa do Arduino';
    var defSensor = trimmed.match(/^#\s*define\s+([A-Za-z_]\w*)\s+((?:A[0-7])|(?:D\d+)|\d+)/);
    if (defSensor) return 'Define o pino ' + defSensor[2] + ' com o apelido ' + defSensor[1];
    if (/^#\s*define\s+/.test(trimmed)) return 'Define constante de pré-processador';
    var afMatch = trimmed.match(/^AF_DCMotor\s+([A-Za-z_]\w*)\s*\(\s*(\d+)\s*\)/);
    if (afMatch) {
      var lado = (Number(afMatch[2]) <= 2 || /E|esq|left/i.test(afMatch[1])) ? 'esquerdo' : 'direito';
      return 'Cria o motor ' + lado + ' (' + afMatch[1] + ') ligado no canal M' + afMatch[2] + ' da Shield';
    }
    if (/^const\s+int\s+IN[1-4]\b/.test(trimmed)) return 'Define pino de saída digital/PWM para a ponte H L298N';
    if (/^const\s+int\s+(TRIG|ECHO|trigPin|echoPin)\b/i.test(trimmed)) return 'Define pino do sensor ultrassônico de distância';
    if (/sensores\s*\[/.test(trimmed)) return 'Vetor com os pinos dos sensores usados';
    if (/\blimite\s*=/.test(trimmed)) return 'Limiar IR: valores abaixo distinguem branco, acima distinguem preto';
    if (/\bvelocidadeBase\s*=/.test(trimmed)) return 'Velocidade base dos motores em linha reta (0 a 255)';
    if (/\b(ganhoCurva|kp)\s*=/.test(trimmed)) return 'Ganho proporcional usado para corrigir a direção na curva';
    if (/\bvelocidadeRe\s*=/.test(trimmed)) return 'Potência dos motores ao dar ré (0 a 255)';
    if (/\bvelocidadeCurva\s*=/.test(trimmed)) return 'Potência dos motores ao girar/curvar (0 a 255)';
    if (/\bvelocidade\s*=/.test(trimmed)) return 'Potência padrão dos motores PWM (0 a 255)';
    if (/\bvelBusca\s*=/.test(trimmed)) return 'Velocidade de giro enquanto procura o oponente';
    if (/\bvelAtaque\s*=/.test(trimmed)) return 'Velocidade máxima ao avançar contra o oponente';
    if (/\btempoRe\s*=/.test(trimmed)) return 'Duração da manobra de ré em milissegundos';
    if (/\btempoCurva\s*=/.test(trimmed)) return 'Duração da manobra de curva em milissegundos';
    if (/^void\s+setup\s*\(/.test(trimmed)) return 'Configuração inicial executada uma única vez ao ligar';
    if (/^void\s+loop\s*\(/.test(trimmed)) return 'Ciclo principal repetido continuamente pelo Arduino';
    if (/^void\s+frente\s*\(/.test(trimmed)) return 'Função de movimento: acelera os motores para frente';
    if (/^void\s+re\s*\(/.test(trimmed)) return 'Função de movimento: inverte os motores para dar ré';
    if (/^void\s+virarDireita\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô para a direita';
    if (/^void\s+virarEsquerda\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô para a esquerda';
    if (/^void\s+parar\s*\(/.test(trimmed)) return 'Função de movimento: desliga os motores (parada)';
    if (/^void\s+mover\s*\(/.test(trimmed)) return 'Função auxiliar: aplica velocidades independentes (esquerda/direita)';
    if (/^void\s+girar\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô no próprio eixo';
    if (/Serial\.begin\s*\(/.test(trimmed)) return 'Inicia a comunicação serial com o computador (9600 bps)';
    if (/Serial\.println?\s*\(/.test(trimmed)) return 'Envia leitura/texto de depuração para o Monitor Serial';
    if (/pinMode\s*\(/.test(trimmed)) return 'Configura o pino como entrada (INPUT) ou saída (OUTPUT)';
    if (/\.setSpeed\s*\(/.test(trimmed)) return 'Ajusta a velocidade PWM do motor (0 a 255)';
    if (/\.run\s*\(\s*FORWARD/.test(trimmed)) return 'Aciona o motor para girar para frente';
    if (/\.run\s*\(\s*BACKWARD/.test(trimmed)) return 'Aciona o motor para girar para trás (ré)';
    if (/\.run\s*\(\s*RELEASE/.test(trimmed)) return 'Libera/desliga o motor selecionado';
    if (/analogRead\s*\(/.test(trimmed) && /<\s*limite/.test(trimmed)) return 'Lê o sensor na porta analógica e verifica piso branco (< limite)';
    if (/analogRead\s*\(/.test(trimmed) && />\s*limite/.test(trimmed)) return 'Lê o sensor na porta analógica e verifica faixa preta (> limite)';
    if (/analogRead\s*\(/.test(trimmed)) return 'Lê valor analógico do sensor (0 a 1023)';
    if (/digitalRead\s*\(/.test(trimmed)) return 'Lê estado digital da porta (HIGH = 1 ou LOW = 0)';
    if (/pulseIn\s*\(/.test(trimmed)) return 'Mede o pulso do sensor de distância e converte para centímetros';
    if (/\b(?:lerGiroGraus|gyroYaw)\s*\(/.test(trimmed)) return 'Lê o ângulo acumulado pelo giroscópio MPU-6050 em graus';
    if (/\blerGiroVel\s*\(/.test(trimmed)) return 'Lê a velocidade angular do giroscópio (°/s)';
    if (/\b(?:zerarGiro|gyroReset)\s*\(/.test(trimmed)) return 'Zera a referência de ângulo do giroscópio no rumo atual';
    if (/analogWrite\s*\(/.test(trimmed)) return 'Envia sinal PWM para controlar a velocidade do motor';
    if (/digitalWrite\s*\(/.test(trimmed)) return 'Define o pino digital como ligado (HIGH) ou desligado (LOW)';
    if (/constrain\s*\(/.test(trimmed)) return 'Limita o valor dentro da faixa segura (-255 a 255)';
    if (/bool\s+branco/.test(trimmed) && /<\s*limite/.test(trimmed)) return 'Verdadeiro quando o sensor está sobre a faixa branca';
    if (/bool\s+brancoEsquerda/.test(trimmed)) return 'Verdadeiro se qualquer sensor do grupo esquerdo ver branco';
    if (/bool\s+brancoDireita/.test(trimmed)) return 'Verdadeiro se qualquer sensor do grupo direito ver branco';
    if (/^for\s*\(/.test(trimmed)) return 'Laço de repetição para percorrer os sensores em sequência';
    if (/^(else\s+)?if\s*\(/.test(trimmed)) return 'Decisão lógica baseada nas leituras dos sensores';
    if (/\bdelay\s*\(/.test(trimmed)) return 'Mantém a manobra atual pelo tempo informado (em ms)';
    return '';
  }

  function generateCommentedArduino(source) {
    var lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
    var header = [
      '// ============================================================',
      '// CÓDIGO COMENTADO AUTOMATICAMENTE (baseado no código ativo)',
      '// ============================================================'
    ];
    var inBlockComment = false;
    var out = lines.map(function (line) {
      var trimmed = line.trim();
      if (!trimmed) return line;
      if (inBlockComment) {
        if (/\*\//.test(trimmed)) inBlockComment = false;
        return line;
      }
      if (/^\/\*/.test(trimmed)) {
        if (!/\*\//.test(trimmed)) inBlockComment = true;
        return line;
      }
      if (/^\/\//.test(trimmed) || /\/\/(?![^"]*"[^"]*$)/.test(line)) {
        return line;
      }
      var note = explainArduinoLine(trimmed);
      if (!note) return line;
      var pad = line.length < 44 ? new Array(45 - line.length).join(' ') : '  ';
      return line + pad + '// ' + note;
    });
    return header.concat([''], out).join('\n');
  }

  function cleanParamList(paramsStr) {
    var trimmed = paramsStr.trim();
    if (!trimmed || trimmed === 'void') return '';
    return trimmed.split(',').map(function (p) {
      var s = p.trim();
      s = s.replace(/\bconst\b\s*/g, '');
      s = s.replace(new RegExp('^' + C_TYPES_RE + '\\s*[&*]?\\s*'), '');
      s = s.replace(/\[\s*\d*\s*\]/g, '');
      return s.trim();
    }).filter(Boolean).join(', ');
  }

  // Compilação condicional simples: guarda só o ramo ativo de #if/#ifdef/#ifndef/#elif/#else.
  // Macros conhecidas: as do próprio código (#define) e nenhuma da placa (CONFIG_*, ESP32...).
  function preprocessar(code) {
    var linhas = code.split('\n');
    var def = {};
    var pilha = []; // { ativo, jaFoi, pai }
    function ativoAgora() { return pilha.every(function (p) { return p.ativo; }); }
    function avaliar(expr) {
      var e = expr.replace(/\/\/.*$/, '').trim();
      e = e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, function (_, a, b) { return def.hasOwnProperty(a || b) ? '1' : '0'; });
      e = e.replace(/[A-Za-z_]\w*/g, function (n) {
        if (!def.hasOwnProperty(n)) return '0';
        var v = String(def[n]).trim();
        return /^-?\d+$/.test(v) ? v : (v === '' ? '1' : '1');
      });
      if (!/^[\d\s()!&|<>=+\-*\/%]*$/.test(e)) return true;
      try { return Boolean(new Function('return (' + (e || '0') + ');')()); } catch (err) { return true; }
    }
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      var l = linhas[i];
      var m = /^[ \t]*#\s*(\w+)\s*(.*)$/.exec(l);
      if (!m) { out.push(ativoAgora() ? l : ''); continue; }
      var dir = m[1], resto = m[2];
      if (dir === 'ifdef' || dir === 'ifndef' || dir === 'if') {
        var pai = ativoAgora();
        var c = dir === 'if' ? avaliar(resto) : (def.hasOwnProperty(resto.trim().split(/\s/)[0]) === (dir === 'ifdef'));
        pilha.push({ ativo: pai && c, jaFoi: c, pai: pai });
        out.push('');
      } else if (dir === 'elif') {
        var topo = pilha[pilha.length - 1];
        if (topo) { var c2 = !topo.jaFoi && avaliar(resto); topo.ativo = topo.pai && c2; topo.jaFoi = topo.jaFoi || c2; }
        out.push('');
      } else if (dir === 'else') {
        var t2 = pilha[pilha.length - 1];
        if (t2) { t2.ativo = t2.pai && !t2.jaFoi; t2.jaFoi = true; }
        out.push('');
      } else if (dir === 'endif') {
        pilha.pop();
        out.push('');
      } else if (!ativoAgora()) {
        out.push('');
      } else if (dir === 'define') {
        var dm = /^(\w+)(?:\s+(.*))?$/.exec(resto);
        if (dm) def[dm[1]] = dm[2] === undefined ? '' : dm[2];
        out.push(l);
      } else if (dir === 'undef') {
        delete def[resto.trim()];
        out.push('');
      } else if (dir === 'error' || dir === 'warning' || dir === 'line') {
        out.push('');
      } else {
        out.push(l);
      }
    }
    return out.join('\n');
  }

  // enum { A, B = 5, C } -> constantes; "Tipo var" de um enum vira variável comum.
  function converterEnums(code) {
    var tipos = [];
    code = code.replace(/\b(typedef\s+)?enum\s+(?:class\s+)?(\w+)?\s*(?::\s*\w+\s*)?\{([^}]*)\}\s*(\w+)?\s*;/g, function (_, td, nome, itens, alias) {
      if (nome) tipos.push(nome);
      if (alias) tipos.push(alias);
      var v = -1;
      var defs = itens.split(',').map(function (it) { return it.trim(); }).filter(Boolean).map(function (it) {
        var mm = /^(\w+)\s*(?:=\s*(.+))?$/.exec(it);
        if (!mm) return null;
        if (mm[2] !== undefined) { var n = Number(mm[2]); v = isFinite(n) ? n : v + 1; } else v++;
        return mm[1] + ' = ' + (mm[2] !== undefined && !isFinite(Number(mm[2])) ? mm[2] : v);
      }).filter(Boolean);
      return defs.length ? 'const ' + defs.join(', ') + ';' : '';
    });
    tipos.forEach(function (t) {
      code = code.replace(new RegExp('(^|[^\\w.])(?:const\\s+)?' + t + '\\s+(?=[A-Za-z_]\\w*\\s*[=;,)])', 'g'), '$1int ');
      code = code.replace(new RegExp('(^|[\\n;{}])([ \\t]*)' + t + '(\\s+[A-Za-z_]\\w*\\s*\\()', 'g'), '$1$2int$3');
    });
    return code;
  }

  // ---------- Aritmética inteira do C ----------
  // O Arduino corta as casas decimais ao guardar num int (int e = 7 / 2 -> 3; return tempo / 58 -> cm inteiro).
  // Sem isso o simulador calcularia 3.5 e o código se comportaria diferente do robô real.
  function paraInteiroC(v) {
    var n = Number(v);
    return n < 0 ? Math.ceil(n) : Math.floor(n);
  }

  var TIPOS_INT_RE = '(?:unsigned\\s+)?(?:int|long|byte|short|word|uint8_t|uint16_t|int16_t|uint32_t|int32_t|size_t)';
  var TIPOS_FLOAT_RE = '(?:float|double)';

  // Fim da expressão que começa em i: para no ';', na ',' ou no ')' de fora.
  function fimExpressao(code, i) {
    var prof = 0;
    for (; i < code.length; i++) {
      var ch = code[i];
      if (ch === '(' || ch === '[' || ch === '{') prof++;
      else if (ch === ')' || ch === ']' || ch === '}') { if (prof === 0) return i; prof--; }
      else if ((ch === ';' || ch === ',') && prof === 0) return i;
    }
    return i;
  }

  // Nomes declarados com um tipo (inclui "int a = 1, b = 2;" e parâmetros).
  function nomesDoTipo(code, tipoRe) {
    var nomes = {};
    var re = new RegExp('(^|[^\\w.])' + tipoRe + '\\s+(?=[A-Za-z_])', 'g');
    var m;
    while ((m = re.exec(code)) !== null) {
      var i = m.index + m[0].length;
      while (true) {
        var mm = /^\s*\**\s*([A-Za-z_]\w*)/.exec(code.slice(i, i + 80));
        if (!mm || /^(?:int|long|float|double|unsigned|char|bool|byte|short|void|const)$/.test(mm[1])) break;
        var depois = code.slice(i + mm[0].length).match(/^\s*(.)/);
        if (depois && depois[1] === '(') break; // é função, não variável
        nomes[mm[1]] = true;
        var fim = fimExpressao(code, i + mm[0].length);
        if (code[fim] !== ',') break;
        // vírgula de "int a, b" (mesma declaração) ou de parâmetros "(int a, float b)": o próximo tem tipo?
        if (new RegExp('^,\\s*' + '(?:const\\s+)?' + '(?:unsigned\\s+)?(?:void|int|float|double|bool|boolean|long|byte|char|short|String|uint8_t|uint16_t|int16_t|uint32_t|int32_t|size_t|word)\\b').test(code.slice(fim, fim + 40))) break;
        i = fim + 1;
      }
    }
    return nomes;
  }

  function aplicarInteirosC(code) {
    // (int) x, (long)(a*b), (float) x
    var operando = '([A-Za-z_]\\w*(?:\\s*\\[[^\\]]*\\])*(?:\\s*\\((?:[^()]|\\([^()]*\\))*\\))?|\\d+(?:\\.\\d+)?|\\((?:[^()]|\\([^()]*\\))*\\))';
    code = code.replace(new RegExp('\\(\\s*' + TIPOS_INT_RE + '\\s*\\)\\s*' + operando, 'g'), '__hw.toInt($1)');
    code = code.replace(new RegExp('\\(\\s*' + TIPOS_FLOAT_RE + '\\s*\\)\\s*' + operando, 'g'), 'Number($1)');

    var ints = nomesDoTipo(code, TIPOS_INT_RE);
    var floats = nomesDoTipo(code, TIPOS_FLOAT_RE);
    var lista = Object.keys(ints).filter(function (n) { return !floats[n]; });

    // funções que devolvem inteiro: "return expr;" vira "return __hw.toInt(expr);"
    var fnIntRe = new RegExp('(^|[\\n;{}])[ \\t]*(?:static\\s+)?' + TIPOS_INT_RE + '\\s+([A-Za-z_]\\w*)\\s*\\([^)]*\\)\\s*\\{', 'g');
    var trechos = [];
    var m;
    while ((m = fnIntRe.exec(code)) !== null) {
      var ini = m.index + m[0].length;
      var prof = 1, k = ini;
      for (; k < code.length && prof > 0; k++) { if (code[k] === '{') prof++; else if (code[k] === '}') prof--; }
      trechos.push([ini, k]);
    }
    for (var t = trechos.length - 1; t >= 0; t--) {
      var corpo = code.slice(trechos[t][0], trechos[t][1]).replace(/\breturn\s+([^;]+);/g, 'return __hw.toInt($1);');
      code = code.slice(0, trechos[t][0]) + corpo + code.slice(trechos[t][1]);
    }

    if (!lista.length) return code;
    // atribuições a variáveis inteiras: x = e; x += e; v[i] = e; int x = e;
    var re = new RegExp('(^|[^\\w.$])(' + lista.join('|') + ')((?:\\s*\\[[^\\]]*\\])*)\\s*([-+*/%]?)=(?!=)', 'g');
    var out = '';
    var pos = 0;
    while ((m = re.exec(code)) !== null) {
      var antes = code.slice(Math.max(0, m.index + m[1].length - 1), m.index + m[1].length);
      if (/[<>!]/.test(antes)) continue;
      var rIni = m.index + m[0].length;
      var rFim = fimExpressao(code, rIni);
      var rhs = code.slice(rIni, rFim);
      if (/^\s*\{/.test(rhs) || !rhs.trim()) continue;
      var alvo = m[2] + m[3];
      var op = m[4];
      var novo = op
        ? m[1] + alvo + ' = __hw.toInt(' + alvo + ' ' + op + ' (' + rhs.trim() + '))'
        : m[1] + alvo + ' = __hw.toInt(' + rhs.trim() + ')';
      out += code.slice(pos, m.index) + novo;
      pos = rFim;
      re.lastIndex = rFim;
    }
    return out + code.slice(pos);
  }

  // nomes de bits dos registradores de timer (iom328p.h)
  var BITS_AVR = {
    CS00: 0, CS01: 1, CS02: 2, CS10: 0, CS11: 1, CS12: 2, CS20: 0, CS21: 1, CS22: 2,
    WGM00: 0, WGM01: 1, WGM02: 3, WGM10: 0, WGM11: 1, WGM12: 3, WGM13: 4, WGM20: 0, WGM21: 1, WGM22: 3,
    COM0A0: 6, COM0A1: 7, COM0B0: 4, COM0B1: 5, COM1A0: 6, COM1A1: 7, COM1B0: 4, COM1B1: 5,
    COM2A0: 6, COM2A1: 7, COM2B0: 4, COM2B1: 5, TOIE0: 0, TOIE1: 0, TOIE2: 0, OCIE0A: 1, OCIE1A: 1, OCIE2A: 1
  };

  // O nome que o autor deu ao pino diz onde o sensor fica (IR_SENSOR_RIGHT, sensorEsquerdo, traseiro_dir…).
  function ladoPeloNome(sym, off) {
    var nm = String(sym || '');
    if (!nm) return off;
    var o = { fwd: off.fwd, lat: off.lat };
    var dir = (/right|direit/i.test(nm) || /(^|_)dir(_|$|[A-Z0-9])/i.test(nm) || /[a-z]Dir([A-Z0-9_]|$)/.test(nm) || /[a-z0-9_]R$|(^|_)R(_|$)/.test(nm) || /(?:^|_)(?:D|DIR)(?:_|\d|$)/.test(nm) || /[a-z0-9]D$/.test(nm)) && !/esq|left/i.test(nm);
    var esq = (/left|esquerd/i.test(nm) || /(^|_)esq(_|$|[A-Z0-9])/i.test(nm) || /[a-z]Esq([A-Z0-9_]|$)/.test(nm) || /[a-z0-9_]L$|(^|_)L(_|$)/.test(nm) || /(?:^|_)(?:E|ESQ)(?:_|\d|$)/.test(nm) || /[a-z0-9]E$/.test(nm)) && !/direit|right/i.test(nm);
    var cen = /(centr|center|meio|middle|mid|frente|front)/i.test(nm);
    var tras = /(tras|traseir|back|rear)/i.test(nm);
    var base = Math.abs(o.lat) || 12;
    if (dir) o.lat = base; else if (esq) o.lat = -base; else if (cen) o.lat = 0;
    if (tras) o.fwd = -Math.abs(o.fwd || 22);
    return o;
  }

  function transpileArduino(source) {
    var meta = detectMetadata(source);
    var masked = stripCommentsAndMaskStrings(source);
    var code = masked.code;

    code = code.replace(/\r\n?/g, '\n');
    code = code.replace(/^[ \t]*#\s*include[^\n]*/gm, '');
    code = preprocessar(code);

    // Note: ignore #define D1..D8 ONLY when they collide with Arduino D-pin constants?
    // Wait: futebol_v2 only mentions D1=A0 inside /* block comment */, which is already stripped!
    // Still, allow user #define D1 A0 to override cleanly by destructuring only non-redefined D pins,
    // or putting D0..D13 on global/outer scope via with/let fallback. Even simpler: declare D0..D13 with `let` before user code only if user didn't declare them!
    code = code.replace(/^[ \t]*#\s*define[ \t]+[A-Za-z_]\w*\([^)]*\)[^\n]*/gm, '');
    code = code.replace(/^[ \t]*#\s*define[ \t]+([A-Za-z_]\w*)[ \t]+([^\n]+)/gm, function (_, name, val) {
      var cleanVal = val.trim().replace(/;+$/, '');
      return 'const ' + name + ' = ' + cleanVal + ';';
    });
    code = code.replace(/^[ \t]*#\s*(?:define|ifdef|ifndef|endif|if|else|elif|pragma)[^\n]*/gm, '');
    code = code.replace(/\b(?:RL_READ_F|pgm_read_float(?:_near)?)\s*\(\s*&?\s*((?:[^()]|\([^()]*\))+?)\s*\)/g, '$1');

    // literais binários do Arduino (binary.h: B0 … B11111111) e a macro _BV(bit) do AVR
    code = code.replace(/\bB([01]{1,8})\b/g, function (_, b) { return String(parseInt(b, 2)); });
    code = code.replace(/\b_BV\s*\(/g, '__hw.bv(');
    // registradores de timer do ATmega: viram campos de __hw.reg. Mudar o prescaler do Timer0 (TCCR0B)
    // acelera ou freia millis()/delay(), exatamente como acontece no chip.
    code = code.replace(/\b(TCCR[0-2][ABC]|OCR[0-2][AB]|TIMSK[0-2]|TCNT[0-2]|TIFR[0-2])\b/g, '__hw.reg.$1');

    code = converterEnums(code);
    // protótipos ("void ler(void);"): o JavaScript não precisa deles
    code = code.replace(new RegExp('(^|[\\n;}])[ \\t]*(?:static\\s+)?' + C_TYPES_RE + '\\s*[*&]?\\s+[A-Za-z_]\\w*\\s*\\([^)=;{]*\\)\\s*;', 'g'), '$1');
    code = code.replace(/\(\s*String\s*\)\s*([A-Za-z_]\w*(?:\s*\[[^\]]*\])*|\((?:[^()]|\([^()]*\))*\))/g, 'String($1)');
    code = aplicarInteirosC(code);

    code = code.replace(/\bAF_DCMotor\s+([A-Za-z_]\w*)\s*\(\s*([^)]+)\s*\)\s*;/g, function (_, name, ch) {
      return 'const ' + name + ' = __hw.createAFMotor(' + ch.trim() + ', "' + name + '");';
    });

    var fnNames = [];
    var fnDeclRe = new RegExp('(^|[\\n;{}])([ \\t]*)(?:static\\s+)?' + C_TYPES_RE + '\\s+([A-Za-z_]\\w*)\\s*\\(([^)]*)\\)\\s*\\{', 'g');
    var m;
    while ((m = fnDeclRe.exec(code)) !== null) {
      var fnName = m[3];
      if (fnNames.indexOf(fnName) === -1) fnNames.push(fnName);
    }

    code = code.replace(fnDeclRe, function (_, prefix, indent, name, params) {
      return prefix + indent + 'async function ' + name + '(' + cleanParamList(params) + ') {';
    });

    var initArrRe = new RegExp('(const\\s+)?(?:static\\s+)?' + C_TYPES_RE + '\\s+(?:(?:PROGMEM|RL_MEM)\\s+)?([A-Za-z_]\\w*)\\s*\\[\\s*[^\\]]*\\]\\s*(?:(?:PROGMEM|RL_MEM)\\s*)*=\\s*\\{([\\s\\S]*?)\\}\\s*;', 'g');
    code = code.replace(initArrRe, function (_, isConst, name, items) {
      return (isConst ? 'const ' : 'let ') + name + ' = [' + items + '];';
    });

    var uninitArrRe = new RegExp('(?:static\\s+)?(' + C_TYPES_RE + ')\\s+([A-Za-z_]\\w*)\\s*\\[\\s*([^\\]]+)\\s*\\]\\s*;', 'g');
    code = code.replace(uninitArrRe, function (_, typeStr, name, lenExpr) {
      var fillVal = /\bbool(?:ean)?\b/.test(typeStr) ? 'false' : '0';
      return 'let ' + name + ' = new Array(' + lenExpr.trim() + ').fill(' + fillVal + ');';
    });

    code = code.replace(/\bstatic\s+(?=(?:const\s+)?(?:unsigned\s+)?(?:int|float|double|bool|boolean|long|byte|char|short|String|uint8_t|uint16_t|int16_t)\b)/g, '');
    code = code.replace(new RegExp('\\bconst\\s+' + C_TYPES_RE + '\\s+(?=[A-Za-z_]\\w*)', 'g'), 'const ');
    code = code.replace(new RegExp('\\b' + C_TYPES_RE + '\\s+(?=[A-Za-z_]\\w*)', 'g'), 'let ');

    code = code.replace(/\b(\d+)[uUlL]+\b/g, '$1');
    code = code.replace(/\b(\d+\.\d+|\d+\.)[fF]\b/g, '$1');

    code = code.replace(/\(\s*(?:unsigned\s+)?(?:int|long|byte|short|uint8_t|uint16_t|int16_t)\s*\)/g, 'Math.trunc');
    code = code.replace(/\(\s*(?:float|double)\s*\)/g, 'Number');

    code = code.replace(/\bdelay\s*\(/g, 'await __hw.delay(');
    code = code.replace(/\bdelayMicroseconds\s*\(/g, 'await __hw.delayMicroseconds(');

    fnNames.forEach(function (name) {
      if (name === 'setup' || name === 'loop') return;
      var callRe = new RegExp('(^|[^.\\w$])(' + name + ')\\s*\\(', 'g');
      code = code.replace(callRe, function (full, before, id, offset, str) {
        var prefixWindow = str.slice(Math.max(0, offset - 20), offset + before.length);
        if (/async\s+function\s+$/.test(prefixWindow) || /function\s+$/.test(prefixWindow)) {
          return full;
        }
        return before + 'await ' + id + '(';
      });
    });

    code = code.replace(/\b(while|for)\s*\((?:[^()]|\([^()]*\))*\)\s*\{/g, function (match) {
      return match + ' await __hw.guard(); ';
    });
    code = code.replace(/\bdo\s*\{/g, 'do { await __hw.guard(); ');

    var dPinDefs = [];
    for (var dp = 0; dp <= 13; dp++) {
      var dName = 'D' + dp;
      var userDefines = new RegExp('\\b(?:const|let|var|function)\\s+' + dName + '\\b').test(code);
      if (!userDefines) dPinDefs.push(dName + ' = ' + dp);
    }

    code = restoreStrings(code, masked.strings);

    // nomes do Arduino que o próprio código redefine (ex.: #define FORWARD 1) ficam com a definição do código
    var nomesHw = ['HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'FORWARD', 'BACKWARD', 'BRAKE', 'RELEASE',
      'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'LED_BUILTIN', 'PI',
      'Serial', 'pinMode', 'digitalWrite', 'analogWrite', 'analogRead', 'digitalRead', 'pulseIn', 'tone', 'noTone',
      'lerGiroGraus', 'gyroYaw', 'lerGiroVel', 'zerarGiro', 'gyroReset', 'lerVerdeEsq', 'lerVerdeDir',
      'MOTOR12_64KHZ', 'MOTOR12_8KHZ', 'MOTOR12_2KHZ', 'MOTOR12_1KHZ', 'MOTOR34_64KHZ', 'MOTOR34_8KHZ', 'MOTOR34_1KHZ']
      .concat(Object.keys(BITS_AVR)).concat([
      'millis', 'micros', 'constrain', 'map', 'abs', 'fabs', 'fabsf', 'min', 'max', 'fminf', 'fmaxf', 'sq', 'sqrt', 'sqrtf', 'pow', 'exp', 'expf', 'sin', 'sinf', 'cos', 'cosf', 'tan', 'tanf', 'tanh', 'tanhf', 'atan2f', 'random', 'randomSeed'])
      .filter(function (n) { return !new RegExp('\\b(?:const|let|var|function)\\s+' + n + '\\b').test(code); });
    var runtimeHeader =
      'const { ' + nomesHw.join(', ') + ' } = __hw;\n' +
      (dPinDefs.length ? 'const ' + dPinDefs.join(', ') + ';\n' : '');

    var exportFooter =
      '\nreturn {\n' +
      '  setup: typeof setup === "function" ? setup : async function () {},\n' +
      '  loop: typeof loop === "function" ? loop : async function () {},\n' +
      '  pins: __hw.exportPins({\n' +
      '    IN1: typeof IN1 !== "undefined" ? IN1 : undefined,\n' +
      '    IN2: typeof IN2 !== "undefined" ? IN2 : undefined,\n' +
      '    IN3: typeof IN3 !== "undefined" ? IN3 : undefined,\n' +
      '    IN4: typeof IN4 !== "undefined" ? IN4 : undefined,\n' +
      '    IN5: typeof IN5 !== "undefined" ? IN5 : undefined,\n' +
      '    IN6: typeof IN6 !== "undefined" ? IN6 : undefined,\n' +
      '    IN7: typeof IN7 !== "undefined" ? IN7 : undefined,\n' +
      '    IN8: typeof IN8 !== "undefined" ? IN8 : undefined,\n' +
      '    ENA: typeof ENA !== "undefined" ? ENA : undefined,\n' +
      '    ENB: typeof ENB !== "undefined" ? ENB : undefined,\n' +
      '    ENC: typeof ENC !== "undefined" ? ENC : undefined,\n' +
      '    END: typeof END !== "undefined" ? END : undefined,\n' +
      '    M1A: typeof M1A !== "undefined" ? M1A : undefined,\n' +
      '    M1B: typeof M1B !== "undefined" ? M1B : undefined,\n' +
      '    M2A: typeof M2A !== "undefined" ? M2A : undefined,\n' +
      '    M2B: typeof M2B !== "undefined" ? M2B : undefined,\n' +
      '    M3A: typeof M3A !== "undefined" ? M3A : undefined,\n' +
      '    M3B: typeof M3B !== "undefined" ? M3B : undefined,\n' +
      '    M4A: typeof M4A !== "undefined" ? M4A : undefined,\n' +
      '    M4B: typeof M4B !== "undefined" ? M4B : undefined,\n' +
      '    TRIG: typeof TRIG !== "undefined" ? TRIG : (typeof trigPin !== "undefined" ? trigPin : undefined),\n' +
      '    ECHO: typeof ECHO !== "undefined" ? ECHO : (typeof echoPin !== "undefined" ? echoPin : undefined)\n' +
      '  })\n' +
      '};\n';

    var fullBody = runtimeHeader + code + exportFooter;

    try {
      var factory = new Function('__hw', fullBody);
      return { ok: true, factory: factory, meta: meta, js: fullBody };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : String(err),
        meta: meta,
        js: fullBody
      };
    }
  }

  // ==================== 2. ARENAS & SIMULADOR 2D MULTI-ROBÔ ====================

  var ARENA_W = 900;
  var ARENA_H = 588;
  var WHEELBASE = 34;
  var XRAY_W = 260;
  var XRAY_H = 340;
  var XRAY_CX = 130;
  var XRAY_CY = 178;
  var XRAY_SCALE = 3.6;

  // Futebol: cores das pontas do degradê do piso (luminância ~0,42 e ~0,06)
  var PISO_FUTEBOL_CLARO = '#666d78';
  var PISO_FUTEBOL_ESCURO = '#0d1118';

  function drawArenaPreset(ctx, preset) {
    ctx.save();
    ctx.clearRect(0, 0, ARENA_W, ARENA_H);

    if (preset === 'segue-linha') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(140, 100);
      ctx.lineTo(740, 100);
      ctx.bezierCurveTo(845, 100, 845, 290, 725, 305);
      ctx.bezierCurveTo(605, 320, 605, 488, 745, 488);
      ctx.lineTo(175, 488);
      ctx.bezierCurveTo(65, 488, 65, 100, 140, 100);
      ctx.closePath();
      ctx.stroke();
    } else if (preset === 'segue-linha-8') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var steps = 180;
      for (var s = 0; s <= steps; s++) {
        var t = (s / steps) * Math.PI * 2;
        var px = 450 + 345 * Math.sin(t);
        var py = 294 + 195 * Math.sin(2 * t);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (preset === 'segue-linha-90') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 10;
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(110, 95);
      ctx.lineTo(430, 95);
      ctx.lineTo(430, 220);
      ctx.lineTo(620, 220);
      ctx.lineTo(620, 95);
      ctx.lineTo(795, 95);
      ctx.lineTo(795, 495);
      ctx.lineTo(540, 495);
      ctx.lineTo(540, 365);
      ctx.lineTo(330, 365);
      ctx.lineTo(330, 495);
      ctx.lineTo(110, 495);
      ctx.closePath();
      ctx.stroke();
    } else if (preset === 'segue-linha-gap') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(270, 100);
      ctx.lineTo(630, 100);
      ctx.arc(630, 294, 194, -Math.PI / 2, Math.PI / 2, false);
      ctx.lineTo(270, 488);
      ctx.arc(270, 294, 194, Math.PI / 2, Math.PI * 1.5, false);
      ctx.closePath();
      ctx.stroke();
      // Falhas (gaps) na pista para testar memória/recuperação
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(485, 84, 44, 32);
      ctx.fillRect(510, 472, 44, 32);
      ctx.fillRect(280, 472, 38, 32);
    } else if (preset === 'sumo') {
      ctx.fillStyle = '#e8edf5';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 248, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#11151d';
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 224, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1a2232';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 - 42, ARENA_H / 2);
      ctx.lineTo(ARENA_W / 2 + 42, ARENA_H / 2);
      ctx.moveTo(ARENA_W / 2, ARENA_H / 2 - 42);
      ctx.lineTo(ARENA_W / 2, ARENA_H / 2 + 42);
      ctx.stroke();
    } else if (preset === 'resgate') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(95, 510);
      ctx.lineTo(95, 105);
      ctx.lineTo(350, 105);
      ctx.lineTo(350, 475);
      ctx.lineTo(615, 475);
      ctx.lineTo(615, 115);
      ctx.lineTo(755, 115);
      ctx.stroke();
      ctx.fillStyle = '#171c26';
      ctx.fillRect(710, 56, 145, 118);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(715, 61, 135, 108);
    } else if (preset === 'labirinto') {
      ctx.fillStyle = '#11151d';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.fillStyle = '#14332d';
      ctx.fillRect(735, 455, 110, 82);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      ctx.strokeRect(735, 455, 110, 82);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 32;
      ctx.strokeRect(16, 16, ARENA_W - 32, ARENA_H - 32);
    } else if (preset === 'slalom') {
      ctx.fillStyle = '#11151d';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#1b2434';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 12]);
      ctx.beginPath();
      ctx.moveTo(110, 294);
      ctx.lineTo(800, 294);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 32;
      ctx.strokeRect(16, 16, ARENA_W - 32, ARENA_H - 32);
    } else {
      // Piso em degradê: claro no gol AZUL (esquerda) e escuro no gol LARANJA (direita).
      // O IR lê ~575 no lado claro e ~860 no escuro (borda branca ~150): o robô sabe para que lado ataca.
      var piso = ctx.createLinearGradient(36, 0, ARENA_W - 36, 0);
      piso.addColorStop(0, PISO_FUTEBOL_CLARO);
      piso.addColorStop(1, PISO_FUTEBOL_ESCURO);
      ctx.fillStyle = piso;
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      // linhas decorativas bem suaves: mexem pouco na leitura do IR sobre o degradê
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2, 36);
      ctx.lineTo(ARENA_W / 2, ARENA_H - 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 85, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 36;
      ctx.strokeRect(18, 18, ARENA_W - 36, ARENA_H - 36);
      // Gols (boca de 160 px no meio de cada lado) e grandes áreas: Azul defende a esquerda, Laranja a direita.
      var gy0 = ARENA_H / 2 - 80;
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(0, gy0, 36, 160);
      ctx.fillStyle = '#C2410C';
      ctx.fillRect(ARENA_W - 36, gy0, 36, 160);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      for (var gl = 6; gl < 36; gl += 7) {
        ctx.beginPath(); ctx.moveTo(gl, gy0); ctx.lineTo(gl, gy0 + 160); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ARENA_W - gl, gy0); ctx.lineTo(ARENA_W - gl, gy0 + 160); ctx.stroke();
      }
      // Linha do campo também na boca do gol (a bola passa; o robô vê a linha pelo IR e não entra no gol)
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(26, gy0, 10, 160);
      ctx.fillRect(ARENA_W - 36, gy0, 10, 160);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, ARENA_H / 2 - 120, 90, 240);
      ctx.strokeRect(ARENA_W - 126, ARENA_H / 2 - 120, 90, 240);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath(); ctx.arc(ARENA_W / 2, ARENA_H / 2, 5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.restore();
  }

  function initialPoseForPreset(preset, roboIdx, twoRobots) {
    if (preset === 'segue-linha') {
      if (roboIdx === 1) return { x: 560, y: 488, theta: Math.PI };
      return { x: 250, y: 100, theta: 0 };
    }
    if (preset === 'segue-linha-8') {
      if (roboIdx === 1) return { x: 694, y: 99, theta: Math.PI };
      return { x: 206, y: 99, theta: 0 };
    }
    if (preset === 'segue-linha-90') {
      if (roboIdx === 1) return { x: 700, y: 495, theta: Math.PI };
      return { x: 185, y: 95, theta: 0 };
    }
    if (preset === 'segue-linha-gap') {
      if (roboIdx === 1) return { x: 600, y: 488, theta: Math.PI };
      return { x: 240, y: 100, theta: 0 };
    }
    if (preset === 'sumo') {
      if (roboIdx === 1) return { x: 585, y: 280, theta: Math.PI - 0.08 };
      return { x: 315, y: 308, theta: -0.08 };
    }
    if (preset === 'resgate') {
      if (roboIdx === 1) return { x: 350, y: 210, theta: Math.PI / 2 };
      return { x: 95, y: 485, theta: -Math.PI / 2 };
    }
    if (preset === 'labirinto') {
      if (roboIdx === 1) return { x: 135, y: 390, theta: -Math.PI / 2 };
      return { x: 135, y: 485, theta: -Math.PI / 2 };
    }
    if (preset === 'slalom') {
      if (roboIdx === 1) return { x: 110, y: 350, theta: 0 };
      return { x: 110, y: 245, theta: 0 };
    }
    // Futebol: saída de cada time no seu meio-campo, de frente para a bola no centro.
    if (roboIdx === 1) return { x: 600, y: 294, theta: Math.PI };
    return { x: 300, y: 294, theta: 0 };
  }

  function initialObstaclesForPreset(preset, twoRobots) {
    if (preset === 'sumo') {
      if (twoRobots) return [];
      return [{ x: 575, y: 280, w: 42, h: 42, movable: true, label: 'Rival' }];
    }
    if (preset === 'resgate') {
      return [
        { x: 225, y: 105, w: 34, h: 34, movable: false, label: 'Obs' },
        { x: 485, y: 475, w: 34, h: 34, movable: false, label: 'Obs' },
        { x: 615, y: 295, w: 34, h: 34, movable: false, label: 'Obs' }
      ];
    }
    if (preset === 'labirinto') {
      return [
        { x: 255, y: 375, w: 24, h: 360, movable: false, label: 'Parede' },
        { x: 465, y: 215, w: 24, h: 360, movable: false, label: 'Parede' },
        { x: 675, y: 375, w: 24, h: 360, movable: false, label: 'Parede' }
      ];
    }
    if (preset === 'slalom') {
      return [
        { x: 240, y: 205, w: 36, h: 36, movable: false, label: 'Cone' },
        { x: 370, y: 385, w: 36, h: 36, movable: false, label: 'Cone' },
        { x: 500, y: 205, w: 36, h: 36, movable: false, label: 'Cone' },
        { x: 630, y: 385, w: 36, h: 36, movable: false, label: 'Cone' },
        { x: 755, y: 220, w: 36, h: 36, movable: false, label: 'Cone' },
        { x: 755, y: 400, w: 36, h: 36, movable: false, label: 'Cone' }
      ];
    }
    return [];
  }

  // ==================== 2b. PISTAS ALEATÓRIAS (GERADAS POR SEMENTE) ====================
  // Mesma semente => mesma pista (justo para comparar candidatos). Cada arena sorteia o que faz
  // sentido nela: curvas/falhas na linha, posição dos obstáculos, paredes, largada.

  var COR_PISO_CLARO = '#f3f6fb';
  var COR_LINHA = '#11161f';
  var COR_PISO_ESCURO = '#11151d';

  function rngPista(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function sortear(rng, a, b) { return a + rng() * (b - a); }
  function sortearInt(rng, a, b) { return Math.min(b, Math.floor(sortear(rng, a, b + 1))); }
  function novaSementePista() { return 1 + Math.floor(Math.random() * 999999999); }

  function catmullRomFechada(ctrl, porSeg) {
    var out = [];
    var n = ctrl.length;
    for (var i = 0; i < n; i++) {
      var p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (var k = 0; k < porSeg; k++) {
        var t = k / porSeg, t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        });
      }
    }
    return out;
  }

  // Comprimento acumulado ao longo da polilinha fechada (o último trecho volta ao início).
  function arcoAcumulado(pts) {
    var cum = [0];
    for (var i = 1; i <= pts.length; i++) {
      var a = pts[i - 1], b = pts[i % pts.length];
      cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    return cum;
  }

  function pontoNoArco(pts, cum, s) {
    var total = cum[cum.length - 1];
    s = ((s % total) + total) % total;
    var i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    var a = pts[i - 1], b = pts[i % pts.length];
    var seg = cum[i] - cum[i - 1] || 1;
    var f = (s - cum[i - 1]) / seg;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, theta: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  // Raio de curvatura local (círculo por 3 pontos espaçados) — evita curvas impossíveis.
  function raioLocal(pts, i, passo) {
    var n = pts.length;
    var a = pts[(i - passo + n) % n], b = pts[i], c = pts[(i + passo) % n];
    var ab = Math.hypot(b.x - a.x, b.y - a.y), bc = Math.hypot(c.x - b.x, c.y - b.y), ca = Math.hypot(a.x - c.x, a.y - c.y);
    var area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (area2 < 1e-6) return 1e9;
    return (ab * bc * ca) / (2 * area2);
  }

  function segmentosCruzam(p, q, r, s) {
    function o(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
    var d1 = o(p, q, r), d2 = o(p, q, s), d3 = o(r, s, p), d4 = o(r, s, q);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }

  function lacoSeCruza(pts) {
    var n = pts.length;
    for (var i = 0; i < n; i++) {
      for (var j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (segmentosCruzam(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
      }
    }
    return false;
  }

  function tracarPolilinha(ctx, pts, fechada) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (fechada) ctx.closePath();
  }

  function pisoLinha(ctx) {
    ctx.fillStyle = COR_PISO_CLARO;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    ctx.strokeStyle = COR_LINHA;
    ctx.lineWidth = 10;
  }

  // Põe o início do laço no trecho mais reto (largada estável) e devolve pose/waypoints.
  function prepararLaco(pts) {
    var n = pts.length;
    var melhor = 0, melhorRaio = -1;
    for (var i = 0; i < n; i += 2) {
      var minR = 1e9;
      for (var k = -6; k <= 6; k += 2) minR = Math.min(minR, raioLocal(pts, (i + k + n) % n, 3));
      if (minR > melhorRaio) { melhorRaio = minR; melhor = i; }
    }
    var rot = pts.slice(melhor).concat(pts.slice(0, melhor));
    var cum = arcoAcumulado(rot);
    return { pts: rot, cum: cum, total: cum[cum.length - 1] };
  }

  function waypointsDoLaco(laco, passo) {
    var wps = [];
    for (var s = 130; s < laco.total - 75; s += passo) {
      var p = pontoNoArco(laco.pts, laco.cum, s);
      wps.push([Math.round(p.x), Math.round(p.y)]);
    }
    var p0 = pontoNoArco(laco.pts, laco.cum, 0);
    wps.push([Math.round(p0.x), Math.round(p0.y)]);
    return wps;
  }

  function poseNoArco(laco, s) {
    var p = pontoNoArco(laco.pts, laco.cum, s);
    var q = pontoNoArco(laco.pts, laco.cum, s + 12);
    return { x: p.x, y: p.y, theta: Math.atan2(q.y - p.y, q.x - p.x) };
  }

  function gerarLacoSuave(rng) {
    for (var tent = 0; tent < 60; tent++) {
      var n = sortearInt(rng, 6, 10);
      var cx = 450 + sortear(rng, -25, 25), cy = 294 + sortear(rng, -15, 15);
      var ax = sortear(rng, 300, 345), ay = sortear(rng, 175, 205);
      var fase = rng() * Math.PI * 2;
      var ctrl = [];
      for (var i = 0; i < n; i++) {
        var ang = fase + ((i + sortear(rng, -0.22, 0.22)) / n) * Math.PI * 2;
        var f = sortear(rng, 0.48, 1.0);
        ctrl.push({ x: cx + Math.cos(ang) * ax * f, y: cy + Math.sin(ang) * ay * f });
      }
      var pts = catmullRomFechada(ctrl, 22);
      var fora = pts.some(function (p) { return p.x < 62 || p.x > ARENA_W - 62 || p.y < 62 || p.y > ARENA_H - 62; });
      if (fora) continue;
      var minR = 1e9;
      for (var j = 0; j < pts.length; j++) minR = Math.min(minR, raioLocal(pts, j, 3));
      if (minR < 42) continue;
      if (lacoSeCruza(pts)) continue;
      return pts;
    }
    var elip = [];
    for (var e = 0; e < 160; e++) {
      var t = (e / 160) * Math.PI * 2;
      elip.push({ x: 450 + 320 * Math.cos(t), y: 294 + 190 * Math.sin(t) });
    }
    return elip;
  }

  function pistaLacoSuave(preset, rng) {
    var laco = prepararLaco(gerarLacoSuave(rng));
    var falhas = [];
    if (preset === 'segue-linha-gap') {
      var qtd = sortearInt(rng, 2, 4);
      for (var tent = 0; tent < 300 && falhas.length < qtd; tent++) {
        var s0 = sortear(rng, 180, laco.total - 140);
        var len = sortear(rng, 30, 46);
        if (s0 + len > laco.total / 2 - 90 && s0 < laco.total / 2 + 90) continue; // largada do Robô 2
        var reto = true;
        for (var ds = 0; ds <= len; ds += 8) {
          var idx = Math.round(((s0 + ds) / laco.total) * laco.pts.length) % laco.pts.length;
          if (raioLocal(laco.pts, idx, 3) < 110) { reto = false; break; }
        }
        if (!reto) continue;
        var longe = falhas.every(function (g) { return Math.abs(g[0] - s0) > 190; });
        if (longe) falhas.push([s0, s0 + len]);
      }
    }
    var p1 = poseNoArco(laco, 0);
    var p2 = poseNoArco(laco, laco.total / 2);
    return {
      waypoints: waypointsDoLaco(laco, 150),
      pose: function (idx) { return idx === 1 ? Object.assign({}, p2) : Object.assign({}, p1); },
      obstaculos: function () { return []; },
      desenhar: function (ctx) {
        pisoLinha(ctx);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        tracarPolilinha(ctx, laco.pts, true);
        ctx.stroke();
        falhas.forEach(function (g) {
          var seg = [];
          for (var s = g[0]; s <= g[1]; s += 3) seg.push(pontoNoArco(laco.pts, laco.cum, s));
          ctx.strokeStyle = COR_PISO_CLARO;
          ctx.lineWidth = 16;
          ctx.lineCap = 'butt';
          tracarPolilinha(ctx, seg, false);
          ctx.stroke();
        });
      },
      resumo: falhas.length ? (falhas.length + ' falhas na linha') : 'curvas sorteadas'
    };
  }

  function pistaOito(rng) {
    var pts;
    for (var tent = 0; tent < 30; tent++) {
      var A = sortear(rng, 290, 350), B = sortear(rng, 160, 205);
      var cx = 450 + sortear(rng, -20, 20), cy = 294 + sortear(rng, -12, 12);
      var h = sortear(rng, 0, 26), fase = rng() * Math.PI * 2, assim = sortear(rng, -0.14, 0.14);
      pts = [];
      for (var s = 0; s < 240; s++) {
        var t = -Math.PI / 4 + (s / 240) * Math.PI * 2;
        pts.push({
          x: cx + A * Math.sin(t) + h * Math.sin(3 * t + fase),
          y: cy + B * Math.sin(2 * t) * (1 + assim * Math.sin(t))
        });
      }
      var dentro = pts.every(function (p) { return p.x > 60 && p.x < ARENA_W - 60 && p.y > 60 && p.y < ARENA_H - 60; });
      if (dentro) break;
    }
    var laco = { pts: pts, cum: arcoAcumulado(pts) };
    laco.total = laco.cum[laco.cum.length - 1];
    var p1 = poseNoArco(laco, 0);
    var p2 = poseNoArco(laco, laco.cum[120]);
    var wps = [];
    for (var k = 1; k <= 12; k++) {
      var q = pts[(k * 20) % 240];
      wps.push([Math.round(q.x), Math.round(q.y)]);
    }
    return {
      waypoints: wps,
      pose: function (idx) { return idx === 1 ? Object.assign({}, p2) : Object.assign({}, p1); },
      obstaculos: function () { return []; },
      desenhar: function (ctx) {
        pisoLinha(ctx);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        tracarPolilinha(ctx, pts, true);
        ctx.stroke();
      },
      resumo: 'oito sorteado'
    };
  }

  // Intervalos [a,b] sem sobreposição dentro de [de, ate], largura 110–200, folga ≥ 90.
  function entalhesSorteados(rng, qtd, de, ate) {
    var out = [];
    for (var tent = 0; tent < 200 && out.length < qtd; tent++) {
      var w = sortear(rng, 110, 200);
      if (ate - de < w) break;
      var a = sortear(rng, de, ate - w);
      var ok = out.every(function (o) { return a + w + 90 <= o[0] || a >= o[1] + 90; });
      if (ok) out.push([a, a + w]);
    }
    return out.sort(function (p, q) { return p[0] - q[0]; });
  }

  function pistaRetas90(rng) {
    var x0 = sortear(rng, 90, 130), x1 = sortear(rng, 770, 810);
    var y0 = sortear(rng, 88, 112), y1 = sortear(rng, 478, 502);
    var meio = (y0 + y1) / 2;
    var cima = entalhesSorteados(rng, sortearInt(rng, 1, 2), x0 + 200, x1 - 110).map(function (e) {
      return { a: e[0], b: e[1], d: sortear(rng, 90, meio - y0 - 55) };
    });
    var baixo = entalhesSorteados(rng, sortearInt(rng, 1, 2), x0 + 110, x1 - 190).map(function (e) {
      return { a: e[0], b: e[1], d: sortear(rng, 90, y1 - meio - 55) };
    });
    var v = [];
    cima.forEach(function (e) { v.push({ x: e.a, y: y0 }, { x: e.a, y: y0 + e.d }, { x: e.b, y: y0 + e.d }, { x: e.b, y: y0 }); });
    v.push({ x: x1, y: y0 }, { x: x1, y: y1 });
    baixo.slice().reverse().forEach(function (e) { v.push({ x: e.b, y: y1 }, { x: e.b, y: y1 - e.d }, { x: e.a, y: y1 - e.d }, { x: e.a, y: y1 }); });
    v.push({ x: x0, y: y1 }, { x: x0, y: y0 });
    var largada = { x: x0 + 75, y: y0 };
    var wps = [];
    var ant = largada;
    v.concat([largada]).forEach(function (p) {
      if (Math.hypot(p.x - ant.x, p.y - ant.y) > 220) wps.push([Math.round((p.x + ant.x) / 2), Math.round((p.y + ant.y) / 2)]);
      wps.push([Math.round(p.x), Math.round(p.y)]);
      ant = p;
    });
    var p2 = { x: x1 - 90, y: y1, theta: Math.PI };
    return {
      waypoints: wps,
      pose: function (idx) { return idx === 1 ? Object.assign({}, p2) : { x: largada.x, y: largada.y, theta: 0 }; },
      obstaculos: function () { return []; },
      desenhar: function (ctx) {
        pisoLinha(ctx);
        ctx.lineCap = 'square';
        ctx.lineJoin = 'miter';
        tracarPolilinha(ctx, v, true);
        ctx.stroke();
      },
      resumo: (cima.length + baixo.length) + ' entalhes de 90°'
    };
  }

  function pistaResgate(rng) {
    var k = sortearInt(rng, 3, 4);
    var xIni = sortear(rng, 80, 110), xFim = sortear(rng, 560, 620);
    var passo = (xFim - xIni) / (k - 1);
    var xs = [];
    for (var i = 0; i < k; i++) xs.push(i === 0 || i === k - 1 ? (i === 0 ? xIni : xFim) : xIni + i * passo + sortear(rng, -22, 22));
    var yIni = sortear(rng, 500, 515);
    var v = [{ x: xs[0], y: yIni }];
    var sobe = true;
    var yFimRun = 0;
    for (var r = 0; r < k; r++) {
      var y = sobe ? sortear(rng, 100, 135) : sortear(rng, 462, 500);
      v.push({ x: xs[r], y: y });
      if (r < k - 1) v.push({ x: xs[r + 1], y: y });
      yFimRun = y;
      sobe = !sobe;
    }
    var terminouEmCima = !sobe;
    v.push({ x: xFim + 140, y: yFimRun });
    var zona = {
      x: xFim + 95,
      y: terminouEmCima ? Math.max(40, yFimRun - 59) : Math.min(ARENA_H - 40 - 118, yFimRun - 59),
      w: 145,
      h: 118
    };
    var raios = v.map(function (p, idx) { return (idx === 0 || idx === v.length - 1 || rng() < 0.4) ? 0 : sortear(rng, 25, 58); });

    var wps = [];
    for (var s = 1; s < v.length; s++) {
      var a = v[s - 1], b = v[s];
      if (Math.abs(b.y - a.y) > 220) wps.push([Math.round(a.x), Math.round((a.y + b.y) / 2)]);
      if (s < v.length - 1) wps.push([Math.round(b.x), Math.round(b.y)]);
    }
    wps.push([Math.round(zona.x + 70), Math.round(yFimRun)]);

    var p1 = { x: xs[0], y: yIni - 25, theta: -Math.PI / 2 };
    var p2 = { x: xs[1], y: v[1].y + 105, theta: Math.PI / 2 };
    var obs = [];
    var qtd = sortearInt(rng, 2, 3);
    for (var tent = 0; tent < 300 && obs.length < qtd; tent++) {
      var si = 1 + Math.floor(rng() * (v.length - 2));
      var pa = v[si - 1], pb = v[si];
      var len = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      if (len < 230) continue;
      var f = sortear(rng, 100 / len, 1 - 100 / len);
      var o = { x: pa.x + (pb.x - pa.x) * f, y: pa.y + (pb.y - pa.y) * f };
      if (Math.hypot(o.x - p1.x, o.y - p1.y) < 120 || Math.hypot(o.x - p2.x, o.y - p2.y) < 110) continue;
      if (wps.some(function (w) { return Math.hypot(o.x - w[0], o.y - w[1]) < 75; })) continue;
      if (obs.some(function (q) { return Math.hypot(o.x - q.x, o.y - q.y) < 150; })) continue;
      obs.push({ x: Math.round(o.x), y: Math.round(o.y), w: 34, h: 34, movable: false, label: 'Obs' });
    }
    return {
      waypoints: wps,
      pose: function (idx) { return Object.assign({}, idx === 1 ? p2 : p1); },
      obstaculos: function () { return obs.map(function (o) { return Object.assign({}, o); }); },
      desenhar: function (ctx) {
        pisoLinha(ctx);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(v[0].x, v[0].y);
        for (var q = 1; q < v.length - 1; q++) {
          if (raios[q] > 0) ctx.arcTo(v[q].x, v[q].y, v[q + 1].x, v[q + 1].y, raios[q]);
          else ctx.lineTo(v[q].x, v[q].y);
        }
        ctx.lineTo(v[v.length - 1].x, v[v.length - 1].y);
        ctx.stroke();
        ctx.fillStyle = '#171c26';
        ctx.fillRect(zona.x, zona.y, zona.w, zona.h);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(zona.x + 5, zona.y + 5, zona.w - 10, zona.h - 10);
      },
      resumo: k + ' trechos · ' + obs.length + (obs.length === 1 ? ' obstáculo' : ' obstáculos')
    };
  }

  function pistaLabirinto(rng) {
    var k = sortearInt(rng, 3, 4);
    var topo = 32, base = ARENA_H - 32, dir = ARENA_W - 32;
    var xPri = sortear(rng, 230, 280), xUlt = sortear(rng, 640, 690);
    var passo = (xUlt - xPri) / (k - 1);
    var paredes = [];
    for (var i = 0; i < k; i++) {
      var x = (i === 0 ? xPri : (i === k - 1 ? xUlt : xPri + i * passo + sortear(rng, -18, 18)));
      var deBaixo = (i % 2 === 0);
      var abertura = sortear(rng, 125, 175);
      var y0 = deBaixo ? topo + abertura : topo;
      var y1 = deBaixo ? base : base - abertura;
      paredes.push({ x: x, y0: y0, y1: y1, deBaixo: deBaixo, abertoY: deBaixo ? topo + abertura / 2 : base - abertura / 2 });
    }
    var centros = [];
    centros.push((topo + paredes[0].x - 12) / 2);
    for (var c = 1; c < k; c++) centros.push((paredes[c - 1].x + paredes[c].x) / 2);
    centros.push((paredes[k - 1].x + 12 + dir) / 2);
    var meioY = ARENA_H / 2;
    var ultimaDeBaixo = paredes[k - 1].deBaixo;
    var goal = ultimaDeBaixo
      ? { x0: centros[k] - 55, x1: centros[k] + 55, y0: 455, y1: 537 }
      : { x0: centros[k] - 55, x1: centros[k] + 55, y0: 51, y1: 133 };
    var wps = [];
    for (var j = 0; j <= k; j++) {
      if (j > 0) wps.push([Math.round(centros[j]), Math.round(paredes[j - 1].abertoY)]);
      wps.push([Math.round(centros[j]), Math.round(meioY)]);
      if (j < k) wps.push([Math.round(centros[j]), Math.round(paredes[j].abertoY)]);
    }
    wps.push([Math.round((goal.x0 + goal.x1) / 2), Math.round((goal.y0 + goal.y1) / 2)]);
    var obs = paredes.map(function (p) {
      return { x: Math.round(p.x), y: Math.round((p.y0 + p.y1) / 2), w: 24, h: Math.round(p.y1 - p.y0), movable: false, label: 'Parede' };
    });
    // Bloco extra num corredor largo (sobra passagem dos dois lados)
    if (rng() < 0.5 && k >= 2) {
      var cj = 1 + Math.floor(rng() * (k - 1));
      var largura = paredes[cj].x - paredes[cj - 1].x - 24;
      if (largura >= 170) {
        obs.push({ x: Math.round(centros[cj] + sortear(rng, -15, 15)), y: Math.round(meioY + (rng() < 0.5 ? -1 : 1) * sortear(rng, 70, 110)), w: 34, h: 34, movable: false, label: 'Obs' });
      }
    }
    var p1 = { x: centros[0], y: 485, theta: -Math.PI / 2 };
    var p2 = { x: centros[0], y: 390, theta: -Math.PI / 2 };
    return {
      waypoints: wps,
      goal: goal,
      pose: function (idx) { return Object.assign({}, idx === 1 ? p2 : p1); },
      obstaculos: function () { return obs.map(function (o) { return Object.assign({}, o); }); },
      desenhar: function (ctx) {
        ctx.fillStyle = COR_PISO_ESCURO;
        ctx.fillRect(0, 0, ARENA_W, ARENA_H);
        ctx.fillStyle = '#14332d';
        ctx.fillRect(goal.x0, goal.y0, goal.x1 - goal.x0, goal.y1 - goal.y0);
        ctx.strokeStyle = '#34D399';
        ctx.lineWidth = 2;
        ctx.strokeRect(goal.x0, goal.y0, goal.x1 - goal.x0, goal.y1 - goal.y0);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 32;
        ctx.strokeRect(16, 16, ARENA_W - 32, ARENA_H - 32);
      },
      resumo: k + ' paredes'
    };
  }

  function pistaSlalom(rng) {
    var k = sortearInt(rng, 4, 6);
    var cimaPrimeiro = rng() < 0.5;
    var cones = [];
    for (var i = 0; i < k; i++) {
      var x = 240 + (i * (520 / (k - 1))) + sortear(rng, -18, 18);
      var emCima = (i % 2 === 0) === cimaPrimeiro;
      cones.push({ x: Math.round(x), y: Math.round(emCima ? sortear(rng, 195, 230) : sortear(rng, 360, 395)) });
    }
    var wps = cones.map(function (c) { return [c.x, c.y < 294 ? c.y + 100 : c.y - 100]; });
    wps.push([835, 294]);
    return {
      waypoints: wps,
      pose: function (idx) { return idx === 1 ? { x: 110, y: 350, theta: 0 } : { x: 110, y: 245, theta: 0 }; },
      obstaculos: function () { return cones.map(function (c) { return { x: c.x, y: c.y, w: 36, h: 36, movable: false, label: 'Cone' }; }); },
      desenhar: function (ctx) { drawArenaPreset(ctx, 'slalom'); },
      resumo: k + ' cones'
    };
  }

  function pistaSumo(rng) {
    var cx = ARENA_W / 2, cy = ARENA_H / 2;
    var f1 = rng() * Math.PI * 2;
    var f2 = f1 + Math.PI + sortear(rng, -0.5, 0.5);
    var r1 = sortear(rng, 60, 120), r2 = sortear(rng, 60, 120);
    var p1 = { x: cx + Math.cos(f1) * r1, y: cy + Math.sin(f1) * r1, theta: rng() * Math.PI * 2 - Math.PI };
    var p2 = { x: cx + Math.cos(f2) * r2, y: cy + Math.sin(f2) * r2, theta: rng() * Math.PI * 2 - Math.PI };
    var tam = Math.round(sortear(rng, 38, 46));
    return {
      waypoints: null,
      pose: function (idx) { return Object.assign({}, idx === 1 ? p2 : p1); },
      obstaculos: function (two) {
        return two ? [] : [{ x: Math.round(p2.x), y: Math.round(p2.y), w: tam, h: tam, movable: true, label: 'Rival' }];
      },
      desenhar: function (ctx) { drawArenaPreset(ctx, 'sumo'); },
      resumo: 'largada e rival sorteados'
    };
  }

  function pistaFutebol(rng) {
    function pontoLivre(min, outros, dist) {
      for (var t = 0; t < 200; t++) {
        var p = { x: sortear(rng, min, ARENA_W - min), y: sortear(rng, min, ARENA_H - min) };
        if (outros.every(function (o) { return Math.hypot(p.x - o.x, p.y - o.y) >= dist; })) return p;
      }
      return { x: sortear(rng, min, ARENA_W - min), y: sortear(rng, min, ARENA_H - min) };
    }
    var a = pontoLivre(110, [], 0);
    var b = pontoLivre(110, [a], 220);
    var p1 = { x: a.x, y: a.y, theta: rng() * Math.PI * 2 - Math.PI };
    var p2 = { x: b.x, y: b.y, theta: rng() * Math.PI * 2 - Math.PI };
    var obs = [];
    var qtd = sortearInt(rng, 1, 3);
    for (var i = 0; i < qtd; i++) {
      var o = pontoLivre(100, [a, b].concat(obs), 120);
      obs.push({ x: Math.round(o.x), y: Math.round(o.y), w: 34, h: 34, movable: false, label: 'Obs' });
    }
    return {
      waypoints: null,
      pose: function (idx) { return Object.assign({}, idx === 1 ? p2 : p1); },
      obstaculos: function () { return obs.map(function (o) { return Object.assign({}, o); }); },
      desenhar: function (ctx) { drawArenaPreset(ctx, 'futebol'); },
      resumo: obs.length + (obs.length === 1 ? ' obstáculo' : ' obstáculos') + ' · largada sorteada'
    };
  }

  // Gera a pista sorteada de uma arena. Retorna { preset, seed, desenhar, pose, obstaculos, waypoints, goal, resumo }.
  function gerarPista(preset, seed) {
    var s = (Number(seed) >>> 0) || novaSementePista();
    var rng = rngPista(s);
    var lay;
    if (preset === 'segue-linha' || preset === 'segue-linha-gap') lay = pistaLacoSuave(preset, rng);
    else if (preset === 'segue-linha-8') lay = pistaOito(rng);
    else if (preset === 'segue-linha-90') lay = pistaRetas90(rng);
    else if (preset === 'resgate') lay = pistaResgate(rng);
    else if (preset === 'labirinto') lay = pistaLabirinto(rng);
    else if (preset === 'slalom') lay = pistaSlalom(rng);
    else if (preset === 'sumo') lay = pistaSumo(rng);
    else lay = pistaFutebol(rng);
    lay.preset = preset;
    lay.seed = s;
    if (!lay.goal) lay.goal = null;
    return lay;
  }

  // Raio de distância contra paredes da arena + lista de obstáculos (+ teste extra opcional).
  // lim (opcional): { x0, x1, y0, y1 } das paredes; sem ele, a arena 900×588. Pista infinita: x1 = Infinity.
  // ---------- Altura (cm) ----------
  // O simulador é visto de cima; cada sensor de distância tem uma altura e cada objeto um topo.
  // O raio só bate no objeto se o sensor estiver ABAIXO do topo dele (paredes da sala: sempre).
  var ALTURA_PADRAO_SENSOR = 4;   // cm: vê bola, robôs, cones e paredes (comportamento de antes)
  var ALTURA_BOLA = 7;
  var ALTURA_ROBO = 10;            // outro robô do aluno
  var ALTURA_NPC_FUTEBOL = 12;
  var ALTURA_NPC_SUMO = 6;         // robô de sumô é baixo (cunha)
  var ALTURA_POR_ROTULO = { Parede: 25, Cone: 12, Obs: 10, Bloco: 10, Rival: 6 };
  // mínimo físico: os transdutores do HC-SR04 têm 16 mm, o centro fica a ~2 cm do chão no mínimo
  var ALTURA_SENSOR_MIN = 2, ALTURA_SENSOR_MAX = 20;
  function alturaSensorCm(s) {
    if (!s) return ALTURA_PADRAO_SENSOR;
    if (typeof s.alturaCm === 'number' && isFinite(s.alturaCm)) return clamp(s.alturaCm, ALTURA_SENSOR_MIN, ALTURA_SENSOR_MAX);
    if (s.altura === 'alto') return 10;
    return ALTURA_PADRAO_SENSOR;
  }
  function alturaObstaculoCm(ob) {
    if (typeof ob.alturaCm === 'number') return ob.alturaCm;
    var a = ALTURA_POR_ROTULO[ob.label];
    return a === undefined ? 10 : a;
  }
  // hCm indefinido = enxerga tudo (usado por quem não tem altura, ex.: carrinhos do simulador)
  function passaPorCima(hCm, topoCm) { return typeof hCm === 'number' && hCm >= topoCm; }

  function raycastObstaculos(startX, startY, rayTheta, maxCm, obstacles, extraHit, lim, hCm) {
    var cos = Math.cos(rayTheta);
    var sin = Math.sin(rayTheta);
    var maxDistPx = (maxCm || 165) / 0.45;
    var hitDistPx = maxDistPx;
    var ignorarBordas = Boolean(lim && lim.ignorarBordas);
    var lx0 = lim && typeof lim.x0 === 'number' ? lim.x0 : 4;
    var lx1 = lim && typeof lim.x1 === 'number' ? lim.x1 : ARENA_W - 4;
    var ly0 = lim && typeof lim.y0 === 'number' ? lim.y0 : 4;
    var ly1 = lim && typeof lim.y1 === 'number' ? lim.y1 : ARENA_H - 4;
    for (var d = 4; d <= maxDistPx; d += 3.5) {
      var rx = startX + cos * d;
      var ry = startY + sin * d;
      if (!ignorarBordas && (rx <= lx0 || rx >= lx1 || ry <= ly0 || ry >= ly1)) { hitDistPx = d; break; }
      var hit = false;
      for (var i = 0; i < obstacles.length; i++) {
        var ob = obstacles[i];
        if (Math.abs(rx - ob.x) <= ob.w * 0.5 && Math.abs(ry - ob.y) <= ob.h * 0.5 && !passaPorCima(hCm, alturaObstaculoCm(ob))) { hit = true; break; }
      }
      if (!hit && extraHit && extraHit(rx, ry, hCm)) hit = true;
      if (hit) { hitDistPx = d; break; }
    }
    return Math.max(2, Math.round(hitDistPx * 0.45));
  }

  // Ambiente de treino de uma pista sorteada (fora da tela): piso, distância, largada, waypoints.
  var cacheAmbientes = [];
  function ambientePista(preset, seed, twoRobots, extras) {
    if (typeof document === 'undefined') return null;
    var exNorm = normInfExtras(extras);
    var chave = preset + '|' + seed + '|' + (twoRobots ? 2 : 1) + '|' + infExtrasKey(exNorm);
    for (var i = 0; i < cacheAmbientes.length; i++) {
      if (cacheAmbientes[i].chave === chave) return cacheAmbientes[i].amb;
    }
    var lay = gerarPista(preset, seed);
    var cv = document.createElement('canvas');
    cv.width = ARENA_W;
    cv.height = ARENA_H;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.save();
    lay.desenhar(ctx);
    ctx.restore();
    var obs = lay.obstaculos(Boolean(twoRobots));
    var des = aplicarDesafiosFixos(ctx, preset, seed, exNorm, [lay.pose(0, Boolean(twoRobots)), lay.pose(1, Boolean(twoRobots))], obs);
    obs = obs.concat(des.obstaculos);
    var pix = ctx.getImageData(0, 0, ARENA_W, ARENA_H).data;
    var amb = {
      efeitoPiso: des.zonas.length ? function (x, y) { return efeitoZonasPiso(des.zonas, x, y); } : null,
      layout: lay,
      obstacles: obs,
      waypoints: lay.waypoints,
      goal: lay.goal,
      initialPose: function (idx, two) { return lay.pose(idx, two); },
      sampleFloor: function (x, y) {
        var ix = clamp(Math.round(x), 0, ARENA_W - 1);
        var iy = clamp(Math.round(y), 0, ARENA_H - 1);
        var off = (iy * ARENA_W + ix) * 4;
        return (0.299 * pix[off] + 0.587 * pix[off + 1] + 0.114 * pix[off + 2]) / 255;
      },
      raycast: function (x, y, th, maxCm, hCm) { return raycastObstaculos(x, y, th, maxCm, obs, null, null, hCm); }
    };
    cacheAmbientes.push({ chave: chave, amb: amb });
    if (cacheAmbientes.length > 12) cacheAmbientes.shift();
    return amb;
  }

  // ==================== 2b'. DESAFIOS EM PISTAS FIXAS / SORTEADAS ====================
  // Os mesmos "Desafios" da pista infinita, encaixados no traçado já desenhado da arena:
  // acha trechos retos da linha (pixels escuros), sorteia pontos e desenha/insere o desafio ali.
  // Tudo vai para o piso (canvas) ou vira obstáculo/zona: sensores e treino enxergam igual.
  var DESAFIOS_SO_LINHA = ['loop', 'ramif', 'curva90', 'falha', 'cruzamento', 'invertida', 'verde', 'sombra'];
  function desafiosAplicaveis(preset) {
    var obstArena = preset === 'labirinto' || preset === 'slalom';
    return INF_EXTRA_KEYS.filter(function (k) { return !(obstArena && DESAFIOS_SO_LINHA.indexOf(k) !== -1); });
  }

  function aplicarDesafiosFixos(ctx, preset, seed, extras, poses, obstBase) {
    var res = { obstaculos: [], zonas: [], resumo: '' };
    if (!extras || !infinitoSuportado(preset)) return res;
    var aplic = desafiosAplicaveis(preset);
    var ativos = aplic.filter(function (k) { return extras[k]; });
    if (!ativos.length) return res;
    var obstArena = preset === 'labirinto' || preset === 'slalom';
    var rng = rngPista((seed || 1) * 7 + 13);
    var img = ctx.getImageData(0, 0, ARENA_W, ARENA_H).data;
    function lumAt(x, y) {
      var ix = clamp(Math.round(x), 0, ARENA_W - 1), iy = clamp(Math.round(y), 0, ARENA_H - 1);
      var o = (iy * ARENA_W + ix) * 4;
      return (0.299 * img[o] + 0.587 * img[o + 1] + 0.114 * img[o + 2]) / 255;
    }
    function corAt(x, y) {
      var ix = clamp(Math.round(x), 0, ARENA_W - 1), iy = clamp(Math.round(y), 0, ARENA_H - 1);
      var o = (iy * ARENA_W + ix) * 4;
      return 'rgb(' + img[o] + ',' + img[o + 1] + ',' + img[o + 2] + ')';
    }
    var obsTodos = (obstBase || []).slice();
    function livreDeObst(x, y, folga) {
      for (var i = 0; i < obsTodos.length; i++) {
        var o = obsTodos[i];
        if (Math.abs(x - o.x) <= o.w / 2 + folga && Math.abs(y - o.y) <= o.h / 2 + folga) return false;
      }
      return true;
    }
    var largadas = (poses || []).filter(Boolean);
    function longeDaLargada(x, y) {
      return largadas.every(function (p) { return Math.hypot(x - p.x, y - p.y) > 105; });
    }

    // Candidatos: trechos de linha retos (linha) ou pontos livres do piso escuro (arenas de obstáculos).
    var cand = [];
    if (!obstArena) {
      for (var gy = 40; gy < ARENA_H - 40; gy += 7) {
        for (var gx = 40; gx < ARENA_W - 40; gx += 7) {
          if (lumAt(gx, gy) > 0.32) continue;
          var n = 0, tot = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
          for (var dy = -18; dy <= 18; dy += 3) {
            for (var dx = -18; dx <= 18; dx += 3) {
              if (dx * dx + dy * dy > 324) continue;
              tot++;
              if (lumAt(gx + dx, gy + dy) < 0.32) { n++; sx += dx; sy += dy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
            }
          }
          if (n < 6 || n / tot > 0.5) continue; // pouco traço ou mancha grande (zona de resgate)
          var mx = sx / n, my = sy / n;
          var cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
          var tr = cxx + cyy, det = cxx * cyy - cxy * cxy;
          var disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
          var l1 = tr / 2 + disc, l2 = tr / 2 - disc;
          if (l1 < 40 || l1 < l2 * 6) continue; // não é reta (curva fechada, canto, cruzamento)
          var ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
          var px = gx + mx, py = gy + my;
          if (!longeDaLargada(px, py) || !livreDeObst(px, py, 30)) continue;
          cand.push({ x: px, y: py, tx: Math.cos(ang), ty: Math.sin(ang) });
        }
      }
    } else {
      for (var oy = 80; oy < ARENA_H - 80; oy += 20) {
        for (var ox = 90; ox < ARENA_W - 90; ox += 20) {
          if (lumAt(ox, oy) > 0.45 || !longeDaLargada(ox, oy) || !livreDeObst(ox, oy, 46)) continue;
          cand.push({ x: ox, y: oy, tx: 1, ty: 0 });
        }
      }
    }
    for (var si = cand.length - 1; si > 0; si--) {
      var sj = Math.floor(rng() * (si + 1));
      var tmp = cand[si]; cand[si] = cand[sj]; cand[sj] = tmp;
    }
    var escolhidos = [];
    function pegarPonto(lado) {
      for (var i = 0; i < cand.length; i++) {
        var c = cand[i];
        if (escolhidos.some(function (e) { return Math.hypot(c.x - e.x, c.y - e.y) < 125; })) continue;
        if (lado) {
          var ok = lado(c);
          if (!ok) continue;
          c.lado = ok;
        }
        escolhidos.push(c);
        return c;
      }
      return null;
    }
    // Lado (±1) da normal com piso livre até h px (para desvios, laços e ramificações).
    function ladoLivre(h, meia) {
      return function (c) {
        var nx = -c.ty, ny = c.tx;
        var lados = rng() < 0.5 ? [1, -1] : [-1, 1];
        for (var li = 0; li < 2; li++) {
          var s = lados[li], bom = true;
          for (var a = -meia; a <= meia && bom; a += 8) {
            for (var b = 16; b <= h && bom; b += 8) {
              var qx = c.x + c.tx * a + nx * b * s, qy = c.y + c.ty * a + ny * b * s;
              if (qx < 30 || qy < 30 || qx > ARENA_W - 30 || qy > ARENA_H - 30 || lumAt(qx, qy) < 0.5 || !livreDeObst(qx, qy, 12)) bom = false;
            }
          }
          if (bom) return s;
        }
        return 0;
      };
    }
    var corLinha = COR_LINHA;
    function traco(pts, larg) {
      ctx.save();
      ctx.strokeStyle = corLinha;
      ctx.lineWidth = larg || 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.restore();
    }
    function retanguloGirado(c, comp, larg, cor) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(Math.atan2(c.ty, c.tx));
      ctx.fillStyle = cor;
      ctx.fillRect(-comp / 2, -larg / 2, comp, larg);
      ctx.restore();
    }
    function P(c, a, b) { return { x: c.x + c.tx * a - c.ty * b, y: c.y + c.ty * a + c.tx * b }; }
    function parede(x, y, horiz, comp, rotulo) {
      var o = horiz ? { x: Math.round(x), y: Math.round(y), w: comp, h: 14 } : { x: Math.round(x), y: Math.round(y), w: 14, h: comp };
      // recorta no campo (não invade a faixa da borda)
      var x0 = Math.max(36, o.x - o.w / 2), x1 = Math.min(ARENA_W - 36, o.x + o.w / 2);
      var y0 = Math.max(36, o.y - o.h / 2), y1 = Math.min(ARENA_H - 36, o.y + o.h / 2);
      if (x1 - x0 < 10 || y1 - y0 < 10) return;
      o.x = Math.round((x0 + x1) / 2); o.y = Math.round((y0 + y1) / 2); o.w = Math.round(x1 - x0); o.h = Math.round(y1 - y0);
      o.movable = false;
      o.label = rotulo || 'Parede';
      res.obstaculos.push(o);
      obsTodos.push(o);
    }
    function bloco(x, y, tam, rotulo) {
      var o = { x: Math.round(x), y: Math.round(y), w: tam, h: tam, movable: false, label: rotulo || 'Obs' };
      res.obstaculos.push(o);
      obsTodos.push(o);
    }
    var contagem = {};
    var qtdCada = ativos.length <= 2 ? 2 : 1;
    var ordem = [];
    for (var q = 0; q < qtdCada; q++) ordem = ordem.concat(ativos);
    if (extras.prioridade && ativos.indexOf(extras.prioridade) !== -1 && qtdCada === 1) ordem.unshift(extras.prioridade);
    ordem.forEach(function (k) {
      var c, s, piso;
      if (k === 'obst') {
        c = pegarPonto();
        if (!c) return;
        if (obstArena) bloco(c.x, c.y, rng() < 0.5 ? 34 : 30, rng() < 0.5 ? 'Cone' : 'Obs');
        else bloco(c.x, c.y, 30, 'Obs');
      } else if (k === 'falha') {
        c = pegarPonto();
        if (!c) return;
        piso = corAt(P(c, 0, 26).x, P(c, 0, 26).y);
        retanguloGirado(c, 30 + rng() * 18, 22, piso);
      } else if (k === 'sombra') {
        c = pegarPonto();
        if (!c) return;
        var sp = P(c, 0, (rng() < 0.5 ? -1 : 1) * 12);
        ctx.save();
        var gr = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 38);
        gr.addColorStop(0, 'rgba(70, 80, 96, 0.55)');
        gr.addColorStop(1, 'rgba(70, 80, 96, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (k === 'invertida') {
        c = pegarPonto();
        if (!c) return;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(Math.atan2(c.ty, c.tx));
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-60, -36, 120, 72);
        ctx.restore();
      } else if (k === 'cruzamento') {
        c = pegarPonto(ladoLivre(55, 8));
        if (!c) return;
        traco([P(c, 0, -58), P(c, 0, 58)]);
      } else if (k === 'verde') {
        c = pegarPonto(ladoLivre(70, 8));
        if (!c) return;
        s = c.lado;
        traco([P(c, 0, 0), P(c, 0, 64 * s)]);
        retanguloGirado({ x: P(c, -24, 16 * s).x, y: P(c, -24, 16 * s).y, tx: c.tx, ty: c.ty }, 16, 16, '#16A34A');
      } else if (k === 'curva90') {
        c = pegarPonto(ladoLivre(66, 44));
        if (!c) return;
        s = c.lado;
        piso = corAt(P(c, 0, -30 * s).x, P(c, 0, -30 * s).y);
        retanguloGirado(c, 64, 22, piso);
        ctx.save();
        ctx.lineCap = 'square';
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = corLinha;
        ctx.lineWidth = 10;
        var a0 = P(c, -36, 0), a1 = P(c, -36, 58 * s), a2 = P(c, 36, 58 * s), a3 = P(c, 36, 0);
        ctx.beginPath();
        ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.lineTo(a3.x, a3.y);
        ctx.stroke();
        ctx.restore();
      } else if (k === 'loop') {
        c = pegarPonto(ladoLivre(84, 40));
        if (!c) return;
        s = c.lado;
        var ctr = P(c, 0, 38 * s);
        ctx.save();
        ctx.strokeStyle = corLinha;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, 38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (k === 'ramif') {
        c = pegarPonto(ladoLivre(46, 56));
        if (!c) return;
        s = c.lado;
        traco([P(c, -56, 0), P(c, -24, 36 * s), P(c, 24, 36 * s), P(c, 56, 0)]);
      } else if (k === 'beco') {
        if (obstArena) {
          c = pegarPonto();
          if (!c) return;
          parede(c.x + 40, c.y, false, 96, 'Beco');
          parede(c.x, c.y - 48, true, 80, 'Beco');
          parede(c.x, c.y + 48, true, 80, 'Beco');
        } else {
          c = pegarPonto(ladoLivre(86, 8));
          if (!c) return;
          s = c.lado;
          var fim = P(c, 30, 72 * s);
          traco([P(c, 0, 0), fim]);
          bloco(fim.x, fim.y, 22, 'Fim');
        }
      } else if (k === 'labirinto') {
        c = pegarPonto();
        if (!c) return;
        if (obstArena) {
          var vert = rng() < 0.6;
          parede(c.x, c.y, !vert, 130, 'Parede');
        } else {
          var horizL = Math.abs(c.tx) >= Math.abs(c.ty);
          var e1 = P(c, 0, 40), e2 = P(c, 0, -40);
          parede(e1.x, e1.y, horizL, 92, 'Parede');
          parede(e2.x, e2.y, horizL, 92, 'Parede');
        }
      } else if (k === 'gargalo') {
        c = pegarPonto();
        if (!c) return;
        if (obstArena) {
          parede(c.x, c.y - 70, false, 84, 'Parede');
          parede(c.x, c.y + 70, false, 84, 'Parede');
        } else {
          var horizG = Math.abs(c.tx) >= Math.abs(c.ty);
          var g1 = P(c, -34, 42), g2 = P(c, -34, -42), g3 = P(c, 30, 33), g4 = P(c, 30, -33);
          parede(g1.x, g1.y, horizG, 56, 'Parede');
          parede(g2.x, g2.y, horizG, 56, 'Parede');
          parede(g3.x, g3.y, horizG, 52, 'Parede');
          parede(g4.x, g4.y, horizG, 52, 'Parede');
        }
      } else if (k === 'rampa') {
        c = pegarPonto();
        if (!c) return;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(Math.atan2(c.ty, c.tx));
        for (var fx = -36; fx < 36; fx += 12) {
          ctx.fillStyle = (fx / 12) % 2 === 0 ? 'rgba(245, 158, 11, 0.22)' : 'rgba(148, 163, 184, 0.18)';
          ctx.fillRect(fx, -34, 12, 68);
        }
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-36, -34, 72, 68);
        ctx.restore();
        res.zonas.push({ x: c.x, y: c.y, r: 38, multVel: 0.62, desvioOmega: (rng() < 0.5 ? -1 : 1) * 0.22 });
      } else {
        return;
      }
      contagem[k] = (contagem[k] || 0) + 1;
    });
    var nomes = { loop: 'laço', obst: 'obstáculo', ramif: 'bifurcação', labirinto: 'paredes', curva90: 'desvio 90°', falha: 'falha', cruzamento: 'cruzamento', invertida: 'invertida', verde: 'verde', rampa: 'rampa', beco: 'beco', gargalo: 'gargalo', sombra: 'sombra' };
    res.resumo = Object.keys(contagem).map(function (k) { return contagem[k] + ' ' + nomes[k]; }).join(' · ');
    res.qtd = Object.keys(contagem).reduce(function (a, k) { return a + contagem[k]; }, 0);
    return res;
  }

  function efeitoZonasPiso(zonas, x, y) {
    for (var i = 0; i < zonas.length; i++) {
      var z = zonas[i];
      if (Math.hypot(x - z.x, y - z.y) <= z.r) return { multVel: z.multVel, desvioOmega: z.desvioOmega };
    }
    return { multVel: 1, desvioOmega: 0 };
  }

  // ==================== 2c. PISTA INFINITA (modo paisagem) ====================
  // Mundo sem fim em +x, gerado sob demanda a partir de uma semente (mesma semente => mesmo mundo).
  // Luminância analítica (sem canvas): roda no treino headless e no Node.
  // Mundo de linha: segue-linha*, resgate. Mundo de obstáculos: labirinto, slalom. Sumô/futebol: não.
  var PX_PARA_M = 0.0045; // 1 px = 0,45 cm
  var LIM_MUNDO = { x0: 4, x1: Infinity, y0: 4, y1: ARENA_H - 4 };          // paredes p/ raios e para-choque
  var LIM_MUNDO_ROBO = { x0: 22, x1: Infinity, y0: 22, y1: ARENA_H - 22 };  // centro do robô
  var FAIXA_TOPO = 44, FAIXA_BASE = ARENA_H - 44; // faixas brancas do mundo de obstáculos
  var NIVEL_PX = 1400; // a cada ~6,3 m sobe um nível
  var NIVEL_MAX = 8;

  function lumHex(hex) {
    var n = parseInt(hex.slice(1), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  var PISOS_CLAROS = ['#f3f6fb', '#f4f1e8', '#eef6f1', '#f1eef8', '#f7efe9'];
  var PISOS_ESCUROS = ['#11151d', '#121a17', '#1a1512', '#15121c'];
  var LUM_LINHA = lumHex(COR_LINHA);
  var LUM_FAIXA = lumHex(COR_PISO_CLARO);

  function infinitoSuportado(preset) {
    return /^segue-linha|^resgate$/.test(preset || '') || preset === 'labirinto' || preset === 'slalom' || preset === 'misto';
  }

  var DESAFIOS_NIVEL = {
    linha: ['Aquecimento', 'Curvas', 'Curvas fechadas', 'Sequências', 'Técnica', 'Precisão', 'Expert', 'Lenda'],
    obstaculos: ['Aquecimento', 'Corredor', 'Portões', 'Chicanes', 'Denso', 'Estreito', 'Expert', 'Lenda']
  };

  // Primeiro índice i com arr[i] >= v (arr crescente).
  function buscaPrimeiro(arr, v) {
    var lo = 0, hi = arr.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (arr[mid] < v) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  // Pesos das peças por arena: [nome, peso, nível mínimo]
  function pecasDoPreset(preset) {
    if (preset === 'segue-linha-8') return [['reta', 1, 1], ['s', 3, 1], ['onda', 3, 1]];
    if (preset === 'segue-linha-90') return [['reta', 2, 1], ['degrau', 4, 1], ['s', 1, 1], ['zigue', 2, 3]];
    if (preset === 'segue-linha-gap') return [['reta', 2, 1], ['s', 2, 1], ['falha', 4, 1], ['onda', 1, 3]];
    if (preset === 'resgate') return [['reta', 1, 1], ['degrau', 2, 1], ['s', 1, 1], ['falha', 2, 2], ['obst', 2, 1]];
    return [['reta', 2, 1], ['s', 3, 1], ['onda', 2, 2]];
  }

  var INF_EXTRA_KEYS = ['loop', 'obst', 'ramif', 'labirinto', 'curva90', 'falha', 'cruzamento', 'invertida', 'verde', 'rampa', 'beco', 'gargalo', 'sombra'];
  function normInfExtras(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (var i = 0; i < INF_EXTRA_KEYS.length; i++) {
      var k = INF_EXTRA_KEYS[i];
      if (raw[k]) out[k] = true;
    }
    if (raw.prioridade && out[raw.prioridade]) out.prioridade = raw.prioridade;
    return out;
  }
  function infExtrasKey(extras) {
    var parts = [];
    for (var i = 0; i < INF_EXTRA_KEYS.length; i++) {
      var k = INF_EXTRA_KEYS[i];
      if (extras && extras[k]) parts.push(k);
    }
    if (extras && extras.prioridade && extras[extras.prioridade]) parts.push('p=' + extras.prioridade);
    return parts.join(',');
  }

  // ---------- Mapa Misto infinito: trechos de segue-linha, labirinto e cones, um atrás do outro, sem fim ----------
  // Cada trecho reaproveita o gerador infinito da sua arena (deslocado em x); a ordem e o tamanho são sorteados
  // (nunca o mesmo tipo duas vezes seguidas) e os trechos seguintes começam mais adiante no gerador = mais difíceis.
  function criarMundoMisto(seed, extrasOpts) {
    var rng = rngPista(seed);
    var FONTE = { linha: 'segue-linha', labirinto: 'labirinto', cones: 'slalom' };
    var NOME = { linha: 'SEGUE-LINHA', labirinto: 'LABIRINTO', cones: 'CONES' };
    var EXTRAS = { linha: { obst: true, curva90: true }, labirinto: {}, cones: {} };
    var segs = [], segA = [], fimX = 0, ultimo = null;
    var m = { tipo: 'linha', raiaUnica: true, preset: 'misto', seed: seed, extras: normInfExtras(extrasOpts), saltoMax: 160, tempoFora: 2, limites: LIM_MUNDO_ROBO };

    function novoSeg() {
      var k = segs.length;
      var tipo = 'linha';
      if (k > 0) {
        var op = ['linha', 'labirinto', 'cones'].filter(function (t) { return t !== ultimo; });
        tipo = op[Math.floor(rng() * op.length)];
      }
      var L = Math.round(sortear(rng, 1300, 2300));
      var adiante = Math.min(k, 7) * NIVEL_PX * 0.5;
      var off = k === 0 ? 0 : (tipo === 'linha' ? 40 + adiante : 200 + adiante);
      var sub = criarMundoInfinito(FONTE[tipo], ((seed * 31) + k * 7919) >>> 0, EXTRAS[tipo]);
      sub.semMarcas = true;
      segs.push({ k: k, tipo: tipo, a: fimX, L: L, off: off, sub: sub });
      segA.push(fimX);
      fimX += L;
      ultimo = tipo;
    }
    function garantir(x) { while (fimX < x + 2600) novoSeg(); }
    function segEm(x) {
      garantir(x);
      var i = buscaPrimeiro(segA, x + 0.0001) - 1;
      return segs[Math.max(0, i)];
    }
    function xs(sg, x) { return x - sg.a + sg.off; }

    m.garantirAte = function (x) { garantir(x); var sg = segEm(x); sg.sub.garantirAte(xs(sg, x)); };
    // campoClaro (só para teste, sem mudar o desenho): o IR vê o chão do labirinto/cones branco como o resto
    m.campoClaro = false;
    m.lum = function (x, y) {
      var sg = segEm(x); var v = sg.sub.lum(xs(sg, x), y);
      return (m.campoClaro && sg.tipo !== 'linha' && v < 0.5) ? LUM_FAIXA : v;
    };
    m.verde = function (x, y) { var sg = segEm(x); return sg.sub.verde(xs(sg, x), y); };
    m.efeitoPiso = function (x) { var sg = segEm(x); return sg.sub.efeitoPiso(xs(sg, x)); };
    m.nivelEm = function (x) { return Math.min(NIVEL_MAX, 1 + Math.floor(segEm(x).k / 2)); };
    m.zonaEm = function (x) { var sg = segEm(x); return sg.sub.zonaEm(xs(sg, x)); };
    m.trechoEm = function (x) { var sg = segEm(x); return { n: sg.k + 1, tipo: sg.tipo, nome: NOME[sg.tipo], x0: sg.a, x1: sg.a + sg.L }; };
    // progresso = x do mundo (os trechos não têm a mesma medida de comprimento); "fora" vem do trecho atual
    m.progresso = function (x, y) {
      var sg = segEm(x);
      // O Misto recorta os obstáculos nas emendas e mede o avanço pelo x global.
      var p = sg.sub.progressoBase(xs(sg, x), y);
      var linha = sg.tipo === 'linha';
      m.tipo = linha ? 'linha' : 'obstaculos';
      m.tempoFora = linha ? 2 : 0.8;
      var procurando = linha && sg.k > 0 && (x - sg.a) < 260; // saiu do corredor: tempo para achar a linha
      var fora = procurando ? false : p.fora;
      if (m.campoClaro && !linha) fora = false; // sem borda visível: só as paredes seguram
      // contornando bloco: até 100 px (45 cm) de um obstáculo, sair da linha não conta (igual ao treino da RL)
      if (fora && linha && m.obstaculosEntre(x - 100, x + 100).some(function (o) { return Math.hypot(o.x - x, o.y - y) < 100; })) fora = false;
      return { s: x, d: p.d, fora: fora };
    };
    m.obstaculosEntre = function (x0, x1) {
      garantir(x1 + 50);
      var out = [];
      for (var i = Math.max(0, buscaPrimeiro(segA, x0 - 40) - 1); i < segs.length && segs[i].a <= x1 + 40; i++) {
        var sg = segs[i];
        var lo = sg.a + (sg.tipo === 'linha' ? 120 : 150), hi = sg.a + sg.L - (sg.tipo === 'linha' ? 60 : 40);
        var lista = sg.sub.obstaculosEntre(xs(sg, Math.max(x0, sg.a)), xs(sg, Math.min(x1, sg.a + sg.L)));
        for (var j = 0; j < lista.length; j++) {
          var o = lista[j];
          if (!o._mx) o._mx = Object.assign({}, o, { x: o.x + sg.a - sg.off });
          if (o._mx.x >= lo && o._mx.x <= hi && o._mx.x >= x0 - 40 && o._mx.x <= x1 + 40) out.push(o._mx);
        }
      }
      return out;
    };
    m.raycast = function (x, y, th, maxCm, extraHit, hCm) {
      var alcance = (maxCm || 165) / 0.45 + 20;
      return raycastObstaculos(x, y, th, maxCm, m.obstaculosEntre(x - alcance, x + alcance), extraHit || null, LIM_MUNDO, hCm);
    };
    m.pose = function (idx, two) { garantir(0); return segs[0].sub.pose(idx, two); };
    m.metros = function (px) { return px * PX_PARA_M; };
    m.desenhar = function (ctx, x0, x1) {
      garantir(x1 + 50);
      for (var i = Math.max(0, buscaPrimeiro(segA, x0) - 1); i < segs.length && segs[i].a <= x1; i++) {
        var sg = segs[i];
        var xa = Math.max(x0 - 2, sg.a), xb = Math.min(x1 + 2, sg.a + sg.L);
        if (xb <= xa) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(xa, 0, xb - xa, ARENA_H);
        ctx.clip();
        ctx.translate(sg.a - sg.off, 0);
        sg.sub.desenhar(ctx, xs(sg, xa), xs(sg, xb));
        ctx.restore();
        if (sg.k > 0 && sg.a >= x0 - 300) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 90, 31, 0.8)';
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 8]);
          ctx.beginPath(); ctx.moveTo(sg.a, 0); ctx.lineTo(sg.a, ARENA_H); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#FF5A1F';
          ctx.font = '700 12px monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText('TRECHO ' + (sg.k + 1) + ' · ' + NOME[sg.tipo], sg.a + 8, 32);
          ctx.restore();
        }
      }
      // marcas de distância do mundo misto (as dos trechos ficam desligadas)
      var passoM = 1 / PX_PARA_M, ini = 110;
      ctx.save();
      ctx.fillStyle = 'rgba(71, 85, 105, 0.9)';
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.font = '700 11px monospace';
      ctx.textAlign = 'center';
      for (var k2 = Math.max(0, Math.floor((x0 - ini) / passoM)); ini + k2 * passoM <= x1; k2++) {
        var mx = ini + k2 * passoM, cinco = k2 % 5 === 0;
        ctx.beginPath(); ctx.moveTo(mx, ARENA_H); ctx.lineTo(mx, ARENA_H - (cinco ? 12 : 6)); ctx.stroke();
        if (cinco && k2 > 0) ctx.fillText(k2 + ' m', mx, ARENA_H - 20);
      }
      ctx.restore();
    };
    garantir(1200);
    return m;
  }

  function criarMundoInfinito(preset, seed, extrasOpts) {
    if (preset === 'misto') return criarMundoMisto(seed, extrasOpts);
    var rng = rngPista(seed);
    var linha = /^segue-linha|^resgate$/.test(preset || '');
    var exCfg = normInfExtras(extrasOpts);
    var exAtivos = INF_EXTRA_KEYS.filter(function (k) {
      if (!exCfg[k]) return false;
      if (!linha && (k === 'falha' || k === 'cruzamento' || k === 'verde' || k === 'sombra')) return false;
      return true;
    });
    var filaPrior = [];
    if (exCfg.prioridade && exAtivos.indexOf(exCfg.prioridade) !== -1) filaPrior.push(exCfg.prioridade);
    for (var pei = 0; pei < exAtivos.length; pei++) {
      if (exAtivos[pei] !== exCfg.prioridade && filaPrior.length < 5) filaPrior.push(exAtivos[pei]);
    }
    var m = {
      tipo: linha ? 'linha' : 'obstaculos',
      preset: preset,
      seed: seed,
      extras: exCfg,
      saltoMax: preset === 'resgate' ? 320 : (linha ? 90 : 160),
      raiaUnica: linha,
      tempoFora: linha ? (preset === 'resgate' ? 4 : 2) : 0.8,
      limites: LIM_MUNDO_ROBO
    };
    var vx = [], vy = [], vs = [], segGap = []; // polilinha central (x nunca decresce); segGap[i]: segmento i..i+1 é falha
    var extras = [];                             // polilinhas auxiliares: { x0, x1, pts: [[x,y,s], ...] }
    var invZonas = [];                           // trechos de faixa invertida: { x0, x1 }
    var verdes = [];                             // marcadores verdes OBR antes de interseções: { x, y, w, h }
    var rampas = [];                             // trechos com atrito variável / desvio lateral: { x0, x1, multVel, desvioOmega }
    var sombras = [];                            // manchas de sombra IR ao lado da faixa: { x, y, rx, ry, lum }
    var obst = [], obstX = [];                   // obstáculos ordenados por x
    var zonas = [], zonasX = [];
    var fronteira = 0;
    var cx = 40, cy = ARENA_H / 2, cs = 0, nivelAtual = 0;

    function abrirZonaSePreciso(xAqui, nivel) {
      if (nivel <= nivelAtual) return;
      nivelAtual = nivel;
      var paleta = linha ? PISOS_CLAROS : PISOS_ESCUROS;
      var cor = paleta[(nivel - 1) % paleta.length];
      zonas.push({ x0: xAqui, nivel: nivel, cor: cor, lum: lumHex(cor), nome: DESAFIOS_NIVEL[m.tipo][nivel - 1] });
      zonasX.push(xAqui);
    }
    function pushObst(o) { obst.push(o); obstX.push(o.x); }
    function addExtraPoly(pts) {
      if (!pts || pts.length < 2) return;
      var x0 = Infinity, x1 = -Infinity;
      for (var i = 0; i < pts.length; i++) {
        if (pts[i][0] < x0) x0 = pts[i][0];
        if (pts[i][0] > x1) x1 = pts[i][0];
      }
      extras.push({ x0: x0, x1: x1, pts: pts });
    }
    function emZonaInvertida(x) {
      for (var i = 0; i < invZonas.length; i++) {
        if (x >= invZonas[i].x0 && x <= invZonas[i].x1) return true;
      }
      return false;
    }

    // ---------- mundo de linha ----------
    function addV(x, y, gap) {
      if (vx.length) {
        var dx = x - vx[vx.length - 1], dy = y - vy[vy.length - 1];
        var dd = Math.hypot(dx, dy);
        if (dd < 0.01) return;
        cs += dd;
        segGap.push(gap === 'salto' ? 'salto' : Boolean(gap));
      }
      vx.push(x); vy.push(y); vs.push(cs);
      cx = x; cy = y;
    }
    function reta(L, gap) {
      var n = Math.max(1, Math.ceil(L / 6));
      var x0 = cx;
      for (var k = 1; k <= n; k++) addV(x0 + (L * k) / n, cy, gap);
    }
    function rMin(nivel) { return Math.max(45, 170 - nivel * 16); }
    function alvoY(amp) {
      // sorteia deslocamento vertical que mantém a linha em [90, 498], puxando para o centro
      var sobe = cy > ARENA_H / 2 ? rng() < 0.7 : rng() < 0.3;
      var d = sobe ? -amp : amp;
      var alvo = clamp(cy + d, 90, ARENA_H - 90);
      return alvo - cy;
    }
    function curvaS(nivel) {
      var dy = alvoY(sortear(rng, 60, 110 + nivel * 25));
      if (Math.abs(dy) < 30) { reta(120); return; }
      var L = Math.max(Math.sqrt((rMin(nivel) * Math.PI * Math.PI * Math.abs(dy)) / 2), Math.abs(dy) * 1.1) * sortear(rng, 1, 1.3);
      var x0 = cx, y0 = cy, n = Math.ceil(L / 6);
      for (var k = 1; k <= n; k++) {
        var t = k / n;
        addV(x0 + L * t, y0 + dy * (1 - Math.cos(Math.PI * t)) / 2);
      }
    }
    function onda(nivel) {
      var nOnd = (nivel >= 4 && rng() < 0.5) ? 2 : 1;
      var A = sortear(rng, 40, 60 + nivel * 12);
      var lado = cy > ARENA_H / 2 ? -1 : 1;
      if (cy + lado * A < 90 || cy + lado * A > ARENA_H - 90) A = Math.max(30, lado < 0 ? cy - 90 : ARENA_H - 90 - cy);
      var L = Math.sqrt(rMin(nivel) * 2 * Math.PI * Math.PI * nOnd * nOnd * A) * sortear(rng, 1, 1.25);
      var x0 = cx, y0 = cy, n = Math.ceil(L / 6);
      for (var k = 1; k <= n; k++) {
        var t = k / n;
        addV(x0 + L * t, y0 + lado * A * (1 - Math.cos(2 * Math.PI * nOnd * t)) / 2);
      }
    }
    function degrau(nivel, dyForcado) {
      var dy = dyForcado !== undefined ? dyForcado : alvoY(sortear(rng, 90, 220));
      if (Math.abs(dy) < 60) { reta(100); return; }
      var r = rng() < Math.min(0.85, 0.35 + nivel * 0.1) ? 0 : sortear(rng, 22, 40);
      var sg = dy > 0 ? 1 : -1;
      reta(40);
      var x0 = cx, y0 = cy, k, n, a;
      if (r > 0) {
        n = 8;
        for (k = 1; k <= n; k++) { a = (k / n) * Math.PI / 2; addV(x0 + r * Math.sin(a), y0 + sg * r * (1 - Math.cos(a))); }
      }
      var yv0 = cy, yv1 = y0 + dy - sg * r;
      n = Math.max(1, Math.ceil(Math.abs(yv1 - yv0) / 6));
      for (k = 1; k <= n; k++) addV(cx, yv0 + ((yv1 - yv0) * k) / n);
      if (r > 0) {
        var xa = cx, ya = cy;
        n = 8;
        for (k = 1; k <= n; k++) { a = (k / n) * Math.PI / 2; addV(xa + r * (1 - Math.cos(a)), ya + sg * r * Math.sin(a)); }
      }
      reta(60);
    }
    function falha(nivel) {
      reta(sortear(rng, 60, 120));
      reta(Math.min(50, 26 + nivel * 3), true);
      reta(sortear(rng, 90, 150));
    }
    function obstaculoNaLinha(nivel) {
      var x0 = cx, y0 = cy, s0 = cs;
      reta(340);
      var trecho = { x0: x0, x1: cx, s0: s0 };
      pushObst({ x: x0 + 160, y: y0, w: 30, h: 30, label: 'Obs', trecho: trecho, yLinha: y0, raioDesvio: 100 });
      if ((nivel || 1) >= 3 || rng() < 0.45) {
        pushObst({ x: x0 + 275, y: clamp(y0 + (rng() < 0.5 ? -36 : 36), 86, ARENA_H - 86), w: 22, h: 22, label: 'Cone',
          trecho: trecho, yLinha: y0, raioDesvio: 65 });
      }
    }
    function centralizarSeBorda(nivel) {
      if (cy < 155 || cy > ARENA_H - 155) {
        var dy = (ARENA_H / 2) - cy;
        var L = 110, x0 = cx, y0 = cy, n = Math.ceil(L / 6);
        for (var k = 1; k <= n; k++) {
          var t = k / n;
          addV(x0 + L * t, y0 + dy * (1 - Math.cos(Math.PI * t)) / 2);
        }
      }
    }
    function pecaLoop(nivel) {
      centralizarSeBorda(nivel);
      reta(72);
      var x0 = cx, y0 = cy, sBase = cs;
      var sg = y0 > ARENA_H / 2 ? -1 : 1;
      var space = sg < 0 ? (y0 - 78) : (ARENA_H - 78 - y0);
      var Rx = sortear(rng, 60, 74);
      var Ry = sortear(rng, 40, Math.max(42, Math.min(58, space / 1.95)));
      var jx = sortear(rng, -8, 10), jy = sortear(rng, -7, 7);
      var xCross = x0 - sortear(rng, 20, 30);
      var xEnd = x0 + sortear(rng, 88, 104);
      var ctrl = [
        [x0 - 42, y0],
        [x0, y0],
        [x0 + Rx * 0.94 + jx * 0.4, y0 + sg * Ry * 0.86 + jy],
        [x0 + Rx * 0.16 + jx, y0 + sg * Ry * 1.86],
        [x0 - Rx * 0.72, y0 + sg * Ry * 0.92 - jy * 0.5],
        [xCross, y0],
        [x0 + sortear(rng, 18, 30), y0 - sg * Ry * sortear(rng, 0.76, 0.94)],
        [xEnd, y0],
        [xEnd + 44, y0]
      ];
      var loopPts = [[x0, y0, sBase]];
      var prevX = x0, prevY = y0, sAcc = 0;
      for (var i = 1; i < ctrl.length - 2; i++) {
        var p0 = ctrl[i - 1], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[i + 2];
        var segN = 8;
        for (var k = 1; k <= segN; k++) {
          var t = k / segN, t2 = t * t, t3 = t2 * t;
          var px = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
          var py = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
          py = clamp(py, 68, ARENA_H - 68);
          sAcc += Math.hypot(px - prevX, py - prevY);
          loopPts.push([px, py, sBase + sAcc]);
          prevX = px; prevY = py;
        }
      }
      addExtraPoly(loopPts);
      addV(prevX, prevY, 'salto');
      cs = sBase + sAcc;
      vs[vs.length - 1] = cs;
      reta(50);
    }
    function pecaRamif(nivel) {
      centralizarSeBorda(nivel);
      reta(30);
      var spanMax = Math.max(48, Math.min(cy - 94, ARENA_H - 94 - cy, 74));
      var span = sortear(rng, 48, spanMax);
      var sg = rng() < 0.5 ? -1 : 1;
      var x0 = cx, y0 = cy, sBase = cs;
      var lenSplit = 72, lenMid = 115, lenTotal = lenSplit * 2 + lenMid;
      var altPts = [[x0, y0, sBase]];
      var n = 36;
      for (var k = 1; k <= n; k++) {
        var d = (lenTotal * k) / n;
        var off = 0;
        if (d < lenSplit) off = span * (1 - Math.cos(Math.PI * (d / lenSplit))) / 2;
        else if (d <= lenSplit + lenMid) off = span;
        else off = span * (1 + Math.cos(Math.PI * ((d - lenSplit - lenMid) / lenSplit))) / 2;
        addV(x0 + d, y0 + sg * off);
        altPts.push([x0 + d, y0 - sg * off, sBase + d]);
      }
      addExtraPoly(altPts);
      reta(45);
    }
    function pecaLabirintoLinha(nivel) {
      reta(55);
      var yBase = cy;
      reta(260);
      var nParedes = nivel >= 4 ? 3 : 2;
      for (var p = 0; p < nParedes; p++) {
        var wx = cx - 220 + p * 95;
        var abertura = 115;
        var vemTopo = (p + (rng() < 0.5 ? 0 : 1)) % 2 === 0;
        if (vemTopo) {
          var hTop = Math.max(40, yBase - abertura * 0.6);
          pushObst({ x: wx, y: hTop / 2, w: 24, h: hTop, label: '' });
        } else {
          var yBot = Math.min(ARENA_H - 40, yBase + abertura * 0.6);
          pushObst({ x: wx, y: (yBot + ARENA_H) / 2, w: 24, h: ARENA_H - yBot, label: '' });
        }
      }
      reta(45);
    }
    function pecaCruzamento() {
      reta(95);
      var xm = cx, ym = cy, sM = cs;
      reta(105);
      var tilted = rng() < 0.45 ? sortear(rng, -34, 34) : 0;
      var hSpan = Math.min(82, Math.min(ym - 86, ARENA_H - 86 - ym));
      addExtraPoly([
        [xm - tilted, ym - hSpan, sM],
        [xm, ym, sM],
        [xm + tilted, ym + hSpan, sM]
      ]);
    }
    function pecaInvertida(nivel) {
      reta(30);
      var xi0 = cx;
      if (rng() < 0.5) reta(220);
      else curvaS(Math.min(3, nivel));
      invZonas.push({ x0: xi0, x1: cx });
      reta(35);
    }
    function pecaVerde(nivel) {
      centralizarSeBorda(nivel);
      reta(55);
      var x0 = cx, y0 = cy, sBase = cs;
      var sg = y0 < 170 ? 1 : (y0 > ARENA_H - 170 ? -1 : (rng() < 0.5 ? -1 : 1));
      // Quadrado verde OBR antes da bifurcação, no lado da curva obrigatória
      verdes.push({ x: x0 - 24, y: y0 + sg * 17 - 9, w: 18, h: 18 });
      var dy = sg * sortear(rng, 58, 76);
      var L = 110, n = 18;
      var altPts = [[x0, y0, sBase]];
      for (var k = 1; k <= n; k++) {
        var t = k / n;
        addV(x0 + L * t, y0 + dy * (1 - Math.cos(Math.PI * t)) / 2);
        if (k <= 12) {
          var td = k / 12;
          altPts.push([x0 + 78 * td, y0 - sg * 22 * td, sBase + 78 * td]);
        }
      }
      addExtraPoly(altPts);
      reta(45);
    }
    function pecaRampa(nivel) {
      reta(30);
      var rx0 = cx;
      if (rng() < 0.65) reta(225);
      else curvaS(Math.min(3, nivel));
      var rx1 = cx;
      var dir = rng() < 0.5 ? -1 : 1;
      rampas.push({
        x0: rx0,
        x1: rx1,
        multVel: 0.62,
        desvioOmega: dir * Math.min(0.28, 0.14 + (nivel || 1) * 0.025)
      });
      reta(30);
    }
    function pecaBeco(nivel) {
      centralizarSeBorda(nivel);
      reta(45);
      var x0 = cx, y0 = cy, sBase = cs;
      var sg = y0 < 185 ? 1 : (y0 > ARENA_H - 185 ? -1 : (rng() < 0.5 ? -1 : 1));
      var dyMain = sg * sortear(rng, 68, 86);
      var dyBeco = -sg * sortear(rng, 58, 74);
      var L = 125, n = 20;
      var becoPts = [[x0, y0, sBase]];
      for (var k = 1; k <= n; k++) {
        var t = k / n;
        addV(x0 + L * t, y0 + dyMain * (1 - Math.cos(Math.PI * t)) / 2);
        becoPts.push([x0 + (L - 10) * t, y0 + dyBeco * (1 - Math.cos(Math.PI * t)) / 2, sBase + (L - 10) * t]);
      }
      addExtraPoly(becoPts);
      var endPt = becoPts[becoPts.length - 1];
      pushObst({ x: endPt[0] + 18, y: clamp(endPt[1], 74, ARENA_H - 74), w: 26, h: 26, label: 'Beco' });
      reta(70);
    }
    function pecaGargalo(nivel) {
      centralizarSeBorda(nivel);
      reta(35);
      var gx0 = cx + 25;
      var gy = clamp(cy, 150, ARENA_H - 150);
      reta(250);
      var aberturas = [166, 128, Math.max(94, 102 - Math.min(8, (nivel || 1) * 2))];
      for (var p = 0; p < aberturas.length; p++) {
        var wx = gx0 + p * 86;
        var ab = aberturas[p];
        var hTop = Math.max(26, gy - ab / 2);
        var yBot = Math.min(ARENA_H - 26, gy + ab / 2);
        pushObst({ x: wx, y: hTop / 2, w: 22, h: hTop, label: '' });
        pushObst({ x: wx, y: (yBot + ARENA_H) / 2, w: 22, h: ARENA_H - yBot, label: '' });
      }
      reta(40);
    }
    function pecaSombra(nivel) {
      reta(30);
      var nPatches = 5;
      var xStep = 44;
      for (var k = 0; k < nPatches; k++) {
        reta(k === 0 ? 35 : xStep);
        var side = (k % 2 === 0 ? 1 : -1);
        var sy = clamp(cy + side * sortear(rng, 19, 34), 60, ARENA_H - 60);
        sombras.push({
          x: cx,
          y: sy,
          rx: sortear(rng, 20, 32),
          ry: sortear(rng, 11, 17),
          lum: 0.56
        });
      }
      reta(35);
    }
    function executarEscolhaLinha(escolha, nivel) {
      if (escolha === 'reta') reta(Math.max(70, sortear(rng, 140, 320) * (1 - 0.07 * (nivel - 1))));
      else if (escolha === 's') curvaS(nivel);
      else if (escolha === 'onda') onda(nivel);
      else if (escolha === 'degrau') degrau(nivel);
      else if (escolha === 'zigue' || escolha === 'curva90') {
        var dy1 = alvoY(sortear(rng, 90, 165));
        degrau(nivel, dy1);
        degrau(nivel, -dy1 * sortear(rng, 0.72, 1));
      } else if (escolha === 'falha') falha(nivel);
      else if (escolha === 'obst') obstaculoNaLinha(nivel);
      else if (escolha === 'loop') pecaLoop(nivel);
      else if (escolha === 'ramif') pecaRamif(nivel);
      else if (escolha === 'labirinto') pecaLabirintoLinha(nivel);
      else if (escolha === 'cruzamento') pecaCruzamento();
      else if (escolha === 'invertida') pecaInvertida(nivel);
      else if (escolha === 'verde') pecaVerde(nivel);
      else if (escolha === 'rampa') pecaRampa(nivel);
      else if (escolha === 'beco') pecaBeco(nivel);
      else if (escolha === 'gargalo') pecaGargalo(nivel);
      else if (escolha === 'sombra') pecaSombra(nivel);
    }
    function proximaPecaLinha() {
      var nivel = Math.min(NIVEL_MAX, 1 + Math.floor(cs / NIVEL_PX));
      abrirZonaSePreciso(cx, nivel);
      if (vx.length === 0) { addV(cx, cy); reta(180); return; }
      var escolha = null;
      if (filaPrior.length > 0) {
        escolha = filaPrior.shift();
      } else {
        var lista = pecasDoPreset(preset).filter(function (p) { return nivel >= p[2]; }).slice();
        for (var ei = 0; ei < exAtivos.length; ei++) {
          var key = exAtivos[ei];
          lista.push([key === 'curva90' ? 'curva90' : key, 4, 1]);
        }
        var tot = lista.reduce(function (acc, p) { return acc + p[1]; }, 0);
        var sorteio = rng() * tot;
        escolha = lista[0][0];
        for (var i = 0; i < lista.length; i++) { sorteio -= lista[i][1]; if (sorteio <= 0) { escolha = lista[i][0]; break; } }
      }
      executarEscolhaLinha(escolha, nivel);
      // trecho calmo curto entre peças (cai com o nível)
      reta(Math.max(24, 80 - nivel * 8));
    }

    // ---------- mundo de obstáculos ----------
    var colX = 380;
    function proximaColuna() {
      var nivel = Math.min(NIVEL_MAX, 1 + Math.floor(colX / NIVEL_PX));
      abrirZonaSePreciso(zonas.length ? colX : 0, nivel);
      var abertura = Math.max(90, 175 - nivel * 11);
      var gy = sortear(rng, FAIXA_TOPO + 30 + abertura / 2, FAIXA_BASE - 30 - abertura / 2);
      if (filaPrior.length > 0 && exAtivos.length) {
        var ex = filaPrior.shift();
        if (ex === 'loop') {
          pushObst({ x: colX + 35, y: gy, w: 54, h: 54, label: 'Ilha' });
          colX += 195;
          return;
        } else if (ex === 'ramif') {
          pushObst({ x: colX + 60, y: gy, w: 130, h: 22, label: '' });
          colX += 240;
          return;
        } else if (ex === 'labirinto' || ex === 'curva90') {
          for (var g2 = 0; g2 < 2; g2++) {
            var gx = colX + g2 * 125;
            var gGap = sortear(rng, FAIXA_TOPO + 95, FAIXA_BASE - 95);
            var hT = gGap - abertura / 2, yB = gGap + abertura / 2;
            if (g2 % 2 === 0) pushObst({ x: gx, y: hT / 2, w: 24, h: hT, label: '' });
            else pushObst({ x: gx, y: (yB + ARENA_H) / 2, w: 24, h: ARENA_H - yB, label: '' });
          }
          colX += 280;
          return;
        } else if (ex === 'invertida') {
          invZonas.push({ x0: colX - 20, x1: colX + 200 });
        } else if (ex === 'rampa') {
          var dirP = rng() < 0.5 ? -1 : 1;
          rampas.push({ x0: colX, x1: colX + 220, multVel: 0.62, desvioOmega: dirP * 0.18 });
          colX += 240;
          return;
        } else if (ex === 'beco') {
          var sgP = gy < ARENA_H / 2 ? 1 : -1;
          var byP = clamp(gy - sgP * 92, FAIXA_TOPO + 46, FAIXA_BASE - 46);
          pushObst({ x: colX + 55, y: byP - sgP * 34, w: 100, h: 18, label: '' });
          pushObst({ x: colX + 105, y: byP, w: 22, h: 68, label: 'Beco' });
          colX += 230;
          return;
        } else if (ex === 'gargalo') {
          var gyG = clamp(gy, FAIXA_TOPO + 95, FAIXA_BASE - 95);
          var absG = [168, 130, Math.max(96, 106 - nivel * 2)];
          for (var gi = 0; gi < absG.length; gi++) {
            var gxG = colX + gi * 90;
            var hTG = Math.max(24, gyG - absG[gi] / 2);
            var yBG = Math.min(ARENA_H - 24, gyG + absG[gi] / 2);
            pushObst({ x: gxG, y: hTG / 2, w: 22, h: hTG, label: '' });
            pushObst({ x: gxG, y: (yBG + ARENA_H) / 2, w: 22, h: ARENA_H - yBG, label: '' });
          }
          colX += 295;
          return;
        }
      }
      if (exAtivos.length && rng() < 0.45) {
        var pickEx = exAtivos[Math.floor(rng() * exAtivos.length)];
        if (pickEx === 'loop') { pushObst({ x: colX + 30, y: gy, w: 52, h: 52, label: 'Ilha' }); colX += 190; return; }
        if (pickEx === 'ramif') { pushObst({ x: colX + 55, y: gy, w: 120, h: 22, label: '' }); colX += 230; return; }
        if (pickEx === 'invertida') invZonas.push({ x0: colX - 15, x1: colX + 190 });
        if (pickEx === 'rampa') { rampas.push({ x0: colX, x1: colX + 210, multVel: 0.62, desvioOmega: (rng() < 0.5 ? -1 : 1) * 0.18 }); colX += 230; return; }
        if (pickEx === 'beco') {
          var sgR = gy < ARENA_H / 2 ? 1 : -1;
          var byR = clamp(gy - sgR * 90, FAIXA_TOPO + 46, FAIXA_BASE - 46);
          pushObst({ x: colX + 55, y: byR - sgR * 32, w: 95, h: 18, label: '' });
          pushObst({ x: colX + 102, y: byR, w: 22, h: 64, label: 'Beco' });
          colX += 225;
          return;
        }
        if (pickEx === 'gargalo') {
          var gyR = clamp(gy, FAIXA_TOPO + 95, FAIXA_BASE - 95);
          var absR = [166, 128, 98];
          for (var gr = 0; gr < absR.length; gr++) {
            var gxR = colX + gr * 88;
            var hTR = Math.max(24, gyR - absR[gr] / 2);
            var yBR = Math.min(ARENA_H - 24, gyR + absR[gr] / 2);
            pushObst({ x: gxR, y: hTR / 2, w: 22, h: hTR, label: '' });
            pushObst({ x: gxR, y: (yBR + ARENA_H) / 2, w: 22, h: ARENA_H - yBR, label: '' });
          }
          colX += 290;
          return;
        }
      }
      var lab = preset === 'labirinto' || Boolean(exCfg.labirinto);
      var r = rng();
      if (lab ? r < 0.55 : r < 0.2) {
        // portão: paredes acima e abaixo da abertura (ou só uma, vinda de uma das bordas)
        var soUma = rng() < (lab ? 0.45 : 0.6);
        var topo = gy - abertura / 2, base = gy + abertura / 2;
        if (!soUma || rng() < 0.5) pushObst({ x: colX, y: topo / 2, w: 24, h: topo, label: '' });
        if (!soUma || (soUma && obst.length && obst[obst.length - 1].x !== colX)) pushObst({ x: colX, y: (base + ARENA_H) / 2, w: 24, h: ARENA_H - base, label: '' });
      } else {
        // cones/blocos espalhados, sem invadir a abertura
        var qtd = 1 + Math.floor(nivel / 2) + (lab ? 0 : 1);
        var postos = [];
        for (var t = 0; t < qtd * 4 && postos.length < qtd; t++) {
          var py = sortear(rng, FAIXA_TOPO + 14, FAIXA_BASE - 14);
          if (Math.abs(py - gy) < abertura / 2 + 14) continue;
          if (postos.some(function (q) { return Math.abs(q - py) < 50; })) continue;
          postos.push(py);
        }
        postos.sort(function (a, b) { return a - b; });
        postos.forEach(function (py) {
          var cone = lab ? rng() < 0.3 : rng() < 0.8;
          pushObst({ x: colX + sortear(rng, -18, 18), y: py, w: cone ? 22 : 30, h: cone ? 22 : 30, label: cone ? 'Cone' : 'Obs' });
        });
      }
      var passo = Math.max(170, 300 - (nivel - 1) * 19) * sortear(rng, 0.9, 1.2);
      colX += passo;
    }

    // Ordena obstáculos que saíram fora de ordem (jitter dos cones).
    function reordenar() {
      obst.sort(function (a, b) { return a.x - b.x; });
      obstX = obst.map(function (o) { return o.x; });
    }

    function garantirAte(x) {
      if (x <= fronteira) return;
      if (linha) {
        var obsAntes = obst.length;
        while (cx < x + 400) proximaPecaLinha();
        if (obst.length !== obsAntes) reordenar();
        fronteira = cx - 400;
      } else {
        if (!zonas.length) abrirZonaSePreciso(0, 1);
        while (colX < x + 400) proximaColuna();
        reordenar();
        fronteira = colX - 400;
      }
    }

    function zonaEm(x) {
      garantirAte(x);
      var i = buscaPrimeiro(zonasX, x + 0.0001) - 1;
      return zonas[Math.max(0, i)];
    }

    function pertoExtra(x, y, maxR2, sRef, saltoMax) {
      var melhor = null, melhorScore = Infinity;
      var temRef = sRef !== undefined && sRef !== null;
      var jumpLim = Math.min(saltoMax || 90, 120);
      for (var ei = 0; ei < extras.length; ei++) {
        var ex = extras[ei];
        if (ex.x1 < x - 45 || ex.x0 > x + 45) continue;
        var pts = ex.pts;
        for (var pi = 0; pi < pts.length - 1; pi++) {
          var ax = pts[pi][0], ay = pts[pi][1], bx = pts[pi + 1][0], by = pts[pi + 1][1];
          var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
          var t = L2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1) : 0;
          var rx = x - (ax + t * dx), ry = y - (ay + t * dy), d2 = rx * rx + ry * ry;
          if (d2 <= maxR2) {
            var s0 = pts[pi][2] || 0, s1 = pts[pi + 1][2] || s0;
            var candS = s0 + t * (s1 - s0);
            var pen = (temRef && candS > sRef + jumpLim) ? 1000 : 0;
            if (d2 + pen < melhorScore) {
              melhorScore = d2 + pen;
              melhor = { s: candS, d2: d2 };
            }
          }
        }
      }
      return melhor;
    }

    function lumLinha(x, y) {
      garantirAte(x + 20);
      var inv = emZonaInvertida(x);
      var n = vx.length, naLinha = false;
      var i = Math.max(0, buscaPrimeiro(vx, x - 5) - 1);
      for (; i < n - 1 && vx[i] <= x + 5; i++) {
        if (segGap[i]) continue;
        var ax = vx[i], ay = vy[i], bx = vx[i + 1], by = vy[i + 1];
        var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        var t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        if (t >= 0 && t <= 1) {
          var ex = x - (ax + t * dx), ey = y - (ay + t * dy);
          if (ex * ex + ey * ey <= 25) { naLinha = true; break; }
        }
        // junta redonda no vértice i+1 (os dois segmentos vizinhos sem falha)
        if (i + 1 < n - 1 && !segGap[i + 1] && (x - bx) * (x - bx) + (y - by) * (y - by) <= 25) { naLinha = true; break; }
      }
      if (!naLinha && extras.length && pertoExtra(x, y, 25)) naLinha = true;
      if (inv) return naLinha ? LUM_FAIXA : 0.1;
      if (naLinha) return LUM_LINHA;
      for (var vi = 0; vi < verdes.length; vi++) {
        var vq = verdes[vi];
        if (x >= vq.x && x <= vq.x + vq.w && y >= vq.y && y <= vq.y + vq.h) return 0.42;
      }
      for (var si = 0; si < sombras.length; si++) {
        var sb = sombras[si];
        var dxS = (x - sb.x) / sb.rx, dyS = (y - sb.y) / sb.ry;
        if (dxS * dxS + dyS * dyS <= 1) return sb.lum;
      }
      return zonaEm(x).lum;
    }

    function lumObst(x, y) {
      if (y < FAIXA_TOPO || y > FAIXA_BASE) return LUM_FAIXA;
      if (emZonaInvertida(x)) return LUM_FAIXA * 0.85;
      return zonaEm(x).lum;
    }

    // Ponto da linha central mais próximo (raio 40): { s, d } ou null.
    function maisProximo(x, y, sRef) {
      garantirAte(x + 60);
      var n = vx.length, melhor = null, melhorD2 = 1600;
      var i = Math.max(0, buscaPrimeiro(vx, x - 40) - 1);
      for (; i < n - 1 && vx[i] <= x + 40; i++) {
        if (segGap[i] === 'salto') continue;
        var ax = vx[i], ay = vy[i], bx = vx[i + 1], by = vy[i + 1];
        var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        var t = L2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1) : 0;
        var ex = x - (ax + t * dx), ey = y - (ay + t * dy), d2 = ex * ex + ey * ey;
        if (d2 < melhorD2) { melhorD2 = d2; melhor = vs[i] + t * (vs[i + 1] - vs[i]); }
      }
      if (extras.length) {
        var hitEx = pertoExtra(x, y, melhorD2, sRef, m.saltoMax);
        if (hitEx) { melhorD2 = hitEx.d2; melhor = hitEx.s; }
      }
      return melhor === null ? null : { s: melhor, d: Math.sqrt(melhorD2) };
    }

    m.garantirAte = garantirAte;
    m.lum = linha ? lumLinha : lumObst;
    m.verde = function (x, y) {
      if (!linha || !verdes.length) return 0;
      garantirAte(x + 30);
      for (var vi = 0; vi < verdes.length; vi++) {
        var vq = verdes[vi];
        if (x >= vq.x && x <= vq.x + vq.w && y >= vq.y && y <= vq.y + vq.h) return 1;
      }
      return 0;
    };
    m.efeitoPiso = function (x) {
      for (var ri = 0; ri < rampas.length; ri++) {
        var rp = rampas[ri];
        if (x >= rp.x0 && x <= rp.x1) {
          return { multVel: rp.multVel, desvioOmega: rp.desvioOmega };
        }
      }
      return { multVel: 1, desvioOmega: 0 };
    };
    m.nivelEm = function (x) { return zonaEm(x).nivel; };
    m.zonaEm = zonaEm;
    m.progressoBase = function (x, y, sRef) {
      if (!linha) return { s: x, d: 0, fora: y < FAIXA_TOPO || y > FAIXA_BASE };
      var p = maisProximo(x, y, sRef);
      return p ? { s: p.s, d: p.d, fora: p.d > 28 } : { s: null, d: 99, fora: true };
    };
    m.progresso = function (x, y, sRef) {
      var p = m.progressoBase(x, y, sRef);
      if (!linha || !p.fora) return p;
      // Só o bloco e o cone da mesma reta. Os raios ficam dentro dos
      // 340 px da peça. Projete o avanço mesmo fora da busca normal de
      // 40 px, para a retomada não parecer um salto ou uma parada.
      for (var i = buscaPrimeiro(obstX, x - 100); i < obst.length && obstX[i] <= x + 100; i++) {
        var o = obst[i], dx = x - o.x, dy = y - o.y;
        if (o.raioDesvio && dx * dx + dy * dy < o.raioDesvio * o.raioDesvio) {
          return { s: o.trecho.s0 + (x - o.trecho.x0), d: Math.abs(y - o.yLinha), fora: false, trecho: o.trecho };
        }
      }
      return p;
    };
    m.obstaculosEntre = function (x0, x1) {
      garantirAte(x1 + 50);
      var i0 = buscaPrimeiro(obstX, x0 - 40);
      var i1 = buscaPrimeiro(obstX, x1 + 40);
      return obst.slice(i0, i1);
    };
    m.raycast = function (x, y, th, maxCm, extraHit, hCm) {
      var alcance = (maxCm || 165) / 0.45 + 20;
      return raycastObstaculos(x, y, th, maxCm, m.obstaculosEntre(x - alcance, x + alcance), extraHit || null, LIM_MUNDO, hCm);
    };
    m.pose = function (idx, two) {
      if (linha) return idx === 1 ? { x: 58, y: ARENA_H / 2, theta: 0 } : { x: 110, y: ARENA_H / 2, theta: 0 };
      if (!two) return { x: 90, y: ARENA_H / 2, theta: 0 };
      return { x: 90, y: ARENA_H / 2 + (idx === 1 ? 60 : -60), theta: 0 };
    };
    m.metros = function (px) { return px * PX_PARA_M; };

    // Desenha o trecho [x0, x1] do mundo (coordenadas de mundo; o chamador já transladou pela câmera).
    m.desenhar = function (ctx, x0, x1) {
      garantirAte(x1 + 50);
      var zi = Math.max(0, buscaPrimeiro(zonasX, x0) - 1);
      for (var z = zi; z < zonas.length && zonas[z].x0 <= x1; z++) {
        var za = Math.max(x0 - 2, zonas[z].x0);
        var zb = Math.min(x1 + 2, z + 1 < zonas.length ? zonas[z + 1].x0 : Infinity);
        ctx.fillStyle = zonas[z].cor;
        ctx.fillRect(za, 0, zb - za, ARENA_H);
      }
      for (var iv = 0; iv < invZonas.length; iv++) {
        var iz = invZonas[iv];
        if (iz.x1 < x0 - 4 || iz.x0 > x1 + 4) continue;
        ctx.fillStyle = linha ? '#11151d' : '#e2e8f0';
        ctx.fillRect(iz.x0, 0, iz.x1 - iz.x0, ARENA_H);
      }
      for (var rp = 0; rp < rampas.length; rp++) {
        var rmp = rampas[rp];
        if (rmp.x1 < x0 - 4 || rmp.x0 > x1 + 4) continue;
        ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
        ctx.fillRect(rmp.x0, FAIXA_TOPO, rmp.x1 - rmp.x0, FAIXA_BASE - FAIXA_TOPO);
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (var cxR = rmp.x0 + 18; cxR < rmp.x1 - 12; cxR += 32) {
          var dirSgn = rmp.desvioOmega >= 0 ? 1 : -1;
          ctx.moveTo(cxR - 8, ARENA_H / 2 - 22 * dirSgn);
          ctx.lineTo(cxR + 6, ARENA_H / 2);
          ctx.lineTo(cxR - 8, ARENA_H / 2 + 22 * dirSgn);
        }
        ctx.stroke();
        ctx.fillStyle = '#B45309';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('RAMPA', rmp.x0 + 6, FAIXA_TOPO + 12);
        ctx.restore();
      }
      for (var si2 = 0; si2 < sombras.length; si2++) {
        var sb2 = sombras[si2];
        if (sb2.x + sb2.rx < x0 - 4 || sb2.x - sb2.rx > x1 + 4) continue;
        ctx.fillStyle = 'rgba(100, 116, 139, 0.36)';
        ctx.beginPath();
        ctx.ellipse(sb2.x, sb2.y, sb2.rx, sb2.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      for (var vi2 = 0; vi2 < verdes.length; vi2++) {
        var vq2 = verdes[vi2];
        if (vq2.x + vq2.w < x0 - 4 || vq2.x > x1 + 4) continue;
        ctx.fillStyle = '#10B981';
        ctx.fillRect(vq2.x, vq2.y, vq2.w, vq2.h);
        ctx.strokeStyle = '#047857';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(vq2.x, vq2.y, vq2.w, vq2.h);
      }
      if (!linha) {
        ctx.fillStyle = COR_PISO_CLARO;
        ctx.fillRect(x0 - 2, 0, x1 - x0 + 4, FAIXA_TOPO);
        ctx.fillRect(x0 - 2, FAIXA_BASE, x1 - x0 + 4, ARENA_H - FAIXA_BASE);
      } else {
        function trazarLinha(cor) {
          var n = vx.length, pen = false;
          ctx.beginPath();
          for (var i = Math.max(0, buscaPrimeiro(vx, x0 - 10) - 1); i < n - 1 && vx[i] <= x1 + 10; i++) {
            if (segGap[i]) { pen = false; continue; }
            if (!pen) { ctx.moveTo(vx[i], vy[i]); pen = true; }
            ctx.lineTo(vx[i + 1], vy[i + 1]);
          }
          for (var ei = 0; ei < extras.length; ei++) {
            var ex = extras[ei];
            if (ex.x1 < x0 - 10 || ex.x0 > x1 + 10 || ex.pts.length < 2) continue;
            ctx.moveTo(ex.pts[0][0], ex.pts[0][1]);
            for (var pi = 1; pi < ex.pts.length; pi++) ctx.lineTo(ex.pts[pi][0], ex.pts[pi][1]);
          }
          ctx.strokeStyle = cor;
          ctx.lineWidth = 10;
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
        trazarLinha(COR_LINHA);
        if (invZonas.length) {
          ctx.save();
          ctx.beginPath();
          var temInvVisivel = false;
          for (var iv2 = 0; iv2 < invZonas.length; iv2++) {
            var iz2 = invZonas[iv2];
            if (iz2.x1 < x0 - 10 || iz2.x0 > x1 + 10) continue;
            ctx.rect(iz2.x0, 0, iz2.x1 - iz2.x0, ARENA_H);
            temInvVisivel = true;
          }
          if (temInvVisivel) {
            ctx.clip();
            trazarLinha(COR_PISO_CLARO);
          }
          ctx.restore();
        }
      }
      // Placas de nível e marcas de distância (na borda, fora do alcance da linha)
      var corTxt = linha ? 'rgba(71, 85, 105, 0.85)' : 'rgba(71, 85, 105, 0.9)';
      ctx.font = '700 11px monospace';
      ctx.textBaseline = 'middle';
      for (z = zi; z < zonas.length && zonas[z].x0 <= x1; z++) {
        if (zonas[z].x0 < x0 - 300) continue;
        ctx.strokeStyle = 'rgba(255, 90, 31, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(zonas[z].x0, 0);
        ctx.lineTo(zonas[z].x0, 22);
        ctx.stroke();
        ctx.fillStyle = '#FF5A1F';
        ctx.textAlign = 'left';
        ctx.fillText('NÍVEL ' + zonas[z].nivel + ' · ' + zonas[z].nome.toUpperCase(), zonas[z].x0 + 8, 13);
      }
      var passoM = 1 / PX_PARA_M; // px por metro
      var ini = m.semMarcas ? Infinity : (linha ? 110 : 90);
      ctx.fillStyle = corTxt;
      ctx.strokeStyle = corTxt;
      ctx.lineWidth = 1.5;
      ctx.textAlign = 'center';
      for (var k = Math.max(0, Math.floor((x0 - ini) / passoM)); ini + k * passoM <= x1; k++) {
        var mx = ini + k * passoM;
        var cinco = k % 5 === 0;
        ctx.beginPath();
        ctx.moveTo(mx, ARENA_H);
        ctx.lineTo(mx, ARENA_H - (cinco ? 12 : 6));
        ctx.stroke();
        if (cinco && k > 0) ctx.fillText(k + ' m', mx, ARENA_H - 20);
      }
      if (x0 < 200) {
        ctx.fillStyle = '#FF5A1F';
        ctx.textAlign = 'left';
        ctx.fillText('LARGADA ▶', 30, ARENA_H - 20);
      }
    };

    garantirAte(1200);
    return m;
  }

  // Regra de fim de percurso, igual na arena e no treino.
  // est: estado do robô (comece com {}). Retorna { ganho (px de avanço), morte (motivo ou null) }.
  function passoRegraInfinita(m, est, x, y, dt, colidiu) {
    var p = m.progresso(x, y, est && est.max);
    if (est.max === undefined) {
      var s0 = p.s !== null ? p.s : x;
      est.ini = est.max = est.marco = s0;
      est.tFora = 0;
      est.tParado = 0;
    }
    var ganho = 0;
    // Entre os raios do bloco e do cone, a projeção pode desaparecer.
    // Acompanhe o deslocamento na mesma reta sem pontuar no vazio.
    // Só confirme o avanço ao voltar ao contorno, sem saltar de trecho.
    var trecho = est.trechoDesvio;
    var continuo = trecho && x >= trecho.x0 && x <= trecho.x1 &&
      Math.abs(x - est.xDesvio) <= m.saltoMax;
    var retomou = continuo && p.trecho === trecho && est.tFora > 0 && est.tFora <= m.tempoFora;
    if (p.s !== null && p.s > est.max && (p.s - est.max <= m.saltoMax || retomou)) {
      ganho = p.s - est.max;
      est.max = p.s;
    }
    if (p.trecho && p.s === est.max) est.trechoDesvio = p.trecho;
    else if (p.s !== null || !continuo) est.trechoDesvio = null;
    est.xDesvio = x;
    if (est.max - est.marco >= 30) { est.marco = est.max; est.tParado = 0; } else est.tParado += dt;
    est.tFora = p.fora ? est.tFora + dt : 0;
    est.dist = est.max - est.ini;
    var morte = null;
    if (colidiu) morte = 'bateu';
    else if (est.tFora > m.tempoFora) morte = m.tipo === 'linha' ? 'saiu da linha' : 'saiu da pista';
    else if (est.tParado > 6) morte = 'parou';
    return { ganho: ganho, morte: morte };
  }

  var cacheMundos = [];
  function obterMundo(preset, seed, extrasOpts) {
    var chave = preset + '|' + seed + '|' + infExtrasKey(extrasOpts);
    for (var i = 0; i < cacheMundos.length; i++) if (cacheMundos[i].chave === chave) return cacheMundos[i].m;
    var m = criarMundoInfinito(preset, seed, extrasOpts);
    cacheMundos.push({ chave: chave, m: m });
    if (cacheMundos.length > 10) cacheMundos.shift();
    return m;
  }

  // Ambiente de treino (kernel da IA) numa pista infinita.
  function ambienteInfinito(preset, seed, twoRobots, extrasOpts) {
    if (!infinitoSuportado(preset)) return null;
    var m = obterMundo(preset, seed, extrasOpts);
    return {
      infinito: m,
      obstacles: m.obstaculosEntre(0, 2600),
      obstaculosPerto: function (x) { return m.obstaculosEntre(x - 60, x + 60); },
      initialPose: function (idx, two) { return m.pose(idx, two === undefined ? Boolean(twoRobots) : two); },
      waypoints: null,
      goal: null,
      limites: LIM_MUNDO_ROBO,
      limitesToque: LIM_MUNDO,
      sampleFloor: m.lum,
      raycast: function (x, y, th, maxCm, hCm) { return m.raycast(x, y, th, maxCm, null, hCm); }
    };
  }

  function defaultLayoutOffset(index, count, mode) {
    var cnt = count || 1;
    var idx = clamp(index, 0, cnt - 1);

    if (mode === 'v') {
      var vSpan = cnt <= 3 ? 28 : 38;
      var vt = cnt === 1 ? 0 : (idx / (cnt - 1)) - 0.5;
      return { fwd: Math.round((26 - Math.abs(vt) * 22) * 10) / 10, lat: Math.round(vt * vSpan * 10) / 10 };
    }

    if (mode === 'perimetro') {
      if (cnt === 1) return { fwd: 22, lat: 0 };
      if (cnt === 2) return idx === 0 ? { fwd: 22, lat: -15 } : { fwd: 22, lat: 15 };
      if (cnt === 3) {
        if (idx === 0) return { fwd: 22, lat: -16 };
        if (idx === 1) return { fwd: -20, lat: 0 };
        return { fwd: 22, lat: 16 };
      }
      var ringSlots = [
        { fwd: 23, lat: -18 },
        { fwd: 24, lat: -7 },
        { fwd: 24, lat: 7 },
        { fwd: 23, lat: 18 },
        { fwd: 2, lat: -21 },
        { fwd: 2, lat: 21 },
        { fwd: -20, lat: -14 },
        { fwd: -20, lat: 14 }
      ];
      var chosen = ringSlots[idx % ringSlots.length];
      return { fwd: chosen.fwd, lat: chosen.lat };
    }

    var span = cnt <= 3 ? 24 : 34;
    var t = cnt === 1 ? 0 : (idx / (cnt - 1)) - 0.5;
    return { fwd: 22, lat: Math.round(t * span * 10) / 10 };
  }

  function buildSensorsFromMeta(meta, legacyOffsets) {
    var list = [];
    var detected = (meta && Array.isArray(meta.detectedSensors) && meta.detectedSensors.length) ? meta.detectedSensors : null;
    if (detected) {
      var irEntries = detected.filter(function (d) { return d.typeId === 'tcrt5000' || d.typeId === 'qtr1a'; });
      var distEntries = detected.filter(function (d) { return d.typeId === 'hcsr04' || d.typeId === 'vl53l0x' || d.typeId === 'e18d80'; });
      var touchEntries = detected.filter(function (d) { return d.typeId === 'bumper'; });
      var gyroEntries = detected.filter(function (d) { return d.typeId === 'mpu6050'; });

      irEntries.forEach(function (d, idx) {
        var aMatch = /^A([0-7])$/.exec(d.pin);
        var savedOff = aMatch && legacyOffsets ? legacyOffsets[Number(aMatch[1])] : null;
        var defOff = ladoPeloNome(d.sym, defaultLayoutOffset(idx, irEntries.length, 'linha'));
        list.push({
          uid: nextUid(),
          typeId: d.typeId,
          pin: d.pin,
          mode: d.mode || 'analog',
          fwd: savedOff && typeof savedOff.fwd === 'number' ? clamp(savedOff.fwd, -28, 32) : defOff.fwd,
          lat: savedOff && typeof savedOff.lat === 'number' ? clamp(savedOff.lat, -28, 28) : defOff.lat,
          angleDeg: 0,
          lastAnalog: 900,
          lastDigital: 1,
          lastCm: 120,
          badgeText: d.mode === 'digital' ? 'HIGH(P)' : '900'
        });
      });

      distEntries.forEach(function (d, idx) {
        var span = distEntries.length > 1 ? (idx - (distEntries.length - 1) / 2) * 14 : 0;
        var spreadAngle = distEntries.length === 3 ? (idx === 0 ? -25 : (idx === 2 ? 25 : 0)) : 0;
        var symU = String(d.sym || '').toUpperCase();
        if (/(?:^|_)(?:E|ESQ|ESQUERDA|LEFT)(?:_|\d|$)/.test(symU)) {
          span = -14;
          spreadAngle = -25;
        } else if (/(?:^|_)(?:C|CEN|CENTRO|CENTER|MID)(?:_|\d|$)/.test(symU)) {
          span = 0;
          spreadAngle = 0;
        } else if (/(?:^|_)(?:D|DIR|DIREITA|RIGHT)(?:_|\d|$)/.test(symU)) {
          span = 14;
          spreadAngle = 25;
        }
        list.push({
          uid: nextUid(),
          typeId: d.typeId,
          pin: d.pin,
          mode: d.mode || (d.typeId === 'e18d80' ? 'digital' : (d.typeId === 'vl53l0x' ? 'analog' : 'pulse')),
          fwd: 24,
          lat: Math.round(span * 10) / 10,
          angleDeg: spreadAngle,
          lastAnalog: 500,
          lastDigital: 0,
          lastCm: 120,
          badgeText: d.typeId === 'e18d80' ? 'LIVRE' : '120cm'
        });
      });

      touchEntries.forEach(function (d, idx) {
        var spanT = touchEntries.length > 1 ? (idx - (touchEntries.length - 1) / 2) * 18 : 0;
        list.push({
          uid: nextUid(),
          typeId: 'bumper',
          pin: d.pin,
          mode: 'digital',
          fwd: 26,
          lat: Math.round(spanT * 10) / 10,
          angleDeg: 0,
          lastAnalog: 0,
          lastDigital: 0,
          lastCm: 120,
          badgeText: 'LIVRE'
        });
      });

      gyroEntries.forEach(function (d) {
        list.push({
          uid: nextUid(),
          typeId: 'mpu6050',
          pin: d.pin || 'I2C',
          mode: d.mode || 'gyro',
          fwd: 0,
          lat: 0,
          angleDeg: 0,
          lastAnalog: 512,
          lastDigital: 0,
          lastCm: 120,
          lastYawDeg: 0,
          badgeText: '0°'
        });
      });
      return list;
    }

    var pins = (meta && meta.sensorPins) ? meta.sensorPins : [];
    for (var i = 0; i < pins.length; i++) {
      var p = pins[i];
      var savedOffLegacy = legacyOffsets && legacyOffsets[p];
      var defOffLegacy = defaultLayoutOffset(i, pins.length, 'linha');
      list.push({
        uid: nextUid(),
        typeId: 'tcrt5000',
        pin: 'A' + p,
        mode: 'analog',
        fwd: savedOffLegacy && typeof savedOffLegacy.fwd === 'number' ? clamp(savedOffLegacy.fwd, -28, 32) : defOffLegacy.fwd,
        lat: savedOffLegacy && typeof savedOffLegacy.lat === 'number' ? clamp(savedOffLegacy.lat, -28, 28) : defOffLegacy.lat,
        angleDeg: 0,
        lastAnalog: 900,
        lastDigital: 1,
        lastCm: 120,
        badgeText: '900'
      });
    }
    if (meta && meta.hasUltrasonic) {
      list.push({
        uid: nextUid(),
        typeId: 'hcsr04',
        pin: meta.echoPinLabel || 'D12',
        mode: 'pulse',
        fwd: 24,
        lat: 0,
        angleDeg: 0,
        lastAnalog: 500,
        lastDigital: 0,
        lastCm: 120,
        badgeText: '120cm'
      });
    }
    return list;
  }

  function cloneSensorItem(s) {
    var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
    var defPin = spec.kind === 'gyro' ? 'I2C' : (spec.kind === 'ir' ? 'A0' : 'D12');
    return {
      uid: s.uid || nextUid(),
      typeId: spec.id,
      pin: normalizePinLabel(s.pin, spec.kind === 'ir') || defPin,
      mode: spec.modes.indexOf(s.mode) !== -1 ? s.mode : spec.defaultMode,
      fwd: typeof s.fwd === 'number' ? clamp(s.fwd, -28, 32) : (spec.kind === 'gyro' ? 0 : 22),
      lat: typeof s.lat === 'number' ? clamp(s.lat, -28, 28) : 0,
      angleDeg: typeof s.angleDeg === 'number' ? s.angleDeg : 0,
      alturaCm: (spec.kind === 'dist' || spec.kind === 'prox') ? Math.round(alturaSensorCm(s)) : undefined, // cm do chão
      lastAnalog: spec.kind === 'gyro' ? 512 : 900,
      lastDigital: 0,
      lastCm: 120,
      lastYawDeg: 0,
      badgeText: spec.kind === 'gyro' ? '0°' : '--'
    };
  }

  function createRobotInstance(idx, accentColor, shortTag) {
    return {
      idx: idx,
      shortTag: shortTag,
      accentColor: accentColor,
      enabled: idx === 0,
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      theta: -0.4,
      gyroZeroRad: -0.4,
      lastOmega: 0,
      leftPower: 0,
      rightPower: 0,
      maneuver: 'PARADO',
      trail: [],
      morto: null,
      inf: {},

      driveId: '2wd-traseira',
      driveCustomized: false,
      _autoDrive4wd: false,
      motorId: 'tt200',
      batteryId: 'lipo_3s_850',
      usedMah: 0,

      sensors: [],
      sensorsCustomized: false,
      legacyOffsets: {},

      energy: {
        baseMa: 45,
        sensorsMa: 0,
        motorsMa: 0,
        totalMa: 45,
        mah: 850,
        volts: 11.1,
        usedMah: 0,
        chargePct: 100,
        autonomyMin: 999
      },

      code: '',
      meta: { sensorPins: [], sensorCount: 0, hasUltrasonic: false, driver: 'Genérico' },
      status: { ok: true, message: 'Pronto para simular.' },
      runId: 0,
      running: false,
      simClockMs: 0,
      pendingTimers: [],
      serialLines: [],
      serialCurr: '',
      serialDirty: false,

      // Backward-compat properties synced from sensors
      sensorPins: [],
      sensorOffsets: {},
      sensorValues: {},
      hasUltrasonic: false,
      lastDistanceCm: 120
    };
  }

  function syncLegacyFields(r) {
    var irPins = [];
    var vals = {};
    var offs = {};
    var hasDist = false;
    var minDist = 165;
    r.sensors.forEach(function (s) {
      var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
      if (/^A([0-7])$/.test(s.pin)) {
        var pNum = Number(s.pin.slice(1));
        if (irPins.indexOf(pNum) === -1) irPins.push(pNum);
        vals[pNum] = s.lastAnalog;
        offs[pNum] = { fwd: s.fwd, lat: s.lat };
      }
      if (spec.kind === 'dist') {
        hasDist = true;
        if (s.lastCm < minDist) minDist = s.lastCm;
      }
    });
    irPins.sort(function (a, b) { return a - b; });
    r.sensorPins = irPins;
    r.sensorCount = irPins.length;
    r.sensorValues = vals;
    r.sensorOffsets = offs;
    r.hasUltrasonic = hasDist;
    r.lastDistanceCm = minDist;
  }

  // ==================== MODELO ÚNICO DE SENSOR ====================
  // Usado pela arena (_evaluateSensor) e pelo kernel de treino da IA (robo-ai-lab.js),
  // para que o robô veja o mesmo mundo no treino e na arena.
  // fonte: { lum(x,y), dist(x,y,theta,maxCm), obstaculos[], toqueExtra(x,y)?, rand()?, ruido? (0..1, só treino) }
  // ---------- Feixe dos sensores de distância (ultrassom, laser, IR de obstáculo) ----------
  // Vários raios dentro do cone. Cada raio que acerta algo devolve um "eco" com força
  //   peso do raio no cone (mais forte no centro) × reflexão da superfície ÷ distância²
  // A reflexão vem da inclinação da superfície, medida pelos raios vizinhos que batem na mesma face:
  //   som (especular): cos^8 do ângulo de incidência — parede muito inclinada manda o eco para longe;
  //   luz (difusa): cos do ângulo.
  // O sensor responde com o PRIMEIRO eco (somado numa janela de 3,4 cm, o comprimento do pulso)
  // cuja força passa do limiar. Limiar = parede lisa, de frente, ocupando o cone inteiro, em alcanceRefCm.
  // Assim um objeto pequeno (bola) só aparece mais perto, e eco fraco tem mais ruído e às vezes falha.
  function medirFeixe(s, spec, wp, fonte, rand, maxCm) {
    var F = spec.feixe || { raios: 1, meiaPotGraus: 5, alcanceRefCm: maxCm, reflexao: 'difusa', ruidoCm: 0, ruidoRel: 0 };
    var n = Math.max(1, F.raios | 0);
    var meio = Math.atan(spec.coneRad || 0.1);
    var meiaPot = (F.meiaPotGraus || 7.5) * Math.PI / 180;
    var hCm = alturaSensorCm(s);
    var raios = [];
    var somaG = 0;
    for (var i = 0; i < n; i++) {
      var phi = n === 1 ? 0 : -meio + (2 * meio * i) / (n - 1);
      var g = Math.pow(2, -(phi / meiaPot) * (phi / meiaPot));
      somaG += g;
      var d = fonte.dist(wp.x, wp.y, wp.rayTheta + phi, maxCm, hCm);
      raios.push({ phi: phi, g: g, d: (typeof d === 'number' && isFinite(d) && d < maxCm - 0.5) ? d : null });
    }
    function mesmaFace(a, b) { return a.d !== null && b && b.d !== null && Math.abs(a.d - b.d) <= Math.max(4, a.d * 0.12); }
    var ecos = [];
    for (var k = 0; k < n; k++) {
      var rk = raios[k];
      if (rk.d === null) continue;
      var ant = raios[k - 1], prox = raios[k + 1];
      var pa = mesmaFace(rk, ant) ? ant : rk, pb = mesmaFace(rk, prox) ? prox : rk;
      var cosInc = 1;
      if (pa !== pb) {
        // tangente da superfície pelos pontos vizinhos (no referencial do sensor)
        var tx = pb.d * Math.cos(pb.phi) - pa.d * Math.cos(pa.phi);
        var ty = pb.d * Math.sin(pb.phi) - pa.d * Math.sin(pa.phi);
        var tl = Math.hypot(tx, ty) || 1;
        var ux = Math.cos(rk.phi), uy = Math.sin(rk.phi);
        var sinInc = Math.abs(ux * tx + uy * ty) / tl;
        cosInc = Math.sqrt(Math.max(0, 1 - sinInc * sinInc));
      }
      var refl = F.reflexao === 'especular' ? Math.pow(cosInc, 8) : cosInc;
      var dm = Math.max(1, rk.d) / 100;
      ecos.push({ d: rk.d, a: (rk.g / somaG) * refl / (dm * dm) });
    }
    if (!ecos.length) return { cm: null, forca: 0 };
    ecos.sort(function (a, b) { return a.d - b.d; });
    var ref = (F.alcanceRefCm || maxCm) / 100;
    var limiar = 1 / (ref * ref);
    for (var e = 0; e < ecos.length; e++) {
      var soma = 0;
      for (var j = e; j < ecos.length && ecos[j].d <= ecos[e].d + 3.4; j++) soma += ecos[j].a;
      var m = soma / limiar;
      if (m < 1) continue;
      // eco fraco (até 1,5× o limiar) às vezes não dispara o receptor
      if (m < 1.5 && rand() < 0.35 * (1.5 - m) / 0.5) continue;
      var sigma = ((F.ruidoCm || 0) + (F.ruidoRel || 0) * ecos[e].d) * (1 + 1.5 * Math.max(0, 1.5 - m) / 0.5);
      var gauss = Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
      return { cm: clamp(ecos[e].d + gauss * sigma, spec.minCm || 2, maxCm), forca: m };
    }
    return { cm: null, forca: 0 };
  }

  function lerSensorModelo(s, wp, fonte) {
    var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
    var rand = fonte.rand || Math.random;
    var ruido = fonte.ruido || 0;

    if (spec.kind === 'ir') {
      var lum = fonte.lum(wp.x, wp.y);
      var jitter = (rand() - 0.5) * (s.typeId === 'qtr1a' ? 8 : 14);
      var extra = ruido > 0 ? (rand() * 2 - 1) * 900 * ruido : 0;
      var raw = Math.round(clamp(910 - lum * 790 + jitter + extra, 25, 1000));
      var dig = raw < 500 ? 0 : 1; // 0 = branco, 1 = preto
      if (s.mode === 'digital') {
        return { analog: dig ? 1023 : 0, digital: dig, cm: 120, badge: dig ? 'HIGH(P)' : 'LOW(B)' };
      }
      return { analog: raw, digital: dig, cm: 120, badge: String(raw) };
    }

    if (spec.kind === 'dist') {
      var maxCm = spec.maxCm || 400;
      var med = medirFeixe(s, spec, wp, fonte, rand, maxCm);
      var semEco = med.cm === null;
      var cmF = semEco ? maxCm : med.cm;
      if (!semEco && ruido > 0) cmF = clamp(cmF * (1 + (rand() * 2 - 1) * ruido), spec.minCm || 2, maxCm);
      var cm = Math.round(cmF);
      var semEcoUs = (spec.feixe && spec.feixe.semEcoUs) || 0;
      if (spec.curva === 'sharp') {
        // saída analógica do Sharp: tensão inversa à distância (sem alvo no alcance fica perto de 0,3 V)
        var dS = semEco ? 0 : Math.max(1, cmF);
        var volts = semEco ? 0.3 : (dS >= 7 ? 15.98 * Math.pow(dS, -0.841) : 2.98 * dS / 7);
        volts += (rand() - 0.5) * 0.04;
        return { analog: Math.round(clamp(volts / 5 * 1023, 0, 1023)), digital: 0, cm: cm, semEco: semEco, pulsoUs: 0, forca: med.forca, badge: semEco ? 'livre' : cm + 'cm' };
      }
      return {
        analog: Math.round(clamp(cm * 5, 0, 1023)), digital: !semEco && cm <= 30 ? 1 : 0, cm: cm, semEco: semEco,
        // largura do pulso no pino ECHO (µs): sem eco o HC-SR04 segura o pino em HIGH ~38 ms
        pulsoUs: semEco ? (semEcoUs || Math.round(maxCm * 58)) : Math.round(cmF * 58),
        forca: med.forca, badge: semEco ? 'sem eco' : cm + 'cm'
      };
    }

    if (spec.kind === 'prox') {
      var trig = spec.triggerCm || 35;
      var medP = medirFeixe(s, spec, wp, fonte, rand, trig * 1.6);
      var det = medP.cm !== null;
      var pCm = det ? Math.round(medP.cm) : trig + 15;
      // E18-D80NK: saída NPN com pull-up, vai a LOW (0) quando detecta o obstáculo
      return { analog: det ? 0 : 1023, digital: det ? 0 : 1, cm: pCm, badge: det ? 'DETEC' : 'LIVRE' };
    }

    if (spec.kind === 'gyro') {
      var yawDeg = (typeof fonte.yawDeg === 'number' && isFinite(fonte.yawDeg)) ? fonte.yawDeg : 0;
      if (ruido > 0) yawDeg += (rand() * 2 - 1) * 6 * ruido;
      var yRound = Math.round(yawDeg);
      return {
        analog: Math.round(clamp(512 + yawDeg * 2.8, 0, 1023)),
        digital: Math.abs(yawDeg) >= 135 ? 1 : 0,
        cm: 120,
        yawDeg: yawDeg,
        badge: (yRound >= 0 ? '+' : '') + yRound + '°'
      };
    }

    // 'touch' (bumper): paredes da arena, obstáculos e (na arena) o outro robô
    var limTouch = fonte.limites || { x0: 10, x1: ARENA_W - 10, y0: 10, y1: ARENA_H - 10 };
    var touched = (wp.x <= limTouch.x0 || wp.x >= limTouch.x1 || wp.y <= limTouch.y0 || wp.y >= limTouch.y1);
    var obs = fonte.obstaculos || [];
    for (var i = 0; !touched && i < obs.length; i++) {
      var ob = obs[i];
      if (Math.abs(wp.x - ob.x) <= ob.w * 0.55 + 4 && Math.abs(wp.y - ob.y) <= ob.h * 0.55 + 4) touched = true;
    }
    if (!touched && fonte.toqueExtra && fonte.toqueExtra(wp.x, wp.y)) touched = true;
    return { analog: touched ? 1023 : 0, digital: touched ? 1 : 0, cm: touched ? 2 : 120, badge: touched ? 'ATIVO' : 'ABERTO' };
  }

  function RoboStormSimulator(opts) {
    this.canvas = opts.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.xrayCanvas = opts.xrayCanvas || null;
    this.xrayCtx = this.xrayCanvas ? this.xrayCanvas.getContext('2d') : null;
    this.onTelemetry = opts.onTelemetry || function () {};
    this.onSerial = opts.onSerial || function () {};
    this.onStatus = opts.onStatus || function () {};
    this.onSensorLayoutChange = opts.onSensorLayoutChange || function () {};
    this.onHardwareChange = opts.onHardwareChange || function () {};
    this.onXrayHover = opts.onXrayHover || function () {};
    this.onRobotSelect = opts.onRobotSelect || function () {};

    this.arenaCanvas = document.createElement('canvas');
    this.arenaCanvas.width = ARENA_W;
    this.arenaCanvas.height = ARENA_H;
    this.arenaCtx = this.arenaCanvas.getContext('2d', { willReadFrequently: true });
    this.arenaPixels = null;
    this.arenaDirty = true;

    this.preset = 'segue-linha';
    this.modoPista = 'fixa';
    this.pistaAleatoria = false;
    this.pista = null; // pista sorteada (gerarPista) quando a pista aleatória está ligada
    this.mundo = null; // mundo infinito (criarMundoInfinito) no modo paisagem infinito
    this.infExtras = {};
    this.seedDesafios = novaSementePista(); // posição dos desafios na pista fixa
    this.desafiosFixos = null;
    this.jogoCfg = { porTime: 2, nivelFutebol: 'medio', nivelSumo: 'medio' };
    try {
      var jcRaw = JSON.parse(localStorage.getItem('robostorm_jogo_cfg_v1') || 'null');
      if (jcRaw && typeof jcRaw === 'object') {
        if (jcRaw.porTime >= 1 && jcRaw.porTime <= 3) this.jogoCfg.porTime = Math.round(jcRaw.porTime);
        if (/^(facil|medio|dificil|mestre)$/.test(jcRaw.nivelFutebol || '')) this.jogoCfg.nivelFutebol = jcRaw.nivelFutebol;
        if (/^(off|facil|medio|dificil|mestre)$/.test(jcRaw.nivelSumo || '')) this.jogoCfg.nivelSumo = jcRaw.nivelSumo;
      }
    } catch (e) {}
    this.jogo = null;   // partida de futebol/sumô (placar, tempo)
    this.npcs = [];     // carrinhos do simulador (times do futebol, rival do sumô)
    this.bola = null;
    this.camX = 0;
    this.viewW = ARENA_W;
    this.focoCamX = null;
    this.recordeInf = {};
    try {
      var recRaw = JSON.parse(localStorage.getItem('robostorm_inf_recorde_v1') || 'null');
      if (recRaw && typeof recRaw === 'object') this.recordeInf = recRaw;
    } catch (e) {}
    this.tool = 'arrastar';
    this.obstacleType = 'bloco';
    this.simSpeed = 1;
    this.paused = false;

    this.robots = [
      createRobotInstance(0, '#38BDF8', 'R1'),
      createRobotInstance(1, '#FB923C', 'R2')
    ];
    this.selectedRobotIdx = 0;
    this.robot = this.robots[0];

    this.obstacles = [];
    this.dragTarget = null;
    this.painting = false;
    this.lastPaintPt = null;
    this.xrayDragUid = null;
    this.xrayHoverUid = null;
    this.overlayRenderer = null;

    this.lastSerialFlush = 0;
    this.lastTelemetryFlush = 0;
    this.rafId = 0;
    this.lastFrameTs = 0;

    this._bindPointer();
    if (this.xrayCanvas) this._bindXrayPointer();
    this._bindResize();
    this.resetArena('segue-linha');
  }

  RoboStormSimulator.prototype._atualizarViewW = function () {
    if (!this.mundo) {
      this.viewW = ARENA_W;
    } else {
      var wrap = this.canvas && this.canvas.parentElement;
      var rect = wrap ? wrap.getBoundingClientRect() : null;
      if (rect && rect.width > 40 && rect.height > 40) {
        this.viewW = clamp(Math.round(ARENA_H * (rect.width / rect.height)), 900, 1800);
      } else {
        this.viewW = 1120;
      }
    }
    if (this.canvas && this.canvas.style) {
      this.canvas.style.aspectRatio = this.viewW + ' / ' + ARENA_H;
    }
  };

  RoboStormSimulator.prototype._bindResize = function () {
    var self = this;
    var wrap = this.canvas && this.canvas.parentElement;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    this._resizeObs = new ResizeObserver(function () {
      if (!self.mundo) return;
      var prev = self.viewW;
      self._atualizarViewW();
      if (self.viewW !== prev) self._drawFrame();
    });
    this._resizeObs.observe(wrap);
  };

  RoboStormSimulator.prototype._targetRobot = function (idx) {
    var i = (idx === 0 || idx === 1) ? idx : this.selectedRobotIdx;
    return this.robots[i];
  };

  RoboStormSimulator.prototype._anyRunning = function () {
    return this.robots[0].running || (this.robots[1].enabled && this.robots[1].running);
  };

  RoboStormSimulator.prototype._ensureLoop = function () {
    if (!this.rafId && this._anyRunning()) {
      this.lastFrameTs = performance.now();
      this._tick(this.lastFrameTs);
    }
  };

  RoboStormSimulator.prototype._rejectRobotTimers = function (r) {
    while (r.pendingTimers.length) {
      var t = r.pendingTimers.pop();
      t.reject(createAbortError());
    }
  };

  RoboStormSimulator.prototype._bindPointer = function () {
    var self = this;
    var canvas = this.canvas;

    function toLogical(ev) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: (self.mundo ? self.camX : 0) + ((ev.clientX - rect.left) / (rect.width || 1)) * (self.viewW || ARENA_W),
        y: ((ev.clientY - rect.top) / (rect.height || 1)) * ARENA_H
      };
    }

    canvas.addEventListener('pointerdown', function (ev) {
      var pt = toLogical(ev);
      if (self.tool === 'branco' || self.tool === 'preto') {
        if (self.mundo) return;
        self.painting = true;
        self.lastPaintPt = pt;
        self._paintDot(pt, self.tool === 'branco' ? '#f8fafc' : '#11151d');
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      if (self.tool === 'obstaculo') {
        if (self.mundo) return;
        for (var oi = self.obstacles.length - 1; oi >= 0; oi--) {
          var exOb = self.obstacles[oi];
          if (Math.abs(pt.x - exOb.x) <= exOb.w * 0.65 && Math.abs(pt.y - exOb.y) <= exOb.h * 0.65) {
            self.obstacles.splice(oi, 1);
            self._drawFrame();
            return;
          }
        }
        var ox = clamp(pt.x, 28, ARENA_W - 28);
        var oy = clamp(pt.y, 28, ARENA_H - 28);
        var t = self.obstacleType || 'bloco';
        var newOb = t === 'cone'
          ? { x: ox, y: oy, w: 36, h: 36, movable: false, label: 'Cone' }
          : (t === 'parede'
            ? { x: ox, y: oy, w: 24, h: 120, movable: false, label: 'Parede' }
            : { x: ox, y: oy, w: 34, h: 34, movable: false, label: 'Obs' });
        self.obstacles.push(newOb);
        self._drawFrame();
        return;
      }

      for (var i = self.obstacles.length - 1; i >= 0; i--) {
        var ob = self.obstacles[i];
        if (Math.abs(pt.x - ob.x) <= ob.w * 0.65 && Math.abs(pt.y - ob.y) <= ob.h * 0.65) {
          self.dragTarget = { kind: 'obstacle', index: i, dx: pt.x - ob.x, dy: pt.y - ob.y };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }

      for (var ri = self.robots.length - 1; ri >= 0; ri--) {
        var rb = self.robots[ri];
        if (!rb.enabled) continue;
        var distR = Math.hypot(pt.x - rb.x, pt.y - rb.y);
        if (distR <= 32) {
          self.dragTarget = { kind: 'robot', roboIdx: ri, dx: pt.x - rb.x, dy: pt.y - rb.y };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }
    });

    canvas.addEventListener('pointermove', function (ev) {
      var pt = toLogical(ev);
      if (self.painting) {
        self._paintSegment(self.lastPaintPt || pt, pt, self.tool === 'branco' ? '#f8fafc' : '#11151d');
        self.lastPaintPt = pt;
        return;
      }
      if (!self.dragTarget) return;
      var xMax = self.mundo ? Infinity : (ARENA_W - 22);
      if (self.dragTarget.kind === 'robot') {
        var rb = self.robots[self.dragTarget.roboIdx];
        if (rb) {
          rb.x = clamp(pt.x - self.dragTarget.dx, 22, xMax);
          rb.y = clamp(pt.y - self.dragTarget.dy, 22, ARENA_H - 22);
          rb.trail = [];
          self._refreshAllRobotSensors(rb);
          if (self.paused || !self._anyRunning()) self._drawFrame();
        }
      } else if (self.dragTarget.kind === 'obstacle') {
        var ob = self.obstacles[self.dragTarget.index];
        if (ob) {
          ob.x = clamp(pt.x - self.dragTarget.dx, 20, self.mundo ? Infinity : (ARENA_W - 20));
          ob.y = clamp(pt.y - self.dragTarget.dy, 20, ARENA_H - 20);
          if (self.paused || !self._anyRunning()) self._drawFrame();
        }
      }
    });

    function endPointer(ev) {
      self.painting = false;
      self.lastPaintPt = null;
      self.dragTarget = null;
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) {}
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
  };

  RoboStormSimulator.prototype._paintDot = function (pt, color) {
    this.arenaCtx.fillStyle = color;
    this.arenaCtx.beginPath();
    this.arenaCtx.arc(pt.x, pt.y, 8, 0, Math.PI * 2);
    this.arenaCtx.fill();
    this.arenaDirty = true;
    if (this.paused || !this._anyRunning()) this._drawFrame();
  };

  RoboStormSimulator.prototype._paintSegment = function (a, b, color) {
    this.arenaCtx.strokeStyle = color;
    this.arenaCtx.lineWidth = 16;
    this.arenaCtx.lineCap = 'round';
    this.arenaCtx.beginPath();
    this.arenaCtx.moveTo(a.x, a.y);
    this.arenaCtx.lineTo(b.x, b.y);
    this.arenaCtx.stroke();
    this.arenaDirty = true;
    if (this.paused || !this._anyRunning()) this._drawFrame();
  };

  RoboStormSimulator.prototype._refreshArenaPixels = function () {
    if (!this.arenaDirty && this.arenaPixels) return;
    this.arenaPixels = this.arenaCtx.getImageData(0, 0, ARENA_W, ARENA_H).data;
    this.arenaDirty = false;
  };

  RoboStormSimulator.prototype._sampleFloorLuminance = function (px, py) {
    if (this.mundo) return this.mundo.lum(px, py);
    this._refreshArenaPixels();
    var ix = clamp(Math.round(px), 0, ARENA_W - 1);
    var iy = clamp(Math.round(py), 0, ARENA_H - 1);
    var off = (iy * ARENA_W + ix) * 4;
    var r = this.arenaPixels[off];
    var g = this.arenaPixels[off + 1];
    var b = this.arenaPixels[off + 2];
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  RoboStormSimulator.prototype._sampleFloorGreen = function (px, py) {
    if (this.mundo) return this.mundo.verde ? this.mundo.verde(px, py) : 0;
    this._refreshArenaPixels();
    var ix = clamp(Math.round(px), 0, ARENA_W - 1);
    var iy = clamp(Math.round(py), 0, ARENA_H - 1);
    var off = (iy * ARENA_W + ix) * 4;
    var r = this.arenaPixels[off], g = this.arenaPixels[off + 1], b = this.arenaPixels[off + 2];
    return (g >= 100 && (g - r) >= 45 && (g - b) >= 25) ? 1 : 0;
  };

  RoboStormSimulator.prototype._sampleRobotGreen = function (r, latBase) {
    var cos = Math.cos(r.theta), sin = Math.sin(r.theta);
    var lats = [latBase - 4, latBase, latBase + 4];
    for (var i = 0; i < lats.length; i++) {
      var wx = r.x + cos * 22 - sin * lats[i];
      var wy = r.y + sin * 22 + cos * lats[i];
      if (this._sampleFloorGreen(wx, wy)) return 1;
    }
    return 0;
  };

  RoboStormSimulator.prototype._sensorWorldPos = function (r, s) {
    var cos = Math.cos(r.theta);
    var sin = Math.sin(r.theta);
    return {
      x: r.x + cos * s.fwd - sin * s.lat,
      y: r.y + sin * s.fwd + cos * s.lat,
      rayTheta: r.theta + ((s.angleDeg || 0) * Math.PI) / 180
    };
  };

  // hCm: altura do sensor (cm). Passa por cima do que for mais baixo que ela.
  RoboStormSimulator.prototype._raycastDistanceCm = function (r, startX, startY, rayTheta, maxCm, hCm) {
    var other = this.robots[r.idx === 0 ? 1 : 0];
    // mapa infinito com linha: há uma linha só e cada robô faz a sua prova (o outro não vira obstáculo no caminho)
    var outroAtivo = other && other.enabled && !(this.mundo && this.mundo.raiaUnica);
    var self = this;
    var comJogo = Boolean(this.jogo && (this.npcs.length || this.bola) && this.robots[r.idx] === r);
    var extraHit = (outroAtivo || comJogo) ? function (rx, ry) {
      if (outroAtivo && !passaPorCima(hCm, ALTURA_ROBO) && Math.hypot(rx - other.x, ry - other.y) <= 19) return true;
      return comJogo && self._jogoAcerta(rx, ry, 0, null, hCm);
    } : null;
    if (this.mundo) return this.mundo.raycast(startX, startY, rayTheta, maxCm, extraHit, hCm);
    var lim = (this.preset === 'sumo' || /^segue-linha/.test(this.preset)) ? { ignorarBordas: true } : null;
    return raycastObstaculos(startX, startY, rayTheta, maxCm, this.obstacles, extraHit, lim, hCm);
  };

  // ---------- Pista fixa × aleatória × infinita ----------
  RoboStormSimulator.prototype._poseInicial = function (idx, two) {
    if (this.mundo) return this.mundo.pose(idx, Boolean(two));
    return this.pista ? this.pista.pose(idx, Boolean(two)) : initialPoseForPreset(this.preset, idx, Boolean(two));
  };

  RoboStormSimulator.prototype._obstaculosIniciais = function (two) {
    if (this.mundo) return this.mundo.obstaculosEntre(0, (this.viewW || ARENA_W) + 400);
    var base = this.pista ? this.pista.obstaculos(Boolean(two)) : initialObstaclesForPreset(this.preset, Boolean(two));
    if (this._sumoRivalAtivo && this._sumoRivalAtivo()) {
      base = base.filter(function (o) { return o.label !== 'Rival'; }); // o rival agora é um carrinho de verdade
    }
    if (this.desafiosFixos) {
      base = base.concat(this.desafiosFixos.obstaculos.map(function (o) { return Object.assign({}, o); }));
    }
    return base;
  };

  RoboStormSimulator.prototype._regerarPista = function (seed) {
    var s = seed || novaSementePista();
    if (this.modoPista === 'infinita' && infinitoSuportado(this.preset)) {
      this.mundo = criarMundoInfinito(this.preset, s, this.infExtras);
      this.pista = null;
    } else if (this.modoPista !== 'fixa') {
      this.mundo = null;
      this.pista = gerarPista(this.preset, s);
    } else {
      this.mundo = null;
      this.pista = null;
    }
  };

  RoboStormSimulator.prototype.getInfExtras = function () {
    return Object.assign({}, this.infExtras || {});
  };

  RoboStormSimulator.prototype.setInfExtras = function (map, seed) {
    this.infExtras = normInfExtras(map);
    if (this.modoPista === 'infinita') {
      this._regerarPista(seed);
      this._atualizarViewW();
    } else if (seed) {
      this.seedDesafios = seed;
    }
    this.resetArena();
    return this.getInfExtras();
  };

  RoboStormSimulator.prototype.toggleInfExtra = function (tipo) {
    if (INF_EXTRA_KEYS.indexOf(tipo) === -1) return this.getInfExtras();
    var next = normInfExtras(this.infExtras);
    if (next[tipo]) {
      delete next[tipo];
      if (next.prioridade === tipo) delete next.prioridade;
    } else {
      next[tipo] = true;
      next.prioridade = tipo;
    }
    return this.setInfExtras(next);
  };

  RoboStormSimulator.prototype.sortearMixInfinito = function () {
    var pool = this.modoPista === 'infinita' ? INF_EXTRA_KEYS.slice() : desafiosAplicaveis(this.preset);
    if (this.preset === 'labirinto' || this.preset === 'slalom') {
      pool = pool.filter(function (k) {
        return k !== 'falha' && k !== 'cruzamento' && k !== 'verde' && k !== 'sombra';
      });
    }
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var qtd = 3 + Math.floor(Math.random() * 2);
    var next = { prioridade: pool[0] };
    for (var k = 0; k < qtd; k++) next[pool[k]] = true;
    return this.setInfExtras(next);
  };

  RoboStormSimulator.prototype.limparInfExtras = function () {
    return this.setInfExtras({});
  };

  RoboStormSimulator.prototype.setModoPista = function (modo, seed) {
    this.modoPista = (modo === 'infinita' || modo === 'aleatoria') ? modo : 'fixa';
    this.pistaAleatoria = (this.modoPista !== 'fixa');
    this._regerarPista(seed);
    this._atualizarViewW();
    this.resetArena();
    var info = this.getPistaInfo();
    return info ? info.seed : null;
  };

  RoboStormSimulator.prototype.getModoPista = function () {
    return this.modoPista || 'fixa';
  };

  RoboStormSimulator.prototype.isPistaInfinita = function () {
    return Boolean(this.mundo);
  };

  // Liga/desliga a pista aleatória da arena atual (todas as arenas).
  RoboStormSimulator.prototype.setPistaAleatoria = function (on, seed) {
    return this.setModoPista(on ? 'aleatoria' : 'fixa', seed);
  };

  RoboStormSimulator.prototype.isPistaAleatoria = function () {
    return Boolean(this.pista || this.mundo || this.pistaAleatoria);
  };

  // Sorteia outra pista (mesma arena). Funciona em aleatória e infinita.
  RoboStormSimulator.prototype.novaPista = function (seed) {
    if (this.modoPista === 'fixa') {
      // Pista fixa com desafios: sorteia outra posição para eles.
      if (!this.desafiosFixos) return null;
      this.seedDesafios = seed || novaSementePista();
      this.resetArena();
      return this.seedDesafios;
    }
    this._regerarPista(seed);
    this._atualizarViewW();
    this.resetArena();
    var info = this.getPistaInfo();
    return info ? info.seed : null;
  };

  RoboStormSimulator.prototype.getPistaInfo = function () {
    if (this.mundo) return { seed: this.mundo.seed, resumo: 'paisagem infinita (' + this.mundo.tipo + ')', modo: 'infinita' };
    if (this.pista) return { seed: this.pista.seed, resumo: this.pista.resumo || '', modo: 'aleatoria' };
    return null;
  };

  // Desafios encaixados na pista fixa/sorteada (null se nenhum).
  RoboStormSimulator.prototype.getDesafiosInfo = function () {
    if (this.mundo || !this.desafiosFixos) return null;
    return { seed: this.pista ? this.pista.seed : this.seedDesafios, resumo: this.desafiosFixos.resumo, qtd: this.desafiosFixos.qtd };
  };

  RoboStormSimulator.prototype.desafiosSuportados = function (preset) {
    var p = preset || this.preset;
    return infinitoSuportado(p) ? desafiosAplicaveis(p) : [];
  };

  RoboStormSimulator.prototype.setFocoCamera = function (x) {
    this.focoCamX = (typeof x === 'number' && isFinite(x)) ? x : null;
  };

  RoboStormSimulator.prototype.getViewport = function () {
    return { x: this.camX || 0, w: this.viewW || ARENA_W, h: ARENA_H };
  };

  RoboStormSimulator.prototype._evaluateSensor = function (r, s) {
    var self = this;
    var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
    var wp = this._sensorWorldPos(r, s);
    var other = this.robots[r.idx === 0 ? 1 : 0];
    var out = lerSensorModelo(s, wp, {
      lum: function (x, y) { return self._sampleFloorLuminance(x, y); },
      dist: function (x, y, th, maxCm, hCm) { return self._raycastDistanceCm(r, x, y, th, maxCm, hCm); },
      obstaculos: this.obstacles,
      limites: this.mundo ? LIM_MUNDO : null,
      yawDeg: ((r.theta - (typeof r.gyroZeroRad === 'number' ? r.gyroZeroRad : r.theta)) * 180) / Math.PI,
      toqueExtra: function (x, y) {
        if (other && other.enabled && !(self.mundo && self.mundo.raiaUnica) && Math.hypot(x - other.x, y - other.y) <= 22) return true;
        return Boolean(self.jogo && self._jogoAcerta(x, y, 3));
      }
    });
    s.lastAnalog = out.analog;
    s.lastDigital = out.digital;
    s.badgeText = out.badge;
    if (spec.kind === 'dist' || spec.kind === 'prox') s.lastCm = out.cm;
    if (spec.kind === 'dist') { s.lastPulsoUs = out.pulsoUs; s.lastSemEco = Boolean(out.semEco); }
    if (spec.kind === 'gyro') s.lastYawDeg = out.yawDeg;
    return s;
  };

  RoboStormSimulator.prototype._refreshAllRobotSensors = function (r) {
    for (var i = 0; i < r.sensors.length; i++) {
      this._evaluateSensor(r, r.sensors[i]);
    }
    syncLegacyFields(r);
    this._recomputeEnergy(r, 0);
  };

  RoboStormSimulator.prototype._getEffectiveWheelCounts = function (r) {
    if (r.driveCustomized) {
      if (r.driveId === '4wd') return { left: 2, right: 2, frontAxle: false };
      return { left: 1, right: 1, frontAxle: r.driveId === '2wd-dianteira' };
    }
    var m = r.meta && r.meta.detectedMotorLayout;
    if (r.driveId === '4wd' && !r._autoDrive4wd && (!m || (m.leftCount === 1 && m.rightCount === 1))) {
      return { left: 2, right: 2, frontAxle: false };
    }
    if (m && m.total > 0) {
      return {
        left: clamp(m.leftCount, 0, 2),
        right: clamp(m.rightCount, 0, 2),
        frontAxle: r.driveId === '2wd-dianteira'
      };
    }
    if (r.driveId === '4wd') return { left: 2, right: 2, frontAxle: false };
    return { left: 1, right: 1, frontAxle: r.driveId === '2wd-dianteira' };
  };

  RoboStormSimulator.prototype._recomputeEnergy = function (r, dtSim) {
    var wc = this._getEffectiveWheelCounts(r);
    var motor = MOTORS_BY_ID[r.motorId] || MOTORS_LIST[0];
    var bat = BATTERIES_BY_ID[r.batteryId] || BATTERIES_LIST[1];

    var sensorsMa = 0;
    for (var i = 0; i < r.sensors.length; i++) {
      var sp = SENSORS_BY_ID[r.sensors[i].typeId];
      sensorsMa += sp ? sp.ma : 15;
    }

    var pL = Math.abs(r.leftPower);
    var pR = Math.abs(r.rightPower);
    var leftMa = wc.left * (pL * motor.stallMa + (pL > 0.03 ? motor.idleMa : 0));
    var rightMa = wc.right * (pR * motor.stallMa + (pR > 0.03 ? motor.idleMa : 0));
    var motorsMa = Math.round(leftMa + rightMa);
    var baseMa = 45;
    var totalMa = baseMa + sensorsMa + motorsMa;

    if (dtSim > 0) {
      r.usedMah = Math.min(bat.mah, r.usedMah + totalMa * (dtSim / 3600));
    }

    var remMah = Math.max(0, bat.mah - r.usedMah);
    var chargePct = bat.mah > 0 ? (remMah / bat.mah) * 100 : 0;
    var autonomyMin = (remMah / Math.max(totalMa, 1)) * 60;

    r.energy = {
      baseMa: baseMa,
      sensorsMa: sensorsMa,
      motorsMa: motorsMa,
      totalMa: totalMa,
      mah: bat.mah,
      volts: bat.volts,
      usedMah: r.usedMah,
      chargePct: Math.round(chargePct * 10) / 10,
      autonomyMin: Math.round(autonomyMin * 10) / 10
    };
  };

  // Backward-compatibility helper used by unit tests
  RoboStormSimulator.prototype._getSensorWorldPositions = function (pinsOverride) {
    var r = this.robots[this.selectedRobotIdx];
    if (Array.isArray(pinsOverride)) {
      var cos = Math.cos(r.theta);
      var sin = Math.sin(r.theta);
      return pinsOverride.map(function (p, idx) {
        var found = null;
        for (var i = 0; i < r.sensors.length; i++) {
          if (r.sensors[i].pin === 'A' + p) { found = r.sensors[i]; break; }
        }
        var fwd = found ? found.fwd : (r.legacyOffsets[p] ? r.legacyOffsets[p].fwd : 22);
        var lat = found ? found.lat : (r.legacyOffsets[p] ? r.legacyOffsets[p].lat : defaultLayoutOffset(idx, pinsOverride.length, 'linha').lat);
        return {
          pin: p,
          x: r.x + cos * fwd - sin * lat,
          y: r.y + sin * fwd + cos * lat,
          fwd: fwd,
          lat: lat
        };
      });
    }
    return r.sensors.map(function (s) {
      var wp = this._sensorWorldPos(r, s);
      return { pin: s.pin, uid: s.uid, x: wp.x, y: wp.y, fwd: s.fwd, lat: s.lat };
    }, this);
  };

  RoboStormSimulator.prototype.setOverlayRenderer = function (fn) {
    this.overlayRenderer = typeof fn === 'function' ? fn : null;
    this._drawFrame();
  };

  RoboStormSimulator.prototype.sampleFloorLuminance = function (x, y) {
    return this._sampleFloorLuminance(x, y);
  };

  RoboStormSimulator.prototype.raycastDistanceCm = function (x, y, theta, maxCm, ignoreRoboIdx, hCm) {
    var dummy = { idx: ignoreRoboIdx === 0 || ignoreRoboIdx === 1 ? ignoreRoboIdx : -1 };
    return this._raycastDistanceCm(dummy, x, y, theta, maxCm, hCm);
  };

  RoboStormSimulator.prototype.getArenaInfo = function () {
    var self = this;
    return {
      width: this.viewW || ARENA_W,
      height: ARENA_H,
      preset: this.preset,
      modoPista: this.modoPista || 'fixa',
      aleatoria: Boolean(this.pista || this.mundo),
      infinito: Boolean(this.mundo),
      infExtras: (this.mundo || this.desafiosFixos || this.pista) ? this.getInfExtras() : null,
      efeitoPiso: (!this.mundo && this.desafiosFixos && this.desafiosFixos.zonas.length)
        ? (function (z) { return function (x, y) { return efeitoZonasPiso(z, x, y); }; })(this.desafiosFixos.zonas.slice())
        : null,
      limites: this.mundo ? LIM_MUNDO_ROBO : null,
      seed: this.mundo ? this.mundo.seed : (this.pista ? this.pista.seed : null),
      waypoints: this.mundo ? null : (this.pista ? this.pista.waypoints : undefined),
      goal: this.mundo ? null : (this.pista ? this.pista.goal : null),
      obstacles: this.obstacles.map(function (o) {
        return { x: o.x, y: o.y, w: o.w, h: o.h, label: o.label };
      }).concat(this.npcs.filter(function (n) { return n.time === 'rival'; }).map(function (n) {
        // treino: o rival entra como bloco empurrável na posição de saída
        return { x: Math.round(n.pose0.x), y: Math.round(n.pose0.y), w: 40, h: 40, label: 'Rival' };
      })),
      initialPose: function (roboIdx, twoRobots) {
        return self._poseInicial(roboIdx, twoRobots);
      }
    };
  };

  RoboStormSimulator.prototype.placeRobotsForDuel = function (codeR1, codeR2) {
    var r1 = this.robots[0];
    var r2 = this.robots[1];
    r2.enabled = true;
    this.obstacles = this._obstaculosIniciais(true);

    var p0, p1;
    if (this.mundo || this.pista) {
      p0 = this._poseInicial(0, true);
      p1 = this._poseInicial(1, true);
    } else if (this.preset === 'segue-linha') {
      p0 = { x: 210, y: 100, theta: 0 };
      p1 = { x: 300, y: 100, theta: 0 };
    } else if (this.preset === 'segue-linha-8') {
      p0 = { x: 206, y: 99, theta: 0 };
      p1 = { x: 694, y: 99, theta: Math.PI };
    } else if (this.preset === 'segue-linha-90') {
      p0 = { x: 170, y: 95, theta: 0 };
      p1 = { x: 260, y: 95, theta: 0 };
    } else if (this.preset === 'segue-linha-gap') {
      p0 = { x: 210, y: 100, theta: 0 };
      p1 = { x: 300, y: 100, theta: 0 };
    } else if (this.preset === 'resgate') {
      p0 = { x: 95, y: 495, theta: -Math.PI / 2 };
      p1 = { x: 95, y: 415, theta: -Math.PI / 2 };
    } else {
      p0 = initialPoseForPreset(this.preset, 0, true);
      p1 = initialPoseForPreset(this.preset, 1, true);
    }

    r1.x = p0.x; r1.y = p0.y; r1.theta = p0.theta; r1.gyroZeroRad = p0.theta; r1.lastOmega = 0; r1.trail = []; r1.usedMah = 0;
    r1.inf = {}; r1.morto = null;
    r2.x = p1.x; r2.y = p1.y; r2.theta = p1.theta; r2.gyroZeroRad = p1.theta; r2.lastOmega = 0; r2.trail = []; r2.usedMah = 0;
    r2.inf = {}; r2.morto = null;
    this.camX = 0;
    this._montarJogo();

    if (typeof codeR1 === 'string') this.applyCodeToRobot(0, codeR1);
    else this.applyCodeToRobot(0, r1.code || '');

    if (typeof codeR2 === 'string') this.applyCodeToRobot(1, codeR2);
    else this.applyCodeToRobot(1, r2.code || '');

    this.paused = false;
    this._recomputeEnergy(r1, 0);
    this._recomputeEnergy(r2, 0);
    this._emitSelectedRobotUI();
    this._drawFrame();
  };

  // ==================== HARDWARE & MULTI-ROBÔ PUBLIC API ====================

  RoboStormSimulator.prototype.selectRobot = function (idx) {
    var target = idx === 1 && this.robots[1].enabled ? 1 : 0;
    this.selectedRobotIdx = target;
    this.robot = this.robots[target];
    this.xrayDragUid = null;
    this.xrayHoverUid = null;
    this.overlayRenderer = null;
    this._emitSelectedRobotUI();
    this._drawFrame();
    this.onRobotSelect(target);
  };

  RoboStormSimulator.prototype.isSecondRobotEnabled = function () {
    return Boolean(this.robots[1].enabled);
  };

  RoboStormSimulator.prototype.setSecondRobotEnabled = function (enabled, initialCode, hwDefaults) {
    var r2 = this.robots[1];
    if (!enabled) {
      r2.enabled = false;
      r2.running = false;
      r2.runId++;
      this._rejectRobotTimers(r2);
      if (this.selectedRobotIdx === 1) {
        this.selectedRobotIdx = 0;
        this.robot = this.robots[0];
      }
      this.obstacles = this._obstaculosIniciais(false);
      this._montarJogo();
      this._emitSelectedRobotUI();
      this._drawFrame();
      return;
    }

    r2.enabled = true;
    r2.usedMah = 0;
    if (hwDefaults) {
      if (hwDefaults.driveId && DRIVES_BY_ID[hwDefaults.driveId]) r2.driveId = hwDefaults.driveId;
      if (hwDefaults.motorId && MOTORS_BY_ID[hwDefaults.motorId]) r2.motorId = hwDefaults.motorId;
      if (hwDefaults.batteryId && BATTERIES_BY_ID[hwDefaults.batteryId]) r2.batteryId = hwDefaults.batteryId;
    }
    this.obstacles = this._obstaculosIniciais(true);
    var p0 = this._poseInicial(0, true);
    var p1 = this._poseInicial(1, true);
    this.robots[0].x = p0.x; this.robots[0].y = p0.y; this.robots[0].theta = p0.theta; this.robots[0].gyroZeroRad = p0.theta; this.robots[0].lastOmega = 0; this.robots[0].trail = [];
    r2.x = p1.x; r2.y = p1.y; r2.theta = p1.theta; r2.gyroZeroRad = p1.theta; r2.lastOmega = 0; r2.trail = [];
    this._montarJogo();

    var codeToRun = typeof initialCode === 'string' && initialCode.trim() ? initialCode : (this.robots[0].code || '');
    r2.sensorsCustomized = false;
    this.applyCodeToRobot(1, codeToRun);
    this._drawFrame();
  };

  RoboStormSimulator.prototype.getRobotState = function (idx) {
    var r = this._targetRobot(idx);
    var serialTxt = r.serialLines.join('\n') + (r.serialCurr ? (r.serialLines.length ? '\n' : '') + r.serialCurr : '');
    return {
      idx: r.idx,
      enabled: r.enabled,
      code: r.code,
      status: r.status,
      serialText: serialTxt,
      hwConfig: this.getHardwareConfig(r.idx),
      energy: r.energy
    };
  };

  RoboStormSimulator.prototype.getHardwareConfig = function (idx) {
    var r = this._targetRobot(idx);
    return {
      driveId: r.driveId,
      driveCustomized: r.driveCustomized,
      motorId: r.motorId,
      batteryId: r.batteryId,
      pinosMotor: r.pinosMotor || null,
      sensorsCustomized: r.sensorsCustomized,
      sensors: r.sensors.map(function (s) {
        return {
          uid: s.uid,
          typeId: s.typeId,
          pin: s.pin,
          mode: s.mode,
          fwd: Math.round(s.fwd * 10) / 10,
          lat: Math.round(s.lat * 10) / 10,
          angleDeg: s.angleDeg || 0,
          alturaCm: s.alturaCm
        };
      })
    };
  };

  RoboStormSimulator.prototype.setHardwareConfig = function (cfg, idx, silent) {
    var r = this._targetRobot(idx);
    if (!cfg || typeof cfg !== 'object') return;
    if (cfg.driveCustomized !== undefined) r.driveCustomized = Boolean(cfg.driveCustomized);
    if (cfg.driveId && DRIVES_BY_ID[cfg.driveId]) r.driveId = cfg.driveId;
    if (cfg.motorId && MOTORS_BY_ID[cfg.motorId]) r.motorId = cfg.motorId;
    if (cfg.pinosMotor !== undefined) r.pinosMotor = cfg.pinosMotor && typeof cfg.pinosMotor === 'object' ? Object.assign({}, cfg.pinosMotor) : null;
    if (cfg.batteryId && BATTERIES_BY_ID[cfg.batteryId]) {
      if (r.batteryId !== cfg.batteryId) r.usedMah = 0;
      r.batteryId = cfg.batteryId;
    }
    if (Array.isArray(cfg.sensors)) {
      r.sensors = cfg.sensors.map(cloneSensorItem);
      r.sensorsCustomized = Boolean(cfg.sensorsCustomized);
    }
    this._refreshAllRobotSensors(r);
    this._drawFrame();
    if (!silent) {
      this._notifyHwChanged(r);
      this._emitSelectedRobotUI();
    }
  };

  RoboStormSimulator.prototype.rechargeBattery = function (idx) {
    var r = this._targetRobot(idx);
    r.usedMah = 0;
    this._recomputeEnergy(r, 0);
    this._emitSelectedRobotUI();
    this._drawFrame();
  };

  RoboStormSimulator.prototype._pickNextFreePin = function (r, preferAnalog) {
    var used = {};
    r.sensors.forEach(function (s) { used[s.pin] = true; });
    var order = preferAnalog
      ? ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'D2', 'D3', 'D4', 'D7', 'D8', 'D11', 'D12', 'D13']
      : ['D2', 'D3', 'D4', 'D7', 'D8', 'D11', 'D12', 'D13', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];
    for (var i = 0; i < order.length; i++) {
      if (!used[order[i]]) return order[i];
    }
    return preferAnalog ? 'A0' : 'D2';
  };

  RoboStormSimulator.prototype.addSensor = function (typeId, idx) {
    var r = this._targetRobot(idx);
    var spec = SENSORS_BY_ID[typeId] || SENSORS_LIST[0];
    var pin = spec.kind === 'gyro' ? 'I2C' : this._pickNextFreePin(r, spec.defaultMode === 'analog');
    var spread = (r.sensors.length % 5 - 2) * 7;
    var item = cloneSensorItem({
      uid: nextUid(),
      typeId: spec.id,
      pin: pin,
      mode: spec.defaultMode,
      fwd: spec.kind === 'gyro' ? 0 : (spec.kind === 'touch' ? 25 : 22),
      lat: spec.kind === 'gyro' ? 0 : clamp(spread, -24, 24),
      angleDeg: 0
    });
    r.sensors.push(item);
    r.sensorsCustomized = true;
    this._refreshAllRobotSensors(r);
    this._updateRobotStatusBanner(r);
    this._notifyHwChanged(r);
    this._emitSelectedRobotUI();
    this._drawFrame();
    return item;
  };

  RoboStormSimulator.prototype.updateSensor = function (uid, patch, idx) {
    var r = this._targetRobot(idx);
    for (var i = 0; i < r.sensors.length; i++) {
      var s = r.sensors[i];
      if (s.uid === uid) {
        if (patch.typeId && SENSORS_BY_ID[patch.typeId]) {
          s.typeId = patch.typeId;
          var sp = SENSORS_BY_ID[s.typeId];
          if (sp.modes.indexOf(s.mode) === -1) s.mode = sp.defaultMode;
        }
        if (patch.pin !== undefined) {
          var norm = normalizePinLabel(patch.pin, true);
          if (norm) s.pin = norm;
        }
        if (patch.mode !== undefined) {
          var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
          if (spec.modes.indexOf(patch.mode) !== -1) s.mode = patch.mode;
        }
        if (patch.angleDeg !== undefined) s.angleDeg = Number(patch.angleDeg) || 0;
        if (patch.alturaCm !== undefined && (SENSORS_BY_ID[s.typeId] || {}).kind !== 'ir') s.alturaCm = Math.round(clamp(Number(patch.alturaCm) || ALTURA_PADRAO_SENSOR, ALTURA_SENSOR_MIN, ALTURA_SENSOR_MAX));
        if (typeof patch.fwd === 'number') s.fwd = clamp(patch.fwd, -28, 32);
        if (typeof patch.lat === 'number') s.lat = clamp(patch.lat, -28, 28);
        r.sensorsCustomized = true;
        break;
      }
    }
    this._refreshAllRobotSensors(r);
    this._updateRobotStatusBanner(r);
    this._notifyHwChanged(r);
    this._emitSelectedRobotUI();
    this._drawFrame();
  };

  RoboStormSimulator.prototype.removeSensor = function (uid, idx) {
    var r = this._targetRobot(idx);
    r.sensors = r.sensors.filter(function (s) { return s.uid !== uid; });
    r.sensorsCustomized = true;
    this._refreshAllRobotSensors(r);
    this._updateRobotStatusBanner(r);
    this._notifyHwChanged(r);
    this._emitSelectedRobotUI();
    this._drawFrame();
  };

  RoboStormSimulator.prototype.syncSensorsFromCode = function (idx) {
    var r = this._targetRobot(idx);
    r.sensorsCustomized = false;
    r.driveCustomized = false;
    this.applyCodeToRobot(r.idx, r.code || '');
    if (r.idx === 0) {
      this.onSensorLayoutChange(this.getSensorOffsets(), false);
    }
  };

  RoboStormSimulator.prototype._notifyHwChanged = function (r) {
    this.onHardwareChange(this.getHardwareConfig(r.idx), r.idx);
    if (r.idx === 0) {
      this.onSensorLayoutChange(this.getSensorOffsets(), false);
    }
  };

  RoboStormSimulator.prototype.setSensorOffsets = function (offsetsMap) {
    var r = this.robots[this.selectedRobotIdx];
    var clean = {};
    if (offsetsMap && typeof offsetsMap === 'object') {
      Object.keys(offsetsMap).forEach(function (k) {
        var entry = offsetsMap[k];
        if (entry && typeof entry.fwd === 'number' && typeof entry.lat === 'number' && !isNaN(entry.fwd) && !isNaN(entry.lat)) {
          clean[Number(k)] = {
            fwd: clamp(entry.fwd, -28, 32),
            lat: clamp(entry.lat, -28, 28)
          };
        }
      });
    }
    r.legacyOffsets = clean;
    if (!r.sensorsCustomized) {
      r.sensors.forEach(function (s) {
        var m = s.pin.match(/^A([0-7])$/);
        if (m && clean[Number(m[1])]) {
          s.fwd = clean[Number(m[1])].fwd;
          s.lat = clean[Number(m[1])].lat;
        }
      });
    }
    this._refreshAllRobotSensors(r);
    this._drawFrame();
  };

  RoboStormSimulator.prototype.getSensorOffsets = function () {
    var r = this.robots[this.selectedRobotIdx];
    var out = {};
    r.sensors.forEach(function (s) {
      var m = s.pin.match(/^A([0-7])$/);
      if (m) {
        out[Number(m[1])] = {
          fwd: Math.round(s.fwd * 10) / 10,
          lat: Math.round(s.lat * 10) / 10
        };
      }
    });
    return out;
  };

  RoboStormSimulator.prototype.applySensorLayout = function (mode) {
    var r = this.robots[this.selectedRobotIdx];
    var count = r.sensors.length;
    for (var i = 0; i < count; i++) {
      var off = defaultLayoutOffset(i, count, mode);
      r.sensors[i].fwd = off.fwd;
      r.sensors[i].lat = off.lat;
      if (mode === 'linha') r.sensors[i].angleDeg = 0;
    }
    if (mode === 'linha') r.legacyOffsets = {};
    this._refreshAllRobotSensors(r);
    this._drawFrame();
    this._notifyHwChanged(r);
  };

  // ==================== X-RAY POINTER ====================

  // Antes × depois no Raio-X: sensores de referência (ex.: os do Manual) desenhados tracejados sob os atuais.
  RoboStormSimulator.prototype.setXrayComparacao = function (idx, sensors, rotulo) {
    this.xrayComparacao = this.xrayComparacao || {};
    if (!Array.isArray(sensors)) delete this.xrayComparacao[idx];
    else this.xrayComparacao[idx] = { rotulo: rotulo || 'antes', sensors: sensors.map(function (x) { return Object.assign({}, x); }) };
    this._drawXray();
  };

  // Prévia ao vivo (treino): mostra o campeão atual (depois) sobre os sensores de referência (antes).
  RoboStormSimulator.prototype.setXrayPrevia = function (cfg) {
    var cl = function (l) { return (l || []).map(function (x) { return Object.assign({}, x); }); };
    this.xrayPrevia = cfg ? { antes: cl(cfg.antes), depois: cl(cfg.depois), rotulo: cfg.rotulo || 'antes', titulo: cfg.titulo || '' } : null;
    this._drawXray();
  };

  RoboStormSimulator.prototype._xrayToPoint = function (fwd, lat) {
    return {
      x: XRAY_CX + lat * XRAY_SCALE,
      y: XRAY_CY - fwd * XRAY_SCALE
    };
  };

  RoboStormSimulator.prototype._xrayFromPoint = function (px, py) {
    return {
      fwd: clamp((XRAY_CY - py) / XRAY_SCALE, -28, 32),
      lat: clamp((px - XRAY_CX) / XRAY_SCALE, -28, 28)
    };
  };

  RoboStormSimulator.prototype._bindXrayPointer = function () {
    var self = this;
    var xCanvas = this.xrayCanvas;

    function toLogicalXray(ev) {
      var rect = xCanvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / (rect.width || 1)) * XRAY_W,
        y: ((ev.clientY - rect.top) / (rect.height || 1)) * XRAY_H
      };
    }

    // Vistas Frente/Lado: sensores que caem no mesmo ponto do desenho ficam "empilhados".
    // O escolhido (self._xrayAltSel) é o que se arrasta; cada clique sem arrastar passa para o próximo.
    function hitTestAltura(pt) {
      var alvos = self._xrayOrtoAlvos || [];
      var r = self.robots[self.selectedRobotIdx];
      var best = null, bestDist = 12;
      alvos.forEach(function (a) {
        var d = Math.hypot(pt.x - a.x, pt.y - a.y);
        if (d < bestDist) { bestDist = d; best = a; }
      });
      if (!best) return null;
      var pilha = alvos.filter(function (a) { return Math.hypot(a.x - best.x, a.y - best.y) <= 2; });
      var esc = best;
      for (var j = 0; j < pilha.length; j++) if (pilha[j].uid === self._xrayAltSel) esc = pilha[j];
      for (var i = 0; i < r.sensors.length; i++) {
        if (r.sensors[i].uid === esc.uid) {
          return { s: r.sensors[i], alvo: esc, pilha: pilha, escolhido: esc.uid === self._xrayAltSel };
        }
      }
      return null;
    }
    function infoSensor(s, dragging, pilha) {
      var sp = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
      return { pin: s.pin, typeId: s.typeId, fwd: s.fwd, lat: s.lat, value: s.badgeText, dragging: dragging,
        alturaCm: (sp.kind === 'dist' || sp.kind === 'prox') ? Math.round(alturaSensorCm(s)) : undefined,
        empilhados: pilha && pilha.length > 1 ? pilha.length : 0 };
    }

    function hitTestSensor(pt) {
      if (self.xrayVista && self.xrayVista !== 'cima') {
        var hA = hitTestAltura(pt);
        return hA ? hA.s : null;
      }
      var r = self.robots[self.selectedRobotIdx];
      var best = null;
      var bestDist = 17;
      for (var i = 0; i < r.sensors.length; i++) {
        var s = r.sensors[i];
        var pos = self._xrayToPoint(s.fwd, s.lat);
        var d = Math.hypot(pt.x - pos.x, pt.y - pos.y);
        if (d <= bestDist) {
          bestDist = d;
          best = s;
        }
      }
      return best;
    }

    xCanvas.addEventListener('pointerdown', function (ev) {
      var pt = toLogicalXray(ev);
      if (self.xrayVista && self.xrayVista !== 'cima') {
        var hA = hitTestAltura(pt);
        if (!hA) return;
        self._xrayAltDrag = { uid: hA.s.uid, y0: pt.y, h0: alturaSensorCm(hA.s), pxPorCm: hA.alvo.pxPorCm,
          pilha: hA.pilha.map(function (a) { return a.uid; }), jaEscolhido: hA.escolhido, moveu: false };
        self._xrayAltSel = hA.s.uid;
        self.xrayHoverUid = hA.s.uid;
        xCanvas.style.cursor = 'ns-resize';
        xCanvas.setPointerCapture(ev.pointerId);
        self.onXrayHover(infoSensor(hA.s, true, hA.pilha));
        self._drawXray();
        return;
      }
      var hit = hitTestSensor(pt);
      if (!hit) return;
      self.xrayDragUid = hit.uid;
      self.xrayHoverUid = hit.uid;
      xCanvas.style.cursor = 'grabbing';
      xCanvas.setPointerCapture(ev.pointerId);
      self.onXrayHover({
        pin: hit.pin,
        typeId: hit.typeId,
        fwd: hit.fwd,
        lat: hit.lat,
        value: hit.badgeText,
        dragging: true
      });
      self._drawXray();
    });

    xCanvas.addEventListener('pointermove', function (ev) {
      var pt = toLogicalXray(ev);
      var r = self.robots[self.selectedRobotIdx];
      if (self._xrayAltDrag) {
        var ad = self._xrayAltDrag;
        var alvoS = null;
        for (var j = 0; j < r.sensors.length; j++) if (r.sensors[j].uid === ad.uid) alvoS = r.sensors[j];
        if (alvoS) {
          if (Math.abs(pt.y - ad.y0) >= 3) ad.moveu = true;
          if (!ad.moveu) return;
          var nh = Math.round(clamp(ad.h0 - (pt.y - ad.y0) / (ad.pxPorCm || 1), ALTURA_SENSOR_MIN, ALTURA_SENSOR_MAX));
          if (nh !== alvoS.alturaCm) {
            alvoS.alturaCm = nh;
            r.sensorsCustomized = true;
            self._evaluateSensor(r, alvoS);
            self._drawFrame();
          }
          self.onXrayHover(infoSensor(alvoS, true));
        }
        return;
      }
      if (self.xrayDragUid !== null) {
        var loc = self._xrayFromPoint(pt.x, pt.y);
        var dragged = null;
        for (var i = 0; i < r.sensors.length; i++) {
          if (r.sensors[i].uid === self.xrayDragUid) {
            dragged = r.sensors[i];
            break;
          }
        }
        if (dragged) {
          dragged.fwd = Math.round(loc.fwd * 10) / 10;
          dragged.lat = Math.round(loc.lat * 10) / 10;
          self._evaluateSensor(r, dragged);
          syncLegacyFields(r);
          self._drawFrame();
          self.onXrayHover({
            pin: dragged.pin,
            typeId: dragged.typeId,
            fwd: dragged.fwd,
            lat: dragged.lat,
            value: dragged.badgeText,
            dragging: true
          });
        }
        return;
      }

      var hover = hitTestSensor(pt);
      var hoverUid = hover ? hover.uid : null;
      if (hoverUid !== self.xrayHoverUid) {
        self.xrayHoverUid = hoverUid;
        xCanvas.style.cursor = hover ? ((self.xrayVista && self.xrayVista !== 'cima') ? 'ns-resize' : 'grab') : 'default';
        if (hover) {
          var hP = (self.xrayVista && self.xrayVista !== 'cima') ? hitTestAltura(pt) : null;
          self.onXrayHover(infoSensor(hover, false, hP ? hP.pilha : null));
        } else {
          self.onXrayHover(null);
        }
        self._drawXray();
      }
    });

    function endXrayPointer(ev) {
      if (self._xrayAltDrag) {
        var rA = self.robots[self.selectedRobotIdx];
        var adF = self._xrayAltDrag;
        self._xrayAltDrag = null;
        if (adF.moveu) {
          self._notifyHwChanged(rA);
          self._emitSelectedRobotUI();
          self.onXrayHover(null);
        } else {
          // clique sem arrastar: num ponto com sensores empilhados, passa para o próximo
          if (adF.pilha.length > 1 && adF.jaEscolhido) {
            var ix = adF.pilha.indexOf(adF.uid);
            self._xrayAltSel = adF.pilha[(ix + 1) % adF.pilha.length];
          }
          var sSel = null;
          for (var q = 0; q < rA.sensors.length; q++) if (rA.sensors[q].uid === self._xrayAltSel) sSel = rA.sensors[q];
          self.xrayHoverUid = self._xrayAltSel;
          if (sSel) self.onXrayHover(infoSensor(sSel, false, adF.pilha.map(function (u) { return { uid: u }; })));
        }
        self._drawXray();
        try { xCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
        return;
      }
      if (self.xrayDragUid !== null) {
        var r = self.robots[self.selectedRobotIdx];
        self.xrayDragUid = null;
        xCanvas.style.cursor = self.xrayHoverUid !== null ? 'grab' : 'default';
        self._notifyHwChanged(r);
        self.onXrayHover(null);
        self._drawXray();
      }
      try { xCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
    }

    xCanvas.addEventListener('pointerup', endXrayPointer);
    xCanvas.addEventListener('pointercancel', endXrayPointer);
    xCanvas.addEventListener('pointerleave', function () {
      if (self.xrayDragUid === null && self.xrayHoverUid !== null) {
        self.xrayHoverUid = null;
        xCanvas.style.cursor = 'default';
        self.onXrayHover(null);
        self._drawXray();
      }
    });
  };

  // ==================== CONTROLES DE ARENA E EXECUÇÃO ====================

  RoboStormSimulator.prototype.resetArena = function (preset) {
    // o Mapa Misto só existe como pista infinita
    if ((preset || this.preset) === 'misto' && this.modoPista !== 'infinita') {
      this.modoPista = 'infinita';
      this.pistaAleatoria = true;
      this.preset = 'misto';
      this._regerarPista();
    }
    if (preset && preset !== this.preset) {
      this.preset = preset;
      if (this.modoPista !== 'fixa') this._regerarPista();
    }
    if (this.modoPista !== 'fixa' && ((!this.pista && !this.mundo) || (this.pista && this.pista.preset !== this.preset) || (this.mundo && this.mundo.preset !== this.preset))) {
      this._regerarPista();
    }
    this._atualizarViewW();
    this.camX = 0;
    this.focoCamX = null;
    var two = this.robots[1].enabled;
    this.desafiosFixos = null;
    if (!this.mundo) {
      this.arenaCtx.save();
      if (this.pista) this.pista.desenhar(this.arenaCtx);
      else drawArenaPreset(this.arenaCtx, this.preset);
      this.arenaCtx.restore();
      var baseObs = this.pista ? this.pista.obstaculos(Boolean(two)) : initialObstaclesForPreset(this.preset, Boolean(two));
      var des = aplicarDesafiosFixos(this.arenaCtx, this.preset, this.pista ? this.pista.seed : this.seedDesafios, this.infExtras,
        [this._poseInicial(0, two), this._poseInicial(1, two)], baseObs);
      if (des.qtd) this.desafiosFixos = des;
      this.arenaDirty = true;
    }
    this.obstacles = this._obstaculosIniciais(two);
    this.resetRobot();
  };

  RoboStormSimulator.prototype.resetRobot = function () {
    var two = this.robots[1].enabled;
    var reviveIdx = [];
    this.camX = 0;
    this.focoCamX = null;
    for (var i = 0; i < this.robots.length; i++) {
      var r = this.robots[i];
      var pose = this._poseInicial(i, two);
      r.x = pose.x;
      r.y = pose.y;
      r.theta = pose.theta;
      r.gyroZeroRad = pose.theta;
      r.lastOmega = 0;
      r.leftPower = 0;
      r.rightPower = 0;
      r._vL = 0;
      r._vR = 0;
      r.maneuver = 'PARADO';
      r.trail = [];
      var wasDead = Boolean(r.morto);
      r.morto = null;
      r.inf = {};
      if (wasDead && r.enabled && r.code) reviveIdx.push(i);
      this._refreshAllRobotSensors(r);
    }
    this.obstacles = this._obstaculosIniciais(two);
    this._montarJogo();
    for (var vi = 0; vi < reviveIdx.length; vi++) {
      var ri = reviveIdx[vi];
      this.applyCodeToRobot(ri, this.robots[ri].code);
    }
    this._drawFrame();
  };

  RoboStormSimulator.prototype.rotateRobot = function (deg) {
    var r = this.robots[this.selectedRobotIdx];
    r.theta += (deg * Math.PI) / 180;
    this._refreshAllRobotSensors(r);
    this._drawFrame();
  };

  RoboStormSimulator.prototype.setPreset = function (preset) {
    this.resetArena(preset);
  };

  RoboStormSimulator.prototype.setTool = function (tool) {
    this.tool = tool;
    this.canvas.style.cursor = tool === 'arrastar' ? 'grab' : 'crosshair';
  };

  RoboStormSimulator.prototype.setObstacleType = function (type) {
    this.obstacleType = (type === 'cone' || type === 'parede') ? type : 'bloco';
  };

  RoboStormSimulator.prototype.setSpeed = function (mult) {
    this.simSpeed = Number(mult) || 1;
  };

  RoboStormSimulator.prototype.setPaused = function (val) {
    this.paused = Boolean(val);
  };

  RoboStormSimulator.prototype.togglePause = function () {
    this.paused = !this.paused;
    return this.paused;
  };

  RoboStormSimulator.prototype.clearSerial = function () {
    var r = this.robots[this.selectedRobotIdx];
    r.serialLines = [];
    r.serialCurr = '';
    this.onSerial('');
  };

  RoboStormSimulator.prototype.stop = function () {
    for (var i = 0; i < this.robots.length; i++) {
      var r = this.robots[i];
      r.running = false;
      r.runId++;
      this._rejectRobotTimers(r);
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  };

  RoboStormSimulator.prototype.loadAndRun = function (code, options) {
    options = options || {};
    if (options.resetSensors) {
      var r = this.robots[this.selectedRobotIdx];
      if (r) {
        r.sensorsCustomized = false;
        r.driveCustomized = false;
      }
    }
    if (options.preset && options.preset !== this.preset) {
      this.resetArena(options.preset);
    } else if (!options.preservePose) {
      this.resetRobot();
    }
    var res = this.applyCode(code);
    if (options.resetSensors) {
      this.onHardwareChange(this.getHardwareConfig(this.selectedRobotIdx), this.selectedRobotIdx);
    }
    return res;
  };

  RoboStormSimulator.prototype._buildSensorTelemetry = function (r) {
    var target = r || this.robots[this.selectedRobotIdx];
    return target.sensors.map(function (s) {
      var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
      var isHighlight = false;
      if (spec.kind === 'ir') isHighlight = s.lastAnalog < 500;
      else if (spec.kind === 'dist') isHighlight = s.lastCm <= 30;
      else if (spec.kind === 'prox') isHighlight = s.lastDigital === 0;
      else if (spec.kind === 'gyro') isHighlight = Math.abs(s.lastYawDeg || 0) >= 120;
      else isHighlight = s.lastDigital === 1;
      return {
        uid: s.uid,
        pin: s.pin,
        typeId: s.typeId,
        curto: spec.curto,
        ma: spec.ma,
        mode: s.mode,
        value: s.lastAnalog,
        cm: s.lastCm,
        digital: s.lastDigital,
        yawDeg: s.lastYawDeg || 0,
        omegaDeg: s.lastOmegaDeg || 0,
        text: s.badgeText,
        highlight: isHighlight
      };
    });
  };

  RoboStormSimulator.prototype._emitSelectedRobotUI = function () {
    var r = this.robots[this.selectedRobotIdx];
    this.onStatus({ ok: r.status.ok, message: r.status.message, meta: r.meta, roboIdx: r.idx });
    var serialTxt = r.serialLines.join('\n') + (r.serialCurr ? (r.serialLines.length ? '\n' : '') + r.serialCurr : '');
    this.onSerial(serialTxt);
    this.onTelemetry({
      roboIdx: r.idx,
      secondEnabled: this.robots[1].enabled,
      leftPower: r.leftPower,
      rightPower: r.rightPower,
      maneuver: this.paused ? 'PAUSADO' : r.maneuver,
      sensors: this._buildSensorTelemetry(r),
      hasUltrasonic: r.hasUltrasonic,
      distanceCm: r.lastDistanceCm,
      energy: r.energy
    });
  };

  RoboStormSimulator.prototype._updateRobotStatusBanner = function (r) {
    var prefix = this.robots[1].enabled ? ('[' + r.shortTag + '] ') : '';
    var msg = prefix + 'Executando ao vivo · ' + r.meta.driver + ' · ' + formatSensorsSummary(r.sensors);
    r.status = { ok: true, message: msg };
    if (r.idx === this.selectedRobotIdx) {
      this.onStatus({ ok: true, message: msg, meta: r.meta, roboIdx: r.idx });
    }
  };

  RoboStormSimulator.prototype.applyCode = function (code) {
    return this.applyCodeToRobot(this.selectedRobotIdx, code);
  };

  RoboStormSimulator.prototype.applyCodeToRobot = function (roboIdx, code, options) {
    var r = this.robots[roboIdx];
    if (!r) return { ok: false, error: 'Robô inválido' };
    if (options && options.resetSensors) {
      r.sensorsCustomized = false;
      r.driveCustomized = false;
    }

    r.code = code;
    r.runId++;
    var myRunId = r.runId;
    this._rejectRobotTimers(r);
    r.leftPower = 0;
    r.rightPower = 0;
    r.morto = null;
    r.inf = {};

    var prevMeta = r.meta || {};
    var compiled = transpileArduino(code);
    r.meta = compiled.meta;
    if (r.pinosMotor && r.meta && r.meta.driver === 'Genérico') r.meta.driver = 'Ponte H (L298N)';

    if (!r.driveCustomized && compiled.meta && compiled.meta.detectedDriveId) {
      if (compiled.meta.detectedDriveId === '4wd') {
        r.driveId = '4wd';
        r._autoDrive4wd = true;
      } else if (compiled.meta.detectedDriveId === '2wd' && r.driveId === '4wd' && r._autoDrive4wd) {
        r.driveId = '2wd-traseira';
        r._autoDrive4wd = false;
      }
    }

    if (!r.sensorsCustomized) {
      r.sensors = buildSensorsFromMeta(compiled.meta, r.legacyOffsets);
    } else if (compiled.meta && Array.isArray(compiled.meta.detectedSensors)) {
      var prevPinsMap = {};
      (prevMeta.detectedSensors || []).forEach(function (d) { prevPinsMap[d.pin] = true; });
      var currPinsMap = {};
      r.sensors.forEach(function (s) { currPinsMap[s.pin] = true; });
      compiled.meta.detectedSensors.forEach(function (d) {
        if (!prevPinsMap[d.pin] && !currPinsMap[d.pin]) {
          currPinsMap[d.pin] = true;
          r.sensors.push(cloneSensorItem({
            uid: nextUid(),
            typeId: d.typeId,
            pin: d.pin,
            mode: d.mode,
            fwd: d.typeId === 'mpu6050' ? 0 : (d.typeId === 'bumper' ? 26 : (d.typeId === 'hcsr04' || d.typeId === 'vl53l0x' || d.typeId === 'e18d80' ? 24 : 22)),
            lat: 0,
            angleDeg: 0
          }));
        }
      });
    }
    r.gyroZeroRad = r.theta;
    r.lastOmega = 0;
    this._refreshAllRobotSensors(r);

    var prefix = this.robots[1].enabled ? ('[' + r.shortTag + '] ') : '';

    if (!compiled.ok) {
      r.running = false;
      r.maneuver = 'ERRO SINTAXE';
      var errText = compiled.error || 'Erro desconhecido';
      var dupMatch = String(errText).match(/Identifier\s+'([A-Za-z_]\w*)'\s+has already been declared/);
      var friendlyErr = dupMatch
        ? ("Variável '" + dupMatch[1] + "' declarada duas vezes — use nomes diferentes para cada motor/sensor (ex.: " + dupMatch[1] + "1 e " + dupMatch[1] + "2).")
        : ('Erro de sintaxe: ' + errText);
      r.status = { ok: false, message: prefix + friendlyErr };
      this._drawFrame();
      if (r.idx === this.selectedRobotIdx) {
        this._emitSelectedRobotUI();
        this.onHardwareChange(this.getHardwareConfig(r.idx), r.idx);
      }
      return compiled;
    }

    r.running = true;
    r.simClockMs = 0;
    r.serialLines = [];
    r.serialCurr = '';
    r.serialDirty = true;

    var self = this;
    var pinState = {};
    var afMotors = {};
    var exportedPins = {};
    // fiação dos motores informada fora do código (robôs de outros autores com nomes próprios de pino)
    if (r.pinosMotor) Object.keys(r.pinosMotor).forEach(function (k) { exportedPins[k] = r.pinosMotor[k]; });
    var outputOrder = [];
    var guardSteps = 0;
    var everReadAnalogPins = {};
    var syncedAfterFirstLoop = false;

    function findSensorByPinLabel(pinLabel) {
      if (!pinLabel) return null;
      for (var i = 0; i < r.sensors.length; i++) {
        if (r.sensors[i].pin === pinLabel) return r.sensors[i];
      }
      return null;
    }

    function syncAutoSensorsAfterLoop() {
      if (r.sensorsCustomized) return;
      var readNums = Object.keys(everReadAnalogPins).map(Number).sort(function (a, b) { return a - b; });
      var currentIr = r.sensors.filter(function (s) { return /^A[0-7]$/.test(s.pin); });
      var same = readNums.length === currentIr.length && readNums.every(function (p, idx) {
        return currentIr[idx] && currentIr[idx].pin === 'A' + p;
      });
      if (!same || !syncedAfterFirstLoop) {
        syncedAfterFirstLoop = true;
        var nonIr = r.sensors.filter(function (s) { return !/^A[0-7]$/.test(s.pin); });
        var rebuiltIr = readNums.map(function (p, idx) {
          var existing = findSensorByPinLabel('A' + p);
          if (existing) return existing;
          var defOff = r.legacyOffsets[p] || defaultLayoutOffset(idx, readNums.length, 'linha');
          return cloneSensorItem({
            uid: nextUid(),
            typeId: 'tcrt5000',
            pin: 'A' + p,
            mode: 'analog',
            fwd: defOff.fwd,
            lat: defOff.lat,
            angleDeg: 0
          });
        });
        r.sensors = rebuiltIr.concat(nonIr);
        self._refreshAllRobotSensors(r);
        self._updateRobotStatusBanner(r);
        if (r.idx === self.selectedRobotIdx) {
          self.onHardwareChange(self.getHardwareConfig(r.idx), r.idx);
        }
      }
    }

    function ensureAlive() {
      if (!r.running || !r.enabled || myRunId !== r.runId) {
        throw createAbortError();
      }
    }

    function computeWheelDrive() {
      if (r.energy && r.energy.chargePct <= 0) {
        r.leftPower = 0;
        r.rightPower = 0;
        r.maneuver = 'SEM BATERIA';
        return;
      }

      var afList = Object.keys(afMotors).map(function (k) { return afMotors[k]; });
      if (afList.length > 0) {
        var sumL = 0, cntL = 0;
        var sumR = 0, cntR = 0;
        afList.forEach(function (m) {
          var dir = m.mode === 1 ? 1 : (m.mode === 2 ? -1 : 0);
          var pwr = dir * (clamp(m.speed, 0, 255) / 255);
          if (m.ch === 1 || m.ch === 2 || /E|esq|left|FL|RL|FE|TE/i.test(m.name)) {
            sumL += pwr;
            cntL++;
          } else {
            sumR += pwr;
            cntR++;
          }
        });
        r.leftPower = cntL ? clamp(sumL / cntL, -1, 1) : 0;
        r.rightPower = cntR ? clamp(sumR / cntR, -1, 1) : 0;
        self._updateManeuverLabel(r);
        return;
      }

      var in1 = exportedPins.IN1 !== undefined ? exportedPins.IN1 : (exportedPins.M1A !== undefined ? exportedPins.M1A : (outputOrder[0] !== undefined ? outputOrder[0] : 5));
      var in2 = exportedPins.IN2 !== undefined ? exportedPins.IN2 : (exportedPins.M1B !== undefined ? exportedPins.M1B : (outputOrder[1] !== undefined ? outputOrder[1] : 6));
      var in3 = exportedPins.IN3 !== undefined ? exportedPins.IN3 : (exportedPins.M2A !== undefined ? exportedPins.M2A : (outputOrder[2] !== undefined ? outputOrder[2] : 9));
      var in4 = exportedPins.IN4 !== undefined ? exportedPins.IN4 : (exportedPins.M2B !== undefined ? exportedPins.M2B : (outputOrder[3] !== undefined ? outputOrder[3] : 10));

      var ena = exportedPins.ENA !== undefined ? (pinState[exportedPins.ENA] !== undefined ? pinState[exportedPins.ENA] : 255) / 255 : 1;
      var enb = exportedPins.ENB !== undefined ? (pinState[exportedPins.ENB] !== undefined ? pinState[exportedPins.ENB] : 255) / 255 : 1;

      var v1 = pinState[in1] || 0;
      var v2 = pinState[in2] || 0;
      var v3 = pinState[in3] || 0;
      var v4 = pinState[in4] || 0;

      var leftP = ((v1 - v2) / 255) * ena;
      var rightP = ((v3 - v4) / 255) * enb;

      var in5 = exportedPins.IN5 !== undefined ? exportedPins.IN5 : exportedPins.M3A;
      var in6 = exportedPins.IN6 !== undefined ? exportedPins.IN6 : exportedPins.M3B;
      if (in5 !== undefined && in6 !== undefined) {
        var enc = exportedPins.ENC !== undefined ? (pinState[exportedPins.ENC] !== undefined ? pinState[exportedPins.ENC] : 255) / 255 : 1;
        leftP = (leftP + (((pinState[in5] || 0) - (pinState[in6] || 0)) / 255) * enc) * 0.5;
      }

      var in7 = exportedPins.IN7 !== undefined ? exportedPins.IN7 : exportedPins.M4A;
      var in8 = exportedPins.IN8 !== undefined ? exportedPins.IN8 : exportedPins.M4B;
      if (in7 !== undefined && in8 !== undefined) {
        var end = exportedPins.END !== undefined ? (pinState[exportedPins.END] !== undefined ? pinState[exportedPins.END] : 255) / 255 : 1;
        rightP = (rightP + (((pinState[in7] || 0) - (pinState[in8] || 0)) / 255) * end) * 0.5;
      }

      r.leftPower = clamp(leftP, -1, 1);
      r.rightPower = clamp(rightP, -1, 1);
      self._updateManeuverLabel(r);
    }

    function pushSerial(text, newline) {
      var str = text === undefined ? '' : String(text);
      r.serialCurr += str;
      if (newline) {
        r.serialLines.push(r.serialCurr);
        r.serialCurr = '';
        if (r.serialLines.length > 80) {
          r.serialLines.splice(0, r.serialLines.length - 80);
        }
      }
      r.serialDirty = true;
    }

    // Timer0: millis()/delay() do core Arduino supõem prescaler 64; outro prescaler muda o ritmo do relógio.
    var t0 = { f: 1, t: 0, base: 0 };
    function fatorTimer0() {
      var cs = (Number(hw.reg.TCCR0B) || 0) & 7;
      var pre = [0, 1, 8, 64, 256, 1024, 0, 0][cs];
      return pre ? 64 / pre : 0;
    }
    function relogioT0Ms() {
      var f = fatorTimer0();
      if (f !== t0.f) { t0.base += (r.simClockMs - t0.t) * t0.f; t0.t = r.simClockMs; t0.f = f; }
      return t0.base + (r.simClockMs - t0.t) * f;
    }
    var hw = {
      HIGH: 1,
      LOW: 0,
      INPUT: 0,
      OUTPUT: 1,
      INPUT_PULLUP: 2,
      FORWARD: 1,
      BACKWARD: 2,
      BRAKE: 3,
      RELEASE: 4,
      A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21,
      LED_BUILTIN: 13,
      CS00: 0, CS01: 1, CS02: 2, CS10: 0, CS11: 1, CS12: 2, CS20: 0, CS21: 1, CS22: 2,
      WGM00: 0, WGM01: 1, WGM02: 3, WGM10: 0, WGM11: 1, WGM12: 3, WGM13: 4, WGM20: 0, WGM21: 1, WGM22: 3,
      COM0A0: 6, COM0A1: 7, COM0B0: 4, COM0B1: 5, COM1A0: 6, COM1A1: 7, COM1B0: 4, COM1B1: 5,
      COM2A0: 6, COM2A1: 7, COM2B0: 4, COM2B1: 5, TOIE0: 0, TOIE1: 0, TOIE2: 0, OCIE0A: 1, OCIE1A: 1, OCIE2A: 1,
      PI: Math.PI,

      createAFMotor: function (ch, name) {
        var mot = { ch: Number(ch) || 1, name: name || '', speed: 0, mode: 4 };
        afMotors[name || ('m' + ch)] = mot;
        return {
          setSpeed: function (v) {
            mot.speed = clamp(Number(v) || 0, 0, 255);
            computeWheelDrive();
          },
          run: function (mode) {
            mot.mode = mode;
            computeWheelDrive();
          }
        };
      },

      exportPins: function (obj) {
        var codeHasMotorPins = ['IN1', 'IN2', 'IN3', 'IN4', 'M1A', 'M1B', 'M2A', 'M2B'].some(function (k) {
          return obj[k] !== undefined;
        });
        if (codeHasMotorPins) {
          ['IN1', 'IN2', 'IN3', 'IN4', 'IN5', 'IN6', 'IN7', 'IN8', 'ENA', 'ENB', 'ENC', 'END', 'M1A', 'M1B', 'M2A', 'M2B', 'M3A', 'M3B', 'M4A', 'M4B'].forEach(function (k) {
            delete exportedPins[k];
          });
        }
        Object.keys(obj).forEach(function (k) {
          if (obj[k] !== undefined && (codeHasMotorPins || !(r.pinosMotor && r.pinosMotor[k] !== undefined))) {
            exportedPins[k] = obj[k];
          }
        });
        return exportedPins;
      },

      pinMode: function (pin, mode) {
        if (mode === 1 && outputOrder.indexOf(pin) === -1) outputOrder.push(pin);
      },

      digitalWrite: function (pin, val) {
        pinState[pin] = val ? 255 : 0;
        computeWheelDrive();
      },

      analogWrite: function (pin, val) {
        pinState[pin] = clamp(Number(val) || 0, 0, 255);
        computeWheelDrive();
      },

      analogRead: function (pin) {
        var label = normalizePinLabel(pin, true);
        if (!label) return 1023;
        var aMatch = label.match(/^A([0-7])$/);
        if (aMatch) everReadAnalogPins[Number(aMatch[1])] = true;

        var sensor = findSensorByPinLabel(label);
        if (!sensor && aMatch && !r.sensorsCustomized) {
          var pIdx = Number(aMatch[1]);
          sensor = cloneSensorItem({
            uid: nextUid(),
            typeId: 'tcrt5000',
            pin: label,
            mode: 'analog',
            fwd: 22,
            lat: defaultLayoutOffset(pIdx, Math.max(pIdx + 1, 3), 'linha').lat,
            angleDeg: 0
          });
          r.sensors.push(sensor);
        }
        if (!sensor) return 1023;
        self._evaluateSensor(r, sensor);
        return sensor.lastAnalog;
      },

      digitalRead: function (pin) {
        var label = normalizePinLabel(pin, false);
        var sensor = findSensorByPinLabel(label);
        if (sensor) {
          var aMatch = sensor.pin.match(/^A([0-7])$/);
          if (aMatch) everReadAnalogPins[Number(aMatch[1])] = true;
          self._evaluateSensor(r, sensor);
          return sensor.lastDigital;
        }
        if (label && /^A([0-7])$/.test(label) && !r.sensorsCustomized) {
          var idx = Number(label.slice(1));
          everReadAnalogPins[idx] = true;
          var newS = cloneSensorItem({ uid: nextUid(), typeId: 'tcrt5000', pin: label, mode: 'digital', fwd: 22, lat: 0, angleDeg: 0 });
          r.sensors.push(newS);
          self._evaluateSensor(r, newS);
          return newS.lastDigital;
        }
        if (label && /^D([2-9]|1[0-3])$/.test(label) && !r.sensorsCustomized && outputOrder.indexOf(pin) === -1) {
          var newD = cloneSensorItem({ uid: nextUid(), typeId: 'tcrt5000', pin: label, mode: 'digital', fwd: 22, lat: 0, angleDeg: 0 });
          r.sensors.push(newD);
          self._refreshAllRobotSensors(r);
          self._evaluateSensor(r, newD);
          self._updateRobotStatusBanner(r);
          if (r.idx === self.selectedRobotIdx) {
            self.onHardwareChange(self.getHardwareConfig(r.idx), r.idx);
          }
          return newD.lastDigital;
        }
        return pinState[pin] ? 1 : 0;
      },

      tone: function () {},
      noTone: function () {},

      pulseIn: function (pin, nivel, timeoutUs) {
        var label = normalizePinLabel(pin, false);
        var sensor = findSensorByPinLabel(label);
        if (!sensor) {
          for (var i = 0; i < r.sensors.length; i++) {
            var sp = SENSORS_BY_ID[r.sensors[i].typeId];
            if (sp && sp.kind === 'dist') { sensor = r.sensors[i]; break; }
          }
        }
        if (sensor) {
          self._evaluateSensor(r, sensor);
          var pulso = typeof sensor.lastPulsoUs === 'number' ? sensor.lastPulsoUs : Math.round(sensor.lastCm * 58);
          // como no Arduino: pulso maior que o timeout (padrão 1 s) => 0
          var lim = (typeof timeoutUs === 'number' && timeoutUs > 0) ? timeoutUs : 1000000;
          return pulso > lim ? 0 : pulso;
        }
        var cm = self._raycastDistanceCm(r, r.x + Math.cos(r.theta) * 22, r.y + Math.sin(r.theta) * 22, r.theta, 165);
        r.lastDistanceCm = cm;
        return Math.round(cm * 58);
      },

      lerGiroGraus: function () {
        var gSen = null;
        for (var i = 0; i < r.sensors.length; i++) {
          if (r.sensors[i].typeId === 'mpu6050') { gSen = r.sensors[i]; break; }
        }
        if (!gSen && !r.sensorsCustomized) {
          gSen = cloneSensorItem({ uid: nextUid(), typeId: 'mpu6050', pin: 'I2C', mode: 'gyro', fwd: 0, lat: 0, angleDeg: 0 });
          r.sensors.push(gSen);
        }
        if (!gSen) return 0;
        self._evaluateSensor(r, gSen);
        return Math.round((gSen.lastYawDeg || 0) * 10) / 10;
      },
      gyroYaw: function () { return hw.lerGiroGraus(); },
      lerGiroVel: function () {
        var hasG = r.sensors.some(function (s) { return s.typeId === 'mpu6050'; });
        if (!hasG) return 0;
        return Math.round((((r.lastOmega || 0) * 180) / Math.PI) * 10) / 10;
      },
      zerarGiro: function () {
        r.gyroZeroRad = r.theta;
        for (var i = 0; i < r.sensors.length; i++) {
          if (r.sensors[i].typeId === 'mpu6050') self._evaluateSensor(r, r.sensors[i]);
        }
      },
      gyroReset: function () { hw.zerarGiro(); },
      lerVerdeEsq: function () { return self._sampleRobotGreen(r, -16); },
      lerVerdeDir: function () { return self._sampleRobotGreen(r, 16); },

      delay: function (ms) {
        ensureAlive();
        // delay() conta pelo Timer0: com prescaler diferente de 64 a espera real muda na mesma proporção
        var fT0 = fatorTimer0();
        var waitMs = fT0 > 0 ? Math.max(0, Number(ms) || 0) / fT0 : 1e9;
        return new Promise(function (resolve, reject) {
          r.pendingTimers.push({ targetMs: r.simClockMs + waitMs, resolve: resolve, reject: reject });
        });
      },

      delayMicroseconds: function (us) {
        ensureAlive();
        var ms = Math.max(0, (Number(us) || 0) / 1000);
        if (ms < 0.5) return Promise.resolve();
        return hw.delay(ms);
      },

      toInt: paraInteiroC,
      guard: function () {
        ensureAlive();
        guardSteps++;
        if (guardSteps >= 25000) {
          guardSteps = 0;
          return hw.delay(1);
        }
        return Promise.resolve();
      },

      millis: function () { return Math.floor(relogioT0Ms()); },
      micros: function () { return Math.floor(relogioT0Ms() * 1000); },
      // registradores do AVR (valores de fábrica do core Arduino: Timer0 com prescaler 64)
      reg: { TCCR0A: 3, TCCR0B: 3, TCCR1A: 1, TCCR1B: 3, TCCR1C: 0, TCCR2A: 1, TCCR2B: 4, OCR0A: 0, OCR0B: 0, OCR1A: 0, OCR1B: 0, OCR2A: 0, OCR2B: 0, TIMSK0: 1, TIMSK1: 0, TIMSK2: 0, TCNT0: 0, TCNT1: 0, TCNT2: 0, TIFR0: 0, TIFR1: 0, TIFR2: 0 },
      bv: function (b) { return 1 << (Number(b) || 0); },
      MOTOR12_64KHZ: 1, MOTOR12_8KHZ: 2, MOTOR12_2KHZ: 3, MOTOR12_1KHZ: 4, MOTOR34_64KHZ: 1, MOTOR34_8KHZ: 2, MOTOR34_1KHZ: 4,

      Serial: {
        begin: function () {},
        print: function (v) { pushSerial(v, false); },
        println: function (v) { pushSerial(v === undefined ? '' : v, true); }
      },

      constrain: function (x, a, b) { return clamp(x, a, b); },
      map: function (x, inMin, inMax, outMin, outMax) {
        if (inMax === inMin) return outMin;
        return ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
      },
      abs: Math.abs,
      fabs: Math.abs,
      fabsf: Math.abs,
      min: Math.min,
      max: Math.max,
      fminf: Math.min,
      fmaxf: Math.max,
      sq: function (x) { return x * x; },
      sqrt: Math.sqrt,
      sqrtf: Math.sqrt,
      pow: Math.pow,
      exp: Math.exp,
      expf: Math.exp,
      sin: Math.sin,
      sinf: Math.sin,
      cos: Math.cos,
      cosf: Math.cos,
      tan: Math.tan,
      tanf: Math.tan,
      tanh: Math.tanh,
      tanhf: Math.tanh,
      atan2f: Math.atan2,
      randomSeed: function () {},
      random: function (a, b) {
        if (b === undefined) return Math.floor(Math.random() * (a || 1));
        return Math.floor(a + Math.random() * (b - a));
      }
    };

    var program;
    try {
      program = compiled.factory(hw);
    } catch (err) {
      r.running = false;
      r.leftPower = 0;
      r.rightPower = 0;
      r.maneuver = 'ERRO INICIALIZAÇÃO';
      r.status = { ok: false, message: prefix + formatRuntimeError(err) };
      this._drawFrame();
      if (r.idx === this.selectedRobotIdx) this._emitSelectedRobotUI();
      return { ok: false, error: err.message || String(err), meta: compiled.meta };
    }

    this._updateRobotStatusBanner(r);
    if (r.idx === this.selectedRobotIdx) {
      this.onHardwareChange(this.getHardwareConfig(r.idx), r.idx);
    }

    (async function runSketch() {
      try {
        await program.setup();
        while (true) {
          ensureAlive();
          guardSteps = 0;
          await program.loop();
          syncAutoSensorsAfterLoop();
          await hw.delay(25);
        }
      } catch (err) {
        if (err && err.isRoboStormAbort) return;
        r.running = false;
        r.leftPower = 0;
        r.rightPower = 0;
        r.maneuver = 'ERRO EXECUÇÃO';
        r.status = { ok: false, message: (self.robots[1].enabled ? '[' + r.shortTag + '] ' : '') + formatRuntimeError(err) };
        self._drawFrame();
        if (r.idx === self.selectedRobotIdx) {
          self._emitSelectedRobotUI();
        }
      }
    })();

    this._ensureLoop();
    return { ok: true, meta: compiled.meta };
  };

  RoboStormSimulator.prototype._updateManeuverLabel = function (r) {
    var target = r || this.robots[this.selectedRobotIdx];
    if (target.energy && target.energy.chargePct <= 0) {
      target.maneuver = 'SEM BATERIA';
      return;
    }
    var l = target.leftPower;
    var rt = target.rightPower;
    var eps = 0.06;
    if (Math.abs(l) < eps && Math.abs(rt) < eps) {
      target.maneuver = 'PARADO';
    } else if (l > eps && rt > eps) {
      if (Math.abs(l - rt) < 0.12) target.maneuver = 'FRENTE';
      else target.maneuver = l > rt ? 'CURVA DIREITA' : 'CURVA ESQUERDA';
    } else if (l < -eps && rt < -eps) {
      target.maneuver = 'RÉ';
    } else if (l > eps && rt < -eps) {
      target.maneuver = 'GIRAR DIREITA';
    } else if (l < -eps && rt > eps) {
      target.maneuver = 'GIRAR ESQUERDA';
    } else if (l > eps || rt > eps) {
      target.maneuver = l > rt ? 'DIREITA' : 'ESQUERDA';
    } else {
      target.maneuver = 'RÉ PARCIAL';
    }
  };

  RoboStormSimulator.prototype._stepSingleRobot = function (r, dtSim) {
    if (!r.enabled) return;

    this._recomputeEnergy(r, dtSim);
    var depleted = r.energy.chargePct <= 0;
    var effL = depleted ? 0 : r.leftPower;
    var effR = depleted ? 0 : r.rightPower;
    if (depleted) r.maneuver = 'SEM BATERIA';

    var motor = MOTORS_BY_ID[r.motorId] || MOTORS_LIST[0];
    var drive = DRIVES_BY_ID[r.driveId] || DRIVES_LIST[0];

    // inércia: motor com redução + massa do robô não muda de velocidade na hora (constante de tempo tauS)
    var kIn = 1 - Math.exp(-dtSim / (motor.tauS || 0.1));
    r._vL = (r._vL || 0) + (effL * motor.speedPx - (r._vL || 0)) * kIn;
    r._vR = (r._vR || 0) + (effR * motor.speedPx - (r._vR || 0)) * kIn;
    var vL = r._vL;
    var vR = r._vR;
    var v = (vL + vR) * 0.5;
    var omega = (vL - vR) / WHEELBASE;
    if (this.mundo && this.mundo.efeitoPiso) {
      var efPiso = this.mundo.efeitoPiso(r.x, r.y);
      v *= efPiso.multVel;
      omega += efPiso.desvioOmega;
    } else if (this.desafiosFixos && this.desafiosFixos.zonas.length) {
      var efFix = efeitoZonasPiso(this.desafiosFixos.zonas, r.x, r.y);
      v *= efFix.multVel;
      omega += efFix.desvioOmega;
    }
    r.lastOmega = omega;

    var isDragged = this.dragTarget && this.dragTarget.kind === 'robot' && this.dragTarget.roboIdx === r.idx;
    if (!isDragged) {
      // Cinemática limpa sem atrito em torno do eixo motriz (axleFwd)
      var axleFwd = drive.axleFwd;
      var ax = r.x + Math.cos(r.theta) * axleFwd;
      var ay = r.y + Math.sin(r.theta) * axleFwd;
      var nextTheta = r.theta + omega * dtSim;
      var nextAx = ax + Math.cos(r.theta) * v * dtSim;
      var nextAy = ay + Math.sin(r.theta) * v * dtSim;

      var xMax = this.mundo ? Infinity : (ARENA_W - 22);
      var rawX = nextAx - Math.cos(nextTheta) * axleFwd;
      var rawY = nextAy - Math.sin(nextTheta) * axleFwd;
      var antesX = r.x, antesY = r.y, empacou = false;
      r.theta = nextTheta;
      r.x = clamp(rawX, 22, xMax);
      r.y = clamp(rawY, 22, ARENA_H - 22);
      var colidiu = (rawX <= 22 || rawY <= 22 || rawY >= ARENA_H - 22);

      for (var i = 0; i < this.obstacles.length; i++) {
        var ob = this.obstacles[i];
        var minDist = 18;
        var halfW = ob.w * 0.5;
        var halfH = ob.h * 0.5;
        var cx = clamp(r.x, ob.x - halfW, ob.x + halfW);
        var cy = clamp(r.y, ob.y - halfH, ob.y + halfH);
        var dx = r.x - cx;
        var dy = r.y - cy;
        var dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          colidiu = true;
          var nx, ny, overlap;
          if (dist > 0.001) {
            nx = dx / dist;
            ny = dy / dist;
            overlap = minDist - dist;
          } else {
            nx = r.x >= ob.x ? 1 : -1;
            ny = 0;
            overlap = minDist;
          }
          // bloco fixo: empurrando CONTRA ele a roda patina e o robô empaca (não escorrega pela lateral)
          if (!ob.movable && (r.x - antesX) * nx + (r.y - antesY) * ny < 0) empacou = true;
          if (ob.movable) {
            ob.x = clamp(ob.x - nx * overlap * 0.75, halfW + 22, this.mundo ? Infinity : (ARENA_W - halfW - 22));
            ob.y = clamp(ob.y - ny * overlap * 0.75, halfH + 22, ARENA_H - halfH - 22);
            r.x = clamp(r.x + nx * overlap * 0.25, 22, xMax);
            r.y = clamp(r.y + ny * overlap * 0.25, 22, ARENA_H - 22);
          } else {
            r.x = clamp(r.x + nx * overlap, 22, xMax);
            r.y = clamp(r.y + ny * overlap, 22, ARENA_H - 22);
          }
        }
      }
      if (empacou) { r.x = antesX; r.y = antesY; }

      if (this.mundo && r.running && !r.morto) {
        if (!r.inf) r.inf = {};
        var resInf = passoRegraInfinita(this.mundo, r.inf, r.x, r.y, dtSim, colidiu);
        if (resInf.morte) {
          r.morto = resInf.morte;
          r.running = false;
          r.runId++;
          this._rejectRobotTimers(r);
          r.leftPower = 0;
          r.rightPower = 0;
          r.maneuver = 'FIM (' + resInf.morte.toUpperCase() + ')';
          var dFin = r.inf.dist || 0;
          if (dFin > (this.recordeInf[this.preset] || 0)) {
            this.recordeInf[this.preset] = Math.round(dFin);
            try { localStorage.setItem('robostorm_inf_recorde_v1', JSON.stringify(this.recordeInf)); } catch (e) {}
          }
          var mTxt = (dFin * 0.0045).toFixed(1).replace('.', ',') + ' m';
          r.status = { ok: false, message: 'Fim do percurso: ' + resInf.morte + ' (' + mTxt + ')' };
          if (r.idx === this.selectedRobotIdx) {
            this.onStatus({ ok: false, message: r.status.message, meta: r.meta, roboIdx: r.idx });
          }
        }
      }

      var trail = r.trail;
      var last = trail[trail.length - 1];
      if (!last || Math.hypot(r.x - last.x, r.y - last.y) > 4) {
        trail.push({ x: r.x, y: r.y });
        if (trail.length > 150) trail.shift();
      }
    }
  };

  RoboStormSimulator.prototype._stepPhysics = function (dtSim) {
    this._stepSingleRobot(this.robots[0], dtSim);
    if (this.robots[1].enabled) {
      this._stepSingleRobot(this.robots[1], dtSim);

      // Colisão direta Robô 1 vs Robô 2 (sem atrito, razão de força de empuxo)
      var r0 = this.robots[0];
      var r1 = this.robots[1];
      var dx = r0.x - r1.x;
      var dy = r0.y - r1.y;
      var minDist = 37;
      var dist = Math.hypot(dx, dy) || 0.001;
      if (dist < minDist) {
        var overlap = minDist - dist;
        var nx = dx / dist;
        var ny = dy / dist;
        var m0 = MOTORS_BY_ID[r0.motorId] || MOTORS_LIST[0];
        var d0 = DRIVES_BY_ID[r0.driveId] || DRIVES_LIST[0];
        var m1 = MOTORS_BY_ID[r1.motorId] || MOTORS_LIST[0];
        var d1 = DRIVES_BY_ID[r1.driveId] || DRIVES_LIST[0];

        var p0 = m0.pushForce * d0.pushMult * (0.35 + (Math.abs(r0.leftPower) + Math.abs(r0.rightPower)) * 0.5);
        var p1 = m1.pushForce * d1.pushMult * (0.35 + (Math.abs(r1.leftPower) + Math.abs(r1.rightPower)) * 0.5);
        var sumP = p0 + p1 || 1;
        var move0 = overlap * (p1 / sumP);
        var move1 = overlap * (p0 / sumP);

        var xMaxPh = this.mundo ? Infinity : (ARENA_W - 22);
        r0.x = clamp(r0.x + nx * move0, 22, xMaxPh);
        r0.y = clamp(r0.y + ny * move0, 22, ARENA_H - 22);
        r1.x = clamp(r1.x - nx * move1, 22, xMaxPh);
        r1.y = clamp(r1.y - ny * move1, 22, ARENA_H - 22);
      }
    }

    if (this.jogo) this._stepJogo(dtSim);

    for (var ri = 0; ri < this.robots.length; ri++) {
      var rb = this.robots[ri];
      if (!rb.enabled) continue;
      for (var s = 0; s < rb.sensors.length; s++) {
        this._evaluateSensor(rb, rb.sensors[s]);
      }
      syncLegacyFields(rb);
    }
  };

  RoboStormSimulator.prototype._tick = function (now) {
    var self = this;
    if (!this._anyRunning()) {
      this.rafId = 0;
      return;
    }

    var rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;

    if (!this.paused) {
      var dtSim = rawDt * this.simSpeed;

      for (var ri = 0; ri < this.robots.length; ri++) {
        var r = this.robots[ri];
        if (!r.enabled || !r.running) continue;
        r.simClockMs += dtSim * 1000;
        if (r.pendingTimers.length) {
          var rem = [];
          for (var ti = 0; ti < r.pendingTimers.length; ti++) {
            var t = r.pendingTimers[ti];
            if (r.simClockMs >= t.targetMs) t.resolve();
            else rem.push(t);
          }
          r.pendingTimers = rem;
        }
      }

      this._stepPhysics(dtSim);
    }

    this._drawFrame();

    var sel = this.robots[this.selectedRobotIdx];
    if (now - this.lastTelemetryFlush > 50) {
      this.lastTelemetryFlush = now;
      this.onTelemetry({
        roboIdx: sel.idx,
        secondEnabled: this.robots[1].enabled,
        leftPower: sel.leftPower,
        rightPower: sel.rightPower,
        maneuver: this.paused ? 'PAUSADO' : sel.maneuver,
        sensors: this._buildSensorTelemetry(sel),
        hasUltrasonic: sel.hasUltrasonic,
        distanceCm: sel.lastDistanceCm,
        energy: sel.energy
      });
    }

    if (sel.serialDirty && now - this.lastSerialFlush > 110) {
      sel.serialDirty = false;
      this.lastSerialFlush = now;
      var text = sel.serialLines.join('\n') + (sel.serialCurr ? (sel.serialLines.length ? '\n' : '') + sel.serialCurr : '');
      this.onSerial(text);
    }

    this.rafId = requestAnimationFrame(function (ts) { self._tick(ts); });
  };

  // ==================== JOGO: FUTEBOL (bola, times, gols) e SUMÔ (rival pré-treinado) ====================
  // Carrinhos do simulador (NPCs) completam os times e fazem o rival do sumô. Eles se movem só
  // enquanto há código rodando (a partida começa no ▶) e são vistos pelos sensores dos robôs.
  var NIVEIS_RIVAL = {
    facil: { nome: 'Fácil', vel: 0.5, atq: 0.62, alcanceCm: 80, reacaoMs: 420, push: 1.6, ganho: 1.3, erro: 0.35, flanco: 0 },
    medio: { nome: 'Médio', vel: 0.6, atq: 0.78, alcanceCm: 110, reacaoMs: 260, push: 1.9, ganho: 1.9, erro: 0.15, flanco: 0 },
    dificil: { nome: 'Difícil', vel: 0.72, atq: 0.95, alcanceCm: 140, reacaoMs: 110, push: 3.6, ganho: 2.5, erro: 0.05, flanco: 0.14 },
    mestre: { nome: 'Mestre', vel: 0.8, atq: 1.0, alcanceCm: 165, reacaoMs: 45, push: 5.0, ganho: 3.1, erro: 0, flanco: 0.12 }
  };
  var SUMO_CX = ARENA_W / 2, SUMO_CY = ARENA_H / 2, SUMO_FORA = 248;
  var GOL_Y0 = ARENA_H / 2 - 80, GOL_Y1 = ARENA_H / 2 + 80, BOLA_R = 11, CAMPO_BORDA = 36;
  // Sensores do rival (coordenadas locais, mesmas convenções dos robôs: fwd/lat em px).
  // Os carrinhos NÃO sabem posições: decidem só pelo que os próprios sensores leem (mesmo modelo dos robôs).
  var SENSORES_RIVAL = [
    { id: 'usE', tipo: 'us', fwd: 20, lat: -8, ang: -0.21, h: 4 },
    { id: 'usD', tipo: 'us', fwd: 20, lat: 8, ang: 0.21, h: 4 },
    { id: 'irE', tipo: 'ir', fwd: 18, lat: -14 },
    { id: 'irD', tipo: 'ir', fwd: 18, lat: 14 },
    { id: 'irT', tipo: 'ir', fwd: -18, lat: 0 },
    { id: 'toqueE', tipo: 'toque', fwd: 25, lat: -11 },   // para-choques (chave fim de curso) na lâmina
    { id: 'toqueD', tipo: 'toque', fwd: 25, lat: 11 }
  ];
  // Futebol: igual ao robô base — 3 IR no piso (borda e degradê), ultrassom BAIXO (4 cm: bola e robôs)
  // e ALTO (9 cm: passa por cima da bola de 7 cm, vê robôs).
  var SENSORES_NPC_FUT = [
    { id: 'irE', tipo: 'ir', fwd: 18, lat: -12 },
    { id: 'irC', tipo: 'ir', fwd: 18, lat: 0 },
    { id: 'irD', tipo: 'ir', fwd: 18, lat: 12 },
    { id: 'baixoE', tipo: 'us', fwd: 20, lat: -8, ang: -0.14, h: 4 },
    { id: 'baixoD', tipo: 'us', fwd: 20, lat: 8, ang: 0.14, h: 4 },
    { id: 'altoE', tipo: 'us', fwd: 20, lat: -8, ang: -0.14, h: 9 },
    { id: 'altoD', tipo: 'us', fwd: 20, lat: 8, ang: 0.14, h: 9 }
  ];
  var TIPO_SENSOR_NPC = { ir: 'tcrt5000', us: 'hcsr04', toque: 'bumper' };
  var PISO_MEIO_FUTEBOL = 718;   // leitura do IR no meio do campo (degradê), "calibrada" como num robô real
  var BRANCO_IR = 450;           // abaixo disso o IR está na borda branca

  function angNorm(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function criarNpc(id, time, papel, pose, nivel, tag) {
    var cores = { azul: '#38BDF8', laranja: '#FB923C', rival: '#EF4444' };
    return {
      id: id, time: time, papel: papel, nivel: nivel, tag: tag,
      cor: cores[time] || '#94a3b8',
      x: pose.x, y: pose.y, theta: pose.theta, pose0: Object.assign({}, pose),
      l: 0, r: 0, vx: 0, vy: 0,
      speedPx: time === 'rival' ? 165 : 150,
      est: { modo: 'busca', prox: 0, ate: 0, dir: Math.random() < 0.5 ? 1 : -1 },
      sensores: time === 'rival' ? SENSORES_RIVAL : SENSORES_NPC_FUT,
      leituras: {}, lidos: {}
    };
  }

  // Lê os sensores de um carrinho com o mesmo modelo físico dos robôs (feixe, eco, ruído, borda).
  RoboStormSimulator.prototype._lerSensoresNpc = function (n) {
    var self = this;
    var cos = Math.cos(n.theta), sin = Math.sin(n.theta);
    var fonte = {
      lum: function (x, y) { return self._sampleFloorLuminance(x, y); },
      dist: function (x, y, th, maxCm, hCm) { return self._raioNpcCm(n, x, y, th, maxCm, hCm); },
      obstaculos: this.obstacles,
      limites: null,
      toqueExtra: function (x, y) {
        for (var i = 0; i < self.robots.length; i++) {
          var rb = self.robots[i];
          if (rb.enabled && Math.hypot(x - rb.x, y - rb.y) <= 22) return true;
        }
        return Boolean(self._jogoAcerta(x, y, 3, n));
      }
    };
    var L = {};
    n.sensores.forEach(function (s) {
      var wp = { x: n.x + cos * s.fwd - sin * s.lat, y: n.y + sin * s.fwd + cos * s.lat, rayTheta: n.theta + (s.ang || 0) };
      var o = lerSensorModelo({ typeId: TIPO_SENSOR_NPC[s.tipo], alturaCm: s.h || 4, angleDeg: 0,
        mode: s.tipo === 'us' ? 'pulse' : (s.tipo === 'ir' ? 'analog' : 'digital') }, wp, fonte);
      if (s.tipo === 'ir') { L[s.id] = o.analog; n.leituras[s.id] = o.analog < BRANCO_IR; }
      else if (s.tipo === 'us') { L[s.id] = o.semEco ? 999 : o.cm; n.leituras[s.id] = o.semEco ? Infinity : o.cm / 0.45; }
      else { L[s.id] = o.digital === 1; n.leituras[s.id] = L[s.id]; }
    });
    n.lidos = L;
    return L;
  };

  // Raio de um sensor do carrinho: robôs, outros carrinhos, bola, obstáculos e paredes (com altura).
  RoboStormSimulator.prototype._raioNpcCm = function (n, x, y, th, maxCm, hCm) {
    var self = this;
    return raycastObstaculos(x, y, th, maxCm, this.obstacles, function (rx, ry, h) {
      for (var i = 0; i < self.robots.length; i++) {
        var rb = self.robots[i];
        if (rb.enabled && !passaPorCima(h, ALTURA_ROBO) && Math.hypot(rx - rb.x, ry - rb.y) <= 19) return true;
      }
      return self._jogoAcerta(rx, ry, 0, n, h);
    }, null, hCm);
  };

  // Sequência de comandos com tempo (como mover(...); delay(...) no Arduino). Devolve true enquanto executa.
  function npcFila(n, passos) { n.est.fila = passos.map(function (p) { return { l: p.l, r: p.r, ms: p.ms }; }); }
  function npcRodarFila(n, tMs) {
    var f = n.est.fila;
    while (f && f.length) {
      var p = f[0];
      if (p.ate === undefined) p.ate = tMs + p.ms;
      if (tMs < p.ate) { n.l = p.l; n.r = p.r; return true; }
      f.shift();
    }
    return false;
  }
  // ms para girar no lugar "graus" com potência "pot" (calibração do próprio carrinho, como num robô real).
  function npcTempoGiro(n, graus, pot) {
    var om = (2 * pot * n.speedPx) / WHEELBASE;
    return Math.round(((graus * Math.PI) / 180 / Math.max(0.1, om)) * 1000);
  }
  // Rumo pelo degradê do piso: compara a leitura filtrada com a de 350 ms antes, andando reto.
  function npcRumo(e, reto, tMs, ataque) {
    if (!reto) { e.tRef = 0; e.rumo = 0; return; }
    if (!e.tRef) { e.tRef = tMs; e.pisoRef = e.piso; return; }
    if (tMs - e.tRef >= 350) {
      var dif = (e.piso - e.pisoRef) * ataque;
      e.rumo = dif > 5 ? 1 : (dif < -5 ? -1 : 0);
      e.tRef = tMs; e.pisoRef = e.piso;
    }
  }

  RoboStormSimulator.prototype.getJogoConfig = function () {
    return Object.assign({}, this.jogoCfg);
  };

  RoboStormSimulator.prototype.setJogoConfig = function (cfg) {
    cfg = cfg || {};
    if (cfg.porTime) this.jogoCfg.porTime = clamp(Math.round(Number(cfg.porTime)) || 2, 1, 3);
    if (cfg.nivelFutebol && NIVEIS_RIVAL[cfg.nivelFutebol]) this.jogoCfg.nivelFutebol = cfg.nivelFutebol;
    if (cfg.nivelSumo && (cfg.nivelSumo === 'off' || NIVEIS_RIVAL[cfg.nivelSumo])) this.jogoCfg.nivelSumo = cfg.nivelSumo;
    try { localStorage.setItem('robostorm_jogo_cfg_v1', JSON.stringify(this.jogoCfg)); } catch (e) {}
    this.resetArena();
    return this.getJogoConfig();
  };

  RoboStormSimulator.prototype.getPlacar = function () {
    if (!this.jogo) return null;
    return { tipo: this.jogo.tipo, a: this.jogo.placar[0], b: this.jogo.placar[1], tempoS: Math.round(this.jogo.t) };
  };

  RoboStormSimulator.prototype.resetPlacar = function () {
    this.resetRobot();
  };

  RoboStormSimulator.prototype._sumoRivalAtivo = function () {
    return this.preset === 'sumo' && !this.mundo && !this.robots[1].enabled && this.jogoCfg.nivelSumo !== 'off';
  };

  // Monta a partida da arena atual (placar zerado, todos na posição de saída).
  RoboStormSimulator.prototype._montarJogo = function () {
    this.jogo = null;
    this.npcs = [];
    this.bola = null;
    if (this.mundo) return;
    var two = this.robots[1].enabled;
    if (this.preset === 'futebol') {
      var nv = this.jogoCfg.nivelFutebol;
      var n = this.jogoCfg.porTime;
      var azul = [], laranja = [];
      // Azul: R1 + companheiros; Laranja: R2 (se ligado) + carrinhos do simulador.
      if (n >= 2) azul.push(['goleiro', { x: 62, y: SUMO_CY, theta: 0 }]);
      if (n >= 3) azul.push(['apoio', { x: 200, y: SUMO_CY - 120, theta: 0 }]);
      var nl = two ? n - 1 : n;
      var papeisL = two ? ['goleiro', 'apoio'] : ['atacante', 'goleiro', 'apoio'];
      var posesL = {
        atacante: { x: 600, y: SUMO_CY, theta: Math.PI },
        goleiro: { x: ARENA_W - 62, y: SUMO_CY, theta: Math.PI },
        apoio: { x: ARENA_W - 200, y: SUMO_CY + 120, theta: Math.PI }
      };
      for (var i = 0; i < nl; i++) laranja.push([papeisL[i], posesL[papeisL[i]]]);
      var self = this;
      azul.forEach(function (p, k) { self.npcs.push(criarNpc('A' + (k + 2), 'azul', p[0], p[1], nv, (p[0] === 'goleiro' ? 'GK' : 'A' + (k + 2)))); });
      laranja.forEach(function (p, k) { self.npcs.push(criarNpc('L' + (k + 1), 'laranja', p[0], p[1], nv, (p[0] === 'goleiro' ? 'GK' : 'L' + (k + 1)))); });
      this.bola = { x: SUMO_CX, y: SUMO_CY, vx: 0, vy: 0, r: BOLA_R };
      this.jogo = { tipo: 'futebol', placar: [0, 0], t: 0, msg: '', msgAte: 0, pausaAte: 0, nomes: ['AZUL', 'LARANJA'] };
    } else if (this.preset === 'sumo') {
      var rivalOn = this._sumoRivalAtivo();
      if (rivalOn) {
        var pr = this._poseInicial(1, true);
        this.npcs.push(criarNpc('RV', 'rival', 'sumo', pr, this.jogoCfg.nivelSumo, 'RIVAL'));
      }
      if (rivalOn || two) {
        this.jogo = { tipo: 'sumo', placar: [0, 0], t: 0, msg: '', msgAte: 0, pausaAte: 0, nomes: ['R1', rivalOn ? 'RIVAL' : 'R2'] };
      }
    }
    if (this.jogo) this._prevPos = null;
  };

  // Volta todos à posição de saída sem parar o código dos robôs.
  RoboStormSimulator.prototype._recolocarJogo = function () {
    var two = this.robots[1].enabled;
    for (var i = 0; i < this.robots.length; i++) {
      var r = this.robots[i];
      if (!r.enabled) continue;
      var p = this._poseInicial(i, two);
      r.x = p.x; r.y = p.y; r.theta = p.theta;
      r.trail = [];
    }
    this.npcs.forEach(function (n) {
      n.x = n.pose0.x; n.y = n.pose0.y; n.theta = n.pose0.theta;
      n.l = n.r = n.vx = n.vy = 0;
      n.est = { modo: 'busca', prox: 0, ate: 0, dir: Math.random() < 0.5 ? 1 : -1 };
    });
    if (this.bola) { this.bola.x = SUMO_CX; this.bola.y = SUMO_CY; this.bola.vx = this.bola.vy = 0; }
    if (this.jogo) this.jogo.bolaRef = null;
    this._prevPos = null;
  };

  // Algo do jogo (carrinho do simulador ou bola) neste ponto? Usado por raios e toque.
  RoboStormSimulator.prototype._jogoAcerta = function (x, y, raioExtra, ignorar, hCm) {
    var ex = raioExtra || 0;
    for (var i = 0; i < this.npcs.length; i++) {
      var n = this.npcs[i];
      if (n === ignorar) continue;
      if (passaPorCima(hCm, n.papel === 'sumo' ? ALTURA_NPC_SUMO : ALTURA_NPC_FUTEBOL)) continue;
      if (Math.hypot(x - n.x, y - n.y) <= 19 + ex) return true;
    }
    if (this.bola && !passaPorCima(hCm, ALTURA_BOLA) && Math.hypot(x - this.bola.x, y - this.bola.y) <= this.bola.r + ex) return true;
    return false;
  };

  // Carrinho do futebol: a mesma lógica que um robô de verdade poderia rodar, só com os próprios sensores.
  // Bola = ultrassom baixo vê algo e o alto não; ataque = lado do degradê (Azul ataca o escuro, Laranja o claro).
  RoboStormSimulator.prototype._iaFutebol = function (n, dt, tMs) {
    var lv = NIVEIS_RIVAL[n.nivel] || NIVEIS_RIVAL.medio;
    var e = n.est;
    if (npcRodarFila(n, tMs)) return;
    if (tMs < (e.prox || 0)) return;                 // ainda no mesmo "loop": mantém os motores
    e.prox = tMs + Math.round(25 + lv.reacaoMs * 0.2);
    var L = this._lerSensoresNpc(n);
    var ATAQUE = n.time === 'azul' ? 1 : -1;
    var v = lv.vel, va = lv.atq;
    var media = (L.irE + L.irC + L.irD) / 3;
    e.piso = e.piso ? e.piso * 0.7 + media * 0.3 : media;
    if (!e.busca0) e.busca0 = tMs;

    // borda branca: ré e gira para dentro
    if (L.irE < BRANCO_IR || L.irC < BRANCO_IR || L.irD < BRANCO_IR) {
      var gb = (L.irD < BRANCO_IR && L.irE >= BRANCO_IR) ? -1 : 1;
      npcFila(n, [{ l: -v, r: -v, ms: 180 }, { l: gb * v, r: -gb * v, ms: npcTempoGiro(n, 70, v) }]);
      e.tRef = 0; e.rumo = 0; e.busca0 = tMs;
      npcRodarFila(n, tMs);
      return;
    }
    var bE = L.baixoE < 150 && L.altoE > L.baixoE + 8;
    var bD = L.baixoD < 150 && L.altoD > L.baixoD + 8;
    var bola = bE || bD;
    var perto = Math.min(L.baixoE, L.baixoD);
    var posicao = (e.piso - PISO_MEIO_FUTEBOL) * ATAQUE;   // < 0: no próprio campo
    var reto = false;

    function perseguir() {
      reto = true; e.busca0 = tMs;
      if (bE && bD) {
        if (Math.abs(L.baixoE - L.baixoD) <= 6) { n.l = va; n.r = va; }
        else if (L.baixoE < L.baixoD) { n.l = va * 0.55; n.r = va; }
        else { n.l = va; n.r = va * 0.55; }
      } else if (bE) { n.l = va * 0.5; n.r = va; e.dir = -1; }
      else { n.l = va; n.r = va * 0.5; e.dir = 1; }
    }
    function gancho() {
      var g = L.baixoE < L.baixoD ? 1 : -1;   // bola mais à esquerda: contorna pela direita
      npcFila(n, [{ l: g * va, r: -g * va, ms: npcTempoGiro(n, 55, va) }, { l: va, r: va, ms: Math.round(65 / (va * n.speedPx) * 1000) },
        { l: -g * va, r: g * va, ms: npcTempoGiro(n, 165, va) }]);
      e.rumo = 0; e.tRef = 0; e.dir = -g; e.busca0 = tMs;
      npcRodarFila(n, tMs);
    }
    // Patrulha: cada função tem uma faixa do campo (reconhecida pela cor do piso).
    // Fora da faixa, anda até ela (meia-volta se o piso mostra que está indo para o lado errado);
    // dentro, alterna uma volta inteira procurando (em passos) com um trecho andando.
    function procurar(faixaMin, faixaMax) {
      var fase = (tMs - e.busca0) % 4800;
      var foraAtras = posicao < faixaMin, foraFrente = posicao > faixaMax;
      if (foraAtras || foraFrente || fase > 3400) {
        reto = true;
        var errado = (foraAtras && e.rumo === -1) || (foraFrente && e.rumo === 1);
        if (errado) {
          npcFila(n, [{ l: v, r: -v, ms: npcTempoGiro(n, 180, v) }]);
          e.rumo = 0; e.tRef = 0; npcRodarFila(n, tMs);
          return;
        }
        n.l = v; n.r = v;
      } else {
        // gira em passos curtos (o ultrassom é estreito): gira um pouco, para e mede
        npcFila(n, [{ l: e.dir * v * 0.7, r: -e.dir * v * 0.7, ms: 25 }, { l: 0, r: 0, ms: 25 }]);
        npcRodarFila(n, tMs);
      }
    }

    if (n.papel === 'goleiro') {
      var naArea = posicao < -95;
      if (bola && perto < 45) {
        if (e.rumo === -1 && perto < 30) { gancho(); return; }
        perseguir();
      } else if (!naArea) {
        procurar(-1e9, -95);
      } else {
        // na área: varre girando em passos; se vê a bola, vira para ela e espera
        if (bola) { n.l = bE && !bD ? -v * 0.4 : (bD && !bE ? v * 0.4 : 0); n.r = -n.l; e.busca0 = tMs; }
        else { e.busca0 = Math.min(e.busca0, tMs - 1); procurarNaArea(); }
      }
    } else {
      if (bola && e.rumo === -1 && perto < 30) { gancho(); return; }
      if (bola) perseguir();
      else if (Math.min(L.altoE, L.altoD) < 25) {
        // robô colado na frente: não é a bola, desvia
        if (L.altoE < L.altoD) { n.l = v; n.r = -v; } else { n.l = -v; n.r = v; }
      } else if (n.papel === 'apoio') procurar(-90, 0);
      else procurar(-20, 70);
    }
    npcRumo(e, reto, tMs, ATAQUE);

    function procurarNaArea() {
      npcFila(n, [{ l: e.dir * v * 0.6, r: -e.dir * v * 0.6, ms: 25 }, { l: 0, r: 0, ms: 35 }]);
      npcRodarFila(n, tMs);
      if (Math.random() < 0.01) e.dir = -e.dir;
    }
  };

  // Rival do sumô: estratégia "busca → ataque → ré na borda → giro", com os próprios sensores.
  RoboStormSimulator.prototype._iaSumo = function (n, tMs) {
    var lv = NIVEIS_RIVAL[n.nivel] || NIVEIS_RIVAL.medio;
    var Ls = this._lerSensoresNpc(n);
    var lt = {
      usE: Ls.usE < 999 ? Ls.usE / 0.45 : Infinity, usD: Ls.usD < 999 ? Ls.usD / 0.45 : Infinity,
      irE: Ls.irE < BRANCO_IR, irD: Ls.irD < BRANCO_IR, irT: Ls.irT < BRANCO_IR
    };
    var e = n.est;
    // Memória curta entre decisões (como um robô que lê os sensores no loop e decide a cada X ms).
    var mem = e.mem || (e.mem = { usE: Infinity, usD: Infinity, irE: false, irD: false, irT: false });
    mem.usE = Math.min(mem.usE, lt.usE); mem.usD = Math.min(mem.usD, lt.usD);
    mem.irE = mem.irE || lt.irE; mem.irD = mem.irD || lt.irD; mem.irT = mem.irT || lt.irT;
    var borda = lt.irE || lt.irD;
    // Borda é reflexo: os IR são lidos a cada volta do loop (como num robô real), em qualquer nível.
    // O tempo de reação do nível vale só para a mira (decidir atacar/girar).
    var reflexo = (borda && e.modo !== 're') || (lt.irT && e.modo === 're');
    if (tMs < e.prox && !reflexo) return;
    e.prox = tMs + lv.reacaoMs;
    var alc = lv.alcanceCm / 0.45;
    var vE = mem.usE < alc, vD = mem.usD < alc;
    // Para-choques da lâmina: encostou em algo fora do feixe dos ultrassons → a chave do lado diz onde.
    if (!vE && !vD) {
      if (Ls.toqueE) { vE = true; mem.usE = 10; }
      if (Ls.toqueD) { vD = true; mem.usD = 10; }
    }
    lt = { usE: mem.usE, usD: mem.usD, irE: mem.irE, irD: mem.irD, irT: mem.irT };
    e.mem = null;
    if ((lt.irE || lt.irD) && e.modo !== 're') {
      e.modo = 're';
      e.ate = tMs + 260;
      e.dir = lt.irE && !lt.irD ? 1 : (lt.irD && !lt.irE ? -1 : (Math.random() < 0.5 ? 1 : -1));
    } else if (e.modo === 're') {
      if (tMs >= e.ate || lt.irT) { e.modo = 'giro'; e.ate = tMs + 180 + Math.random() * 200; }
    } else if (e.modo === 'giro') {
      if (tMs >= e.ate || vE || vD) e.modo = 'busca';
    }
    if (e.modo !== 're' && e.modo !== 'giro') e.modo = (vE || vD) ? 'ataque' : 'busca';
    if (e.modo === 're') { n.l = -Math.min(1, lv.vel * 1.25); n.r = n.l; }
    else if (e.modo === 'giro') { n.l = e.dir * 0.85; n.r = -e.dir * 0.85; }
    else if (e.modo === 'ataque') {
      var encostado = Ls.toqueE || Ls.toqueD;
      if (encostado || Math.min(lt.usE, lt.usD) < 30 / 0.45) {
        // encostado: o para-choque (ou o ultrassom mais perto) diz o lado; alinha e empurra com força total
        var ladoE = encostado ? (Ls.toqueE && !Ls.toqueD) : (vE && !vD);
        var ladoD = encostado ? (Ls.toqueD && !Ls.toqueE) : (vD && !vE);
        var rumoC = ladoE ? -0.3 : (ladoD ? 0.3 : 0);
        var corr = clamp(rumoC * lv.ganho * 0.8, -0.9, 0.9);
        n.l = clamp(lv.atq * (1 + Math.min(0, corr)) + Math.max(0, corr) * 0.2, -1, 1);
        n.r = clamp(lv.atq * (1 - Math.max(0, corr)) - Math.min(0, corr) * 0.2, -1, 1);
      } else if (vE && vD) {
        var ajuste = clamp((lt.usE - lt.usD) * 0.01, -0.25, 0.25);
        n.l = lv.atq - Math.max(0, -ajuste); n.r = lv.atq - Math.max(0, ajuste);
        if (lv.flanco && Math.min(lt.usE, lt.usD) > 55) {
          // níveis altos chegam em diagonal para acertar a lateral do oponente
          if (!e.flancoDir) e.flancoDir = Math.random() < 0.5 ? 1 : -1;
          if (e.flancoDir > 0) n.r = lv.atq * (1 - lv.flanco); else n.l = lv.atq * (1 - lv.flanco);
        }
      } else if (vE) { n.l = lv.atq * 0.45; n.r = lv.atq; e.dir = -1; }
      else { n.l = lv.atq; n.r = lv.atq * 0.45; e.dir = 1; }
    } else {
      // busca: sem saber onde está, gira devagar varrendo com os ultrassons e de vez em quando avança
      // (a borda branca é vista pelos IR, que mandam dar ré).
      if (!e.varre0) e.varre0 = tMs;
      if (tMs - e.varre0 > 2200) {
        n.l = lv.vel * 0.7; n.r = lv.vel * 0.7;
        if (tMs - e.varre0 > 2700) e.varre0 = tMs;
      } else {
        n.l = lv.vel * (0.12 + 0.42 * e.dir);
        n.r = lv.vel * (0.12 - 0.42 * e.dir);
      }
    }
  };

  function forcaEmpurrao(base, l, r) {
    return base * (0.35 + (Math.abs(l) + Math.abs(r)) * 0.5);
  }

  RoboStormSimulator.prototype._stepJogo = function (dt) {
    var jg = this.jogo;
    if (!jg || this.mundo) return;
    var self = this;
    jg.t += dt;
    var tMs = jg.t * 1000;
    var rob = this.robots.filter(function (r) { return r.enabled; });
    // Velocidade dos robôs programados (para o chute na bola).
    var prev = this._prevPos || {};
    rob.forEach(function (r) {
      var p = prev[r.idx];
      r._vx = p ? (r.x - p.x) / Math.max(dt, 1e-3) : 0;
      r._vy = p ? (r.y - p.y) / Math.max(dt, 1e-3) : 0;
      prev[r.idx] = { x: r.x, y: r.y };
    });
    this._prevPos = prev;
    var pausado = tMs < jg.pausaAte;
    if (jg.pausaAte && !pausado) {
      jg.pausaAte = 0;
      this._recolocarJogo();
      return;
    }

    // 1. Decisão e movimento dos carrinhos do simulador
    this.npcs.forEach(function (n) {
      if (pausado) { n.l = n.r = 0; }
      else if (jg.tipo === 'futebol') self._iaFutebol(n, dt, tMs);
      else self._iaSumo(n, tMs);
      // o carrinho do simulador também tem inércia, como um robô real
      var kN = 1 - Math.exp(-dt / 0.12);
      n._vl = (n._vl || 0) + (n.l - (n._vl || 0)) * kN;
      n._vr = (n._vr || 0) + (n.r - (n._vr || 0)) * kN;
      var v = (n._vl + n._vr) * 0.5 * n.speedPx;
      var om = (n._vl - n._vr) * n.speedPx / WHEELBASE;
      var x0 = n.x, y0 = n.y;
      n.theta = angNorm(n.theta + om * dt);
      n.x = clamp(n.x + Math.cos(n.theta) * v * dt, 22, ARENA_W - 22);
      n.y = clamp(n.y + Math.sin(n.theta) * v * dt, 22, ARENA_H - 22);
      for (var i = 0; i < self.obstacles.length; i++) {
        var ob = self.obstacles[i];
        var cx = clamp(n.x, ob.x - ob.w / 2, ob.x + ob.w / 2), cy = clamp(n.y, ob.y - ob.h / 2, ob.y + ob.h / 2);
        var dx = n.x - cx, dy = n.y - cy, d = Math.hypot(dx, dy);
        if (d < 18 && d > 0.001) { n.x += dx / d * (18 - d); n.y += dy / d * (18 - d); }
      }
      n.vx = (n.x - x0) / Math.max(dt, 1e-3);
      n.vy = (n.y - y0) / Math.max(dt, 1e-3);
    });

    // 2. Contato robô × carrinho e carrinho × carrinho (razão das forças de empurrão)
    var corpos = rob.map(function (r) {
      var m = MOTORS_BY_ID[r.motorId] || MOTORS_LIST[0];
      var d = DRIVES_BY_ID[r.driveId] || DRIVES_LIST[0];
      return { o: r, p: forcaEmpurrao(m.pushForce * d.pushMult, r.leftPower, r.rightPower) };
    }).concat(this.npcs.map(function (n) {
      var lv = NIVEIS_RIVAL[n.nivel] || NIVEIS_RIVAL.medio;
      return { o: n, p: forcaEmpurrao(n.time === 'rival' ? lv.push : 1.6, n.l, n.r), npc: true };
    }));
    for (var a = 0; a < corpos.length; a++) {
      for (var c = a + 1; c < corpos.length; c++) {
        if (!corpos[a].npc && !corpos[c].npc) continue; // R1×R2 já tratado em _stepPhysics
        var A = corpos[a].o, B = corpos[c].o;
        var dx = A.x - B.x, dy = A.y - B.y, dist = Math.hypot(dx, dy) || 0.001;
        if (dist >= 37) continue;
        var ov = 37 - dist, nx = dx / dist, ny = dy / dist;
        // Resistência depende do ângulo: empurrado de lado, o robô quase não segura (rodas não travam de lado).
        var pA = corpos[a].p * (0.3 + 0.7 * Math.abs(Math.cos(A.theta) * nx + Math.sin(A.theta) * ny));
        var pB = corpos[c].p * (0.3 + 0.7 * Math.abs(Math.cos(B.theta) * nx + Math.sin(B.theta) * ny));
        var soma = pA + pB || 1;
        var mA = ov * (pB / soma), mB = ov * (pA / soma);
        A.x = clamp(A.x + nx * mA, 22, ARENA_W - 22); A.y = clamp(A.y + ny * mA, 22, ARENA_H - 22);
        B.x = clamp(B.x - nx * mB, 22, ARENA_W - 22); B.y = clamp(B.y - ny * mB, 22, ARENA_H - 22);
      }
    }

    // 3. Bola
    if (this.bola) {
      var bl = this.bola;
      corpos.forEach(function (cp) {
        var o = cp.o;
        var dx = bl.x - o.x, dy = bl.y - o.y, d = Math.hypot(dx, dy) || 0.001;
        var lim = 18 + bl.r;
        if (d >= lim) return;
        var nx = dx / d, ny = dy / d;
        bl.x = o.x + nx * lim; bl.y = o.y + ny * lim;
        var ovx = cp.npc ? o.vx : (o._vx || 0), ovy = cp.npc ? o.vy : (o._vy || 0);
        var vn = ovx * nx + ovy * ny;
        var bn = bl.vx * nx + bl.vy * ny;
        var alvo = Math.max(0, vn) * 1.25 + 22;
        if (bn < alvo) { bl.vx += nx * (alvo - bn); bl.vy += ny * (alvo - bn); }
      });
      bl.x += bl.vx * dt; bl.y += bl.vy * dt;
      var atr = Math.exp(-0.85 * dt);
      bl.vx *= atr; bl.vy *= atr;
      var vmax = 420, vb = Math.hypot(bl.vx, bl.vy);
      if (vb > vmax) { bl.vx *= vmax / vb; bl.vy *= vmax / vb; }
      // A bola fica no campo (tabela na linha branca), exceto pela boca do gol.
      var naBoca = bl.y > GOL_Y0 + bl.r * 0.5 && bl.y < GOL_Y1 - bl.r * 0.5;
      var B0 = CAMPO_BORDA + bl.r;
      if (bl.y < B0) { bl.y = B0; bl.vy = Math.abs(bl.vy) * 0.7; }
      if (bl.y > ARENA_H - B0) { bl.y = ARENA_H - B0; bl.vy = -Math.abs(bl.vy) * 0.7; }
      if (!naBoca) {
        if (bl.x < B0) { bl.x = B0; bl.vx = Math.abs(bl.vx) * 0.7; }
        if (bl.x > ARENA_W - B0) { bl.x = ARENA_W - B0; bl.vx = -Math.abs(bl.vx) * 0.7; }
      } else {
        if (bl.x < bl.r + 2) { bl.x = bl.r + 2; bl.vx = Math.abs(bl.vx) * 0.4; }
        if (bl.x > ARENA_W - bl.r - 2) { bl.x = ARENA_W - bl.r - 2; bl.vx = -Math.abs(bl.vx) * 0.4; }
      }
      for (var oi = 0; oi < this.obstacles.length; oi++) {
        var ob2 = this.obstacles[oi];
        var qx = clamp(bl.x, ob2.x - ob2.w / 2, ob2.x + ob2.w / 2), qy = clamp(bl.y, ob2.y - ob2.h / 2, ob2.y + ob2.h / 2);
        var ddx = bl.x - qx, ddy = bl.y - qy, dd = Math.hypot(ddx, ddy);
        if (dd < bl.r && dd > 0.001) {
          var nnx = ddx / dd, nny = ddy / dd;
          bl.x = qx + nnx * bl.r; bl.y = qy + nny * bl.r;
          var vnn = bl.vx * nnx + bl.vy * nny;
          if (vnn < 0) { bl.vx -= 1.7 * vnn * nnx; bl.vy -= 1.7 * vnn * nny; }
        }
      }
      // Bola presa (sem progresso por 5 s): volta ao ponto neutro livre mais próximo.
      var ref = jg.bolaRef || (jg.bolaRef = { x: bl.x, y: bl.y, t: tMs });
      if (Math.hypot(bl.x - ref.x, bl.y - ref.y) > 40) { ref.x = bl.x; ref.y = bl.y; ref.t = tMs; }
      else if (!pausado && tMs - ref.t > 5000) {
        var pontos = [[300, 180], [300, 408], [600, 180], [600, 408], [450, 294]];
        var todos = corpos.map(function (cp) { return cp.o; });
        pontos.sort(function (p, q) { return Math.hypot(p[0] - bl.x, p[1] - bl.y) - Math.hypot(q[0] - bl.x, q[1] - bl.y); });
        var livre = pontos.filter(function (pt) { return todos.every(function (o) { return Math.hypot(o.x - pt[0], o.y - pt[1]) > 45; }); })[0] || pontos[4];
        bl.x = livre[0]; bl.y = livre[1]; bl.vx = bl.vy = 0;
        ref.x = bl.x; ref.y = bl.y; ref.t = tMs;
        jg.msg = 'BOLA PRESA · PONTO NEUTRO';
        jg.msgAte = tMs + 900;
      }
      if (!pausado && naBoca && (bl.x < CAMPO_BORDA - bl.r || bl.x > ARENA_W - CAMPO_BORDA + bl.r)) {
        var lado = bl.x < ARENA_W / 2 ? 1 : 0; // bola no gol da esquerda = ponto do laranja
        jg.placar[lado]++;
        jg.msg = 'GOL DO ' + jg.nomes[lado] + '!';
        jg.msgAte = tMs + 1500;
        jg.pausaAte = tMs + 1500;
        bl.vx = bl.vy = 0;
        bl.x = clamp(bl.x, 4, ARENA_W - 4);
      }
    }

    // 4. Sumô: quem sair do dohyô perde o round
    if (jg.tipo === 'sumo' && !pausado) {
      var lutador = [this.robots[0], this.npcs[0] || (this.robots[1].enabled ? this.robots[1] : null)];
      var fora = lutador.map(function (o) { return o ? Math.hypot(o.x - SUMO_CX, o.y - SUMO_CY) > SUMO_FORA : false; });
      if (fora[0] || fora[1]) {
        if (fora[0] && fora[1]) jg.msg = 'EMPATE NO ROUND';
        else {
          var venc = fora[0] ? 1 : 0;
          jg.placar[venc]++;
          jg.msg = jg.nomes[venc] + ' VENCEU O ROUND';
        }
        jg.msgAte = tMs + 1500;
        jg.pausaAte = tMs + 1500;
      }
    }
  };

  RoboStormSimulator.prototype._drawJogo = function (ctx) {
    var jg = this.jogo;
    if (!jg) return;
    var self = this;
    // Carrinhos do simulador
    this.npcs.forEach(function (n) {
      var cos = Math.cos(n.theta), sin = Math.sin(n.theta);
      var corFeixe = n.time === 'rival' ? '239, 68, 68' : (n.time === 'azul' ? '56, 189, 248' : '251, 146, 60');
      (n.sensores || []).forEach(function (s) {
        if (s.tipo !== 'us' || (s.h || 4) > 6) return;   // desenha só o feixe dos ultrassons baixos
        var sx = n.x + cos * s.fwd - sin * s.lat, sy = n.y + sin * s.fwd + cos * s.lat;
        var lido = n.leituras[s.id];
        var dPx = Math.min(typeof lido === 'number' ? lido : Infinity, 160);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(n.theta + (s.ang || 0));
        ctx.fillStyle = 'rgba(' + corFeixe + ', ' + ((typeof lido === 'number' && isFinite(lido)) ? 0.16 : 0.05) + ')';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(dPx, -dPx * 0.268);
        ctx.lineTo(dPx, dPx * 0.268);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(n.theta);
      ctx.fillStyle = wheelColor(n.l);
      ctx.fillRect(-16, -21, 13, 5.5); ctx.fillRect(3, -21, 13, 5.5);
      ctx.fillStyle = wheelColor(n.r);
      ctx.fillRect(-16, 15.5, 13, 5.5); ctx.fillRect(3, 15.5, 13, 5.5);
      ctx.fillStyle = '#1a1f2b';
      ctx.strokeStyle = n.cor;
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -15, 34, 30);
      ctx.strokeRect(-16, -15, 34, 30);
      if (n.time === 'rival') { ctx.fillStyle = '#64748B'; ctx.fillRect(16, -18, 8, 36); }
      ctx.fillStyle = n.cor;
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-2, -6.5); ctx.lineTo(-2, 6.5); ctx.closePath();
      ctx.fill();
      ctx.restore();
      (n.sensores || []).forEach(function (s) {
        var sx = n.x + cos * s.fwd - sin * s.lat, sy = n.y + sin * s.fwd + cos * s.lat;
        var lido = n.leituras[s.id];
        var aceso = s.tipo === 'us' ? (typeof lido === 'number' && lido <= 30 / 0.45) : Boolean(lido);
        var corS = s.tipo === 'ir' ? '#FACC15' : (s.tipo === 'toque' ? '#10B981' : n.cor);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = aceso ? corS : '#0f172a';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = corS;
        ctx.stroke();
      });
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var rot = n.time === 'rival' ? ('RIVAL · ' + ((NIVEIS_RIVAL[n.nivel] || {}).nome || '').toUpperCase()) : n.tag;
      ctx.fillText(rot, n.x, n.y - 27);
    });
    // Bola
    if (this.bola) {
      var b = this.bola;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath(); ctx.arc(b.x + 2, b.y + 3, b.r, 0, Math.PI * 2); ctx.fill();
      var gr = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, b.r);
      gr.addColorStop(0, '#FFE4B5');
      gr.addColorStop(1, '#F97316');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
    // Placar
    var cores = jg.tipo === 'futebol' ? ['#38BDF8', '#FB923C'] : ['#38BDF8', this.npcs.length ? '#EF4444' : '#FB923C'];
    var min = Math.floor(jg.t / 60), seg = Math.floor(jg.t % 60);
    var tempo = min + ':' + (seg < 10 ? '0' : '') + seg;
    var esq = jg.nomes[0] + ' ' + jg.placar[0];
    var dir = jg.placar[1] + ' ' + jg.nomes[1];
    ctx.save();
    ctx.font = '800 13px monospace';
    var wE = ctx.measureText(esq).width, wD = ctx.measureText(dir).width;
    var cx = ARENA_W / 2, y = 8;
    var larg = wE + wD + 110;
    ctx.fillStyle = 'rgba(8, 16, 28, 0.86)';
    ctx.fillRect(cx - larg / 2, y, larg, 26);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - larg / 2, y, larg, 26);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = cores[0];
    ctx.fillText(esq, cx - 34, y + 13);
    ctx.textAlign = 'left';
    ctx.fillStyle = cores[1];
    ctx.fillText(dir, cx + 34, y + 13);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 10px monospace';
    ctx.fillText('×  ' + tempo, cx, y + 13);
    if (jg.msg && jg.t * 1000 < jg.msgAte) {
      ctx.font = '900 30px monospace';
      var wm = ctx.measureText(jg.msg).width + 40;
      ctx.fillStyle = 'rgba(8, 16, 28, 0.82)';
      ctx.fillRect(cx - wm / 2, ARENA_H / 2 - 28, wm, 56);
      ctx.fillStyle = '#FACC15';
      ctx.textBaseline = 'middle';
      ctx.fillText(jg.msg, cx, ARENA_H / 2);
    } else if (!this._anyRunning() && jg.t === 0) {
      ctx.font = '700 11px monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.fillText(jg.tipo === 'futebol' ? '▶ rode o código para começar a partida' : '▶ rode o código para começar o combate', cx, y + 40);
    }
    ctx.restore();
    void self;
  };

  // ==================== DESENHO ARENA 2D & RAIO-X ====================

  function wheelColor(p) {
    if (p > 0.06) return '#10B981';
    if (p < -0.06) return '#FF5A1F';
    return '#64748B';
  }

  RoboStormSimulator.prototype._drawSingleRobotOnArena = function (ctx, r, isSelected, showTag) {
    if (!r.enabled) return;

    // 1. Directional sensor cones (US / ToF / OBS)
    for (var si = 0; si < r.sensors.length; si++) {
      var s = r.sensors[si];
      var spec = SENSORS_BY_ID[s.typeId] || SENSORS_LIST[0];
      if (spec.kind === 'dist' || spec.kind === 'prox') {
        var wp = this._sensorWorldPos(r, s);
        var distCm = spec.kind === 'dist' ? s.lastCm : Math.min(s.lastCm || 35, spec.triggerCm || 35);
        var rayPx = Math.min(230, distCm / 0.45);
        var spread = spec.coneRad || 0.14;
        ctx.save();
        ctx.translate(wp.x, wp.y);
        ctx.rotate(wp.rayTheta);
        ctx.fillStyle = spec.id === 'vl53l0x' ? 'rgba(168, 85, 247, 0.18)' : (spec.id === 'e18d80' ? 'rgba(245, 158, 11, 0.18)' : 'rgba(56, 189, 248, 0.14)');
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(rayPx, -rayPx * spread);
        ctx.lineTo(rayPx, rayPx * spread);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Chassis & Wheels according to driveId
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.theta);

    if (isSelected && showTag) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(-22, -24, 46, 48);
      ctx.setLineDash([]);
    }

    var lClr = wheelColor(r.leftPower);
    var rClr = wheelColor(r.rightPower);
    var wc = this._getEffectiveWheelCounts(r);

    ctx.fillStyle = lClr;
    if (wc.left >= 2) {
      ctx.fillRect(-16, -21, 13, 5.5);
      ctx.fillRect(3, -21, 13, 5.5);
    } else if (wc.left === 1) {
      ctx.fillRect(wc.frontAxle ? 1 : -16, -21, 16, 6);
    }

    ctx.fillStyle = rClr;
    if (wc.right >= 2) {
      ctx.fillRect(-16, 15.5, 13, 5.5);
      ctx.fillRect(3, 15.5, 13, 5.5);
    } else if (wc.right === 1) {
      ctx.fillRect(wc.frontAxle ? 1 : -16, 15, 16, 6);
    }

    if (wc.left < 2 || wc.right < 2) {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(wc.frontAxle ? -12 : 12, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#0F1C2E';
    ctx.strokeStyle = r.accentColor;
    ctx.lineWidth = 2;
    ctx.fillRect(-16, -15, 34, 30);
    ctx.strokeRect(-16, -15, 34, 30);

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(16, -18, 8, 36);

    ctx.fillStyle = r.idx === 0 ? '#FF5A1F' : '#FACC15';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-2, -6.5);
    ctx.lineTo(-2, 6.5);
    ctx.closePath();
    ctx.fill();

    if (showTag) {
      ctx.rotate(-r.theta);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.shortTag, 0, -26);
    }

    ctx.restore();

    // 3. Sensor markers at exact world coordinates
    for (var k = 0; k < r.sensors.length; k++) {
      var sen = r.sensors[k];
      var sSpec = SENSORS_BY_ID[sen.typeId] || SENSORS_LIST[0];
      var pos = this._sensorWorldPos(r, sen);

      if (Math.abs(sen.fwd - 22) > 4 || Math.abs(sen.lat) > 20) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
      }

      var activeLit = sSpec.kind === 'ir' ? (sen.lastAnalog < 500) : (sSpec.kind === 'dist' ? sen.lastCm <= 30 : (sSpec.kind === 'prox' ? sen.lastDigital === 0 : (sSpec.kind === 'gyro' ? Math.abs(sen.lastYawDeg || 0) >= 120 : sen.lastDigital === 1)));
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = activeLit ? sSpec.color : '#0f172a';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = activeLit ? '#ffffff' : sSpec.color;
      ctx.stroke();
    }
  };

  RoboStormSimulator.prototype._drawFrame = function () {
    var ctx = this.ctx;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var vw = this.viewW || ARENA_W;
    var targetW = Math.round(vw * dpr);
    var targetH = Math.round(ARENA_H * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    if (this.mundo) {
      var targetX = this.focoCamX !== null
        ? this.focoCamX
        : Math.max(this.robots[0].x, this.robots[1].enabled ? this.robots[1].x : 0);
      this.camX = Math.max(0, targetX - vw * 0.28);
      this.obstacles = this.mundo.obstaculosEntre(this.camX - 100, this.camX + vw + 150);
    } else {
      this.camX = 0;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.mundo) ctx.translate(-this.camX, 0);

    if (this.mundo) {
      this.mundo.desenhar(ctx, this.camX, this.camX + vw);
    } else {
      ctx.drawImage(this.arenaCanvas, 0, 0);
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    var gxStart = this.mundo ? Math.max(50, Math.floor(this.camX / 50) * 50) : 50;
    var gxEnd = this.mundo ? (this.camX + vw) : ARENA_W;
    for (var gx = gxStart; gx < gxEnd; gx += 50) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, ARENA_H);
      ctx.stroke();
    }
    for (var gy = 50; gy < ARENA_H; gy += 50) {
      ctx.beginPath();
      ctx.moveTo(this.camX, gy);
      ctx.lineTo(gxEnd, gy);
      ctx.stroke();
    }

    // Treino ao vivo no futebol/sumô: a partida da arena fica parada e não participa (cada robô do enxame
    // treina sozinho com a própria bola); o overlay que pede isso esconde bola, rivais e robôs da arena.
    var ocultarPartida = Boolean(this.jogo && this.overlayRenderer && this.overlayRenderer.ocultaPartida);
    for (var ri = 0; ri < this.robots.length; ri++) {
      var rb = this.robots[ri];
      if (ocultarPartida || !rb.enabled || rb.trail.length < 2) continue;
      ctx.strokeStyle = ri === 0 ? 'rgba(56, 189, 248, 0.42)' : 'rgba(251, 146, 60, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rb.trail[0].x, rb.trail[0].y);
      for (var t = 1; t < rb.trail.length; t++) {
        ctx.lineTo(rb.trail[t].x, rb.trail[t].y);
      }
      ctx.stroke();
    }

    for (var i = 0; i < this.obstacles.length; i++) {
      var ob = this.obstacles[i];
      var isWall = !ob.movable && (ob.w >= 40 || ob.h >= 40);
      ctx.save();
      ctx.translate(ob.x, ob.y);
      ctx.fillStyle = isWall ? '#334155' : (ob.label === 'Cone' ? '#F59E0B' : '#FF5A1F');
      ctx.strokeStyle = isWall ? '#94a3b8' : '#fff';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-ob.w / 2, -ob.h / 2, ob.w, ob.h);
      ctx.strokeRect(-ob.w / 2, -ob.h / 2, ob.w, ob.h);
      ctx.fillStyle = '#fff';
      ctx.font = '700 10.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isWall ? '' : (ob.label || 'OBS'), 0, 0);
      ctx.restore();
    }

    if (this.jogo && !this.mundo && !ocultarPartida) this._drawJogo(ctx);

    var both = this.robots[1].enabled || this.npcs.length > 0;
    if (!ocultarPartida) {
      this._drawSingleRobotOnArena(ctx, this.robots[0], this.selectedRobotIdx === 0, both);
      if (this.robots[1].enabled) {
        this._drawSingleRobotOnArena(ctx, this.robots[1], this.selectedRobotIdx === 1, true);
      }
    }

    if (this.overlayRenderer) {
      ctx.save();
      try {
        this.overlayRenderer(ctx, this);
      } finally {
        ctx.restore();
      }
    }

    ctx.restore();

    if (this.mundo) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var leadR = this.robots[this.selectedRobotIdx] || this.robots[0];
      var distPx = (leadR.inf && leadR.inf.dist) || 0;
      var maxPx = Math.max(distPx, (leadR.inf && leadR.inf.max) || 0);
      var nv = this.mundo.nivelEm(leadR.x || 0);
      var recPx = Math.max(distPx, this.recordeInf[this.preset] || 0);
      var fmtM = function (px) { return (px * 0.0045).toFixed(1).replace('.', ',') + ' m'; };
      var hudStr = '∞ ' + fmtM(distPx) + ' · NÍVEL ' + nv + ' · RECORDE ' + fmtM(recPx);
      ctx.font = '700 12px monospace';
      var hudW = Math.ceil(ctx.measureText(hudStr).width) + 20;
      ctx.fillStyle = 'rgba(8, 16, 28, 0.88)';
      ctx.fillRect(vw - hudW - 14, 12, hudW, 26);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(vw - hudW - 14, 12, hudW, 26);
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(hudStr, vw - 24, 25);

      if (leadR.morto && !this.overlayRenderer) {
        var mortStr = 'FIM: ' + leadR.morto.toUpperCase() + ' · ' + fmtM(distPx);
        ctx.font = '700 11px monospace';
        var mortW = Math.ceil(ctx.measureText(mortStr).width) + 18;
        var mx = vw - mortW - 14;
        var my = 42;
        ctx.fillStyle = 'rgba(8, 16, 28, 0.90)';
        ctx.fillRect(mx, my, mortW, 24);
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(mx, my, mortW, 24);
        ctx.fillStyle = '#FCA5A5';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(mortStr, vw - 23, my + 12);
      }
      ctx.restore();
    }

    this._drawXray();
  };

  // Suporte frontal exigido pelos IR de linha além da ponta do para-choque (fwd 24; 1 unidade ≈ 0,5 cm).
  function suporteFrontalInfo(sensors) {
    var f = 0, lo = Infinity, hi = -Infinity;
    (sensors || []).forEach(function (x) {
      if ((x.typeId === 'tcrt5000' || x.typeId === 'qtr1a') && (Number(x.fwd) || 0) > 24) {
        f = Math.max(f, Number(x.fwd) || 0);
        lo = Math.min(lo, Number(x.lat) || 0);
        hi = Math.max(hi, Number(x.lat) || 0);
      }
    });
    var cm = (f - 24) * 0.5;
    if (cm < 0.25) return null;
    return { fwd: f, lo: lo, hi: hi, cm: Math.round(cm * 2) / 2 };
  }

  RoboStormSimulator.prototype._drawXraySuporte = function (ctx, sensors, s) {
    var sup = suporteFrontalInfo(sensors);
    if (!sup) return;
    var yBase = XRAY_CY - 24 * s;
    var yBar = XRAY_CY - sup.fwd * s;
    var x0 = XRAY_CX + Math.max(-24, sup.lo - 5.5) * s;
    var x1 = XRAY_CX + Math.min(24, sup.hi + 5.5) * s;
    if (x1 - x0 < 6 * s) { var mid = (x0 + x1) / 2; x0 = mid - 3 * s; x1 = mid + 3 * s; }
    var hastes = [Math.max(x0 + 2 * s, XRAY_CX - 10 * s), Math.min(x1 - 2 * s, XRAY_CX + 10 * s)];
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.lineWidth = 2;
    hastes.forEach(function (hx) {
      ctx.beginPath(); ctx.moveTo(hx, yBase); ctx.lineTo(hx, yBar); ctx.stroke();
    });
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.3;
    ctx.fillRect(x0, yBar - 2 * s, x1 - x0, 4 * s);
    ctx.strokeRect(x0, yBar - 2 * s, x1 - x0, 4 * s);
    ctx.setLineDash([]);
    ctx.fillStyle = '#FBBF24';
    ctx.font = '700 8px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    // rótulo em duas linhas, do lado com mais espaço
    var l1 = 'SUPORTE', l2 = '+' + String(sup.cm).replace('.', ',') + ' cm';
    var larg = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width);
    var tx = x0 - 3;
    if (tx - larg < 2) { ctx.textAlign = 'left'; tx = x1 + 3; }
    if (ctx.textAlign === 'left' && tx + larg > XRAY_W - 2) { ctx.textAlign = 'right'; tx = XRAY_W - 2; }
    ctx.fillText(l1, tx, yBar - 5);
    ctx.fillText(l2, tx, yBar + 5);
    ctx.restore();
  };

  // ---------- Raio-X: vistas Frente · Lado · Iso ----------
  // Modelo em unidades do robô (as mesmas do Raio-X de cima): x = frente, y = direita, z = altura.
  var XU_POR_CM = 1 / 0.45;
  var XRAY_VISTAS = ['cima', 'frente', 'lado', 'iso'];
  // frontal: observador à frente do robô (a direita do robô fica à esquerda);
  // lateral esquerda: a frente do robô fica à direita.
  var PROJ_XRAY = {
    frente: function (x, y, z) { return [-y, -z]; },
    lado: function (x, y, z) { return [x, -z]; },
    iso: function (x, y, z) { return [(x - y) * 0.866, (x + y) * 0.5 - z]; }
  };
  function refsXrayDoPreset(preset) {
    if (preset === 'futebol') return [{ n: 'bola', h: ALTURA_BOLA, bola: true, cor: '#FB923C' }, { n: 'robô', h: ALTURA_NPC_FUTEBOL, cor: '#38BDF8' }];
    if (preset === 'sumo') return [{ n: 'rival', h: ALTURA_NPC_SUMO, cor: '#EF4444' }];
    if (preset === 'labirinto') return [{ n: 'parede', h: ALTURA_POR_ROTULO.Parede, cor: '#94a3b8' }];
    if (preset === 'slalom') return [{ n: 'cone', h: ALTURA_POR_ROTULO.Cone, cor: '#F59E0B' }];
    if (preset === 'resgate') return [{ n: 'obstáculo', h: ALTURA_POR_ROTULO.Obs, cor: '#FF5A1F' }];
    return [];
  }

  RoboStormSimulator.prototype.setXrayVista = function (v) {
    this.xrayVista = XRAY_VISTAS.indexOf(v) !== -1 ? v : 'cima';
    this.xrayHoverUid = null;
    this._drawXray();
    return this.xrayVista;
  };
  RoboStormSimulator.prototype.getXrayVista = function () { return this.xrayVista || 'cima'; };

  RoboStormSimulator.prototype._drawXrayOrto = function (ctx, r, vista) {
    var self = this;
    this._xrayOrtoAlvos = [];
    var wc = this._getEffectiveWheelCounts(r);
    var refs = refsXrayDoPreset(this.preset);
    var topo = 22;

    ctx.fillStyle = r.accentColor;
    ctx.font = '700 9.5px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(this.robots[1].enabled ? ('ROBÔ ' + (r.idx + 1)) : 'RAIO-X', 8, 14);

    // peças do robô (unidades do Raio-X; alturas convertidas de cm)
    var Z_CH0 = 1.5 * XU_POR_CM, Z_CH1 = 6.5 * XU_POR_CM;   // chassi de 1,5 a 6,5 cm do chão
    var Z_PC0 = 0.8 * XU_POR_CM, Z_PC1 = 3 * XU_POR_CM;     // para-choque
    var rodas = [];
    function addRoda(lat, fwd, hU) { rodas.push({ y: lat, x: fwd, r: hU / 2 }); }
    if (wc.left >= 2) { addRoda(-18, 9.5, 13); addRoda(-18, -9.5, 13); } else if (wc.left === 1) addRoda(-18, wc.frontAxle ? 9.5 : -9.5, 16);
    if (wc.right >= 2) { addRoda(18, 9.5, 13); addRoda(18, -9.5, 13); } else if (wc.right === 1) addRoda(18, wc.frontAxle ? 9.5 : -9.5, 16);
    var sens = r.sensors.map(function (s0) {
      var sp = SENSORS_BY_ID[s0.typeId] || SENSORS_LIST[0];
      var dist = sp.kind === 'dist' || sp.kind === 'prox';
      var hCm = dist ? alturaSensorCm(s0) : 0.6;
      return { s: s0, sp: sp, dist: dist, hCm: hCm, x: s0.fwd, y: s0.lat, z: hCm * XU_POR_CM };
    });

    function celula(v, ox, oy, W, H, titulo, comCena) {
      var P = PROJ_XRAY[v];
      var cena = comCena && (v === 'lado' || v === 'iso') && refs.length;
      var pts = [];
      [-18, 26].forEach(function (x) { [-22, 22].forEach(function (y) { [0, Math.max(Z_CH1, 12 * XU_POR_CM)].forEach(function (z) { pts.push(P(x, y, z)); }); }); });
      sens.forEach(function (q) { pts.push(P(q.x, q.y, q.z + 3)); });
      var xRef = 40;
      var refsPos = [];
      if (cena) {
        refs.forEach(function (rf) {
          var larg = rf.bola ? rf.h * XU_POR_CM : 18;
          refsPos.push({ rf: rf, x0: xRef, x1: xRef + larg });
          [-8, 8].forEach(function (yy) { pts.push(P(xRef, yy, 0), P(xRef + larg, yy, 0), P(xRef, yy, rf.h * XU_POR_CM), P(xRef + larg, yy, rf.h * XU_POR_CM)); });
          xRef += larg + 16;
        });
      }
      var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
      var minx = Math.min.apply(null, xs), maxx = Math.max.apply(null, xs), miny = Math.min.apply(null, ys), maxy = Math.max.apply(null, ys);
      var k = Math.min((W - 18) / (maxx - minx), (H - 26) / (maxy - miny), 5);
      var bx = ox + (W - (maxx - minx) * k) / 2 - minx * k;
      var by = oy + 14 + (H - 14 - (maxy - miny) * k) / 2 - miny * k;
      function T(x, y, z) { var p = P(x, y, z); return [bx + p[0] * k, by + p[1] * k]; }
      function poli(ps, stroke, fill, lw) {
        ctx.beginPath(); ctx.moveTo(ps[0][0], ps[0][1]);
        for (var i = 1; i < ps.length; i++) ctx.lineTo(ps[i][0], ps[i][1]);
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.3; ctx.stroke();
      }
      function caixa(x0, x1, y0, y1, z0, z1, stroke, fill) {
        var F = [
          [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]],
          [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
          [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
          [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]],
          [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
          [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]
        ];
        F.forEach(function (f) { poli(f.map(function (p) { return T(p[0], p[1], p[2]); }), stroke, fill); });
      }

      // título da vista
      ctx.fillStyle = '#7dd3fc'; ctx.font = '700 8px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(titulo, ox + 5, oy + 11);

      // chão
      {
        if (v === 'iso') {
          poli([T(-24, -26, 0), T(cena ? xRef : 30, -26, 0), T(cena ? xRef : 30, 26, 0), T(-24, 26, 0)], 'rgba(71, 85, 105, 0.7)', 'rgba(51, 65, 85, 0.12)', 1);
        } else {
          var gyc = T(0, 0, 0)[1];
          ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(ox + 3, gyc); ctx.lineTo(ox + W - 3, gyc); ctx.stroke();
          // marcas de altura (5, 10, 15, 20 cm)
          ctx.font = '600 7px monospace'; ctx.fillStyle = 'rgba(100, 116, 139, 0.9)';
          [5, 10, 15, 20].forEach(function (cm) {
            var yy = T(0, 0, cm * XU_POR_CM)[1];
            if (yy < oy + 14) return;
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
            ctx.beginPath(); ctx.moveTo(ox + 3, yy); ctx.lineTo(ox + W - 3, yy); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillText(cm + 'cm', ox + 3, yy - 2);
          });
        }
      }

      // rodas
      rodas.forEach(function (rd) {
        var cor = '#10B981';
        if (v === 'lado' || v === 'iso') {
          var ps = [];
          for (var a = 0; a < 20; a++) { var t = a / 20 * Math.PI * 2; ps.push(T(rd.x + rd.r * Math.cos(t), rd.y, rd.r + rd.r * Math.sin(t))); }
          poli(ps, cor, 'rgba(16, 185, 129, 0.12)');
        } else {
          caixa(rd.x - 0.1, rd.x + 0.1, rd.y - 3, rd.y + 3, 0, rd.r * 2, cor, 'rgba(16, 185, 129, 0.10)');
        }
      });
      // chassi e para-choque
      caixa(-16, 18, -15, 15, Z_CH0, Z_CH1, r.accentColor, 'rgba(15, 28, 46, 0.45)');
      caixa(18, 24, -18, 18, Z_PC0, Z_PC1, 'rgba(148, 163, 184, 0.55)', 'rgba(30, 41, 59, 0.45)');

      // suportes verticais dos sensores mais altos que o para-choque
      sens.forEach(function (q) {
        if (!q.dist || q.z <= Z_PC1 + 1) return;
        var zBase = (q.x <= 18 && Math.abs(q.y) <= 15) ? Z_CH1 : Z_PC1;
        if (q.z <= zBase) return;
        var a = T(q.x - 0.6, q.y, zBase), b = T(q.x - 0.6, q.y, q.z - 1.2);
        ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      });

      // objetos de referência e raios (lado / iso com cena)
      if (cena) {
        refsPos.forEach(function (rp) {
          var rf = rp.rf, hU = rf.h * XU_POR_CM;
          if (rf.bola) {
            var c = T((rp.x0 + rp.x1) / 2, 0, hU / 2);
            ctx.beginPath(); ctx.arc(c[0], c[1], hU / 2 * k * (v === 'iso' ? 0.9 : 1), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(251, 146, 60, 0.85)'; ctx.fill();
          } else {
            caixa(rp.x0, rp.x1, -8, 8, 0, hU, rf.cor, 'rgba(148, 163, 184, 0.10)');
          }
          var lb = T((rp.x0 + rp.x1) / 2, 0, 0);
          ctx.fillStyle = rf.cor; ctx.font = '700 7.5px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
          ctx.fillText(rf.n + ' ' + rf.h + 'cm', lb[0], lb[1] + (v === 'iso' ? 6 : 3));
        });
        sens.forEach(function (q) {
          if (!q.dist) return;
          var alvo = null;
          for (var i = 0; i < refsPos.length; i++) { if (q.hCm < refsPos[i].rf.h) { alvo = refsPos[i]; break; } }
          var x1 = alvo ? alvo.x0 : xRef;
          var a = T(q.x + 1.5, q.y, q.z), b = T(x1, q.y, q.z);
          ctx.strokeStyle = alvo ? '#22D3EE' : 'rgba(100, 116, 139, 0.8)';
          ctx.lineWidth = 1.3; ctx.setLineDash(alvo ? [] : [3, 3]);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
          if (alvo) { ctx.beginPath(); ctx.arc(b[0], b[1], 2.4, 0, Math.PI * 2); ctx.fillStyle = '#22D3EE'; ctx.fill(); }
        });
      }

      // sensores (o escolhido entre os sobrepostos é desenhado por último, por cima)
      var rotLado = [];
      sens.slice().sort(function (a, b) { return (a.s.uid === self._xrayAltSel ? 1 : 0) - (b.s.uid === self._xrayAltSel ? 1 : 0); }).forEach(function (q) {
        var ativo = self.xrayHoverUid === q.s.uid || (self._xrayAltDrag && self._xrayAltDrag.uid === q.s.uid);
        var corTipo = q.sp.color || (q.dist ? '#22D3EE' : '#0EA5E9');
        // aceso: mesma regra da vista de cima (IR vendo linha, distância ≤ 30 cm, digital em 1)
        var aceso = q.sp.kind === 'ir' ? (q.s.lastAnalog < 500) : (q.sp.kind === 'dist' ? q.s.lastCm <= 30 : (q.sp.kind === 'prox' ? q.s.lastDigital === 0 : (q.sp.kind === 'gyro' ? Math.abs(q.s.lastYawDeg || 0) >= 120 : q.s.lastDigital === 1)));
        var cor = ativo ? '#ffffff' : (aceso ? '#ffffff' : (q.dist ? '#22D3EE' : corTipo));
        var fundo = aceso ? corTipo : '#07111e';
        var c = T(q.x, q.y, q.z);
        if (aceso) {
          ctx.beginPath(); ctx.arc(c[0], c[1], Math.max(6, (q.dist ? 4.5 : 2.6) * k), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.25)'; ctx.fill();
        }
        if (!q.dist) {
          ctx.beginPath(); ctx.arc(c[0], c[1], Math.max(2, 1.6 * k), 0, Math.PI * 2);
          ctx.fillStyle = fundo; ctx.fill(); ctx.strokeStyle = cor; ctx.lineWidth = 1.3; ctx.stroke();
          return;
        }
        if (v === 'frente') {
          [-2.2, 2.2].forEach(function (d) {
            var e = T(q.x, q.y + d, q.z);
            ctx.beginPath(); ctx.arc(e[0], e[1], Math.max(2.2, 1.7 * k), 0, Math.PI * 2);
            ctx.fillStyle = fundo; ctx.fill(); ctx.strokeStyle = cor; ctx.lineWidth = 1.4; ctx.stroke();
          });
        } else {
          caixa(q.x - 1.2, q.x + 1.2, q.y - 4.5, q.y + 4.5, q.z - 2, q.z + 2, cor, fundo);
        }
        if (v === 'lado' || v === 'frente') {
          self._xrayOrtoAlvos.push({ uid: q.s.uid, x: c[0], y: c[1], pxPorCm: k * XU_POR_CM, yChao: T(0, 0, 0)[1] });
          if (v === 'lado') {
            var hh = Math.round(q.hCm), g = null;
            if (self._xrayAltSel === q.s.uid) ativo = true;
            for (var gi = 0; gi < rotLado.length; gi++) if (rotLado[gi].h === hh) g = rotLado[gi];
            if (!g) { g = { h: hh, pins: [], x: c[0], y: c[1], ativo: false }; rotLado.push(g); }
            g.pins.push(q.s.pin); g.x = Math.min(g.x, c[0]); g.ativo = g.ativo || ativo;
          }
        }
      });
      if (rotLado.length) {
        // de cima para baixo, cada rótulo pelo menos 9 px abaixo do anterior
        rotLado.sort(function (a, b) { return a.y - b.y; });
        var yAnt = -1e9;
        ctx.font = '700 7.5px monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
        rotLado.forEach(function (g) {
          var yy = Math.max(g.y, yAnt + 9); yAnt = yy;
          ctx.fillStyle = g.ativo ? '#ffffff' : '#a5f3fc';
          ctx.fillText(g.pins.join(' ') + ' ' + g.h + 'cm', g.x - 6, yy);
        });
      }
      if (v === 'frente') {
        // legenda das alturas (agrupadas)
        var grupos = {};
        sens.forEach(function (q) { if (q.dist) { var hh = Math.round(q.hCm); (grupos[hh] = grupos[hh] || []).push(q.s.pin); } });
        ctx.font = '700 7.5px monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#a5f3fc';
        Object.keys(grupos).map(Number).sort(function (a, b) { return b - a; }).forEach(function (hh, i) {
          ctx.fillText(grupos[hh].join(' ') + ' · ' + hh + 'cm', ox + W - 5, oy + 11 + (i + 1) * 9);
        });
      }
    }

    var W = XRAY_W, H = XRAY_H - topo - 4;
    var nomes = { frente: 'VISTA FRONTAL', lado: 'VISTA LATERAL ESQ.', iso: 'ISOMÉTRICA' };
    celula(vista, 0, topo, W, H, nomes[vista] || '', true);
    // treino ao vivo: deixa claro que são os sensores do robô do treino (líder/campeão), não os do simulador
    var pv = this.xrayPrevia;
    if (pv && pv.titulo) {
      ctx.font = '700 8.5px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = (Math.floor(Date.now() / 500) % 2) ? '#34D399' : '#6EE7B7';
      ctx.fillText('● ' + pv.titulo, 8, XRAY_H - 8);
    }
  };

  RoboStormSimulator.prototype._drawXray = function () {
    if (!this.xrayCtx || !this.xrayCanvas) return;
    var ctx = this.xrayCtx;
    var rBase = this.robots[this.selectedRobotIdx];
    var previa = this.xrayPrevia;
    var r = rBase;
    if (previa) { r = Object.create(rBase); r.sensors = previa.depois; }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var targetW = Math.round(XRAY_W * dpr);
    var targetH = Math.round(XRAY_H * dpr);
    if (this.xrayCanvas.width !== targetW || this.xrayCanvas.height !== targetH) {
      this.xrayCanvas.width = targetW;
      this.xrayCanvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#07111e';
    ctx.fillRect(0, 0, XRAY_W, XRAY_H);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (var gx = 16; gx < XRAY_W; gx += 16) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, XRAY_H); ctx.stroke();
    }
    for (var gy = 16; gy < XRAY_H; gy += 16) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(XRAY_W, gy); ctx.stroke();
    }

    if (this.xrayVista && this.xrayVista !== 'cima') {
      this._drawXrayOrto(ctx, r, this.xrayVista);
      ctx.restore();
      return;
    }
    this._xrayOrtoAlvos = [];

    var drive = DRIVES_BY_ID[r.driveId] || DRIVES_LIST[0];
    var pivotY = XRAY_CY - drive.axleFwd * XRAY_SCALE;

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(XRAY_CX, 22);
    ctx.lineTo(XRAY_CX, XRAY_H - 18);
    ctx.moveTo(16, pivotY);
    ctx.lineTo(XRAY_W - 16, pivotY);
    ctx.stroke();
    ctx.setLineDash([]);

    var wcXray = this._getEffectiveWheelCounts(r);
    var totalWheels = wcXray.left + wcXray.right;
    var footerLabel = (wcXray.left !== wcXray.right || totalWheels === 1 || totalWheels === 3)
      ? (totalWheels + (totalWheels === 1 ? ' MOTOR (' : ' MOTORES (') + wcXray.left + 'E + ' + wcXray.right + 'D)')
      : drive.nome.toUpperCase();

    ctx.fillStyle = r.accentColor;
    ctx.font = '700 9.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(this.robots[1].enabled ? ('ROBÔ ' + (r.idx + 1)) : 'RAIO-X', 8, 14);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
    ctx.textAlign = 'center';
    var temComp = Boolean(this.xrayPrevia || (this.xrayComparacao && this.xrayComparacao[r.idx]));
    ctx.fillText('▲ FRENTE', XRAY_CX, temComp ? 49 : 14); // com antes × depois, a legenda ocupa o topo
    ctx.fillText('▼ TRÁS (' + footerLabel + ')', XRAY_CX, XRAY_H - 7);

    var s = XRAY_SCALE;

    function drawXrayWheel(latCenter, fwdCenter, hUnits, power, label) {
      var ww = 22;
      var wh = hUnits * s;
      var wx = XRAY_CX + latCenter * s - ww / 2;
      var wy = XRAY_CY - fwdCenter * s - wh / 2;
      var clr = wheelColor(power);
      ctx.fillStyle = 'rgba(15, 28, 46, 0.88)';
      ctx.strokeStyle = clr;
      ctx.lineWidth = 2;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeRect(wx, wy, ww, wh);

      ctx.fillStyle = clr;
      ctx.font = '700 8.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var arrow = power > 0.06 ? '▲' : (power < -0.06 ? '▼' : '·');
      ctx.fillText(arrow, wx + ww / 2, wy + wh / 2 - 6);
      ctx.fillText(label, wx + ww / 2, wy + wh / 2 + 6);
    }

    var pL = Math.round(r.leftPower * 100) + '%';
    var pR = Math.round(r.rightPower * 100) + '%';

    if (wcXray.left >= 2) {
      drawXrayWheel(-18, 9.5, 13, r.leftPower, pL);
      drawXrayWheel(-18, -9.5, 13, r.leftPower, pL);
    } else if (wcXray.left === 1) {
      drawXrayWheel(-18, wcXray.frontAxle ? 9.5 : -9.5, 16, r.leftPower, pL);
    }

    if (wcXray.right >= 2) {
      drawXrayWheel(18, 9.5, 13, r.rightPower, pR);
      drawXrayWheel(18, -9.5, 13, r.rightPower, pR);
    } else if (wcXray.right === 1) {
      drawXrayWheel(18, wcXray.frontAxle ? 9.5 : -9.5, 16, r.rightPower, pR);
    }

    if (wcXray.left < 2 || wcXray.right < 2) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(XRAY_CX, wcXray.frontAxle ? (XRAY_CY + 12 * s) : (XRAY_CY - 12 * s), 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Chassis
    var bodyX = XRAY_CX - 15 * s;
    var bodyY = XRAY_CY - 18 * s;
    var bodyW = 30 * s;
    var bodyH = 34 * s;
    ctx.fillStyle = 'rgba(15, 28, 46, 0.55)';
    ctx.strokeStyle = r.accentColor;
    ctx.lineWidth = 1.6;
    ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
    ctx.strokeRect(bodyX, bodyY, bodyW, bodyH);

    // Front bumper bar
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.fillRect(XRAY_CX - 18 * s, XRAY_CY - 24 * s, 36 * s, 6 * s);
    ctx.strokeRect(XRAY_CX - 18 * s, XRAY_CY - 24 * s, 36 * s, 6 * s);

    // Suporte frontal: peça extra quando a barra de IR passa da ponta do para-choque (fwd 24)
    this._drawXraySuporte(ctx, r.sensors, s);

    // Battery & MCU blocks inside chassis
    var bat = BATTERIES_BY_ID[r.batteryId] || BATTERIES_LIST[1];
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.lineWidth = 1;
    ctx.fillRect(XRAY_CX - 32, XRAY_CY + 16, 64, 24);
    ctx.strokeRect(XRAY_CX - 32, XRAY_CY + 16, 64, 24);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '700 8px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bat.mah + 'mAh ' + r.energy.chargePct + '%', XRAY_CX, XRAY_CY + 28);

    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(XRAY_CX - 30, XRAY_CY - 26, 60, 38);
    ctx.strokeRect(XRAY_CX - 30, XRAY_CY - 26, 60, 38);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 8.5px monospace';
    ctx.fillText('ARDUINO', XRAY_CX, XRAY_CY - 13);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '600 8px monospace';
    ctx.fillText(r.energy.totalMa + ' mA', XRAY_CX, XRAY_CY - 1);

    var comp = previa ? { sensors: previa.antes, rotulo: previa.rotulo } : (this.xrayComparacao && this.xrayComparacao[rBase.idx]);
    var self = this;
    var novosPinos = {};
    if (comp) {
      var porPinoDepois = {};
      r.sensors.forEach(function (x) { porPinoDepois[x.pin] = x; });
      var porPinoAntes = {};
      var movidos = 0;
      var removidos = 0;
      comp.sensors.forEach(function (a) {
        porPinoAntes[a.pin] = a;
        var d = porPinoDepois[a.pin];
        var pa = self._xrayToPoint(a.fwd, a.lat);
        var mudou = !d || Math.abs((d.fwd || 0) - (a.fwd || 0)) > 0.6 || Math.abs((d.lat || 0) - (a.lat || 0)) > 0.6 ||
          Math.abs((d.angleDeg || 0) - (a.angleDeg || 0)) > 1.5;
        if (!mudou) return;
        var cor = d ? '#FBBF24' : '#F87171';
        if (d) movidos++; else removidos++;
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = cor;
        ctx.fillStyle = 'rgba(7, 17, 30, 0.6)';
        ctx.beginPath();
        ctx.arc(pa.x, pa.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        if (d) {
          var pd = self._xrayToPoint(d.fwd, d.lat);
          var dx = pd.x - pa.x;
          var dy = pd.y - pa.y;
          var dist = Math.hypot(dx, dy);
          if (dist > 14) {
            var ux = dx / dist;
            var uy = dy / dist;
            var x1 = pa.x + ux * 12;
            var y1 = pa.y + uy * 12;
            var x2 = pd.x - ux * 15;
            var y2 = pd.y - uy * 15;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(x2 - ux * 6 - uy * 3.5, y2 - uy * 6 + ux * 3.5);
            ctx.lineTo(x2 - ux * 6 + uy * 3.5, y2 - uy * 6 - ux * 3.5);
            ctx.closePath();
            ctx.fillStyle = cor;
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(pa.x - 5, pa.y - 5); ctx.lineTo(pa.x + 5, pa.y + 5);
          ctx.moveTo(pa.x + 5, pa.y - 5); ctx.lineTo(pa.x - 5, pa.y + 5);
          ctx.stroke();
        }
        ctx.fillStyle = cor;
        ctx.font = '700 7.5px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(a.pin, pa.x, pa.y + 12);
        ctx.restore();
      });
      var novos = 0;
      r.sensors.forEach(function (x) { if (!porPinoAntes[x.pin]) { novosPinos[x.pin] = true; novos++; } });
      // Legenda (canto superior direito)
      var resumo = [];
      if (novos) resumo.push('+' + novos + ' novo' + (novos > 1 ? 's' : ''));
      if (removidos) resumo.push('−' + removidos + ' removido' + (removidos > 1 ? 's' : ''));
      if (movidos) resumo.push(movidos + ' movido' + (movidos > 1 ? 's' : ''));
      var supAnt = suporteFrontalInfo(comp.sensors), supDep = suporteFrontalInfo(r.sensors);
      var cmA = supAnt ? supAnt.cm : 0, cmD = supDep ? supDep.cm : 0;
      if (cmA !== cmD) resumo.push(cmD ? ((cmA ? 'suporte ' : '+suporte ') + String(cmD).replace('.', ',') + 'cm') : '−suporte');
      ctx.save();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '700 8.5px monospace';
      ctx.fillStyle = '#FBBF24';
      ctx.fillText('ANTES (' + String(comp.rotulo).toUpperCase() + ') ┄ → DEPOIS', XRAY_W - 8, 14);
      ctx.font = '600 8px monospace';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.fillText(comp.sensors.length + '→' + r.sensors.length + ' sensores' + (resumo.length ? ' · ' + resumo.join(' · ') : ' · sem mudança'), XRAY_W - 8, 25);
      if (previa && previa.titulo) {
        ctx.font = '700 8.5px monospace';
        ctx.fillStyle = (Math.floor(Date.now() / 500) % 2) ? '#34D399' : '#6EE7B7';
        ctx.fillText('● ' + previa.titulo, XRAY_W - 8, 37);
      }
      ctx.restore();
    }

    if (r.sensors.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Nenhum sensor conectado', XRAY_CX, XRAY_CY + 60);
      ctx.restore();
      return;
    }

    // Wires
    for (var i = 0; i < r.sensors.length; i++) {
      var sen = r.sensors[i];
      var spec = SENSORS_BY_ID[sen.typeId] || SENSORS_LIST[0];
      var pt = this._xrayToPoint(sen.fwd, sen.lat);
      var isHot = this.xrayDragUid === sen.uid || this.xrayHoverUid === sen.uid;

      ctx.strokeStyle = isHot ? 'rgba(255, 90, 31, 0.9)' : 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = isHot ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(XRAY_CX, XRAY_CY - 12);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();

      // Directional arrow / laser ray on X-ray for US/ToF/OBS
      if (spec.hasAngle) {
        var angRad = -Math.PI / 2 + ((sen.angleDeg || 0) * Math.PI) / 180;
        ctx.save();
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = spec.id === 'vl53l0x' ? 1.4 : 1.7;
        if (spec.id === 'vl53l0x') ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + Math.cos(angRad) * (spec.id === 'vl53l0x' ? 28 : 22), pt.y + Math.sin(angRad) * (spec.id === 'vl53l0x' ? 28 : 22));
        ctx.stroke();
        ctx.restore();
      }
    }

    // Sensor handles (distinct hardware silhouettes per sensor type)
    for (var j = 0; j < r.sensors.length; j++) {
      var sItem = r.sensors[j];
      var sSpec = SENSORS_BY_ID[sItem.typeId] || SENSORS_LIST[0];
      var sPt = this._xrayToPoint(sItem.fwd, sItem.lat);
      var sHot = this.xrayDragUid === sItem.uid || this.xrayHoverUid === sItem.uid;
      var active = sSpec.kind === 'ir' ? (sItem.lastAnalog < 500) : (sSpec.kind === 'dist' ? sItem.lastCm <= 30 : (sSpec.kind === 'prox' ? sItem.lastDigital === 0 : (sSpec.kind === 'gyro' ? Math.abs(sItem.lastYawDeg || 0) >= 120 : sItem.lastDigital === 1)));
      var rad = sHot ? 14 : 12;
      var fillCor = active ? sSpec.color : '#0f1c2e';
      var strokeCor = sHot ? '#FF5A1F' : (active ? '#ffffff' : sSpec.color);
      var rot = sSpec.hasAngle ? ((sItem.angleDeg || 0) * Math.PI) / 180 : 0;

      ctx.save();
      ctx.translate(sPt.x, sPt.y);
      if (active) {
        ctx.beginPath();
        ctx.arc(0, 0, rad + 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fill();
      }
      ctx.lineWidth = sHot ? 2.4 : 1.7;
      ctx.fillStyle = fillCor;
      ctx.strokeStyle = strokeCor;

      if (sSpec.id === 'hcsr04') {
        ctx.save();
        ctx.rotate(rot);
        ctx.fillRect(-15, -7, 30, 14);
        ctx.strokeRect(-15, -7, 30, 14);
        // Two metallic ultrasonic transducer eyes on the front (-y)
        ctx.fillStyle = '#09111d';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        [-8, 8].forEach(function (ex) {
          ctx.beginPath();
          ctx.arc(ex, -8, 4.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      } else if (sSpec.id === 'vl53l0x') {
        ctx.save();
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-13, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#E879F9';
        ctx.beginPath();
        ctx.arc(0, -7, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (sSpec.id === 'e18d80') {
        ctx.save();
        ctx.rotate(rot);
        ctx.fillRect(-6, -11, 12, 22);
        ctx.strokeRect(-6, -11, 12, 22);
        ctx.fillStyle = active ? '#FEF08A' : '#F59E0B';
        ctx.fillRect(-5, -13, 10, 4);
        ctx.restore();
      } else if (sSpec.id === 'bumper') {
        ctx.fillRect(-10, -5, 20, 11);
        ctx.strokeRect(-10, -5, 20, 11);
        ctx.strokeStyle = '#6EE7B7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, -7);
        ctx.lineTo(11, -12);
        ctx.stroke();
      } else if (sSpec.id === 'qtr1a') {
        ctx.fillRect(-10, -10, 20, 20);
        ctx.strokeRect(-10, -10, 20, 20);
        ctx.fillStyle = '#7DD3FC';
        ctx.fillRect(-5, -8, 3.5, 3.5);
        ctx.fillRect(1.5, -8, 3.5, 3.5);
      } else if (sSpec.id === 'mpu6050') {
        ctx.fillRect(-11, -11, 22, 22);
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.strokeStyle = active ? '#FEF08A' : '#FACC15';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 7, -Math.PI * 0.8, Math.PI * 0.35);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Twin IR emitter/receiver diodes at top
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(-3.5, -9, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#07111e';
        ctx.beginPath();
        ctx.arc(3.5, -9, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Upright pin + short type label
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 8.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sItem.pin, 0, -2.5);
      ctx.font = '600 7px monospace';
      ctx.fillStyle = active ? '#ffffff' : '#cbd5e1';
      ctx.fillText(sSpec.curto, 0, 5.5);
      if (novosPinos[sItem.pin]) {
        ctx.beginPath();
        ctx.arc(rad - 1, -rad + 1, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#34D399';
        ctx.fill();
        ctx.fillStyle = '#07111e';
        ctx.font = '800 9px monospace';
        ctx.fillText('+', rad - 1, -rad + 1.5);
      }
      ctx.restore();
    }

    ctx.restore();
  };

  // ==================== 4. GERADOR DE ESQUEMA DE LIGAÇÃO (NANO / ESP32) ====================

  var SCHEMATIC_BOARDS = {
    nano: { id: 'nano', nome: 'Arduino Nano (5V)', curto: 'ARDUINO NANO', logicV: '5V', maxPinMa: 40, accent: '#38BDF8' },
    esp32: { id: 'esp32', nome: 'ESP32 DevKit v1 (3.3V)', curto: 'ESP32 DEVKIT', logicV: '3.3V', maxPinMa: 20, accent: '#A78BFA' }
  };

  var SCHEMATIC_DRIVERS = {
    l298n: { id: 'l298n', nome: 'Com Ponte H (L298N / Mini L298N)', curto: 'PONTE H L298N' },
    afmotor: { id: 'afmotor', nome: 'Shield L293D (AFMotor)', curto: 'SHIELD L293D' },
    none: { id: 'none', nome: 'Sem Ponte H (MOSFET + Diodo / Servo)', curto: 'SEM PONTE H' }
  };

  var ESP32_PIN_MAP = {
    A0: 'GPIO32', A1: 'GPIO33', A2: 'GPIO34', A3: 'GPIO35',
    A4: 'GPIO36', A5: 'GPIO39', A6: 'GPIO25', A7: 'GPIO26',
    D2: 'GPIO4',  D3: 'GPIO16', D4: 'GPIO17', D5: 'GPIO27',
    D6: 'GPIO14', D7: 'GPIO18', D8: 'GPIO19', D9: 'GPIO12',
    D10: 'GPIO13', D11: 'GPIO21', D12: 'GPIO22', D13: 'GPIO23'
  };

  function mapPinForBoard(pinLabel, boardId) {
    var norm = normalizePinLabel(pinLabel, true) || String(pinLabel || 'A0').toUpperCase();
    if (norm === 'I2C') return boardId === 'esp32' ? 'GPIO21/22' : 'A4/A5 (I2C)';
    if (boardId === 'esp32') {
      return ESP32_PIN_MAP[norm] || 'GPIO4';
    }
    return norm;
  }

  function escSvg(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function generateWiringDiagram(opts) {
    opts = opts || {};
    var board = SCHEMATIC_BOARDS[opts.boardId] || SCHEMATIC_BOARDS.nano;
    var driver = SCHEMATIC_DRIVERS[opts.driverId] || SCHEMATIC_DRIVERS.l298n;
    var hw = opts.hwConfig || {};
    var energy = opts.energy || {};
    var meta = opts.codeMeta || {};

    var driveSpec = DRIVES_BY_ID[hw.driveId] || DRIVES_LIST[0];
    var motorSpec = MOTORS_BY_ID[hw.motorId] || MOTORS_LIST[0];
    var batSpec = BATTERIES_BY_ID[hw.batteryId] || BATTERIES_LIST[1];
    var sensors = Array.isArray(hw.sensors) ? hw.sensors : [];
    var mLay = meta && meta.detectedMotorLayout;
    var useExactLayout = !hw.driveCustomized && mLay && mLay.total > 0 && !(driveSpec.motorCount === 4 && mLay.leftCount === 1 && mLay.rightCount === 1);
    var lCnt = useExactLayout ? clamp(mLay.leftCount, 0, 2) : (driveSpec.motorCount === 4 ? 2 : 1);
    var rCnt = useExactLayout ? clamp(mLay.rightCount, 0, 2) : (driveSpec.motorCount === 4 ? 2 : 1);
    var is4wd = lCnt >= 2 && rCnt >= 2;
    var driveHeaderLabel = (lCnt !== rCnt || (lCnt + rCnt) === 1 || (lCnt + rCnt) === 3)
      ? ((lCnt + rCnt) + ((lCnt + rCnt) === 1 ? ' Motor (' : ' Motores (') + lCnt + 'E + ' + rCnt + 'D)')
      : driveSpec.nome;

    var warnings = [];
    if (driver.id === 'none') {
      warnings.push(
        'Atenção elétrica: pinos do ' + board.nome + ' suportam no máximo ' + board.maxPinMa +
        ' mA e não suportam força contra-eletromotriz. Nunca ligue motor DC direto no pino: use MOSFET N-Channel (IRLZ44N) + diodo flyback (1N5819) em 1 sentido (sem ré), Ponte H para frente/ré, ou Servo com 5V externo.'
      );
    }
    if (board.id === 'esp32' && driver.id === 'afmotor') {
      warnings.push(
        'Incompatibilidade física: a Shield L293D (AFMotor) segue o formato e lógica 5V do Arduino Uno. No ESP32, prefira Ponte H L298N / TB6612FNG com lógica 3.3V.'
      );
    }
    var foraEstoque = [];
    sensors.forEach(function (sx) {
      var sp = SENSORS_BY_ID[sx.typeId];
      if (sp && sp.estoque === false && foraEstoque.indexOf(sp.nome) < 0) foraEstoque.push(sp.nome);
    });
    if (foraEstoque.length) {
      warnings.push(
        'Fora do estoque da equipe: ' + foraEstoque.join(', ') + ' (o código pede; antes de montar, consulte a compra). Dá para trocar por TCRT5000 (chão) ou HC-SR04 (distância).'
      );
    }
    if (board.id === 'esp32') {
      warnings.push(
        'Lógica 3.3V no ESP32: alimente sensores IR em 3V3 quando possível. Para HC-SR04 (5V), use divisor resistivo (1kΩ + 2kΩ) no pino ECHO antes do GPIO.'
      );
    }

    var pinListMotor = [];
    if (driver.id === 'l298n') {
      pinListMotor = [
        { sig: 'IN1 (E+)', pin: mapPinForBoard('D5', board.id) },
        { sig: 'IN2 (E-)', pin: mapPinForBoard('D6', board.id) },
        { sig: 'IN3 (D+)', pin: mapPinForBoard('D9', board.id) },
        { sig: 'IN4 (D-)', pin: mapPinForBoard('D10', board.id) }
      ];
      if (meta && meta.hasExtraHBridge) {
        pinListMotor.push({ sig: 'IN5–IN8 (4WD)', pin: board.id === 'nano' ? 'D2–D4,D7' : 'GPIO4,16..18' });
      }
    } else if (driver.id === 'afmotor') {
      pinListMotor = [
        { sig: is4wd ? 'M1,M2 / M3,M4' : 'M1 / M3', pin: board.id === 'nano' ? 'D11,D3,D5,D6' : 'SPI+PWM' },
        { sig: 'LATCH 74HC', pin: board.id === 'nano' ? 'D4,D7,D8,D12' : '5V Shift' }
      ];
    } else {
      pinListMotor = [
        { sig: 'GATE E (PWM)', pin: mapPinForBoard('D5', board.id) },
        { sig: 'GATE D (PWM)', pin: mapPinForBoard('D9', board.id) }
      ];
    }

    var rowCount = Math.max(sensors.length, 3);
    var svgH = Math.max(330, 128 + rowCount * 46);
    var mcuX = 250, mcuW = 168, mcuY = 64, mcuH = svgH - 86;
    var batX = 18, batY = 64, batW = 178, batH = 82;
    var drvX = 18, drvY = 166, drvW = 178, drvH = Math.max(134, svgH - 188);
    var senX = 474, senW = 188;

    var parts = [];
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 ' + svgH + '" role="img" aria-label="Esquema de ligação ' + escSvg(board.nome) + ' ' + escSvg(driver.nome) + '">');
    parts.push('<defs><pattern id="schGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" stroke-width="0.7"/></pattern></defs>');
    parts.push('<rect width="680" height="' + svgH + '" fill="#07111e"/>');
    parts.push('<rect width="680" height="' + svgH + '" fill="url(#schGrid)"/>');

    // Header
    var loadTxt = energy && energy.totalMa ? (' · Carga est.: ' + energy.totalMa + ' mA') : '';
    parts.push('<rect x="12" y="10" width="656" height="38" rx="4" fill="#0f1c2e" stroke="#1e293b"/>');
    parts.push('<text x="24" y="27" fill="#f8fafc" font-family="monospace" font-size="11.5" font-weight="700">' + escSvg(board.nome) + ' + ' + escSvg(driver.nome) + '</text>');
    parts.push('<text x="24" y="41" fill="#94a3b8" font-family="monospace" font-size="9.5">' + escSvg(driveHeaderLabel) + ' · ' + escSvg(motorSpec.nome.split('(')[0].trim()) + ' · ' + sensors.length + ' sensor(es)' + escSvg(loadTxt) + '</text>');

    // Battery box
    parts.push('<rect x="' + batX + '" y="' + batY + '" width="' + batW + '" height="' + batH + '" rx="4" fill="#0d1a2c" stroke="#10b981" stroke-width="1.4"/>');
    parts.push('<text x="' + (batX + 10) + '" y="' + (batY + 18) + '" fill="#34d399" font-family="monospace" font-size="10" font-weight="700">BATERIA</text>');
    parts.push('<text x="' + (batX + 10) + '" y="' + (batY + 34) + '" fill="#e2e8f0" font-family="monospace" font-size="9.5">' + escSvg(batSpec.nome) + '</text>');
    parts.push('<text x="' + (batX + 10) + '" y="' + (batY + 50) + '" fill="#94a3b8" font-family="monospace" font-size="9">' + batSpec.volts + 'V · ' + batSpec.mah + ' mAh</text>');
    parts.push('<circle cx="' + (batX + batW) + '" cy="' + (batY + 26) + '" r="3.5" fill="#ef4444"/><text x="' + (batX + batW - 22) + '" y="' + (batY + 29) + '" fill="#fca5a5" font-family="monospace" font-size="8.5">V+</text>');
    parts.push('<circle cx="' + (batX + batW) + '" cy="' + (batY + 56) + '" r="3.5" fill="#94a3b8"/><text x="' + (batX + batW - 28) + '" y="' + (batY + 59) + '" fill="#cbd5e1" font-family="monospace" font-size="8.5">GND</text>');

    // Driver + Motors box
    var drvColor = driver.id === 'none' ? '#f59e0b' : '#ff5a1f';
    parts.push('<rect x="' + drvX + '" y="' + drvY + '" width="' + drvW + '" height="' + drvH + '" rx="4" fill="#0d1a2c" stroke="' + drvColor + '" stroke-width="1.4"/>');
    parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 18) + '" fill="' + drvColor + '" font-family="monospace" font-size="10" font-weight="700">' + escSvg(driver.curto) + '</text>');
    if (driver.id === 'l298n') {
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 34) + '" fill="#cbd5e1" font-family="monospace" font-size="9">VMS ← Bat V+ · GND comum</text>');
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 48) + '" fill="#cbd5e1" font-family="monospace" font-size="9">5V Out → VIN (' + board.logicV + ' reg.)</text>');
    } else if (driver.id === 'afmotor') {
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 34) + '" fill="#cbd5e1" font-family="monospace" font-size="9">EXT_PWR ← Bat V+ / GND</text>');
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 48) + '" fill="#cbd5e1" font-family="monospace" font-size="9">Jumper PWR define alimentação</text>');
    } else {
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 34) + '" fill="#fde68a" font-family="monospace" font-size="9">2× IRLZ44N + 1N5819 (1 sent.)</text>');
      parts.push('<text x="' + (drvX + 10) + '" y="' + (drvY + 48) + '" fill="#94a3b8" font-family="monospace" font-size="9">R gate 220Ω + Pull-down 10kΩ</text>');
    }

    // Motors sub-blocks inside Driver area
    var chLeft = mLay && Array.isArray(mLay.afMotors)
      ? mLay.afMotors.filter(function (m) { return m.side === 'left'; }).map(function (m) { return 'M' + m.ch; }).join(',')
      : '';
    var chRight = mLay && Array.isArray(mLay.afMotors)
      ? mLay.afMotors.filter(function (m) { return m.side === 'right'; }).map(function (m) { return 'M' + m.ch; }).join(',')
      : '';
    var motLabelE = (lCnt === 0 ? 'Motor E: nenhum' : (lCnt >= 2 ? '2× Motor E' : '1× Motor E')) + (driver.id === 'afmotor' && lCnt > 0 ? (' [' + (chLeft || (lCnt >= 2 ? 'M1,M2' : 'M1')) + ']') : '');
    var motLabelD = (rCnt === 0 ? 'Motor D: nenhum' : (rCnt >= 2 ? '2× Motor D' : '1× Motor D')) + (driver.id === 'afmotor' && rCnt > 0 ? (' [' + (chRight || (rCnt >= 2 ? 'M3,M4' : 'M3')) + ']') : '');
    parts.push('<rect x="' + (drvX + 10) + '" y="' + (drvY + 64) + '" width="' + (drvW - 20) + '" height="26" rx="3" fill="#07111e" stroke="#334155"/>');
    parts.push('<text x="' + (drvX + 18) + '" y="' + (drvY + 80) + '" fill="#38bdf8" font-family="monospace" font-size="9.5" font-weight="700">' + escSvg(motLabelE) + '</text>');
    parts.push('<rect x="' + (drvX + 10) + '" y="' + (drvY + 96) + '" width="' + (drvW - 20) + '" height="26" rx="3" fill="#07111e" stroke="#334155"/>');
    parts.push('<text x="' + (drvX + 18) + '" y="' + (drvY + 112) + '" fill="#38bdf8" font-family="monospace" font-size="9.5" font-weight="700">' + escSvg(motLabelD) + '</text>');

    // Power wires Battery -> MCU & Driver
    var pwrVInY = mcuY + 42;
    var pwrGndY = mcuY + 62;
    parts.push('<path d="M ' + (batX + batW) + ' ' + (batY + 26) + ' H 222 V ' + pwrVInY + ' H ' + mcuX + '" fill="none" stroke="#ef4444" stroke-width="1.8"/>');
    parts.push('<path d="M 222 ' + (batY + 26) + ' V ' + (drvY + 26) + ' H ' + (drvX + drvW) + '" fill="none" stroke="#ef4444" stroke-width="1.8"/>');
    parts.push('<circle cx="' + (drvX + drvW) + '" cy="' + (drvY + 26) + '" r="3.5" fill="#ef4444"/>');

    parts.push('<path d="M ' + (batX + batW) + ' ' + (batY + 56) + ' H 212 V ' + pwrGndY + ' H ' + mcuX + '" fill="none" stroke="#94a3b8" stroke-width="1.6"/>');
    parts.push('<path d="M 212 ' + (batY + 56) + ' V ' + (drvY + 42) + ' H ' + (drvX + drvW) + '" fill="none" stroke="#94a3b8" stroke-width="1.6"/>');
    parts.push('<circle cx="' + (drvX + drvW) + '" cy="' + (drvY + 42) + '" r="3.5" fill="#94a3b8"/>');

    // MCU center box
    parts.push('<rect x="' + mcuX + '" y="' + mcuY + '" width="' + mcuW + '" height="' + mcuH + '" rx="5" fill="#0f1c2e" stroke="' + board.accent + '" stroke-width="1.8"/>');
    parts.push('<text x="' + (mcuX + mcuW / 2) + '" y="' + (mcuY + 19) + '" text-anchor="middle" fill="' + board.accent + '" font-family="monospace" font-size="11" font-weight="700">' + escSvg(board.curto) + '</text>');
    parts.push('<text x="' + (mcuX + mcuW / 2) + '" y="' + (mcuY + 31) + '" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="8.5">Lógica ' + escSvg(board.logicV) + ' · Máx ' + board.maxPinMa + 'mA/pino</text>');

    parts.push('<circle cx="' + mcuX + '" cy="' + pwrVInY + '" r="3.5" fill="#ef4444"/><text x="' + (mcuX + 8) + '" y="' + (pwrVInY + 3) + '" fill="#fca5a5" font-family="monospace" font-size="8.5">VIN</text>');
    parts.push('<circle cx="' + mcuX + '" cy="' + pwrGndY + '" r="3.5" fill="#94a3b8"/><text x="' + (mcuX + 8) + '" y="' + (pwrGndY + 3) + '" fill="#cbd5e1" font-family="monospace" font-size="8.5">GND</text>');

    // Motor signal wires MCU <-> Driver
    for (var mi = 0; mi < pinListMotor.length; mi++) {
      var mPin = pinListMotor[mi];
      var my = mcuY + 94 + mi * 26;
      var dy = drvY + 62 + mi * 22;
      if (dy > drvY + drvH - 12) dy = drvY + drvH - 12;
      var laneX = 228 - mi * 6;
      parts.push('<path d="M ' + (drvX + drvW) + ' ' + dy + ' H ' + laneX + ' V ' + my + ' H ' + mcuX + '" fill="none" stroke="#fb923c" stroke-width="1.4"/>');
      parts.push('<circle cx="' + (drvX + drvW) + '" cy="' + dy + '" r="3" fill="#fb923c"/>');
      parts.push('<circle cx="' + mcuX + '" cy="' + my + '" r="3" fill="#fb923c"/>');
      parts.push('<text x="' + (mcuX + 8) + '" y="' + (my + 3) + '" fill="#fdba74" font-family="monospace" font-size="8.5">' + escSvg(mPin.pin + ' → ' + mPin.sig) + '</text>');
    }

    // Power rail indicators on MCU right side
    var vccOutY = mcuY + 42;
    var gndOutY = mcuY + 62;
    parts.push('<circle cx="' + (mcuX + mcuW) + '" cy="' + vccOutY + '" r="3.5" fill="#ef4444"/><text x="' + (mcuX + mcuW - 8) + '" y="' + (vccOutY + 3) + '" text-anchor="end" fill="#fca5a5" font-family="monospace" font-size="8.5">' + escSvg(board.logicV) + ' VCC</text>');
    parts.push('<circle cx="' + (mcuX + mcuW) + '" cy="' + gndOutY + '" r="3.5" fill="#94a3b8"/><text x="' + (mcuX + mcuW - 8) + '" y="' + (gndOutY + 3) + '" text-anchor="end" fill="#cbd5e1" font-family="monospace" font-size="8.5">GND</text>');
    parts.push('<line x1="' + (mcuX + mcuW) + '" y1="' + vccOutY + '" x2="454" y2="' + vccOutY + '" stroke="#ef4444" stroke-width="1.2" stroke-dasharray="3 3"/>');
    parts.push('<line x1="' + (mcuX + mcuW) + '" y1="' + gndOutY + '" x2="462" y2="' + gndOutY + '" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="3 3"/>');

    var rows = [
      {
        componente: 'Bateria',
        pinoPlaca: 'VIN / GND',
        conexao: batSpec.nome + ' → Regulador / Driver',
        detalhe: batSpec.volts + 'V · ' + batSpec.mah + ' mAh'
      },
      {
        componente: 'Atuação (' + driver.curto + ')',
        pinoPlaca: pinListMotor.map(function (p) { return p.pin; }).join(', '),
        conexao: driveHeaderLabel + ' · ' + motorSpec.nome.split('(')[0].trim(),
        detalhe: driver.id === 'none'
          ? 'MOSFET IRLZ44N + 1N5819 (PWM 1 sentido)'
          : (meta && meta.hasExtraHBridge
              ? '2× Ponte H / canais extras (IN1–IN8)'
              : (lCnt + ' motor(es) E / ' + rCnt + ' motor(es) D'))
      }
    ];

    if (meta && Array.isArray(meta.detectedActuators)) {
      meta.detectedActuators.forEach(function (act) {
        var bPin = mapPinForBoard(act.pin, board.id);
        rows.push({
          componente: act.type === 'buzzer' ? 'Buzzer' : 'LED Indicador',
          pinoPlaca: bPin + (board.id === 'esp32' ? ' (cód: ' + act.pin + ')' : ''),
          conexao: act.type === 'buzzer' ? 'Sinal tone() + GND' : 'Resistor 220Ω + GND',
          detalhe: act.name || (act.type === 'buzzer' ? 'Áudio/Alerta' : 'Sinalização')
        });
      });
    }

    if (sensors.length === 0) {
      parts.push('<rect x="' + senX + '" y="94" width="' + senW + '" height="54" rx="4" fill="#0d1a2c" stroke="#334155" stroke-dasharray="4 4"/>');
      parts.push('<text x="' + (senX + senW / 2) + '" y="125" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="10">Nenhum sensor ativo</text>');
    } else {
      for (var si = 0; si < sensors.length; si++) {
        var sen = sensors[si];
        var spec = SENSORS_BY_ID[sen.typeId] || SENSORS_LIST[0];
        var boardPin = mapPinForBoard(sen.pin, board.id);
        var modeShort = sen.mode === 'pulse' ? 'PUL' : (sen.mode === 'digital' ? 'DIG' : (sen.mode === 'gyro' ? 'I2C' : 'ANA'));
        var sy = 64 + si * 44;
        var pinAnchorY = mcuY + 86 + si * 28;
        if (pinAnchorY > mcuY + mcuH - 12) pinAnchorY = sy + 18;
        var wireX = 432 + (si % 4) * 7;

        parts.push('<path d="M ' + (mcuX + mcuW) + ' ' + pinAnchorY + ' H ' + wireX + ' V ' + (sy + 18) + ' H ' + senX + '" fill="none" stroke="' + spec.color + '" stroke-width="1.6"/>');
        parts.push('<circle cx="' + (mcuX + mcuW) + '" cy="' + pinAnchorY + '" r="3" fill="' + spec.color + '"/>');
        parts.push('<text x="' + (mcuX + mcuW - 8) + '" y="' + (pinAnchorY + 3) + '" text-anchor="end" fill="#e2e8f0" font-family="monospace" font-size="8.5">' + escSvg(boardPin) + '</text>');

        parts.push('<rect x="' + senX + '" y="' + sy + '" width="' + senW + '" height="36" rx="4" fill="#0d1a2c" stroke="' + spec.color + '" stroke-width="1.4"/>');
        parts.push('<circle cx="' + senX + '" cy="' + (sy + 18) + '" r="3" fill="' + spec.color + '"/>');
        parts.push('<text x="' + (senX + 10) + '" y="' + (sy + 15) + '" fill="#f8fafc" font-family="monospace" font-size="9.5" font-weight="700">' + escSvg(spec.curto + ' · ' + sen.pin + (board.id === 'esp32' ? ' (' + boardPin + ')' : '')) + '</text>');
        parts.push('<text x="' + (senX + 10) + '" y="' + (sy + 28) + '" fill="#94a3b8" font-family="monospace" font-size="8.5">' + escSvg(spec.nome.split('(')[0].trim()) + ' · ' + modeShort + ' · ' + spec.ma + 'mA</text>');

        var extraPin = '';
        if (sen.typeId === 'hcsr04' && meta && meta.trigPin) {
          extraPin = ' + TRIG ' + mapPinForBoard(meta.trigPin, board.id);
        }
        rows.push({
          componente: spec.nome,
          pinoPlaca: boardPin + extraPin + (board.id === 'esp32' ? ' (cód: ' + sen.pin + ')' : ''),
          conexao: sen.typeId === 'mpu6050'
            ? ('VCC (' + board.logicV + ') + GND + SDA/SCL (I2C)')
            : ('VCC (' + (sen.typeId === 'hcsr04' ? '5V' : board.logicV) + ') + GND + Sinal (' + modeShort + ')'),
          detalhe: spec.ma + ' mA' + (spec.hasAngle ? ' · ' + (sen.angleDeg || 0) + '°' : '')
        });
      }
    }

    parts.push('</svg>');
    return {
      svg: parts.join(''),
      rows: rows,
      warnings: warnings,
      boardName: board.nome,
      driverName: driver.nome
    };
  }

  global.RoboStormCatalog = {
    SENSORS: SENSORS_LIST,
    MOTORS: MOTORS_LIST,
    DRIVES: DRIVES_LIST,
    BATTERIES: BATTERIES_LIST,
    PINS: PINS_LIST
  };
  global.RoboStormTranspiler = {
    transpileArduino: transpileArduino,
    detectMetadata: detectMetadata,
    generateCommentedArduino: generateCommentedArduino
  };
  global.RoboStormSimulator = RoboStormSimulator;
  global.RoboStormSensorModel = {
    ler: lerSensorModelo,
    alturaSensorCm: alturaSensorCm,
    alturas: { bola: ALTURA_BOLA, robo: ALTURA_ROBO, npcFutebol: ALTURA_NPC_FUTEBOL, npcSumo: ALTURA_NPC_SUMO, rotulos: ALTURA_POR_ROTULO, sensorMin: ALTURA_SENSOR_MIN, sensorMax: ALTURA_SENSOR_MAX, padrao: ALTURA_PADRAO_SENSOR }
  };
  global.RoboStormPista = {
    gerar: gerarPista,
    ambiente: ambientePista,
    novaSemente: novaSementePista,
    raycast: raycastObstaculos,
    mundo: criarMundoInfinito,
    regra: passoRegraInfinita,
    ambienteInfinito: ambienteInfinito,
    infinitoSuportado: infinitoSuportado
  };
  global.RoboStormSchematic = {
    generateWiringDiagram: generateWiringDiagram,
    BOARDS: SCHEMATIC_BOARDS,
    DRIVERS: SCHEMATIC_DRIVERS
  };
})(window);
