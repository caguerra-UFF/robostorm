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

      // Line comment
      if (ch === '/' && next === '/') {
        i += 2;
        while (i < n && source[i] !== '\n') i++;
        continue;
      }

      // Block comment (preserve newlines for readable error line numbers)
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
          if (source[i] === '\n') out += '\n';
          i++;
        }
        i += 2;
        continue;
      }

      // String or char literal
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

  function detectMetadata(rawSource) {
    var masked = stripCommentsAndMaskStrings(rawSource).code;
    var pinSet = {};

    // 1. Check if sensores[...] array exists and whether a for-loop bounds how many items are read
    var arrMatch = masked.match(/\bsensores\s*\[\s*[^\]]*\]\s*=\s*\{([\s\S]*?)\}\s*;/);
    var loopArrMatch = masked.match(/for\s*\([^;]*;\s*[A-Za-z_]\w*\s*<\s*(\d+)\s*;[^)]*\)\s*\{[\s\S]*?\banalogRead\s*\(\s*sensores\s*\[/);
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
      // Remove the array initializer from general scan so unused trailing entries don't count
      maskedForPins = masked.replace(arrMatch[0], '');
    }

    // 2. Scan remaining code for explicit A0..A7 tokens
    var analogMatches = maskedForPins.match(/\bA([0-7])\b/g);
    if (analogMatches) {
      analogMatches.forEach(function (tok) {
        pinSet[Number(tok.slice(1))] = true;
      });
    }

    // 3. Scan for loops using analogRead(A0 + i)
    var loopOffsetRe = /for\s*\([^;]*;\s*[A-Za-z_]\w*\s*<\s*(\d+)\s*;[^)]*\)\s*\{[\s\S]*?\banalogRead\s*\(\s*A0\s*\+/g;
    var lm;
    while ((lm = loopOffsetRe.exec(masked)) !== null) {
      var n = clamp(Number(lm[1]), 0, 8);
      for (var k = 0; k < n; k++) pinSet[k] = true;
    }

    var sensorPins = Object.keys(pinSet).map(Number).sort(function (a, b) { return a - b; });
    var hasUltrasonic = /\bpulseIn\b|\bTRIG\b|\bECHO\b/i.test(masked);
    var driver = /\bAF_DCMotor\b/.test(masked)
      ? 'AFMotor (Shield L293D)'
      : (/\bIN1\b/.test(masked) ? 'Ponte H (L298N)' : 'Genérico');

    return {
      sensorPins: sensorPins,
      sensorCount: sensorPins.length,
      hasUltrasonic: hasUltrasonic,
      driver: driver
    };
  }

  function formatSensorSummary(pins) {
    if (!pins || !pins.length) return 'Nenhum sensor IR ativo';
    return pins.length + (pins.length === 1 ? ' sensor IR (' : ' sensores IR (') +
      pins.map(function (p) { return 'A' + p; }).join(', ') + ')';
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
    var defSensor = trimmed.match(/^#\s*define\s+([A-Za-z_]\w*)\s+(A[0-7]|\d+)/);
    if (defSensor) return 'Define o pino ' + defSensor[2] + ' com o apelido ' + defSensor[1];
    if (/^#\s*define\s+/.test(trimmed)) return 'Define constante de pré-processador';
    var afMatch = trimmed.match(/^AF_DCMotor\s+([A-Za-z_]\w*)\s*\(\s*(\d+)\s*\)/);
    if (afMatch) {
      var lado = (Number(afMatch[2]) <= 2 || /E|esq|left/i.test(afMatch[1])) ? 'esquerdo' : 'direito';
      return 'Cria o motor ' + lado + ' (' + afMatch[1] + ') ligado no canal M' + afMatch[2] + ' da Shield';
    }
    if (/^const\s+int\s+IN[1-4]\b/.test(trimmed)) return 'Define pino de saída digital/PWM para a ponte H L298N';
    if (/^const\s+int\s+(TRIG|ECHO|trigPin|echoPin)\b/i.test(trimmed)) return 'Define pino do sensor ultrassônico de distância';
    if (/sensores\s*\[/.test(trimmed)) return 'Vetor com os pinos analógicos dos sensores IR usados';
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
    if (/^void\s+frente\s*\(/.test(trimmed)) return 'Função de movimento: acelera os dois motores para frente';
    if (/^void\s+re\s*\(/.test(trimmed)) return 'Função de movimento: inverte os dois motores para dar ré';
    if (/^void\s+virarDireita\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô no eixo para a direita';
    if (/^void\s+virarEsquerda\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô no eixo para a esquerda';
    if (/^void\s+parar\s*\(/.test(trimmed)) return 'Função de movimento: desliga os dois motores (parada)';
    if (/^void\s+mover\s*\(/.test(trimmed)) return 'Função auxiliar: aplica velocidades independentes (esquerda/direita)';
    if (/^void\s+girar\s*\(/.test(trimmed)) return 'Função de movimento: gira o robô no próprio eixo';
    if (/Serial\.begin\s*\(/.test(trimmed)) return 'Inicia a comunicação serial com o computador (9600 bps)';
    if (/Serial\.println?\s*\(/.test(trimmed)) return 'Envia leitura/texto de depuração para o Monitor Serial';
    if (/pinMode\s*\(/.test(trimmed)) return 'Configura o pino como entrada (INPUT) ou saída (OUTPUT)';
    if (/\.setSpeed\s*\(/.test(trimmed)) return 'Ajusta a velocidade PWM do motor (0 a 255)';
    if (/\.run\s*\(\s*FORWARD/.test(trimmed)) return 'Aciona o motor para girar para frente';
    if (/\.run\s*\(\s*BACKWARD/.test(trimmed)) return 'Aciona o motor para girar para trás (ré)';
    if (/\.run\s*\(\s*RELEASE/.test(trimmed)) return 'Libera/desliga o motor selecionado';
    if (/analogRead\s*\(/.test(trimmed) && /<\s*limite/.test(trimmed)) return 'Lê o sensor IR e verifica se detectou piso branco (< limite)';
    if (/analogRead\s*\(/.test(trimmed) && />\s*limite/.test(trimmed)) return 'Lê o sensor IR e verifica se detectou faixa preta (> limite)';
    if (/analogRead\s*\(/.test(trimmed)) return 'Lê o valor analógico do sensor IR (0 a 1023)';
    if (/pulseIn\s*\(/.test(trimmed)) return 'Mede o eco do ultrassom e calcula a distância em centímetros';
    if (/analogWrite\s*\(/.test(trimmed)) return 'Envia sinal PWM para controlar a velocidade do motor';
    if (/digitalWrite\s*\(/.test(trimmed)) return 'Define o pino da ponte H como ligado (HIGH) ou desligado (LOW)';
    if (/constrain\s*\(/.test(trimmed)) return 'Limita o valor dentro da faixa segura do PWM (-255 a 255)';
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
      // Keep lines that already have an inline or full-line comment untouched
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

  function transpileArduino(source) {
    var meta = detectMetadata(source);
    var masked = stripCommentsAndMaskStrings(source);
    var code = masked.code;

    // Normalize line endings
    code = code.replace(/\r\n?/g, '\n');

    // Strip #include lines
    code = code.replace(/^[ \t]*#\s*include[^\n]*/gm, '');

    // Convert #define NAME VALUE -> const NAME = VALUE;
    code = code.replace(/^[ \t]*#\s*define[ \t]+([A-Za-z_]\w*)[ \t]+([^\n]+)/gm, function (_, name, val) {
      var cleanVal = val.trim().replace(/;+$/, '');
      return 'const ' + name + ' = ' + cleanVal + ';';
    });
    // Strip bare #define / #ifdef / #endif / #ifndef
    code = code.replace(/^[ \t]*#\s*(?:define|ifdef|ifndef|endif|if|else|elif|pragma)[^\n]*/gm, '');

    // Convert AF_DCMotor name(ch);
    code = code.replace(/\bAF_DCMotor\s+([A-Za-z_]\w*)\s*\(\s*([^)]+)\s*\)\s*;/g, function (_, name, ch) {
      return 'const ' + name + ' = __hw.createAFMotor(' + ch.trim() + ', "' + name + '");';
    });

    // Collect user-defined function names
    var fnNames = [];
    var fnDeclRe = new RegExp('(^|[\\n;{}])([ \\t]*)(?:static\\s+)?' + C_TYPES_RE + '\\s+([A-Za-z_]\\w*)\\s*\\(([^)]*)\\)\\s*\\{', 'g');
    var m;
    while ((m = fnDeclRe.exec(code)) !== null) {
      var fnName = m[3];
      if (fnNames.indexOf(fnName) === -1) fnNames.push(fnName);
    }

    // Replace function declarations with async function
    code = code.replace(fnDeclRe, function (_, prefix, indent, name, params) {
      return prefix + indent + 'async function ' + name + '(' + cleanParamList(params) + ') {';
    });

    // Convert initialized arrays: [const] TYPE name[N] = { ... };
    var initArrRe = new RegExp('(const\\s+)?(?:static\\s+)?' + C_TYPES_RE + '\\s+([A-Za-z_]\\w*)\\s*\\[\\s*[^\\]]*\\]\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*;', 'g');
    code = code.replace(initArrRe, function (_, isConst, name, items) {
      return (isConst ? 'const ' : 'let ') + name + ' = [' + items + '];';
    });

    // Convert uninitialized arrays: TYPE name[N];
    var uninitArrRe = new RegExp('(?:static\\s+)?(' + C_TYPES_RE + ')\\s+([A-Za-z_]\\w*)\\s*\\[\\s*([^\\]]+)\\s*\\]\\s*;', 'g');
    code = code.replace(uninitArrRe, function (_, typeStr, name, lenExpr) {
      var fillVal = /\bbool(?:ean)?\b/.test(typeStr) ? 'false' : '0';
      return 'let ' + name + ' = new Array(' + lenExpr.trim() + ').fill(' + fillVal + ');';
    });

    // Strip static keyword before declarations
    code = code.replace(/\bstatic\s+(?=(?:const\s+)?(?:unsigned\s+)?(?:int|float|double|bool|boolean|long|byte|char|short|String|uint8_t|uint16_t|int16_t)\b)/g, '');

    // Convert const TYPE -> const
    code = code.replace(new RegExp('\\bconst\\s+' + C_TYPES_RE + '\\s+(?=[A-Za-z_]\\w*)', 'g'), 'const ');

    // Convert TYPE var -> let var (covers global, local, and for-loop init)
    code = code.replace(new RegExp('\\b' + C_TYPES_RE + '\\s+(?=[A-Za-z_]\\w*)', 'g'), 'let ');

    // Convert numeric suffixes like 1000UL, 100L, 3.14f
    code = code.replace(/\b(\d+)[uUlL]+\b/g, '$1');
    code = code.replace(/\b(\d+\.\d+|\d+\.)[fF]\b/g, '$1');

    // Convert C casts
    code = code.replace(/\(\s*(?:unsigned\s+)?(?:int|long|byte|short|uint8_t|uint16_t|int16_t)\s*\)/g, 'Math.trunc');
    code = code.replace(/\(\s*(?:float|double)\s*\)/g, 'Number');

    // Replace delay() and delayMicroseconds()
    code = code.replace(/\bdelay\s*\(/g, 'await __hw.delay(');
    code = code.replace(/\bdelayMicroseconds\s*\(/g, 'await __hw.delayMicroseconds(');

    // Replace calls to user functions with await fn(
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

    // Inject loop guard into while/for/do blocks
    code = code.replace(/\b(while|for)\s*\((?:[^()]|\([^()]*\))*\)\s*\{/g, function (match) {
      return match + ' await __hw.guard(); ';
    });
    code = code.replace(/\bdo\s*\{/g, 'do { await __hw.guard(); ');

    // Restore strings
    code = restoreStrings(code, masked.strings);

    // Wrap with Arduino runtime bindings and export setup/loop/pins
    var runtimeHeader =
      'const { HIGH, LOW, INPUT, OUTPUT, INPUT_PULLUP, FORWARD, BACKWARD, BRAKE, RELEASE, ' +
      'A0, A1, A2, A3, A4, A5, A6, A7, LED_BUILTIN, PI, ' +
      'Serial, pinMode, digitalWrite, analogWrite, analogRead, digitalRead, pulseIn, ' +
      'millis, micros, constrain, map, abs, min, max, sq, sqrt, pow, sin, cos, tan, random, randomSeed } = __hw;\n';

    var exportFooter =
      '\nreturn {\n' +
      '  setup: typeof setup === "function" ? setup : async function () {},\n' +
      '  loop: typeof loop === "function" ? loop : async function () {},\n' +
      '  pins: __hw.exportPins({\n' +
      '    IN1: typeof IN1 !== "undefined" ? IN1 : undefined,\n' +
      '    IN2: typeof IN2 !== "undefined" ? IN2 : undefined,\n' +
      '    IN3: typeof IN3 !== "undefined" ? IN3 : undefined,\n' +
      '    IN4: typeof IN4 !== "undefined" ? IN4 : undefined,\n' +
      '    ENA: typeof ENA !== "undefined" ? ENA : undefined,\n' +
      '    ENB: typeof ENB !== "undefined" ? ENB : undefined,\n' +
      '    M1A: typeof M1A !== "undefined" ? M1A : undefined,\n' +
      '    M1B: typeof M1B !== "undefined" ? M1B : undefined,\n' +
      '    M2A: typeof M2A !== "undefined" ? M2A : undefined,\n' +
      '    M2B: typeof M2B !== "undefined" ? M2B : undefined,\n' +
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

  // ==================== 2. ARENAS & SIMULADOR 2D ====================

  var ARENA_W = 520;
  var ARENA_H = 340;
  var WHEELBASE = 34;
  var MAX_WHEEL_SPEED = 148;
  var XRAY_W = 260;
  var XRAY_H = 340;
  var XRAY_CX = 130;
  var XRAY_CY = 178;
  var XRAY_SCALE = 3.6;

  function drawArenaPreset(ctx, preset) {
    ctx.save();
    ctx.clearRect(0, 0, ARENA_W, ARENA_H);

    if (preset === 'segue-linha') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(125, 76);
      ctx.lineTo(395, 76);
      ctx.bezierCurveTo(475, 76, 475, 165, 390, 172);
      ctx.bezierCurveTo(320, 178, 310, 264, 395, 264);
      ctx.lineTo(145, 264);
      ctx.bezierCurveTo(55, 264, 55, 76, 125, 76);
      ctx.closePath();
      ctx.stroke();
    } else if (preset === 'sumo') {
      ctx.fillStyle = '#e8edf5';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 150, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#11151d';
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 134, 0, Math.PI * 2);
      ctx.fill();
    } else if (preset === 'resgate') {
      ctx.fillStyle = '#f3f6fb';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      // Black border at outer edges and curved rescue track
      ctx.strokeStyle = '#11161f';
      ctx.lineWidth = 14;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(64, 265);
      ctx.lineTo(64, 82);
      ctx.lineTo(220, 82);
      ctx.lineTo(220, 240);
      ctx.lineTo(395, 240);
      ctx.lineTo(395, 95);
      ctx.stroke();
      // Rescue dark zone
      ctx.fillStyle = '#171c26';
      ctx.fillRect(352, 46, 98, 72);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(356, 50, 90, 64);
    } else {
      // 'futebol' default: black field with white perimeter line + center markings
      ctx.fillStyle = '#11151d';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      // White boundary ring inside arena
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 28;
      ctx.strokeRect(14, 14, ARENA_W - 28, ARENA_H - 28);
    }

    ctx.restore();
  }

  function initialPoseForPreset(preset) {
    if (preset === 'segue-linha') {
      return { x: 185, y: 76, theta: 0 };
    }
    if (preset === 'sumo') {
      return { x: 190, y: ARENA_H / 2 + 12, theta: -0.18 };
    }
    if (preset === 'resgate') {
      return { x: 64, y: 245, theta: -Math.PI / 2 };
    }
    // futebol
    return { x: ARENA_W / 2 - 20, y: ARENA_H / 2 + 10, theta: -0.42 };
  }

  function initialObstaclesForPreset(preset) {
    if (preset === 'sumo') {
      return [{ x: 328, y: ARENA_H / 2, w: 38, h: 38, movable: true, label: 'Rival' }];
    }
    if (preset === 'resgate') {
      return [
        { x: 145, y: 82, w: 32, h: 32, movable: true, label: 'Obs' },
        { x: 300, y: 240, w: 32, h: 32, movable: true, label: 'Obs' }
      ];
    }
    return [];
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
    this.onXrayHover = opts.onXrayHover || function () {};

    this.arenaCanvas = document.createElement('canvas');
    this.arenaCanvas.width = ARENA_W;
    this.arenaCanvas.height = ARENA_H;
    this.arenaCtx = this.arenaCanvas.getContext('2d', { willReadFrequently: true });
    this.arenaPixels = null;
    this.arenaDirty = true;

    this.preset = 'futebol';
    this.tool = 'arrastar';
    this.simSpeed = 1;
    this.paused = false;
    this.active = false;
    this.runId = 0;

    this.robot = {
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      theta: -0.4,
      leftPower: 0,
      rightPower: 0,
      sensorPins: [0, 1, 2],
      sensorOffsets: {},
      sensorCount: 3,
      sensorValues: { 0: 900, 1: 900, 2: 900 },
      hasUltrasonic: false,
      lastDistanceCm: 120,
      maneuver: 'PARADO',
      trail: []
    };

    this.obstacles = [];
    this.dragTarget = null;
    this.painting = false;
    this.lastPaintPt = null;
    this.xrayDragPin = null;
    this.xrayHoverPin = null;

    this.simClockMs = 0;
    this.pendingTimers = [];
    this.serialLines = [];
    this.serialCurr = '';
    this.serialDirty = false;
    this.lastSerialFlush = 0;
    this.lastTelemetryFlush = 0;

    this.rafId = 0;
    this.lastFrameTs = 0;
    this.currentCode = '';
    this.meta = { sensorCount: 3, hasUltrasonic: false, driver: 'Genérico' };

    this._bindPointer();
    if (this.xrayCanvas) this._bindXrayPointer();
    this.resetArena('futebol');
  }

  RoboStormSimulator.prototype._bindPointer = function () {
    var self = this;
    var canvas = this.canvas;

    function toLogical(ev) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / (rect.width || 1)) * ARENA_W,
        y: ((ev.clientY - rect.top) / (rect.height || 1)) * ARENA_H
      };
    }

    canvas.addEventListener('pointerdown', function (ev) {
      var pt = toLogical(ev);
      if (self.tool === 'branco' || self.tool === 'preto') {
        self.painting = true;
        self.lastPaintPt = pt;
        self._paintDot(pt, self.tool === 'branco' ? '#f8fafc' : '#11151d');
        canvas.setPointerCapture(ev.pointerId);
        return;
      }

      // Check obstacles first
      for (var i = self.obstacles.length - 1; i >= 0; i--) {
        var ob = self.obstacles[i];
        if (Math.abs(pt.x - ob.x) <= ob.w * 0.65 && Math.abs(pt.y - ob.y) <= ob.h * 0.65) {
          self.dragTarget = { kind: 'obstacle', index: i, dx: pt.x - ob.x, dy: pt.y - ob.y };
          canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }

      // Check robot
      var distR = Math.hypot(pt.x - self.robot.x, pt.y - self.robot.y);
      if (distR <= 34) {
        self.dragTarget = { kind: 'robot', dx: pt.x - self.robot.x, dy: pt.y - self.robot.y };
        canvas.setPointerCapture(ev.pointerId);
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
      if (self.dragTarget.kind === 'robot') {
        self.robot.x = clamp(pt.x - self.dragTarget.dx, 22, ARENA_W - 22);
        self.robot.y = clamp(pt.y - self.dragTarget.dy, 22, ARENA_H - 22);
        self.robot.trail = [];
      } else if (self.dragTarget.kind === 'obstacle') {
        var ob = self.obstacles[self.dragTarget.index];
        if (ob) {
          ob.x = clamp(pt.x - self.dragTarget.dx, 20, ARENA_W - 20);
          ob.y = clamp(pt.y - self.dragTarget.dy, 20, ARENA_H - 20);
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
  };

  RoboStormSimulator.prototype._refreshArenaPixels = function () {
    if (!this.arenaDirty && this.arenaPixels) return;
    this.arenaPixels = this.arenaCtx.getImageData(0, 0, ARENA_W, ARENA_H).data;
    this.arenaDirty = false;
  };

  RoboStormSimulator.prototype._sampleFloorLuminance = function (px, py) {
    this._refreshArenaPixels();
    var ix = clamp(Math.round(px), 0, ARENA_W - 1);
    var iy = clamp(Math.round(py), 0, ARENA_H - 1);
    var off = (iy * ARENA_W + ix) * 4;
    var r = this.arenaPixels[off];
    var g = this.arenaPixels[off + 1];
    var b = this.arenaPixels[off + 2];
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  RoboStormSimulator.prototype._defaultOffsetForPin = function (pin, pins, mode) {
    var list = Array.isArray(pins) ? pins : (this.robot.sensorPins || []);
    var count = list.length || 1;
    var idx = list.indexOf(pin);
    if (idx === -1) idx = 0;

    if (mode === 'v') {
      var vSpan = count <= 3 ? 28 : 38;
      var vt = count === 1 ? 0 : (idx / (count - 1)) - 0.5;
      return {
        fwd: 26 - Math.abs(vt) * 22,
        lat: vt * vSpan
      };
    }

    if (mode === 'perimetro') {
      if (count === 1) return { fwd: 22, lat: 0 };
      if (count === 2) return idx === 0 ? { fwd: 22, lat: -15 } : { fwd: 22, lat: 15 };
      if (count === 3) {
        if (idx === 0) return { fwd: 22, lat: -16 };
        if (idx === 1) return { fwd: -20, lat: 0 };
        return { fwd: 22, lat: 16 };
      }
      // 4+ sensors distributed across front corners, flanks, and rear corners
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
      if (count <= 8) {
        var chosen = ringSlots[idx % ringSlots.length];
        return { fwd: chosen.fwd, lat: chosen.lat };
      }
    }

    var span = count <= 3 ? 24 : 34;
    var t = count === 1 ? 0 : (idx / (count - 1)) - 0.5;
    return { fwd: 22, lat: t * span };
  };

  RoboStormSimulator.prototype._getLocalSensorOffset = function (pin, pins) {
    var custom = this.robot.sensorOffsets && this.robot.sensorOffsets[pin];
    if (custom && typeof custom.fwd === 'number' && typeof custom.lat === 'number') {
      return {
        fwd: clamp(custom.fwd, -28, 32),
        lat: clamp(custom.lat, -28, 28)
      };
    }
    return this._defaultOffsetForPin(pin, pins, 'linha');
  };

  RoboStormSimulator.prototype._getSensorWorldPositions = function (pinsOverride) {
    var pins = Array.isArray(pinsOverride) ? pinsOverride : (this.robot.sensorPins || []);
    var count = pins.length;
    if (count === 0) return [];
    var positions = [];
    var cos = Math.cos(this.robot.theta);
    var sin = Math.sin(this.robot.theta);
    for (var i = 0; i < count; i++) {
      var pin = pins[i];
      var loc = this._getLocalSensorOffset(pin, pins);
      var sx = this.robot.x + cos * loc.fwd - sin * loc.lat;
      var sy = this.robot.y + sin * loc.fwd + cos * loc.lat;
      positions.push({ pin: pin, x: sx, y: sy, fwd: loc.fwd, lat: loc.lat });
    }
    return positions;
  };

  RoboStormSimulator.prototype.setSensorOffsets = function (offsetsMap) {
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
    this.robot.sensorOffsets = clean;
    var pins = this.robot.sensorPins || [];
    for (var i = 0; i < pins.length; i++) {
      this._readIRSensor(pins[i]);
    }
    this._drawFrame();
  };

  RoboStormSimulator.prototype.getSensorOffsets = function () {
    var out = {};
    var pins = this.robot.sensorPins || [];
    for (var i = 0; i < pins.length; i++) {
      var pin = pins[i];
      var loc = this._getLocalSensorOffset(pin, pins);
      out[pin] = {
        fwd: Math.round(loc.fwd * 10) / 10,
        lat: Math.round(loc.lat * 10) / 10
      };
    }
    return out;
  };

  RoboStormSimulator.prototype.applySensorLayout = function (mode) {
    var pins = this.robot.sensorPins || [];
    if (mode === 'linha') {
      this.robot.sensorOffsets = {};
    } else {
      var next = {};
      for (var i = 0; i < pins.length; i++) {
        next[pins[i]] = this._defaultOffsetForPin(pins[i], pins, mode);
      }
      this.robot.sensorOffsets = next;
    }
    for (var s = 0; s < pins.length; s++) {
      this._readIRSensor(pins[s]);
    }
    this._drawFrame();
    this.onSensorLayoutChange(this.getSensorOffsets(), mode === 'linha');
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

    function hitTestPin(pt) {
      var pins = self.robot.sensorPins || [];
      var bestPin = null;
      var bestDist = 17;
      for (var i = 0; i < pins.length; i++) {
        var pin = pins[i];
        var loc = self._getLocalSensorOffset(pin, pins);
        var pos = self._xrayToPoint(loc.fwd, loc.lat);
        var d = Math.hypot(pt.x - pos.x, pt.y - pos.y);
        if (d <= bestDist) {
          bestDist = d;
          bestPin = pin;
        }
      }
      return bestPin;
    }

    xCanvas.addEventListener('pointerdown', function (ev) {
      var pt = toLogicalXray(ev);
      var hit = hitTestPin(pt);
      if (hit === null) return;
      self.xrayDragPin = hit;
      self.xrayHoverPin = hit;
      xCanvas.style.cursor = 'grabbing';
      xCanvas.setPointerCapture(ev.pointerId);
      var loc = self._getLocalSensorOffset(hit, self.robot.sensorPins);
      self.onXrayHover({
        pin: hit,
        fwd: loc.fwd,
        lat: loc.lat,
        value: self.robot.sensorValues[hit] !== undefined ? self.robot.sensorValues[hit] : 900,
        dragging: true
      });
      self._drawXray();
    });

    xCanvas.addEventListener('pointermove', function (ev) {
      var pt = toLogicalXray(ev);
      if (self.xrayDragPin !== null) {
        var loc = self._xrayFromPoint(pt.x, pt.y);
        self.robot.sensorOffsets[self.xrayDragPin] = loc;
        var val = self._readIRSensor(self.xrayDragPin);
        self._drawFrame();
        self.onXrayHover({
          pin: self.xrayDragPin,
          fwd: loc.fwd,
          lat: loc.lat,
          value: val,
          dragging: true
        });
        return;
      }

      var hover = hitTestPin(pt);
      if (hover !== self.xrayHoverPin) {
        self.xrayHoverPin = hover;
        xCanvas.style.cursor = hover !== null ? 'grab' : 'default';
        if (hover !== null) {
          var hLoc = self._getLocalSensorOffset(hover, self.robot.sensorPins);
          self.onXrayHover({
            pin: hover,
            fwd: hLoc.fwd,
            lat: hLoc.lat,
            value: self.robot.sensorValues[hover] !== undefined ? self.robot.sensorValues[hover] : 900,
            dragging: false
          });
        } else {
          self.onXrayHover(null);
        }
        self._drawXray();
      }
    });

    function endXrayPointer(ev) {
      if (self.xrayDragPin !== null) {
        self.xrayDragPin = null;
        xCanvas.style.cursor = self.xrayHoverPin !== null ? 'grab' : 'default';
        self.onSensorLayoutChange(self.getSensorOffsets(), false);
        self.onXrayHover(null);
        self._drawXray();
      }
      try { xCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
    }

    xCanvas.addEventListener('pointerup', endXrayPointer);
    xCanvas.addEventListener('pointercancel', endXrayPointer);
    xCanvas.addEventListener('pointerleave', function () {
      if (self.xrayDragPin === null && self.xrayHoverPin !== null) {
        self.xrayHoverPin = null;
        xCanvas.style.cursor = 'default';
        self.onXrayHover(null);
        self._drawXray();
      }
    });
  };

  RoboStormSimulator.prototype._readIRSensor = function (pinIdx) {
    var pins = this.robot.sensorPins || [];
    if (pins.indexOf(pinIdx) === -1 && pinIdx >= 0 && pinIdx <= 7) {
      pins = pins.concat([pinIdx]).sort(function (a, b) { return a - b; });
      this.robot.sensorPins = pins;
      this.robot.sensorCount = pins.length;
    }
    var positions = this._getSensorWorldPositions(pins);
    var target = null;
    for (var i = 0; i < positions.length; i++) {
      if (positions[i].pin === pinIdx) { target = positions[i]; break; }
    }
    if (!target) return 1023;
    var lum = this._sampleFloorLuminance(target.x, target.y);
    var jitter = (Math.random() - 0.5) * 14;
    var val = Math.round(clamp(910 - lum * 790 + jitter, 25, 1000));
    this.robot.sensorValues[pinIdx] = val;
    return val;
  };

  RoboStormSimulator.prototype._readUltrasonicCm = function () {
    var cos = Math.cos(this.robot.theta);
    var sin = Math.sin(this.robot.theta);
    var noseX = this.robot.x + cos * 22;
    var noseY = this.robot.y + sin * 22;
    var maxDistPx = 300;
    var hitDistPx = maxDistPx;

    for (var d = 4; d <= maxDistPx; d += 4) {
      var rx = noseX + cos * d;
      var ry = noseY + sin * d;
      if (rx <= 4 || rx >= ARENA_W - 4 || ry <= 4 || ry >= ARENA_H - 4) {
        hitDistPx = d;
        break;
      }
      var hitOb = false;
      for (var i = 0; i < this.obstacles.length; i++) {
        var ob = this.obstacles[i];
        if (Math.abs(rx - ob.x) <= ob.w * 0.5 && Math.abs(ry - ob.y) <= ob.h * 0.5) {
          hitOb = true;
          break;
        }
      }
      if (hitOb) {
        hitDistPx = d;
        break;
      }
    }

    var cm = Math.max(2, Math.round(hitDistPx * 0.45));
    this.robot.lastDistanceCm = cm;
    return cm;
  };

  RoboStormSimulator.prototype.resetArena = function (preset) {
    if (preset) this.preset = preset;
    drawArenaPreset(this.arenaCtx, this.preset);
    this.arenaDirty = true;
    this.obstacles = initialObstaclesForPreset(this.preset);
    this.resetRobot();
  };

  RoboStormSimulator.prototype.resetRobot = function () {
    var pose = initialPoseForPreset(this.preset);
    this.robot.x = pose.x;
    this.robot.y = pose.y;
    this.robot.theta = pose.theta;
    this.robot.leftPower = 0;
    this.robot.rightPower = 0;
    this.robot.maneuver = 'PARADO';
    this.robot.trail = [];
    this.obstacles = initialObstaclesForPreset(this.preset);
    this._drawFrame();
  };

  RoboStormSimulator.prototype.rotateRobot = function (deg) {
    this.robot.theta += (deg * Math.PI) / 180;
    this._drawFrame();
  };

  RoboStormSimulator.prototype.setPreset = function (preset) {
    this.resetArena(preset);
  };

  RoboStormSimulator.prototype.setTool = function (tool) {
    this.tool = tool;
    this.canvas.style.cursor = tool === 'arrastar' ? 'grab' : 'crosshair';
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
    this.serialLines = [];
    this.serialCurr = '';
    this.onSerial('');
  };

  RoboStormSimulator.prototype.stop = function () {
    this.active = false;
    this.runId++;
    this._rejectPendingTimers();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  };

  RoboStormSimulator.prototype._rejectPendingTimers = function () {
    while (this.pendingTimers.length) {
      var t = this.pendingTimers.pop();
      t.reject(createAbortError());
    }
  };

  RoboStormSimulator.prototype.loadAndRun = function (code, options) {
    options = options || {};
    if (options.preset && options.preset !== this.preset) {
      this.resetArena(options.preset);
    } else if (!options.preservePose) {
      this.resetRobot();
    }
    return this.applyCode(code);
  };

  RoboStormSimulator.prototype._buildSensorTelemetry = function () {
    var pins = this.robot.sensorPins || [];
    var vals = this.robot.sensorValues || {};
    return pins.map(function (p) {
      return { pin: p, value: vals[p] !== undefined ? vals[p] : 900 };
    });
  };

  RoboStormSimulator.prototype.applyCode = function (code) {
    this.currentCode = code;
    this.runId++;
    var myRunId = this.runId;
    this._rejectPendingTimers();
    this.robot.leftPower = 0;
    this.robot.rightPower = 0;

    var compiled = transpileArduino(code);
    this.meta = compiled.meta;
    this.robot.sensorPins = compiled.meta.sensorPins.slice();
    this.robot.sensorCount = this.robot.sensorPins.length;
    this.robot.hasUltrasonic = compiled.meta.hasUltrasonic;
    var nextVals = {};
    this.robot.sensorPins.forEach(function (p) { nextVals[p] = 900; });
    this.robot.sensorValues = nextVals;

    if (!compiled.ok) {
      this.active = false;
      this.robot.maneuver = 'ERRO SINTAXE';
      this._drawFrame();
      this.onTelemetry({
        leftPower: 0,
        rightPower: 0,
        maneuver: 'ERRO SINTAXE',
        sensors: this._buildSensorTelemetry(),
        hasUltrasonic: this.robot.hasUltrasonic,
        distanceCm: this.robot.lastDistanceCm
      });
      this.onStatus({ ok: false, message: 'Erro de sintaxe: ' + compiled.error, meta: compiled.meta });
      return compiled;
    }

    this.active = true;
    this.simClockMs = 0;
    this.serialLines = [];
    this.serialCurr = '';
    this.serialDirty = true;

    var self = this;
    var pinState = {};
    var afMotors = {};
    var exportedPins = {};
    var outputOrder = [];
    var guardSteps = 0;
    var everReadPins = {};
    var syncedAfterFirstLoop = false;

    function syncRuntimeSensors() {
      var runtimePins = Object.keys(everReadPins).map(Number).sort(function (a, b) { return a - b; });
      var prev = self.robot.sensorPins;
      var same = runtimePins.length === prev.length && runtimePins.every(function (p, i) { return p === prev[i]; });
      if (!same || !syncedAfterFirstLoop) {
        syncedAfterFirstLoop = true;
        self.robot.sensorPins = runtimePins;
        self.robot.sensorCount = runtimePins.length;
        var pruned = {};
        runtimePins.forEach(function (p) {
          pruned[p] = self.robot.sensorValues[p] !== undefined ? self.robot.sensorValues[p] : 900;
        });
        self.robot.sensorValues = pruned;
        self.onStatus({
          ok: true,
          message: 'Executando ao vivo · ' + compiled.meta.driver + ' · ' + formatSensorSummary(runtimePins),
          meta: compiled.meta
        });
      }
    }

    function ensureAlive() {
      if (!self.active || myRunId !== self.runId) {
        throw createAbortError();
      }
    }

    function computeWheelDrive() {
      var afList = Object.keys(afMotors).map(function (k) { return afMotors[k]; });
      if (afList.length > 0) {
        var l = 0;
        var r = 0;
        afList.forEach(function (m) {
          var dir = m.mode === 1 ? 1 : (m.mode === 2 ? -1 : 0);
          var pwr = dir * (clamp(m.speed, 0, 255) / 255);
          if (m.ch === 1 || m.ch === 2 || /E|esq|left/i.test(m.name)) {
            l = pwr;
          } else {
            r = pwr;
          }
        });
        self.robot.leftPower = l;
        self.robot.rightPower = r;
        self._updateManeuverLabel();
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

      self.robot.leftPower = clamp(((v1 - v2) / 255) * ena, -1, 1);
      self.robot.rightPower = clamp(((v3 - v4) / 255) * enb, -1, 1);
      self._updateManeuverLabel();
    }

    function pushSerial(text, newline) {
      var str = text === undefined ? '' : String(text);
      self.serialCurr += str;
      if (newline) {
        self.serialLines.push(self.serialCurr);
        self.serialCurr = '';
        if (self.serialLines.length > 80) {
          self.serialLines.splice(0, self.serialLines.length - 80);
        }
      }
      self.serialDirty = true;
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
        Object.keys(obj).forEach(function (k) {
          if (obj[k] !== undefined) exportedPins[k] = obj[k];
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
        if (pin === undefined || pin === null || pin === false) return 1023;
        var idx = Number(pin);
        if (isNaN(idx)) return 1023;
        if (idx >= 14 && idx <= 21) idx -= 14;
        if (idx < 0 || idx > 7) return 1023;
        everReadPins[idx] = true;
        return self._readIRSensor(idx);
      },

      digitalRead: function (pin) {
        if (pin === undefined || pin === null) return 1;
        var p = Number(pin);
        if (isNaN(p)) return 1;
        if (p >= 14 && p <= 21) {
          var aIdx = p - 14;
          everReadPins[aIdx] = true;
          return self._readIRSensor(aIdx) < 500 ? 0 : 1;
        }
        return pinState[pin] ? 1 : 0;
      },

      pulseIn: function () {
        var cm = self._readUltrasonicCm();
        return Math.round(cm * 58);
      },

      delay: function (ms) {
        ensureAlive();
        var waitMs = Math.max(0, Number(ms) || 0);
        if (waitMs === 0) {
          return new Promise(function (resolve, reject) {
            self.pendingTimers.push({ targetMs: self.simClockMs, resolve: resolve, reject: reject });
          });
        }
        return new Promise(function (resolve, reject) {
          self.pendingTimers.push({ targetMs: self.simClockMs + waitMs, resolve: resolve, reject: reject });
        });
      },

      delayMicroseconds: function (us) {
        ensureAlive();
        var ms = Math.max(0, (Number(us) || 0) / 1000);
        if (ms < 0.5) return Promise.resolve();
        return hw.delay(ms);
      },

      guard: function () {
        ensureAlive();
        guardSteps++;
        if (guardSteps >= 400) {
          guardSteps = 0;
          return hw.delay(1);
        }
        return Promise.resolve();
      },

      millis: function () {
        return Math.floor(self.simClockMs);
      },

      micros: function () {
        return Math.floor(self.simClockMs * 1000);
      },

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
      min: Math.min,
      max: Math.max,
      sq: function (x) { return x * x; },
      sqrt: Math.sqrt,
      pow: Math.pow,
      sin: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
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
      this.active = false;
      this.robot.leftPower = 0;
      this.robot.rightPower = 0;
      this.robot.maneuver = 'ERRO INICIALIZAÇÃO';
      this._drawFrame();
      this.onStatus({ ok: false, message: formatRuntimeError(err), meta: compiled.meta });
      return { ok: false, error: err.message || String(err), meta: compiled.meta };
    }

    this.onStatus({
      ok: true,
      message: 'Executando ao vivo · ' + compiled.meta.driver + ' · ' + formatSensorSummary(this.robot.sensorPins),
      meta: compiled.meta
    });

    // Launch sketch loop asynchronously
    (async function runSketch() {
      try {
        await program.setup();
        while (true) {
          ensureAlive();
          guardSteps = 0;
          await program.loop();
          syncRuntimeSensors();
          // Yield at least one simulation tick (~25 ms) between loop iterations
          await hw.delay(25);
        }
      } catch (err) {
        if (err && err.isRoboStormAbort) return;
        self.active = false;
        self.robot.leftPower = 0;
        self.robot.rightPower = 0;
        self.robot.maneuver = 'ERRO EXECUÇÃO';
        self._drawFrame();
        self.onTelemetry({
          leftPower: 0,
          rightPower: 0,
          maneuver: 'ERRO EXECUÇÃO',
          sensors: self._buildSensorTelemetry(),
          hasUltrasonic: self.robot.hasUltrasonic,
          distanceCm: self.robot.lastDistanceCm
        });
        self.onStatus({ ok: false, message: formatRuntimeError(err), meta: compiled.meta });
      }
    })();

    if (!this.rafId) {
      this.lastFrameTs = performance.now();
      this._tick(this.lastFrameTs);
    }

    return { ok: true, meta: compiled.meta };
  };

  RoboStormSimulator.prototype._updateManeuverLabel = function () {
    var l = this.robot.leftPower;
    var r = this.robot.rightPower;
    var eps = 0.06;
    if (Math.abs(l) < eps && Math.abs(r) < eps) {
      this.robot.maneuver = 'PARADO';
    } else if (l > eps && r > eps) {
      if (Math.abs(l - r) < 0.12) this.robot.maneuver = 'FRENTE';
      else this.robot.maneuver = l > r ? 'CURVA DIREITA' : 'CURVA ESQUERDA';
    } else if (l < -eps && r < -eps) {
      this.robot.maneuver = 'RÉ';
    } else if (l > eps && r < -eps) {
      this.robot.maneuver = 'GIRAR DIREITA';
    } else if (l < -eps && r > eps) {
      this.robot.maneuver = 'GIRAR ESQUERDA';
    } else if (l > eps || r > eps) {
      this.robot.maneuver = l > r ? 'DIREITA' : 'ESQUERDA';
    } else {
      this.robot.maneuver = 'RÉ PARCIAL';
    }
  };

  RoboStormSimulator.prototype._stepPhysics = function (dtSim) {
    var vL = this.robot.leftPower * MAX_WHEEL_SPEED;
    var vR = this.robot.rightPower * MAX_WHEEL_SPEED;
    var v = (vL + vR) * 0.5;
    var omega = (vL - vR) / WHEELBASE;

    if (!this.dragTarget || this.dragTarget.kind !== 'robot') {
      this.robot.theta += omega * dtSim;
      this.robot.x += Math.cos(this.robot.theta) * v * dtSim;
      this.robot.y += Math.sin(this.robot.theta) * v * dtSim;

      this.robot.x = clamp(this.robot.x, 22, ARENA_W - 22);
      this.robot.y = clamp(this.robot.y, 22, ARENA_H - 22);

      // Push/collide with obstacles
      for (var i = 0; i < this.obstacles.length; i++) {
        var ob = this.obstacles[i];
        var dx = this.robot.x - ob.x;
        var dy = this.robot.y - ob.y;
        var minDist = 20 + ob.w * 0.45;
        var dist = Math.hypot(dx, dy) || 0.001;
        if (dist < minDist) {
          var overlap = minDist - dist;
          var nx = dx / dist;
          var ny = dy / dist;
          if (ob.movable) {
            ob.x = clamp(ob.x - nx * overlap * 0.75, 22, ARENA_W - 22);
            ob.y = clamp(ob.y - ny * overlap * 0.75, 22, ARENA_H - 22);
            this.robot.x = clamp(this.robot.x + nx * overlap * 0.25, 22, ARENA_W - 22);
            this.robot.y = clamp(this.robot.y + ny * overlap * 0.25, 22, ARENA_H - 22);
          } else {
            this.robot.x += nx * overlap;
            this.robot.y += ny * overlap;
          }
        }
      }

      // Record breadcrumb trail
      var trail = this.robot.trail;
      var last = trail[trail.length - 1];
      if (!last || Math.hypot(this.robot.x - last.x, this.robot.y - last.y) > 4) {
        trail.push({ x: this.robot.x, y: this.robot.y });
        if (trail.length > 160) trail.shift();
      }
    }

    // Keep sensors refreshed for live telemetry even if loop isn't reading all channels
    var activePins = this.robot.sensorPins || [];
    for (var s = 0; s < activePins.length; s++) {
      this._readIRSensor(activePins[s]);
    }
    if (this.robot.hasUltrasonic) {
      this._readUltrasonicCm();
    }
  };

  RoboStormSimulator.prototype._tick = function (now) {
    var self = this;
    if (!this.active) {
      this.rafId = 0;
      return;
    }

    var rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;

    if (!this.paused) {
      var dtSim = rawDt * this.simSpeed;
      this.simClockMs += dtSim * 1000;

      // Wake up pending Arduino delay() timers whose simClockMs elapsed
      if (this.pendingTimers.length) {
        var remaining = [];
        for (var i = 0; i < this.pendingTimers.length; i++) {
          var t = this.pendingTimers[i];
          if (this.simClockMs >= t.targetMs) {
            t.resolve();
          } else {
            remaining.push(t);
          }
        }
        this.pendingTimers = remaining;
      }

      this._stepPhysics(dtSim);
    }

    this._drawFrame();

    if (now - this.lastTelemetryFlush > 70) {
      this.lastTelemetryFlush = now;
      this.onTelemetry({
        leftPower: this.robot.leftPower,
        rightPower: this.robot.rightPower,
        maneuver: this.paused ? 'PAUSADO' : this.robot.maneuver,
        sensors: this._buildSensorTelemetry(),
        hasUltrasonic: this.robot.hasUltrasonic,
        distanceCm: this.robot.lastDistanceCm
      });
    }

    if (this.serialDirty && now - this.lastSerialFlush > 110) {
      this.serialDirty = false;
      this.lastSerialFlush = now;
      var text = this.serialLines.join('\n') + (this.serialCurr ? (this.serialLines.length ? '\n' : '') + this.serialCurr : '');
      this.onSerial(text);
    }

    this.rafId = requestAnimationFrame(function (ts) { self._tick(ts); });
  };

  RoboStormSimulator.prototype._drawFrame = function () {
    var ctx = this.ctx;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var targetW = Math.round(ARENA_W * dpr);
    var targetH = Math.round(ARENA_H * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Arena surface
    ctx.drawImage(this.arenaCanvas, 0, 0);

    // 2. Subtle reference grid (visual only)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    for (var gx = 40; gx < ARENA_W; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, ARENA_H);
      ctx.stroke();
    }
    for (var gy = 40; gy < ARENA_H; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(ARENA_W, gy);
      ctx.stroke();
    }

    // 3. Breadcrumb trail
    if (this.robot.trail.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.robot.trail[0].x, this.robot.trail[0].y);
      for (var t = 1; t < this.robot.trail.length; t++) {
        ctx.lineTo(this.robot.trail[t].x, this.robot.trail[t].y);
      }
      ctx.stroke();
    }

    // 4. Obstacles / Sumô rival
    for (var i = 0; i < this.obstacles.length; i++) {
      var ob = this.obstacles[i];
      ctx.save();
      ctx.translate(ob.x, ob.y);
      ctx.fillStyle = '#FF5A1F';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-ob.w / 2, -ob.h / 2, ob.w, ob.h);
      ctx.strokeRect(-ob.w / 2, -ob.h / 2, ob.w, ob.h);
      ctx.fillStyle = '#fff';
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ob.label || 'OBS', 0, 0);
      ctx.restore();
    }

    // 5. Ultrasonic cone if used by code
    if (this.robot.hasUltrasonic) {
      ctx.save();
      ctx.translate(this.robot.x, this.robot.y);
      ctx.rotate(this.robot.theta);
      var rayPx = Math.min(240, this.robot.lastDistanceCm / 0.45);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(22 + rayPx, -rayPx * 0.22);
      ctx.lineTo(22 + rayPx, rayPx * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 6. Robot chassis & wheels
    ctx.save();
    ctx.translate(this.robot.x, this.robot.y);
    ctx.rotate(this.robot.theta);

    function wheelColor(p) {
      if (p > 0.06) return '#10B981';
      if (p < -0.06) return '#FF5A1F';
      return '#64748B';
    }

    // Left wheel (top in local coords because -y is robot's left when facing +x)
    ctx.fillStyle = wheelColor(this.robot.leftPower);
    ctx.fillRect(-13, -21, 22, 6);
    // Right wheel (+y is robot's right)
    ctx.fillStyle = wheelColor(this.robot.rightPower);
    ctx.fillRect(-13, 15, 22, 6);

    // Body
    ctx.fillStyle = '#0F1C2E';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.fillRect(-16, -15, 34, 30);
    ctx.strokeRect(-16, -15, 34, 30);

    // Front bumper / sensor bar
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(16, -18, 8, 36);

    // Direction arrow
    ctx.fillStyle = '#FF5A1F';
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-3, -7);
    ctx.lineTo(-3, 7);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // 7. IR Sensors at exact world reading positions
    var sensorPositions = this._getSensorWorldPositions(this.robot.sensorPins);
    for (var s = 0; s < sensorPositions.length; s++) {
      var sp = sensorPositions[s];
      var val = this.robot.sensorValues[sp.pin] !== undefined ? this.robot.sensorValues[sp.pin] : 900;
      var isWhite = val < 500;
      if (Math.abs(sp.fwd - 22) > 4 || Math.abs(sp.lat) > 20) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(this.robot.x, this.robot.y);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = isWhite ? '#38BDF8' : '#0f172a';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = isWhite ? '#ffffff' : '#94a3b8';
      ctx.stroke();
    }

    ctx.restore();
    this._drawXray();
  };

  RoboStormSimulator.prototype._drawXray = function () {
    if (!this.xrayCtx || !this.xrayCanvas) return;
    var ctx = this.xrayCtx;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var targetW = Math.round(XRAY_W * dpr);
    var targetH = Math.round(XRAY_H * dpr);
    if (this.xrayCanvas.width !== targetW || this.xrayCanvas.height !== targetH) {
      this.xrayCanvas.width = targetW;
      this.xrayCanvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Blueprint background
    ctx.fillStyle = '#07111e';
    ctx.fillRect(0, 0, XRAY_W, XRAY_H);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (var gx = 16; gx < XRAY_W; gx += 16) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, XRAY_H);
      ctx.stroke();
    }
    for (var gy = 16; gy < XRAY_H; gy += 16) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(XRAY_W, gy);
      ctx.stroke();
    }

    // Center crosshairs
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(XRAY_CX, 22);
    ctx.lineTo(XRAY_CX, XRAY_H - 18);
    ctx.moveTo(16, XRAY_CY);
    ctx.lineTo(XRAY_W - 16, XRAY_CY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Orientation labels
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '700 9.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('▲ FRENTE', XRAY_CX, 14);
    ctx.fillText('▼ TRÁS', XRAY_CX, XRAY_H - 7);
    ctx.textAlign = 'left';
    ctx.fillText('ESQ', 8, XRAY_CY - 5);
    ctx.textAlign = 'right';
    ctx.fillText('DIR', XRAY_W - 8, XRAY_CY - 5);

    // 2. Chassis X-Ray silhouette (robot facing UP: -y = forward, +x = right)
    var s = XRAY_SCALE;

    function wheelClr(p) {
      if (p > 0.06) return '#10B981';
      if (p < -0.06) return '#FF5A1F';
      return '#475569';
    }

    function drawWheel(latCenter, power, label) {
      var wx = XRAY_CX + latCenter * s - 11;
      var wy = XRAY_CY - 12 * s;
      var ww = 22;
      var wh = 24 * s;
      var clr = wheelClr(power);
      ctx.fillStyle = 'rgba(15, 28, 46, 0.85)';
      ctx.strokeStyle = clr;
      ctx.lineWidth = 2;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeRect(wx, wy, ww, wh);

      ctx.fillStyle = clr;
      ctx.font = '700 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var arrow = power > 0.06 ? '▲' : (power < -0.06 ? '▼' : '·');
      ctx.fillText(arrow, wx + ww / 2, wy + wh / 2 - 8);
      ctx.fillText(label, wx + ww / 2, wy + wh / 2 + 7);
    }

    drawWheel(-18, this.robot.leftPower, Math.round(this.robot.leftPower * 100) + '%');
    drawWheel(18, this.robot.rightPower, Math.round(this.robot.rightPower * 100) + '%');

    // Main translucent chassis
    var bodyX = XRAY_CX - 15 * s;
    var bodyY = XRAY_CY - 18 * s;
    var bodyW = 30 * s;
    var bodyH = 34 * s;
    ctx.fillStyle = 'rgba(15, 28, 46, 0.55)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.fillRect(bodyX, bodyY, bodyW, bodyH);
    ctx.strokeRect(bodyX, bodyY, bodyW, bodyH);

    // Front bumper bar reference
    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.fillRect(XRAY_CX - 18 * s, XRAY_CY - 24 * s, 36 * s, 6 * s);
    ctx.strokeRect(XRAY_CX - 18 * s, XRAY_CY - 24 * s, 36 * s, 6 * s);

    // Center Arduino MCU outline
    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(XRAY_CX - 28, XRAY_CY - 22, 56, 48);
    ctx.strokeRect(XRAY_CX - 28, XRAY_CY - 22, 56, 48);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ARDUINO', XRAY_CX, XRAY_CY - 4);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '600 8px monospace';
    ctx.fillText(this.meta.driver.indexOf('AFMotor') !== -1 ? 'AFMotor' : 'L298N', XRAY_CX, XRAY_CY + 10);

    // Ultrasonic module when active
    if (this.robot.hasUltrasonic) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(XRAY_CX - 22, XRAY_CY - 24 * s - 10, 44, 10);
      ctx.strokeRect(XRAY_CX - 22, XRAY_CY - 24 * s - 10, 44, 10);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 8.5px monospace';
      ctx.fillText('US ' + this.robot.lastDistanceCm + 'cm', XRAY_CX, XRAY_CY - 24 * s - 18);
    }

    // 3. Sensor wires & interactive handles
    var pins = this.robot.sensorPins || [];
    if (pins.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Nenhum sensor IR ativo', XRAY_CX, XRAY_CY + 58);
      ctx.restore();
      return;
    }

    for (var i = 0; i < pins.length; i++) {
      var pin = pins[i];
      var loc = this._getLocalSensorOffset(pin, pins);
      var pt = this._xrayToPoint(loc.fwd, loc.lat);
      var val = this.robot.sensorValues[pin] !== undefined ? this.robot.sensorValues[pin] : 900;
      var isWhite = val < 500;
      var isHot = this.xrayDragPin === pin || this.xrayHoverPin === pin;

      // Wire from MCU to sensor
      ctx.strokeStyle = isHot ? 'rgba(255, 90, 31, 0.85)' : (isWhite ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.3)');
      ctx.lineWidth = isHot ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(XRAY_CX, XRAY_CY - 18);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }

    for (var j = 0; j < pins.length; j++) {
      var sPin = pins[j];
      var sLoc = this._getLocalSensorOffset(sPin, pins);
      var sPt = this._xrayToPoint(sLoc.fwd, sLoc.lat);
      var sVal = this.robot.sensorValues[sPin] !== undefined ? this.robot.sensorValues[sPin] : 900;
      var sWhite = sVal < 500;
      var sHot = this.xrayDragPin === sPin || this.xrayHoverPin === sPin;
      var r = sHot ? 14 : 12;

      if (sWhite) {
        ctx.beginPath();
        ctx.arc(sPt.x, sPt.y, r + 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(sPt.x, sPt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = sWhite ? '#0EA5E9' : '#0f1c2e';
      ctx.fill();
      ctx.lineWidth = sHot ? 2.4 : 1.6;
      ctx.strokeStyle = sHot ? '#FF5A1F' : (sWhite ? '#ffffff' : '#64748b');
      ctx.stroke();

      ctx.fillStyle = sWhite ? '#ffffff' : '#e2e8f0';
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A' + sPin, sPt.x, sPt.y + 0.5);
    }

    ctx.restore();
  };

  global.RoboStormTranspiler = {
    transpileArduino: transpileArduino,
    detectMetadata: detectMetadata,
    generateCommentedArduino: generateCommentedArduino
  };
  global.RoboStormSimulator = RoboStormSimulator;
})(window);
