/* Ficha de montagem: desenho com medidas, ligacao dos pinos, pecas e passos.
 * Suporta os 14 pre-treinados (padrao 8 IR + 3 US +-50 deg, layout aprovado)
 * e qualquer modelo dinamico (novos treinos RL GPU de linha/sumo/futebol,
 * codigo ativo do Editor e robos da Otimizacao com sensores customizados).
 */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cm = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };

  // Medidas do simulador (1 px = 0,45 cm) contadas a partir do EIXO DAS RODAS, que fica 10 px atrás do centro do robô (2WD traseira).
  var P = 0.45;
  var G = { bitola: 34 * P, ir: 32 * P, irVao: 34 * P, us: 34 * P, usLat: 14 * P, usAng: 50, usAlt: 4, irAlt: 0.6,
    tras: 6 * P, frente: 28 * P, rodizio: 22 * P, chLarg: 12, roda: 6.5, rodaLarg: 2.6, chZ0: 1.5, chZ1: 6.5 };

  // ---------- pinos lidos do .ino ----------
  function fmtPin(v, esp) {
    if (v == null || v === '') return '?';
    var s = String(v).trim();
    if (!s) return '?';
    if (/^(GPIO|D|A)/i.test(s)) return s.toUpperCase();
    return esp ? ('GPIO' + s) : (/^\d+$/.test(s) ? ('D' + s) : s);
  }

  function extractPinSection(code, esp) {
    if (esp) {
      var m = code.match(/#ifdef\s+ESP32\s*\r?\n([\s\S]*?)#else/);
      if (m) return m[1];
    }
    var mElse = code.match(/#ifdef\s+ESP32[\s\S]*?#else\s*\r?\n([\s\S]*?)#endif/);
    if (!esp && mElse) return mElse[1];
    return code;
  }

  function readConstPin(t, names, esp) {
    for (var i = 0; i < names.length; i++) {
      var re = new RegExp('(?:const\\s+int|int|#define)\\s+' + names[i] + '(?:\\s*=\\s*|\\s+)(\\w+)');
      var q = t.match(re);
      if (q) return fmtPin(q[1], esp);
    }
    return null;
  }

  function pinos(code, alvo) {
    var esp = alvo === 'esp32';
    var t = extractPinSection(code, esp);
    var ir = (t.match(/SENSORES_IR\[8\]\s*=\s*\{([^}]*)\}/) || [])[1] || '';
    var o = { ir: ir ? ir.split(',').map(function (x) { return fmtPin(x.trim(), esp); }) : [] };
    ['ENA', 'IN1', 'IN2', 'ENB', 'IN3', 'IN4', 'TRIG_US', 'ECHO_E', 'ECHO_C', 'ECHO_D'].forEach(function (k) {
      var q = t.match(new RegExp('const int ' + k + '\\s*=\\s*(\\w+)'));
      o[k] = fmtPin(q ? q[1] : null, esp);
    });
    return o;
  }

  // ---------- cotas ----------
  function seta(x, y, a, c) {
    var s = 8, w = 0.36;
    return '<path class="' + c + '" d="M' + (x + s * Math.cos(a + w)) + ' ' + (y + s * Math.sin(a + w)) + 'L' + x + ' ' + y + 'L' + (x + s * Math.cos(a - w)) + ' ' + (y + s * Math.sin(a - w)) + '"/>';
  }
  function cotaH(x1, x2, y, txt, crit, ys) {
    var c = crit ? 'dc' : 'd';
    return (ys || []).map(function (v, i) { return '<path class="ext" d="M' + (i ? x2 : x1) + ' ' + v + 'V' + (y + (y > v ? 5 : -5)) + '"/>'; }).join('') +
      '<path class="' + c + '" d="M' + x1 + ' ' + y + 'H' + x2 + '"/>' + seta(x1, y, 0, c) + seta(x2, y, Math.PI, c) +
      '<text x="' + (x1 + x2) / 2 + '" y="' + (y - 6) + '" text-anchor="middle" class="' + (crit ? 'tc' : 'ts') + '">' + txt + '</text>';
  }
  function cotaV(y1, y2, x, txt, crit, xs) {
    var c = crit ? 'dc' : 'd', a = Math.min(y1, y2), b = Math.max(y1, y2);
    return (xs || []).map(function (v, i) { return '<path class="ext" d="M' + v + ' ' + (i ? y2 : y1) + 'H' + (x + (x > v ? 5 : -5)) + '"/>'; }).join('') +
      '<path class="' + c + '" d="M' + x + ' ' + a + 'V' + b + '"/>' + seta(x, a, Math.PI / 2, c) + seta(x, b, -Math.PI / 2, c) +
      '<text transform="translate(' + (x - 6) + ' ' + (a + b) / 2 + ') rotate(-90)" text-anchor="middle" class="' + (crit ? 'tc' : 'ts') + '">' + txt + '</text>';
  }
  function svg(vb, rot, s) { return '<div class="rola"><svg viewBox="' + vb + '" role="img" aria-label="' + rot + '">' + s + '</svg></div>'; }

  // ---------- layout padrao aprovado (14 pre-treinados) ----------
  function vistaCima(G) {
    var k = 20, X0 = 330, Y0 = 446, b = G.bitola / 2, s = '';
    var x = function (v) { return X0 + v * k; }, y = function (v) { return Y0 - v * k; };
    s += '<rect class="f" x="' + x(-G.chLarg / 2) + '" y="' + y(G.frente) + '" width="' + G.chLarg * k + '" height="' + (G.frente + G.tras) * k + '" rx="8"/>';
    [-1, 1].forEach(function (l) {
      s += '<rect class="m" x="' + x(l * b - G.rodaLarg / 2) + '" y="' + y(G.roda / 2) + '" width="' + G.rodaLarg * k + '" height="' + G.roda * k + '" rx="5"/>';
      s += '<rect class="n" x="' + x(l * 3.9 - 1.1) + '" y="' + y(5.2) + '" width="' + 2.2 * k + '" height="' + 6.4 * k + '" rx="3"/>';
      s += '<text class="lb" x="' + x(l * 3.9) + '" y="' + y(2.6) + '" text-anchor="middle">TT</text>';
    });
    s += '<path class="e" d="M' + X0 + ' 60V530M' + (x(-b) - 38) + ' ' + Y0 + 'H' + (x(b) + 38) + '"/>';
    s += '<circle class="m" cx="' + X0 + '" cy="' + y(G.rodizio) + '" r="14"/><text class="lb" x="' + (X0 - 22) + '" y="' + (y(G.rodizio) + 5) + '" text-anchor="end">Rodízio</text>';
    [-1, 0, 1].forEach(function (u) {
      s += '<g transform="translate(' + x(u * G.usLat) + ' ' + y(G.us) + ') rotate(' + u * G.usAng + ')"><path d="M0 -2L-13 -54M0 -2L13 -54" class="ext" stroke-dasharray="4 4"/>' +
        '<rect class="m" x="-45" y="0" width="90" height="7"/><rect class="m" x="-38" y="-10" width="30" height="10"/><rect class="m" x="8" y="-10" width="30" height="10"/></g>';
    });
    s += '<text class="lb" x="' + (x(-G.usLat) - 50) + '" y="' + (y(G.us) - 44) + '" text-anchor="end">Ultrassom 50°</text><text class="lb" x="' + (x(G.usLat) + 50) + '" y="' + (y(G.us) - 44) + '">Ultrassom 50°</text>';
    var yi = y(G.ir);
    for (var i = 0; i < 8; i++) {
      var xi = x(-G.irVao / 2 + i * G.irVao / 7);
      s += '<rect class="k" x="' + (xi - 7) + '" y="' + (yi - 5) + '" width="14" height="12"/><text x="' + (xi + (i === 0 ? -24 : i === 7 ? 24 : 0)) + '" y="' + (yi + 26) + '" text-anchor="middle" class="tc">S' + (i + 1) + '</text>';
    }
    var yu = y(G.us);
    s += cotaH(x(-G.usLat), X0, 50, cm(G.usLat), 1, [yu - 12, yu - 60]) + cotaH(X0, x(G.usLat), 50, cm(G.usLat), 1, [yu - 60, yu - 12]);
    s += cotaH(x(-b), x(b), 596, 'Entre os centros das rodas: ' + cm(G.bitola), 1, [y(-G.roda / 2) + 4, y(-G.roda / 2) + 4]);
    s += cotaH(x(-G.chLarg / 2), x(G.chLarg / 2), 560, 'Chassi: ' + cm(G.chLarg), 0, [y(-G.tras) + 4, y(-G.tras) + 4]);
    s += cotaV(yi, Y0, 82, 'Eixo ao IR: ' + cm(G.ir), 1, [x(-G.irVao / 2) - 10, x(-b) - 40]);
    s += cotaV(yu, Y0, 44, 'Eixo ao ultrassom: ' + cm(G.us), 1, [x(-G.usLat) - 36, x(-b) - 40]);
    s += cotaV(y(G.rodizio), Y0, 560, 'Eixo ao rodízio: ' + cm(G.rodizio), 0, [X0 + 16, x(b) + 40]);
    s += cotaV(y(G.frente), y(-G.tras), 600, 'Chassi: ' + cm(G.frente + G.tras), 0, [x(G.chLarg / 2) + 4, x(G.chLarg / 2) + 4]);
    s += cotaV(Y0, y(-G.tras), 636, cm(G.tras), 0, [x(b) + 40, x(G.chLarg / 2) + 4]);
    s += '<text class="lb" x="' + X0 + '" y="20" text-anchor="middle">▲ Frente</text>';
    return svg('20 0 630 608', 'Vista de cima do robô com medidas em centímetros', s);
  }

  function vistaLado(G) {
    var k = 20, X0 = 190, Y0 = 250, r = G.roda / 2, s = '';
    var x = function (v) { return X0 + v * k; }, y = function (v) { return Y0 - v * k; };
    s += '<path class="n" d="M40 ' + Y0 + 'H610"/>';
    s += '<rect class="f" x="' + x(-G.tras) + '" y="' + y(G.chZ1) + '" width="' + (G.frente + G.tras) * k + '" height="' + (G.chZ1 - G.chZ0) * k + '" rx="6"/>';
    s += '<circle class="m" cx="' + X0 + '" cy="' + y(r) + '" r="' + r * k + '"/><circle class="n" cx="' + X0 + '" cy="' + y(r) + '" r="7"/>';
    s += '<circle class="m" cx="' + x(G.rodizio) + '" cy="' + y(0.75) + '" r="15"/>';
    s += '<path class="n" d="M' + x(G.frente) + ' ' + y(2.2) + 'H' + x(G.ir) + 'V' + y(G.irAlt + 0.7) + 'M' + x(G.frente) + ' ' + y(G.usAlt) + 'H' + (x(G.us) - 20) + '"/>';
    s += '<rect class="k" x="' + (x(G.ir) - 8) + '" y="' + y(G.irAlt + 0.7) + '" width="16" height="14"/>';
    s += '<rect class="m" x="' + (x(G.us) - 20) + '" y="' + (y(G.usAlt) - 20) + '" width="8" height="40"/><rect class="m" x="' + (x(G.us) - 12) + '" y="' + (y(G.usAlt) - 15) + '" width="12" height="30"/>';
    s += cotaV(y(G.usAlt), Y0, 560, cm(G.usAlt), 1, [x(G.us) + 4, 570]);
    s += cotaV(y(G.chZ1), Y0, 100, cm(G.chZ1), 0, [x(-G.tras) - 4, 110]);
    s += '<path class="ext" d="M' + x(G.ir) + ' ' + (y(G.irAlt) + 2) + 'V276H' + (x(G.ir) + 12) + '"/><text class="tc" x="' + (x(G.ir) + 16) + '" y="281">IR: 0,6 do chão</text>';
    s += '<text class="lb" x="' + x(8) + '" y="' + y(4.6) + '" text-anchor="middle">Placa, L298N e bateria</text>';
    s += '<text class="lb" x="' + X0 + '" y="281" text-anchor="middle">Roda: diâmetro 6,5</text><text class="lb" x="' + x(G.us) + '" y="' + (y(G.usAlt) - 32) + '" text-anchor="middle">Ultrassom</text>';
    return svg('20 108 630 184', 'Vista de lado do robô com alturas em centímetros', s);
  }

  function ligacao(p, esp, giro) {
    var s = '', bx = 235, bw = 170, y0 = 34, h = 25, fim = y0 + 12 * h + 10;
    var pino = function (x, y, t, an) { return '<text class="tc" x="' + x + '" y="' + (y + 5) + '" text-anchor="' + an + '">' + t + '</text>'; };
    s += '<rect class="m" x="' + bx + '" y="16" width="' + bw + '" height="' + (fim - 16) + '" rx="6"/><text class="lb" x="' + (bx + bw / 2) + '" y="' + (fim - 12) + '" text-anchor="middle">' + (esp ? 'ESP32 DevKit' : 'Arduino Nano') + '</text>';
    s += '<rect class="f" x="22" y="16" width="118" height="' + (8 * h + 26) + '"/><text class="lb" x="81" y="' + (y0 + 8 * h + 2) + '" text-anchor="middle">8 TCRT5000</text>';
    p.ir.forEach(function (v, i) {
      var yy = y0 + i * h;
      s += '<path class="n" d="M140 ' + yy + 'H' + bx + '"/><text x="132" y="' + (yy + 5) + '" text-anchor="end">S' + (i + 1) + ', AO</text>' + pino(bx + 8, yy, v, 'start');
    });
    s += '<rect class="f" x="500" y="16" width="140" height="' + (6 * h + 26) + '"/><text class="lb" x="570" y="' + (y0 + 6 * h + 2) + '" text-anchor="middle">Ponte H L298N</text>';
    ['ENA', 'IN1', 'IN2', 'ENB', 'IN3', 'IN4'].forEach(function (n, i) {
      var yy = y0 + i * h;
      s += '<path class="n" d="M' + (bx + bw) + ' ' + yy + 'H500"/><text x="508" y="' + (yy + 5) + '">' + n + '</text><text class="ts" x="634" y="' + (yy + 5) + '" text-anchor="end">' + (i < 3 ? 'mot. esq.' : 'mot. dir.') + '</text>' + pino(bx + bw - 8, yy, p[n], 'end');
    });
    var y1 = y0 + 7 * h + 24;
    s += '<rect class="f" x="500" y="' + (y1 - 18) + '" width="140" height="' + (4 * h + 26) + '"/><text class="lb" x="570" y="' + (y1 + 4 * h + 2) + '" text-anchor="middle">3 HC-SR04</text>';
    [['TRIG dos 3', 'TRIG_US'], ['ECHO esq.', 'ECHO_E'], ['ECHO centro', 'ECHO_C'], ['ECHO dir.', 'ECHO_D']].forEach(function (d, i) {
      var yy = y1 + i * h;
      s += '<path class="n" d="M' + (bx + bw) + ' ' + yy + 'H500"/><text x="508" y="' + (yy + 5) + '">' + d[0] + '</text>' + pino(bx + bw - 8, yy, p[d[1]], 'end');
      if (esp && i) s += '<rect class="m" x="424" y="' + (yy - 10) + '" width="60" height="20"/><text x="454" y="' + (yy + 5) + '" text-anchor="middle" class="ts">divisor</text>';
    });
    // alimentação
    var a = fim + 76;
    [[22, 124, 'LiPo 3S'], [184, 76, 'Chave'], [300, 130, 'Regulador 5 V'], [500, 140, 'L298N, +12 V']].forEach(function (c) {
      s += '<rect class="f" x="' + c[0] + '" y="' + (a - 18) + '" width="' + c[1] + '" height="36"/><text class="lb" x="' + (c[0] + c[1] / 2) + '" y="' + (a + 5) + '" text-anchor="middle">' + c[2] + '</text>';
    });
    s += '<path class="n" d="M146 ' + a + 'H184M260 ' + a + 'H300M280 ' + a + 'V' + (a + 32) + 'H570V' + (a + 18) + '"/><circle class="k" cx="280" cy="' + a + '" r="4"/>';
    s += '<path class="n" d="M365 ' + (a - 18) + 'V' + fim + '"/><text x="374" y="' + (a - 32) + '">5 V: placa' + (esp ? ' (VIN)' : '') + (esp ? ' e ultrassons' : ', IR e ultrassons') + '</text>';
    if (esp) s += '<path class="n" d="M' + bx + ' ' + (fim - 30) + 'H81V' + (y0 + 8 * h + 8) + '"/><text x="90" y="' + (fim - 37) + '">3,3 V para os IR</text>';
    s += '<text x="22" y="' + (a + 58) + '">GND: ligue todos os componentes no mesmo ponto.</text>';
    if (giro) s += '<text x="22" y="' + (a + 82) + '">MPU-6050: VCC em 3,3 V, SDA no GPIO21 e SCL no GPIO22.</text>';
    return svg('12 8 640 ' + (a + (giro ? 86 : 62)), 'Diagrama de ligação dos pinos', s);
  }

  function desenha(m, code) {
    // O firmware descreve o avanço a partir do centro. As cotas partem do eixo traseiro.
    var us = /Montagem US \(px\):\s*(\d+),\s*(\d+)/.exec(code);
    var medidas = us && +us[1] > 0 && +us[1] <= 32 && +us[2] > 0 && +us[2] <= 28
      ? Object.assign({}, G, { us: (+us[1] + 10) * P, usLat: +us[2] * P }) : G;
    var esp = m.alvo === 'esp32', p = pinos(code, m.alvo), cal = /calibrarIR\(\)/.test(code), giro = /lerGiroGraus/.test(code);
    var pwm = (code.match(/VEL_MAX_PWM = (\d+)/) || [])[1];
    var ln = code.split('\n').findIndex(function (l) { return /const int ENA/.test(l); }) + 1;
    var pecas = [['1', esp ? 'ESP32 DevKit' : 'Arduino Nano'], ['1', 'Ponte H L298N'], ['2', 'Motor TT amarelo 1:48 com roda de 6,5 cm'], ['1', 'Rodízio (roda boba)'],
      ['8', 'Módulo TCRT5000 com saída analógica (AO)'], ['3', 'Ultrassom HC-SR04']];
    if (giro) pecas.push(['1', 'Giroscópio MPU-6050 (módulo GY-521)']);
    if (esp) pecas.push(['3 + 3', 'Resistores de 1 kΩ e 2 kΩ, para o divisor de cada Echo']);
    pecas.push(['1', 'Bateria LiPo 3S 850 mAh (11,1 V)'], ['1', 'Chave liga/desliga'], ['1', 'Regulador step-down ajustado em 5 V'], ['1', 'Chassi de ' + cm(G.chLarg) + ' × ' + cm(G.frente + G.tras) + ' cm (acrílico, MDF ou impresso)']);
    var passos = [
      'Corte o chassi e marque a linha do eixo a ' + cm(G.tras) + ' cm da borda de trás. As medidas partem dela.',
      'Fixe os dois motores com as rodas a ' + cm(G.bitola) + ' cm uma da outra, de centro a centro. Ponha o rodízio na frente.',
      'Monte a barra com os 8 TCRT5000 a ' + cm(G.ir) + ' cm do eixo, um a cada ' + cm(G.irVao / 7) + ' cm e a 0,6 cm do chão. S1 fica à esquerda, vendo o robô de cima.',
      'Fixe os 3 ultrassons a ' + cm(G.usAlt) + ' cm do chão: um reto no centro e dois a ' + cm(medidas.usLat) + ' cm para os lados, virados 50° para fora.',
      'Ajuste o regulador em 5 V com um multímetro antes de conectar a placa.',
      'Ligue os fios pelo diagrama. Tire os jumpers de ENA e ENB da L298N, senão o código não controla a velocidade.' + (esp ? ' Em cada Echo, ponha 1 kΩ entre o sensor e o GPIO, e 2 kΩ entre o GPIO e o GND.' : ''),
      'Grave o .ino pela Arduino IDE, com a placa “' + (esp ? 'ESP32 Dev Module' : 'Arduino Nano') + '”.',
      'Com as rodas no ar, confira se os dois motores giram para a frente. Se um girar ao contrário, inverta os dois fios dele na L298N.',
      cal ? 'Coloque o robô em cima da linha, com espaço livre em volta, e ligue. Ele gira uns 2 segundos para calibrar os sensores e começa a andar.'
        : 'Leia cada sensor IR no branco e no preto e ajuste <code>IR_MIN</code> e <code>IR_MAX</code> no código. Este modelo não se calibra sozinho.'];
    if (giro) passos.splice(4, 0, 'Fixe o MPU-6050 deitado e reto no chassi, com os componentes para cima. Ligue VCC em 3,3 V, GND, SDA no GPIO21 e SCL no GPIO22.');
    var avisos = (esp ? ['O Echo do HC-SR04 sai em 5 V e pode queimar a ESP32. Use o divisor nos três.', 'Ligue os TCRT5000 em 3,3 V, nunca em 5 V.',
      'Se a ESP32 não ligar ou não gravar, solte o fio do IN3 (' + p.IN3 + '), grave e ligue o fio de novo.', 'Não ative o Wi-Fi no código: ele atrapalha a leitura de S7 e S8.']
      : ['Use o Nano. O UNO comum não tem A6 e A7, e os sensores S7 e S8 ficariam sem pino.'])
      .concat(giro ? ['Ligue o robô parado e já apontado para a frente da pista. Ele mede o giroscópio por cerca de 1 segundo antes de andar.'] : [])
      .concat(['O código limita o motor a ' + pwm + ' de 255 porque a bateria passa dos 6 V dos motores TT. Não aumente.', 'Não alimente a placa pelo 5 V da L298N com essa bateria.']);
    var f = $('fichaFolha');
    f.innerHTML = '<div class="moldura"><div class="abas" role="tablist"><button type="button" role="tab" data-a="1">Desenho e medidas</button><button type="button" role="tab" data-a="2">Ligação dos pinos</button><button type="button" role="tab" data-a="3">Peças e montagem</button></div>' +
      '<div class="vistas"><div><div class="sec" data-s="1"><h3>Vista de cima</h3>' + vistaCima(medidas) + '<div class="leg"><span><b>Em destaque:</b> medida usada no simulador, siga à risca</span><span>As outras são sugestão</span><span>Sensores IR: um a cada ' + cm(G.irVao / 7) + ' cm</span></div></div></div>' +
      '<div><div class="sec" data-s="1"><h3>Vista de lado</h3>' + vistaLado(medidas) + '</div><div class="sec lig" data-s="2"><h3>Ligação dos pinos</h3>' + ligacao(p, esp, giro) + '</div></div></div>' +
      '<div class="textos"><div class="sec" data-s="3"><h3>Peças</h3><table><thead><tr><th>Qtd.</th><th>Peça</th></tr></thead><tbody>' +
      pecas.map(function (l) { return '<tr><td class="q">' + l[0] + '</td><td>' + l[1] + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<div class="aviso"><h3>Antes de ligar</h3><ul>' + avisos.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ul></div></div>' +
      '<div class="sec" data-s="3"><h3>Montagem</h3><ol>' + passos.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ol></div></div>' +
      '<div class="carimbo"><div><small>Modelo</small><strong>' + esc(m.titulo) + '</strong></div><div><small>Arquivo</small><strong>' + esc(m.arquivo) + '.ino (pinos na linha ' + ln + ')</strong></div><div><small>Placa</small><strong>' + (esp ? 'ESP32 DevKit' : 'Arduino Nano') + '</strong></div><div><small>Medidas</small><strong>em centímetros</strong></div></div></div>';
  }

  // ---------- parser e renderizador dinamico (RL novos, Sumo, Futebol, Editor, Otimizacao) ----------
  function findCatalog(listName, id) {
    var cat = window.RoboStormCatalog;
    var arr = (cat && Array.isArray(cat[listName])) ? cat[listName] : [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }

  function parseInoSpec(meta, code, hwConfig) {
    code = String(code || '');
    meta = meta || {};
    var hasEspIfdef = /#ifdef\s+ESP32/i.test(code);
    var esp = meta.alvo === 'esp32' || (!meta.alvo && (meta.boardId === 'esp32' || hasEspIfdef));
    var t = extractPinSection(code, esp);
    var isAfMotor = /AF_DCMotor|AFMotor/i.test(code);

    var pStd = pinos(code, esp ? 'esp32' : 'arduino');
    var hasHighUs = /const\s+int\s+ECHO_AE\b/.test(t);
    var hasBorda = /const\s+int\s+BORDA_E\b/.test(t);
    var hasTrig3 = /const\s+int\s+TRIG_E\b/.test(t);
    var hasBumper = /const\s+int\s+BUMPER_PIN\b/.test(t) || /BUMPER_PIN/.test(code);
    var hasGyro = /lerGiroGraus|MPU6050|mpu6050/i.test(code);
    var hasVerde = /lerVerdeEsq|lerVerdeDir/i.test(code);
    var isStandardRl = !hwConfig && !isAfMotor && !hasHighUs && !hasBorda && !hasTrig3 &&
      !hasBumper && !hasGyro && !hasVerde &&
      pStd.ir.length === 8 && pStd.TRIG_US !== '?' && pStd.ECHO_E !== '?' && pStd.ECHO_C !== '?' && pStd.ECHO_D !== '?';

    if (isStandardRl) {
      return { isStandardRl: true, esp: esp, pinos: pStd };
    }

    var driveId = (hwConfig && hwConfig.driveId) || '2wd-traseira';
    var driveObj = findCatalog('DRIVES', driveId) || { id: driveId, nome: driveId === '4wd' ? '4WD (4 Rodas)' : (driveId === '2wd-dianteira' ? '2WD Dianteira' : '2WD Traseira'), axleFwd: driveId === '4wd' ? 0 : (driveId === '2wd-dianteira' ? 10 : -10), motorCount: driveId === '4wd' ? 4 : 2 };
    var motorObj = (hwConfig && hwConfig.motorId && findCatalog('MOTORS', hwConfig.motorId)) || { nome: 'Motor TT amarelo 1:48 com roda de 6,5 cm' };
    var batObj = (hwConfig && hwConfig.batteryId && findCatalog('BATTERIES', hwConfig.batteryId)) || { nome: 'LiPo 3S 850 mAh (11,1 V)' };
    var axleFwd = typeof driveObj.axleFwd === 'number' ? driveObj.axleFwd : -10;

    var pm = (hwConfig && hwConfig.pinosMotor) || {};
    var motors = {
      ENA: readConstPin(t, ['ENA', 'motorEsqPWM', 'PWM_E', 'MOTOR_E_PWM'], esp) || (pm.ENA ? fmtPin(pm.ENA, esp) : '?'),
      IN1: readConstPin(t, ['IN1', 'IN1_E', 'DIR_E1'], esp) || (pm.IN1 ? fmtPin(pm.IN1, esp) : '?'),
      IN2: readConstPin(t, ['IN2', 'IN2_E', 'DIR_E2'], esp) || (pm.IN2 ? fmtPin(pm.IN2, esp) : '?'),
      ENB: readConstPin(t, ['ENB', 'motorDirPWM', 'PWM_D', 'MOTOR_D_PWM'], esp) || (pm.ENB ? fmtPin(pm.ENB, esp) : '?'),
      IN3: readConstPin(t, ['IN3', 'IN1_D', 'DIR_D1'], esp) || (pm.IN3 ? fmtPin(pm.IN3, esp) : '?'),
      IN4: readConstPin(t, ['IN4', 'IN2_D', 'DIR_D2'], esp) || (pm.IN4 ? fmtPin(pm.IN4, esp) : '?')
    };

    var irList = [];
    var distList = [];
    var bumperList = [];
    var trigShared = readConstPin(t, ['TRIG_US', 'TRIG_PIN', 'TRIG'], esp);

    if (hwConfig && Array.isArray(hwConfig.sensors) && hwConfig.sensors.length) {
      var irIdx = 0, usIdx = 0, swIdx = 0;
      hwConfig.sensors.forEach(function (s) {
        var sp = findCatalog('SENSORS', s.typeId) || { kind: 'ir', curto: 'S', nome: s.typeId || 'Sensor' };
        var fwdCm = (Number(s.fwd || 0) - axleFwd) * P;
        var latCm = Number(s.lat || 0) * P;
        var pinStr = s.pin ? fmtPin(s.pin, esp) : '?';
        if (sp.kind === 'ir') {
          irIdx++;
          irList.push({ label: 'S' + irIdx, pin: pinStr, fwdCm: fwdCm, latCm: latCm, nome: sp.nome || 'TCRT5000', typeId: s.typeId });
        } else if (sp.kind === 'dist' || sp.kind === 'prox') {
          usIdx++;
          var alt = (typeof s.alturaCm === 'number' && isFinite(s.alturaCm)) ? s.alturaCm : 4;
          var trigP = trigShared;
          if (!trigP && s.typeId === 'hcsr04') {
            if (pinStr === pStd.ECHO_E && readConstPin(t, ['TRIG_E'], esp)) trigP = readConstPin(t, ['TRIG_E'], esp);
            else if (pinStr === pStd.ECHO_C && readConstPin(t, ['TRIG_C'], esp)) trigP = readConstPin(t, ['TRIG_C'], esp);
            else if (pinStr === pStd.ECHO_D && readConstPin(t, ['TRIG_D'], esp)) trigP = readConstPin(t, ['TRIG_D'], esp);
          }
          distList.push({
            label: (sp.curto || 'US') + usIdx,
            pin: pinStr,
            trigPin: sp.typeId === 'hcsr04' ? (trigP || 'TRIG') : null,
            typeId: s.typeId,
            nome: sp.nome || 'HC-SR04',
            fwdCm: fwdCm,
            latCm: latCm,
            angleDeg: Number(s.angleDeg || 0),
            alturaCm: alt,
            is5vEcho: sp.typeId === 'hcsr04'
          });
        } else if (sp.kind === 'touch') {
          swIdx++;
          bumperList.push({ label: 'SW' + swIdx, pin: pinStr, fwdCm: fwdCm, latCm: latCm });
        } else if (sp.kind === 'gyro') {
          hasGyro = true;
        }
      });
    } else {
      // Sem hwConfig: extrai do .ino (Sumo, Futebol, Linha/Resgate/Slalom/Labirinto RL com extras)
      if (pStd.ir.length) {
        pStd.ir.forEach(function (pv, i) {
          var lat = -G.irVao / 2 + i * (G.irVao / Math.max(1, pStd.ir.length - 1));
          irList.push({ label: 'S' + (i + 1), pin: pv, fwdCm: G.ir, latCm: lat, nome: 'TCRT5000', typeId: 'tcrt5000' });
        });
      } else if (hasBorda) {
        var bE = readConstPin(t, ['BORDA_E'], esp) || '?';
        var bD = readConstPin(t, ['BORDA_D'], esp) || '?';
        irList.push({ label: 'Borda E', pin: bE, fwdCm: G.ir, latCm: -5.4, nome: 'TCRT5000', typeId: 'tcrt5000' });
        irList.push({ label: 'Borda D', pin: bD, fwdCm: G.ir, latCm: 5.4, nome: 'TCRT5000', typeId: 'tcrt5000' });
      }
      var env = String(meta.env || '').toLowerCase();
      var angLat = hasHighUs || env === 'soccer' ? 40 : (hasBorda || env === 'sumo' ? 25 : G.usAng);
      var tE = readConstPin(t, ['TRIG_E'], esp) || trigShared || '?';
      var tC = readConstPin(t, ['TRIG_C'], esp) || trigShared || '?';
      var tD = readConstPin(t, ['TRIG_D'], esp) || trigShared || '?';
      if (pStd.ECHO_E !== '?') distList.push({ label: hasHighUs ? 'US-B E' : 'US E', pin: pStd.ECHO_E, trigPin: tE, typeId: 'hcsr04', nome: 'HC-SR04', fwdCm: G.us, latCm: -G.usLat, angleDeg: -angLat, alturaCm: 4, is5vEcho: true });
      if (pStd.ECHO_C !== '?') distList.push({ label: hasHighUs ? 'US-B C' : 'US C', pin: pStd.ECHO_C, trigPin: tC, typeId: 'hcsr04', nome: 'HC-SR04', fwdCm: G.us, latCm: 0, angleDeg: 0, alturaCm: 4, is5vEcho: true });
      if (pStd.ECHO_D !== '?') distList.push({ label: hasHighUs ? 'US-B D' : 'US D', pin: pStd.ECHO_D, trigPin: tD, typeId: 'hcsr04', nome: 'HC-SR04', fwdCm: G.us, latCm: G.usLat, angleDeg: angLat, alturaCm: 4, is5vEcho: true });
      if (hasHighUs) {
        var eAE = readConstPin(t, ['ECHO_AE'], esp) || '?';
        var eAC = readConstPin(t, ['ECHO_AC'], esp) || '?';
        var eAD = readConstPin(t, ['ECHO_AD'], esp) || '?';
        distList.push({ label: 'US-A E', pin: eAE, trigPin: trigShared || '?', typeId: 'hcsr04', nome: 'HC-SR04 (alto)', fwdCm: G.us, latCm: -G.usLat, angleDeg: -angLat, alturaCm: 9, is5vEcho: true });
        distList.push({ label: 'US-A C', pin: eAC, trigPin: trigShared || '?', typeId: 'hcsr04', nome: 'HC-SR04 (alto)', fwdCm: G.us, latCm: 0, angleDeg: 0, alturaCm: 9, is5vEcho: true });
        distList.push({ label: 'US-A D', pin: eAD, trigPin: trigShared || '?', typeId: 'hcsr04', nome: 'HC-SR04 (alto)', fwdCm: G.us, latCm: G.usLat, angleDeg: angLat, alturaCm: 9, is5vEcho: true });
      }
      if (hasBumper) {
        bumperList.push({ label: 'Bumper', pin: readConstPin(t, ['BUMPER_PIN'], esp) || '?', fwdCm: G.frente + 1.0, latCm: 0 });
      }
    }

    var usesA67 = irList.some(function (it) { return it.pin === 'A6' || it.pin === 'A7'; });
    var placaLabel = esp ? 'ESP32 DevKit' : (usesA67 ? 'Arduino Nano' : 'Arduino UNO / Nano');
    var hasKnownMotorPins = motors.ENA !== '?' || motors.IN1 !== '?' || isAfMotor;
    var lines = code.split('\n');
    var pinLn = lines.findIndex(function (l) { return /const\s+int\s+(ENA|TRIG_US|BORDA_E|SENSORES_IR)/.test(l); }) + 1;
    var pwmMatch = code.match(/VEL_MAX_PWM\s*=\s*(\d+)/);

    return {
      isStandardRl: false,
      esp: esp,
      placaLabel: placaLabel,
      usesA67: usesA67,
      isAfMotor: isAfMotor,
      hasKnownMotorPins: hasKnownMotorPins,
      motors: motors,
      drive: driveObj,
      motorName: motorObj.nome,
      batteryName: batObj.nome,
      axleFwd: axleFwd,
      irList: irList,
      distList: distList,
      bumperList: bumperList,
      hasGyro: hasGyro,
      hasVerde: hasVerde,
      hasHighUs: hasHighUs,
      hasBorda: hasBorda,
      cal: /calibrarIR\(\)/.test(code),
      pwm: pwmMatch ? pwmMatch[1] : null,
      pinLn: pinLn
    };
  }

  function vistaCimaDyn(sp) {
    var k = 20, X0 = 330, Y0 = 350, b = G.bitola / 2, s = '';
    var axShift = sp.axleFwd * P; // cm offset do centro do chassi ate o eixo
    var yTras = -8.1 - axShift;   // borda traseira relativa ao eixo (aprox)
    var yFrente = 8.1 - axShift;
    var minY = Math.min(yTras - 4, -8);
    var maxY = Math.max(yFrente + 4, 14);
    sp.irList.forEach(function (it) { if (it.fwdCm + 2 > maxY) maxY = it.fwdCm + 2; if (it.fwdCm - 2 < minY) minY = it.fwdCm - 2; });
    sp.distList.forEach(function (it) { if (it.fwdCm + 5 > maxY) maxY = it.fwdCm + 5; if (it.fwdCm - 3 < minY) minY = it.fwdCm - 3; });
    var x = function (v) { return X0 + v * k; }, y = function (v) { return Y0 - v * k; };

    // Chassi
    s += '<rect class="f" x="' + x(-G.chLarg / 2) + '" y="' + y(yFrente) + '" width="' + G.chLarg * k + '" height="' + (yFrente - yTras) * k + '" rx="8"/>';
    // Rodas conforme tracao
    var wheelYs = sp.drive.motorCount === 4 ? [4.3, -4.3] : [0];
    var wH = sp.drive.motorCount === 4 ? 5.2 : G.roda;
    [-1, 1].forEach(function (l) {
      wheelYs.forEach(function (wy) {
        s += '<rect class="m" x="' + x(l * b - G.rodaLarg / 2) + '" y="' + y(wy + wH / 2) + '" width="' + G.rodaLarg * k + '" height="' + wH * k + '" rx="5"/>';
      });
    });
    if (sp.drive.motorCount < 4) {
      var rodCm = sp.drive.id === '2wd-dianteira' ? (yTras + 2.7) : (yFrente - 2.7);
      var rodY = y(rodCm);
      s += '<circle class="m" cx="' + X0 + '" cy="' + rodY + '" r="13"/><text class="lb" x="' + (X0 + 18) + '" y="' + (rodY + 5) + '">Rodízio</text>';
    }
    // Eixos de referencia
    s += '<path class="e" d="M' + X0 + ' ' + (y(maxY) - 6) + 'V' + (y(minY) + 12) + 'M' + (x(-b) - 34) + ' ' + Y0 + 'H' + (x(b) + 34) + '"/>';

    // Sensores de distancia / ultrassom
    sp.distList.forEach(function (u) {
      var ux = x(u.latCm), uy = y(u.fwdCm);
      var rot = -u.angleDeg;
      var dyOff = u.alturaCm >= 7 ? -10 : 0;
      s += '<g transform="translate(' + ux + ' ' + uy + ') rotate(' + rot + ')">' +
        '<path d="M0 ' + dyOff + 'L-12 ' + (dyOff - 42) + 'M0 ' + dyOff + 'L12 ' + (dyOff - 42) + '" class="ext" stroke-dasharray="4 4"/>' +
        '<rect class="m" x="-26" y="' + (dyOff - 6) + '" width="52" height="10" rx="1"/>' +
        '</g>';
      var lAnchor = u.latCm < -1.5 ? 'end' : (u.latCm > 1.5 ? 'start' : 'middle');
      var lx = ux + (u.latCm < -1.5 ? -26 : (u.latCm > 1.5 ? 26 : 0));
      var ly = uy + (u.alturaCm >= 7 ? -34 : -18);
      s += '<text class="ts" x="' + lx + '" y="' + ly + '" text-anchor="' + lAnchor + '" style="font-size:11.5px">' + esc(u.label) + ' ' + esc(u.pin) + (u.angleDeg ? ' (' + u.angleDeg + '°)' : '') + '</text>';
    });

    // Sensores IR
    sp.irList.forEach(function (it, i) {
      var ix = x(it.latCm), iy = y(it.fwdCm);
      s += '<rect class="k" x="' + (ix - 6) + '" y="' + (iy - 5) + '" width="12" height="10"/>';
      var offX = (sp.irList.length > 4 && i === 0) ? -14 : ((sp.irList.length > 4 && i === sp.irList.length - 1) ? 14 : 0);
      var ly = iy + (i % 2 === 0 || sp.irList.length <= 4 ? 20 : 34);
      s += '<text class="tc" x="' + (ix + offX) + '" y="' + ly + '" text-anchor="middle" style="font-size:11px">' + esc(it.pin) + '</text>';
    });

    // Bumper
    sp.bumperList.forEach(function (bp) {
      var bx = x(bp.latCm), by = y(bp.fwdCm);
      s += '<rect class="dc" x="' + (bx - 24) + '" y="' + (by - 4) + '" width="48" height="8"/><text class="tc" x="' + bx + '" y="' + (by - 10) + '" text-anchor="middle" style="font-size:11px">' + esc(bp.pin) + '</text>';
    });

    // Cotas principais
    var yb = y(yTras) + 34;
    s += cotaH(x(-b), x(b), Math.max(y(minY) + 18, yb + 28), 'Entre os centros das rodas: ' + cm(G.bitola), 1, [y(-wH / 2) + 4, y(-wH / 2) + 4]);
    s += cotaV(y(yFrente), y(yTras), 590, 'Chassi: ' + cm(yFrente - yTras), 0, [x(G.chLarg / 2) + 4, x(G.chLarg / 2) + 4]);
    if (sp.irList.length) {
      s += cotaV(y(sp.irList[0].fwdCm), Y0, 74, 'Eixo → IR: ' + cm(sp.irList[0].fwdCm), 1, [x(sp.irList[0].latCm) - 10, x(-b) - 34]);
    }
    if (sp.distList.length) {
      s += cotaV(y(sp.distList[0].fwdCm), Y0, 38, 'Eixo → dist.: ' + cm(sp.distList[0].fwdCm), 1, [x(sp.distList[0].latCm) - 10, x(-b) - 34]);
    }
    var vbTop = y(maxY) - 24;
    var vbBot = Math.max(y(minY) + 40, yb + 50);
    s += '<text class="lb" x="' + X0 + '" y="' + (vbTop + 16) + '" text-anchor="middle">▲ Frente (' + esc(sp.drive.nome) + ')</text>';
    return svg('10 ' + vbTop + ' 635 ' + (vbBot - vbTop), 'Vista de cima dinâmica do robô', s);
  }

  function vistaLadoDyn(sp) {
    var k = 20, X0 = 200, Y0 = 250, r = G.roda / 2, s = '';
    var axShift = sp.axleFwd * P;
    var xTras = -8.1 - axShift, xFrente = 8.1 - axShift;
    var x = function (v) { return X0 + v * k; }, y = function (v) { return Y0 - v * k; };
    s += '<path class="n" d="M40 ' + Y0 + 'H610"/>';
    s += '<rect class="f" x="' + x(xTras) + '" y="' + y(G.chZ1) + '" width="' + (xFrente - xTras) * k + '" height="' + (G.chZ1 - G.chZ0) * k + '" rx="6"/>';
    var wheelXs = sp.drive.motorCount === 4 ? [4.3, -4.3] : [0];
    var wr = sp.drive.motorCount === 4 ? 2.6 : r;
    wheelXs.forEach(function (wx) {
      s += '<circle class="m" cx="' + x(wx) + '" cy="' + y(wr) + '" r="' + wr * k + '"/><circle class="n" cx="' + x(wx) + '" cy="' + y(wr) + '" r="6"/>';
    });
    if (sp.irList.length) {
      var irF = sp.irList[0].fwdCm;
      s += '<path class="n" d="M' + x(xFrente) + ' ' + y(2.2) + 'H' + x(irF) + 'V' + y(G.irAlt + 0.7) + '"/>';
      s += '<rect class="k" x="' + (x(irF) - 8) + '" y="' + y(G.irAlt + 0.7) + '" width="16" height="14"/>';
      s += '<text class="tc" x="' + (x(irF) + 14) + '" y="278" style="font-size:12px">IR: 0,6 cm</text>';
    }
    // Alturas distintas dos sensores de distancia
    var alturas = [];
    sp.distList.forEach(function (u) {
      var h = Math.round(u.alturaCm * 10) / 10;
      if (alturas.indexOf(h) < 0) alturas.push(h);
    });
    alturas.sort(function (a, b) { return a - b; });
    var maxH = 6.5;
    alturas.forEach(function (h, idx) {
      if (h > maxH) maxH = h;
      var ux = sp.distList[0] ? sp.distList[0].fwdCm : xFrente + 5;
      if (h > G.chZ1) {
        s += '<path class="n" d="M' + x(xFrente - 0.6) + ' ' + y(G.chZ1) + 'V' + y(h) + 'H' + (x(ux) - 16) + '"/>';
      } else {
        s += '<path class="n" d="M' + x(xFrente) + ' ' + y(h) + 'H' + (x(ux) - 16) + '"/>';
      }
      s += '<rect class="m" x="' + (x(ux) - 16) + '" y="' + (y(h) - 12) + '" width="14" height="24"/>';
      s += cotaV(y(h), Y0, 540 + idx * 42, cm(h) + ' cm', 1, [x(ux) + 2, 546 + idx * 42]);
    });
    var vbTop = y(Math.max(maxH + 3, 10));
    s += cotaV(y(G.chZ1), Y0, 88, cm(G.chZ1), 0, [x(xTras) - 4, 96]);
    var lblX = sp.drive.id === '2wd-traseira' ? x(xFrente - 4.4) : x((xTras + xFrente) / 2);
    s += '<text class="lb" x="' + lblX + '" y="' + y(4.2) + '" text-anchor="middle" style="font-size:11.5px">Placa, driver e bateria</text>';
    return svg('20 ' + vbTop + ' 630 ' + (292 - vbTop), 'Vista de lado dinâmica do robô', s);
  }

  function ligacaoDyn(sp) {
    var esp = sp.esp;
    var leftRows = [];
    sp.irList.forEach(function (it) { leftRows.push({ txt: it.label, pin: it.pin, tag: 'IR' }); });
    sp.bumperList.forEach(function (bp) { leftRows.push({ txt: bp.label, pin: bp.pin, tag: 'SW' }); });
    if (sp.hasGyro) {
      leftRows.push({ txt: 'MPU SDA', pin: esp ? 'GPIO21' : 'A4', tag: 'I2C' });
      leftRows.push({ txt: 'MPU SCL', pin: esp ? 'GPIO22' : 'A5', tag: 'I2C' });
    }
    if (sp.hasVerde) {
      leftRows.push({ txt: 'Verde E/D', pin: 'I2C/ADC', tag: 'RGB' });
    }

    var rightM = sp.isAfMotor
      ? [['M1/M2', 'Shield'], ['M3/M4', 'Shield']]
      : [['ENA', sp.motors.ENA], ['IN1', sp.motors.IN1], ['IN2', sp.motors.IN2], ['ENB', sp.motors.ENB], ['IN3', sp.motors.IN3], ['IN4', sp.motors.IN4]];

    var rightD = [];
    var addedTrigs = {};
    sp.distList.forEach(function (u) {
      if (u.trigPin && !addedTrigs[u.trigPin]) {
        addedTrigs[u.trigPin] = true;
        rightD.push({ txt: 'TRIG', pin: u.trigPin, div: false });
      }
      rightD.push({ txt: u.label, pin: u.pin, div: esp && u.is5vEcho });
    });

    var h = 24, y0 = 36;
    var maxLeft = Math.max(leftRows.length, 1);
    var rightTotal = rightM.length + (rightD.length ? rightD.length + 2 : 0);
    var rowsMax = Math.max(maxLeft, rightTotal, 8);
    var mcuH = rowsMax * h + 46;
    var fim = 16 + mcuH;
    var bx = 225, bw = 185;
    var s = '';
    var pino = function (x, y, t, an) { return '<text class="tc" x="' + x + '" y="' + (y + 4) + '" text-anchor="' + an + '" style="font-size:12px">' + esc(t) + '</text>'; };

    // Placa central
    s += '<rect class="m" x="' + bx + '" y="16" width="' + bw + '" height="' + mcuH + '" rx="6"/>' +
      '<text class="lb" x="' + (bx + bw / 2) + '" y="' + (fim - 12) + '" text-anchor="middle">' + esc(sp.placaLabel) + '</text>';

    // Coluna esquerda
    if (leftRows.length) {
      s += '<rect class="f" x="18" y="16" width="128" height="' + (leftRows.length * h + 26) + '"/>' +
        '<text class="lb" x="82" y="' + (y0 + leftRows.length * h + 2) + '" text-anchor="middle" style="font-size:12px">Sensores entrada</text>';
      leftRows.forEach(function (r, i) {
        var yy = y0 + i * h;
        s += '<path class="n" d="M146 ' + yy + 'H' + bx + '"/><text x="138" y="' + (yy + 4) + '" text-anchor="end" style="font-size:12px">' + esc(r.txt) + '</text>' + pino(bx + 8, yy, r.pin, 'start');
      });
    } else {
      s += '<text class="ts" x="82" y="60" text-anchor="middle" style="font-size:12px">Sem IR/I2C</text>';
    }

    // Coluna direita: driver
    s += '<rect class="f" x="495" y="16" width="146" height="' + (rightM.length * h + 26) + '"/>' +
      '<text class="lb" x="568" y="' + (y0 + rightM.length * h + 2) + '" text-anchor="middle" style="font-size:12px">' + (sp.isAfMotor ? 'Shield L293D' : 'Ponte H L298N') + '</text>';
    rightM.forEach(function (d, i) {
      var yy = y0 + i * h;
      s += '<path class="n" d="M' + (bx + bw) + ' ' + yy + 'H495"/><text x="503" y="' + (yy + 4) + '" style="font-size:12px">' + esc(d[0]) + '</text>' +
        pino(bx + bw - 8, yy, d[1], 'end');
    });

    // Coluna direita: distancia
    if (rightD.length) {
      var y1 = y0 + (rightM.length + 2) * h;
      s += '<rect class="f" x="495" y="' + (y1 - 18) + '" width="146" height="' + (rightD.length * h + 26) + '"/>' +
        '<text class="lb" x="568" y="' + (y1 + rightD.length * h + 2) + '" text-anchor="middle" style="font-size:12px">' + sp.distList.length + '× Distância</text>';
      rightD.forEach(function (d, i) {
        var yy = y1 + i * h;
        s += '<path class="n" d="M' + (bx + bw) + ' ' + yy + 'H495"/><text x="503" y="' + (yy + 4) + '" style="font-size:12px">' + esc(d.txt) + '</text>' +
          pino(bx + bw - 8, yy, d.pin, 'end');
        if (d.div) s += '<rect class="m" x="424" y="' + (yy - 9) + '" width="54" height="18"/><text x="451" y="' + (yy + 4) + '" text-anchor="middle" class="ts" style="font-size:10.5px">1k/2k</text>';
      });
    }

    // Alimentacao
    var a = fim + 66;
    [[18, 128, 'Bateria'], [182, 74, 'Chave'], [292, 134, 'Regulador 5 V'], [495, 146, sp.isAfMotor ? 'Shield PWR' : 'L298N +V']].forEach(function (c) {
      s += '<rect class="f" x="' + c[0] + '" y="' + (a - 18) + '" width="' + c[1] + '" height="36"/><text class="lb" x="' + (c[0] + c[1] / 2) + '" y="' + (a + 5) + '" text-anchor="middle" style="font-size:12px">' + c[2] + '</text>';
    });
    s += '<path class="n" d="M146 ' + a + 'H182M256 ' + a + 'H292M274 ' + a + 'V' + (a + 30) + 'H568V' + (a + 18) + '"/><circle class="k" cx="274" cy="' + a + '" r="4"/>';
    s += '<path class="n" d="M359 ' + (a - 18) + 'V' + fim + '"/><text x="368" y="' + (a - 28) + '" style="font-size:11.5px">5 V → placa' + (esp ? ' (VIN) e US' : ' e sensores') + '</text>';
    s += '<text x="18" y="' + (a + 54) + '" style="font-size:12px">GND: ligue bateria, driver, regulador, placa e sensores no mesmo ponto.</text>';
    return svg('10 8 640 ' + (a + 64), 'Diagrama dinâmico de ligação dos pinos', s);
  }

  function desenhaDyn(meta, code, sp) {
    var n5vEcho = sp.distList.filter(function (u) { return u.is5vEcho; }).length;
    var pecas = [
      ['1', sp.placaLabel],
      ['1', sp.isAfMotor ? 'Shield L293D (AFMotor)' : 'Ponte H L298N'],
      [String(sp.drive.motorCount), sp.motorName]
    ];
    if (sp.drive.motorCount < 4) pecas.push(['1', 'Rodízio (roda boba)']);
    if (sp.irList.length) pecas.push([String(sp.irList.length), 'Sensor IR (TCRT5000 / QTR-1A)']);
    if (sp.distList.length) {
      var usCount = sp.distList.filter(function (u) { return u.typeId === 'hcsr04'; }).length;
      var otherDist = sp.distList.length - usCount;
      if (usCount) pecas.push([String(usCount), 'Ultrassom HC-SR04']);
      if (otherDist) pecas.push([String(otherDist), 'Sensor de distância extra (ToF / Sharp / IR Obs)']);
    }
    if (sp.esp && n5vEcho) pecas.push([n5vEcho + ' + ' + n5vEcho, 'Resistores 1 kΩ e 2 kΩ (divisor de cada Echo HC-SR04)']);
    if (sp.bumperList.length) pecas.push([String(sp.bumperList.length), 'Chave fim de curso (Bumper)']);
    if (sp.hasGyro) pecas.push(['1', 'Giroscópio MPU-6050 (I2C)']);
    if (sp.hasVerde) pecas.push(['2', 'Sensores de cor RGB (marcador verde OBR)']);
    pecas.push(['1', 'Bateria ' + sp.batteryName], ['1', 'Chave liga/desliga'], ['1', 'Regulador step-down ajustado em 5 V'], ['1', 'Chassi de ' + cm(G.chLarg) + ' × 15,3 cm (sugestão)']);

    var passos = [
      'Monte o chassi na tração ' + sp.drive.nome + ' com bitola de ' + cm(G.bitola) + ' cm entre centros das rodas.',
      'Posicione cada sensor conforme a Vista de cima (distâncias medidas a partir do eixo das rodas).',
      'Ajuste o regulador step-down em 5 V com multímetro antes de conectar a placa.',
      'Ligue os fios seguindo o diagrama.' + (!sp.isAfMotor ? ' Retire os jumpers de ENA e ENB da L298N.' : '') + (sp.esp && n5vEcho ? ' Use divisor 1 kΩ + 2 kΩ em cada pino Echo do HC-SR04.' : ''),
      'Grave o código pela Arduino IDE usando a placa “' + (sp.esp ? 'ESP32 Dev Module' : (sp.usesA67 ? 'Arduino Nano' : 'Arduino UNO ou Nano')) + '”.',
      'Com as rodas no ar, confirme se os motores giram para frente. Se algum inverter, troque os fios dele no driver.'
    ];
    if (sp.hasHighUs) passos.push('No Futebol, monte os 3 HC-SR04 baixos a 4 cm (veem bola+paredes+rival) e os 3 altos a 9 cm (passam sobre a bola de 7 cm).');
    if (sp.irList.length) {
      passos.push(sp.cal ? 'Ligue sobre a linha para auto-calibração dos sensores IR.' : 'Confira e ajuste <code>IR_MIN</code> / <code>IR_MAX</code> para a sua pista e iluminação.');
    }

    var avisos = [];
    if (sp.esp) {
      if (n5vEcho) avisos.push('O Echo do HC-SR04 sai em 5 V e pode queimar a ESP32. Use divisor 1 kΩ + 2 kΩ em todos os ' + n5vEcho + '.');
      if (sp.irList.length) avisos.push('Alimente sensores IR em 3,3 V na ESP32, nunca em 5 V.');
      avisos.push('Desative o Wi-Fi se usar ADC2 (GPIO4/15/etc.).');
    } else if (sp.usesA67) {
      avisos.push('Este código usa A6/A7: use um Arduino Nano (o UNO comum não tem A6 e A7).');
    }
    if (sp.pwm) avisos.push('O código limita o motor em <code>VEL_MAX_PWM = ' + sp.pwm + '</code> para proteger os motores. Não aumente sem conferir a tensão.');
    if (!sp.hasKnownMotorPins) avisos.push('Não encontrei <code>const int ENA</code> no código: confira os pinos dos motores manualmente ou na aba Esquema.');
    avisos.push('Não alimente a placa pelo 5 V da L298N se usar bateria acima de 9 V.');

    var f = $('fichaFolha');
    f.innerHTML = '<div class="moldura">' +
      '<div class="vistas"><div><div class="sec on"><h3>Vista de cima</h3>' + vistaCimaDyn(sp) + '<div class="leg"><span><b>Em destaque:</b> medidas e pinos lidos do robô/código</span><span>Chassi e roda: sugestão</span></div></div></div>' +
      '<div><div class="sec on"><h3>Vista de lado</h3>' + vistaLadoDyn(sp) + '</div><div class="sec lig on"><h3>Ligação dos pinos</h3>' + ligacaoDyn(sp) + '</div></div></div>' +
      '<div class="textos"><div class="sec on"><h3>Peças</h3><table><thead><tr><th>Qtd.</th><th>Peça</th></tr></thead><tbody>' +
      pecas.map(function (l) { return '<tr><td class="q">' + esc(l[0]) + '</td><td>' + esc(l[1]) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<div class="aviso"><h3>Antes de ligar</h3><ul>' + avisos.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ul></div></div>' +
      '<div class="sec on"><h3>Montagem</h3><ol>' + passos.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ol></div></div>' +
      '<div class="carimbo"><div><small>Modelo</small><strong>' + esc(meta.titulo || 'Robô atual') + '</strong></div><div><small>Fonte</small><strong>' + esc(meta.arquivo || 'codigo_ativo.ino') + (sp.pinLn ? ' (pinos ~linha ' + sp.pinLn + ')' : '') + '</strong></div><div><small>Placa</small><strong>' + esc(sp.placaLabel) + '</strong></div><div><small>Medidas</small><strong>centímetros</strong></div></div></div>';
  }

  function abrirTexto(meta, code, hwConfig) {
    var dlg = $('dlgFicha');
    if (!dlg) return;
    meta = meta || {};
    $('fichaTitulo').textContent = 'Ficha de montagem: ' + (meta.titulo || 'Robô atual');
    if (!dlg.open) dlg.showModal();
    var sp = parseInoSpec(meta, code || '', hwConfig || null);
    if (sp.isStandardRl) {
      desenha({ titulo: meta.titulo || 'Modelo RL', arquivo: String(meta.arquivo || 'modelo').replace(/\.ino$/i, ''), alvo: sp.esp ? 'esp32' : 'arduino' }, code || '');
    } else {
      desenhaDyn(meta, code || '', sp);
    }
  }

  var atual = null;
  function abrir(m) {
    var dlg = $('dlgFicha');
    if (!dlg) return;
    atual = m;
    $('fichaTitulo').textContent = 'Ficha de montagem: ' + m.titulo;
    $('fichaFolha').textContent = 'Carregando...';
    if (!dlg.open) dlg.showModal();
    window.RL_INO = window.RL_INO || {};
    if (window.RL_INO[m.arquivo]) return desenha(m, window.RL_INO[m.arquivo]);
    var s = document.createElement('script');
    s.src = 'assets/rl-melhores/' + m.arquivo + '.ino.js';
    s.onload = function () { if (atual === m) desenha(m, window.RL_INO[m.arquivo]); };
    s.onerror = function () { $('fichaFolha').textContent = 'Não consegui ler ' + m.arquivo + '.ino.js.'; };
    document.head.appendChild(s);
  }
  window.RoboFicha = { abrir: abrir, abrirTexto: abrirTexto };
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ficha-acao]');
    if (!t) return;
    var a = t.getAttribute('data-ficha-acao');
    if (a === 'fechar') $('dlgFicha').close();
    else if (a === 'imprimir') window.print();
    else if (a === 'tema') $('fichaFolha').classList.toggle('branco');
  });
})();
