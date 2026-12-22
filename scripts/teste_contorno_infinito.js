// node scripts/teste_contorno_infinito.js
'use strict';
const assert = require('node:assert/strict');
global.window = global;
require('../assets/js/robo-sim.js');
const { mundo, regra, ambienteInfinito } = global.RoboStormPista;

function aguardar(m, x, y, segundos) {
  const est = {};
  for (let i = 0; i < segundos * 60; i++) {
    const r = regra(m, est, x, y, 1 / 60, false);
    if (r.morte) return r.morte;
  }
  return null;
}

// Semente 45, bloco na faixa e cone lateral. Desvio de mais de 2 s,
// mais de 90 px entre a perda e a recuperação da projeção a 40 px.
for (const preset of ['segue-linha', 'segue-linha-90', 'resgate']) {
  const m = mundo(preset, 45, { obst: true });
  for (const lado of [-1, 1]) {
    const est = {};
    for (let x = 110; x <= 650; x++) {
      const y = 294 + lado * Math.min(67, Math.max(0, 160 - Math.abs(x - 380)));
      const r = regra(m, est, x, y, 1 / 60, false);
      assert.equal(r.morte, null, preset + ' x=' + x);
      assert.ok(r.ganho >= 0 && r.ganho <= m.saltoMax);
    }
    assert.equal(est.dist, 540);
    assert.equal(regra(m, est, 645, 294, 1 / 60, false).ganho, 0);
  }
  assert.equal(m.progresso(393, 234).fora, false);
  assert.equal(m.progresso(380, 194).fora, true);
  assert.equal(m.progresso(907, 213).fora, false);
  assert.equal(m.progresso(907, 193).fora, true);
  assert.equal(aguardar(m, 393, 234, 6.2), 'parou');
  assert.equal(regra(m, {}, 380, 266, 1 / 60, true).morte, 'bateu');
  assert.equal(aguardar(m, 380, 170, m.tempoFora + 0.1), 'saiu da linha');
  assert.equal(aguardar(m, 170, 245, m.tempoFora - 0.1), null);
  assert.equal(aguardar(m, 170, 245, m.tempoFora + 0.1), 'saiu da linha');
}
const livre = mundo('segue-linha', 45, {});
assert.equal(aguardar(livre, 140, 234, 2.1), 'saiu da linha');
const treino = ambienteInfinito('segue-linha', 45, false, { obst: true }).infinito;
assert.equal(aguardar(treino, 393, 234, 2.2), null);
const salto = {};
regra(treino, salto, 110, 294, 1 / 60, false);
assert.equal(regra(treino, salto, 393, 234, 1 / 60, false).ganho, 0);
for (const preset of ['labirinto', 'slalom']) {
  assert.equal(aguardar(mundo(preset, 45, {}), 140, 32, 0.9), 'saiu da pista');
}
const misto = mundo('misto', 45, {});
assert.equal(aguardar(misto, 393, 234, 2.2), null);
assert.equal(misto.progresso(393, 234).s, 393);
assert.equal(aguardar(misto, misto.trechoEm(110).x1 + 120, 32, 0.9), 'saiu da pista');
console.log('OK: contorno, retomada, limites de saída, colisão, parada, salto, treino e Misto.');
