/* =====================================================================
   RoboStorm · Lab — Construtor Didático de Lógica Arduino
   ---------------------------------------------------------------------
   - SEM IA: o .ino é gerado por modelos fixos a partir das escolhas.
   - Avisos (regra que nunca roda, passo sem tempo...) são regras fixas.
   - "Testar" usa uma instância própria do RoboStormSimulator (robo-sim.js),
     sem tocar nos robôs/versões salvos do portal.
   - Acesso (fase de teste): botão "· Lab" no rodapé, Ctrl+Shift+L, ?lab=1
   ===================================================================== */
(function (global) {
  'use strict';

  // ==================== 1. CATÁLOGOS ====================

  var LS_KEY = 'robostorm_lab_v1';
  var VEL = { min: 100, med: 170, max: 255 };
  var MAX_PASSOS = 6;

  // fwd/lat: posição do sensor no simulador (fwd = à frente do centro, lat > 0 = lado direito)
  var SLOTS = [
    { nome: 'Frente Esq', suf: 'ESQ', vn: 'Esq', x: 62, y: 58, fwd: 22, lat: -12 },
    { nome: 'Frente Centro', suf: 'CENTRO', vn: 'Centro', x: 110, y: 46, fwd: 25, lat: 0 },
    { nome: 'Frente Dir', suf: 'DIR', vn: 'Dir', x: 158, y: 58, fwd: 22, lat: 12 }
  ];

  var TIPOS = {
    ir: { nome: 'IR TCRT5000', curto: 'IR', modos: ['analog', 'digital'], sim: 'tcrt5000', desc: 'Vê preto ou branco no chão' },
    us: { nome: 'Ultrassom HC-SR04', curto: 'US', modos: ['cm'], sim: 'hcsr04', desc: 'Mede a distância até a frente' },
    bumper: { nome: 'Bumper (fim de curso)', curto: 'BMP', modos: ['digital'], sim: 'bumper', desc: 'Detecta quando encosta' }
  };

  var MODOS = {
    analog: { nome: 'Analógico', fn: 'analogRead' },
    digital: { nome: 'Digital', fn: 'digitalRead' },
    cm: { nome: 'Distância cm', fn: 'pulseIn' }
  };

  var TESTES = {
    ir: [['preto', 'vê preto'], ['branco', 'vê branco']],
    us: [['perto', 'mais perto que'], ['longe', 'mais longe que']],
    bumper: [['press', 'encostou'], ['solto', 'solto']]
  };

  var ACOES = {
    frente: { nome: 'Frente', ic: '↑' },
    re: { nome: 'Ré', ic: '↓' },
    curvaEsq: { nome: 'Curva esq. (suave)', ic: '↖' },
    curvaDir: { nome: 'Curva dir. (suave)', ic: '↗' },
    giraEsq: { nome: 'Gira esq. (no eixo)', ic: '⟲' },
    giraDir: { nome: 'Gira dir. (no eixo)', ic: '⟳' },
    parar: { nome: 'Parar', ic: '■' }
  };

  var ARENAS = [
    ['segue-linha', 'Segue-Linha'],
    ['sumo', 'Sumô (borda branca)'],
    ['labirinto', 'Labirinto (paredes)'],
    ['futebol', 'Futebol (obstáculos)'],
    ['slalom', 'Slalom (cones)']
  ];

  // Pinos fixos por driver (sem conflito com os motores)
  var PINOS = {
    l298n: { bumper: [2, 3, 4], trig: '11', echo: '12', echoSim: 'D12' },
    afmotor: { bumper: [2, 9, 10], trig: 'A4', echo: 'A5', echoSim: 'A5' }
  };

  function passo(acao, vel, t) { return { acao: acao, vel: vel, t: t }; }

  var EXEMPLOS = {
    obstaculo: {
      titulo: 'Parar no obstáculo',
      meta: 'Ande para frente e pare antes de bater na parede usando só 1 sensor.',
      arena: 'labirinto',
      estado: {
        driver: 'l298n', drive: '2wd-traseira', limite: 500,
        slots: [null, { tipo: 'us', modo: 'cm' }, null],
        regras: [{ conds: [{ slot: 1, teste: 'perto', cm: 20 }], passos: [passo('parar', 170, 0)] }],
        senao: [passo('frente', 170, 0)]
      }
    },
    borda: {
      titulo: 'Desviar da borda',
      meta: 'No sumô, o centro é preto e a borda é branca: ao ver branco, dê ré e gire.',
      arena: 'sumo',
      estado: {
        driver: 'l298n', drive: '2wd-traseira', limite: 500,
        slots: [{ tipo: 'ir', modo: 'analog' }, null, { tipo: 'ir', modo: 'analog' }],
        regras: [
          { conds: [{ slot: 0, teste: 'branco' }, { slot: 2, teste: 'branco' }], passos: [passo('re', 170, 0.5), passo('giraDir', 170, 0.6)] },
          { conds: [{ slot: 0, teste: 'branco' }], passos: [passo('re', 170, 0.3), passo('giraDir', 170, 0.4)] },
          { conds: [{ slot: 2, teste: 'branco' }], passos: [passo('re', 170, 0.3), passo('giraEsq', 170, 0.4)] }
        ],
        senao: [passo('frente', 170, 0)]
      }
    },
    linha: {
      titulo: 'Segue-linha simples',
      meta: 'Dois sensores ficam um de cada lado da linha preta. Quem vê preto puxa o robô para o seu lado.',
      arena: 'segue-linha',
      estado: {
        driver: 'l298n', drive: '2wd-traseira', limite: 500,
        slots: [{ tipo: 'ir', modo: 'digital' }, null, { tipo: 'ir', modo: 'digital' }],
        regras: [
          { conds: [{ slot: 0, teste: 'preto' }], passos: [passo('giraEsq', 100, 0)] },
          { conds: [{ slot: 2, teste: 'preto' }], passos: [passo('giraDir', 100, 0)] }
        ],
        senao: [passo('frente', 170, 0)]
      }
    }
  };

  // ==================== 2. ESTADO ====================

  var seq = 1;
  function nid() { return 'r' + (seq++); }

  function clampNum(v, lo, hi, def) {
    var n = Number(v);
    if (!isFinite(n)) return def;
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function normSlot(s) {
    if (!s || !TIPOS[s.tipo]) return null;
    var t = TIPOS[s.tipo];
    return { tipo: s.tipo, modo: t.modos.indexOf(s.modo) !== -1 ? s.modo : t.modos[0] };
  }

  function normPassos(arr) {
    var out = (Array.isArray(arr) ? arr : []).slice(0, MAX_PASSOS).map(function (p) {
      return {
        acao: ACOES[p && p.acao] ? p.acao : 'parar',
        vel: Math.round(clampNum(p && p.vel, 0, 255, VEL.med)),
        t: Math.round(clampNum(p && p.t, 0, 3, 0) * 10) / 10
      };
    });
    return out.length ? out : [passo('parar', VEL.med, 0)];
  }

  function condValida(c, st) {
    if (!c) return false;
    var s = st.slots[c.slot];
    if (!s) return false;
    return TESTES[s.tipo].some(function (o) { return o[0] === c.teste; });
  }

  function normalizar(raw) {
    raw = raw || {};
    var st = {
      driver: raw.driver === 'afmotor' ? 'afmotor' : 'l298n',
      drive: raw.drive === '2wd-dianteira' ? '2wd-dianteira' : '2wd-traseira',
      limite: Math.round(clampNum(raw.limite, 0, 1023, 500)),
      arena: ARENAS.some(function (a) { return a[0] === raw.arena; }) ? raw.arena : 'segue-linha',
      aleatoria: Boolean(raw.aleatoria) && !Boolean(raw.infinita), // pista sorteada (curvas, obstáculos, largada)
      infinita: Boolean(raw.infinita), // pista infinita em paisagem
      slots: SLOTS.map(function (_, i) { return normSlot(raw.slots && raw.slots[i]); })
    };
    var temUs = false;
    st.slots = st.slots.map(function (s) {
      if (s && s.tipo === 'us') {
        if (temUs) return null;
        temUs = true;
      }
      return s;
    });
    st.regras = (Array.isArray(raw.regras) ? raw.regras : []).map(function (r) {
      var vistos = {};
      var conds = (r && Array.isArray(r.conds) ? r.conds : []).filter(function (c) {
        if (!condValida(c, st) || vistos[c.slot]) return false;
        vistos[c.slot] = true;
        return true;
      }).slice(0, 2).map(function (c) {
        return { slot: c.slot, teste: c.teste, cm: Math.round(clampNum(c.cm, 5, 100, 20)) };
      });
      return { id: nid(), conds: conds, passos: normPassos(r && r.passos) };
    }).filter(function (r) { return r.conds.length > 0; });
    st.senao = normPassos(raw.senao);
    return st;
  }

  function copiar(o) { return JSON.parse(JSON.stringify(o)); }

  function estadoExemplo(chave) {
    var ex = EXEMPLOS[chave];
    var raw = copiar(ex.estado);
    raw.arena = ex.arena;
    return normalizar(raw);
  }

  // ==================== 3. NOMES, PINOS E TEXTOS ====================

  function defNome(s, i) {
    if (s.tipo === 'ir') return 'IR_' + SLOTS[i].suf;
    if (s.tipo === 'bumper') return 'BUMPER_' + SLOTS[i].suf;
    return 'ECHO';
  }

  function varNome(s, i) {
    if (s.tipo === 'ir') return 'ir' + SLOTS[i].vn;
    if (s.tipo === 'bumper') return 'bumper' + SLOTS[i].vn;
    return 'dist';
  }

  // Pino como aparece no código (A0, 2, 12...) e como o simulador o identifica (A0, D2, D12...)
  function pinoDe(st, s, i) {
    var pp = PINOS[st.driver];
    if (s.tipo === 'ir') return { codigo: 'A' + i, sim: 'A' + i, txt: 'A' + i };
    if (s.tipo === 'bumper') return { codigo: String(pp.bumper[i]), sim: 'D' + pp.bumper[i], txt: 'D' + pp.bumper[i] };
    var lbl = function (p) { return /^\d/.test(p) ? 'D' + p : p; };
    return { codigo: pp.echo, sim: pp.echoSim, txt: lbl(pp.trig) + '/' + lbl(pp.echo) };
  }

  function rotuloSensor(st, i) {
    var s = st.slots[i];
    if (!s) return SLOTS[i].nome;
    if (s.tipo === 'us') return 'Ultrassom';
    return TIPOS[s.tipo].curto === 'BMP' ? 'Bumper ' + SLOTS[i].vn : 'IR ' + SLOTS[i].vn;
  }

  function fmtS(t) { return (Math.round(t * 10) / 10).toFixed(1).replace('.', ','); }

  function motores(p) {
    var v = p.acao === 'parar' ? 0 : p.vel;
    var lento = Math.round(v * 0.35);
    switch (p.acao) {
      case 'frente': return [v, v];
      case 're': return [-v, -v];
      case 'curvaEsq': return [lento, v];
      case 'curvaDir': return [v, lento];
      case 'giraEsq': return [-v, v];
      case 'giraDir': return [v, -v];
      default: return [0, 0];
    }
  }

  function condCodigo(c, st) {
    var s = st.slots[c.slot];
    var vn = varNome(s, c.slot);
    if (s.tipo === 'ir') {
      if (s.modo === 'analog') return c.teste === 'preto' ? vn + ' > LIMITE' : vn + ' < LIMITE';
      return vn + ' == ' + (c.teste === 'preto' ? 'HIGH' : 'LOW');
    }
    if (s.tipo === 'us') return c.teste === 'perto' ? 'dist < ' + c.cm : 'dist >= ' + c.cm;
    return vn + ' == ' + (c.teste === 'press' ? 'HIGH' : 'LOW');
  }

  function condTexto(c, st) {
    var s = st.slots[c.slot];
    if (s.tipo === 'us') return 'distância ' + (c.teste === 'perto' ? '< ' : '≥ ') + c.cm + ' cm';
    var t = TESTES[s.tipo].filter(function (o) { return o[0] === c.teste; })[0];
    return rotuloSensor(st, c.slot) + ' ' + (t ? t[1] : c.teste);
  }

  // ==================== 4. AVISOS (regras fixas, sem IA) ====================

  // a verdadeira ⇒ b verdadeira ?
  function implica(a, b) {
    if (a.slot !== b.slot || a.teste !== b.teste) return false;
    if (a.teste === 'perto') return a.cm <= b.cm;
    if (a.teste === 'longe') return a.cm >= b.cm;
    return true;
  }

  function contraditoria(r) {
    if (r.conds.length < 2) return false;
    var a = r.conds[0], b = r.conds[1];
    if (a.slot !== b.slot) return false;
    if (a.teste === b.teste) return false;
    if (a.teste === 'perto' && b.teste === 'longe') return a.cm <= b.cm;
    if (a.teste === 'longe' && b.teste === 'perto') return b.cm <= a.cm;
    return true;
  }

  function calcularAvisos(st) {
    var porRegra = {};
    var porPasso = {};
    st.regras.forEach(function (rj, j) {
      var lista = [];
      if (contraditoria(rj)) {
        lista.push('Nunca roda: as duas condições não podem ser verdadeiras ao mesmo tempo.');
      } else {
        for (var i = 0; i < j; i++) {
          var ri = st.regras[i];
          var sombra = ri.conds.every(function (ci) {
            return rj.conds.some(function (cj) { return implica(cj, ci); });
          });
          if (sombra) {
            lista.push('Nunca roda: sempre que ela é verdadeira, a Regra ' + (i + 1) + ' (acima) também é — e a de cima vence. Suba esta regra.');
            break;
          }
        }
      }
      porRegra[rj.id] = lista;
    });
    function verPassos(rid, passos) {
      passos.forEach(function (p, j) {
        if (j < passos.length - 1 && p.t === 0) {
          porPasso[rid + ':' + j] = 'Sem tempo: o passo seguinte substitui este na mesma hora. Dê um tempo (ex.: 0,5 s).';
        }
      });
    }
    st.regras.forEach(function (r) { verPassos(r.id, r.passos); });
    verPassos('senao', st.senao);
    return { regra: porRegra, passo: porPasso };
  }

  // ==================== 5. GERADOR DO .INO (modelos fixos) ====================

  function sensoresMontados(st) {
    var out = [];
    st.slots.forEach(function (s, i) { if (s) out.push({ s: s, i: i }); });
    return out;
  }

  // Alinha o comentário na coluna n (sempre com pelo menos 2 espaços antes do //)
  function pad(txt, n) {
    txt += '  ';
    while (txt.length < n) txt += ' ';
    return txt;
  }

  // Retorna linhas { t: texto, k: [chaves, da mais específica à mais geral], m: marcador só p/ simulador }
  function gerar(st) {
    var L = [];
    var reg = 'reg:topo';
    function add(t) {
      var ks = Array.prototype.slice.call(arguments, 1);
      if (ks.indexOf(reg) === -1) ks.push(reg);
      L.push({ t: t, k: ks });
    }
    function marca(ri, pj, ms, k) { L.push({ t: '__rsLab.m(' + ri + ', ' + pj + ', ' + ms + ');', k: [k, reg], m: true }); }
    function cabec(n, titulo) {
      add('// ==================================================');
      add('// (' + n + ') ' + titulo);
      add('// ==================================================');
    }

    var sens = sensoresMontados(st);
    var temUs = sens.some(function (x) { return x.s.tipo === 'us'; });
    var temAnalog = sens.some(function (x) { return x.s.tipo === 'ir' && x.s.modo === 'analog'; });
    var af = st.driver === 'afmotor';
    var pp = PINOS[st.driver];

    // (1) TOPO
    cabec(1, 'TOPO: bibliotecas, pinos e constantes');
    if (af) {
      add('#include <AFMotor.h>', 'driver');
      add(pad('AF_DCMotor motorE(1);', 26) + '// motor esquerdo no borne M1', 'driver');
      add(pad('AF_DCMotor motorD(3);', 26) + '// motor direito no borne M3', 'driver');
    } else {
      add('// Ponte H L298N', 'driver');
      add(pad('#define ENA 5', 20) + '// força do motor esquerdo (PWM)', 'driver');
      add(pad('#define IN1 7', 20) + '// direção do motor esquerdo', 'driver');
      add('#define IN2 8', 'driver');
      add(pad('#define ENB 6', 20) + '// força do motor direito (PWM)', 'driver');
      add(pad('#define IN3 9', 20) + '// direção do motor direito', 'driver');
      add('#define IN4 10', 'driver');
    }
    if (sens.length) {
      add('');
      add('// Sensores');
      sens.forEach(function (x) {
        var k = 'sen:' + x.i;
        var pin = pinoDe(st, x.s, x.i);
        if (x.s.tipo === 'us') {
          add(pad('#define TRIG ' + pp.trig, 20) + '// ultrassom: dispara o som', k);
          add(pad('#define ECHO ' + pp.echo, 20) + '// ultrassom: recebe o eco', k);
        } else {
          add(pad('#define ' + defNome(x.s, x.i) + ' ' + pin.codigo, 20) + '// ' + TIPOS[x.s.tipo].nome + ' (' + SLOTS[x.i].nome + ')', k);
        }
      });
    }
    if (temAnalog) {
      add(pad('#define LIMITE ' + st.limite, 20) + '// acima = preto, abaixo = branco', 'limite');
    }
    add('');

    // (2) SETUP
    reg = 'reg:setup';
    cabec(2, 'SETUP: roda uma vez, ao ligar');
    add('void setup() {');
    if (!af) {
      ['ENA', 'IN1', 'IN2', 'ENB', 'IN3', 'IN4'].forEach(function (p) {
        add('  pinMode(' + p + ', OUTPUT);', 'driver');
      });
    }
    sens.forEach(function (x) {
      var k = 'sen:' + x.i;
      if (x.s.tipo === 'us') {
        add('  pinMode(TRIG, OUTPUT);', k);
        add('  pinMode(ECHO, INPUT);', k);
      } else {
        add('  pinMode(' + defNome(x.s, x.i) + ', INPUT);', k);
      }
    });
    add(pad('  Serial.begin(9600);', 26) + '// abre o Monitor Serial', 'serial');
    add('}');
    add('');

    // (3) LOOP
    reg = 'reg:loop';
    cabec(3, 'LOOP: repete para sempre');
    add('void loop() {');
    if (sens.length) {
      add('  // 1º: lê todos os sensores (uma vez por volta)', 'leitura');
      sens.forEach(function (x) {
        var k = 'sen:' + x.i;
        var vn = varNome(x.s, x.i);
        if (x.s.tipo === 'us') add('  int dist = lerDistancia();', k, 'dist');
        else if (x.s.tipo === 'ir' && x.s.modo === 'analog') add('  int ' + vn + ' = analogRead(' + defNome(x.s, x.i) + ');', k);
        else add('  int ' + vn + ' = digitalRead(' + defNome(x.s, x.i) + ');', k);
      });
      add('');
    }

    function linhasPassos(passos, ind, rid, ri) {
      passos.forEach(function (p, j) {
        var k = 'passo:' + rid + ':' + j;
        var mv = motores(p);
        var ms = Math.round(p.t * 1000);
        marca(ri, j, ms, k);
        add(pad(ind + 'mover(' + mv[0] + ', ' + mv[1] + ');', 28) + '// Passo ' + (j + 1) + ': ' + ACOES[p.acao].nome, k, 'mover', rid === 'senao' ? 'senao' : 'regra:' + rid);
        if (ms > 0) {
          add(pad(ind + 'delay(' + ms + ');', 28) + '// segura ' + fmtS(p.t) + ' s (sensores NÃO são lidos)', k, 'delay', rid === 'senao' ? 'senao' : 'regra:' + rid);
        }
      });
    }

    if (!st.regras.length) {
      add('  // Sem regras ainda: o robô sempre faz o "Senão"', 'senao');
      linhasPassos(st.senao, '  ', 'senao', -1);
    } else {
      add('  // 2º: decide. A PRIMEIRA regra verdadeira vence.', 'prioridade');
      st.regras.forEach(function (r, i) {
        var cond = r.conds.map(function (c) { return condCodigo(c, st); }).join(' && ');
        var head = (i === 0 ? '  if (' : '  } else if (') + cond + ') {';
        var ks = ['regra:' + r.id];
        r.conds.forEach(function (c) { ks.push('sen:' + c.slot); });
        ks.push('prioridade');
        add.apply(null, [pad(head, 28) + '// Regra ' + (i + 1)].concat(ks));
        linhasPassos(r.passos, '    ', r.id, i);
      });
      add(pad('  } else {', 28) + '// Senão: nenhuma regra acima', 'senao', 'prioridade');
      linhasPassos(st.senao, '    ', 'senao', -1);
      add('  }', 'prioridade');
    }
    add('}');
    add('');

    // (4) FUNÇÕES AUXILIARES
    reg = 'reg:aux';
    cabec(4, 'FUNÇÕES AUXILIARES');
    add('// mover(esq, dir): -255 = ré total · 0 = parado · 255 = frente total', 'mover');
    add('void mover(int esq, int dir) {', 'mover');
    if (af) {
      add('  motorE.setSpeed(abs(esq));', 'mover', 'driver');
      add('  if (esq > 0) motorE.run(FORWARD);', 'mover', 'driver');
      add('  else if (esq < 0) motorE.run(BACKWARD);', 'mover', 'driver');
      add('  else motorE.run(RELEASE);', 'mover', 'driver');
      add('');
      add('  motorD.setSpeed(abs(dir));', 'mover', 'driver');
      add('  if (dir > 0) motorD.run(FORWARD);', 'mover', 'driver');
      add('  else if (dir < 0) motorD.run(BACKWARD);', 'mover', 'driver');
      add('  else motorD.run(RELEASE);', 'mover', 'driver');
    } else {
      add('  // Motor esquerdo: IN1/IN2 = sentido, ENA = força', 'mover', 'driver');
      add('  if (esq >= 0) {', 'mover');
      add('    digitalWrite(IN1, HIGH);', 'mover', 'driver');
      add('    digitalWrite(IN2, LOW);', 'mover', 'driver');
      add('  } else {', 'mover');
      add('    digitalWrite(IN1, LOW);', 'mover', 'driver');
      add('    digitalWrite(IN2, HIGH);', 'mover', 'driver');
      add('  }', 'mover');
      add('  analogWrite(ENA, abs(esq));', 'mover', 'driver');
      add('');
      add('  // Motor direito: IN3/IN4 = sentido, ENB = força', 'mover', 'driver');
      add('  if (dir >= 0) {', 'mover');
      add('    digitalWrite(IN3, HIGH);', 'mover', 'driver');
      add('    digitalWrite(IN4, LOW);', 'mover', 'driver');
      add('  } else {', 'mover');
      add('    digitalWrite(IN3, LOW);', 'mover', 'driver');
      add('    digitalWrite(IN4, HIGH);', 'mover', 'driver');
      add('  }', 'mover');
      add('  analogWrite(ENB, abs(dir));', 'mover', 'driver');
    }
    add('}', 'mover');
    if (temUs) {
      add('');
      add('// lerDistancia(): devolve a distância em cm até o obstáculo', 'dist');
      add('int lerDistancia() {', 'dist');
      add('  digitalWrite(TRIG, LOW);', 'dist');
      add('  delayMicroseconds(2);', 'dist');
      add(pad('  digitalWrite(TRIG, HIGH);', 30) + '// pulso de 10 µs', 'dist');
      add('  delayMicroseconds(10);', 'dist');
      add('  digitalWrite(TRIG, LOW);', 'dist');
      add(pad('  long tempo = pulseIn(ECHO, HIGH, 30000);', 44) + '// tempo do eco (µs)', 'dist');
      add(pad('  if (tempo == 0) return 999;', 44) + '// sem eco: nada à frente', 'dist');
      add(pad('  return tempo / 58;', 44) + '// µs ÷ 58 = cm', 'dist');
      add('}', 'dist');
    }

    var vis = L.filter(function (l) { return !l.m; });
    return {
      linhas: vis,
      ide: vis.map(function (l) { return l.t; }).join('\n') + '\n',
      sim: L.map(function (l) { return l.t; }).join('\n') + '\n',
      regraIds: st.regras.map(function (r) { return r.id; })
    };
  }

  function hwParaSim(st) {
    return {
      driveId: st.drive,
      driveCustomized: true,
      sensorsCustomized: true,
      sensors: sensoresMontados(st).map(function (x) {
        var sl = SLOTS[x.i];
        return {
          uid: 'lab' + x.i,
          typeId: TIPOS[x.s.tipo].sim,
          pin: pinoDe(st, x.s, x.i).sim,
          mode: x.s.tipo === 'us' ? 'pulse' : (x.s.tipo === 'bumper' ? 'digital' : x.s.modo),
          fwd: x.s.tipo === 'ir' ? sl.fwd : 26,
          lat: x.s.tipo === 'ir' ? sl.lat : Math.round(sl.lat * 0.8),
          angleDeg: 0
        };
      })
    };
  }

  // ==================== 6. CARTÕES "O QUE FAZ / ONDE COLOCAR" ====================

  function cartao(k, st) {
    var af = st.driver === 'afmotor';
    var m;
    if (k === 'reg:topo') return { t: '(1) Topo do arquivo', f: 'Prepara o programa: inclui bibliotecas, dá apelidos aos pinos com #define e guarda constantes. Nada aqui é executado.', o: 'Bem no começo do .ino, antes de void setup().' };
    if (k === 'reg:setup') return { t: '(2) void setup()', f: 'Roda uma única vez quando o Arduino liga ou é resetado. Aqui cada pino é configurado como entrada (INPUT) ou saída (OUTPUT).', o: 'Logo abaixo do topo. Só existe um setup() por programa.' };
    if (k === 'reg:loop') return { t: '(3) void loop()', f: 'Repete para sempre, centenas de vezes por segundo. Em cada volta: lê os sensores e decide o que fazer.', o: 'Depois do setup(). Só existe um loop() por programa.' };
    if (k === 'reg:aux') return { t: '(4) Funções auxiliares', f: 'Blocos com nome próprio que o loop() chama. Evitam repetir as mesmas linhas em cada regra.', o: 'No fim do arquivo. A Arduino IDE aceita funções antes ou depois do loop().' };
    if (k === 'driver') {
      return af
        ? { t: 'Shield AFMotor (L293D)', f: 'A biblioteca AFMotor controla a shield. AF_DCMotor motorE(1) cria o motor ligado no borne M1; setSpeed() define a força (0 a 255) e run() o sentido.', o: '#include e AF_DCMotor no topo. Instale antes: Ferramentas › Gerenciar Bibliotecas › "Adafruit Motor Shield library" (V1).' }
        : { t: 'Ponte H L298N', f: 'Cada motor usa 2 pinos de sentido (IN) e 1 de força PWM (EN). IN1 = HIGH e IN2 = LOW gira para frente; invertendo, gira para trás.', o: '#define no topo e pinMode(..., OUTPUT) no setup().' };
    }
    if ((m = /^sen:(\d)$/.exec(k))) {
      var i = Number(m[1]);
      var s = st.slots[i];
      if (!s) return { t: 'Slot ' + SLOTS[i].nome + ' (vazio)', f: 'Clique para colocar um sensor aqui.', o: 'Cada sensor gera um #define no topo, um pinMode no setup() e uma leitura no começo do loop().' };
      var pin = pinoDe(st, s, i);
      var base = rotuloSensor(st, i) + ' · ' + pin.txt;
      var onde = '#define no topo, pinMode no setup() e a leitura no começo do loop().';
      if (s.tipo === 'ir' && s.modo === 'analog') return { t: base, f: 'analogRead devolve de 0 a 1023. No chão branco a luz volta e o valor fica baixo (~130); no preto fica alto (~850). O LIMITE separa os dois.', o: onde };
      if (s.tipo === 'ir') return { t: base, f: 'digitalRead devolve só HIGH (1) ou LOW (0). O próprio módulo compara com o potenciômetro azul: preto = HIGH, branco = LOW.', o: onde };
      if (s.tipo === 'us') return { t: base, f: 'lerDistancia() dispara um som no TRIG e mede com pulseIn quanto tempo o eco leva para voltar no ECHO. Tempo ÷ 58 = centímetros.' + (af ? ' Com a shield AFMotor quase todos os pinos digitais ficam ocupados, por isso o ultrassom usa A4 e A5 (pinos analógicos também funcionam como digitais).' : ''), o: onde + ' A função lerDistancia() fica na seção (4).' };
      return { t: base, f: 'É um botão: digitalRead devolve HIGH quando encosta. Ligue um resistor de 10 kΩ do pino para o GND (pull-down) para ler LOW quando solto.', o: onde };
    }
    if (k === 'limite') return { t: 'LIMITE = ' + st.limite, f: 'Valor que separa preto de branco no analogRead: acima = preto, abaixo = branco. Meça seu sensor no Monitor Serial e ajuste.', o: 'No topo, como #define. Mudar aqui muda todas as regras de uma vez.' };
    if (k === 'leitura') return { t: 'Ler antes de decidir', f: 'Todos os sensores são lidos uma vez no começo do loop() e guardados em variáveis. Assim todas as regras olham para a mesma "foto" do momento.', o: 'Primeiras linhas dentro do loop().' };
    if (k === 'prioridade') return { t: 'if / else if / else', f: 'O Arduino testa as regras de cima para baixo e executa só a PRIMEIRA verdadeira; as de baixo são puladas. Por isso regras com duas condições (E) vêm antes das de uma.', o: 'Dentro do loop(), depois das leituras.' };
    if (k === 'senao') return { t: 'Senão (else)', f: 'Executa quando nenhuma regra acima é verdadeira. É o comportamento padrão do robô.', o: 'Último bloco da cadeia if / else, dentro do loop().' };
    if ((m = /^regra:(.+)$/.exec(k))) {
      var idx = -1;
      st.regras.forEach(function (r, j) { if (r.id === m[1]) idx = j; });
      if (idx < 0) return null;
      var r = st.regras[idx];
      var txt = r.conds.map(function (c) { return condTexto(c, st); }).join(' E ');
      return {
        t: 'Regra ' + (idx + 1),
        f: 'Se ' + txt + ', faz ' + r.passos.length + (r.passos.length > 1 ? ' passos em sequência.' : ' passo.') +
          (idx === 0 ? ' Vira um if (...).' : ' Vira um else if (...): só é testada se as regras acima forem falsas.') +
          (r.conds.length > 1 ? ' && significa E: as duas condições precisam ser verdadeiras.' : ''),
        o: 'Dentro do loop(), na cadeia de decisões.'
      };
    }
    if ((m = /^passo:(.+):(\d+)$/.exec(k))) {
      var passos = m[1] === 'senao' ? st.senao : ((st.regras.filter(function (r) { return r.id === m[1]; })[0] || {}).passos || []);
      var j = Number(m[2]);
      var p = passos[j];
      if (!p) return null;
      var mv = motores(p);
      var ms = Math.round(p.t * 1000);
      var ultimo = j === passos.length - 1;
      return {
        t: 'Passo ' + (j + 1) + ' · ' + ACOES[p.acao].nome,
        f: 'mover(' + mv[0] + ', ' + mv[1] + ') coloca o motor esquerdo em ' + mv[0] + ' e o direito em ' + mv[1] + '.' +
          (ms > 0 ? ' delay(' + ms + ') segura a manobra por ' + fmtS(p.t) + ' s: nesse tempo o Arduino só espera e NÃO lê os sensores.' :
            (ultimo ? ' Sem delay: a manobra continua até a próxima volta do loop(), que lê os sensores de novo.' : ' Sem delay, o passo seguinte substitui este imediatamente.')),
        o: 'Dentro das chaves { } da regra, na ordem dos passos.'
      };
    }
    if (k === 'mover') return { t: 'mover(esq, dir)', f: 'Função auxiliar que transforma dois números em sinais para o driver: positivo = frente, negativo = ré, 0 = parado. Assim cada regra usa 1 linha em vez de 8.', o: 'Seção (4), no fim do arquivo. É chamada de dentro do loop().' };
    if (k === 'delay') return { t: 'delay(ms)', f: 'Pausa o programa inteiro (1000 ms = 1 s). Os motores continuam como estavam, mas nenhum sensor é lido até o delay acabar.', o: 'Logo depois do mover() que você quer manter.' };
    if (k === 'dist') return { t: 'lerDistancia()', f: 'Função que cuida do ultrassom: pulso no TRIG, mede o eco com pulseIn e converte para cm. Se não volta eco, devolve 999 (nada à frente).', o: 'Seção (4). No loop() basta: int dist = lerDistancia();' };
    if (k === 'serial') return { t: 'Serial.begin(9600)', f: 'Abre a comunicação com o computador. Escreva Serial.println(irEsq); no loop() para ver os valores no Monitor Serial (lupa no canto da IDE).', o: 'Dentro do setup().' };
    return null;
  }

  // ==================== 7. INTERFACE ====================

  if (typeof document === 'undefined') {
    global.RoboStormLab = { gerar: gerar, normalizar: normalizar, estadoExemplo: estadoExemplo, hwParaSim: hwParaSim, calcularAvisos: calcularAvisos, EXEMPLOS: EXEMPLOS };
    return;
  }

  var CSS = [
    '.lab-acesso{background:none;border:0;padding:0 2px;margin-left:6px;color:inherit;opacity:.4;font:inherit;cursor:pointer}',
    '.lab-acesso:hover,.lab-acesso:focus-visible{opacity:1;color:var(--rs-accent)}',
    'dialog.lab{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;box-sizing:border-box;background:var(--bg);color:var(--tinta);font:13px/1.45 var(--sans)}',
    'dialog.lab:focus{outline:none}',
    'html.lab-aberto,html.lab-aberto body{overflow:hidden}',
    'dialog.lab[open]{display:flex;flex-direction:column}',
    'dialog.lab::backdrop{background:rgba(3,8,16,.75)}',
    '.lab [hidden]{display:none!important}',
    '.lab button{font:inherit;color:inherit}',
    '.lab-top{display:flex;align-items:center;gap:10px 16px;padding:8px 14px;background:linear-gradient(135deg,#091524 0%,#122845 70%,#1D4ED8 100%);border-bottom:2px solid var(--rs-accent);color:#fff;flex-wrap:wrap}',
    '.lab-marca{display:flex;align-items:baseline;gap:10px;margin-right:auto}',
    '.lab-marca b{font:700 17px var(--disp);letter-spacing:-.01em}',
    '.lab-teste{font:700 10px var(--mono);letter-spacing:.12em;padding:2px 6px;border:1px solid #FFA07A;color:#FFA07A}',
    '.lab-ex{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font:600 11px var(--mono);color:#94A3B8;text-transform:uppercase;letter-spacing:.06em}',
    '.lab-tb{height:28px;padding:0 10px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.22);color:#E2E8F0;cursor:pointer;font:600 12px var(--sans)!important;text-transform:none;letter-spacing:0}',
    '.lab-tb:hover{border-color:var(--rs-accent);background:rgba(255,90,31,.14)}',
    '.lab-x{width:30px;padding:0}',
    '.lab-corpo{flex:1;min-height:0;display:grid;grid-template-columns:minmax(270px,300px) minmax(360px,1fr) minmax(400px,1.15fr)}',
    '@media(max-width:1150px){.lab-corpo{grid-template-columns:1fr;overflow:auto}.lab-col{overflow:visible!important;border-right:0!important;border-bottom:1px solid var(--linha)}}',
    '.lab-col{min-height:0;overflow:auto;padding:12px 14px 18px;border-right:1px solid var(--linha);display:flex;flex-direction:column;gap:10px}',
    '.lab-c3{border-right:0;padding:0;gap:0}',
    '.lab-h{display:flex;align-items:baseline;gap:8px;margin:0;font:700 14px var(--disp);text-transform:uppercase;letter-spacing:.04em}',
    '.lab-h i{font-style:normal;display:inline-grid;place-items:center;width:20px;height:20px;background:var(--rs-accent);color:#fff;font:700 12px var(--mono)}',
    '.lab-h small{font:500 11px var(--mono);color:var(--fraca);text-transform:none;letter-spacing:0}',
    '.lab-lbl{font:600 10.5px var(--mono);color:var(--fraca);text-transform:uppercase;letter-spacing:.08em;margin:0}',
    '.lab-seg{display:flex;border:1px solid var(--linha);background:var(--sup-2)}',
    '.lab-seg button{flex:1;min-height:28px;padding:3px 8px;background:none;border:0;border-right:1px solid var(--linha);cursor:pointer;font:600 11.5px var(--sans)}',
    '.lab-seg button:last-child{border-right:0}',
    '.lab-seg button:hover{background:color-mix(in srgb,var(--rs-accent) 10%,transparent)}',
    '.lab-seg button.on{background:var(--rs-accent);color:#fff}',
    '.lab-seg button small{display:block;font:500 10px var(--mono);opacity:.8}',
    '.lab-seg button:disabled{opacity:.4;cursor:not-allowed}',
    /* carro */
    '.lab-carro{position:relative;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--rs-blue) 14%,var(--sup-2)),var(--sup-2));border:1px solid var(--linha);padding:6px}',
    '.lab-svg{display:block;width:100%;max-width:260px;margin:0 auto;height:auto;overflow:visible}',
    '.sv-frente{font:700 9px var(--mono);fill:var(--fraca);text-anchor:middle;letter-spacing:.14em}',
    '.sv-chassi{fill:color-mix(in srgb,var(--sup) 80%,#0F172A);stroke:var(--tinta-2);stroke-width:1.5}',
    '.sv-roda{fill:#111827;stroke:#4B5563;stroke-width:1}',
    '.sv-eixo{stroke:#6B7280;stroke-width:2;stroke-dasharray:3 3}',
    '.sv-boba{fill:#374151;stroke:#9CA3AF;stroke-width:1}',
    '.sv-uno{fill:#0E5E8C;stroke:#38BDF8;stroke-width:1}',
    '.sv-drv{fill:#7F1D1D;stroke:#F87171;stroke-width:1}',
    '.sv-shield{fill:rgba(21,128,61,.55);stroke:#4ADE80;stroke-width:1;stroke-dasharray:4 2}',
    '.sv-lbl{font:700 9px var(--mono);fill:#fff;text-anchor:middle}',
    '.sv-fio{fill:none;stroke-width:1.6;opacity:.75}',
    '.sv-slot{cursor:pointer;outline:none}',
    '.sv-vazio{fill:transparent;stroke:var(--fraca);stroke-width:1.3;stroke-dasharray:3 2}',
    '.sv-mais{font:700 16px var(--mono);fill:var(--fraca);text-anchor:middle;dominant-baseline:central}',
    '.sv-slot:hover .sv-vazio,.sv-slot:focus-visible .sv-vazio{stroke:var(--rs-accent)}',
    '.sv-slot:hover .sv-mais{fill:var(--rs-accent)}',
    '.sv-corpo{stroke:#fff;stroke-width:1}',
    '.sv-olho{fill:#E5E7EB;stroke:#111827;stroke-width:1}',
    '.sv-alavanca{stroke:#D1D5DB;stroke-width:2}',
    '.sv-pin{font:600 8px var(--mono);fill:var(--tinta-2);text-anchor:middle}',
    '.sv-vivo{font:700 9px var(--mono);fill:#FDE047;text-anchor:middle;paint-order:stroke;stroke:#000;stroke-width:2.5px}',
    '.t-ir .sv-corpo{fill:#0EA5E9}.t-us .sv-corpo{fill:#0891B2}.t-bumper .sv-corpo{fill:#10B981}',
    '.sv-fio.t-ir{stroke:#0EA5E9}.sv-fio.t-us{stroke:#22D3EE}.sv-fio.t-bumper{stroke:#10B981}',
    '.sv-sel{fill:none;stroke:var(--rs-accent);stroke-width:2}',
    '.lab-foco .sv-sel,.sv-slot.lab-foco .sv-vazio{stroke:#FDE047}',
    '.lab-svg.cego .sv-vivo{fill:#64748B}',
    '.lab-cego-tag{position:absolute;top:6px;right:6px;font:700 10px var(--mono);padding:2px 6px;background:#7C2D12;color:#FED7AA;border:1px solid #FB923C}',
    '.lab-slot-ed{border:1px solid var(--linha);background:var(--sup);padding:10px;display:flex;flex-direction:column;gap:8px}',
    '.lab-slot-ed h4{margin:0;font:700 13px var(--disp)}',
    '.lab-slot-ed p{margin:0;color:var(--fraca);font-size:12px}',
    '.lab-tipos{display:grid;gap:6px}',
    '.lab-tipo{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 8px;background:var(--sup-2);border:1px solid var(--linha);cursor:pointer}',
    '.lab-tipo:hover{border-color:var(--rs-accent)}',
    '.lab-tipo:disabled{opacity:.45;cursor:not-allowed}',
    '.lab-tipo b{display:block;font:700 12px var(--sans)}',
    '.lab-tipo small{color:var(--fraca);font-size:11px}',
    '.lab-dot{width:12px;height:12px;flex:none}',
    '.lab-dot.t-ir{background:#0EA5E9}.lab-dot.t-us{background:#22D3EE}.lab-dot.t-bumper{background:#10B981}',
    '.lab-linha-acoes{display:flex;gap:6px;flex-wrap:wrap}',
    '.lab-btn{min-height:28px;padding:3px 10px;background:var(--sup-2);border:1px solid var(--linha);cursor:pointer;font:600 12px var(--sans)}',
    '.lab-btn:hover{border-color:var(--rs-accent)}',
    '.lab-btn:disabled{opacity:.45;cursor:not-allowed}',
    '.lab-btn.prim{background:var(--rs-accent);border-color:var(--rs-accent);color:#fff}',
    '.lab-btn.prim:hover{filter:brightness(.93)}',
    '.lab-btn.perigo:hover{border-color:#EF4444;color:#EF4444}',
    '.lab-btn[aria-pressed="true"]{border-color:var(--rs-accent);background:rgba(255,90,31,.14)}',
    '.lab-btn[hidden]{display:none}',
    '.lab-range{display:flex;align-items:center;gap:8px}',
    '.lab-range input{flex:1;accent-color:var(--rs-accent);min-width:60px}',
    '.lab-range output{font:600 11.5px var(--mono);min-width:58px;text-align:right}',
    '.lab-dica{font-size:11.5px;color:var(--fraca);margin:0}',
    /* regras */
    '.lab-prio{font:500 11.5px var(--mono);color:var(--fraca);border-left:3px solid var(--rs-accent);padding:4px 8px;background:var(--sup-2);margin:0}',
    '.lab-regra{position:relative;background:var(--sup);border:1px solid var(--linha);border-left:4px solid var(--rs-blue);padding:9px 10px 10px 12px;display:flex;flex-direction:column;gap:7px;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,0 100%)}',
    '.lab-regra.senao{border-left-color:#64748B}',
    '.lab-regra.lab-foco{box-shadow:inset 0 0 0 1px #FDE047}',
    '.lab-regra.lab-ativa{border-left-color:#FDE047;background:color-mix(in srgb,#FDE047 7%,var(--sup))}',
    '.lab-regra.muda{opacity:.62}',
    '.lab-rtop{display:flex;align-items:center;gap:8px}',
    '.lab-num{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 4px;background:var(--rs-blue);color:#fff;font:700 12px var(--mono)}',
    '.senao .lab-num{background:#64748B}',
    '.lab-kw{font:700 11.5px var(--mono);letter-spacing:.08em;color:var(--rs-accent)}',
    '.lab-ord{margin-left:auto;display:flex;gap:3px}',
    '.lab-ic{width:26px;height:24px;display:inline-grid;place-items:center;background:var(--sup-2);border:1px solid var(--linha);cursor:pointer;font:600 12px var(--mono);padding:0}',
    '.lab-ic:hover{border-color:var(--rs-accent)}',
    '.lab-ic:disabled{opacity:.35;cursor:not-allowed}',
    '.lab-cond{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:5px 6px;background:var(--sup-2);border:1px solid var(--linha)}',
    '.lab-cond.lab-foco{border-color:#FDE047}',
    '.lab-stag{display:inline-flex;align-items:center;gap:5px;font:700 11.5px var(--mono);padding:2px 6px;background:var(--sup);border:1px solid var(--linha)}',
    '.lab-cond .lab-seg{flex:1;min-width:150px}',
    '.lab-cond .lab-range{flex-basis:100%}',
    '.lab-e{font:700 11px var(--mono);color:var(--rs-accent);padding-left:6px}',
    '.lab-addcond{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;color:var(--fraca)}',
    '.lab-passo{display:grid;grid-template-columns:auto 1fr auto;gap:6px 8px;align-items:center;padding:6px 7px;border:1px solid var(--linha);background:var(--sup-2)}',
    '.lab-passo.lab-foco{border-color:#FDE047}',
    '.lab-passo.lab-ativo{border-color:#FDE047;box-shadow:inset 3px 0 0 #FDE047}',
    '.lab-pn{font:700 10.5px var(--mono);color:var(--fraca);white-space:nowrap}',
    '.lab-passo select{height:28px;background:var(--sup);color:var(--tinta);border:1px solid var(--linha);font:600 12px var(--sans);padding:0 6px;min-width:0}',
    '.lab-passo .lab-full{grid-column:1/-1;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.lab-passo .lab-seg{min-width:150px}',
    '.lab-passo .lab-range{flex:1;min-width:150px}',
    '.lab-chip{font:700 10.5px var(--mono);padding:2px 6px;border:1px solid}',
    '.lab-chip.cego{color:#FDBA74;border-color:#9A3412;background:rgba(154,52,18,.2)}',
    '.lab-chip.cont{color:#86EFAC;border-color:#166534;background:rgba(22,101,52,.2)}',
    '.lab-aviso{margin:0;font-size:11.5px;line-height:1.4;color:#FCD34D;background:rgba(180,83,9,.16);border:1px solid #B45309;padding:5px 8px}',
    '.lab-aviso::before{content:"⚠ ";font-weight:700}',
    '.lab-vazio{padding:14px;border:1px dashed var(--linha);color:var(--fraca);font-size:12.5px;text-align:center}',
    /* código */
    '.lab-tabs{display:flex;align-items:stretch;border-bottom:1px solid var(--linha);background:var(--sup-2)}',
    '.lab-tab{padding:9px 14px;background:none;border:0;border-bottom:2px solid transparent;cursor:pointer;font:700 12px var(--disp)!important;text-transform:uppercase;letter-spacing:.05em;color:var(--fraca)!important}',
    '.lab-tab.on{color:var(--tinta)!important;border-bottom-color:var(--rs-accent)}',
    '.lab-tabs .lab-sp{flex:1}',
    '.lab-tabs .lab-btn{align-self:center;margin-right:6px}',
    '.lab-pane{flex:1;min-height:0;display:flex;flex-direction:column}',
    '.lab-code{flex:1;min-height:0;overflow:auto;margin:0;background:#0A1220;color:#D6E2F2;font:12px/1.55 var(--mono);padding:6px 0;counter-reset:ln}',
    '.lab-ln{display:flex;white-space:pre;border-left:3px solid transparent;cursor:default}',
    '.lab-ln:hover{background:rgba(255,255,255,.04)}',
    '.lab-ln .g{flex:none;width:34px;text-align:right;padding-right:10px;color:#475569;user-select:none}',
    '.lab-ln code{font:inherit;padding-right:14px}',
    '.lab-ln.rg-topo{border-left-color:#A78BFA}.lab-ln.rg-setup{border-left-color:#22D3EE}.lab-ln.rg-loop{border-left-color:#FF5A1F}.lab-ln.rg-aux{border-left-color:#34D399}',
    '.lab-ln.hl{background:rgba(253,224,71,.13)}',
    '.lab-ln.hl .g{color:#FDE047}',
    '.lab-ln.at{background:rgba(255,90,31,.22)}',
    '.lab-code i{font-style:normal}',
    '.lab-code .cm{color:#64748B}.lab-code .pp{color:#C084FC}.lab-code .kw{color:#60A5FA}.lab-code .fn{color:#F59E0B}.lab-code .ct{color:#2DD4BF}.lab-code .nu{color:#F472B6}.lab-code .uf{color:#4ADE80}',
    '.lab-legenda{display:flex;gap:10px;flex-wrap:wrap;padding:5px 10px;font:600 10.5px var(--mono);color:var(--fraca);border-bottom:1px solid var(--linha);background:var(--sup)}',
    '.lab-legenda span::before{content:"";display:inline-block;width:8px;height:8px;margin-right:5px;background:var(--c)}',
    '.lab-card{border-top:2px solid var(--rs-accent);background:var(--sup);padding:10px 14px;min-height:108px}',
    '.lab-card h4{margin:0 0 6px;font:700 13.5px var(--disp)}',
    '.lab-card dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:4px 10px;font-size:12.5px}',
    '.lab-card dt{font:700 10.5px var(--mono);color:var(--rs-accent);text-transform:uppercase;letter-spacing:.06em;padding-top:2px}',
    '.lab-card dd{margin:0}',
    '.lab-ide{border:1px solid #166534;background:rgba(22,101,52,.12);padding:8px 12px;font-size:12.5px;margin:8px 10px 0}',
    '.lab-ide ol{margin:4px 0 0;padding-left:20px}',
    '.lab-ide-top{display:flex;justify-content:space-between;gap:8px;font-weight:700}',
    /* simulador */
    '.lab-simbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 10px;border-bottom:1px solid var(--linha);background:var(--sup)}',
    '.lab-simbar select{height:28px;background:var(--sup-2);color:var(--tinta);border:1px solid var(--linha);font:600 12px var(--sans)}',
    '.lab-simwrap{flex:1;min-height:0;overflow:auto;padding:10px;background:var(--sup-2);display:flex;flex-direction:column}',
    '.lab-simwrap canvas{display:block;box-sizing:border-box;width:100%;height:auto;aspect-ratio:900/588;background:#0B1220;border:1px solid var(--linha);touch-action:none}',
    '.lab-simwrap.modo-infinito canvas{flex:1 1 320px;height:auto;min-height:280px;aspect-ratio:auto}',
    '.lab-simst{margin:8px 0 0;font:600 11.5px var(--mono);color:var(--fraca)}',
    '.lab-simst.erro{color:#F87171}',
    '.lab-meta{margin:0;padding:6px 10px;font-size:12px;background:color-mix(in srgb,var(--rs-blue) 12%,var(--sup));border-bottom:1px solid var(--linha)}',
    '.lab-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#0F172A;color:#fff;border:1px solid var(--rs-accent);padding:8px 14px;font:600 12.5px var(--sans);z-index:5}'
  ].join('\n');

  var st = null;
  var ui = { slot: null, aba: 'codigo', ajudaIde: false, exemplo: null };
  var gerado = null;
  var avisos = null;
  var dlg = null;
  var el = {};

  // simulador
  var sim = null;
  var simRodando = false;
  var simPausado = false;
  var simArenaAtual = null;
  var reaplicarTimer = 0;
  var vivo = { ri: null, pj: 0, ate: 0 };
  var vivoRaf = 0;
  var vivoUlt = 0;
  var ativoUlt = null;
  var salvarTimer = 0;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function carregar() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) return normalizar(JSON.parse(raw));
    } catch (e) {}
    ui.exemplo = 'linha';
    return estadoExemplo('linha');
  }

  function salvar() {
    clearTimeout(salvarTimer);
    salvarTimer = setTimeout(function () {
      try { localStorage.setItem(LS_KEY, JSON.stringify(st)); } catch (e) {}
    }, 300);
  }

  function regraPorId(id) {
    for (var i = 0; i < st.regras.length; i++) if (st.regras[i].id === id) return st.regras[i];
    return null;
  }

  function passosDe(rid) {
    if (rid === 'senao') return st.senao;
    var r = regraPorId(rid);
    return r ? r.passos : null;
  }

  function limparRegras() {
    st.regras.forEach(function (r) {
      r.conds = r.conds.filter(function (c) { return condValida(c, st); });
    });
    st.regras = st.regras.filter(function (r) { return r.conds.length > 0; });
  }

  function condPadrao(slot) {
    var s = st.slots[slot];
    return { slot: slot, teste: TESTES[s.tipo][0][0], cm: 20 };
  }

  // ---------- construção do diálogo ----------

  function montar() {
    if (dlg) return;
    dlg = document.createElement('dialog');
    dlg.className = 'lab';
    dlg.id = 'rsLab';
    dlg.setAttribute('aria-labelledby', 'rsLabTitulo');
    dlg.tabIndex = -1;
    var exBtns = Object.keys(EXEMPLOS).map(function (k) {
      return '<button type="button" class="lab-tb" data-act="exemplo" data-ex="' + k + '">' + esc(EXEMPLOS[k].titulo) + '</button>';
    }).join('');
    dlg.innerHTML =
      '<header class="lab-top">' +
        '<div class="lab-marca"><b id="rsLabTitulo">Construtor de Lógica Arduino</b><span class="lab-teste">LAB · TESTE</span></div>' +
        '<div class="lab-ex">Exemplos ' + exBtns + '</div>' +
        '<button type="button" class="lab-tb" data-act="limpar">Começar do zero</button>' +
        '<button type="button" class="lab-tb lab-x" data-act="fechar" aria-label="Fechar o Lab">✕</button>' +
      '</header>' +
      '<div class="lab-corpo">' +
        '<section class="lab-col lab-c1" aria-label="Montar o carro"><h3 class="lab-h"><i>1</i>Monte o carro</h3><div id="labC1" style="display:flex;flex-direction:column;gap:8px"></div></section>' +
        '<section class="lab-col lab-c2" aria-label="Regras"><h3 class="lab-h"><i>2</i>Regras <small>de cima para baixo</small></h3><div id="labC2" style="display:flex;flex-direction:column;gap:10px"></div></section>' +
        '<section class="lab-col lab-c3" aria-label="Código e simulador">' +
          '<div class="lab-tabs" role="tablist">' +
            '<button type="button" class="lab-tab on" role="tab" data-act="aba" data-aba="codigo" aria-selected="true">3 · Código .ino</button>' +
            '<button type="button" class="lab-tab" role="tab" data-act="aba" data-aba="sim" aria-selected="false">Simulador</button>' +
            '<span class="lab-sp"></span>' +
            '<button type="button" class="lab-btn" data-act="copiar">⧉ Copiar</button>' +
            '<button type="button" class="lab-btn" data-act="baixar">⬇ .ino</button>' +
            '<button type="button" class="lab-btn prim" data-act="testar">⚡ Testar no Simulador</button>' +
          '</div>' +
          '<div class="lab-pane" id="labPaneCodigo">' +
            '<p class="lab-meta" id="labMeta" hidden></p>' +
            '<div id="labIde" hidden></div>' +
            '<div class="lab-legenda"><span style="--c:#A78BFA">(1) Topo</span><span style="--c:#22D3EE">(2) setup()</span><span style="--c:#FF5A1F">(3) loop()</span><span style="--c:#34D399">(4) Funções</span></div>' +
            '<pre class="lab-code" id="labCode" aria-label="Código Arduino gerado"></pre>' +
          '</div>' +
          '<div class="lab-pane" id="labPaneSim" hidden>' +
            '<div class="lab-simbar">' +
              '<select id="labArena" aria-label="Arena">' + ARENAS.map(function (a) { return '<option value="' + a[0] + '">Arena: ' + esc(a[1]) + '</option>'; }).join('') + '</select>' +
              '<button type="button" class="lab-btn" data-act="pistaAleat" id="labPistaAleat" aria-pressed="false" title="Sorteia curvas, falhas, obstáculos e largada">🎲 Pista fixa</button>' +
              '<button type="button" class="lab-btn" data-act="pistaInf" id="labPistaInf" aria-pressed="false" title="Pista infinita em paisagem com dificuldade crescente">∞ Infinita</button>' +
              '<button type="button" class="lab-btn" data-act="novaPista" id="labNovaPista" hidden>↻ Nova pista</button>' +
              '<button type="button" class="lab-btn prim" data-act="simRodar">▶ Rodar do início</button>' +
              '<button type="button" class="lab-btn" data-act="simPausar" id="labPausar">⏸ Pausar</button>' +
              '<span class="lab-dica">Arraste o robô na arena para reposicionar.</span>' +
            '</div>' +
            '<div class="lab-simwrap"><canvas id="labCanvas" aria-label="Arena do simulador"></canvas><p class="lab-simst" id="labSimSt">Clique em ▶ para rodar o código gerado.</p></div>' +
          '</div>' +
          '<div class="lab-card" id="labCard" aria-live="polite"></div>' +
        '</section>' +
      '</div>';
    document.body.appendChild(dlg);

    el.c1 = dlg.querySelector('#labC1');
    el.c2 = dlg.querySelector('#labC2');
    el.code = dlg.querySelector('#labCode');
    el.card = dlg.querySelector('#labCard');
    el.meta = dlg.querySelector('#labMeta');
    el.ide = dlg.querySelector('#labIde');
    el.paneCodigo = dlg.querySelector('#labPaneCodigo');
    el.paneSim = dlg.querySelector('#labPaneSim');
    el.arena = dlg.querySelector('#labArena');
    el.canvas = dlg.querySelector('#labCanvas');
    el.simSt = dlg.querySelector('#labSimSt');
    el.pausar = dlg.querySelector('#labPausar');
    el.pistaAleat = dlg.querySelector('#labPistaAleat');
    el.pistaInf = dlg.querySelector('#labPistaInf');
    el.novaPista = dlg.querySelector('#labNovaPista');

    dlg.addEventListener('click', onClick);
    dlg.addEventListener('change', onChange);
    dlg.addEventListener('input', onInput);
    dlg.addEventListener('mouseover', onHover);
    dlg.addEventListener('focusin', onHover);
    dlg.addEventListener('keydown', function (e) {
      var g = e.target.closest && e.target.closest('.sv-slot');
      if (g && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        selecionarSlot(Number(g.getAttribute('data-slot')));
      }
    });
    dlg.addEventListener('close', function () {
      document.documentElement.classList.remove('lab-aberto');
      pararSim();
    });
  }

  // ---------- coluna 1: carro ----------

  function svgCarro() {
    var tras = st.drive === '2wd-traseira';
    var wy = tras ? 188 : 92;
    var af = st.driver === 'afmotor';
    var s = '<svg class="lab-svg" id="labSvg" viewBox="0 0 220 292" role="group" aria-label="Carro visto de cima. Clique em um slot para colocar ou editar um sensor.">';
    s += '<text class="sv-frente" x="110" y="10">▲ FRENTE</text>';
    s += '<polygon class="sv-chassi" points="44,24 176,24 192,40 192,264 176,280 44,280 28,264 28,40"/>';
    st.slots.forEach(function (sl, i) {
      if (!sl) return;
      var p = SLOTS[i];
      s += '<path class="sv-fio t-' + sl.tipo + '" d="M' + p.x + ' ' + (p.y + 10) + ' C ' + p.x + ' 112, 110 104, ' + (96 + i * 14) + ' 140"/>';
    });
    s += '<rect class="sv-roda" x="8" y="' + wy + '" width="18" height="56"/><rect class="sv-roda" x="194" y="' + wy + '" width="18" height="56"/>';
    s += '<line class="sv-eixo" x1="26" y1="' + (wy + 28) + '" x2="194" y2="' + (wy + 28) + '"/>';
    s += '<circle class="sv-boba" cx="110" cy="' + (tras ? 104 : 258) + '" r="8"/>';
    s += '<rect class="sv-uno" x="72" y="140" width="76" height="54"/><text class="sv-lbl" x="110" y="' + (af ? 156 : 171) + '">ARDUINO UNO</text>';
    if (af) {
      s += '<rect class="sv-shield" x="66" y="134" width="88" height="66"/><text class="sv-lbl" x="110" y="184">SHIELD AFMOTOR</text>';
    } else {
      s += '<rect class="sv-drv" x="80" y="' + (tras ? 212 : 216) + '" width="60" height="32"/><text class="sv-lbl" x="110" y="' + (tras ? 231 : 235) + '">L298N</text>';
    }
    SLOTS.forEach(function (p, i) {
      var sl = st.slots[i];
      var nomeA = p.nome + ': ' + (sl ? TIPOS[sl.tipo].nome : 'vazio, adicionar sensor');
      s += '<g class="sv-slot' + (sl ? ' t-' + sl.tipo : ' vazio') + '" data-act="slot" data-slot="' + i + '" data-k="sen:' + i + '" tabindex="0" role="button" aria-label="' + esc(nomeA) + '">';
      if (!sl) {
        s += '<rect class="sv-vazio" x="' + (p.x - 13) + '" y="' + (p.y - 13) + '" width="26" height="26"/><text class="sv-mais" x="' + p.x + '" y="' + p.y + '">+</text>';
      } else if (sl.tipo === 'ir') {
        s += '<rect class="sv-corpo" x="' + (p.x - 11) + '" y="' + (p.y - 8) + '" width="22" height="16"/>';
        s += '<circle class="sv-olho" cx="' + (p.x - 5) + '" cy="' + p.y + '" r="3.2"/><circle class="sv-olho" cx="' + (p.x + 5) + '" cy="' + p.y + '" r="3.2"/>';
      } else if (sl.tipo === 'us') {
        s += '<rect class="sv-corpo" x="' + (p.x - 17) + '" y="' + (p.y - 8) + '" width="34" height="16"/>';
        s += '<circle class="sv-olho" cx="' + (p.x - 8) + '" cy="' + p.y + '" r="6"/><circle class="sv-olho" cx="' + (p.x + 8) + '" cy="' + p.y + '" r="6"/>';
      } else {
        s += '<rect class="sv-corpo" x="' + (p.x - 12) + '" y="' + (p.y - 2) + '" width="24" height="9"/>';
        s += '<line class="sv-alavanca" x1="' + (p.x - 12) + '" y1="' + (p.y - 3) + '" x2="' + (p.x + 13) + '" y2="' + (p.y - 10) + '"/>';
      }
      if (ui.slot === i) s += '<rect class="sv-sel" x="' + (p.x - 20) + '" y="' + (p.y - 16) + '" width="40" height="32"/>';
      if (sl) s += '<text class="sv-pin" x="' + p.x + '" y="' + (p.y + 21) + '">' + esc(TIPOS[sl.tipo].curto + ' ' + pinoDe(st, sl, i).txt) + '</text>';
      s += '<text class="sv-vivo" id="labVivo' + i + '" x="' + p.x + '" y="' + (p.y - 17) + '"></text>';
      s += '</g>';
    });
    s += '</svg>';
    return s;
  }

  function segHtml(act, atual, opcoes, extra) {
    return '<div class="lab-seg" role="group">' + opcoes.map(function (o) {
      return '<button type="button" class="' + (o[0] === atual ? 'on' : '') + '" aria-pressed="' + (o[0] === atual) + '" data-act="' + act + '" data-v="' + o[0] + '"' + (extra || '') + (o[3] ? ' disabled' : '') + '>' + esc(o[1]) + (o[2] ? '<small>' + esc(o[2]) + '</small>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function renderC1() {
    var h = '';
    h += '<p class="lab-lbl">Driver dos motores</p>';
    h += segHtml('driver', st.driver, [['l298n', 'Ponte H L298N'], ['afmotor', 'Shield AFMotor']]);
    h += '<p class="lab-lbl">Tração</p>';
    h += segHtml('drive', st.drive, [['2wd-traseira', '2WD Traseira'], ['2wd-dianteira', '2WD Dianteira']]);
    h += '<div class="lab-carro" data-k="driver">' + svgCarro() + '<span class="lab-cego-tag" id="labCegoTag" hidden>⏸ delay: sensores ignorados</span></div>';

    if (ui.slot === null) {
      h += '<p class="lab-dica">Clique num slot <b>+</b> na frente do carro para colocar um sensor.</p>';
    } else {
      var i = ui.slot;
      var sl = st.slots[i];
      h += '<div class="lab-slot-ed" data-k="sen:' + i + '">';
      if (!sl) {
        var usOcupado = st.slots.some(function (x) { return x && x.tipo === 'us'; });
        h += '<h4>Slot ' + esc(SLOTS[i].nome) + ' · vazio</h4><p>Escolha o sensor:</p><div class="lab-tipos">';
        Object.keys(TIPOS).forEach(function (t) {
          var dis = t === 'us' && usOcupado;
          h += '<button type="button" class="lab-tipo" data-act="tipo" data-v="' + t + '"' + (dis ? ' disabled' : '') + '><span class="lab-dot t-' + t + '"></span><span><b>' + esc(TIPOS[t].nome) + '</b><small>' + esc(dis ? 'Já tem 1 ultrassom no carro' : TIPOS[t].desc) + '</small></span></button>';
        });
        h += '</div>';
      } else {
        var pin = pinoDe(st, sl, i);
        h += '<h4>' + esc(TIPOS[sl.tipo].nome) + '</h4><p>' + esc(SLOTS[i].nome) + ' · pino ' + esc(pin.txt) + '</p>';
        if (TIPOS[sl.tipo].modos.length > 1) {
          h += '<p class="lab-lbl">Leitura</p>';
          h += segHtml('modo', sl.modo, TIPOS[sl.tipo].modos.map(function (m) { return [m, MODOS[m].nome, MODOS[m].fn]; }));
        } else {
          h += '<p class="lab-dica">Leitura: ' + esc(MODOS[sl.modo].nome) + ' · <code>' + esc(MODOS[sl.modo].fn) + '</code></p>';
        }
        var usos = st.regras.filter(function (r) { return r.conds.some(function (c) { return c.slot === i; }); }).length;
        h += '<div class="lab-linha-acoes"><button type="button" class="lab-btn prim" data-act="novaRegraSensor">+ Regra com este sensor</button>' +
          '<button type="button" class="lab-btn perigo" data-act="remSensor">Remover</button></div>';
        if (usos) h += '<p class="lab-dica">Usado em ' + usos + (usos > 1 ? ' regras' : ' regra') + ' (destacadas ao passar o mouse).</p>';
      }
      h += '</div>';
    }

    if (st.slots.some(function (x) { return x && x.tipo === 'ir' && x.modo === 'analog'; })) {
      h += '<div data-k="limite"><p class="lab-lbl">LIMITE preto / branco (analógico)</p>' +
        '<div class="lab-range"><input type="range" min="50" max="1000" step="10" value="' + st.limite + '" data-act="limite" aria-label="Limite entre preto e branco"><output>' + st.limite + '</output></div>' +
        '<p class="lab-dica">Branco ≈ 130 · Preto ≈ 850 no simulador.</p></div>';
    }
    el.c1.innerHTML = h;
  }

  // ---------- coluna 2: regras ----------

  function passosHtml(rid, passos) {
    var h = '';
    passos.forEach(function (p, j) {
      var k = 'passo:' + rid + ':' + j;
      var ultimo = j === passos.length - 1;
      h += '<div class="lab-passo" data-k="' + k + '">';
      h += '<span class="lab-pn">Passo ' + (j + 1) + '</span>';
      h += '<select data-act="acao" data-r="' + rid + '" data-j="' + j + '" aria-label="Ação do passo ' + (j + 1) + '">' +
        Object.keys(ACOES).map(function (a) { return '<option value="' + a + '"' + (a === p.acao ? ' selected' : '') + '>' + ACOES[a].ic + '  ' + esc(ACOES[a].nome) + '</option>'; }).join('') + '</select>';
      h += '<button type="button" class="lab-ic" data-act="remPasso" data-r="' + rid + '" data-j="' + j + '" aria-label="Remover passo ' + (j + 1) + '"' + (passos.length < 2 ? ' disabled' : '') + '>✕</button>';
      h += '<div class="lab-full">';
      if (p.acao !== 'parar') {
        h += segHtml('vel', p.vel, [['' + VEL.min, 'Mín', '' + VEL.min], ['' + VEL.med, 'Méd', '' + VEL.med], ['' + VEL.max, 'Máx', '' + VEL.max]].map(function (o) { return [Number(o[0]), o[1], o[2]]; }), ' data-r="' + rid + '" data-j="' + j + '"');
      }
      h += '<div class="lab-range"><input type="range" min="0" max="30" step="1" value="' + Math.round(p.t * 10) + '" data-act="tempo" data-r="' + rid + '" data-j="' + j + '" aria-label="Tempo do passo ' + (j + 1) + '"><output>' + (p.t > 0 ? fmtS(p.t) + ' s' : 'contínuo') + '</output></div>';
      h += '</div>';
      if (p.t > 0) h += '<div class="lab-full"><span class="lab-chip cego">⏸ cego por ' + fmtS(p.t) + ' s: delay(' + Math.round(p.t * 1000) + ')</span></div>';
      else if (ultimo) h += '<div class="lab-full"><span class="lab-chip cont">↻ contínuo: relê os sensores a cada volta</span></div>';
      if (avisos.passo[rid + ':' + j]) h += '<p class="lab-aviso lab-full">' + esc(avisos.passo[rid + ':' + j]) + '</p>';
      h += '</div>';
    });
    if (passos.length < MAX_PASSOS) h += '<div><button type="button" class="lab-btn" data-act="addPasso" data-r="' + rid + '">+ Ação depois</button></div>';
    return h;
  }

  function condHtml(r, c, ci) {
    var s = st.slots[c.slot];
    var h = '<div class="lab-cond" data-k="sen:' + c.slot + '">';
    h += '<span class="lab-stag"><span class="lab-dot t-' + s.tipo + '"></span>' + esc(rotuloSensor(st, c.slot)) + '</span>';
    h += segHtml('teste', c.teste, TESTES[s.tipo], ' data-r="' + r.id + '" data-c="' + ci + '"');
    if (r.conds.length > 1) h += '<button type="button" class="lab-ic" data-act="remCond" data-r="' + r.id + '" data-c="' + ci + '" aria-label="Remover condição">✕</button>';
    if (s.tipo === 'us') {
      h += '<div class="lab-range"><input type="range" min="5" max="100" step="1" value="' + c.cm + '" data-act="cm" data-r="' + r.id + '" data-c="' + ci + '" aria-label="Distância em cm"><output>' + c.cm + ' cm</output></div>';
    }
    h += '</div>';
    return h;
  }

  function renderC2() {
    var montados = sensoresMontados(st);
    var h = '<p class="lab-prio" data-k="prioridade">O Arduino testa de cima para baixo e executa só a <b>primeira</b> regra verdadeira.</p>';
    if (!montados.length) {
      h += '<div class="lab-vazio">Coloque um sensor no carro para criar regras.<br>Sem regras, o robô sempre faz o <b>Senão</b>.</div>';
    }
    st.regras.forEach(function (r, i) {
      var av = avisos.regra[r.id] || [];
      h += '<article class="lab-regra' + (av.length ? ' muda' : '') + '" data-k="regra:' + r.id + '">';
      h += '<div class="lab-rtop"><span class="lab-num">' + (i + 1) + '</span><span class="lab-kw">' + (i === 0 ? 'SE' : 'SENÃO, SE') + '</span>' +
        '<span class="lab-ord">' +
        '<button type="button" class="lab-ic" data-act="subir" data-r="' + r.id + '" aria-label="Subir regra ' + (i + 1) + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" class="lab-ic" data-act="descer" data-r="' + r.id + '" aria-label="Descer regra ' + (i + 1) + '"' + (i === st.regras.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button type="button" class="lab-ic" data-act="remRegra" data-r="' + r.id + '" aria-label="Apagar regra ' + (i + 1) + '">✕</button>' +
        '</span></div>';
      r.conds.forEach(function (c, ci) {
        if (ci > 0) h += '<span class="lab-e">E</span>';
        h += condHtml(r, c, ci);
      });
      if (r.conds.length < 2) {
        var outros = montados.filter(function (x) { return !r.conds.some(function (c) { return c.slot === x.i; }); });
        if (outros.length) {
          h += '<div class="lab-addcond">+ E outro sensor:' + outros.map(function (x) {
            return '<button type="button" class="lab-btn" data-act="addCond" data-r="' + r.id + '" data-slot="' + x.i + '">' + esc(rotuloSensor(st, x.i)) + '</button>';
          }).join('') + '</div>';
        }
      }
      av.forEach(function (a) { h += '<p class="lab-aviso">' + esc(a) + '</p>'; });
      h += '<span class="lab-kw">ENTÃO</span>';
      h += passosHtml(r.id, r.passos);
      h += '</article>';
    });
    if (montados.length) {
      h += '<div class="lab-linha-acoes"><button type="button" class="lab-btn prim" data-act="novaRegra">+ Nova regra</button></div>';
    }
    h += '<article class="lab-regra senao" data-k="senao">';
    h += '<div class="lab-rtop"><span class="lab-num">•</span><span class="lab-kw">' + (st.regras.length ? 'SENÃO' : 'SEMPRE') + '</span><small class="lab-dica">' + (st.regras.length ? 'nenhuma regra acima é verdadeira' : 'sem regras, roda isto em toda volta') + '</small></div>';
    h += passosHtml('senao', st.senao);
    h += '</article>';
    var y = el.c2.parentNode.scrollTop;
    el.c2.innerHTML = h;
    el.c2.parentNode.scrollTop = y;
  }

  // ---------- coluna 3: código ----------

  function realce(t) {
    var code = t;
    var com = '';
    var ci = t.indexOf('//');
    if (ci >= 0) { code = t.slice(0, ci); com = t.slice(ci); }
    var h = esc(code)
      .replace(/(#include|#define)/g, '<i class="pp">$1</i>')
      .replace(/\b(void|int|long|if|else|return)\b/g, '<i class="kw">$1</i>')
      .replace(/\b(pinMode|digitalWrite|digitalRead|analogWrite|analogRead|pulseIn|delayMicroseconds|delay|abs|setSpeed|run|Serial)\b/g, '<i class="fn">$1</i>')
      .replace(/\b(HIGH|LOW|INPUT|OUTPUT|FORWARD|BACKWARD|RELEASE|LIMITE)\b/g, '<i class="ct">$1</i>')
      .replace(/\b(mover|lerDistancia|setup|loop)\b/g, '<i class="uf">$1</i>')
      .replace(/(^|[^\w])(-?\d+)\b/g, '$1<i class="nu">$2</i>');
    return h + (com ? '<i class="cm">' + esc(com) + '</i>' : '');
  }

  function renderCodigo() {
    var y = el.code.scrollTop;
    el.code.innerHTML = gerado.linhas.map(function (l, i) {
      var rg = l.k[l.k.length - 1].replace('reg:', 'rg-');
      return '<div class="lab-ln ' + rg + '" data-i="' + i + '"><span class="g">' + (i + 1) + '</span><code>' + (l.t ? realce(l.t) : ' ') + '</code></div>';
    }).join('');
    el.code.scrollTop = y;
    el.lnEls = el.code.querySelectorAll('.lab-ln');
    if (ui.exemplo && EXEMPLOS[ui.exemplo]) {
      el.meta.hidden = false;
      el.meta.innerHTML = '<b>Exemplo · ' + esc(EXEMPLOS[ui.exemplo].titulo) + ':</b> ' + esc(EXEMPLOS[ui.exemplo].meta);
    } else {
      el.meta.hidden = true;
    }
    el.ide.hidden = !ui.ajudaIde;
    if (ui.ajudaIde) {
      el.ide.innerHTML = '<div class="lab-ide"><div class="lab-ide-top"><span>✔ Código copiado. Para enviar ao robô:</span><button type="button" class="lab-ic" data-act="fecharIde" aria-label="Fechar instruções">✕</button></div><ol>' +
        '<li>Abra a Arduino IDE › <b>Arquivo › Novo</b>, apague tudo e cole (Ctrl+V).</li>' +
        (st.driver === 'afmotor' ? '<li><b>Ferramentas › Gerenciar Bibliotecas</b>: procure “Adafruit Motor Shield library” (V1) e instale.</li>' : '') +
        '<li><b>Ferramentas › Placa</b>: Arduino Uno · <b>Porta</b>: a COM do seu Arduino.</li>' +
        '<li>Clique em <b>✔ Verificar</b> e depois em <b>→ Carregar</b>.</li></ol></div>';
    }
  }

  function mostrarCartao(k) {
    var c = k ? cartao(k, st) : null;
    if (!c) {
      el.card.innerHTML = '<h4>Como ler esta tela</h4><dl><dt>Dica</dt><dd>Passe o mouse sobre um sensor, regra, passo ou linha do código: as partes ligadas acendem e aqui aparece a explicação.</dd></dl>';
      return;
    }
    el.card.innerHTML = '<h4>' + esc(c.t) + '</h4><dl><dt>O que faz</dt><dd>' + esc(c.f) + '</dd><dt>Onde colocar</dt><dd>' + esc(c.o) + '</dd></dl>';
  }

  // ---------- realce cruzado ----------

  var focoUlt = null;
  function focar(chaves, cardK, doCodigo) {
    var sig = chaves.join('|') + '#' + cardK;
    if (sig === focoUlt) return;
    focoUlt = sig;
    dlg.querySelectorAll('.lab-foco').forEach(function (n) { n.classList.remove('lab-foco'); });
    var primeira = null;
    gerado.linhas.forEach(function (l, i) {
      var on = l.k.some(function (k) { return chaves.indexOf(k) !== -1; });
      var n = el.lnEls[i];
      if (!n) return;
      n.classList.toggle('hl', on);
      if (on && !primeira) primeira = n;
    });
    if (doCodigo) {
      var alvo = chaves[0];
      dlg.querySelectorAll('[data-k="' + alvo + '"]').forEach(function (n) { n.classList.add('lab-foco'); });
    } else {
      chaves.forEach(function (k) {
        dlg.querySelectorAll('[data-k="' + k + '"]').forEach(function (n) { n.classList.add('lab-foco'); });
      });
      if (primeira && ui.aba === 'codigo') {
        var box = el.code.getBoundingClientRect();
        var r = primeira.getBoundingClientRect();
        if (r.top < box.top || r.bottom > box.bottom) primeira.scrollIntoView({ block: 'nearest' });
      }
    }
    mostrarCartao(cardK);
  }

  function onHover(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var ln = t.closest('.lab-ln');
    if (ln) {
      var l = gerado.linhas[Number(ln.getAttribute('data-i'))];
      if (l) focar(l.k.slice(0, 1), l.k[0], true);
      return;
    }
    var n = t.closest('[data-k]');
    if (n && dlg.contains(n)) {
      var k = n.getAttribute('data-k');
      focar([k], k, false);
    }
  }

  // ---------- render geral ----------

  function renderTudo() {
    avisos = calcularAvisos(st);
    gerado = gerar(st);
    renderC1();
    renderC2();
    renderCodigo();
    focoUlt = null;
    ativoUlt = null;
    salvar();
    agendarReaplicar();
  }

  function soCodigo() {
    gerado = gerar(st);
    renderCodigo();
    focoUlt = null;
    salvar();
    agendarReaplicar();
  }

  function selecionarSlot(i) {
    ui.slot = ui.slot === i ? null : i;
    renderC1();
    var k = 'sen:' + i;
    focoUlt = null;
    focar([k], k, false);
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'lab-toast';
    t.textContent = msg;
    dlg.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  // ---------- eventos ----------

  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b || !dlg.contains(b) || b.disabled) return;
    var act = b.getAttribute('data-act');
    var v = b.getAttribute('data-v');
    var rid = b.getAttribute('data-r');
    var j = Number(b.getAttribute('data-j'));
    var ci = Number(b.getAttribute('data-c'));
    var r = rid && rid !== 'senao' ? regraPorId(rid) : null;
    var passos = rid ? passosDe(rid) : null;

    switch (act) {
      case 'fechar': fechar(); return;
      case 'exemplo':
        var manterAleat = st.aleatoria;
        st = estadoExemplo(b.getAttribute('data-ex'));
        st.aleatoria = manterAleat;
        ui.exemplo = b.getAttribute('data-ex');
        ui.slot = null;
        el.arena.value = st.arena;
        renderTudo();
        if (simRodando) rodarSim();
        toast('Exemplo carregado: ' + EXEMPLOS[ui.exemplo].titulo);
        return;
      case 'limpar':
        if (!confirm('Apagar sensores e regras e começar do zero?')) return;
        st = normalizar({ driver: st.driver, drive: st.drive, arena: st.arena, aleatoria: st.aleatoria, infinita: st.infinita, senao: [passo('parar', VEL.med, 0)] });
        ui.exemplo = null;
        ui.slot = 1;
        renderTudo();
        return;
      case 'driver': st.driver = v; break;
      case 'drive': st.drive = v; break;
      case 'slot': selecionarSlot(Number(b.getAttribute('data-slot'))); return;
      case 'tipo':
        st.slots[ui.slot] = normSlot({ tipo: v });
        ui.exemplo = null;
        break;
      case 'modo':
        st.slots[ui.slot].modo = v;
        break;
      case 'remSensor':
        st.slots[ui.slot] = null;
        limparRegras();
        ui.exemplo = null;
        break;
      case 'novaRegraSensor':
        st.regras.push({ id: nid(), conds: [condPadrao(ui.slot)], passos: [passo('parar', VEL.med, 0)] });
        break;
      case 'novaRegra': {
        var prim = sensoresMontados(st)[0];
        if (!prim) return;
        st.regras.push({ id: nid(), conds: [condPadrao(ui.slot !== null && st.slots[ui.slot] ? ui.slot : prim.i)], passos: [passo('parar', VEL.med, 0)] });
        break;
      }
      case 'subir':
      case 'descer': {
        var idx = st.regras.indexOf(r);
        var alvo = act === 'subir' ? idx - 1 : idx + 1;
        if (idx < 0 || alvo < 0 || alvo >= st.regras.length) return;
        st.regras.splice(idx, 1);
        st.regras.splice(alvo, 0, r);
        break;
      }
      case 'remRegra':
        st.regras = st.regras.filter(function (x) { return x !== r; });
        break;
      case 'teste':
        if (!r || !r.conds[ci]) return;
        r.conds[ci].teste = v;
        break;
      case 'addCond':
        if (!r || r.conds.length >= 2) return;
        r.conds.push(condPadrao(Number(b.getAttribute('data-slot'))));
        break;
      case 'remCond':
        if (!r || r.conds.length < 2) return;
        r.conds.splice(ci, 1);
        break;
      case 'vel':
        if (!passos || !passos[j]) return;
        passos[j].vel = Number(v);
        break;
      case 'addPasso':
        if (!passos || passos.length >= MAX_PASSOS) return;
        if (passos[passos.length - 1].t === 0) passos[passos.length - 1].t = 0.5;
        passos.push(passo('frente', VEL.med, 0));
        break;
      case 'remPasso':
        if (!passos || passos.length < 2) return;
        passos.splice(j, 1);
        break;
      case 'aba': mudarAba(b.getAttribute('data-aba')); return;
      case 'copiar': copiarCodigo(); return;
      case 'baixar': baixarCodigo(); return;
      case 'fecharIde': ui.ajudaIde = false; renderCodigo(); return;
      case 'testar': mudarAba('sim'); rodarSim(); return;
      case 'simRodar': rodarSim(); return;
      case 'simPausar': pausarSim(); return;
      case 'pistaAleat':
        st.aleatoria = !st.aleatoria;
        if (st.aleatoria) st.infinita = false;
        salvar();
        aplicarPista();
        return;
      case 'pistaInf':
        if (el.pistaInf && el.pistaInf.disabled) return;
        st.infinita = !st.infinita;
        if (st.infinita) st.aleatoria = false;
        salvar();
        aplicarPista();
        return;
      case 'novaPista':
        if (sim && (st.aleatoria || st.infinita)) sim.novaPista();
        if (simRodando) rodarSim();
        syncPistaLab();
        return;
      default: return;
    }
    renderTudo();
  }

  function onChange(e) {
    var t = e.target;
    var act = t.getAttribute && t.getAttribute('data-act');
    if (t === el.arena) {
      st.arena = t.value;
      salvar();
      if (simRodando) rodarSim();
      else if (sim) { sim.resetArena(st.arena); simArenaAtual = st.arena; }
      syncPistaLab();
      return;
    }
    if (act === 'acao') {
      var ps = passosDe(t.getAttribute('data-r'));
      var j = Number(t.getAttribute('data-j'));
      if (!ps || !ps[j]) return;
      ps[j].acao = t.value;
      if (t.value !== 'parar' && !ps[j].vel) ps[j].vel = VEL.med;
      renderTudo();
      return;
    }
    if (act === 'tempo' || act === 'cm' || act === 'limite') {
      aplicarSlider(t);
      renderTudo();
    }
  }

  function aplicarSlider(t) {
    var act = t.getAttribute('data-act');
    var val = Number(t.value);
    var out = t.nextElementSibling;
    if (act === 'limite') {
      st.limite = val;
      if (out) out.textContent = val;
    } else if (act === 'cm') {
      var r = regraPorId(t.getAttribute('data-r'));
      var c = r && r.conds[Number(t.getAttribute('data-c'))];
      if (!c) return;
      c.cm = val;
      if (out) out.textContent = val + ' cm';
    } else if (act === 'tempo') {
      var ps = passosDe(t.getAttribute('data-r'));
      var p = ps && ps[Number(t.getAttribute('data-j'))];
      if (!p) return;
      p.t = val / 10;
      if (out) out.textContent = p.t > 0 ? fmtS(p.t) + ' s' : 'contínuo';
    }
  }

  function onInput(e) {
    var t = e.target;
    var act = t.getAttribute && t.getAttribute('data-act');
    if (act === 'tempo' || act === 'cm' || act === 'limite') {
      aplicarSlider(t);
      soCodigo();
    }
  }

  function mudarAba(aba) {
    ui.aba = aba;
    dlg.querySelectorAll('.lab-tab').forEach(function (b) {
      var on = b.getAttribute('data-aba') === aba;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    el.paneCodigo.hidden = aba !== 'codigo';
    el.paneSim.hidden = aba !== 'sim';
    if (aba === 'sim') garantirSim();
  }

  function copiarCodigo() {
    var feito = function () {
      ui.ajudaIde = true;
      renderCodigo();
      mudarAba('codigo');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(gerado.ide).then(feito, function () { toast('Não consegui copiar: use ⬇ .ino'); });
    } else {
      toast('Copiar não suportado aqui: use ⬇ .ino');
    }
  }

  function baixarCodigo() {
    var blob = new Blob([gerado.ide], { type: 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'robo_lab.ino';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- simulador (instância própria) ----------

  function garantirSim() {
    if (sim) return true;
    if (!global.RoboStormSimulator) {
      el.simSt.textContent = 'Simulador indisponível (robo-sim.js não carregou).';
      el.simSt.classList.add('erro');
      return false;
    }
    sim = new global.RoboStormSimulator({
      canvas: el.canvas,
      onStatus: function (s) {
        if (!s.ok) {
          el.simSt.textContent = s.message;
          el.simSt.classList.add('erro');
        }
      }
    });
    el.arena.value = st.arena;
    sim.setHardwareConfig(hwParaSim(st), 0, true);
    sim.resetArena(st.arena);
    var modoInit = st.infinita ? 'infinita' : (st.aleatoria ? 'aleatoria' : 'fixa');
    if (sim.setModoPista) sim.setModoPista(modoInit);
    else if (st.aleatoria) sim.setPistaAleatoria(true);
    simArenaAtual = st.arena;
    syncPistaLab();
    return true;
  }

  // Pista fixa × aleatória × infinita (só sorteia o cenário; o Lab continua sem IA)
  function syncPistaLab() {
    if (!el.pistaAleat) return;
    var infSuportado = !(window.RoboStormPista && window.RoboStormPista.infinitoSuportado)
      ? (st.arena !== 'sumo' && st.arena !== 'futebol')
      : window.RoboStormPista.infinitoSuportado(st.arena);
    var infEfetiva = Boolean(st.infinita && infSuportado);
    el.pistaAleat.setAttribute('aria-pressed', st.aleatoria ? 'true' : 'false');
    el.pistaAleat.textContent = st.aleatoria ? '🎲 Pista aleatória' : '🎲 Pista fixa';
    if (el.pistaInf) {
      el.pistaInf.disabled = !infSuportado;
      el.pistaInf.setAttribute('aria-pressed', infEfetiva ? 'true' : 'false');
      el.pistaInf.title = infSuportado
        ? 'Pista infinita em paisagem com dificuldade crescente'
        : 'Pista infinita não se aplica a Sumô/Futebol (arenas fechadas)';
    }
    el.novaPista.hidden = !(st.aleatoria || infEfetiva);
    var info = (st.aleatoria || infEfetiva) && sim && sim.getPistaInfo ? sim.getPistaInfo() : null;
    el.novaPista.title = info ? ('Sortear outra pista (atual: ' + info.resumo + ')') : 'Sortear outra pista';
    if (el.canvas && el.canvas.parentElement) {
      el.canvas.parentElement.classList.toggle('modo-infinito', infEfetiva);
    }
  }

  function aplicarPista() {
    if (sim) {
      var modo = st.infinita ? 'infinita' : (st.aleatoria ? 'aleatoria' : 'fixa');
      if (sim.setModoPista) sim.setModoPista(modo);
      else sim.setPistaAleatoria(st.aleatoria);
      if (simRodando) rodarSim();
    }
    syncPistaLab();
  }

  function rodarSim() {
    if (!garantirSim()) return;
    vivo = { ri: null, pj: 0, ate: 0 };
    ativoUlt = null;
    simPausado = false;
    sim.setPaused(false);
    el.pausar.textContent = '⏸ Pausar';
    el.simSt.classList.remove('erro');
    el.simSt.textContent = 'Executando…';
    sim.setHardwareConfig(hwParaSim(st), 0, true);
    var res = sim.loadAndRun(gerado.sim, { preset: st.arena });
    simArenaAtual = st.arena;
    simRodando = !!(res && res.ok);
    if (!simRodando) {
      el.simSt.textContent = 'Erro ao rodar: ' + ((res && res.error) || 'desconhecido');
      el.simSt.classList.add('erro');
      return;
    }
    if (!vivoRaf) vivoRaf = requestAnimationFrame(tickVivo);
  }

  function pausarSim() {
    if (!sim || !simRodando) return;
    simPausado = sim.togglePause();
    el.pausar.textContent = simPausado ? '▶ Continuar' : '⏸ Pausar';
  }

  function pararSim() {
    if (sim) sim.stop();
    simRodando = false;
    if (vivoRaf) cancelAnimationFrame(vivoRaf);
    vivoRaf = 0;
    limparAtivos();
  }

  // Ao editar com o simulador rodando, reaplica o código sem reposicionar o robô.
  function agendarReaplicar() {
    if (!simRodando || !sim) return;
    clearTimeout(reaplicarTimer);
    reaplicarTimer = setTimeout(function () {
      if (!simRodando) return;
      if (simArenaAtual !== st.arena) { rodarSim(); return; }
      vivo = { ri: null, pj: 0, ate: 0 };
      ativoUlt = null;
      sim.setHardwareConfig(hwParaSim(st), 0, true);
      var res = sim.applyCode(gerado.sim);
      el.simSt.classList.toggle('erro', !(res && res.ok));
      el.simSt.textContent = res && res.ok ? 'Código atualizado ao vivo.' : 'Erro: ' + ((res && res.error) || '');
    }, 300);
  }

  function limparAtivos() {
    if (!dlg) return;
    dlg.querySelectorAll('.lab-ativa,.lab-ativo').forEach(function (n) { n.classList.remove('lab-ativa', 'lab-ativo'); });
    if (el.lnEls) Array.prototype.forEach.call(el.lnEls, function (n) { n.classList.remove('at'); });
    ativoUlt = null;
  }

  function leituraTexto(s, ss) {
    if (s.tipo === 'us') return ss.lastCm + ' cm';
    if (s.tipo === 'ir' && s.modo === 'analog') return String(ss.lastAnalog);
    return ss.lastDigital ? 'HIGH' : 'LOW';
  }

  function tickVivo() {
    if (!simRodando || !dlg || !dlg.open) { vivoRaf = 0; return; }
    vivoRaf = requestAnimationFrame(tickVivo);
    var agora = performance.now();
    if (agora - vivoUlt < 110) return;
    vivoUlt = agora;
    var r = sim.robots[0];
    var cego = vivo.ate > r.simClockMs;

    st.slots.forEach(function (s, i) {
      var out = document.getElementById('labVivo' + i);
      if (!out) return;
      var ss = null;
      for (var k = 0; k < r.sensors.length; k++) if (r.sensors[k].uid === 'lab' + i) ss = r.sensors[k];
      out.textContent = s && ss ? leituraTexto(s, ss) : '';
    });
    var svg = document.getElementById('labSvg');
    if (svg) svg.classList.toggle('cego', cego);
    var tag = document.getElementById('labCegoTag');
    if (tag) tag.hidden = !cego;

    var rid = vivo.ri === -1 ? 'senao' : (vivo.ri !== null ? gerado.regraIds[vivo.ri] : null);
    var chave = rid ? 'passo:' + rid + ':' + vivo.pj : null;
    if (chave !== ativoUlt) {
      limparAtivos();
      ativoUlt = chave;
      if (rid) {
        var re = dlg.querySelector('[data-k="' + (rid === 'senao' ? 'senao' : 'regra:' + rid) + '"]');
        if (re) re.classList.add('lab-ativa');
        var pe = dlg.querySelector('.lab-passo[data-k="' + chave + '"]');
        if (pe) pe.classList.add('lab-ativo');
        gerado.linhas.forEach(function (l, i) {
          if (l.k[0] === chave && el.lnEls[i]) el.lnEls[i].classList.add('at');
        });
      }
    }
    if (!el.simSt.classList.contains('erro')) {
      var nome = rid === 'senao' ? 'Senão' : (rid ? 'Regra ' + (vivo.ri + 1) : '—');
      el.simSt.textContent = (simPausado ? 'Pausado' : 'Executando') + ' · ' + nome + (rid ? ' · Passo ' + (vivo.pj + 1) : '') +
        (cego ? ' · ⏸ delay: sensores ignorados' : '') + ' · ' + r.maneuver;
    }
  }

  // Marcadores chamados pelo código do simulador (não aparecem no .ino da IDE)
  global.__rsLab = {
    m: function (ri, pj, ms) {
      vivo.ri = ri;
      vivo.pj = pj;
      vivo.ate = sim ? sim.robots[0].simClockMs + ms : 0;
    }
  };

  // ---------- abrir / fechar ----------

  function abrir() {
    montar();
    if (!st) st = carregar();
    el.arena.value = st.arena;
    renderTudo();
    syncPistaLab();
    mostrarCartao(null);
    if (!dlg.open) {
      document.documentElement.classList.add('lab-aberto');
      dlg.showModal();
      dlg.focus();
    }
  }

  function fechar() {
    if (dlg && dlg.open) dlg.close();
  }

  global.RoboStormLab = { abrir: abrir, fechar: fechar, gerar: gerar, normalizar: normalizar, estadoExemplo: estadoExemplo, hwParaSim: hwParaSim };

  var estilo = document.createElement('style');
  estilo.textContent = CSS;
  document.head.appendChild(estilo);

  // Acesso discreto (fase de teste)
  var btn = document.getElementById('btnLabAcesso');
  if (btn) btn.addEventListener('click', abrir);
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
      e.preventDefault();
      if (dlg && dlg.open) fechar(); else abrir();
    }
  });
  if (/[?&]lab=1\b/.test(location.search)) setTimeout(abrir, 0);
})(window);
