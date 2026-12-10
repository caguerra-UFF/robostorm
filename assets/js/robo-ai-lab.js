(function (global) {
  'use strict';

  var STORAGE_API_KEY = 'robostorm_ai_api_key';
  var LEGACY_STORAGE_API_KEY = 'robostorm_gemini_api_key';
  var STORAGE_MODEL = 'robostorm_ai_model';
  var LEGACY_STORAGE_MODEL = 'robostorm_gemini_model';
  var STORAGE_FREEDOM = 'robostorm_ai_freedom_v1';
  var STORAGE_REWARDS = 'robostorm_ai_rewards_v1';
  var ARENA_W = 900;
  var ARENA_H = 588;
  var WHEELBASE = 34;

  var DEFAULT_REWARD_CFG = {
    penBorda: 5.0,
    penLinha: 0.75,
    penColisao: 8.0,
    penTravado: 6.0,
    penRe: 1.8,
    penZigzag: 0.0,
    penSensorExtra: 0,
    rewAvanco: 1.0,
    rewCheckpoint: 150,
    rewCompleta: 600,
    rewRapidez: 0,
    rewMargem: 0.0,
    simNoisePct: 0,
    simBiasPct: 0
  };

  var REWARD_PRESETS = {
    padrao: Object.assign({}, DEFAULT_REWARD_CFG),
    prudente: Object.assign({}, DEFAULT_REWARD_CFG, {
      penBorda: 9.0,
      penColisao: 14.0,
      penTravado: 9.0,
      penRe: 2.6,
      penZigzag: 1.2,
      penSensorExtra: 15,
      rewMargem: 0.8
    }),
    velocista: Object.assign({}, DEFAULT_REWARD_CFG, {
      rewAvanco: 1.6,
      rewCheckpoint: 220,
      rewCompleta: 900,
      rewRapidez: 250,
      penTravado: 10.0
    }),
    zero_erros: Object.assign({}, DEFAULT_REWARD_CFG, {
      penBorda: 15.0,
      penLinha: 2.5,
      penColisao: 18.0,
      penTravado: 12.0,
      penZigzag: 1.6,
      rewCompleta: 800,
      rewMargem: 1.0
    }),
    realista: Object.assign({}, DEFAULT_REWARD_CFG, {
      penZigzag: 1.0,
      penSensorExtra: 25,
      rewRapidez: 120,
      rewMargem: 0.8,
      simNoisePct: 5,
      simBiasPct: 4
    })
  };

  function loadRewardCfg() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE_REWARDS) || 'null');
      if (raw && typeof raw === 'object') {
        var out = Object.assign({}, DEFAULT_REWARD_CFG);
        Object.keys(DEFAULT_REWARD_CFG).forEach(function (k) {
          if (typeof raw[k] === 'number' && isFinite(raw[k])) out[k] = raw[k];
        });
        return out;
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_REWARD_CFG);
  }

  function saveRewardCfg(cfg) {
    try { localStorage.setItem(STORAGE_REWARDS, JSON.stringify(cfg)); } catch (e) {}
  }

  function formatRewardVal(key, v) {
    var n = Number(v) || 0;
    if (key === 'rewAvanco') return n.toFixed(1) + 'x';
    if (key === 'simNoisePct' || key === 'simBiasPct') return Math.round(n) + '%';
    if (key === 'penLinha') return (n > 0 ? '-' : '') + n.toFixed(2);
    if (key === 'penBorda' || key === 'penColisao' || key === 'penTravado' || key === 'penRe' || key === 'penZigzag') {
      return (n > 0 ? '-' : '') + n.toFixed(1);
    }
    if (key === 'penSensorExtra') return (n > 0 ? '-' : '') + Math.round(n);
    if (key === 'rewMargem') return (n > 0 ? '+' : '') + n.toFixed(1);
    return (n > 0 ? '+' : '') + Math.round(n);
  }

  function summarizeRewardCfg(rc) {
    if (!rc) return '';
    var diffs = [];
    Object.keys(DEFAULT_REWARD_CFG).forEach(function (k) {
      if (Math.abs((rc[k] || 0) - DEFAULT_REWARD_CFG[k]) > 0.001) {
        diffs.push(k + '=' + formatRewardVal(k, rc[k]));
      }
    });
    return diffs.length ? ('PESOS CUSTOMIZADOS DE TREINO: ' + diffs.join(', ')) : '';
  }

  var DRIVE_CHOICES = [
    { id: '2wd-traseira', axleFwd: -10 },
    { id: '2wd-dianteira', axleFwd: 10 },
    { id: '4wd', axleFwd: 0 }
  ];

  function axleFwdForDrive(driveId) {
    for (var i = 0; i < DRIVE_CHOICES.length; i++) {
      if (DRIVE_CHOICES[i].id === driveId) return DRIVE_CHOICES[i].axleFwd;
    }
    return -10;
  }

  // ==================== 0b. CENÁRIOS DE AVALIAÇÃO JUSTOS ====================

  // Gerador pseudoaleatório com semente (mulberry32): mesmo cenário => mesmo ruído para todos os candidatos.
  function criarRng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var EPISODIO_PADRAO = { nome: 'Largada padrão', bias: 1, dx: 0, dy: 0, dth: 0, semente: 101 };

  // Cenários em que cada candidato é avaliado; a nota final é a média.
  // completo = true acrescenta a largada deslocada (usado na avaliação do código vindo do LLM).
  // env.aleatoria (pista aleatória ligada): os cenários viram pistas sorteadas — as mesmas para
  // todos os candidatos da geração, novas a cada geração. primeiroNaArena: o 1º é a pista da tela.
  function episodiosPara(rc, completo, env, primeiroNaArena) {
    var temDesvio = Boolean(rc && ((rc.simBiasPct || 0) > 0 || (rc.simNoisePct || 0) > 0));
    if (env && env.aleatoria && global.RoboStormPista) {
      var sorteio = global.RoboStormPista.novaSemente;
      var lista = [];
      if (completo || primeiroNaArena) lista.push({ nome: 'Pista da arena', bias: 1, dx: 0, dy: 0, dth: 0, semente: 101 });
      var extras = completo ? 2 : (primeiroNaArena ? 1 : 2);
      for (var i = 0; i < extras; i++) {
        lista.push({
          nome: (completo ? 'Pista surpresa ' : 'Pista sorteada ') + (i + 1),
          bias: (temDesvio && (lista.length % 2 === 1)) ? -1 : 1,
          dx: 0, dy: 0, dth: 0,
          semente: 202 + i * 101,
          pistaSemente: sorteio()
        });
      }
      return lista;
    }
    var eps = [EPISODIO_PADRAO];
    if (rc && ((rc.simBiasPct || 0) > 0 || (rc.simNoisePct || 0) > 0)) {
      eps.push({ nome: 'Desvio do motor para o outro lado', bias: -1, dx: 0, dy: 0, dth: 0, semente: 202 });
    }
    if (completo) {
      eps.push({ nome: 'Largada deslocada', bias: 1, dx: 6, dy: -5, dth: 0.06, semente: 303 });
    }
    return eps;
  }

  // Ambiente de um cenário: com pistaSemente, troca piso/obstáculos/largada/waypoints pela pista sorteada.
  function envDoEpisodio(env, ep) {
    if (!env || !ep || !ep.pistaSemente || !global.RoboStormPista) return env;
    if (env.infinito && global.RoboStormPista.ambienteInfinito) {
      var ambInf = global.RoboStormPista.ambienteInfinito(env.preset, ep.pistaSemente, Boolean(env.twoRobots), env.infExtras);
      if (!ambInf) return env;
      return Object.assign({}, env, {
        infinito: ambInf.infinito,
        infExtras: env.infExtras || null,
        obstacles: ambInf.obstacles,
        obstaculosPerto: ambInf.obstaculosPerto,
        initialPose: ambInf.initialPose,
        waypoints: null,
        goal: null,
        limites: ambInf.limites,
        limitesToque: ambInf.limitesToque,
        sampleFloor: ambInf.sampleFloor,
        raycast: ambInf.raycast,
        pistaSemente: ep.pistaSemente
      });
    }
    if (!global.RoboStormPista.ambiente) return env;
    var amb = global.RoboStormPista.ambiente(env.preset, ep.pistaSemente, Boolean(env.twoRobots));
    if (!amb) return env;
    return Object.assign({}, env, {
      obstacles: amb.obstacles,
      initialPose: amb.initialPose,
      waypoints: amb.waypoints,
      goal: amb.goal,
      sampleFloor: amb.sampleFloor,
      raycast: amb.raycast,
      pistaSemente: ep.pistaSemente
    });
  }

  // Todos os agentes largam da posição do Robô 1 na arena (+ deslocamento do cenário).
  function poseDoEpisodio(env, ep) {
    var e = ep || EPISODIO_PADRAO;
    var base = (env && env.initialPose)
      ? env.initialPose(0, Boolean(env.twoRobots))
      : { x: ARENA_W / 2 - 20, y: ARENA_H / 2 + 10, theta: -0.42 };
    return { x: base.x + (e.dx || 0), y: base.y + (e.dy || 0), theta: base.theta + (e.dth || 0) };
  }

  // Leitura de sensor no treino pelo MESMO modelo da arena (robo-sim.js · RoboStormSensorModel).
  function lerSensorKernel(agent, s, env) {
    var cos = Math.cos(agent.theta);
    var sin = Math.sin(agent.theta);
    var wp = {
      x: agent.x + cos * (s.fwd || 0) - sin * (s.lat || 0),
      y: agent.y + sin * (s.fwd || 0) + cos * (s.lat || 0),
      rayTheta: agent.theta + ((Number(s.angleDeg) || 0) * Math.PI) / 180
    };
    return global.RoboStormSensorModel.ler(s, wp, {
      lum: env.sampleFloor,
      dist: env.raycast,
      obstaculos: (env && env.obstaculosPerto) ? env.obstaculosPerto(agent.x) : (env.obstacles || []),
      limites: (env && (env.limitesToque || env.limites)) || null,
      rand: agent.rand || Math.random,
      ruido: ((env.rewardCfg && env.rewardCfg.simNoisePct) || 0) / 100
    });
  }

  function cloneSensorSpecs(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (s) {
      return {
        typeId: s.typeId,
        pin: s.pin,
        mode: s.mode,
        fwd: Number(s.fwd) || 20,
        lat: Number(s.lat) || 0,
        angleDeg: Number(s.angleDeg) || 0
      };
    });
  }

  function mutateSensorSpecs(baseSensors, mutRate, mutStrength) {
    var cloned = cloneSensorSpecs(baseSensors);
    if (!cloned.length) return cloned;
    var ms = mutStrength || 0.35;
    var fwdDelta = (Math.random() * 2 - 1) * 9 * ms;
    var spreadMult = 1 + (Math.random() * 2 - 1) * 0.42 * ms;
    var angDelta = (Math.random() * 2 - 1) * 14 * ms;
    // Pequena quebra intencional de simetria para testar layouts IR não espelhados
    var forceAsym = Math.random() < 0.55;
    var asymTargetIdx = forceAsym ? Math.floor(Math.random() * cloned.length) : -1;
    cloned.forEach(function (s, idx) {
      if (Math.random() < mutRate || cloned.length <= 4 || idx === asymTargetIdx) {
        var indivFwd = (Math.random() * 2 - 1) * 4.5 * ms;
        var indivLat = (Math.random() * 2 - 1) * 4.5 * ms + (idx === asymTargetIdx ? ((Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2.5)) : 0);
        s.fwd = Math.round(clamp(s.fwd + fwdDelta + indivFwd, 10, 34) * 10) / 10;
        s.lat = Math.round(clamp(s.lat * spreadMult + indivLat, -28, 28) * 10) / 10;
        if (Math.abs(s.angleDeg || 0) > 5) {
          var sign = s.angleDeg < 0 ? -1 : 1;
          var mag = clamp(Math.abs(s.angleDeg) + angDelta + (Math.random() * 2 - 1) * 6 * ms, 32, 76);
          s.angleDeg = Math.round(sign * mag);
        }
      }
    });
    return cloned;
  }

  function isLinePreset(preset) {
    return /^segue-linha|^resgate/.test(preset || '');
  }

  function isObstaclePreset(preset) {
    return preset === 'labirinto' || preset === 'slalom';
  }

  function arenaHasObstacles(preset, env) {
    if (env && Array.isArray(env.obstacles) && env.obstacles.length > 0) return true;
    if (env && env.infExtras && (env.infExtras.obst || env.infExtras.labirinto || env.infExtras.beco || env.infExtras.gargalo)) return true;
    return preset === 'labirinto' || preset === 'slalom' || preset === 'resgate' || preset === 'sumo';
  }

  function hybridKindForPreset(preset) {
    if (isLinePreset(preset)) return 'line';
    if (isObstaclePreset(preset)) return 'maze';
    if (preset === 'sumo') return 'sumo';
    return 'futebol';
  }

  function buildFig8Waypoints() {
    var pts = [];
    for (var k = 1; k <= 12; k++) {
      var t = -Math.PI / 4 + (k / 12) * Math.PI * 2;
      pts.push([
        Math.round(450 + 345 * Math.sin(t)),
        Math.round(294 + 195 * Math.sin(2 * t))
      ]);
    }
    return pts;
  }

  var TRACK_WAYPOINTS = {
    'segue-linha': [[350,100],[560,100],[740,100],[805,195],[725,305],[635,400],[745,488],[520,488],[300,488],[150,475],[90,295],[140,100],[250,100]],
    'segue-linha-8': buildFig8Waypoints(),
    'segue-linha-90': [[300,95],[430,95],[430,220],[620,220],[620,95],[795,95],[795,295],[795,495],[540,495],[540,365],[330,365],[330,495],[110,495],[110,295],[110,95],[185,95]],
    'segue-linha-gap': [[400,100],[630,100],[790,195],[824,294],[790,395],[630,488],[400,488],[150,455],[76,294],[150,130],[240,100]],
    'resgate': [[95,300],[95,105],[350,105],[350,290],[350,475],[615,475],[615,290],[615,115],[780,115]],
    'labirinto': [[135,280],[135,105],[360,105],[360,310],[360,480],[570,480],[570,290],[570,105],[785,105],[785,310],[790,495]],
    'slalom': [[240,310],[370,250],[500,325],[630,245],[755,310],[835,310]]
  };

  // baseOverride: waypoints de uma pista sorteada (env.waypoints); sem ele, os da pista fixa.
  function getWaypointsForPreset(preset, pose, baseOverride) {
    var base = Array.isArray(baseOverride) ? baseOverride : (TRACK_WAYPOINTS[preset] || null);
    if (!base || !base.length) return base;
    if (!pose || !/^segue-linha/.test(preset || '')) return base;
    var cos = Math.cos(pose.theta || 0);
    var sin = Math.sin(pose.theta || 0);
    var bestIdx = 0;
    var bestCost = 1e9;
    for (var i = 0; i < base.length; i++) {
      var dx = base[i][0] - pose.x;
      var dy = base[i][1] - pose.y;
      var dist = Math.hypot(dx, dy);
      var ahead = dx * cos + dy * sin;
      var cost = dist + (ahead > 8 ? 0 : 1200);
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }
    if (bestIdx === 0) return base;
    return base.slice(bestIdx).concat(base.slice(0, bestIdx));
  }

  var GENOME_SPECS = {
    line: [
      { k: 'velBase', min: 110, max: 255, def: 175 },
      { k: 'kp', min: 75, max: 295, def: 185 },
      { k: 'kd', min: 0, max: 180, def: 55 },
      { k: 'velPivoFrente', min: 115, max: 245, def: 175 },
      { k: 'velPivoRe', min: 65, max: 220, def: 120 },
      { k: 'tempoGapMs', min: 0, max: 700, def: 50 },
      { k: 'limite', min: 320, max: 680, def: 500 },
      { k: 'distObsCm', min: 14, max: 38, def: 22 },
      { k: 'evadeGiroMs', min: 180, max: 480, def: 300 },
      { k: 'evadeSaidaMs', min: 260, max: 850, def: 500 },
      { k: 'evadePassoMs', min: 420, max: 1450, def: 820 },
      { k: 'evadeLado', min: -1, max: 1, def: 1 },
      { k: 'bifLado', min: -1, max: 1, def: 1 }
    ],
    maze: [
      { k: 'velBase', min: 145, max: 225, def: 185 },
      { k: 'velCurva', min: 105, max: 185, def: 140 },
      { k: 'velGiro', min: 120, max: 165, def: 148 },
      { k: 'velRe', min: 90, max: 165, def: 125 },
      { k: 'tempoReMs', min: 45, max: 125, def: 80 },
      { k: 'tempoPeekMs', min: 220, max: 300, def: 280 },
      { k: 'distFrontCm', min: 26, max: 40, def: 32 },
      { k: 'distSideCm', min: 20, max: 40, def: 28 },
      { k: 'distCritCm', min: 10, max: 20, def: 14 },
      { k: 'kpLat', min: 15, max: 85, def: 42 },
      { k: 'kpObs', min: 80, max: 190, def: 130 },
      { k: 'limite', min: 300, max: 680, def: 450 }
    ],
    sumo: [
      { k: 'velBusca', min: 95, max: 225, def: 145 },
      { k: 'velAtaque', min: 180, max: 255, def: 245 },
      { k: 'velRe', min: 140, max: 255, def: 205 },
      { k: 'tempoReMs', min: 100, max: 320, def: 210 },
      { k: 'tempoGiroMs', min: 120, max: 380, def: 230 },
      { k: 'distAlvoCm', min: 40, max: 145, def: 95 },
      { k: 'limite', min: 300, max: 680, def: 450 }
    ],
    futebol: [
      { k: 'velBase', min: 140, max: 255, def: 215 },
      { k: 'velRe', min: 120, max: 245, def: 165 },
      { k: 'velCurva', min: 120, max: 245, def: 180 },
      { k: 'tempoReMs', min: 60, max: 240, def: 130 },
      { k: 'tempoCurvaMs', min: 80, max: 340, def: 190 },
      { k: 'limite', min: 300, max: 680, def: 450 }
    ]
  };

  function defaultGenomeForPreset(preset) {
    var kind = hybridKindForPreset(preset);
    var spec = GENOME_SPECS[kind] || GENOME_SPECS.line;
    var g = { _kind: kind };
    spec.forEach(function (s) {
      g[s.k] = (kind === 'line' && s.k === 'tempoGapMs' && preset === 'segue-linha-gap') ? 420 : s.def;
    });
    return g;
  }

  function mutateGenome(parentA, parentB, preset, mutRate, mutStrength) {
    var kind = hybridKindForPreset(preset);
    var spec = GENOME_SPECS[kind] || GENOME_SPECS.line;
    var g = { _kind: kind };
    spec.forEach(function (s) {
      var vA = (parentA && parentA[s.k] !== undefined) ? parentA[s.k] : s.def;
      var vB = (parentB && parentB[s.k] !== undefined) ? parentB[s.k] : vA;
      var v = Math.random() < 0.5 ? vA : vB;
      if (Math.random() < (mutRate || 0.35)) {
        var span = (s.max - s.min) * (mutStrength || 0.35);
        v += (Math.random() * 2 - 1) * span;
      }
      g[s.k] = Math.round(clamp(v, s.min, s.max));
    });
    return g;
  }

  function ensureSensorSetForHybrid(sensorsList, preset, allowAddSensors, env) {
    var hasObs = arenaHasObstacles(preset, env);
    var list = cloneSensorSpecs(sensorsList).filter(function (s) {
      var isDist = (s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80');
      return hasObs || !isDist;
    });
    if (!allowAddSensors) return list;
    var used = {};
    list.forEach(function (s) { used[s.pin] = true; });
    function nextDistPin() {
      var pool = ['D12', 'D7', 'D8', 'D13', 'D4', 'D3', 'D2'];
      for (var i = 0; i < pool.length; i++) {
        if (!used[pool[i]]) { used[pool[i]] = true; return pool[i]; }
      }
      return 'D12';
    }
    var distSensors = list.filter(function (s) { return s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80'; });
    if (isObstaclePreset(preset)) {
      if (distSensors.length < 3) {
        var hasLeft = distSensors.some(function (s) { return (s.angleDeg || 0) < -10; });
        var hasCenter = distSensors.some(function (s) { return Math.abs(s.angleDeg || 0) <= 10; });
        var hasRight = distSensors.some(function (s) { return (s.angleDeg || 0) > 10; });
        var diagAng = preset === 'slalom' ? 42 : 66;
        if (!hasCenter) list.push({ typeId: 'hcsr04', pin: nextDistPin(), mode: 'pulse', fwd: 24, lat: 0, angleDeg: 0 });
        if (!hasLeft) list.push({ typeId: 'hcsr04', pin: nextDistPin(), mode: 'pulse', fwd: 18, lat: -14, angleDeg: -diagAng });
        if (!hasRight) list.push({ typeId: 'hcsr04', pin: nextDistPin(), mode: 'pulse', fwd: 18, lat: 14, angleDeg: diagAng });
      }
    } else if ((hasObs || preset === 'sumo') && !distSensors.length) {
      list.push({ typeId: 'hcsr04', pin: nextDistPin(), mode: 'pulse', fwd: 24, lat: 0, angleDeg: 0 });
    }
    var irCount = list.filter(function (s) { return s.typeId === 'tcrt5000' || s.typeId === 'qtr1a'; }).length;
    if (isLinePreset(preset) && irCount < 3) {
      ['A0', 'A1', 'A2'].forEach(function (pin, idx) {
        if (!used[pin] && irCount < 3) {
          used[pin] = true;
          list.push({ typeId: 'tcrt5000', pin: pin, mode: 'analog', fwd: 22, lat: (idx - 1) * 16, angleDeg: 0 });
          irCount++;
        }
      });
    }
    return list;
  }

  function stepHybridAgent(agent, dtSec, env, preset) {
    var g = agent.genome;
    if (!g) return;
    var dtMs = dtSec * 1000;
    var irList = [];
    var distCm = 165;
    var usBeams = [];
    var useDist = arenaHasObstacles(preset, env);
    var maxAbsLat = 16;

    for (var i = 0; i < agent.sensors.length; i++) {
      var s = agent.sensors[i];
      if (s.typeId === 'tcrt5000' || s.typeId === 'qtr1a') {
        var val = lerSensorKernel(agent, s, env).analog;
        irList.push({ lat: s.lat || 0, val: val });
        if (Math.abs(s.lat || 0) > maxAbsLat) maxAbsLat = Math.abs(s.lat || 0);
      } else if (useDist && (s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80')) {
        var ang = Number(s.angleDeg) || 0;
        var c = lerSensorKernel(agent, s, env).cm;
        usBeams.push({ ang: ang, cm: c });
        if (c < distCm) distCm = c;
      }
    }

    var vE = 0, vD = 0;
    if (g._kind === 'line') {
      if (agent._evadeCooldownMs > 0) agent._evadeCooldownMs -= dtMs;
      var ativos = 0, somaPesos = 0, hasLeft = false, hasCenter = false, hasRight = false;
      for (var k = 0; k < irList.length; k++) {
        if (irList[k].val > g.limite) {
          ativos++;
          var irLat = irList[k].lat || 0;
          if (irLat < -4) hasLeft = true;
          else if (irLat > 4) hasRight = true;
          else hasCenter = true;
          somaPesos += clamp(irLat / (maxAbsLat || 16), -1, 1) * 100;
        }
      }
      if (useDist && distCm > 0 && distCm < (g.distObsCm || 22) && !agent._evadeStep && (agent._evadeCooldownMs || 0) <= 0) {
        agent._evadeStep = 1;
        agent._evadeMs = g.evadeGiroMs || 300;
      }
      if (agent._evadeStep) {
        var side = (g.evadeLado !== undefined ? g.evadeLado : 1) >= 0 ? 1 : -1;
        var turnMs = g.evadeGiroMs || 300;
        var outMs = g.evadeSaidaMs || 500;
        var passMs = g.evadePassoMs || 820;
        agent._evadeMs -= dtMs;
        if (agent._evadeStep === 1) {
          vE = side * 160; vD = -side * 160;
          if (agent._evadeMs <= 0) { agent._evadeStep = 2; agent._evadeMs = outMs; }
        } else if (agent._evadeStep === 2) {
          vE = 170; vD = 170;
          if (agent._evadeMs <= 0) { agent._evadeStep = 3; agent._evadeMs = turnMs; }
        } else if (agent._evadeStep === 3) {
          vE = -side * 160; vD = side * 160;
          if (agent._evadeMs <= 0) { agent._evadeStep = 4; agent._evadeMs = passMs; }
        } else if (agent._evadeStep === 4) {
          vE = 170; vD = 170;
          if (agent._evadeMs <= 0) { agent._evadeStep = 5; agent._evadeMs = Math.round(turnMs * 0.9); }
        } else if (agent._evadeStep === 5) {
          if (ativos > 0) {
            agent._evadeStep = 0; agent._evadeCooldownMs = 600; agent._ultimoLado = side;
          } else {
            vE = -side * 155; vD = side * 155;
            if (agent._evadeMs <= 0) { agent._evadeStep = 6; agent._evadeMs = 1200; }
          }
        } else {
          if (ativos > 0) {
            agent._evadeStep = 0; agent._evadeCooldownMs = 600; agent._ultimoLado = side;
          } else {
            vE = 160; vD = 160;
            if (agent._evadeMs <= 0) { agent._evadeStep = 0; agent._evadeCooldownMs = 600; agent._ultimoLado = side; }
          }
        }
        if (agent._evadeStep > 0) {
          agent.leftPower = clamp(vE / 255, -1, 1);
          agent.rightPower = clamp(vD / 255, -1, 1);
          return;
        }
      }

      if (ativos > 0) {
        agent._emGap = false;
        agent._lostMs = 0;
        var err = (hasLeft && hasRight && !hasCenter)
          ? (((g.bifLado !== undefined ? g.bifLado : 1) >= 0 ? 1 : -1) * 55)
          : (somaPesos / ativos);
        if (Math.abs(err) >= 5) agent._ultimoLado = err > 0 ? 1 : -1;
        var deriv = err - (agent._prevErr || 0);
        agent._prevErr = err;
        var corr = (err * g.kp) / 100 + (deriv * g.kd) / 100;
        vE = g.velBase + corr;
        vD = g.velBase - corr;
      } else {
        if (!agent._emGap) { agent._emGap = true; agent._lostMs = 0; }
        agent._lostMs += dtMs;
        if (agent._lostMs <= g.tempoGapMs) {
          vE = g.velBase; vD = g.velBase;
        } else if ((agent._ultimoLado || 1) >= 0) {
          vE = g.velPivoFrente; vD = -g.velPivoRe;
        } else {
          vE = -g.velPivoRe; vD = g.velPivoFrente;
        }
      }
    } else if (g._kind === 'maze') {
      var irWhite = irList.some(function (x) { return x.val < g.limite; });
      var beamL = null, beamC = null, beamR = null;
      for (var bi = 0; bi < usBeams.length; bi++) {
        if (usBeams[bi].ang < -10 && (!beamL || usBeams[bi].cm < beamL.cm)) beamL = usBeams[bi];
        else if (usBeams[bi].ang > 10 && (!beamR || usBeams[bi].cm < beamR.cm)) beamR = usBeams[bi];
        else if (Math.abs(usBeams[bi].ang) <= 10 && (!beamC || usBeams[bi].cm < beamC.cm)) beamC = usBeams[bi];
      }
      var hasFan = Boolean(beamL && beamC && beamR);
      if (hasFan) {
        var dE = beamL.cm, dC = beamC.cm, dD = beamR.cm;
        if (agent._fPhase === 1) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._fPhase = 2;
            agent._mTimer = g.tempoReMs + 90;
            vE = agent._fDir > 0 ? g.velGiro : -g.velGiro;
            vD = -vE;
          } else {
            vE = -g.velRe; vD = -g.velRe;
          }
        } else if (agent._fPhase === 2) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._fPhase = 0;
            vE = g.velBase; vD = g.velBase;
          } else {
            vE = agent._fDir > 0 ? g.velGiro : -g.velGiro;
            vD = -vE;
          }
        } else if ((dC < g.distCritCm && dE < g.distCritCm + 4 && dD < g.distCritCm + 4) || irWhite) {
          agent._fPhase = 1;
          agent._mTimer = g.tempoReMs;
          agent._fDir = dE > dD ? -1 : 1;
          agent._fTurnDir = 0;
          vE = -g.velRe; vD = -g.velRe;
        } else if (dC < g.distFrontCm || (agent._fTurnDir && dC < g.distFrontCm + 5)) {
          if (!agent._fTurnDir) agent._fTurnDir = (dE > dD ? -1 : 1);
          vE = g.velCurva + agent._fTurnDir * g.kpObs;
          vD = g.velCurva - agent._fTurnDir * g.kpObs;
        } else {
          agent._fTurnDir = 0;
          var repE = Math.max(0, g.distSideCm - dE);
          var repD = Math.max(0, g.distSideCm - dD);
          var corrLat = ((repE - repD) * g.kpLat) / 10;
          vE = g.velBase + corrLat;
          vD = g.velBase - corrLat;
        }
      } else {
        if (!agent._mState) agent._mState = 0;
        if (agent._mState === 1) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._mState = 2;
            agent._mTimer = g.tempoPeekMs;
            vE = -g.velGiro; vD = g.velGiro;
          } else {
            vE = -g.velRe; vD = -g.velRe;
          }
        } else if (agent._mState === 2) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._distE = distCm;
            agent._mState = 3;
            agent._mTimer = g.tempoPeekMs * 2;
            vE = g.velGiro; vD = -g.velGiro;
          } else {
            vE = -g.velGiro; vD = g.velGiro;
          }
        } else if (agent._mState === 3) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._distD = distCm;
            if (agent._distE > agent._distD + 4) {
              agent._mState = 4;
              agent._mTimer = g.tempoPeekMs * 2;
              vE = -g.velGiro; vD = g.velGiro;
            } else {
              agent._mState = 0;
              vE = g.velBase; vD = g.velBase;
            }
          } else {
            vE = g.velGiro; vD = -g.velGiro;
          }
        } else if (agent._mState === 4) {
          agent._mTimer -= dtMs;
          if (agent._mTimer <= 0) {
            agent._mState = 0;
            vE = g.velBase; vD = g.velBase;
          } else {
            vE = -g.velGiro; vD = g.velGiro;
          }
        } else {
          if ((distCm > 0 && distCm < g.distFrontCm) || irWhite) {
            agent._mState = 1;
            agent._mTimer = g.tempoReMs;
            vE = -g.velRe; vD = -g.velRe;
          } else {
            vE = g.velBase; vD = g.velBase;
          }
        }
      }
    } else if (g._kind === 'sumo') {
      var bordaSumo = irList.some(function (x) { return x.val < g.limite; });
      if (agent._sTimer > 0) {
        agent._sTimer -= dtMs;
        if (agent._sPhase === 1) { vE = -g.velRe; vD = -g.velRe; if (agent._sTimer <= 0) { agent._sPhase = 2; agent._sTimer = g.tempoGiroMs; } }
        else { vE = g.velBusca; vD = -g.velBusca; }
      } else if (bordaSumo) {
        agent._sPhase = 1; agent._sTimer = g.tempoReMs;
        vE = -g.velRe; vD = -g.velRe;
      } else if (distCm > 0 && distCm < g.distAlvoCm) {
        vE = g.velAtaque; vD = g.velAtaque;
      } else {
        vE = g.velBusca; vD = -g.velBusca;
      }
    } else {
      var leftW = irList.some(function (x) { return x.lat <= 0 && x.val < g.limite; });
      var rightW = irList.some(function (x) { return x.lat > 0 && x.val < g.limite; });
      if (agent._fTimer > 0) {
        agent._fTimer -= dtMs;
        if (agent._fPhase === 1) { vE = -g.velRe; vD = -g.velRe; if (agent._fTimer <= 0) { agent._fPhase = 2; agent._fTimer = g.tempoCurvaMs; } }
        else { vE = agent._fDir >= 0 ? g.velCurva : -g.velCurva; vD = -vE; }
      } else if (leftW || rightW) {
        agent._fPhase = 1; agent._fTimer = g.tempoReMs; agent._fDir = rightW && !leftW ? -1 : 1;
        vE = -g.velRe; vD = -g.velRe;
      } else {
        vE = g.velBase; vD = g.velBase;
      }
    }

    agent.leftPower = clamp(vE / 255, -1, 1);
    agent.rightPower = clamp(vD / 255, -1, 1);
  }

  function detectMotorHeaderForCode(baseCode, sensors) {
    var usesAf = /\bAF_DCMotor\b/.test(baseCode || '');
    var irPins = (sensors || []).filter(function (s) { return s.typeId === 'tcrt5000' || s.typeId === 'qtr1a'; });
    if (!irPins.length) irPins = [{ pin: 'A0', lat: -16 }, { pin: 'A1', lat: 0 }, { pin: 'A2', lat: 16 }];
    var usList = (sensors || []).filter(function (s) {
      return s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80';
    });
    var usPin = usList.length ? (usList[0].pin || 'D12') : null;
    var trigPin = '11';
    var echoNum = usPin ? String(usPin).replace(/^D/i, '') : '12';
    if (echoNum === '11') trigPin = '10';

    var decls = [];
    var setupLines = ['  Serial.begin(9600);'];
    var moverFn = [];

    if (usesAf) {
      decls.push('#include <AFMotor.h>', 'AF_DCMotor motorE(1);', 'AF_DCMotor motorD(3);');
      moverFn = [
        'void mover(int e, int d) {',
        '  e = constrain(e, -255, 255);',
        '  d = constrain(d, -255, 255);',
        '  motorE.setSpeed(abs(e));',
        '  motorE.run(e >= 0 ? FORWARD : BACKWARD);',
        '  motorD.setSpeed(abs(d));',
        '  motorD.run(d >= 0 ? FORWARD : BACKWARD);',
        '}'
      ];
    } else {
      decls.push('const int IN1 = 5;', 'const int IN2 = 6;', 'const int IN3 = 9;', 'const int IN4 = 10;');
      setupLines.push('  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);', '  pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);');
      moverFn = [
        'void mover(int e, int d) {',
        '  e = constrain(e, -255, 255);',
        '  d = constrain(d, -255, 255);',
        '  if (e >= 0) { analogWrite(IN1, e); digitalWrite(IN2, LOW); } else { digitalWrite(IN1, LOW); analogWrite(IN2, -e); }',
        '  if (d >= 0) { analogWrite(IN3, d); digitalWrite(IN4, LOW); } else { digitalWrite(IN3, LOW); analogWrite(IN4, -d); }',
        '}'
      ];
    }

    return { irPins: irPins, usPin: usPin, usList: usList, trigPin: trigPin, echoNum: echoNum, decls: decls, setupLines: setupLines, moverFn: moverFn };
  }

  function compileHybridPolicyToArduino(genome, baseCode, preset, sensors, tagNote, env) {
    var kind = (genome && genome._kind) || hybridKindForPreset(preset);
    var g = genome || defaultGenomeForPreset(preset);
    var hw = detectMotorHeaderForCode(baseCode, sensors);
    var lines = ['// ' + (tagNote || ('IA RoboStorm - ' + preset))];
    lines = lines.concat(hw.decls, '');

    if (kind === 'line') {
      var maxLat = 16;
      hw.irPins.forEach(function (s) { if (Math.abs(s.lat || 0) > maxLat) maxLat = Math.abs(s.lat || 0); });
      var pinArr = hw.irPins.map(function (s) { return s.pin; });
      var wArr = hw.irPins.map(function (s) { return Math.round(clamp((s.lat || 0) / (maxLat || 16), -1, 1) * 100); });
      var bifDir = (g.bifLado !== undefined ? g.bifLado : 1) >= 0 ? 1 : -1;
      lines.push(
        'int velBase = ' + g.velBase + ';',
        'int kp = ' + g.kp + ';',
        'int kd = ' + g.kd + ';',
        'int velPivoFrente = ' + g.velPivoFrente + ';',
        'int velPivoRe = ' + g.velPivoRe + ';',
        'int tempoGapMs = ' + g.tempoGapMs + ';',
        'int limite = ' + g.limite + ';',
        'int bifLado = ' + bifDir + ';',
        'int ultimoLado = 1;',
        'int erroAnterior = 0;',
        'unsigned long semLinhaDesde = 0;',
        'int emGap = 0;'
      );
      var allowLineUs = Boolean(hw.usPin && arenaHasObstacles(preset, env));
      if (allowLineUs) {
        lines.push('const int TRIG = ' + hw.trigPin + ';', 'const int ECHO = ' + hw.echoNum + ';', 'int distObsCm = ' + (g.distObsCm || 22) + ';');
        hw.setupLines.push('  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);');
      }
      lines.push('', 'void setup() {', hw.setupLines.join('\n'), '}', '', hw.moverFn.join('\n'), '', 'void loop() {');
      if (allowLineUs) {
        var evSide = (g.evadeLado !== undefined ? g.evadeLado : 1) >= 0 ? 1 : -1;
        var evTurn = g.evadeGiroMs || 300;
        var evOut = g.evadeSaidaMs || 500;
        var evPass = g.evadePassoMs || 820;
        var evAnyLine = pinArr.map(function (p) { return '(analogRead(' + p + ') > limite)'; }).join(' || ');
        lines.push(
          '  int dist = pulseIn(ECHO, HIGH) / 58;',
          '  if (dist > 0 && dist < distObsCm) {',
          '    mover(' + (evSide * 160) + ', ' + (-evSide * 160) + '); delay(' + evTurn + ');',
          '    mover(170, 170); delay(' + evOut + ');',
          '    mover(' + (-evSide * 160) + ', ' + (evSide * 160) + '); delay(' + evTurn + ');',
          '    mover(170, 170); delay(' + evPass + ');',
          '    mover(' + (-evSide * 155) + ', ' + (evSide * 155) + '); delay(' + Math.round(evTurn * 0.9) + ');',
          '    unsigned long t0 = millis();',
          '    while (millis() - t0 < 1200) {',
          '      if (' + evAnyLine + ') break;',
          '      mover(160, 160); delay(20);',
          '    }',
          '    return;',
          '  }'
        );
      }
      lines.push('  int ativos = 0, temEsq = 0, temCen = 0, temDir = 0;', '  int soma = 0;');
      for (var ri = 0; ri < pinArr.length; ri++) {
        var latRi = hw.irPins[ri] ? (hw.irPins[ri].lat || 0) : 0;
        var sideFlag = latRi < -4 ? ' temEsq = 1;' : (latRi > 4 ? ' temDir = 1;' : ' temCen = 1;');
        lines.push('  if (analogRead(' + pinArr[ri] + ') > limite) { soma += ' + wArr[ri] + '; ativos++;' + sideFlag + ' }');
      }
      lines.push(
        '  if (ativos > 0) {',
        '    emGap = 0;',
        '    int erro = (temEsq && temDir && !temCen) ? (bifLado * 55) : (soma / ativos);',
        '    if (abs(erro) >= 5) ultimoLado = erro > 0 ? 1 : -1;',
        '    int deriv = erro - erroAnterior;',
        '    erroAnterior = erro;',
        '    int corr = (erro * kp) / 100 + (deriv * kd) / 100;',
        '    mover(velBase + corr, velBase - corr);',
        '  } else {',
        '    if (emGap == 0) { emGap = 1; semLinhaDesde = millis(); }',
        '    if (millis() - semLinhaDesde <= tempoGapMs) {',
        '      mover(velBase, velBase);',
        '    } else if (ultimoLado >= 0) {',
        '      mover(velPivoFrente, -velPivoRe);',
        '    } else {',
        '      mover(-velPivoRe, velPivoFrente);',
        '    }',
        '  }',
        '}'
      );
      return lines.join('\n');
    }

    if (kind === 'maze') {
      var mPins = hw.irPins.slice(0, 3).map(function (s) { return s.pin; });
      var fanL = null, fanC = null, fanR = null;
      (hw.usList || []).forEach(function (s) {
        var ang = Number(s.angleDeg) || 0;
        if (ang < -10 && !fanL) fanL = s;
        else if (ang > 10 && !fanR) fanR = s;
        else if (Math.abs(ang) <= 10 && !fanC) fanC = s;
      });
      var hasFanCode = Boolean(fanL && fanC && fanR);
      var hasUsMaze = Boolean(hw.usPin);

      if (hasFanCode) {
        var echoE = String(fanL.pin || 'D7').replace(/^D/i, '');
        var echoC = String(fanC.pin || 'D12').replace(/^D/i, '');
        var echoD = String(fanR.pin || 'D8').replace(/^D/i, '');
        lines.push('const int TRIG = ' + hw.trigPin + ';', 'const int ECHO_E = ' + echoE + ';', 'const int ECHO_C = ' + echoC + ';', 'const int ECHO_D = ' + echoD + ';');
        hw.setupLines.push('  pinMode(TRIG, OUTPUT);', '  pinMode(ECHO_E, INPUT); pinMode(ECHO_C, INPUT); pinMode(ECHO_D, INPUT);');
        lines.push(
          'int velBase = ' + g.velBase + ';',
          'int velCurva = ' + g.velCurva + ';',
          'int velGiro = ' + g.velGiro + ';',
          'int velRe = ' + g.velRe + ';',
          'int tempoReMs = ' + g.tempoReMs + ';',
          'int distFrontCm = ' + g.distFrontCm + ';',
          'int distSideCm = ' + g.distSideCm + ';',
          'int distCritCm = ' + g.distCritCm + ';',
          'int kpLat = ' + g.kpLat + ';',
          'int kpObs = ' + g.kpObs + ';',
          'int limite = ' + g.limite + ';',
          'int fPhase = 0;',
          'int fDir = 1;',
          'int fTurnDir = 0;',
          'unsigned long fFim = 0;',
          '',
          'void setup() {', hw.setupLines.join('\n'), '}',
          '',
          hw.moverFn.join('\n'),
          '',
          'void loop() {',
          '  unsigned long agora = millis();',
          '  if (fPhase == 1) {',
          '    mover(-velRe, -velRe);',
          '    if (agora >= fFim) { fPhase = 2; fFim = agora + tempoReMs + 90; if (fDir > 0) mover(velGiro, -velGiro); else mover(-velGiro, velGiro); }',
          '  } else if (fPhase == 2) {',
          '    if (fDir > 0) mover(velGiro, -velGiro); else mover(-velGiro, velGiro);',
          '    if (agora >= fFim) { fPhase = 0; mover(velBase, velBase); }',
          '  } else {',
          '    digitalWrite(TRIG, HIGH); digitalWrite(TRIG, LOW);',
          '    int dE = pulseIn(ECHO_E, HIGH) / 58;',
          '    int dC = pulseIn(ECHO_C, HIGH) / 58;',
          '    int dD = pulseIn(ECHO_D, HIGH) / 58;',
          '    bool borda = ' + mPins.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
          '    if ((dC < distCritCm && dE < distCritCm + 4 && dD < distCritCm + 4) || borda) {',
          '      fPhase = 1; fFim = agora + tempoReMs; fDir = dE > dD ? -1 : 1; fTurnDir = 0;',
          '      mover(-velRe, -velRe);',
          '    } else if (dC < distFrontCm || (fTurnDir != 0 && dC < distFrontCm + 5)) {',
          '      if (fTurnDir == 0) fTurnDir = dE > dD ? -1 : 1;',
          '      mover(velCurva + fTurnDir * kpObs, velCurva - fTurnDir * kpObs);',
          '    } else {',
          '      fTurnDir = 0;',
          '      int repE = max(0, distSideCm - dE);',
          '      int repD = max(0, distSideCm - dD);',
          '      int corrLat = ((repE - repD) * kpLat) / 10;',
          '      mover(velBase + corrLat, velBase - corrLat);',
          '    }',
          '  }',
          '}'
        );
        return lines.join('\n');
      }

      if (hasUsMaze) {
        lines.push('const int TRIG = ' + hw.trigPin + ';', 'const int ECHO = ' + hw.echoNum + ';');
        hw.setupLines.push('  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);');
      }
      lines.push(
        'int velBase = ' + g.velBase + ';',
        'int velGiro = ' + g.velGiro + ';',
        'int velRe = ' + g.velRe + ';',
        'int tempoReMs = ' + g.tempoReMs + ';',
        'int tempoPeekMs = ' + g.tempoPeekMs + ';',
        'int distFrontCm = ' + g.distFrontCm + ';',
        'int limite = ' + g.limite + ';',
        '',
        'void setup() {',
        hw.setupLines.join('\n'),
        '}',
        '',
        hw.moverFn.join('\n'),
        ''
      );
      if (hasUsMaze) {
        lines.push(
          'int mState = 0;',
          'unsigned long mFim = 0;',
          'int distE = 0;',
          'int distD = 0;',
          '',
          'int lerDistCm() {',
          '  digitalWrite(TRIG, HIGH);',
          '  digitalWrite(TRIG, LOW);',
          '  return pulseIn(ECHO, HIGH) / 58;',
          '}',
          '',
          'void loop() {',
          '  unsigned long agora = millis();',
          '  if (mState == 0) {',
          '    int dist = lerDistCm();',
          '    bool borda = ' + mPins.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
          '    if ((dist > 0 && dist < distFrontCm) || borda) {',
          '      mState = 1; mFim = agora + tempoReMs;',
          '      mover(-velRe, -velRe);',
          '    } else {',
          '      mover(velBase, velBase);',
          '    }',
          '  } else if (mState == 1) {',
          '    mover(-velRe, -velRe);',
          '    if (agora >= mFim) { mState = 2; mFim = agora + tempoPeekMs; mover(-velGiro, velGiro); }',
          '  } else if (mState == 2) {',
          '    mover(-velGiro, velGiro);',
          '    if (agora >= mFim) { distE = lerDistCm(); mState = 3; mFim = agora + tempoPeekMs * 2; mover(velGiro, -velGiro); }',
          '  } else if (mState == 3) {',
          '    mover(velGiro, -velGiro);',
          '    if (agora >= mFim) {',
          '      distD = lerDistCm();',
          '      if (distE > distD + 4) { mState = 4; mFim = agora + tempoPeekMs * 2; mover(-velGiro, velGiro); }',
          '      else { mState = 0; mover(velBase, velBase); }',
          '    }',
          '  } else {',
          '    mover(-velGiro, velGiro);',
          '    if (agora >= mFim) { mState = 0; mover(velBase, velBase); }',
          '  }',
          '}'
        );
      } else {
        lines.push(
          'int passoGiro = 0;',
          'void loop() {',
          '  bool borda = ' + mPins.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
          '  if (borda) {',
          '    mover(-velRe, -velRe); delay(tempoReMs);',
          '    if (passoGiro % 2 == 0) mover(velGiro, -velGiro); else mover(-velGiro, velGiro);',
          '    delay(tempoPeekMs); passoGiro++;',
          '  } else { mover(velBase, velBase); }',
          '}'
        );
      }
      return lines.join('\n');
    }

    if (kind === 'sumo') {
      var sPins = hw.irPins.slice(0, 3).map(function (s) { return s.pin; });
      lines.push('const int TRIG = ' + hw.trigPin + ';', 'const int ECHO = ' + hw.echoNum + ';');
      hw.setupLines.push('  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);');
      lines.push(
        'int velBusca = ' + g.velBusca + ';',
        'int velAtaque = ' + g.velAtaque + ';',
        'int velRe = ' + g.velRe + ';',
        'int tempoReMs = ' + g.tempoReMs + ';',
        'int tempoGiroMs = ' + g.tempoGiroMs + ';',
        'int distAlvoCm = ' + g.distAlvoCm + ';',
        'int limite = ' + g.limite + ';',
        'int sPhase = 0;',
        'unsigned long sFim = 0;',
        '',
        'void setup() {', hw.setupLines.join('\n'), '}',
        '',
        hw.moverFn.join('\n'),
        '',
        'void loop() {',
        '  unsigned long agora = millis();',
        '  bool borda = ' + sPins.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
        '  int dist = pulseIn(ECHO, HIGH) / 58;',
        '  if (sPhase == 1) {',
        '    mover(-velRe, -velRe);',
        '    if (agora >= sFim) { sPhase = 2; sFim = agora + tempoGiroMs; mover(velBusca, -velBusca); }',
        '  } else if (sPhase == 2) {',
        '    mover(velBusca, -velBusca);',
        '    if (agora >= sFim) { sPhase = 0; }',
        '  } else if (borda) {',
        '    sPhase = 1; sFim = agora + tempoReMs; mover(-velRe, -velRe);',
        '  } else if (dist > 0 && dist < distAlvoCm) {',
        '    mover(velAtaque, velAtaque);',
        '  } else {',
        '    mover(velBusca, -velBusca);',
        '  }',
        '}'
      );
      return lines.join('\n');
    }

    var fE = hw.irPins.filter(function (s) { return (s.lat || 0) <= 0; }).map(function (s) { return s.pin; });
    var fD = hw.irPins.filter(function (s) { return (s.lat || 0) > 0; }).map(function (s) { return s.pin; });
    if (!fE.length) fE = ['A0'];
    if (!fD.length) fD = ['A2'];
    lines.push(
      'int velBase = ' + g.velBase + ';',
      'int velRe = ' + g.velRe + ';',
      'int velCurva = ' + g.velCurva + ';',
      'int tempoReMs = ' + g.tempoReMs + ';',
      'int tempoCurvaMs = ' + g.tempoCurvaMs + ';',
      'int limite = ' + g.limite + ';',
      '',
      'void setup() {', hw.setupLines.join('\n'), '}',
      '',
      hw.moverFn.join('\n'),
      '',
      'void loop() {',
      '  bool bE = ' + fE.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
      '  bool bD = ' + fD.map(function (p) { return '(analogRead(' + p + ') < limite)'; }).join(' || ') + ';',
      '  if (bE || bD) {',
      '    mover(-velRe, -velRe); delay(tempoReMs);',
      '    if (bE && !bD) mover(velCurva, -velCurva); else mover(-velCurva, velCurva);',
      '    delay(tempoCurvaMs);',
      '  } else { mover(velBase, velBase); }',
      '}'
    );
    return lines.join('\n');
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==================== 1. EXTRAÇÃO E REESCRITA DE PARÂMETROS ====================

  function boundsForParam(name, val) {
    var lo, hi, isFloat = String(val).indexOf('.') !== -1;
    if (/limite|limiar|thresh/i.test(name)) {
      lo = 120; hi = 880; isFloat = false;
    } else if (/velocidade|vel|speed|pwm/i.test(name)) {
      lo = 50; hi = 255; isFloat = false;
    } else if (/tempo|delay|ms|wait/i.test(name)) {
      lo = 40; hi = 900; isFloat = false;
    } else if (/ganho|kp|ki|kd|erro|piso/i.test(name)) {
      lo = 1; hi = isFloat ? 40 : 250;
    } else if (/dist|cm|alcance/i.test(name)) {
      lo = 8; hi = 140; isFloat = false;
    } else {
      var absV = Math.max(10, Math.abs(val));
      lo = isFloat ? Math.max(0.05, val * 0.2) : Math.max(1, Math.round(val - absV * 0.8));
      hi = isFloat ? Math.max(val * 2.5, 5) : Math.round(val + absV * 1.2);
    }
    return { min: Math.min(lo, val), max: Math.max(hi, val), isFloat: isFloat };
  }

  // Declarações numéricas reconhecidas: int/float/long/byte..., com const/static/unsigned opcionais.
  var PARAM_VAR_RE_SRC = '(^[ \\t]*(?:static\\s+)?(?:const\\s+)?(?:unsigned\\s+)?(?:int|float|double|long|byte|short|uint8_t|uint16_t|int16_t)\\s+)([A-Za-z_]\\w*)(\\s*=\\s*)(-?\\d+(?:\\.\\d+)?)(\\s*;)';
  var PARAM_DEFINE_RE_SRC = '(^[ \\t]*#define[ \\t]+)([A-Za-z_]\\w*)([ \\t]+)(-?\\d+(?:\\.\\d+)?)(?=[ \\t]*(?:\\/\\/[^\\n]*)?$)';
  var PARAM_NOME_RE = /^(?:vel|velocidade|ganho|kp|ki|kd|limite|limiar|lim|tempo|dist|alvo|pot|forca|giro|speed|thresh|threshold|base|turn|time|gain)/i;

  function extractTunableParams(code) {
    var src = String(code || '');
    var seen = {};
    var params = [];

    function registrar(kind, name, rawVal) {
      var val = Number(rawVal);
      if (!isFinite(val) || seen[name]) return;
      if (!PARAM_NOME_RE.test(name)) return;
      seen[name] = true;
      var b = boundsForParam(name, val);
      params.push({ kind: kind, name: name, initial: val, min: b.min, max: b.max, isFloat: b.isFloat });
    }

    // Variáveis numéricas ajustáveis (velocidade, ganho, kp, limite, tempo, dist...)
    var varRe = new RegExp(PARAM_VAR_RE_SRC, 'gm');
    var m;
    while ((m = varRe.exec(src)) !== null) registrar('var', m[2], m[4]);

    // Constantes #define NOME 123 (ex.: código gerado pelo Lab)
    var defRe = new RegExp(PARAM_DEFINE_RE_SRC, 'gm');
    while ((m = defRe.exec(src)) !== null) registrar('define', m[2], m[4]);

    // Fallback: se o código tiver menos de 2 variáveis nomeadas, captura os primeiros delay(X)
    if (params.length < 2) {
      var delRe = /\bdelay\s*\(\s*(\d{2,4})\s*\)/g;
      var dm;
      var idx = 0;
      while ((dm = delRe.exec(src)) !== null && params.length < 5) {
        idx++;
        var dv = Number(dm[1]);
        var dName = 'delay_' + idx;
        params.push({
          kind: 'delay',
          delayIndex: idx - 1,
          name: dName,
          initial: dv,
          min: 40,
          max: 850,
          isFloat: false
        });
      }
    }
    return params;
  }

  function applyParamsToCode(code, paramsList, valuesMap, noteText) {
    var out = String(code || '');
    var varOverrides = {};
    var delayOverrides = {};

    (paramsList || []).forEach(function (p) {
      if (valuesMap[p.name] === undefined) return;
      var raw = valuesMap[p.name];
      var formatted = p.isFloat ? Number(raw).toFixed(2) : String(Math.round(raw));
      if (p.kind === 'var' || p.kind === 'define') varOverrides[p.name] = formatted;
      else if (p.kind === 'delay') delayOverrides[p.delayIndex] = formatted;
    });

    out = out.replace(new RegExp(PARAM_VAR_RE_SRC, 'gm'),
      function (all, pre, name, eq, oldVal, tail) {
        if (varOverrides[name] !== undefined) return pre + name + eq + varOverrides[name] + tail;
        return all;
      });
    out = out.replace(new RegExp(PARAM_DEFINE_RE_SRC, 'gm'),
      function (all, pre, name, sp, oldVal) {
        if (varOverrides[name] !== undefined) return pre + name + sp + varOverrides[name];
        return all;
      });

    if (Object.keys(delayOverrides).length > 0) {
      var di = 0;
      out = out.replace(/(\bdelay\s*\(\s*)(\d{2,4})(\s*\))/g, function (all, pre, oldV, tail) {
        var repl = delayOverrides[di] !== undefined ? pre + delayOverrides[di] + tail : all;
        di++;
        return repl;
      });
    }

    out = out.replace(/^\/\/ \[IA RoboStorm\][^\n]*\n?/gm, '');
    if (noteText) {
      out = '// [IA RoboStorm] ' + noteText + '\n' + out;
    }
    return out;
  }

  // ==================== 2. KERNEL RÁPIDO DE AVALIAÇÃO / ENXAME ====================

  function normalizePinLabel(pinArg, preferAnalog) {
    if (pinArg === undefined || pinArg === null || pinArg === false) return null;
    if (typeof pinArg === 'string') {
      var up = pinArg.trim().toUpperCase();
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

  function buildVirtualAgents(compiled, popCount, paramsList, baseVec, eliteVec, mutRate, mutStrength, hwCfg, preset, poseFn, freeOpts) {
    var optsF = freeOpts || {};
    var freedom = optsF.freedom || { params: true, logic: false, sensorPos: false, addSensors: false, drive: false };
    var allowParams = freedom.params !== false;
    var allowHybrid = Boolean(optsF.hybridMode);
    var allowSensorPos = Boolean(freedom.sensorPos);
    var allowDrive = Boolean(freedom.drive);

    var baseSensorsSpec = (hwCfg && Array.isArray(hwCfg.sensors)) ? cloneSensorSpecs(hwCfg.sensors) : [];
    var hybridBaseSensors = allowHybrid
      ? ensureSensorSetForHybrid(baseSensorsSpec, preset, Boolean(freedom.addSensors), optsF.env)
      : baseSensorsSpec;
    var eliteSensorsSpec = (allowSensorPos && Array.isArray(optsF.eliteSensors) && optsF.eliteSensors.length)
      ? (allowHybrid ? ensureSensorSetForHybrid(cloneSensorSpecs(optsF.eliteSensors), preset, Boolean(freedom.addSensors), optsF.env) : cloneSensorSpecs(optsF.eliteSensors))
      : hybridBaseSensors;
    var baseDriveId = (hwCfg && hwCfg.driveId) || '2wd-traseira';
    var eliteDriveId = (allowDrive && optsF.eliteDriveId) ? optsF.eliteDriveId : baseDriveId;

    var elitePool = Array.isArray(optsF.elitePool) && optsF.elitePool.length ? optsF.elitePool : null;
    var defGenome = allowHybrid ? defaultGenomeForPreset(preset) : null;
    var wps = getWaypointsForPreset(preset);

    var agents = [];
    for (var i = 0; i < popCount; i++) {
      var vec = {};
      var genome = null;
      var isHybridAgent = allowHybrid && i > 0;

      if (isHybridAgent) {
        if (i === 1) {
          genome = Object.assign({}, elitePool ? elitePool[0] : defGenome);
        } else if (i === 2 && elitePool && elitePool[1]) {
          genome = Object.assign({}, elitePool[1]);
        } else {
          var pA = elitePool ? elitePool[Math.floor(Math.random() * Math.min(elitePool.length, 3))] : defGenome;
          var pB = elitePool ? elitePool[Math.floor(Math.random() * elitePool.length)] : defGenome;
          var isWild = i >= Math.floor(popCount * 0.72);
          genome = mutateGenome(pA, pB, preset, isWild ? Math.max(0.7, mutRate) : Math.max(0.35, mutRate), isWild ? Math.max(0.55, mutStrength) : mutStrength);
        }
      } else {
        if (i === 0) {
          paramsList.forEach(function (p) { vec[p.name] = p.initial; });
        } else if (i === 1 && eliteVec) {
          paramsList.forEach(function (p) { vec[p.name] = eliteVec[p.name]; });
        } else if (!allowParams) {
          var frozen = eliteVec || baseVec;
          paramsList.forEach(function (p) { vec[p.name] = frozen && frozen[p.name] !== undefined ? frozen[p.name] : p.initial; });
        } else {
          var center = eliteVec || baseVec;
          paramsList.forEach(function (p) {
            var v = center[p.name];
            if (Math.random() < mutRate || paramsList.length <= 2) {
              var span = (p.max - p.min) * mutStrength;
              var sign = (i % 2 === 0) ? 1 : -1;
              var delta = (Math.random() * 2 - 1) * span * 0.7 + sign * span * 0.15;
              v = clamp(v + delta, p.min, p.max);
            }
            vec[p.name] = p.isFloat ? Math.round(v * 100) / 100 : Math.round(v);
          });
        }
      }

      var agentSensors = i === 0
        ? cloneSensorSpecs(baseSensorsSpec)
        : (i === 1
          ? cloneSensorSpecs(eliteSensorsSpec)
          : (allowSensorPos ? mutateSensorSpecs(eliteSensorsSpec, mutRate, mutStrength) : cloneSensorSpecs(eliteSensorsSpec)));

      var agentDriveId = baseDriveId;
      if (i > 0) {
        if (i === 1 || !allowDrive) {
          agentDriveId = eliteDriveId;
        } else if (Math.random() < Math.max(mutRate, 0.35)) {
          agentDriveId = DRIVE_CHOICES[Math.floor(Math.random() * DRIVE_CHOICES.length)].id;
        } else {
          agentDriveId = eliteDriveId;
        }
      }

      // Todos largam exatamente da mesma pose (a do Robô 1 na arena): comparação justa.
      var pose = optsF.env
        ? poseDoEpisodio(optsF.env, optsF.episodio)
        : (poseFn ? poseFn(0, false) : poseDoEpisodio(null, optsF.episodio));

      agents.push(novoAgente({
        idx: i,
        isBestPrev: i === 1 && (Boolean(eliteVec) || Boolean(elitePool)),
        isHybrid: isHybridAgent,
        genome: genome,
        vec: vec,
        driveId: agentDriveId,
        sensors: agentSensors,
        baseSensorCount: baseSensorsSpec.length
      }, pose, preset, optsF.episodio, optsF.env));
    }
    return agents;
  }

  // Agente virtual "zerado" numa pose; ep define desvio de motor e semente do ruído.
  function novoAgente(c, pose, preset, ep, env) {
    var e = ep || EPISODIO_PADRAO;
    var agentWps = (env && env.infinito) ? null : getWaypointsForPreset(preset, pose, env && env.waypoints);
    var firstWpDist = (agentWps && agentWps[0]) ? Math.hypot(pose.x - agentWps[0][0], pose.y - agentWps[0][1]) : null;
    return {
      idx: c.idx,
      isBase: c.idx === 0,
      isBestPrev: Boolean(c.isBestPrev),
      isHybrid: Boolean(c.isHybrid),
      genome: c.genome || null,
      waypoints: agentWps,
      x: pose.x,
      y: pose.y,
      theta: pose.theta,
      startX: pose.x,
      startY: pose.y,
      maxProgressX: pose.x,
      reachedGoal: false,
      wpIdx: 0,
      maxWpReached: 0,
      laps: 0,
      completed: false,
      prevWpDist: firstWpDist,
      vec: c.vec || {},
      driveId: c.driveId,
      axleFwd: axleFwdForDrive(c.driveId),
      leftPower: 0,
      rightPower: 0,
      sensors: c.sensors || [],
      visitedCells: {},
      anchorX: pose.x,
      anchorY: pose.y,
      stuckTimer: 0,
      prevOnLine: isLinePreset(preset),
      prevInBorder: false,
      prevWallHit: false,
      errBorda: 0,
      errLinha: 0,
      errColisao: 0,
      errTravado: 0,
      errCodigo: 0,
      onLineTicks: 0,
      totalMoveDist: 0,
      score: 0,
      trail: [],
      delayRemainingMs: 0,
      delayResolve: null,
      loopRunning: false,
      aborted: false,
      program: null,
      serialSamples: [],
      baseSensorCount: c.baseSensorCount || 0,
      sensorCostApplied: false,
      prevOmega: 0,
      elapsedSec: 0,
      biasSign: e.bias,
      rand: criarRng(e.semente),
      inf: {},
      distInf: 0,
      morto: null
    };
  }

  // Mesmo candidato (código/genoma/sensores) num novo cenário, com placar zerado.
  function clonarParaEpisodio(a, pose, preset, ep, env) {
    var n = novoAgente({
      idx: a.idx,
      isBestPrev: a.isBestPrev,
      isHybrid: a.isHybrid,
      genome: a.genome ? Object.assign({}, a.genome) : null,
      vec: a.vec,
      driveId: a.driveId,
      sensors: (a.sensors || []).map(function (s) { return Object.assign({}, s); }),
      baseSensorCount: a.baseSensorCount
    }, pose, preset, ep, env);
    n._origem = a;
    n._codigo = a._codigo;
    return n;
  }

  function attachVirtualProgram(agent, compiled, env, speedPx, axleFwd) {
    var pinState = {};
    var afMotors = {};
    var exportedPins = {};
    var outputOrder = [];
    var clockMs = 0;
    var guardTicks = 0;

    function computeDrive() {
      var afList = Object.keys(afMotors).map(function (k) { return afMotors[k]; });
      if (afList.length > 0) {
        var sumL = 0, cntL = 0, sumR = 0, cntR = 0;
        afList.forEach(function (m) {
          var dir = m.mode === 1 ? 1 : (m.mode === 2 ? -1 : 0);
          var pwr = dir * (clamp(m.speed, 0, 255) / 255);
          if (m.ch === 1 || m.ch === 2 || /E|esq|left|FL|RL|FE|TE/i.test(m.name)) {
            sumL += pwr; cntL++;
          } else {
            sumR += pwr; cntR++;
          }
        });
        agent.leftPower = cntL ? clamp(sumL / cntL, -1, 1) : 0;
        agent.rightPower = cntR ? clamp(sumR / cntR, -1, 1) : 0;
        return;
      }
      var in1 = exportedPins.IN1 !== undefined ? exportedPins.IN1 : (exportedPins.M1A !== undefined ? exportedPins.M1A : (outputOrder[0] !== undefined ? outputOrder[0] : 5));
      var in2 = exportedPins.IN2 !== undefined ? exportedPins.IN2 : (exportedPins.M1B !== undefined ? exportedPins.M1B : (outputOrder[1] !== undefined ? outputOrder[1] : 6));
      var in3 = exportedPins.IN3 !== undefined ? exportedPins.IN3 : (exportedPins.M2A !== undefined ? exportedPins.M2A : (outputOrder[2] !== undefined ? outputOrder[2] : 9));
      var in4 = exportedPins.IN4 !== undefined ? exportedPins.IN4 : (exportedPins.M2B !== undefined ? exportedPins.M2B : (outputOrder[3] !== undefined ? outputOrder[3] : 10));
      var ena = exportedPins.ENA !== undefined ? (pinState[exportedPins.ENA] !== undefined ? pinState[exportedPins.ENA] : 255) / 255 : 1;
      var enb = exportedPins.ENB !== undefined ? (pinState[exportedPins.ENB] !== undefined ? pinState[exportedPins.ENB] : 255) / 255 : 1;
      var leftP = (((pinState[in1] || 0) - (pinState[in2] || 0)) / 255) * ena;
      var rightP = (((pinState[in3] || 0) - (pinState[in4] || 0)) / 255) * enb;
      if (exportedPins.IN5 !== undefined && exportedPins.IN6 !== undefined) {
        var enc = exportedPins.ENC !== undefined ? (pinState[exportedPins.ENC] !== undefined ? pinState[exportedPins.ENC] : 255) / 255 : 1;
        leftP = (leftP + (((pinState[exportedPins.IN5] || 0) - (pinState[exportedPins.IN6] || 0)) / 255) * enc) * 0.5;
      }
      if (exportedPins.IN7 !== undefined && exportedPins.IN8 !== undefined) {
        var end = exportedPins.END !== undefined ? (pinState[exportedPins.END] !== undefined ? pinState[exportedPins.END] : 255) / 255 : 1;
        rightP = (rightP + (((pinState[exportedPins.IN7] || 0) - (pinState[exportedPins.IN8] || 0)) / 255) * end) * 0.5;
      }
      agent.leftPower = clamp(leftP, -1, 1);
      agent.rightPower = clamp(rightP, -1, 1);
    }

    // Mesmo modelo de sensor da arena (limiares, ruído, para-choque em obstáculos).
    function readSensor(s) {
      return lerSensorKernel(agent, s, env);
    }

    function findPin(label) {
      if (!label) return null;
      for (var i = 0; i < agent.sensors.length; i++) {
        if (agent.sensors[i].pin === label) return agent.sensors[i];
      }
      return null;
    }

    var hw = {
      HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2,
      FORWARD: 1, BACKWARD: 2, BRAKE: 3, RELEASE: 4,
      A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21,
      LED_BUILTIN: 13, PI: Math.PI,
      createAFMotor: function (ch, name) {
        var mot = { ch: Number(ch) || 1, name: name || '', speed: 0, mode: 4 };
        afMotors[name || ('m' + ch)] = mot;
        return {
          setSpeed: function (v) { mot.speed = clamp(Number(v) || 0, 0, 255); computeDrive(); },
          run: function (md) { mot.mode = md; computeDrive(); }
        };
      },
      exportPins: function (o) {
        Object.keys(o).forEach(function (k) { if (o[k] !== undefined) exportedPins[k] = o[k]; });
        return exportedPins;
      },
      pinMode: function (pin, mode) { if (mode === 1 && outputOrder.indexOf(pin) === -1) outputOrder.push(pin); },
      digitalWrite: function (pin, val) { pinState[pin] = val ? 255 : 0; computeDrive(); },
      analogWrite: function (pin, val) { pinState[pin] = clamp(Number(val) || 0, 0, 255); computeDrive(); },
      analogRead: function (pin) {
        var lbl = normalizePinLabel(pin, true);
        var s = findPin(lbl);
        return s ? readSensor(s).analog : 1023;
      },
      digitalRead: function (pin) {
        var lbl = normalizePinLabel(pin, false);
        var s = findPin(lbl);
        return s ? readSensor(s).digital : (pinState[pin] ? 1 : 0);
      },
      pulseIn: function (pin) {
        var lbl = normalizePinLabel(pin, false);
        var s = findPin(lbl);
        var cm = s ? readSensor(s).cm : env.raycast(agent.x, agent.y, agent.theta, 165);
        return Math.round(cm * 58);
      },
      delay: function (ms) {
        if (agent.aborted) return Promise.reject(new Error('__ABORT__'));
        var waitMs = Math.max(0, Number(ms) || 0);
        if (agent._inSetup) {
          clockMs += Math.min(2000, waitMs);
          return Promise.resolve();
        }
        agent.delayRemainingMs = waitMs;
        if (agent.delayRemainingMs <= 0) return Promise.resolve();
        return new Promise(function (resolve) {
          agent.delayResolve = resolve;
        });
      },
      delayMicroseconds: function () { return Promise.resolve(); },
      guard: function () {
        if (agent.aborted) return Promise.reject(new Error('__ABORT__'));
        if (++guardTicks > 600) return Promise.reject(new Error('__LOOP_LIMIT__'));
        return Promise.resolve();
      },
      millis: function () { return clockMs; },
      micros: function () { return clockMs * 1000; },
      Serial: {
        begin: function () {},
        print: function (v) { if (agent.idx === 0 && agent.serialSamples.length < 6) agent.serialSamples.push(String(v)); },
        println: function (v) { if (agent.idx === 0 && agent.serialSamples.length < 6) agent.serialSamples.push(String(v === undefined ? '' : v)); }
      },
      tone: function () {},
      noTone: function () {},
      constrain: function (x, a, b) { return clamp(x, a, b); },
      map: function (x, i1, i2, o1, o2) { return i2 === i1 ? o1 : ((x - i1) * (o2 - o1)) / (i2 - i1) + o1; },
      abs: Math.abs, min: Math.min, max: Math.max,
      sq: function (x) { return x * x; }, sqrt: Math.sqrt, pow: Math.pow,
      sin: Math.sin, cos: Math.cos, tan: Math.tan,
      randomSeed: function () {},
      random: function (a, b) { return b === undefined ? Math.floor(Math.random() * (a || 1)) : Math.floor(a + Math.random() * (b - a)); }
    };

    agent._advanceClock = function (dtMs) { clockMs += dtMs; };
    agent._resetGuard = function () { guardTicks = 0; };
    agent._speedPx = speedPx;
    agent._axleFwd = axleFwd;

    try {
      agent.program = compiled.factory(hw);
      return true;
    } catch (err) {
      agent.errCodigo++;
      return false;
    }
  }

  function stepVirtualAgent(agent, dtSec, env, preset) {
    var rc = (env && env.rewardCfg) || DEFAULT_REWARD_CFG;
    var dtMs = dtSec * 1000;
    agent.elapsedSec = (agent.elapsedSec || 0) + dtSec;
    if (!agent.sensorCostApplied && agent.baseSensorCount !== undefined && agent.sensors && agent.sensors.length > agent.baseSensorCount && rc.penSensorExtra > 0) {
      agent.score -= (agent.sensors.length - agent.baseSensorCount) * rc.penSensorExtra;
      agent.sensorCostApplied = true;
    }
    if (agent._advanceClock) agent._advanceClock(dtMs);
    if (agent.isHybrid) stepHybridAgent(agent, dtSec, env, preset);

    var speedPx = agent._speedPx || 142;
    var axleFwd = agent._axleFwd !== undefined ? agent._axleFwd : -10;
    var biasFrac = ((rc.simBiasPct || 0) / 100) * 0.5 * (agent.biasSign || 1);
    var vL = agent.leftPower * speedPx * (1 + biasFrac);
    var vR = agent.rightPower * speedPx * (1 - biasFrac);
    var v = (vL + vR) * 0.5;
    var omega = (vL - vR) / WHEELBASE;
    if (env && env.infinito && env.infinito.efeitoPiso) {
      var efPiso = env.infinito.efeitoPiso(agent.x, agent.y);
      v *= efPiso.multVel;
      omega += efPiso.desvioOmega;
    }
    if (rc.penZigzag > 0 && agent.prevOmega !== undefined) {
      var dOm = Math.abs(omega - agent.prevOmega);
      if (dOm > 1.2) agent.score -= rc.penZigzag * 0.35;
    }
    agent.prevOmega = omega;

    var prevX = agent.x;
    var prevY = agent.y;
    var ax = agent.x + Math.cos(agent.theta) * axleFwd;
    var ay = agent.y + Math.sin(agent.theta) * axleFwd;
    var nextTheta = agent.theta + omega * dtSec;
    var nextAx = ax + Math.cos(agent.theta) * v * dtSec;
    var nextAy = ay + Math.sin(agent.theta) * v * dtSec;

    var lim = (env && env.limites) || { x0: 22, x1: ARENA_W - 22, y0: 22, y1: ARENA_H - 22 };
    var rawX = nextAx - Math.cos(nextTheta) * axleFwd;
    var rawY = nextAy - Math.sin(nextTheta) * axleFwd;
    var wallHit = rawX <= lim.x0 || rawX >= lim.x1 || rawY <= lim.y0 || rawY >= lim.y1;

    agent.theta = nextTheta;
    agent.x = clamp(rawX, lim.x0, lim.x1);
    agent.y = clamp(rawY, lim.y0, lim.y1);

    // Obstacle collision check (AABB círculo vs retângulo)
    var obsHit = false;
    var minObsDist = 999;
    var obsList = (env && env.obstaculosPerto) ? env.obstaculosPerto(agent.x) : (env && env.obstacles);
    if (obsList && obsList.length) {
      for (var oi = 0; oi < obsList.length; oi++) {
        var ob = obsList[oi];
        var minDist = 18;
        var halfW = ob.w * 0.5;
        var halfH = ob.h * 0.5;
        var cx = clamp(agent.x, ob.x - halfW, ob.x + halfW);
        var cy = clamp(agent.y, ob.y - halfH, ob.y + halfH);
        var dx = agent.x - cx;
        var dy = agent.y - cy;
        var dist = Math.hypot(dx, dy);
        if (dist < minObsDist) minObsDist = dist;
        if (dist < minDist) {
          obsHit = true;
          var nx = dist > 0.001 ? dx / dist : (agent.x >= ob.x ? 1 : -1);
          var ny = dist > 0.001 ? dy / dist : 0;
          var overlap = dist > 0.001 ? (minDist - dist) : minDist;
          agent.x = clamp(agent.x + nx * overlap, lim.x0, lim.x1);
          agent.y = clamp(agent.y + ny * overlap, lim.y0, lim.y1);
        }
      }
    }

    var moved = Math.hypot(agent.x - prevX, agent.y - prevY);
    agent.totalMoveDist += moved;

    if (agent.trail.length === 0 || Math.hypot(agent.x - agent.trail[agent.trail.length - 1].x, agent.y - agent.trail[agent.trail.length - 1].y) > 5) {
      agent.trail.push({ x: agent.x, y: agent.y });
      if (agent.trail.length > 110) agent.trail.shift();
    }

    if (wallHit || obsHit) {
      if (!agent.prevWallHit) agent.errColisao++;
      agent.prevWallHit = true;
    } else {
      agent.prevWallHit = false;
    }

    // Stuck / oscillation window check (1.6s)
    agent.stuckTimer += dtSec;
    if (agent.stuckTimer >= 1.6) {
      if (Math.hypot(agent.x - agent.anchorX, agent.y - agent.anchorY) < 9) {
        agent.errTravado++;
      }
      agent.anchorX = agent.x;
      agent.anchorY = agent.y;
      agent.stuckTimer = 0;
    }

    var advMult = rc.rewAvanco > 0 ? rc.rewAvanco : 1.0;

    if (env && env.infinito && global.RoboStormPista && global.RoboStormPista.regra) {
      var rInf = global.RoboStormPista.regra(env.infinito, agent.inf || (agent.inf = {}), agent.x, agent.y, dtSec, wallHit || obsHit);
      agent.score += rInf.ganho * advMult;
      agent.distInf = agent.inf.dist || 0;
      if (rInf.morte) {
        agent.morto = rInf.morte;
        agent.aborted = true;
        if (rInf.morte === 'bateu') agent.errColisao++;
        else if (rInf.morte === 'saiu da linha') agent.errLinha++;
        else if (rInf.morte === 'saiu da pista') agent.errBorda++;
        else if (rInf.morte === 'parou') agent.errTravado++;
      }
      return;
    }

    var lum = env.sampleFloor(agent.x, agent.y);
    var cellKey = Math.floor(agent.x / 28) + ':' + Math.floor(agent.y / 28);
    var newCell = !agent.visitedCells[cellKey];
    if (newCell) agent.visitedCells[cellKey] = true;

    if (isLinePreset(preset)) {
      var onTrack = lum < 0.42;
      if (onTrack) {
        agent.onLineTicks++;
        agent.score += (1.2 + moved * 0.22 + (newCell ? 3.5 : 0)) * advMult;
      } else {
        if (agent.prevOnLine) agent.errLinha++;
        if (!agent._evadeStep) agent.score -= rc.penLinha;
      }
      agent.prevOnLine = onTrack;
      if (wallHit || obsHit) agent.score -= rc.penColisao * 0.75;
    } else if (preset === 'sumo') {
      var distCenter = Math.hypot(agent.x - ARENA_W / 2, agent.y - ARENA_H / 2);
      var outBorder = distCenter > 224;
      if (outBorder) {
        if (!agent.prevInBorder) agent.errBorda++;
        agent.score -= rc.penBorda * 1.1;
      } else {
        agent.score += (1.6 + Math.max(0, 1 - distCenter / 224) * 0.8 + moved * 0.08 + (obsHit ? 2.2 : 0)) * advMult;
      }
      agent.prevInBorder = outBorder;
    } else if (isObstaclePreset(preset)) {
      var inWhiteObs = lum > 0.72 || agent.x < 36 || agent.x > ARENA_W - 36 || agent.y < 36 || agent.y > ARENA_H - 36;
      if (inWhiteObs) {
        if (!agent.prevInBorder) agent.errBorda++;
        agent.score -= rc.penBorda;
      } else {
        agent.score += (0.3 + (v > 10 ? (moved * 0.2 + (newCell ? 3.5 : 0)) : 0.05)) * advMult;
        if (v < -5) agent.score -= rc.penRe;
        if (rc.rewMargem > 0 && minObsDist > 26 && minObsDist < 95 && !wallHit && !obsHit && moved > 0.2) {
          agent.score += rc.rewMargem * 0.4;
        }
      }
      if (agent.x > agent.maxProgressX) {
        agent.score += (agent.x - agent.maxProgressX) * (preset === 'labirinto' ? 1.2 : 1.0) * advMult;
        agent.maxProgressX = agent.x;
      }
      var meta = (env && env.goal) || { x0: 735, x1: 845, y0: 455, y1: 537 };
      if (preset === 'labirinto' && !agent.reachedGoal && agent.x >= meta.x0 && agent.x <= meta.x1 && agent.y >= meta.y0 && agent.y <= meta.y1) {
        agent.reachedGoal = true;
        var speedGoalBonus = (!agent.completed && rc.rewRapidez > 0) ? rc.rewRapidez * Math.max(0.1, 1 - agent.elapsedSec / 28) : 0;
        agent.completed = true;
        agent.score += Math.max(100, rc.rewCompleta * 0.92) + speedGoalBonus;
      }
      agent.prevInBorder = inWhiteObs;
      if (wallHit || obsHit) agent.score -= rc.penColisao;
      if (agent.errTravado > 0 && agent.stuckTimer === 0) agent.score -= rc.penTravado * 0.67;
    } else {
      // Futebol / Desvio de branco
      var inWhite = lum > 0.72 || agent.x < 38 || agent.x > ARENA_W - 38 || agent.y < 38 || agent.y > ARENA_H - 38;
      if (inWhite) {
        if (!agent.prevInBorder) agent.errBorda++;
        agent.score -= rc.penBorda;
      } else {
        var forwardBonus = v > 10 ? (moved * 0.3 + (newCell ? 5.2 : 0)) : 0.1;
        agent.score += (0.4 + forwardBonus) * advMult;
      }
      agent.prevInBorder = inWhite;
      if (wallHit) agent.score -= rc.penColisao * 0.5;
    }

    // Fitness shaping por waypoints sequenciais
    var wps = agent.waypoints || getWaypointsForPreset(preset);
    if (wps && wps.length) {
      var curWp = wps[agent.wpIdx % wps.length];
      var dWp = Math.hypot(agent.x - curWp[0], agent.y - curWp[1]);
      if (agent.prevWpDist !== null && dWp < agent.prevWpDist) {
        agent.score += (agent.prevWpDist - dWp) * 0.55 * advMult;
      }
      var captureRadius = isLinePreset(preset) ? 46 : 56;
      var lineOk = !isLinePreset(preset) || lum < 0.42 || dWp <= 34;
      var canAdvanceWp = (!agent.completed || /^segue-linha/.test(preset));
      if (canAdvanceWp && dWp <= captureRadius && lineOk) {
        agent.wpIdx++;
        if (agent.wpIdx > agent.maxWpReached) agent.maxWpReached = agent.wpIdx;
        agent.score += rc.rewCheckpoint;
        if (agent.wpIdx >= wps.length) {
          var firstComp = !agent.completed;
          agent.completed = true;
          var fastBonus = (firstComp && rc.rewRapidez > 0) ? rc.rewRapidez * Math.max(0.1, 1 - agent.elapsedSec / 28) : 0;
          agent.score += rc.rewCompleta + fastBonus;
          if (/^segue-linha/.test(preset)) {
            agent.laps++;
            agent.wpIdx = 0;
          } else {
            agent.wpIdx = wps.length - 1;
          }
        }
      }
      var nextWp = wps[agent.wpIdx % wps.length];
      agent.prevWpDist = Math.hypot(agent.x - nextWp[0], agent.y - nextWp[1]);
    }

    // Penalidades leves por erro discreto
    if (agent.errTravado > 0 && agent.stuckTimer === 0) agent.score -= rc.penTravado;
  }

  // ==================== 2b. PASSO DO KERNEL (compartilhado: treino, enxame ao vivo, avaliação do LLM) ====================

  function agenteOcupado(a) {
    return Boolean(a.program) && !a.isHybrid && !a.aborted && a.loopRunning && !a.delayResolve;
  }

  // Deixa cada loop() correr até parar num delay() (ou terminar) antes do próximo passo de física,
  // como acontece na arena. Teto de segurança para laços de espera ativa.
  async function drenarProgramas(agents) {
    for (var n = 0; n < 400; n++) {
      var algum = false;
      for (var i = 0; i < agents.length; i++) {
        if (agenteOcupado(agents[i])) { algum = true; break; }
      }
      if (!algum) return;
      await Promise.resolve();
    }
  }

  function iniciarLoop(a) {
    a.loopRunning = true;
    a.program.loop().then(
      function () { a.loopRunning = false; },
      function (err) {
        if (!err || err.message !== '__ABORT__') a.errCodigo++;
        a.loopRunning = false;
      }
    );
  }

  async function passoKernel(agents, dtSec, env, preset) {
    for (var j = 0; j < agents.length; j++) {
      var a = agents[j];
      if ((!a.program && !a.isHybrid) || a.aborted) continue;
      if (a._resetGuard) a._resetGuard();
      stepVirtualAgent(a, dtSec, env, preset);
      if (a.isHybrid) continue;
      if (a.delayResolve) {
        a.delayRemainingMs -= dtSec * 1000;
        if (a.delayRemainingMs <= 0) {
          var resFn = a.delayResolve;
          a.delayResolve = null;
          resFn();
        }
      } else if (!a.loopRunning) {
        iniciarLoop(a);
      }
    }
    await drenarProgramas(agents);
  }

  // Compila (com cache) e roda o setup() de cada agente não híbrido.
  // ctx: { codigoDe(a) -> string, compilado0?, cache, env, speedPx, axleFwd }
  async function prepararAgentes(lote, ctx) {
    for (var i = 0; i < lote.length; i++) {
      var ag = lote[i];
      var agAxle = (ag.axleFwd !== undefined) ? ag.axleFwd : ctx.axleFwd;
      if (ag.isHybrid) {
        ag._speedPx = ctx.speedPx;
        ag._axleFwd = agAxle;
        continue;
      }
      var codeStr = ctx.codigoDe(ag);
      var comp = ctx.cache[codeStr] || global.RoboStormTranspiler.transpileArduino(codeStr);
      ctx.cache[codeStr] = comp;
      if (!comp.ok) {
        ag.errCodigo++;
        continue;
      }
      if (attachVirtualProgram(ag, comp, ctx.env, ctx.speedPx, agAxle)) {
        ag._inSetup = true;
        try { await ag.program.setup(); } catch (e) { ag.errCodigo++; } finally { ag._inSetup = false; }
      }
    }
  }

  async function simularEpisodio(lote, ticks, dtSec, env, preset) {
    for (var t = 0; t < ticks; t++) {
      await passoKernel(lote, dtSec, env, preset);
      if (lote.every(function (a) { return a.aborted; })) break;
      if (t > 0 && t % 120 === 0) await new Promise(function (r) { setTimeout(r, 0); });
    }
    lote.forEach(function (a) { a.aborted = true; });
  }

  var CAMPOS_ERRO = ['errBorda', 'errLinha', 'errColisao', 'errTravado', 'errCodigo'];

  // Roda os cenários extras (eps) para os mesmos candidatos e grava a MÉDIA no agente original.
  async function episodiosExtras(agents, eps, ctx, ticks, dtSec, preset, aoCenario) {
    if (!eps.length) return;
    var somas = agents.map(function (a) {
      var o = { score: a.score, completos: a.completed ? 1 : 0 };
      CAMPOS_ERRO.forEach(function (k) { o[k] = a[k] || 0; });
      return o;
    });
    for (var e = 0; e < eps.length; e++) {
      if (aoCenario) aoCenario(e, eps[e]);
      var envE = envDoEpisodio(ctx.envBase || ctx.env, eps[e]);
      var ctxE = Object.assign({}, ctx, { env: envE });
      var pose = poseDoEpisodio(envE, eps[e]);
      var lote = agents.map(function (a) { return clonarParaEpisodio(a, pose, preset, eps[e], envE); });
      await prepararAgentes(lote, ctxE);
      await simularEpisodio(lote, ticks, dtSec, envE, preset);
      lote.forEach(function (c, i) {
        somas[i].score += c.score;
        if (c.completed) somas[i].completos++;
        CAMPOS_ERRO.forEach(function (k) { somas[i][k] += c[k] || 0; });
      });
    }
    var n = eps.length + 1;
    agents.forEach(function (a, i) {
      a.scoreEpisodio1 = a.score;
      a.score = somas[i].score / n;
      CAMPOS_ERRO.forEach(function (k) { a[k] = Math.round(somas[i][k] / n); });
      a.cenarios = n;
      a.cenariosCompletos = somas[i].completos;
    });
  }

  async function runGenerationHeadless(baseCode, paramsList, baseVec, eliteVec, opts) {
    var popCount = opts.popCount || 24;
    var mutRate = opts.mutRate || 0.28;
    var mutStrength = opts.mutStrength || 0.35;
    var preset = opts.preset || 'futebol';
    var hwCfg = opts.hwCfg || {};
    var env = opts.env;
    var speedPx = opts.speedPx || 142;
    var axleFwd = opts.axleFwd || -10;
    var hybridMode = Boolean(opts.hybridMode);
    var totalTicks = opts.ticks || (hybridMode ? 700 : 210);
    var dtSec = 0.04;
    var evolveSource = opts.evolveCode || baseCode;

    var baseCompile = global.RoboStormTranspiler.transpileArduino(baseCode);
    if (!baseCompile.ok && !hybridMode) {
      return {
        ok: false,
        error: baseCompile.error,
        baseScore: 0,
        bestScore: 0,
        bestVec: baseVec,
        bestCode: baseCode,
        causas: { base: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 1 }, ia: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 1 } }
      };
    }

    var eps = opts.episodios || episodiosPara(env.rewardCfg, false, env);
    var env0 = envDoEpisodio(env, eps[0]);
    var agents = buildVirtualAgents(baseCompile, popCount, paramsList, baseVec, eliteVec, mutRate, mutStrength, hwCfg, preset, env0.initialPose, {
      freedom: opts.freedom,
      hybridMode: hybridMode,
      elitePool: opts.elitePool,
      eliteSensors: opts.eliteSensors,
      eliteDriveId: opts.eliteDriveId,
      env: env0,
      episodio: eps[0]
    });
    var compiledCache = {};
    if (baseCompile.ok) compiledCache[baseCode] = baseCompile;
    var ctx = {
      codigoDe: function (ag) { return ag.idx === 0 ? baseCode : applyParamsToCode(evolveSource, paramsList, ag.vec, ''); },
      cache: compiledCache,
      env: env0,
      envBase: env,
      speedPx: speedPx,
      axleFwd: axleFwd
    };

    await prepararAgentes(agents, ctx);
    await simularEpisodio(agents, totalTicks, dtSec, env0, preset);
    await episodiosExtras(agents, eps.slice(1), ctx, totalTicks, dtSec, preset);

    var baseAg = agents[0];
    var bestAg = agents[0];
    for (var k = 1; k < agents.length; k++) {
      if (agents[k].score > bestAg.score) bestAg = agents[k];
    }

    var sortedGenomes = agents
      .filter(function (a) { return a.isHybrid && a.genome; })
      .sort(function (a, b) { return b.score - a.score; });
    var elitePool = sortedGenomes.slice(0, 2).map(function (a) { return Object.assign({}, a.genome); });
    if (!elitePool.length && opts.elitePool && opts.elitePool.length) {
      elitePool = opts.elitePool.map(function (g) { return Object.assign({}, g); });
    }

    var bestCodeOut = baseCode;
    if (bestAg.isHybrid && bestAg.genome) {
      var candCode = compileHybridPolicyToArduino(
        bestAg.genome,
        evolveSource,
        preset,
        bestAg.sensors,
        'IA RoboStorm (' + preset + ') · Score ' + Math.round(bestAg.score) + ' pts',
        env
      );
      var chk = global.RoboStormTranspiler.transpileArduino(candCode);
      if (chk.ok) bestCodeOut = candCode;
    }

    var wpsTotal = ((bestAg && bestAg.waypoints) || getWaypointsForPreset(preset) || []).length;

    return {
      ok: true,
      agents: agents,
      baseAgent: baseAg,
      bestAgent: bestAg,
      eliteAgent: agents.filter(function (a) { return a.isBestPrev; })[0] || null,
      pistaAleatoria: Boolean(env.aleatoria),
      baseScore: Math.round(baseAg.score),
      bestScore: Math.round(bestAg.score),
      bestVec: bestAg.vec,
      bestGenome: bestAg.genome ? Object.assign({}, bestAg.genome) : null,
      elitePool: elitePool,
      bestCode: bestCodeOut,
      bestSensors: bestAg.sensors,
      bestDriveId: bestAg.driveId,
      completed: Boolean(bestAg.completed),
      maxWpReached: bestAg.maxWpReached || 0,
      wpTotal: wpsTotal,
      cenarios: eps.length,
      causas: {
        base: {
          borda: baseAg.errBorda,
          linha: baseAg.errLinha,
          colisao: baseAg.errColisao,
          travado: baseAg.errTravado,
          codigo: baseAg.errCodigo
        },
        ia: {
          borda: bestAg.errBorda,
          linha: bestAg.errLinha,
          colisao: bestAg.errColisao,
          travado: bestAg.errTravado,
          codigo: bestAg.errCodigo
        }
      }
    };
  }

  // ==================== 3. INTEGRAÇÃO MULTI-PROVEDOR (DEEPSEEK / GEMINI / OPENAI / OPENROUTER) ====================

  function cleanApiKey(rawKey) {
    return String(rawKey || '')
      .trim()
      .replace(/^(?:api\s*:\s*|bearer\s+)/i, '')
      .trim();
  }

  function detectProviderAndModel(rawKey, selectedModel) {
    var key = cleanApiKey(rawKey);
    var sel = String(selectedModel || 'auto').trim();

    if (/^AIza[0-9A-Za-z_-]{15,}$/.test(key)) {
      return {
        cleanKey: key,
        provider: 'gemini',
        label: 'Gemini',
        model: /^gemini-/i.test(sel) ? sel : 'gemini-2.5-flash'
      };
    }

    if (/^sk-or-/i.test(key)) {
      var orModel = (sel && sel !== 'auto' && !/^(gemini-|deepseek-|gpt-)/i.test(sel))
        ? sel
        : (/^gemini-/i.test(sel) ? 'google/' + sel : (/^deepseek-/i.test(sel) ? 'deepseek/' + sel : 'deepseek/deepseek-chat'));
      return {
        cleanKey: key,
        provider: 'openrouter',
        label: 'OpenRouter',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        model: orModel
      };
    }

    if (/^sk-[0-9a-f]{32}$/i.test(key) || (key && !/^AIza/i.test(key) && /^deepseek-/i.test(sel))) {
      return {
        cleanKey: key,
        provider: 'deepseek',
        label: 'DeepSeek',
        endpoint: 'https://api.deepseek.com/chat/completions',
        model: /^deepseek-/i.test(sel) ? sel : 'deepseek-chat'
      };
    }

    if (/^sk-/i.test(key)) {
      return {
        cleanKey: key,
        provider: 'openai',
        label: 'OpenAI',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        model: /^gpt-/i.test(sel) ? sel : 'gpt-4o-mini'
      };
    }

    if (/^deepseek-/i.test(sel)) {
      return {
        cleanKey: key,
        provider: 'deepseek',
        label: 'DeepSeek',
        endpoint: 'https://api.deepseek.com/chat/completions',
        model: sel
      };
    }
    if (/^gpt-/i.test(sel)) {
      return {
        cleanKey: key,
        provider: 'openai',
        label: 'OpenAI',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        model: sel
      };
    }
    return {
      cleanKey: key,
      provider: 'gemini',
      label: 'Gemini',
      model: /^gemini-/i.test(sel) ? sel : 'gemini-2.5-flash'
    };
  }

  function buildGeminiPrompt(ctxInfo) {
    var hw = ctxInfo.hwCfg || {};
    var fr = ctxInfo.freedom || { params: true, logic: true, sensorPos: false, addSensors: false, drive: false };
    var sensorDesc = (hw.sensors || []).map(function (s) {
      return s.pin + ' (' + s.typeId + ', modo ' + s.mode + ', fwd:' + Math.round(s.fwd || 20) + ', lat:' + Math.round(s.lat || 0) + ')';
    }).join(', ') || 'nenhum sensor explícito';

    var err = ctxInfo.causas || {};
    var errLines = [
      '- Borda branca / saída do ringue: ' + (err.borda || 0) + 'x',
      '- Perda da faixa preta: ' + (err.linha || 0) + 'x',
      '- Colisão com parede/obstáculo: ' + (err.colisao || 0) + 'x',
      '- Travamento / giro parado: ' + (err.travado || 0) + 'x',
      '- Erro de compilação/execução: ' + (err.codigo || 0) + 'x'
    ].join('\n');

    var permLines = [
      '- Parâmetros numéricos (velocidade, limite, kp, delays): ' + (fr.params !== false ? 'PERMITIDO ajustar.' : 'PROIBIDO alterar valores existentes.'),
      '- Lógica e estrutura do código (.ino): ' + (fr.logic !== false ? 'PERMITIDO reescrever if/else, PID, millis(), memória de curva.' : 'PROIBIDO alterar a estrutura if/else; mantenha a lógica atual.'),
      '- Posicionamento de sensores no chassi: ' + (fr.sensorPos ? 'PERMITIDO sugerir novo layout no campo JSON opcional "layout_sensores": "linha" | "v" | "perimetro".' : 'Mantenha o arranjo atual.'),
      '- Adicionar novos sensores no código: ' + (fr.addSensors ? 'PERMITIDO adicionar sensores se necessário (ex.: HC-SR04 TRIG=11/ECHO=12 com pulseIn, mais IR A3..A7 ou bumper INPUT_PULLUP em D2/D3). O simulador sincroniza os pinos automaticamente.' : 'PROIBIDO adicionar novos pinos/sensores fora dos ativos abaixo.'),
      '- Trocar rodas / tração: ' + (fr.drive ? 'PERMITIDO sugerir no campo JSON opcional "tracao_id": "2wd-traseira" | "2wd-dianteira" | "4wd".' : 'Mantenha a tração atual.')
    ].join('\n');

    var jsonKeys = ['"diagnostico":"1-2 frases explicando a causa raiz dos erros detectados"', '"melhorias":["melhoria 1","melhoria 2"]', '"codigo_ino":"codigo Arduino completo e compilavel"'];
    if (fr.drive) jsonKeys.push('"tracao_id":"opcional: 2wd-traseira | 2wd-dianteira | 4wd"');
    if (fr.sensorPos) jsonKeys.push('"layout_sensores":"opcional: linha | v | perimetro"');

    var arenaGoalMap = {
      labirinto: 'Contornar as 3 paredes do labirinto (evitando colisões e travamentos) para avançar até a zona verde no canto inferior direito.',
      slalom: 'Desviar dos cones laranjas avançando para a direita pelo campo escuro sem tocar a borda branca.',
      sumo: 'Permanecer dentro do círculo preto (r=224), desviar da borda branca e empurrar o rival detectado pelo ultrassom.',
      futebol: 'Explorar o campo preto rapidamente evitando sair pela borda branca.',
      resgate: 'Seguir a linha preta estreita (10px) desviando dos blocos no caminho.'
    };
    var arenaGoalDesc = arenaGoalMap[ctxInfo.preset] || (isLinePreset(ctxInfo.preset) ? 'Seguir a faixa preta estreita (10px) sobre piso branco mesmo em curvas fechadas/gaps.' : 'Maximizar navegação sem erros.');

    return [
      'Você é engenheiro especialista em robótica competitiva Arduino (RoboStorm).',
      'Analise o código atual, o hardware e os erros medidos na arena "' + ctxInfo.preset + '" e gere uma versão APERFEIÇOADA do código .ino respeitando rigorosamente as permissões abaixo.',
      'OBJETIVO DA ARENA "' + ctxInfo.preset + '": ' + arenaGoalDesc,
      ctxInfo.infinito
        ? 'PISTA INFINITA: a pista avança indefinidamente com dificuldade crescente; a nota é a distância percorrida antes de sair da faixa, bater ou parar.'
        : (ctxInfo.pistaAleatoria
          ? 'PISTA ALEATÓRIA: o código será avaliado em pistas sorteadas que ele nunca viu (curvas, falhas, obstáculos, paredes e largada mudam). Reaja aos sensores; NÃO dependa de coordenadas, tempos decorados ou sequência fixa de manobras.'
          : ''),
      '',
      'PERMISSÕES DO USUÁRIO (GRAUS DE LIBERDADE):',
      permLines,
      '',
      'REGRAS DO SIMULADOR ROBOSTORM (muito importante para compilar no simulador e no Arduino real):',
      '- POLARIDADE IR EXATA: piso BRANCO retorna analogRead ≈ 130 (< 500, digital 0); faixa/piso PRETO retorna analogRead ≈ 850 (> 500, digital 1). Nunca inverta!',
      '- DIREÇÃO DIFERENCIAL DOS MOTORES: vE > vD gira o robô para a DIREITA; vD > vE gira para a ESQUERDA; vE == vD > 0 anda para FRENTE.',
      '- ULTRASSOM HC-SR04: distância em cm é `pulseIn(ECHO, HIGH) / 58` (após pulso em TRIG).',
      (!arenaHasObstacles(ctxInfo.preset)
        ? '- ATENÇÃO ARENA SEM PAREDES: NÃO adicione nem leia sensores ultrassônicos (HC-SR04/pulseIn) nesta prova; use apenas os sensores IR de linha/borda.'
        : '- DESVIO CONTÍNUO COM PAREDES: evite dar ré por padrão; use sensores angulados (ex.: -38°/0°/+38°) para esterçar em frente pelo lado mais aberto.'),
      '- Se o código usa AFMotor, mantenha `#include <AFMotor.h>` e `AF_DCMotor`. Se usa Ponte H L298N (`IN1..IN4`), mantenha os pinos digitais/PWM.',
      '- Funções suportadas: setup(), loop(), pinMode, digitalWrite, analogWrite, analogRead, digitalRead, pulseIn, delay, millis, constrain, map, abs, min, max, Serial.print/println, tone.',
      '- Evite delay() dentro de setup() e mantenha o código .ino curto e direto (máximo ~70 linhas, sem comentários longos) para caber no JSON sem truncar.',
      '- Pinos ativos neste robô: ' + sensorDesc + '. Tração: ' + (hw.driveId || '2wd-traseira') + '.',
      ctxInfo.compileError ? ('\nERRO DE COMPILAÇÃO/EXECUÇÃO ATUAL:\n' + ctxInfo.compileError) : '',
      '\nDIAGNÓSTICO NA ARENA (Base Score: ' + ctxInfo.baseScore + ' pts | Melhor IA Evolutiva: ' + ctxInfo.bestScore + ' pts):',
      errLines,
      ctxInfo.serialSample && ctxInfo.serialSample.length ? ('\nAmostra Serial:\n' + ctxInfo.serialSample.join(' | ')) : '',
      ctxInfo.rewardSummary ? ('\n' + ctxInfo.rewardSummary) : '',
      ctxInfo.extraGoal ? ('\nOBJETIVO EXTRA PEDIDO PELO USUÁRIO:\n' + ctxInfo.extraGoal) : '',
      '',
      'Responda EXCLUSIVAMENTE em JSON válido com estas chaves:',
      '{' + jsonKeys.join(',') + '}',
      '',
      'CÓDIGO ATUAL (.ino):',
      '```cpp',
      ctxInfo.code,
      '```'
    ].join('\n');
  }

  function extractJsonFromGeminiText(rawText) {
    var txt = String(rawText || '').trim();
    var fence = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) txt = fence[1].trim();
    var first = txt.indexOf('{');
    var last = txt.lastIndexOf('}');
    if (first !== -1 && last > first) txt = txt.slice(first, last + 1);
    return JSON.parse(txt);
  }

  async function fetchWithTimeout(fn, url, fetchOpts, label, timeoutMs, externalSignal) {
    var ms = timeoutMs || 45000;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timedOut = false;
    var cancelledByUser = false;
    var timerId = null;

    if (externalSignal && externalSignal.aborted) {
      throw new Error('Consulta cancelada pelo usuário.');
    }

    function onExternalAbort() {
      cancelledByUser = true;
      if (controller) controller.abort();
    }

    if (externalSignal && controller && externalSignal.addEventListener) {
      externalSignal.addEventListener('abort', onExternalAbort);
    }

    if (controller) {
      timerId = setTimeout(function () {
        timedOut = true;
        controller.abort();
      }, ms);
    }

    var reqOpts = Object.assign({}, fetchOpts || {});
    if (controller) reqOpts.signal = controller.signal;

    try {
      return await fn(url, reqOpts);
    } catch (err) {
      if (cancelledByUser || (externalSignal && externalSignal.aborted)) {
        throw new Error('Consulta cancelada pelo usuário.');
      }
      if (timedOut || (err && err.name === 'AbortError')) {
        var sec = Math.max(1, Math.round(ms / 1000));
        throw new Error('Tempo esgotado (' + sec + 's) aguardando ' + label + ' API. Tente novamente.');
      }
      throw new Error('Sem conexão de rede para acessar ' + label + ' API. Verifique a internet ou use "+1 Ger" / "⚡ Turbo +5" offline.');
    } finally {
      if (timerId) clearTimeout(timerId);
      if (externalSignal && controller && externalSignal.removeEventListener) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async function requestGeminiRefine(apiKey, model, promptText, fetchImpl, reqCfg) {
    var fn = fetchImpl || global.fetch;
    if (!fn) throw new Error('fetch indisponível neste ambiente.');
    var cfg = reqCfg || {};
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    var resp = await fetchWithTimeout(fn, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json'
        }
      })
    }, 'Gemini', cfg.timeoutMs, cfg.signal);

    var data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      var apiMsg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + resp.status);
      throw new Error('Gemini API erro: ' + apiMsg);
    }

    var textOut = data && data.candidates && data.candidates[0] &&
      data.candidates[0].content && data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('');
    if (!textOut) throw new Error('Resposta vazia da Gemini API.');
    return extractJsonFromGeminiText(textOut);
  }

  async function requestOpenAICompatRefine(info, promptText, fetchImpl, reqCfg) {
    var fn = fetchImpl || global.fetch;
    if (!fn) throw new Error('fetch indisponível neste ambiente.');
    var cfg = reqCfg || {};

    var bodyObj = {
      model: info.model,
      messages: [
        {
          role: 'system',
          content: 'Você é um engenheiro especialista em robótica competitiva Arduino (RoboStorm). Responda exclusivamente em JSON válido.'
        },
        {
          role: 'user',
          content: promptText
        }
      ]
    };
    if (info.model !== 'deepseek-reasoner') {
      bodyObj.temperature = 0.25;
      bodyObj.max_tokens = 4096;
      bodyObj.response_format = { type: 'json_object' };
    }

    var resp = await fetchWithTimeout(fn, info.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + info.cleanKey
      },
      body: JSON.stringify(bodyObj)
    }, info.label, cfg.timeoutMs, cfg.signal);

    var data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      var apiMsg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + resp.status);
      throw new Error(info.label + ' API erro: ' + apiMsg);
    }

    var choice0 = data && data.choices && data.choices[0];
    if (choice0 && choice0.finish_reason === 'length') {
      throw new Error('Resposta da ' + info.label + ' cortada por tamanho. Tente novamente ou peça um código mais curto.');
    }
    var choiceMsg = choice0 && choice0.message;
    var textOut = choiceMsg && choiceMsg.content ? String(choiceMsg.content) : '';
    if (!textOut) throw new Error('Resposta vazia da ' + info.label + ' API.');
    return extractJsonFromGeminiText(textOut);
  }

  async function requestLlmRefine(apiKey, selectedModel, promptText, fetchImpl, reqCfg) {
    var info = detectProviderAndModel(apiKey, selectedModel);
    var parsed = info.provider === 'gemini'
      ? await requestGeminiRefine(info.cleanKey, info.model, promptText, fetchImpl, reqCfg)
      : await requestOpenAICompatRefine(info, promptText, fetchImpl, reqCfg);
    return { info: info, parsed: parsed };
  }

  async function refineCodeWithGemini(opts) {
    var cfg = opts || {};
    var cleanedKey = cleanApiKey(cfg.apiKey);
    if (!cleanedKey) throw new Error('Informe sua chave API (DeepSeek, Gemini ou OpenAI) primeiro.');
    var selectedModel = cfg.model || 'auto';
    var info = detectProviderAndModel(cleanedKey, selectedModel);
    var reqCfg = { timeoutMs: cfg.timeoutMs || 45000, signal: cfg.signal };

    if (typeof cfg.onProgress === 'function') {
      cfg.onProgress('Consultando ' + info.label + ' (' + info.model + ')...');
    }

    var prompt = buildGeminiPrompt(cfg);
    var firstCall = await requestLlmRefine(cleanedKey, selectedModel, prompt, cfg.fetchFn, reqCfg);
    info = firstCall.info;
    var parsed = firstCall.parsed;
    if (!parsed || !parsed.codigo_ino) {
      throw new Error(info.label + ' não retornou o campo "codigo_ino".');
    }

    var check = global.RoboStormTranspiler.transpileArduino(parsed.codigo_ino);
    if (!check.ok) {
      if (typeof cfg.onProgress === 'function') {
        cfg.onProgress('Corrigindo sintaxe com ' + info.label + '...');
      }
      var repairPrompt = [
        'O código .ino gerado apresentou o seguinte erro de sintaxe no simulador RoboStorm:',
        check.error,
        'Corrija mantendo o mesmo objetivo e retorne JSON {"diagnostico":"...","melhorias":["..."],"codigo_ino":"..."}.',
        '',
        parsed.codigo_ino
      ].join('\n');
      var secondCall = await requestLlmRefine(cleanedKey, selectedModel, repairPrompt, cfg.fetchFn, reqCfg);
      if (secondCall && secondCall.parsed && secondCall.parsed.codigo_ino) {
        var check2 = global.RoboStormTranspiler.transpileArduino(secondCall.parsed.codigo_ino);
        if (check2.ok) parsed = secondCall.parsed;
      }
    }
    parsed._providerLabel = info.label;
    parsed._modelUsed = info.model;
    return parsed;
  }

  // ==================== 4. CONTROLADOR DE UI + COMPETIÇÃO R1 VS R2 ====================

  var TIPS = {
    def: { t: 'Guia rápido do Treino IA', b: 'Escolha o robô alvo, marque no checklist o que o treino pode alterar e rode +1 Ger, Turbo +5, Enxame ou IA via API!' },
    target: { t: 'Robô Alvo do Treinamento', b: 'Define antes de treinar quem recebe o código otimizado: Robô 2 (laranja, ideal para competir contra seu Robô 1) ou Robô 1 (principal).' },
    freedom: { t: 'Checklist de Graus de Liberdade', b: 'Escolha exatamente o que o treino pode alterar: parâmetros numéricos, lógica .ino, posição dos sensores no chassi, adição de sensores novos (API) ou troca de rodas/tração.' },
    live: { t: 'Enxame Contínuo na Arena', b: 'Simula dezenas de variantes ao vivo na arena até você pausar. Ciano = líder IA; laranja = seu código base; verde = enxame.' },
    gen1: { t: '+1 Geração em Enxame', b: 'Anima 1 geração inteira de enxame na tela, mede os erros na arena e aplica a melhoria no robô selecionado.' },
    turbo5: { t: 'Turbo +5 Gerações em Enxame', b: 'Passa 5 gerações rápidas em enxame diretamente na tela, evoluindo velocidades, tempos e limites para o robô alvo.' },
    reset: { t: 'Reiniciar Treino', b: 'Zera o histórico, a geração e o melhor cérebro desta sessão mantendo o código base original.' },
    api: { t: 'IA via API (DeepSeek / Gemini / OpenAI)', b: 'Sua chave fica salva apenas no navegador (localStorage), detecta o provedor automaticamente e envia código + erros para aplicar no robô alvo.' },
    loadR2: { t: 'Aplicar IA no Robô Alvo', b: 'Aplica imediatamente o melhor código gerado pela IA nesta sessão no robô escolhido lá no topo (Robô 2 ou Robô 1).' },
    duel: { t: 'Modo Competição: Meu Código vs IA', b: 'Coloca Robô 1 (seu código original) contra Robô 2 (código aperfeiçoado por IA) em partida cronometrada com placar em tempo real na arena!' },
    saveVer: { t: 'Salvar IA como Nova Versão', b: 'Adiciona o código aperfeiçoado como uma nova versão no cartão do robô sem sobrescrever seu código original.' }
  };

  function init(hooks) {
    var sim = hooks && hooks.sim;
    if (!sim) return null;

    var ui = {
      tipTitle: document.getElementById('aiTipTitle'),
      tipBody: document.getElementById('aiTipBody'),
      targetR1: document.getElementById('aiTargetR1'),
      targetR2: document.getElementById('aiTargetR2'),
      optParams: document.getElementById('aiOptParams'),
      optLogic: document.getElementById('aiOptLogic'),
      optSensorPos: document.getElementById('aiOptSensorPos'),
      optAddSensors: document.getElementById('aiOptAddSensors'),
      optDrive: document.getElementById('aiOptDrive'),
      btnLive: document.getElementById('aiBtnLive'),
      btnGen1: document.getElementById('aiBtnGen1'),
      btnTurbo: document.getElementById('aiBtnTurbo5'),
      btnReset: document.getElementById('aiBtnReset'),
      modeBadge: document.getElementById('aiModeBadge'),
      popSelect: document.getElementById('aiPopSelect'),
      mutSelect: document.getElementById('aiMutSelect'),
      speedSelect: document.getElementById('aiSpeedSelect'),
      apiKeyInput: document.getElementById('aiApiKey'),
      apiClearBtn: document.getElementById('aiApiClear'),
      modelSelect: document.getElementById('aiModelSelect'),
      promptExtra: document.getElementById('aiPromptExtra'),
      btnGemini: document.getElementById('aiBtnGemini'),
      apiStatus: document.getElementById('aiApiStatus'),
      kpiGen: document.getElementById('aiKpiGen'),
      kpiBase: document.getElementById('aiKpiBase'),
      kpiBest: document.getElementById('aiKpiBest'),
      kpiErrs: document.getElementById('aiKpiErrs'),
      kpiStatus: document.getElementById('aiKpiStatus'),
      kpiDuel: document.getElementById('aiKpiDuel'),
      chartCanvas: document.getElementById('aiChartCanvas'),
      causasBody: document.getElementById('aiCausasBody'),
      diagBox: document.getElementById('aiDiagBox'),
      btnLoadR2: document.getElementById('aiBtnLoadR2'),
      btnDuel: document.getElementById('aiBtnDuel'),
      btnSaveVer: document.getElementById('aiBtnSaveVer')
    };

    var state = {
      targetRobot: 1, // 1 = Robô 2 (padrão), 0 = Robô 1
      generation: 1,
      baseScore: 0,
      bestScore: 0,
      baseVec: null,
      eliteVec: null,
      bestGenome: null,
      elitePool: null,
      completed: false,
      maxWpReached: 0,
      wpTotal: 0,
      bestSensors: null,
      bestDriveId: null,
      apiAddedSensors: false,
      baseDriveId: null,
      params: [],
      baseCodeSnapshot: '',
      evolveCode: '',
      lastAppliedR1Code: '',
      bestAiCode: '',
      championHw: null, // { code, hw } do campeão vindo do LLM
      bestOrigin: 'Evolutivo',
      history: [], // [{ gen, base, best, gemini? }]
      causas: { base: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 }, ia: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 } },
      liveMode: false,
      liveRunKind: '',
      liveGensLeft: 0,
      liveSpeedMode: 'rapido',
      liveStepsPerFrame: 10,
      liveFrameDelayMs: 28,
      liveTickHandle: 0,
      liveAgents: [],
      liveTickIdx: 0,
      infHorizonTicks: 2000,
      stagnantGens: 0,
      duelActive: false,
      duelRafId: 0,
      duelLastTs: 0,
      duelRemainSec: 25,
      duelStats: null,
      rewardCfg: loadRewardCfg(),
      diagText: 'Escolha o robô alvo e clique em <b>⚡ Turbo +5</b> ou <b>▶ Treinar</b> para evoluir na arena.'
    };

    try {
      var savedFreedom = JSON.parse(localStorage.getItem(STORAGE_FREEDOM) || 'null');
      if (savedFreedom && typeof savedFreedom === 'object') {
        if (ui.optParams && savedFreedom.params !== undefined) ui.optParams.checked = Boolean(savedFreedom.params);
        if (ui.optLogic && savedFreedom.logic !== undefined) ui.optLogic.checked = Boolean(savedFreedom.logic);
        if (ui.optSensorPos && savedFreedom.sensorPos !== undefined) ui.optSensorPos.checked = Boolean(savedFreedom.sensorPos);
        if (ui.optAddSensors && savedFreedom.addSensors !== undefined) ui.optAddSensors.checked = Boolean(savedFreedom.addSensors);
        if (ui.optDrive && savedFreedom.drive !== undefined) ui.optDrive.checked = Boolean(savedFreedom.drive);
      }
    } catch (e) {}

    function getFreedom() {
      return {
        params: ui.optParams ? ui.optParams.checked : true,
        logic: ui.optLogic ? ui.optLogic.checked : true,
        sensorPos: ui.optSensorPos ? ui.optSensorPos.checked : false,
        addSensors: ui.optAddSensors ? ui.optAddSensors.checked : false,
        drive: ui.optDrive ? ui.optDrive.checked : false
      };
    }

    function saveFreedom() {
      try { localStorage.setItem(STORAGE_FREEDOM, JSON.stringify(getFreedom())); } catch (e) {}
    }

    // Restore stored API key & model cleanly (com migração da chave legada Gemini)
    try {
      var savedKey = localStorage.getItem(STORAGE_API_KEY) || localStorage.getItem(LEGACY_STORAGE_API_KEY) || '';
      if (savedKey && !localStorage.getItem(STORAGE_API_KEY)) {
        localStorage.setItem(STORAGE_API_KEY, savedKey);
      }
      var savedModel = localStorage.getItem(STORAGE_MODEL) || localStorage.getItem(LEGACY_STORAGE_MODEL) || 'auto';
      if (ui.apiKeyInput && savedKey) ui.apiKeyInput.value = cleanApiKey(savedKey);
      if (ui.modelSelect && savedModel) {
        var hasOpt = Array.prototype.some.call(ui.modelSelect.options, function (o) { return o.value === savedModel; });
        ui.modelSelect.value = hasOpt ? savedModel : 'auto';
      }
    } catch (e) {}

    if (ui.apiKeyInput) {
      ui.apiKeyInput.addEventListener('input', function () {
        var cleaned = cleanApiKey(ui.apiKeyInput.value);
        try { localStorage.setItem(STORAGE_API_KEY, cleaned); } catch (e) {}
        updateApiStatus();
      });
    }
    if (ui.apiClearBtn) {
      ui.apiClearBtn.addEventListener('click', function () {
        if (ui.apiKeyInput) ui.apiKeyInput.value = '';
        try {
          localStorage.removeItem(STORAGE_API_KEY);
          localStorage.removeItem(LEGACY_STORAGE_API_KEY);
        } catch (e) {}
        updateApiStatus();
      });
    }
    if (ui.modelSelect) {
      ui.modelSelect.addEventListener('change', function () {
        try { localStorage.setItem(STORAGE_MODEL, ui.modelSelect.value); } catch (e) {}
        updateApiStatus();
      });
    }

    function updateApiStatus(customMsg, isErr) {
      if (!ui.apiStatus) return;
      if (customMsg) {
        ui.apiStatus.textContent = customMsg;
        ui.apiStatus.style.color = isErr ? '#FCA5A5' : '#34D399';
        return;
      }
      var rawVal = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (rawVal) {
        var info = detectProviderAndModel(rawVal, ui.modelSelect ? ui.modelSelect.value : 'auto');
        ui.apiStatus.textContent = 'Chave ' + info.label + ' detectada (' + info.model + ') · salva só no navegador';
        ui.apiStatus.style.color = '#34D399';
      } else {
        ui.apiStatus.textContent = 'Sem chave (modo evolutivo offline ativo)';
        ui.apiStatus.style.color = '';
      }
    }
    updateApiStatus();

    function buildEnv() {
      var info = sim.getArenaInfo();
      var two = sim.isSecondRobotEnabled ? Boolean(sim.isSecondRobotEnabled()) : false;
      var rwCfg = Object.assign({}, state.rewardCfg || DEFAULT_REWARD_CFG);
      if (info.infinito && global.RoboStormPista && global.RoboStormPista.ambienteInfinito) {
        var amb = global.RoboStormPista.ambienteInfinito(info.preset, info.seed, two, info.infExtras);
        if (amb) {
          return Object.assign({}, amb, {
            preset: info.preset,
            twoRobots: two,
            aleatoria: true,
            seed: info.seed,
            infExtras: info.infExtras || null,
            rewardCfg: rwCfg
          });
        }
      }
      return {
        preset: info.preset,
        obstacles: info.obstacles,
        initialPose: info.initialPose,
        twoRobots: two,
        aleatoria: Boolean(info.aleatoria),
        seed: info.seed,
        waypoints: info.waypoints,
        goal: info.goal,
        rewardCfg: rwCfg,
        sampleFloor: function (x, y) { return sim.sampleFloorLuminance(x, y); },
        raycast: function (x, y, th, maxCm) { return sim.raycastDistanceCm(x, y, th, maxCm, -1); }
      };
    }

    function sumErrs(c) {
      if (!c) return 0;
      return (c.borda || 0) + (c.linha || 0) + (c.colisao || 0) + (c.travado || 0) + (c.codigo || 0);
    }

    function drawChart() {
      var cv = ui.chartCanvas;
      if (!cv) return;
      var ctx = cv.getContext('2d');
      var w = cv.width = cv.clientWidth || 360;
      var h = cv.height = cv.clientHeight || 112;
      ctx.fillStyle = '#07111e';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      for (var gy = 22; gy < h - 14; gy += 24) {
        ctx.beginPath(); ctx.moveTo(28, gy); ctx.lineTo(w - 8, gy); ctx.stroke();
      }

      if (!state.history.length) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Clique em "+1 Ger" ou "Turbo +5" para plotar evolução', w / 2, h / 2);
        return;
      }

      var pts = state.history.slice(-40);
      var minV = 0, maxV = 100;
      pts.forEach(function (pt) {
        minV = Math.min(minV, pt.base, pt.best);
        maxV = Math.max(maxV, pt.base, pt.best);
      });
      if (maxV - minV < 20) maxV = minV + 20;

      function px(idx) { return pts.length === 1 ? (w - 36) / 2 + 28 : 28 + (idx / (pts.length - 1)) * (w - 38); }
      function py(val) { return h - 14 - ((val - minV) / (maxV - minV)) * (h - 28); }

      // Base line (Meu Código)
      ctx.strokeStyle = '#FB923C';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach(function (pt, idx) {
        if (idx === 0) ctx.moveTo(px(idx), py(pt.base));
        else ctx.lineTo(px(idx), py(pt.base));
      });
      ctx.stroke();

      // Best AI line
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      pts.forEach(function (pt, idx) {
        if (idx === 0) ctx.moveTo(px(idx), py(pt.best));
        else ctx.lineTo(px(idx), py(pt.best));
      });
      ctx.stroke();

      // Gemini markers
      pts.forEach(function (pt, idx) {
        if (pt.gemini) {
          ctx.fillStyle = '#34D399';
          ctx.beginPath();
          ctx.arc(px(idx), py(pt.best), 4, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('━ Base: ' + state.baseScore + '   ━ IA: ' + state.bestScore, 8, 12);
    }

    function renderCausas() {
      if (!ui.causasBody) return;
      var b = state.causas.base || {};
      var a = state.causas.ia || {};
      var rows = [
        ['Borda / Ringue', b.borda || 0, a.borda || 0],
        ['Perdeu linha', b.linha || 0, a.linha || 0],
        ['Colisão parede/obs', b.colisao || 0, a.colisao || 0],
        ['Travado / giro', b.travado || 0, a.travado || 0],
        ['Erro código', b.codigo || 0, a.codigo || 0]
      ];
      ui.causasBody.innerHTML = rows.map(function (r) {
        return '<tr><td>' + escHtml(r[0]) + '</td><td class="n">' + r[1] + '</td><td class="n"><b>' + r[2] + '</b></td></tr>';
      }).join('');
    }

    function renderUI() {
      if (ui.kpiGen) ui.kpiGen.textContent = String(state.generation);
      if (ui.kpiBase) ui.kpiBase.textContent = state.baseScore + ' pts';
      if (ui.kpiBest) ui.kpiBest.textContent = state.bestScore + ' pts';
      if (ui.kpiErrs) ui.kpiErrs.textContent = sumErrs(state.causas.base) + ' → ' + sumErrs(state.causas.ia);
      if (ui.kpiStatus) {
        ui.kpiStatus.textContent = state.duelActive ? 'Competindo' : (state.liveMode ? 'Enxame (' + targetLabel() + ')' : state.bestOrigin);
      }
      if (ui.kpiDuel) {
        if (state.duelStats) {
          ui.kpiDuel.textContent = Math.round(state.duelStats.r1.pts) + ' × ' + Math.round(state.duelStats.r2.pts);
        } else {
          ui.kpiDuel.textContent = 'Pronto';
        }
      }
      if (ui.diagBox) ui.diagBox.innerHTML = state.diagText;
      if (ui.targetR1) {
        ui.targetR1.classList.toggle('ativo', state.targetRobot === 0);
        ui.targetR1.setAttribute('aria-pressed', String(state.targetRobot === 0));
      }
      if (ui.targetR2) {
        ui.targetR2.classList.toggle('ativo', state.targetRobot === 1);
        ui.targetR2.setAttribute('aria-pressed', String(state.targetRobot === 1));
      }
      if (ui.btnLoadR2) {
        ui.btnLoadR2.textContent = state.targetRobot === 0 ? '🤖 Aplicar IA no Robô 1' : '🤖 Aplicar IA no Robô 2';
      }
      if (ui.btnLive) {
        ui.btnLive.textContent = (state.liveMode && state.liveRunKind === 'live') ? '⏸ Pausar' : '▶ Treinar';
        ui.btnLive.classList.toggle('ativo', state.liveMode && state.liveRunKind === 'live');
      }
      if (ui.btnGen1) {
        ui.btnGen1.classList.toggle('ativo', state.liveMode && state.liveRunKind === 'gen1');
      }
      if (ui.btnTurbo) {
        if (state.liveMode) {
          var spCfg = LIVE_SPEED_PRESETS[state.liveSpeedMode] || LIVE_SPEED_PRESETS.rapido;
          var gensTag = state.liveRunKind === 'turbo5' ? (' (' + state.liveGensLeft + ')') : '';
          ui.btnTurbo.textContent = spCfg.label + gensTag;
          ui.btnTurbo.classList.toggle('ativo', state.liveSpeedMode === 'turbo' || state.liveRunKind === 'turbo5');
          ui.btnTurbo.setAttribute('data-tip', 'Mudar velocidade ao vivo sem interromper (Lento / 1x / 3x / Turbo)');
        } else {
          ui.btnTurbo.textContent = '⚡ Turbo +5';
          ui.btnTurbo.classList.remove('ativo');
          ui.btnTurbo.setAttribute('data-tip', 'Rodar 5 gerações em modo rápido (clique durante o treino para desacelerar ou acelerar)');
        }
      }
      if (ui.speedSelect && ui.speedSelect.value !== state.liveSpeedMode) {
        ui.speedSelect.value = state.liveSpeedMode;
      }
      if (ui.modeBadge) {
        var frMode = getFreedom();
        ui.modeBadge.textContent = frMode.logic !== false ? 'Lógica evolutiva → .ino' : 'Só Parâmetros';
      }
      if (ui.btnDuel) {
        ui.btnDuel.textContent = state.duelActive ? '⏹ Parar Duelo' : '🏆 Competir: Meu Código vs IA';
        ui.btnDuel.classList.toggle('ativo', state.duelActive);
      }
      renderCausas();
      drawChart();
    }

    function targetLabel() {
      return state.targetRobot === 0 ? 'Robô 1' : 'Robô 2';
    }

    function syncSourceCodeIfNeeded() {
      var st0 = sim.getRobotState ? sim.getRobotState(0) : null;
      var code = (st0 && typeof st0.code === 'string' && st0.code)
        ? st0.code
        : (hooks.getEditorCode ? hooks.getEditorCode() : '');
      if (state.lastAppliedR1Code && code === state.lastAppliedR1Code && state.baseCodeSnapshot) {
        return;
      }
      if (!state.baseCodeSnapshot || state.baseCodeSnapshot !== code) {
        var hadSnapshot = Boolean(state.baseCodeSnapshot);
        state.baseCodeSnapshot = code;
        state.evolveCode = code;
        state.lastAppliedR1Code = '';
        state.params = extractTunableParams(code);
        var bVec = {};
        state.params.forEach(function (p) { bVec[p.name] = p.initial; });
        state.baseVec = bVec;
        if (hadSnapshot) {
          state.elitePool = null;
          state.bestGenome = null;
          state.bestSensors = null;
          state.apiAddedSensors = false;
          state.eliteVec = Object.assign({}, bVec);
          state.bestAiCode = code;
        } else {
          if (!state.eliteVec) state.eliteVec = Object.assign({}, bVec);
          if (!state.bestAiCode) state.bestAiCode = code;
        }
      }
    }

    function buildParamDiffHtml() {
      var diffs = [];
      if (state.bestGenome) {
        var g = state.bestGenome;
        if (g._kind === 'line') {
          diffs.push('<code>PD+Gap: vel ' + g.velBase + ' · kp ' + g.kp + ' · kd ' + g.kd + ' · gap ' + g.tempoGapMs + 'ms</code>');
        } else if (g._kind === 'maze') {
          var usCnt = (state.bestSensors || []).filter(function (s) { return s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80'; }).length;
          if (usCnt >= 3) {
            diffs.push('<code>Desvio 3×US: vel ' + g.velBase + ' · front ' + g.distFrontCm + 'cm · lat ' + g.distSideCm + 'cm · kpObs ' + g.kpObs + '</code>');
          } else {
            diffs.push('<code>Labirinto 1×US: vel ' + g.velBase + ' · dist ' + g.distFrontCm + 'cm · peek ' + g.tempoPeekMs + 'ms</code>');
          }
        } else if (g._kind === 'sumo') {
          diffs.push('<code>Sumô: atq ' + g.velAtaque + ' · busca ' + g.velBusca + ' · dist ' + g.distAlvoCm + 'cm</code>');
        } else {
          diffs.push('<code>Navegação: vel ' + g.velBase + ' · curva ' + g.velCurva + ' · limite ' + g.limite + '</code>');
        }
        if (state.wpTotal > 0) {
          diffs.push('<code>Checkpoints: <b>' + (state.completed ? (state.wpTotal + '/' + state.wpTotal + ' ✓') : (state.maxWpReached + '/' + state.wpTotal)) + '</b></code>');
        }
      } else if (state.params.length && state.baseVec && state.eliteVec) {
        state.params.forEach(function (p) {
          var o = state.baseVec[p.name];
          var n = state.eliteVec[p.name];
          if (o !== undefined && n !== undefined && Math.abs(n - o) > 0.001) {
            diffs.push('<code>' + escHtml(p.name) + ': ' + o + ' → <b>' + n + '</b></code>');
          }
        });
      }
      if (state.bestDriveId && state.baseDriveId && state.bestDriveId !== state.baseDriveId) {
        diffs.push('<code>Rodas: ' + escHtml(state.baseDriveId) + ' → <b>' + escHtml(state.bestDriveId) + '</b></code>');
      }
      var fr = getFreedom();
      if ((fr.sensorPos || fr.addSensors) && state.bestSensors && state.bestSensors.length) {
        diffs.push('<code>Sensores: <b>' + state.bestSensors.length + ' ativos</b></code>');
      }
      return diffs.length ? ('<div>Ajustes: ' + diffs.join(' · ') + '</div>') : '<div>Sem alteração paramétrica ainda.</div>';
    }

    function getActiveRobotDriveSpeed() {
      var st = sim.getRobotState(0);
      var cat = global.RoboStormCatalog || {};
      var mot = (cat.MOTORS || []).find(function (m) { return m.id === (st.hwConfig && st.hwConfig.motorId); });
      var drv = (cat.DRIVES || []).find(function (d) { return d.id === (st.hwConfig && st.hwConfig.driveId); });
      return {
        hwCfg: st.hwConfig,
        speedPx: mot ? mot.speedPx : 142,
        axleFwd: drv ? drv.axleFwd : -10
      };
    }

    // Pista fixa: compara com a nota guardada. Pista aleatória: as pistas mudam a cada geração, então
    // só vale vencer o campeão atual (o "elite", reavaliado nas MESMAS pistas desta geração).
    function superouCampeao(bestAg, eliteAg, bestScore, aleatoria) {
      if (state.generation === 1) return true;
      if (aleatoria && eliteAg) return bestAg !== eliteAg && bestAg.score > eliteAg.score;
      return bestScore > state.bestScore;
    }

    async function runOneGeneration(withNote) {
      if (activeAiAbort) activeAiAbort.abort();
      stopDuel();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();

      var env = buildEnv();
      var hwStats = getActiveRobotDriveSpeed();
      var popCount = Number(ui.popSelect ? ui.popSelect.value : 20) || 20;
      var mutRate = Number(ui.mutSelect ? ui.mutSelect.value : 0.28) || 0.28;

      var evolveSource = state.evolveCode || state.baseCodeSnapshot;
      var fr = getFreedom();
      var isHybridMode = (fr.logic !== false);
      if (!state.baseDriveId && hwStats.hwCfg && hwStats.hwCfg.driveId) state.baseDriveId = hwStats.hwCfg.driveId;
      var runTicks = env.infinito ? (state.infHorizonTicks || 2000) : (isHybridMode ? 700 : 210);
      var res = await runGenerationHeadless(state.baseCodeSnapshot, state.params, state.baseVec, state.eliteVec, {
        evolveCode: evolveSource,
        popCount: popCount,
        mutRate: mutRate,
        mutStrength: 0.36,
        preset: env.preset,
        hwCfg: hwStats.hwCfg,
        env: env,
        speedPx: hwStats.speedPx,
        axleFwd: hwStats.axleFwd,
        ticks: runTicks,
        freedom: fr,
        hybridMode: isHybridMode,
        elitePool: state.elitePool,
        eliteSensors: state.bestSensors,
        eliteDriveId: state.bestDriveId
      });

      if (env.infinito && res.ok && res.bestAgent && !res.bestAgent.morto) {
        state.infHorizonTicks = Math.min(15000, Math.round((state.infHorizonTicks || 2000) * 1.6));
      }

      state.baseScore = res.baseScore;
      state.causas = res.causas;
      if (res.ok && res.elitePool && res.elitePool.length && (res.pistaAleatoria || res.bestScore >= state.bestScore || !state.elitePool)) {
        state.elitePool = res.elitePool;
      }
      if (res.ok && superouCampeao(res.bestAgent, res.eliteAgent, res.bestScore, Boolean(res.pistaAleatoria))) {
        state.bestScore = res.bestScore;
        state.stagnantGens = 0;
        state.eliteVec = res.bestVec;
        state.maxWpReached = res.maxWpReached || 0;
        state.wpTotal = res.wpTotal || 0;
        if (res.completed) state.completed = true;
        if ((fr.sensorPos || isHybridMode) && res.bestSensors) {
          state.bestSensors = cloneSensorSpecs(res.bestSensors);
          state.apiAddedSensors = false;
        }
        if (fr.drive && res.bestDriveId) state.bestDriveId = res.bestDriveId;
        if (isHybridMode && res.bestGenome && res.bestCode) {
          state.bestGenome = res.bestGenome;
          state.bestAiCode = res.bestCode;
          state.bestOrigin = 'Lógica evolutiva' + (res.completed ? ' · completa' : '') + ' (Gen ' + state.generation + ')';
        } else {
          state.bestGenome = null;
          state.bestAiCode = applyParamsToCode(
            evolveSource,
            state.params,
            state.eliteVec,
            'Geração ' + state.generation + ' · Score ' + res.bestScore + ' pts'
          );
          state.bestOrigin = 'Evolutivo (Gen ' + state.generation + ')';
        }
      } else {
        state.stagnantGens++;
        // Pista aleatória: o campeão foi medido de novo nas pistas desta geração; vale essa nota.
        if (res.ok && res.pistaAleatoria && res.eliteAgent) state.bestScore = Math.round(res.eliteAgent.score);
      }
      state.history.push({ gen: state.generation, base: res.baseScore, best: state.bestScore });
      state.generation++;

      var stagWarn = state.stagnantGens >= 3
        ? '<div style="margin-top:4px;color:#FBBF24">⚠ Sem avanço há ' + state.stagnantGens + ' gerações: os parâmetros atingiram o teto nesta lógica. Clique em <b>✨ Aperfeiçoar Código com IA</b> para reescrever a lógica' + (fr.addSensors ? ' e adicionar sensores' : '') + '!</div>'
        : '';
      if (!res.ok) {
        state.diagText = '<span style="color:#FCA5A5">Erro de sintaxe no código: ' + escHtml(res.error) + '. Use "Aperfeiçoar Código com IA" para corrigir automaticamente.</span>';
      } else {
        state.diagText = '<b>Geração ' + (state.generation - 1) + ':</b> Base ' + res.baseScore + ' pts vs IA ' + state.bestScore + ' pts.' + buildParamDiffHtml() + stagWarn;
      }
      if (withNote !== false) renderUI();
      return res;
    }

    async function runTurbo(count) {
      var n = count || 5;
      if (ui.btnTurbo) ui.btnTurbo.disabled = true;
      try {
        for (var i = 0; i < n; i++) {
          await runOneGeneration(false);
          if (i % 2 === 1) renderUI();
          await new Promise(function (r) { setTimeout(r, 0); });
        }
        renderUI();
      } finally {
        if (ui.btnTurbo) ui.btnTurbo.disabled = false;
      }
    }

    function drawSwarmOverlay(ctx) {
      if (!state.liveAgents || !state.liveAgents.length) return;
      var info = sim.getArenaInfo ? sim.getArenaInfo() : null;
      var isInf = Boolean(info && info.infinito);
      var vp = sim.getViewport ? sim.getViewport() : { x: 0, w: ARENA_W, h: ARENA_H };

      var best = state.liveAgents[0];
      var leaderCam = null;
      for (var i = 0; i < state.liveAgents.length; i++) {
        var cur = state.liveAgents[i];
        if (cur.score > best.score) best = cur;
        if (isInf && !cur.aborted && (!leaderCam || cur.x > leaderCam.x)) leaderCam = cur;
      }
      if (isInf && sim.setFocoCamera) {
        sim.setFocoCamera((leaderCam || best).x);
      }

      var curPreset = info ? info.preset : '';
      var wps = isInf ? null : (best.waypoints || getWaypointsForPreset(curPreset));
      if (wps && wps.length) {
        for (var w = 0; w < wps.length; w++) {
          var passed = best.completed || (w < (best.maxWpReached || 0));
          ctx.beginPath();
          ctx.arc(wps[w][0], wps[w][1], passed ? 5.5 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = passed ? 'rgba(52, 211, 153, 0.85)' : 'rgba(56, 189, 248, 0.25)';
          ctx.fill();
          ctx.strokeStyle = passed ? '#10B981' : 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      for (var j = 0; j < state.liveAgents.length; j++) {
        var a = state.liveAgents[j];
        var isBest = (a === (leaderCam || best));
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(a.theta);
        if (isBest && Array.isArray(a.sensors)) {
          for (var si = 0; si < a.sensors.length; si++) {
            var s = a.sensors[si];
            if (s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80') {
              var sAng = ((Number(s.angleDeg) || 0) * Math.PI) / 180;
              ctx.fillStyle = 'rgba(34, 211, 238, 0.20)';
              ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(s.fwd || 22, s.lat || 0);
              ctx.arc(s.fwd || 22, s.lat || 0, 110, sAng - 0.19, sAng + 0.19);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
          }
        }
        ctx.globalAlpha = a.aborted ? 0.22 : (isBest ? 0.96 : (a.isBase ? 0.78 : 0.34));
        ctx.fillStyle = isBest ? '#38BDF8' : (a.isBase ? '#FF5A1F' : '#10B981');
        ctx.strokeStyle = isBest ? '#ffffff' : '#0f172a';
        ctx.lineWidth = isBest ? 2.2 : 1.1;
        ctx.fillRect(-14, -11, 28, 22);
        if (isBest || a.isBase) ctx.strokeRect(-14, -11, 28, 22);
        ctx.restore();
        if (isInf && a.aborted) {
          ctx.save();
          ctx.fillStyle = '#EF4444';
          ctx.font = '700 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✕', a.x, a.y - 16);
          ctx.restore();
        }
      }

      var showTrail = leaderCam || best;
      if (showTrail.trail && showTrail.trail.length > 1) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(showTrail.trail[0].x, showTrail.trail[0].y);
        for (var t = 1; t < showTrail.trail.length; t++) ctx.lineTo(showTrail.trail[t].x, showTrail.trail[t].y);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(9, 16, 26, 0.90)';
      ctx.fillRect(vp.x + 14, 12, vp.w - 28, 34);
      ctx.strokeStyle = best.completed ? '#34D399' : '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(vp.x + 14, 12, vp.w - 28, 34);
      ctx.fillStyle = best.completed ? '#6EE7B7' : '#e2e8f0';
      ctx.font = '700 13.5px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      var cpTxt = isInf
        ? (' · ∞ ' + (((leaderCam || best).distInf || 0) * 0.0045).toFixed(1).replace('.', ',') + ' m')
        : ((wps && wps.length)
          ? (best.completed ? (' · ✓ PROVA COMPLETA!') : (' · CP ' + (best.maxWpReached || 0) + '/' + wps.length))
          : '');
      var remLabel = (Number.isFinite(state.liveGensLeft) && state.liveGensLeft > 1)
        ? (' · FALTAM ' + state.liveGensLeft + ' GER')
        : (state.liveRunKind === 'live' ? ' · CONTÍNUO' : '');
      ctx.fillText(
        'GEN ' + state.generation + ' · ' + targetLabel().toUpperCase() + ' · LÍDER: ' + Math.round(best.score) + ' pts' + cpTxt + remLabel,
        vp.x + 24, 29
      );
    }

    var LIVE_SPEED_PRESETS = {
      lento:  { steps: 1,  delayMs: 55, label: '🐢 Lento' },
      normal: { steps: 2,  delayMs: 36, label: '▶ 1x' },
      rapido: { steps: 10, delayMs: 28, label: '⏩ 3x' },
      turbo:  { steps: 28, delayMs: 16, label: '⚡ Turbo' }
    };
    var LIVE_SPEED_ORDER = ['lento', 'normal', 'rapido', 'turbo'];

    function applyLiveSpeed(mode) {
      var m = LIVE_SPEED_PRESETS[mode] ? mode : 'rapido';
      var cfgSp = LIVE_SPEED_PRESETS[m];
      state.liveSpeedMode = m;
      state.liveStepsPerFrame = cfgSp.steps;
      state.liveFrameDelayMs = cfgSp.delayMs;
      if (ui.speedSelect) ui.speedSelect.value = m;
      renderUI();
    }

    function stopLiveSwarm() {
      state.liveMode = false;
      state.liveRunKind = '';
      state.liveGensLeft = 0;
      clearTimeout(state.liveTickHandle);
      state.liveAgents.forEach(function (a) { a.aborted = true; });
      state.liveAgents = [];
      if (sim.setFocoCamera) sim.setFocoCamera(null);
      sim.setOverlayRenderer(null);
    }

    var restartLiveOnPresetChange = null;

    async function startSwarmRun(runCfg) {
      var cfg = runCfg || {};
      var kind = cfg.kind || 'live';
      if (state.liveMode && state.liveRunKind === kind && !cfg.forceRestart) {
        stopLiveSwarm();
        renderUI();
        return;
      }
      var keepGens = cfg.forceRestart ? state.liveGensLeft : (cfg.maxGens || Infinity);
      var targetSpeed = cfg.speedMode || (cfg.forceRestart ? state.liveSpeedMode : (kind === 'turbo5' ? 'turbo' : (ui.speedSelect ? ui.speedSelect.value : state.liveSpeedMode)));
      if (activeAiAbort) activeAiAbort.abort();
      stopDuel();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();

      var baseCompile = global.RoboStormTranspiler.transpileArduino(state.baseCodeSnapshot);
      var evolveSource = state.evolveCode || state.baseCodeSnapshot;
      var evolveCompile = evolveSource === state.baseCodeSnapshot
        ? baseCompile
        : global.RoboStormTranspiler.transpileArduino(evolveSource);
      if (!baseCompile.ok && !evolveCompile.ok) {
        state.diagText = '<span style="color:#FCA5A5">Corrija o erro de sintaxe ou clique em "Aperfeiçoar Código com IA" primeiro: ' + escHtml(baseCompile.error) + '</span>';
        renderUI();
        return;
      }
      if (!evolveCompile.ok) {
        evolveSource = state.baseCodeSnapshot;
        evolveCompile = baseCompile;
      }

      state.liveMode = true;
      state.liveRunKind = kind;
      state.liveGensLeft = keepGens;
      applyLiveSpeed(targetSpeed);
      if (cfg.stepsPerFrame) state.liveStepsPerFrame = cfg.stepsPerFrame;
      sim.setPaused(true);

      var env = buildEnv();
      var hwStats = getActiveRobotDriveSpeed();
      var popCount = Number(ui.popSelect ? ui.popSelect.value : 24) || 24;
      var mutRate = Number(ui.mutSelect ? ui.mutSelect.value : 0.28) || 0.28;
      var isHybridGen = true;
      var liveMaxTicks = 700;
      var liveEps = [EPISODIO_PADRAO];
      var liveCtx = null;
      var liveBusy = false;

      async function spawnGen() {
        if (!state.liveMode) return;
        // Pista aleatória: cada geração corre numa pista nova, visível na arena.
        if (sim.isPistaAleatoria && sim.isPistaAleatoria() && sim.novaPista) sim.novaPista();
        env = buildEnv();
        liveEps = episodiosPara(env.rewardCfg, false, env, true);
        hwStats = getActiveRobotDriveSpeed();
        popCount = Number(ui.popSelect ? ui.popSelect.value : 24) || 24;
        mutRate = Number(ui.mutSelect ? ui.mutSelect.value : 0.28) || 0.28;
        evolveSource = state.evolveCode || state.baseCodeSnapshot;
        evolveCompile = evolveSource === state.baseCodeSnapshot
          ? baseCompile
          : global.RoboStormTranspiler.transpileArduino(evolveSource);
        if (!evolveCompile.ok) evolveSource = state.baseCodeSnapshot;

        var fr = getFreedom();
        isHybridGen = (fr.logic !== false);
        liveMaxTicks = env.infinito
          ? (kind === 'live' ? Infinity : (state.infHorizonTicks || 2000))
          : (isHybridGen ? 700 : 210);
        if (!state.baseDriveId && hwStats.hwCfg && hwStats.hwCfg.driveId) state.baseDriveId = hwStats.hwCfg.driveId;
        state.liveAgents = buildVirtualAgents(
          baseCompile.ok ? baseCompile : evolveCompile,
          popCount,
          state.params,
          state.baseVec,
          state.eliteVec,
          mutRate,
          0.36,
          hwStats.hwCfg,
          env.preset,
          env.initialPose,
          {
            freedom: fr,
            hybridMode: isHybridGen,
            elitePool: state.elitePool,
            eliteSensors: state.bestSensors,
            eliteDriveId: state.bestDriveId,
            env: env,
            episodio: liveEps[0]
          }
        );
        state.liveTickIdx = 0;
        var cache = {};
        if (baseCompile.ok) cache[state.baseCodeSnapshot] = baseCompile;
        var srcGen = evolveSource;
        liveCtx = {
          codigoDe: function (ag) { return ag.idx === 0 ? state.baseCodeSnapshot : applyParamsToCode(srcGen, state.params, ag.vec, ''); },
          cache: cache,
          env: env,
          envBase: env,
          speedPx: hwStats.speedPx,
          axleFwd: hwStats.axleFwd
        };
        var lote = state.liveAgents;
        await prepararAgentes(lote, liveCtx);
        if (!state.liveMode || state.liveAgents !== lote) return;
        sim.setOverlayRenderer(drawSwarmOverlay);
        stepLiveFrame();
      }

      restartLiveOnPresetChange = function () {
        if (!state.liveMode) return;
        state.stagnantGens = 0;
        clearTimeout(state.liveTickHandle);
        state.liveAgents.forEach(function (a) { a.aborted = true; });
        state.liveAgents = [];
        spawnGen();
      };

      async function stepLiveFrame() {
        if (!state.liveMode) return;
        if (liveBusy) {
          clearTimeout(state.liveTickHandle);
          state.liveTickHandle = setTimeout(stepLiveFrame, 10);
          return;
        }
        liveBusy = true;
        try {
          await stepLiveFrameCore();
        } finally {
          liveBusy = false;
        }
      }

      async function stepLiveFrameCore() {
        var lote = state.liveAgents;
        var steps = state.liveStepsPerFrame || (isHybridGen ? 10 : 3);
        for (var step = 0; step < steps; step++) {
          // Mesmo passo do treino headless: o loop() de cada agente corre até o próximo delay().
          await passoKernel(lote, 0.04, env, env.preset);
          if (!state.liveMode || state.liveAgents !== lote) return;
          state.liveTickIdx++;
          if (env.infinito && lote.every(function (ag) { return ag.aborted; })) {
            state.liveTickIdx = liveMaxTicks;
            break;
          }
          if (state.liveTickIdx >= liveMaxTicks) break;
        }

        sim._drawFrame();

        if (env.infinito && !Number.isFinite(liveMaxTicks)) {
          var liveTop = lote[0];
          for (var li = 1; li < lote.length; li++) {
            if (lote[li] && lote[li].score > liveTop.score) liveTop = lote[li];
          }
          if (liveTop && Math.round(liveTop.score) > state.bestScore) {
            state.bestScore = Math.round(liveTop.score);
            if (ui.kpiBest) ui.kpiBest.textContent = state.bestScore + ' pts';
          }
        }

        if (state.liveTickIdx >= liveMaxTicks) {
          var survivedHorizon = env.infinito && Number.isFinite(liveMaxTicks) && lote.some(function (ag) { return !ag.morto; });
          if (survivedHorizon) {
            state.infHorizonTicks = Math.min(15000, Math.round((state.infHorizonTicks || 2000) * 1.6));
          }
          lote.forEach(function (ag) { ag.aborted = true; });
          // Cenários extras (desvio de motor para o outro lado...) rodam sem desenhar; nota = média.
          var extraTicks = Number.isFinite(liveMaxTicks) ? liveMaxTicks : Math.max(2000, state.liveTickIdx);
          if (liveEps.length > 1 && liveCtx) {
            await episodiosExtras(lote, liveEps.slice(1), liveCtx, extraTicks, 0.04, env.preset);
            if (!state.liveMode || state.liveAgents !== lote) return;
          }
          var bAg = lote[0];
          var bestAg = lote[0];
          lote.forEach(function (ag) {
            if (ag.score > bestAg.score) bestAg = ag;
          });
          var sortedGenomes = state.liveAgents
            .filter(function (a) { return a.isHybrid && a.genome; })
            .sort(function (a, b) { return b.score - a.score; });
          var eliteLive = lote.filter(function (a) { return a.isBestPrev; })[0] || null;
          var aleatLive = Boolean(env.aleatoria);
          if (sortedGenomes.length && (aleatLive || bestAg.score >= state.bestScore || !state.elitePool)) {
            state.elitePool = sortedGenomes.slice(0, 2).map(function (a) { return Object.assign({}, a.genome); });
          }

          state.baseScore = Math.round(bAg.score);
          state.causas = {
            base: { borda: bAg.errBorda, linha: bAg.errLinha, colisao: bAg.errColisao, travado: bAg.errTravado, codigo: bAg.errCodigo },
            ia: { borda: bestAg.errBorda, linha: bestAg.errLinha, colisao: bestAg.errColisao, travado: bestAg.errTravado, codigo: bestAg.errCodigo }
          };
          var frStag = getFreedom();
          var wpsNow = getWaypointsForPreset(env.preset, null, env.waypoints) || [];
          if (!superouCampeao(bestAg, eliteLive, Math.round(bestAg.score), aleatLive) && aleatLive && eliteLive) {
            state.bestScore = Math.round(eliteLive.score); // campeão reavaliado nas pistas desta geração
          }
          if (superouCampeao(bestAg, eliteLive, Math.round(bestAg.score), aleatLive)) {
            state.bestScore = Math.round(bestAg.score);
            state.stagnantGens = 0;
            state.eliteVec = bestAg.vec;
            state.maxWpReached = bestAg.maxWpReached || 0;
            state.wpTotal = wpsNow.length;
            if (bestAg.completed) state.completed = true;
            if ((frStag.sensorPos || isHybridGen) && bestAg.sensors) {
              state.bestSensors = cloneSensorSpecs(bestAg.sensors);
              state.apiAddedSensors = false;
            }
            if (frStag.drive && bestAg.driveId) {
              state.bestDriveId = bestAg.driveId;
            }
            if (isHybridGen && bestAg.isHybrid && bestAg.genome) {
              state.bestGenome = Object.assign({}, bestAg.genome);
              var genCode = compileHybridPolicyToArduino(
                bestAg.genome,
                evolveSource,
                env.preset,
                bestAg.sensors,
                'Geração ' + state.generation + ' · Score ' + state.bestScore + ' pts',
                env
              );
              var genCheck = global.RoboStormTranspiler.transpileArduino(genCode);
              if (genCheck.ok) state.bestAiCode = genCode;
              state.bestOrigin = 'Lógica evolutiva' + (bestAg.completed ? ' · completa' : '') + ' (Gen ' + state.generation + ')';
            } else {
              state.bestGenome = null;
              state.bestAiCode = applyParamsToCode(evolveSource, state.params, state.eliteVec, 'Geração ' + state.generation + ' · Score ' + state.bestScore + ' pts');
              if (state.bestOrigin.indexOf('Evolutivo') === -1 && state.evolveCode !== state.baseCodeSnapshot) {
                state.bestOrigin = state.bestOrigin.split(' +')[0] + ' + Evolutivo (Gen ' + state.generation + ')';
              } else {
                state.bestOrigin = 'Evolutivo (Gen ' + state.generation + ')';
              }
            }
          } else {
            state.stagnantGens++;
          }
          state.history.push({ gen: state.generation, base: state.baseScore, best: state.bestScore });
          state.generation++;
          state.liveGensLeft--;

          var cpSummary = state.wpTotal > 0
            ? (' · ' + (state.completed ? '✓ PROVA COMPLETA!' : ('CP ' + state.maxWpReached + '/' + state.wpTotal)))
            : '';
          var liveStagWarn = (!isHybridGen && state.stagnantGens >= 3)
            ? '<div style="margin-top:4px;color:#FBBF24">⚠ Sem avanço há ' + state.stagnantGens + ' gerações no modo Só Parâmetros. Marque <b>Lógica (.ino)</b> ou clique em <b>✨ Aperfeiçoar Código com IA</b>!</div>'
            : '';

          if (state.liveGensLeft <= 0) {
            stopLiveSwarm();
            applyBestCodeToTargetRobot(true);
            state.diagText = '<b>Treino Gen ' + (state.generation - 1) + ' concluído (' + env.preset + ') → ' + targetLabel() + ':</b> Base ' + state.baseScore + ' pts · IA ' + state.bestScore + ' pts' + cpSummary + '.' + buildParamDiffHtml() + liveStagWarn;
            renderUI();
            return;
          }
          if (bestAg.completed && state.targetRobot === 1) {
            applyBestCodeToTargetRobot(false);
            sim.setOverlayRenderer(drawSwarmOverlay);
          }

          state.diagText = '<b>Treino Gen ' + (state.generation - 1) + ' (' + env.preset + ' · ' + targetLabel() + '):</b> Base ' + state.baseScore + ' pts · IA ' + state.bestScore + ' pts' + cpSummary + '.' + buildParamDiffHtml() + liveStagWarn;
          renderUI();
          state.liveTickHandle = setTimeout(spawnGen, state.liveStepsPerFrame > 8 ? 20 : 40);
          return;
        }
        state.liveTickHandle = setTimeout(stepLiveFrame, state.liveFrameDelayMs || 28);
      }

      spawnGen();
      renderUI();
    }

    function startLiveSwarm() {
      return startSwarmRun({ kind: 'live', maxGens: Infinity });
    }

    var activeAiAbort = null;

    // ---------- Avaliação VISÍVEL do código do LLM: campeão × IA lado a lado na arena ----------

    var AVAL_TICKS = 700;           // 700 × 40 ms = 28 s simulados (igual ao treino)
    var AVAL_DT = 0.04;
    var COR_CAMPEAO = '#FB923C';
    var COR_IA = '#38BDF8';

    function fmtSeg(s) { return s.toFixed(1).replace('.', ','); }
    function errosDoAgente(a) {
      return (a.errBorda || 0) + (a.errLinha || 0) + (a.errColisao || 0) + (a.errTravado || 0) + (a.errCodigo || 0);
    }
    function causasDoAgente(a) {
      return { borda: a.errBorda || 0, linha: a.errLinha || 0, colisao: a.errColisao || 0, travado: a.errTravado || 0, codigo: a.errCodigo || 0 };
    }

    function garantirEstiloAval() {
      if (document.getElementById('iaAvalCss')) return;
      var st = document.createElement('style');
      st.id = 'iaAvalCss';
      st.textContent = [
        '.ia-aval{position:absolute;top:8px;right:8px;z-index:7;width:300px;max-width:calc(100% - 16px);max-height:calc(100% - 16px);overflow:auto;box-sizing:border-box;padding:10px 12px;background:rgba(8,16,28,.95);border:1px solid var(--linha,#1e293b);border-top:2px solid var(--rs-accent,#FF5A1F);box-shadow:0 12px 30px rgba(0,0,0,.6);color:#e2e8f0;font:13px/1.4 var(--sans,system-ui,sans-serif)}',
        '.ia-aval h4{margin:0 0 6px;font:700 12px/1.2 var(--disp,var(--sans,sans-serif));letter-spacing:.06em;text-transform:uppercase;color:#f8fafc}',
        '.ia-aval .av-etapa{font-size:12px;color:#94a3b8;min-height:1.4em}',
        '.ia-aval .av-tempo{display:flex;align-items:baseline;justify-content:space-between;margin:6px 0 4px;font:700 20px/1 var(--mono,monospace);color:#f8fafc}',
        '.ia-aval .av-tempo small{font-size:12px;color:#94a3b8;font-weight:400}',
        '.ia-aval .av-barra{height:4px;background:rgba(148,163,184,.18);margin-bottom:8px}',
        '.ia-aval .av-barra i{display:block;height:100%;width:0;background:var(--rs-accent,#FF5A1F)}',
        '.ia-aval .av-linha{display:grid;grid-template-columns:12px 1fr auto auto;gap:8px;align-items:center;padding:4px 0;border-top:1px solid rgba(148,163,184,.12);font-variant-numeric:tabular-nums}',
        '.ia-aval .av-linha .cor{width:10px;height:10px}',
        '.ia-aval .av-linha b{font:700 15px/1 var(--mono,monospace)}',
        '.ia-aval .av-linha span.err{font-size:11px;color:#94a3b8;min-width:52px;text-align:right}',
        '.ia-aval .av-linha.lider b{color:#6EE7B7}',
        '.ia-aval .av-vel{display:flex;gap:4px;margin-top:8px}',
        '.ia-aval button{cursor:pointer;font:600 12px/1 var(--sans,sans-serif);padding:6px 9px;border:1px solid var(--linha,#334155);background:#0f1b2d;color:#e2e8f0;border-radius:0}',
        '.ia-aval button[aria-pressed="true"]{border-color:var(--rs-accent,#FF5A1F);color:#fff;background:rgba(255,90,31,.18)}',
        '.ia-aval button:focus-visible{outline:2px solid var(--rs-blue,#38BDF8);outline-offset:1px}',
        '.ia-aval .av-vel .pular{margin-left:auto}',
        '.ia-aval .av-res{margin-top:10px;padding-top:8px;border-top:1px solid rgba(148,163,184,.2)}',
        '.ia-aval .av-res[hidden]{display:none}',
        '.ia-aval .av-titulo{font-weight:700;font-size:14px;margin-bottom:4px}',
        '.ia-aval .av-titulo.ok{color:#6EE7B7}.ia-aval .av-titulo.ruim{color:#FBBF24}.ia-aval .av-titulo.erro{color:#FCA5A5}',
        '.ia-aval .av-msg{font-size:12.5px;color:#cbd5e1;margin-bottom:6px}',
        '.ia-aval .av-acoes{margin:0 0 8px;padding:0;list-style:none;font-size:12.5px}',
        '.ia-aval .av-acoes li{padding:2px 0}',
        '.ia-aval .av-acoes kbd{display:inline-block;min-width:62px;font:700 11px/1.5 var(--mono,monospace);color:#f8fafc}',
        '.ia-aval .av-botoes{display:flex;gap:6px;justify-content:flex-end}',
        '.ia-aval .av-botoes .ok{background:var(--rs-accent,#FF5A1F);border-color:var(--rs-accent,#FF5A1F);color:#fff}',
        // Durante a corrida: faixa fina no topo, para não esconder os robôs.
        '.ia-aval.barra{left:6px;right:6px;top:6px;width:auto;max-width:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;padding:6px 10px 8px;border-top-width:1px}',
        '.ia-aval.barra h4{display:none}',
        '.ia-aval.barra .av-etapa{order:9;flex-basis:100%;min-height:0;font-size:11.5px}',
        '.ia-aval.barra .av-etapa:empty{display:none}',
        '.ia-aval.barra .av-tempo{margin:0;gap:6px;font-size:16px}',
        '.ia-aval.barra .av-barra{position:absolute;left:0;right:0;bottom:0;margin:0;height:3px}',
        '.ia-aval.barra .av-linha{border-top:0;padding:0;grid-template-columns:10px auto auto auto;gap:6px}',
        '.ia-aval.barra .av-linha b{font-size:14px}',
        '.ia-aval.barra .av-linha span.err{min-width:0}',
        '.ia-aval.barra .av-vel{margin:0 0 0 auto}',
        '.ia-aval.barra button{padding:4px 7px}',
        // Na decisão: cartão centralizado (a corrida já terminou).
        '.ia-aval.cartao{top:50%;left:50%;right:auto;transform:translate(-50%,-50%);width:340px}'
      ].join('\n');
      document.head.appendChild(st);
    }

    // Cria o painel sobre a arena; devolve o controlador.
    function abrirPainelAval(signal) {
      garantirEstiloAval();
      var host = sim.canvas && sim.canvas.parentNode;
      var old = document.getElementById('iaAvalPainel');
      if (old) old.remove();
      var el = document.createElement('div');
      el.className = 'ia-aval barra';
      el.id = 'iaAvalPainel';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Avaliação do código da IA');
      el.innerHTML =
        '<h4 data-r="tit">Avaliação na arena</h4>' +
        '<div class="av-etapa" data-r="etapa" aria-live="polite"></div>' +
        '<div class="av-tempo"><span data-r="tempo">0,0 s</span><small>de ' + fmtSeg(AVAL_TICKS * AVAL_DT) + ' s</small></div>' +
        '<div class="av-barra"><i data-r="barra"></i></div>' +
        '<div class="av-linha" data-r="lCamp"><span class="cor" style="background:' + COR_CAMPEAO + '"></span><span data-r="nCamp">Campeão</span><b data-r="pCamp">0</b><span class="err" data-r="eCamp">0 erros</span></div>' +
        '<div class="av-linha" data-r="lIa"><span class="cor" style="background:' + COR_IA + '"></span><span data-r="nIa">Código da IA</span><b data-r="pIa">0</b><span class="err" data-r="eIa">0 erros</span></div>' +
        '<div class="av-vel" data-r="vel">' +
          '<button type="button" data-v="1" aria-pressed="true">1×</button>' +
          '<button type="button" data-v="2" aria-pressed="false">2×</button>' +
          '<button type="button" data-v="4" aria-pressed="false">4×</button>' +
          '<button type="button" class="pular" data-r="pular" title="Calcular o resto sem animar">⏭ Pular</button>' +
        '</div>' +
        '<div class="av-res" data-r="res" hidden>' +
          '<div class="av-titulo" data-r="rTit"></div>' +
          '<div class="av-msg" data-r="rMsg"></div>' +
          '<ul class="av-acoes"><li><kbd>OK</kbd><span data-r="rOk"></span></li><li><kbd>Cancelar</kbd><span data-r="rCan"></span></li></ul>' +
          '<div class="av-botoes"><button type="button" data-r="bCan">Cancelar</button><button type="button" class="ok" data-r="bOk">OK</button></div>' +
        '</div>';
      (host || document.body).appendChild(el);
      function r(name) { return el.querySelector('[data-r="' + name + '"]'); }

      var ctl = {
        vel: 1,
        pular: false,
        tick: 0,
        el: el,
        etapa: function (txt) { r('etapa').textContent = txt || ''; },
        titulo: function (txt) { r('tit').textContent = txt; },
        nomes: function (camp, ia) { r('nCamp').textContent = camp; r('nIa').textContent = ia; },
        mostrarCronometro: function (on) {
          el.querySelector('.av-tempo').style.display = on ? '' : 'none';
          r('barra').parentNode.style.display = on ? '' : 'none';
          r('vel').style.display = on ? '' : 'none';
        },
        placar: function (camp, ia, final) {
          var t = Math.min(ctl.tick, AVAL_TICKS) * AVAL_DT;
          r('tempo').textContent = fmtSeg(t) + ' s';
          r('barra').style.width = (100 * Math.min(1, ctl.tick / AVAL_TICKS)) + '%';
          if (camp) {
            r('pCamp').textContent = Math.round(camp.score) + ' pts';
            var ec = errosDoAgente(camp);
            r('eCamp').textContent = ec + (ec === 1 ? ' erro' : ' erros');
          }
          if (ia) {
            r('pIa').textContent = Math.round(ia.score) + ' pts';
            var ei = errosDoAgente(ia);
            r('eIa').textContent = ei + (ei === 1 ? ' erro' : ' erros');
          }
          var lider = (camp && ia) ? (ia.score >= camp.score ? 'lIa' : 'lCamp') : '';
          r('lCamp').classList.toggle('lider', lider === 'lCamp');
          r('lIa').classList.toggle('lider', lider === 'lIa');
          if (final) r('vel').style.display = 'none';
        },
        // Mostra o resultado e espera OK (true) ou Cancelar (false).
        decidir: function (cfg) {
          r('vel').style.display = 'none';
          var tit = r('rTit');
          tit.textContent = cfg.titulo;
          tit.className = 'av-titulo ' + (cfg.tom || '');
          r('rMsg').textContent = cfg.msg || '';
          r('rOk').textContent = cfg.ok;
          r('rCan').textContent = cfg.cancelar;
          r('res').hidden = false;
          el.className = 'ia-aval cartao';
          return new Promise(function (resolve, reject) {
            function fim(v) {
              r('bOk').onclick = null;
              r('bCan').onclick = null;
              r('res').hidden = true;
              el.className = 'ia-aval barra';
              if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
              resolve(v);
            }
            function onAbort() {
              r('res').hidden = true;
              reject(new Error('Consulta cancelada pelo usuário.'));
            }
            r('bOk').onclick = function () { fim(true); };
            r('bCan').onclick = function () { fim(false); };
            if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort);
            try { r('bOk').focus({ preventScroll: true }); } catch (e) { /* foco opcional */ }
          });
        },
        fechar: function () { if (el.parentNode) el.parentNode.removeChild(el); }
      };

      r('vel').addEventListener('click', function (ev) {
        var b = ev.target.closest('button');
        if (!b) return;
        if (b.getAttribute('data-r') === 'pular') { ctl.pular = true; return; }
        ctl.vel = Number(b.getAttribute('data-v')) || 1;
        Array.prototype.forEach.call(r('vel').querySelectorAll('button[data-v]'), function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
      });
      return ctl;
    }

    function desenharAval(lote, rotulos) {
      return function (ctx) {
        var inf = sim.isPistaInfinita && sim.isPistaInfinita();
        if (inf && sim.setFocoCamera) {
          var vivo = (lote[0] && !lote[0].aborted) ? lote[0] : ((lote[1] && !lote[1].aborted) ? lote[1] : null);
          if (lote[0] && !lote[0].aborted && lote[1] && !lote[1].aborted) {
            vivo = lote[0].x >= lote[1].x ? lote[0] : lote[1];
          }
          var foco = vivo || (lote[0] && lote[1] ? (lote[0].x >= lote[1].x ? lote[0] : lote[1]) : lote[0]);
          if (foco) sim.setFocoCamera(foco.x);
        }
        var wps = inf ? null : (lote[1] && lote[1].waypoints);
        if (wps && wps.length) {
          for (var w = 0; w < wps.length; w++) {
            ctx.beginPath();
            ctx.arc(wps[w][0], wps[w][1], 4, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.fill();
          }
        }
        for (var i = 0; i < lote.length; i++) {
          var a = lote[i];
          var cor = i === 0 ? COR_CAMPEAO : COR_IA;
          if (a.trail && a.trail.length > 1) {
            ctx.strokeStyle = cor;
            ctx.globalAlpha = a.aborted ? 0.3 : 0.75;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(a.trail[0].x, a.trail[0].y);
            for (var t = 1; t < a.trail.length; t++) ctx.lineTo(a.trail[t].x, a.trail[t].y);
            ctx.lineTo(a.x, a.y);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          ctx.save();
          ctx.globalAlpha = (inf && a.aborted) ? 0.35 : 1;
          ctx.translate(a.x, a.y);
          ctx.rotate(a.theta);
          ctx.fillStyle = cor;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.fillRect(-14, -11, 28, 22);
          ctx.strokeRect(-14, -11, 28, 22);
          ctx.fillStyle = '#0b1220';
          ctx.fillRect(8, -6, 5, 12); // frente
          ctx.restore();
          ctx.font = '700 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(8, 16, 28, 0.9)';
          var lbl = rotulos[i] + ((inf && a.morto) ? ' ✕' : '');
          ctx.strokeText(lbl, a.x, a.y - 18);
          ctx.fillStyle = (inf && a.morto) ? '#FCA5A5' : cor;
          ctx.fillText(lbl, a.x, a.y - 18);
        }
      };
    }

    // Roda o lote animado na arena (velocidade 1×/2×/4× ou Pular).
    function rodarVisivel(lote, env, ctl, cancelado) {
      var agendar = (typeof global.requestAnimationFrame === 'function')
        ? function (f) { global.requestAnimationFrame(f); }
        : function (f) { setTimeout(function () { f(Date.now()); }, 16); };
      return new Promise(function (resolve, reject) {
        var acum = 0;
        var ultimo = null;
        async function quadro(ts) {
          try {
            if (cancelado()) {
              lote.forEach(function (a) { a.aborted = true; });
              if (sim.setFocoCamera) sim.setFocoCamera(null);
              reject(new Error('Consulta cancelada pelo usuário.'));
              return;
            }
            var agora = typeof ts === 'number' ? ts : Date.now();
            var dtMs = ultimo === null ? 16 : Math.min(100, Math.max(0, agora - ultimo));
            ultimo = agora;
            var n;
            if (ctl.pular) {
              n = AVAL_TICKS - ctl.tick;
            } else {
              acum += (dtMs * ctl.vel) / (AVAL_DT * 1000);
              n = Math.floor(acum);
              acum -= n;
            }
            for (var k = 0; k < n && ctl.tick < AVAL_TICKS; k++) {
              await passoKernel(lote, AVAL_DT, env, env.preset);
              ctl.tick++;
              if (env.infinito && lote.every(function (a) { return a.aborted; })) {
                ctl.tick = AVAL_TICKS;
                break;
              }
            }
            ctl.placar(lote[0], lote[1]);
            sim._drawFrame();
            if (ctl.tick >= AVAL_TICKS) {
              lote.forEach(function (a) { a.aborted = true; });
              if (sim.setFocoCamera) sim.setFocoCamera(null);
              resolve();
              return;
            }
            agendar(quadro);
          } catch (e) {
            if (sim.setFocoCamera) sim.setFocoCamera(null);
            reject(e);
          }
        }
        agendar(quadro);
      });
    }

    // Campeão × IA: 1º cenário animado, demais cenários calculados; nota = média.
    async function avaliarCampeaoVsIa(o) {
      var env = o.env;
      var eps = episodiosPara(env.rewardCfg, true, env);
      var pose = poseDoEpisodio(env, eps[0]);
      function montar(idx, codigo, hw) {
        var ag = novoAgente({
          idx: idx,
          driveId: hw.driveId || '2wd-traseira',
          sensors: cloneSensorSpecs(hw.sensors || []),
          baseSensorCount: (hw.sensors || []).length
        }, pose, env.preset, eps[0], env);
        ag._codigo = codigo;
        return ag;
      }
      var lote = [montar(0, o.campeao.codigo, o.campeao.hw), montar(1, o.codigoIa, o.hwIa)];
      var ctx = {
        codigoDe: function (ag) { return ag._codigo; },
        cache: {},
        env: env,
        envBase: env,
        speedPx: o.speedPx,
        axleFwd: o.axleFwd
      };
      await prepararAgentes(lote, ctx);

      var ctl = o.ctl;
      ctl.tick = 0;
      ctl.pular = false;
      ctl.mostrarCronometro(true);
      ctl.placar(lote[0], lote[1]);
      ctl.overlay = desenharAval(lote, [o.campeao.rotulo || 'CAMPEÃO', 'IA']);
      sim.setOverlayRenderer(ctl.overlay);
      await rodarVisivel(lote, env, ctl, o.cancelado);

      var extras = eps.slice(1);
      if (extras.length) {
        ctl.etapa('Confirmando em mais ' + extras.length + ' cenário' + (extras.length > 1 ? 's' : '') + '...');
        await episodiosExtras(lote, extras, ctx, AVAL_TICKS, AVAL_DT, env.preset, function (i, ep) {
          ctl.etapa('Confirmando: ' + ep.nome + ' (' + (i + 1) + '/' + extras.length + ')...');
        });
        if (o.cancelado()) throw new Error('Consulta cancelada pelo usuário.');
      }
      ctl.placar(lote[0], lote[1], true);
      return {
        campScore: Math.round(lote[0].score),
        iaScore: Math.round(lote[1].score),
        campCausas: causasDoAgente(lote[0]),
        iaCausas: causasDoAgente(lote[1]),
        cenarios: eps.length,
        nomesCenarios: eps.map(function (e) { return e.nome; })
      };
    }

    async function runGeminiImprovement() {
      if (activeAiAbort) {
        activeAiAbort.abort();
        return;
      }

      stopDuel();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();

      var key = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (!key) {
        updateApiStatus('Cole sua chave API (DeepSeek, Gemini ou OpenAI) acima primeiro.', true);
        if (ui.apiKeyInput) ui.apiKeyInput.focus();
        return;
      }

      var selModel = ui.modelSelect ? ui.modelSelect.value : 'auto';
      var provInfo = detectProviderAndModel(key, selModel);
      var stageMsg = 'Consultando ' + provInfo.label + ' (' + provInfo.model + ')...';
      var startedAt = Date.now();

      activeAiAbort = typeof AbortController !== 'undefined'
        ? new AbortController()
        : { signal: { aborted: false }, abort: function () { this.signal.aborted = true; } };
      var thisAbort = activeAiAbort;
      function isCancelled() {
        return Boolean(thisAbort && thisAbort.signal && thisAbort.signal.aborted);
      }
      var origBtnHtml = ui.btnGemini ? ui.btnGemini.innerHTML : '✨ Aperfeiçoar Código com IA';
      if (ui.btnGemini) ui.btnGemini.textContent = '⏹ Cancelar';

      function refreshProgress() {
        var secs = Math.floor((Date.now() - startedAt) / 1000);
        updateApiStatus(stageMsg + (secs > 0 ? ' ' + secs + 's' : ''), false);
      }
      refreshProgress();
      var progressTimer = setInterval(refreshProgress, 1000);

      try {
        var env = buildEnv();
        var hwStats = getActiveRobotDriveSpeed();
        var baseCompile = global.RoboStormTranspiler.transpileArduino(state.baseCodeSnapshot);
        var bench = null;
        if (baseCompile.ok) {
          stageMsg = 'Medindo erros do código atual...';
          refreshProgress();
          bench = await runGenerationHeadless(state.baseCodeSnapshot, state.params, state.baseVec, state.eliteVec, {
            popCount: 2, mutRate: 0, preset: env.preset, hwCfg: hwStats.hwCfg, env: env,
            speedPx: hwStats.speedPx, axleFwd: hwStats.axleFwd, ticks: 700, hybridMode: false
          });
          state.baseScore = bench.baseScore;
          state.causas.base = bench.causas.base;
        }

        if (isCancelled()) throw new Error('Consulta cancelada pelo usuário.');

        // Campeão atual = o código que hoje iria para o robô, com o hardware com que ele roda.
        var fr0 = getFreedom();
        var temCampeaoIa = Boolean(state.bestAiCode) && state.generation > 1 &&
          state.bestScore > state.baseScore && state.bestAiCode !== state.baseCodeSnapshot;
        var campeao;
        if (temCampeaoIa) {
          var usePosC = !state.apiAddedSensors && (fr0.sensorPos || fr0.addSensors) && Array.isArray(state.bestSensors) && state.bestSensors.length > 0;
          var hwC = (state.championHw && state.championHw.code === state.bestAiCode)
            ? state.championHw.hw
            : {
              driveId: (fr0.drive && state.bestDriveId) ? state.bestDriveId : hwStats.hwCfg.driveId,
              sensors: usePosC ? state.bestSensors : hwStats.hwCfg.sensors
            };
          campeao = { codigo: state.bestAiCode, hw: hwC, nome: 'Campeão (' + (state.bestOrigin || 'IA') + ')', rotulo: 'CAMPEÃO' };
        } else {
          campeao = { codigo: state.baseCodeSnapshot, hw: hwStats.hwCfg, nome: 'Seu código', rotulo: 'SEU CÓDIGO' };
        }
        var sourceToImprove = (state.bestAiCode && baseCompile.ok && state.bestScore > state.baseScore)
          ? state.bestAiCode
          : (state.evolveCode || state.baseCodeSnapshot);

        var frApi = getFreedom();
        if (!state.baseDriveId && hwStats.hwCfg && hwStats.hwCfg.driveId) state.baseDriveId = hwStats.hwCfg.driveId;

        var userExtraGoal = ui.promptExtra ? ui.promptExtra.value.trim() : '';
        var retryHint = '';
        var final = null;
        var decisao = '';
        var ctl = null;
        var wasPaused = Boolean(sim.paused);

        try {
        for (var attempt = 0; attempt < 2; attempt++) {
          if (ctl) {
            ctl.mostrarCronometro(false);
            ctl.titulo('Tentativa 2/2');
            ctl.etapa('Pedindo à IA uma nova versão com os erros medidos...');
          }
          var res = await refineCodeWithGemini({
            apiKey: key,
            model: selModel,
            code: sourceToImprove,
            preset: env.preset,
            hwCfg: hwStats.hwCfg,
            freedom: frApi,
            baseScore: state.baseScore,
            bestScore: state.bestScore,
            causas: state.causas.base,
            compileError: baseCompile.ok ? '' : baseCompile.error,
            serialSample: bench && bench.baseAgent ? bench.baseAgent.serialSamples : [],
            rewardSummary: summarizeRewardCfg(state.rewardCfg),
            pistaAleatoria: Boolean(env.aleatoria),
            infinito: Boolean(env.infinito),
            extraGoal: [userExtraGoal, retryHint].filter(Boolean).join('\n'),
            timeoutMs: 45000,
            signal: thisAbort.signal,
            onProgress: function (msg) {
              stageMsg = (attempt > 0 ? '[Tentativa 2] ' : '') + msg;
              refreshProgress();
            }
          });

          if (isCancelled()) throw new Error('Consulta cancelada pelo usuário.');

          stageMsg = (attempt > 0 ? '[Tentativa 2] ' : '') + 'Avaliando código na arena...';
          refreshProgress();

          var evalHwCfg = {
            driveId: (frApi.drive && res.tracao_id && DRIVE_CHOICES.some(function (d) { return d.id === res.tracao_id; }))
              ? res.tracao_id
              : hwStats.hwCfg.driveId,
            sensors: hwStats.hwCfg.sensors
          };
          if (frApi.addSensors && global.RoboStormTranspiler.detectMetadata) {
            var metaNew = global.RoboStormTranspiler.detectMetadata(res.codigo_ino);
            if (metaNew && Array.isArray(metaNew.detectedSensors) && metaNew.detectedSensors.length) {
              evalHwCfg.sensors = metaNew.detectedSensors.map(function (s, idx) {
                var existing = (hwStats.hwCfg.sensors || []).find(function (e) { return e.pin === s.pin; });
                if (existing) return existing;
                var span = 32;
                var t = metaNew.detectedSensors.length <= 1 ? 0 : (idx / (metaNew.detectedSensors.length - 1)) - 0.5;
                return { typeId: s.typeId, pin: s.pin, mode: s.mode, fwd: 22, lat: Math.round(t * span * 10) / 10, angleDeg: 0 };
              });
            }
          }
          var evalAxle = axleFwdForDrive(evalHwCfg.driveId);

          var gemParams = extractTunableParams(res.codigo_ino);
          var gemVec = {};
          gemParams.forEach(function (p) { gemVec[p.name] = p.initial; });
          var pLabelA = res._providerLabel || provInfo.label;

          // Painel visível sobre a arena (simulação normal fica pausada enquanto isso).
          if (!ctl) {
            ctl = abrirPainelAval(thisAbort.signal);
            sim.setPaused(true);
          }
          ctl.titulo('Avaliação na arena · tentativa ' + (attempt + 1) + '/2');
          ctl.nomes(campeao.nome, 'IA · ' + pLabelA);

          var compIa = global.RoboStormTranspiler.transpileArduino(res.codigo_ino);
          var av = null;
          if (compIa.ok) {
            ctl.etapa('');
            av = await avaliarCampeaoVsIa({
              env: env,
              campeao: campeao,
              codigoIa: res.codigo_ino,
              hwIa: evalHwCfg,
              speedPx: hwStats.speedPx,
              axleFwd: evalAxle,
              ctl: ctl,
              cancelado: isCancelled
            });
            ctl.etapa('Nota = média de ' + av.cenarios + ' cenários: ' + av.nomesCenarios.join(' · ') + '.');
            // Re-medição justa: vale o placar medido agora, não o de uma rodada de sorte.
            if (temCampeaoIa) state.bestScore = av.campScore;
            else state.baseScore = av.campScore;
          } else {
            ctl.mostrarCronometro(false);
            ctl.etapa('');
          }
          if (isCancelled()) throw new Error('Consulta cancelada pelo usuário.');

          var venceu = Boolean(av) && av.iaScore >= av.campScore;
          var quemPerde = temCampeaoIa ? 'o campeão' : 'o seu código';
          var placarTxt = av
            ? ('IA ' + av.iaScore + ' pts × ' + (temCampeaoIa ? 'campeão ' : 'seu código ') + av.campScore + ' pts.' +
              ' Erros da IA: ' + sumErrs(av.iaCausas) + ' · ' + (temCampeaoIa ? 'campeão' : 'seu código') + ': ' + sumErrs(av.campCausas) + '.')
            : ('Erro de compilação: ' + compIa.error);
          var cfgDec;
          if (venceu) {
            cfgDec = {
              tom: 'ok', titulo: '✓ A IA venceu', msg: placarTxt,
              ok: 'Aplicar o código da IA no ' + targetLabel() + ' e torná-lo o novo campeão.',
              cancelar: 'Descartar o código da IA e manter ' + quemPerde + '.'
            };
          } else if (attempt === 0) {
            cfgDec = {
              tom: av ? 'ruim' : 'erro', titulo: av ? '✗ A IA perdeu' : '✗ O código da IA não compila', msg: placarTxt,
              ok: 'Pedir uma nova versão à IA, enviando os erros medidos (tentativa 2/2).',
              cancelar: 'Parar aqui e manter ' + quemPerde + '.'
            };
          } else {
            cfgDec = {
              tom: av ? 'ruim' : 'erro', titulo: av ? '✗ A IA perdeu de novo' : '✗ O código da IA não compila', msg: placarTxt,
              ok: 'Descartar o código da IA e manter ' + quemPerde + '.',
              cancelar: av ? ('Aplicar o código da IA mesmo assim no ' + targetLabel() + '.') : 'Fechar sem aplicar nada.'
            };
          }
          stageMsg = 'Aguardando sua decisão no painel da arena...';
          refreshProgress();
          var okClicado = await ctl.decidir(cfgDec);

          final = { res: res, evalHwCfg: evalHwCfg, gemParams: gemParams, gemVec: gemVec, av: av, compila: compIa.ok };
          if (venceu) decisao = okClicado ? 'aplicar' : 'manter';
          else if (attempt === 0) decisao = okClicado ? '' : 'manter';
          else decisao = (okClicado || !av) ? 'manter' : 'aplicar';
          if (decisao) break;

          var cErr = av ? av.iaCausas : {};
          retryHint = av
            ? ('CORREÇÃO OBRIGATÓRIA: sua resposta anterior pontuou ' + av.iaScore +
              ' pts (pior que o campeão atual, ' + av.campScore + ' pts, na mesma arena e largada). Erros: borda=' + (cErr.borda || 0) +
              ', linha=' + (cErr.linha || 0) + ', colisao=' + (cErr.colisao || 0) + ', travado=' + (cErr.travado || 0) +
              ', codigo=' + (cErr.codigo || 0) + '. Verifique polaridade IR (PRETO > 500, BRANCO < 500) e direção (vE > vD = direita) e gere um código melhor.')
            : ('CORREÇÃO OBRIGATÓRIA: sua resposta anterior não compilou (' + compIa.error + '). Gere um código Arduino válido.');
          stageMsg = 'Refazendo consulta...';
          refreshProgress();
        }
        } finally {
          if (ctl) {
            ctl.fechar();
            // Só devolve a arena se nenhum outro modo (enxame, duelo) já a assumiu.
            var aindaMinha = !state.liveMode && !state.duelActive &&
              (!sim.overlayRenderer || sim.overlayRenderer === ctl.overlay);
            if (aindaMinha) {
              sim.setOverlayRenderer(null);
              sim.setPaused(wasPaused);
            }
          }
        }

        var resFinal = final.res;
        var evalHwFinal = final.evalHwCfg;
        var avFinal = final.av;
        var pLabel = resFinal._providerLabel || provInfo.label;
        var pModel = resFinal._modelUsed || provInfo.model;

        if (decisao !== 'aplicar') {
          var motivo = avFinal
            ? (avFinal.iaScore + ' pts × ' + avFinal.campScore + ' pts do ' + (temCampeaoIa ? 'campeão' : 'seu código'))
            : 'não compilou';
          state.diagText = '<span style="color:#FBBF24">Código ' + escHtml(pLabel) + ' descartado (' + escHtml(motivo) + '). ' +
            (temCampeaoIa ? 'Campeão mantido.' : 'Seu código continua no robô.') + '</span>';
          updateApiStatus('Código ' + pLabel + ' descartado. Nada foi alterado no robô.', false);
          renderUI();
          return;
        }

        state.bestAiCode = resFinal.codigo_ino;
        state.championHw = { code: resFinal.codigo_ino, hw: evalHwFinal };
        state.bestGenome = null;
        if (frApi.drive && evalHwFinal.driveId) state.bestDriveId = evalHwFinal.driveId;
        if (frApi.addSensors) state.apiAddedSensors = true;
        if (final.compila) {
          state.evolveCode = resFinal.codigo_ino;
          state.params = final.gemParams;
          state.eliteVec = final.gemVec;
        }
        state.bestScore = avFinal ? avFinal.iaScore : 0;
        state.stagnantGens = 0;
        state.causas.ia = avFinal ? avFinal.iaCausas : { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 1 };
        if (avFinal && !temCampeaoIa) state.causas.base = avFinal.campCausas;
        state.bestOrigin = pLabel + ' (' + pModel + ')' + (avFinal && avFinal.iaScore < avFinal.campScore ? ' · aplicado manualmente' : '');
        state.history.push({ gen: state.generation, base: state.baseScore, best: state.bestScore, gemini: true });
        state.generation++;

        var sensorSyncInfo = (frApi.addSensors && evalHwFinal.sensors && evalHwFinal.sensors.length)
          ? ('<div>Sensores ativos: <code>' + evalHwFinal.sensors.map(function (s) { return s.pin + '(' + s.typeId + ')'; }).join(', ') + '</code></div>')
          : '';
        var melHtml = Array.isArray(resFinal.melhorias) && resFinal.melhorias.length
          ? ('<ul style="margin:4px 0 0 16px;padding:0">' + resFinal.melhorias.map(function (m) { return '<li>' + escHtml(m) + '</li>'; }).join('') + '</ul>')
          : '';
        state.diagText = '<b>' + escHtml(pLabel) + ' IA (' + state.baseScore + ' → ' + state.bestScore + ' pts) → ' + targetLabel() + ':</b> ' + escHtml(resFinal.diagnostico || 'Código aperfeiçoado.') + sensorSyncInfo + melHtml;
        applyBestCodeToTargetRobot(true);
        updateApiStatus('Código ' + pLabel + ' aplicado no ' + targetLabel() + ' (' + state.bestScore + ' pts)!', false);
        renderUI();
      } catch (err) {
        updateApiStatus(err && err.message ? err.message : String(err), true);
      } finally {
        clearInterval(progressTimer);
        if (activeAiAbort === thisAbort) activeAiAbort = null;
        if (ui.btnGemini) ui.btnGemini.innerHTML = origBtnHtml;
      }
    }

    function applyBestCodeToTargetRobot(autoSelectTarget) {
      syncSourceCodeIfNeeded();
      var aiCode = state.bestAiCode || state.baseCodeSnapshot;
      if (!aiCode) return;
      var fr = getFreedom();
      var usePos = !state.apiAddedSensors && (fr.sensorPos || fr.addSensors) && Array.isArray(state.bestSensors) && state.bestSensors.length > 0;
      var useDrive = fr.drive && state.bestDriveId;

      if (state.targetRobot === 0) {
        state.lastAppliedR1Code = aiCode;
        var hw0 = sim.getHardwareConfig(0);
        var patch0 = {};
        if (useDrive) {
          patch0.driveId = state.bestDriveId;
          patch0.driveCustomized = true;
        }
        if (usePos) {
          patch0.sensors = state.bestSensors.map(function (s, idx) {
            var orig = (hw0.sensors && hw0.sensors[idx]) || {};
            return Object.assign({}, orig, {
              typeId: s.typeId || orig.typeId || 'tcrt5000',
              pin: s.pin || orig.pin,
              mode: s.mode || orig.mode || 'analog',
              fwd: s.fwd,
              lat: s.lat,
              angleDeg: s.angleDeg || 0
            });
          });
          patch0.sensorsCustomized = true;
        } else if (state.apiAddedSensors) {
          patch0.sensorsCustomized = false;
        }
        sim.applyCodeToRobot(0, aiCode);
        if (Object.keys(patch0).length) sim.setHardwareConfig(patch0, 0, true);
        if (hooks.syncMultiRobotUI) hooks.syncMultiRobotUI();
        return;
      }
      var hw1 = sim.getHardwareConfig(0);
      var hw2 = {
        driveId: useDrive ? state.bestDriveId : hw1.driveId,
        driveCustomized: Boolean(useDrive || hw1.driveCustomized),
        motorId: hw1.motorId,
        batteryId: hw1.batteryId,
        sensorsCustomized: Boolean(usePos)
      };
      if (usePos) {
        hw2.sensors = state.bestSensors.map(function (s, idx) {
          var orig = (hw1.sensors && hw1.sensors[idx]) || {};
          return Object.assign({}, orig, {
            typeId: s.typeId || orig.typeId || 'tcrt5000',
            pin: s.pin || orig.pin,
            mode: s.mode || orig.mode || 'analog',
            fwd: s.fwd,
            lat: s.lat,
            angleDeg: s.angleDeg || 0
          });
        });
      }
      if (!sim.isSecondRobotEnabled()) {
        sim.setSecondRobotEnabled(true, aiCode, hw2);
        if (usePos) {
          sim.setHardwareConfig(hw2, 1, true);
          sim.applyCodeToRobot(1, aiCode);
        }
      } else {
        sim.setHardwareConfig(hw2, 1, true);
        sim.applyCodeToRobot(1, aiCode);
      }
      if (autoSelectTarget && sim.selectRobot) sim.selectRobot(1);
      if (hooks.syncMultiRobotUI) hooks.syncMultiRobotUI();
    }

    function loadAiIntoRobot2() {
      var prev = state.targetRobot;
      state.targetRobot = 1;
      applyBestCodeToTargetRobot();
      state.targetRobot = prev;
    }

    function drawDuelOverlay(ctx) {
      if (!state.duelStats) return;
      var st = state.duelStats;
      var vp = sim.getViewport ? sim.getViewport() : { x: 0, w: ARENA_W, h: ARENA_H };
      ctx.fillStyle = 'rgba(7, 15, 28, 0.90)';
      ctx.fillRect(vp.x + 14, 12, vp.w - 28, 36);
      ctx.strokeStyle = state.duelActive ? '#FF5A1F' : '#10B981';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(vp.x + 14, 12, vp.w - 28, 36);

      ctx.font = '700 14px monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('R1 MEU CÓD: ' + Math.round(st.r1.pts) + 'pts (' + st.r1.errs + ' err)', vp.x + 26, 30);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      var midTxt = state.duelActive
        ? ('⚔ ' + state.duelRemainSec.toFixed(1) + 's')
        : (st.winner === 0 ? 'EMPATE!' : (st.winner === 1 ? '🏆 VENCEU: MEU CÓD!' : '🏆 VENCEU: IA!'));
      ctx.fillText(midTxt, vp.x + vp.w / 2, 30);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FB923C';
      ctx.fillText('R2 IA: ' + Math.round(st.r2.pts) + 'pts (' + st.r2.errs + ' err)', vp.x + vp.w - 26, 30);
    }

    function stopDuel() {
      state.duelActive = false;
      cancelAnimationFrame(state.duelRafId);
      if (!state.liveMode) sim.setOverlayRenderer(null);
    }

    function startDuel() {
      if (activeAiAbort) activeAiAbort.abort();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();
      var codeR1 = state.baseCodeSnapshot;
      var codeR2 = state.bestAiCode || applyParamsToCode(codeR1, state.params, state.eliteVec || state.baseVec, 'IA RoboStorm');
      loadAiIntoRobot2();
      sim.placeRobotsForDuel(codeR1, codeR2);

      var info = sim.getArenaInfo();
      state.duelActive = true;
      state.duelRemainSec = 25;
      state.duelLastTs = performance.now();
      state.duelStats = {
        preset: info.preset,
        winner: 0,
        r1: { pts: 0, errs: 0, cells: {}, prevInWhite: false, prevOnLine: true, prevX: sim.robots[0].x, prevY: sim.robots[0].y },
        r2: { pts: 0, errs: 0, cells: {}, prevInWhite: false, prevOnLine: true, prevX: sim.robots[1].x, prevY: sim.robots[1].y }
      };
      sim.setOverlayRenderer(drawDuelOverlay);

      function trackBot(rb, tracker, dt) {
        if (sim.isPistaInfinita && sim.isPistaInfinita()) {
          tracker.pts = Math.round((rb.inf && rb.inf.dist) || 0);
          if (rb.morto && !tracker.deadCounted) {
            tracker.errs++;
            tracker.deadCounted = true;
          }
          return;
        }
        var moved = Math.hypot(rb.x - tracker.prevX, rb.y - tracker.prevY);
        tracker.prevX = rb.x; tracker.prevY = rb.y;
        var lum = sim.sampleFloorLuminance(rb.x, rb.y);
        var cKey = Math.floor(rb.x / 28) + ':' + Math.floor(rb.y / 28);
        var isNew = !tracker.cells[cKey];
        if (isNew) tracker.cells[cKey] = true;

        if (state.duelStats.preset === 'sumo') {
          var dC = Math.hypot(rb.x - ARENA_W / 2, rb.y - ARENA_H / 2);
          if (dC > 224) {
            if (!tracker.prevInWhite) tracker.errs++;
            tracker.pts -= 28 * dt;
            tracker.prevInWhite = true;
          } else {
            tracker.prevInWhite = false;
            tracker.pts += (10 + Math.max(0, 1 - dC / 224) * 14) * dt;
          }
        } else if (isLinePreset(state.duelStats.preset)) {
          var onL = lum < 0.42;
          if (onL) {
            tracker.pts += moved * 0.65 + (isNew ? 6 : 0) + 5 * dt;
            tracker.prevOnLine = true;
          } else {
            if (tracker.prevOnLine) { tracker.errs++; tracker.pts -= 10; }
            tracker.prevOnLine = false;
            tracker.pts -= 4 * dt;
          }
        } else {
          var inW = lum > 0.72 || rb.x < 38 || rb.x > ARENA_W - 38 || rb.y < 38 || rb.y > ARENA_H - 38;
          if (inW) {
            if (!tracker.prevInWhite) { tracker.errs++; tracker.pts -= 12; }
            tracker.prevInWhite = true;
          } else {
            tracker.prevInWhite = false;
            tracker.pts += moved * 0.45 + (isNew ? 7 : 0) + 4 * dt;
          }
        }
      }

      function duelStep(now) {
        if (!state.duelActive) return;
        var dt = clamp((now - state.duelLastTs) / 1000, 0.005, 0.06);
        state.duelLastTs = now;
        state.duelRemainSec = Math.max(0, state.duelRemainSec - dt);

        trackBot(sim.robots[0], state.duelStats.r1, dt);
        trackBot(sim.robots[1], state.duelStats.r2, dt);

        // Sumo knockout round reset
        if (state.duelStats.preset === 'sumo') {
          var d1 = Math.hypot(sim.robots[0].x - ARENA_W / 2, sim.robots[0].y - ARENA_H / 2);
          var d2 = Math.hypot(sim.robots[1].x - ARENA_W / 2, sim.robots[1].y - ARENA_H / 2);
          if (d1 > 246 || d2 > 246) {
            if (d1 > 246) { state.duelStats.r2.pts += 60; state.duelStats.r1.errs++; }
            if (d2 > 246) { state.duelStats.r1.pts += 60; state.duelStats.r2.errs++; }
            sim.placeRobotsForDuel(codeR1, codeR2);
            state.duelStats.r1.prevX = sim.robots[0].x; state.duelStats.r1.prevY = sim.robots[0].y;
            state.duelStats.r2.prevX = sim.robots[1].x; state.duelStats.r2.prevY = sim.robots[1].y;
          }
        }

        if (ui.kpiDuel) {
          ui.kpiDuel.textContent = Math.round(state.duelStats.r1.pts) + ' × ' + Math.round(state.duelStats.r2.pts);
        }

        if (state.duelRemainSec <= 0) {
          state.duelActive = false;
          var p1 = Math.round(state.duelStats.r1.pts);
          var p2 = Math.round(state.duelStats.r2.pts);
          state.duelStats.winner = p1 === p2 ? 0 : (p1 > p2 ? 1 : 2);
          state.diagText = '<b>Fim do Duelo (25s):</b> Seu Código <b>' + p1 + ' pts</b> (' + state.duelStats.r1.errs + ' erros) vs IA <b>' + p2 + ' pts</b> (' + state.duelStats.r2.errs + ' erros).';
          sim._drawFrame();
          renderUI();
          return;
        }
        state.duelRafId = requestAnimationFrame(duelStep);
      }

      renderUI();
      state.duelRafId = requestAnimationFrame(duelStep);
    }

    function resetTraining() {
      if (activeAiAbort) activeAiAbort.abort();
      stopDuel();
      stopLiveSwarm();
      state.generation = 1;
      state.stagnantGens = 0;
      state.infHorizonTicks = 2000;
      state.baseScore = 0;
      state.bestScore = 0;
      state.baseCodeSnapshot = '';
      state.evolveCode = '';
      state.lastAppliedR1Code = '';
      state.eliteVec = null;
      state.bestGenome = null;
      state.elitePool = null;
      state.completed = false;
      state.maxWpReached = 0;
      state.wpTotal = 0;
      state.bestSensors = null;
      state.bestDriveId = null;
      state.apiAddedSensors = false;
      state.baseDriveId = null;
      state.bestAiCode = '';
      state.championHw = null;
      state.bestOrigin = 'Evolutivo';
      state.history = [];
      state.duelStats = null;
      state.causas = { base: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 }, ia: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 } };
      state.diagText = 'Treino reiniciado. Escolha o robô alvo e clique em <b>⚡ Turbo +5</b> ou <b>▶ Treinar</b>.';
      syncSourceCodeIfNeeded();
      renderUI();
    }

    // Bind button events & hover tip-panel
    var pane = document.getElementById('simTreinoPane');
    if (pane && ui.tipTitle && ui.tipBody) {
      pane.addEventListener('pointerover', function (e) {
        var el = e.target.closest('[data-ai-tip]');
        if (!el) return;
        var tip = TIPS[el.getAttribute('data-ai-tip')] || TIPS.def;
        ui.tipTitle.textContent = tip.t;
        ui.tipBody.textContent = tip.b;
      });
    }

    function selectTargetRobot(idx) {
      state.targetRobot = idx === 0 ? 0 : 1;
      if (state.targetRobot === 1 && !sim.isSecondRobotEnabled()) {
        loadAiIntoRobot2();
      }
      state.diagText = '<b>Alvo selecionado: ' + targetLabel() + '.</b> Todos os treinos em enxame e melhorias por IA serão aplicados nele.';
      renderUI();
    }

    [ui.optParams, ui.optLogic, ui.optSensorPos, ui.optAddSensors, ui.optDrive].forEach(function (chk) {
      if (chk) chk.addEventListener('change', function () {
        saveFreedom();
        if (chk === ui.optAddSensors || chk === ui.optLogic) {
          state.bestSensors = null;
          state.apiAddedSensors = false;
          state.elitePool = null;
          state.bestGenome = null;
          if (state.liveMode && restartLiveOnPresetChange) {
            restartLiveOnPresetChange();
            return;
          }
        }
        renderUI();
      });
    });
    if (ui.targetR1) ui.targetR1.addEventListener('click', function () { selectTargetRobot(0); });
    if (ui.targetR2) ui.targetR2.addEventListener('click', function () { selectTargetRobot(1); });
    var simPresetEl = document.getElementById('simPreset');
    if (simPresetEl) {
      simPresetEl.addEventListener('change', function () {
        state.elitePool = null;
        state.bestGenome = null;
        state.bestSensors = null;
        state.apiAddedSensors = false;
        state.completed = false;
        state.maxWpReached = 0;
        state.wpTotal = 0;
        state.bestScore = 0;
        state.stagnantGens = 0;
        state.infHorizonTicks = 2000;
        state.history = [];
        if (state.liveMode && restartLiveOnPresetChange) {
          restartLiveOnPresetChange();
        } else {
          renderUI();
        }
      });
    }
    if (ui.btnLive) ui.btnLive.addEventListener('click', function () {
      startSwarmRun({ kind: 'live', maxGens: Infinity });
    });
    if (ui.btnGen1) ui.btnGen1.addEventListener('click', function () {
      startSwarmRun({ kind: 'gen1', maxGens: 1 });
    });
    if (ui.btnTurbo) ui.btnTurbo.addEventListener('click', function () {
      if (state.liveMode) {
        var curIdx = LIVE_SPEED_ORDER.indexOf(state.liveSpeedMode);
        var nextMode = LIVE_SPEED_ORDER[(curIdx + 1) % LIVE_SPEED_ORDER.length];
        applyLiveSpeed(nextMode);
        return;
      }
      startSwarmRun({ kind: 'turbo5', maxGens: 5 });
    });
    if (ui.speedSelect) ui.speedSelect.addEventListener('change', function () {
      applyLiveSpeed(this.value);
    });
    if (ui.btnReset) ui.btnReset.addEventListener('click', resetTraining);
    if (ui.btnGemini) ui.btnGemini.addEventListener('click', runGeminiImprovement);
    if (ui.btnLoadR2) ui.btnLoadR2.addEventListener('click', function () {
      stopLiveSwarm();
      applyBestCodeToTargetRobot(true);
      state.diagText = state.targetRobot === 0
        ? '<b>IA aplicada no Robô 1!</b> Teste agora o robô principal na arena ou edite o código.'
        : '<b>IA aplicada no Robô 2!</b> Agora você vê os dois robôs juntos na arena e pode alternar entre "Robô 1" e "Robô 2" na barra superior.';
      renderUI();
    });
    if (ui.btnDuel) ui.btnDuel.addEventListener('click', function () {
      if (state.duelActive) { stopDuel(); renderUI(); }
      else startDuel();
    });
    if (ui.btnSaveVer) ui.btnSaveVer.addEventListener('click', function () {
      syncSourceCodeIfNeeded();
      var codeToSave = state.bestAiCode || state.baseCodeSnapshot;
      if (hooks.createNewVersionFromAI) {
        hooks.createNewVersionFromAI(codeToSave, state.bestOrigin + ' · ' + state.bestScore + ' pts');
      }
    });

    (function setupRewardControls() {
      var btnRew = document.getElementById('aiBtnRewards');
      var drawer = document.getElementById('aiRewardsDrawer');
      var presetBar = document.getElementById('aiRewPresets');
      var btnReset = document.getElementById('aiRewReset');
      var sliders = drawer ? drawer.querySelectorAll('[data-rew-key]') : [];
      var presetBtns = presetBar ? presetBar.querySelectorAll('[data-rew-preset]') : [];

      function syncRewardsUI(activePresetId) {
        sliders.forEach(function (inp) {
          var k = inp.getAttribute('data-rew-key');
          var v = state.rewardCfg[k] !== undefined ? state.rewardCfg[k] : DEFAULT_REWARD_CFG[k];
          inp.value = String(v);
          var valEl = drawer.querySelector('[data-rew-val="' + k + '"]');
          if (valEl) valEl.textContent = formatRewardVal(k, v);
        });
        presetBtns.forEach(function (b) {
          var pId = b.getAttribute('data-rew-preset');
          var match = activePresetId ? (pId === activePresetId) : Object.keys(DEFAULT_REWARD_CFG).every(function (k) {
            return Math.abs((state.rewardCfg[k] || 0) - REWARD_PRESETS[pId][k]) < 0.001;
          });
          b.classList.toggle('ativo', Boolean(match));
        });
      }

      if (btnRew && drawer) {
        btnRew.addEventListener('click', function () {
          var open = drawer.hidden;
          drawer.hidden = !open;
          btnRew.classList.toggle('ativo', open);
          btnRew.setAttribute('aria-expanded', String(open));
        });
      }
      if (presetBar) {
        presetBar.addEventListener('click', function (e) {
          var b = e.target.closest('[data-rew-preset]');
          if (!b) return;
          var pId = b.getAttribute('data-rew-preset');
          if (!REWARD_PRESETS[pId]) return;
          state.rewardCfg = Object.assign({}, REWARD_PRESETS[pId]);
          saveRewardCfg(state.rewardCfg);
          syncRewardsUI(pId);
        });
      }
      if (btnReset) {
        btnReset.addEventListener('click', function () {
          state.rewardCfg = Object.assign({}, DEFAULT_REWARD_CFG);
          saveRewardCfg(state.rewardCfg);
          syncRewardsUI('padrao');
        });
      }
      sliders.forEach(function (inp) {
        inp.addEventListener('input', function () {
          var k = inp.getAttribute('data-rew-key');
          state.rewardCfg[k] = Number(inp.value);
          saveRewardCfg(state.rewardCfg);
          syncRewardsUI('');
        });
      });
      syncRewardsUI('');
    })();

    renderUI();

    return {
      stopAll: function () {
        if (activeAiAbort) activeAiAbort.abort();
        stopDuel();
        stopLiveSwarm();
        renderUI();
      },
      onTabActivated: function () { syncSourceCodeIfNeeded(); renderUI(); },
      reset: resetTraining,
      runTurbo: runTurbo,
      getState: function () { return state; }
    };
  }

  global.RoboStormAILab = {
    init: init,
    cleanApiKey: cleanApiKey,
    detectProviderAndModel: detectProviderAndModel,
    buildGeminiPrompt: buildGeminiPrompt,
    extractTunableParams: extractTunableParams,
    applyParamsToCode: applyParamsToCode,
    runGenerationHeadless: runGenerationHeadless,
    compileHybridPolicyToArduino: compileHybridPolicyToArduino,
    getWaypointsForPreset: getWaypointsForPreset,
    defaultGenomeForPreset: defaultGenomeForPreset,
    refineCodeWithGemini: refineCodeWithGemini,
    extractJsonFromGeminiText: extractJsonFromGeminiText,
    // Peças do kernel expostas para testes automatizados.
    _kernel: {
      episodiosPara: episodiosPara,
      poseDoEpisodio: poseDoEpisodio,
      novoAgente: novoAgente,
      prepararAgentes: prepararAgentes,
      passoKernel: passoKernel,
      lerSensorKernel: lerSensorKernel
    }
  };
})(window);
