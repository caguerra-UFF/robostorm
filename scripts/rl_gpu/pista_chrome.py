"""Rotina compartilhada dos testes de pista no Chrome."""
ARGS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]

HOOK = """(function(){ var t=setInterval(function(){ if(window.RoboStormSimulator){ clearInterval(t);
  var P=window.RoboStormSimulator.prototype, o=P.applyCodeToRobot;
  P.applyCodeToRobot=function(){ window.__sim=this; return o.apply(this,arguments); }; } },5); })();"""

RUN = r"""async (cfg) => {
  const s = window.__sim; const r = s.robots[0];
  // assume o laco: nada de requestAnimationFrame, quadros de 16,67 ms
  window.requestAnimationFrame = () => 0;
  if (s.rafId) cancelAnimationFrame(s.rafId);
  s.simSpeed = 1; s.paused = false;
  const ch = new MessageChannel(); let wake = null; ch.port1.onmessage = () => { const w = wake; wake = null; w && w(); };
  const yieldNow = () => new Promise(res => { wake = res; ch.port2.postMessage(0); });
  if (cfg.seed !== undefined) window.seedNoise(cfg.seed+100000);
  let t = cfg.seed === undefined ? performance.now() : 1000; s.lastFrameTs = t;
  const dtMs = 1000 / 60, nTicks = Math.round(cfg.simS * 60);
  const frames = [];
  const pts = []; const trechos = []; const us = r.sensors.filter(x => x.typeId === 'hcsr04');
  const irs = r.sensors.filter(x => x.typeId === 'tcrt5000' || x.typeId === 'qtr1a');
  let lineSeen = 0, samples = 0, usMin = 999, contact = 0, motorSum = 0;
  const obs = (s.obstacles || []).map(o => ({x:o.x, y:o.y, w:o.w, h:o.h}));
  const dObs = (x, y) => { let m = 1e9; obs.forEach(o => { const dx = Math.max(Math.abs(x-o.x)-o.w/2, 0), dy = Math.max(Math.abs(y-o.y)-o.h/2, 0); m = Math.min(m, Math.hypot(dx, dy)); }); return m; };
  for (let k = 0; k < nTicks; k++) {
    t += dtMs; s._tick(t);
    await yieldNow();
    if (cfg.record && k % 6 === 0) frames.push(s.canvas.toDataURL('image/jpeg',0.88).split(',')[1]);
    if (k % 15 === 0) {
      samples++;
      pts.push([Math.round(r.x), Math.round(r.y), Math.round(r.theta*100)/100]);
      if (s.mundo && s.mundo.trechoEm) {
        const tr = s.mundo.trechoEm(r.x);
        const ult = (r.serialCurr && r.serialCurr.length) ? r.serialCurr : (r.serialLines.length ? r.serialLines[r.serialLines.length - 1] : '');
        const me = /Especialista: (\w+)/.exec(ult || '');
        trechos.push([tr.n, tr.tipo, me ? me[1] : null]);
      }
      if (irs.length && irs.some(x => (x.lastAnalog||0) > 324)) lineSeen++;
      us.forEach(x => { if (typeof x.lastCm === 'number') usMin = Math.min(usMin, x.lastCm); });
      if (obs.length && dObs(r.x, r.y) < 24) contact++;
      motorSum += (Math.abs(r.leftPower) + Math.abs(r.rightPower)) / 2;
    }
    if (r.morto || !r.running) break;
  }
  ch.port1.close(); ch.port2.close();
  return { pts, frames, morto: r.morto || null, running: r.running, status: (r.status||{}).message || '', simS: (r.simClockMs||0)/1000,
           lineSeen: irs.length ? lineSeen / samples : null, nIr: irs.length, nUs: us.length,
           usAng: us.map(x => x.pin + '@' + x.angleDeg), usMin, contactFrac: obs.length ? contact / samples : null,
           motorMean: motorSum / Math.max(1, samples), obs, preset: s.getArenaInfo().preset, extras: s.getInfExtras(),
           maneuver: r.maneuver, trechos };
}"""

DRAW = r"""(pts) => { const s = window.__sim; s._drawFrame(); const c = document.getElementById('simCanvas'); const g = c.getContext('2d');
  const cam = s.camX || 0; g.save(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(220,38,38,.85)'; g.beginPath();
  pts.forEach((p, i) => { const x = p[0] - cam, y = p[1]; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  if (pts.length) { g.fillStyle = '#16a34a'; g.beginPath(); g.arc(pts[0][0]-cam, pts[0][1], 6, 0, 7); g.fill(); }
  g.restore(); return c.toDataURL('image/png'); }"""


def metricas(res):
    import math
    pts = res["pts"]
    dist = sum(math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]) for i in range(1, len(pts)))
    # parado: janelas de 3 s (12 amostras de 0,25 s) com deslocamento < 4 px (1,8 cm)
    stuck = 0
    first_stuck = None
    for i in range(12, len(pts)):
        if math.hypot(pts[i][0]-pts[i-12][0], pts[i][1]-pts[i-12][1]) < 4:
            stuck += 1
            if first_stuck is None:
                first_stuck = (i - 12) * 0.25
    # progresso real: casas de 30 px (13,5 cm) diferentes visitadas (ir e voltar no mesmo lugar nao soma)
    casas = len({(p[0] // 30, p[1] // 30) for p in pts})
    out = {"casas": casas, "dist_m": round(dist*0.0045, 1), "parado_s": round(stuck*0.25, 1), "primeiro_travamento_s": first_stuck}
    tr = res.get("trechos") or []
    if tr and pts:
        # mapa misto: avanco real (x maximo), trechos completados e acerto do seletor de especialistas (se o .ino avisar)
        out["avanco_m"] = round((max(p[0] for p in pts) - pts[0][0]) * 0.0045, 1)
        nmax = max(t[0] for t in tr)
        tipos = {}
        for t in tr:
            tipos.setdefault(t[0], t[1])
        out["trechos_completos"] = [tipos[k] for k in sorted(tipos) if k < nmax]
        out["morreu_em"] = tipos.get(nmax)
        conf = {}
        for t in tr:
            if t[2]:
                chave = f"{t[1]}->{t[2]}"
                conf[chave] = conf.get(chave, 0) + 1
        if conf:
            out["seletor"] = conf
    return out
