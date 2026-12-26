(function (global) {
  'use strict';

  var STORAGE_API_KEY = 'robostorm_ai_api_key';
  var LEGACY_STORAGE_API_KEY = 'robostorm_gemini_api_key';
  var STORAGE_MODEL = 'robostorm_ai_model';
  var LEGACY_STORAGE_MODEL = 'robostorm_gemini_model';
  var STORAGE_FREEDOM = 'robostorm_ai_freedom_v1';
  var STORAGE_REWARDS = 'robostorm_ai_rewards_v1';
  var STORAGE_SENSORES = 'robostorm_ai_sensores_v1';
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
    penAssimetria: 40,
    penLadoUnico: 30,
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
      penAssimetria: 60,
      penLadoUnico: 40,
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
    if (key === 'penAssimetria' && n >= SIM_OBRIGATORIA) return 'OBRIG.';
    if (key === 'penSensorExtra' || key === 'penAssimetria' || key === 'penLadoUnico') return (n > 0 ? '-' : '') + Math.round(n);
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
  function episodiosPara(rc, completo, env, primeiroNaArena, antiDecorar) {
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
    if (completo || antiDecorar) {
      eps.push({ nome: antiDecorar && !completo ? 'Largada perturbada (anti-memorização)' : 'Largada deslocada', bias: 1, dx: 6, dy: -5, dth: 0.06, semente: 303 });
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
    var amb = global.RoboStormPista.ambiente(env.preset, ep.pistaSemente, Boolean(env.twoRobots), env.infExtras);
    if (!amb) return env;
    return Object.assign({}, env, {
      efeitoPiso: amb.efeitoPiso || null,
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
    var distFn = env.raycast;
    if (agent.bola && env.raycast) {
      var bolaAg = agent.bola;
      var hBola = (global.RoboStormSensorModel && global.RoboStormSensorModel.alturas) ? global.RoboStormSensorModel.alturas.bola : 7;
      distFn = function (x, y, th, maxCm, hCm) {
        var d = env.raycast(x, y, th, maxCm, hCm);
        if (typeof hCm === 'number' && hCm >= hBola) return d; // sensor acima da bola: passa por cima
        return Math.min(d, raioAteBolaCm(bolaAg, x, y, th, maxCm));
      };
    }
    var yawDeg = ((agent.theta - (typeof agent._gyroZeroRad === 'number' ? agent._gyroZeroRad : agent.theta)) * 180) / Math.PI;
    var out = global.RoboStormSensorModel.ler(s, wp, {
      lum: env.sampleFloor,
      dist: distFn,
      obstaculos: (env && env.obstaculosPerto) ? env.obstaculosPerto(agent.x) : (env.obstacles || []),
      limites: (env && (env.limitesToque || env.limites)) || null,
      yawDeg: yawDeg,
      rand: agent.rand || Math.random,
      ruido: ((env.rewardCfg && env.rewardCfg.simNoisePct) || 0) / 100
    });
    // última leitura fica no sensor: o Raio-X ao vivo (prévia do líder) acende com ela
    s.lastAnalog = out.analog; s.lastDigital = out.digital; s.lastCm = out.cm;
    if (s.typeId === 'mpu6050') s.lastYawDeg = out.yawDeg;
    return out;
  }

  function cloneSensorSpecs(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (s) {
      return {
        typeId: s.typeId,
        pin: s.pin,
        mode: s.mode,
        fwd: typeof s.fwd === 'number' && isFinite(s.fwd) ? s.fwd : (s.typeId === 'mpu6050' ? 0 : 20),
        lat: Number(s.lat) || 0,
        angleDeg: Number(s.angleDeg) || 0,
        alturaCm: typeof s.alturaCm === 'number' ? s.alturaCm : (s.altura === 'alto' ? 10 : undefined)
      };
    });
  }

  function mutateSensorSpecs(baseSensors, mutRate, mutStrength, simetrico) {
    var cloned = cloneSensorSpecs(baseSensors);
    if (!cloned.length) return cloned;
    var ms = mutStrength || 0.35;
    var fwdDelta = (Math.random() * 2 - 1) * 9 * ms;
    var spreadMult = 1 + (Math.random() * 2 - 1) * 0.42 * ms;
    var angDelta = (Math.random() * 2 - 1) * 14 * ms;
    // Com a simetria ligada, a mutação mexe nos pares espelhados juntos (o robô real é simétrico).
    // Sem ela: pequena quebra intencional de simetria para testar layouts não espelhados.
    if (simetrico) return mutarSimetrico(cloned, mutRate, ms, fwdDelta, spreadMult, angDelta);
    var forceAsym = Math.random() < 0.55;
    var asymTargetIdx = forceAsym ? Math.floor(Math.random() * cloned.length) : -1;
    cloned.forEach(function (s, idx) {
      if (ehGyro(s)) { s.fwd = 0; s.lat = 0; s.angleDeg = 0; return; }
      if (Math.random() < mutRate || cloned.length <= 4 || idx === asymTargetIdx) {
        var indivFwd = (Math.random() * 2 - 1) * 4.5 * ms;
        var indivLat = (Math.random() * 2 - 1) * 4.5 * ms + (idx === asymTargetIdx ? ((Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2.5)) : 0);
        if (ehTras(s)) {
          // traseira: anda só de lado; ultrassom continua olhando para trás (150° a 180°)
          s.lat = Math.round(clamp(s.lat * spreadMult + indivLat, -IR_TRAS_LAT, IR_TRAS_LAT) * 10) / 10;
          if (ehDist(s)) {
            var aT = Math.abs(angNorm(s.angleDeg));
            s.angleDeg = Math.round(((angNorm(s.angleDeg) || 1) < 0 ? -1 : 1) * clamp(aT + (Math.random() * 2 - 1) * 8 * ms, 150, 180));
          }
          return;
        }
        s.fwd = Math.round(clamp(s.fwd + fwdDelta + indivFwd, 10, 32) * 10) / 10; // 32 = limite do chassi na arena
        s.lat = Math.round(clamp(s.lat * spreadMult + indivLat, -28, 28) * 10) / 10;
        // ultrassom fora do eixo pode girar até olhar a lateral (90°); um que nasceu reto também pode começar a abrir
        var abreDoZero = ehDist(s) && Math.abs(s.lat || 0) >= 4 && Math.random() < 0.25;
        if (Math.abs(s.angleDeg || 0) > 5 || abreDoZero) {
          var sign = (s.angleDeg || 0) < 0 || (!(s.angleDeg) && (s.lat || 0) < 0) ? -1 : 1;
          var mag = clamp(Math.abs(s.angleDeg || 0) + angDelta + (abreDoZero && Math.abs(s.angleDeg || 0) <= 5 ? 15 + Math.random() * 30 : 0) + (Math.random() * 2 - 1) * 6 * ms, 10, 100);
          s.angleDeg = Math.round(sign * mag);
        }
      }
    });
    return encaixarNoChassi(cloned);
  }

  // Liberdade de altura dos sensores de distância: 0 = altura fixa; 10/15/20 = pode variar de 1 cm até esse limite.
  var ALTURAS_LIVRES = [0, 10, 15, 20];
  function alturaLivre(fr) {
    var a = Math.round(Number(fr && fr.alturaMaxCm) || 0);
    return ALTURAS_LIVRES.indexOf(a) > 0 ? a : 0;
  }
  function alturaAtualCm(s) {
    var M = global.RoboStormSensorModel;
    return M && M.alturaSensorCm ? M.alturaSensorCm(s) : (typeof s.alturaCm === 'number' ? s.alturaCm : 4);
  }
  function mutarAltura(list, maxCm, mutRate, mutStrength) {
    var ms = mutStrength || 0.35;
    return list.map(function (s) {
      if (!ehDist(s)) return s;
      var h = alturaAtualCm(s);
      if (Math.random() < Math.max(0.3, mutRate || 0)) {
        h = Math.random() < 0.2 ? 1 + Math.random() * (maxCm - 1) : h + (Math.random() * 2 - 1) * 8 * ms;
      }
      var hMin = (global.RoboStormSensorModel && global.RoboStormSensorModel.alturas && global.RoboStormSensorModel.alturas.sensorMin) || 2;
      s.alturaCm = Math.round(clamp(h, hMin, maxCm));
      return s;
    });
  }

  // O Mapa Misto é pista de linha com obstáculos: a base é a faixa, e os trechos de labirinto e cones
  // são atravessados pelo mesmo desvio. Fora desta lista ele caía na lógica do futebol.
  function isLinePreset(preset) {
    return /^segue-linha|^resgate|^misto$/.test(preset || '');
  }

  // Falta de progresso (regra da OBR, a mesma das pistas infinitas): robô com o centro a mais de
  // FORA_LINHA_PX da linha preta por mais de tempoForaLinha() segundos sai da rodada. Sem isso, quem
  // perde a linha passeia pela arena até o fim dos 60 s, o que não existe numa prova real.
  var FORA_LINHA_PX = 23;          // = 28 px do eixo (pistas infinitas) − meia largura da linha
  var GRADE_LINHA = 5;             // px por célula
  var gradesLinha = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function tempoForaLinha(preset, env) { return (preset === 'resgate' || arenaHasObstacles(preset, env)) ? 4.2 : 2; }
  function gradeLinha(env) {
    var f = env && env.sampleFloor;
    if (!f || !gradesLinha) return null;
    var g = gradesLinha.get(f);
    if (g) return g;
    var nx = Math.ceil(ARENA_W / GRADE_LINHA);
    var ny = Math.ceil(ARENA_H / GRADE_LINHA);
    var d = new Float32Array(nx * ny);
    var i, j, k, v;
    for (j = 0; j < ny; j++) {
      for (i = 0; i < nx; i++) d[j * nx + i] = f(i * GRADE_LINHA + 2, j * GRADE_LINHA + 2) < 0.42 ? 0 : 1e9;
    }
    // Transformada de distância em chanfro (≈ euclidiana), ida e volta.
    var R2 = Math.SQRT2;
    for (j = 0; j < ny; j++) {
      for (i = 0; i < nx; i++) {
        k = j * nx + i; v = d[k];
        if (i > 0 && d[k - 1] + 1 < v) v = d[k - 1] + 1;
        if (j > 0) {
          if (d[k - nx] + 1 < v) v = d[k - nx] + 1;
          if (i > 0 && d[k - nx - 1] + R2 < v) v = d[k - nx - 1] + R2;
          if (i < nx - 1 && d[k - nx + 1] + R2 < v) v = d[k - nx + 1] + R2;
        }
        d[k] = v;
      }
    }
    for (j = ny - 1; j >= 0; j--) {
      for (i = nx - 1; i >= 0; i--) {
        k = j * nx + i; v = d[k];
        if (i < nx - 1 && d[k + 1] + 1 < v) v = d[k + 1] + 1;
        if (j < ny - 1) {
          if (d[k + nx] + 1 < v) v = d[k + nx] + 1;
          if (i < nx - 1 && d[k + nx + 1] + R2 < v) v = d[k + nx + 1] + R2;
          if (i > 0 && d[k + nx - 1] + R2 < v) v = d[k + nx - 1] + R2;
        }
        d[k] = v;
      }
    }
    g = { nx: nx, ny: ny, d: d, vazia: d[0] >= 1e8 && d[d.length - 1] >= 1e8 };
    gradesLinha.set(f, g);
    return g;
  }
  // Distância (px) do ponto até a linha preta mais próxima; null se o piso não tem linha.
  function distLinha(env, x, y) {
    var g = gradeLinha(env);
    if (!g || g.vazia) return null;
    var i = Math.max(0, Math.min(g.nx - 1, Math.floor(x / GRADE_LINHA)));
    var j = Math.max(0, Math.min(g.ny - 1, Math.floor(y / GRADE_LINHA)));
    return g.d[j * g.nx + i] * GRADE_LINHA;
  }

  function isObstaclePreset(preset) {
    return preset === 'labirinto' || preset === 'slalom';
  }

  // Pistas em que um robô sem ultrassom e sem giroscópio não tem como passar: nelas a opção Sensores liga sozinha.
  function pistaPedeUltrassom(preset) {
    return preset === 'slalom' || preset === 'misto';
  }
  function temSensoresDeRumo(list) { return (list || []).some(ehDist) && (list || []).some(ehGyro); }

  function arenaHasObstacles(preset, env) {
    if (env && Array.isArray(env.obstacles) && env.obstacles.length > 0) return true;
    if (env && env.infExtras && (env.infExtras.obst || env.infExtras.labirinto || env.infExtras.beco || env.infExtras.gargalo)) return true;
    return preset === 'labirinto' || preset === 'slalom' || preset === 'resgate' || preset === 'sumo' || preset === 'misto';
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
    // (sem checkpoint em 615,290: ali fica o 3º obstáculo; só quem BATIA no bloco conseguia marcá-lo)
    'resgate': [[95,300],[95,105],[350,105],[350,290],[350,475],[615,475],[615,115],[780,115]],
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
      { k: 'distObsCm', min: 6, max: 38, def: 14 }, // HC-SR04 mede de ~3 cm; na OBR o desvio costuma começar a 5–15 cm
      { k: 'evadeGiroMs', min: 180, max: 480, def: 300 },
      { k: 'evadeSaidaMs', min: 260, max: 850, def: 500 },
      { k: 'evadePassoMs', min: 420, max: 1450, def: 820 },
      { k: 'evadeLado', min: -1, max: 1, def: 0 }, // −1 esquerda · 1 direita · 0 lado mais livre (sem pista: alterna)
      { k: 'bifLado', min: -1, max: 1, def: 1 },
      { k: 'travaCurva', min: 0, max: 1, def: 0 }, // 1: só o IR de um lado vê a linha (quina de 90°) -> gira até o do meio achar
      { k: 'giroMaxGraus', min: 90, max: 165, def: 135 } // limite de guinada (MPU-6050) para não acumular 180° e voltar pela linha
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
      { k: 'limite', min: 300, max: 680, def: 450 },
      { k: 'ladoBusca', min: -1, max: 1, def: 0 }, // −1 esquerda · 1 direita · 0 alterna a cada procura
      { k: 'arcoBusca', min: -100, max: 100, def: -100 } // roda de dentro na procura, % da velBusca: −100 gira no eixo, 35 = arco
    ],
    futebol: [
      { k: 'velBase', min: 150, max: 255, def: 225 },
      { k: 'velBusca', min: 80, max: 200, def: 125 },
      { k: 'desvioBola', min: 20, max: 200, def: 90 },
      { k: 'distBolaCm', min: 30, max: 160, def: 80 },
      { k: 'tempoBuscaMs', min: 300, max: 2000, def: 900 },
      { k: 'velRe', min: 120, max: 245, def: 165 },
      { k: 'velCurva', min: 120, max: 245, def: 180 },
      { k: 'tempoReMs', min: 60, max: 240, def: 130 },
      { k: 'tempoCurvaMs', min: 80, max: 340, def: 190 },
      { k: 'limite', min: 300, max: 680, def: 450 },
      { k: 'ladoBusca', min: -1, max: 1, def: 0 } // sem bola vista: −1 esquerda · 1 direita · 0 alterna
    ]
  };

  // Memória de rumo (Slalom e Mapa Misto): precisa do giroscópio e de pelo menos um ultrassom na frente.
  // 'campo' = cones e labirinto; 'misto' = campo + trechos de linha no mesmo código.
  var GENES_CAMPO = [
    { k: 'velBase', min: 130, max: 255, def: 200 },
    { k: 'velCurva', min: 70, max: 220, def: 123 },
    { k: 'velGiro', min: 90, max: 220, def: 116 },
    { k: 'kRumo', min: 60, max: 400, def: 138 },        // força para voltar ao rumo (PWM por 100 graus)
    { k: 'kCentro', min: 0, max: 40, def: 15 },         // força para voltar ao meio do corredor
    { k: 'centroCm', min: -10, max: 40, def: 0 },       // meio do corredor, em cm à direita da largada
    { k: 'limite', min: 300, max: 680, def: 450 },
    { k: 'alcanceCm', min: 60, max: 145, def: 140 },    // até onde um eco conta
    { k: 'folgaCm', min: 8, max: 16, def: 10 },         // meia largura do robô + folga
    { k: 'macioCm', min: 0, max: 16, def: 7 },          // faixa além da folga que só encarece
    { k: 'memoriaMs', min: 600, max: 5000, def: 1800 }, // quanto tempo um eco fica guardado
    { k: 'pesoLivre', min: 5, max: 60, def: 16 },
    { k: 'pesoTroca', min: 0, max: 120, def: 60 },
    { k: 'pesoMacio', min: 0, max: 150, def: 80 },
    { k: 'pesoLado', min: 50, max: 400, def: 300 },     // contornando, não troca de lado à toa
    { k: 'abertura', min: 0, max: 25, def: 9 },         // o eco é um cone: quanto mais longe, mais largo
    { k: 'fundoCm', min: 0, max: 10, def: 2 },
    { k: 'limpaPct', min: 2, max: 25, def: 8 },
    { k: 'freioCm', min: 10, max: 60, def: 24 },
    { k: 'beiraCm', min: 0, max: 30, def: 14 },
    { k: 'reCm', min: 2, max: 10, def: 3 },
    { k: 'reMs', min: 0, max: 400, def: 200 },
    { k: 'soltaPct', min: 40, max: 100, def: 50 },
    { k: 'colaCm', min: 15, max: 50, def: 30 },
    { k: 'colaGraus', min: 0, max: 40, def: 15 },
    { k: 'mLado', min: 10, max: 60, def: 10 },          // contornando, a memória dura isto ÷ 10 vezes mais
    { k: 'curtoCm', min: 0, max: 40, def: 20 },         // rumo com menos chão livre que isto não serve
    { k: 'afastaCm', min: 0, max: 30, def: 15 },        // andando junto da parede, abre se ficar mais perto que isto
    { k: 'kTrim', min: 0, max: 80, def: 15 },           // rapidez para aprender a diferença entre os motores
    { k: 'kAcerto', min: 0, max: 100, def: 60 }         // quanto do erro visto na borda vai para o giroscópio
  ];
  GENOME_SPECS.campo = GENES_CAMPO;
  GENOME_SPECS.misto = GENES_CAMPO.concat([
    { k: 'velLinha', min: 130, max: 255, def: 200 },
    { k: 'kp', min: 60, max: 300, def: 138 },
    { k: 'kd', min: 0, max: 160, def: 55 },
    { k: 'velPivoFrente', min: 110, max: 245, def: 156 },
    { k: 'velPivoRe', min: 60, max: 220, def: 120 },
    { k: 'tempoGapMs', min: 0, max: 200, def: 40 },
    { k: 'distObsCm', min: 12, max: 60, def: 28 },
    { k: 'viraCm', min: 0, max: 60, def: 45 },          // procurando a linha, parede mais perto que isto = vira
    { k: 'kVolta', min: 5, max: 60, def: 25 },
    { k: 'trocaMs', min: 60, max: 250, def: 100 }       // todo escuro por este tempo = saiu da linha e entrou no campo
  ]);
  // Pontos de partida medidos em separado para cada pista (N81 a N83).
  var PARTIDA_RUMO = {
    slalom: { velBase: 217, velCurva: 149, velGiro: 117, centroCm: 19, alcanceCm: 145, folgaCm: 9, macioCm: 8, memoriaMs: 4640, pesoLivre: 12, fundoCm: 1, limpaPct: 19, freioCm: 23, beiraCm: 9, reMs: 122, soltaPct: 48 },
    'slalom-inf': { velBase: 236, velGiro: 124, kRumo: 126, alcanceCm: 137, macioCm: 9, memoriaMs: 1371, pesoLivre: 24, pesoTroca: 68, pesoMacio: 88, pesoLado: 309, limpaPct: 7, freioCm: 11, reMs: 239, soltaPct: 52, colaCm: 31, colaGraus: 21, curtoCm: 21, afastaCm: 29, kTrim: 20, kAcerto: 81 },
    misto: { velBase: 217, kCentro: 16, folgaCm: 11, memoriaMs: 1324, pesoLivre: 13, pesoLado: 229, fundoCm: 0, freioCm: 15, beiraCm: 13, soltaPct: 49, kTrim: 11, kAcerto: 52, velLinha: 226, tempoGapMs: 38, distObsCm: 31, kVolta: 22 }
  };
  function pistaDeRumo(preset) { return preset === 'slalom' || preset === 'misto'; }
  // Que lógica serve para esta pista com estes sensores: com giroscópio, a memória de rumo.
  function tipoDeLogica(preset, sensors) {
    if (pistaDeRumo(preset) && Array.isArray(sensors) && sensors.some(ehGyro) &&
      sensors.some(function (s) { return ehDist(s) && !ehTras(s); })) {
      if (preset === 'slalom') return 'campo';
      if (sensors.filter(function (s) { return ehIR(s) && !ehTras(s); }).length >= 3) return 'misto';
    }
    return hybridKindForPreset(preset);
  }

  // Lado da próxima procura sem pista dos sensores: fixo (gene −1/1) ou alternando (gene 0).
  function proximoLadoBusca(g, agent) {
    var lb = Math.round(Number(g.ladoBusca) || 0);
    if (lb === 0) { agent._alterna = -(agent._alterna || 1); return agent._alterna; }
    return lb < 0 ? -1 : 1;
  }

  function defaultGenomeForPreset(preset, sensors, env) {
    var kind = tipoDeLogica(preset, sensors);
    var spec = GENOME_SPECS[kind] || GENOME_SPECS.line;
    var g = { _kind: kind };
    spec.forEach(function (s) {
      g[s.k] = (kind === 'line' && s.k === 'tempoGapMs' && preset === 'segue-linha-gap') ? 420 : s.def;
    });
    if (kind === 'campo' || kind === 'misto') Object.assign(g, PARTIDA_RUMO[preset === 'slalom' && env && env.infinito ? 'slalom-inf' : preset] || {});
    // trava de curva: ligada de saída só onde há quinas de 90° (a evolução pode ligar/desligar em qualquer prova)
    if (kind === 'line') g.travaCurva = /^(resgate|segue-linha-90)$/.test(preset || '') ? 1 : 0;
    return g;
  }

  function mutateGenome(parentA, parentB, preset, mutRate, mutStrength) {
    var kind = (parentA && parentA._kind) || hybridKindForPreset(preset);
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

  // ==================== ORÇAMENTO DE SENSORES (quantos e quais a otimização / IA podem usar) ====================

  var ORCAMENTO_PADRAO = { irMin: 2, irMax: 5, usMin: 0, usMax: 3 };
  var IR_MAX_PINOS = 8; // A0..A7
  var US_MAX = 6;
  var LAT_MAX_SENSOR = 20; // largura da barra frontal de sensores
  var MOTOR_PINOS_PONTE_H = ['D5', 'D6', 'D9', 'D10'];
  var MOTOR_PINOS_AF = ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D11', 'D12']; // shield L293D: PWM + 74HC595

  function ehIR(s) { return Boolean(s) && (s.typeId === 'tcrt5000' || s.typeId === 'qtr1a'); }
  function ehDist(s) { return Boolean(s) && (s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80'); }
  function ehGyro(s) { return Boolean(s) && s.typeId === 'mpu6050'; }
  // Sensor na TRASEIRA: IR de borda atrás do eixo (fwd < 0) ou ultrassom olhando para trás (|ângulo| >= 120).
  function ehTras(s) {
    if (ehIR(s)) return (Number(s.fwd) || 0) < 0;
    if (ehDist(s)) { var a = Math.abs(((Number(s.angleDeg) || 0) % 360 + 540) % 360 - 180); return a >= 120; }
    return false;
  }
  var IR_TRAS_LAT = 15; // largura da traseira do chassi
  var SUMO_ANG_LADO = 60; // sumô: a partir daqui o ultrassom é "lateral" (vira para o rival em vez de atacar reto)

  // ==================== MONTAGEM REAL NO CHASSI ====================
  // Chassi no Raio-X: lat −15..15, fwd −16..18; para-choque frontal lat −18..18, fwd 18..24 (unidade ≈ 0,5 cm).
  // IR de linha: na barra da frente, todos lado a lado na mesma linha. Até a ponta do para-choque (fwd 24)
  // ficam sobre o carro; além disso (até fwd 32, ~4 cm) só com o SUPORTE FRONTAL, peça extra que aparece
  // no Raio-X e no resumo das mudanças.
  // Distância (ultrassom / ToF / IR de obstáculo): presos ao contorno, apontando para fora.
  var BARRA_IR_FWD_MIN = 18;
  var BARRA_IR_FWD_MAX = 32;
  var PONTA_PARACHOQUE = 24;
  var BARRA_IR_LAT = 20;
  var BARRA_IR_GAP = 4; // ≈ 2 cm entre IR vizinhos
  var BORDA_FRENTE = 24;
  var BORDA_TRAS = -16;
  var BORDA_LAT_FRENTE = 18;
  var BORDA_LAT_TRAS = 15;
  var BORDA_FOLGA_ANG = 30;

  function r1(v) { return Math.round(v * 10) / 10; }

  // Comprimento do suporte frontal (cm) que a barra de IR exige; 0 = sensores sobre o para-choque.
  function suporteCm(list) {
    var f = 0;
    (list || []).forEach(function (s) { if (ehIR(s)) f = Math.max(f, Number(s.fwd) || 0); });
    var cm = (f - PONTA_PARACHOQUE) * 0.5;
    return cm >= 0.25 ? Math.round(cm * 2) / 2 : 0;
  }

  function encaixarDistNaBorda(s) {
    var ang = Number(s.angleDeg) || 0;
    while (ang > 180) ang -= 360;
    while (ang < -180) ang += 360;
    var f = Number(s.fwd) || 0;
    var l = Number(s.lat) || 0;
    if (Math.abs(ang) >= 120) {
      // traseira, apontando para trás
      s.fwd = BORDA_TRAS;
      s.lat = r1(clamp(l, -BORDA_LAT_TRAS, BORDA_LAT_TRAS));
      s.angleDeg = Math.round((ang < 0 ? -1 : 1) * clamp(Math.abs(ang), 180 - BORDA_FOLGA_ANG, 180));
      return s;
    }
    if (Math.abs(ang) >= 55 && Math.abs(ang) < 120) {
      // laterais do chassi ou do para-choque, apontando para o lado (55°..110°)
      var ladoLat = ang < 0 ? -1 : 1;
      var fLat = clamp(f, BORDA_TRAS + 4, BORDA_FRENTE - 4);
      s.fwd = r1(fLat);
      s.lat = ladoLat * (fLat >= BARRA_IR_FWD_MIN ? BORDA_LAT_FRENTE : BORDA_LAT_TRAS);
      s.angleDeg = Math.round(ladoLat * clamp(Math.abs(ang), 55, 110));
      return s;
    }
    // frente (fwd 24) ou laterais do para-choque (lat ±18, fwd 18..24): ponto mais perto
    var lf = clamp(l, -BORDA_LAT_FRENTE, BORDA_LAT_FRENTE);
    var dFrente = Math.hypot(f - BORDA_FRENTE, l - lf);
    var lado = l < 0 ? -1 : 1;
    var fl = clamp(f, BARRA_IR_FWD_MIN, BORDA_FRENTE);
    var dLado = Math.hypot(f - fl, l - lado * BORDA_LAT_FRENTE);
    var lo, hi;
    if (dFrente <= dLado) {
      s.fwd = BORDA_FRENTE;
      s.lat = r1(lf);
      lo = -BORDA_FOLGA_ANG; hi = BORDA_FOLGA_ANG;
      if (lf >= 12) hi = 90;      // quina direita: pode virar até o lado
      if (lf <= -12) lo = -90;    // quina esquerda
    } else {
      s.fwd = r1(fl);
      s.lat = lado * BORDA_LAT_FRENTE;
      lo = lado > 0 ? 0 : -(90 + BORDA_FOLGA_ANG);
      hi = lado > 0 ? 90 + BORDA_FOLGA_ANG : 0;
    }
    s.angleDeg = Math.round(clamp(ang, lo, hi));
    return s;
  }

  // Encaixa a lista no chassi: distância na borda; IR na barra frontal, todos na mesma linha (fwd mediano).
  function encaixarNoChassi(list) {
    if (!Array.isArray(list)) return list;
    // IR traseiro (borda atrás, sumô): na beira de trás do chassi, com o mesmo espaço mínimo entre vizinhos
    var irsT = list.filter(function (s) { return ehIR(s) && ehTras(s); });
    if (irsT.length) {
      var ordT = irsT.slice().sort(function (a, b) { return (Number(a.lat) || 0) - (Number(b.lat) || 0); });
      ordT.forEach(function (s) { s.fwd = BORDA_TRAS; s.angleDeg = 0; s.lat = clamp(Number(s.lat) || 0, -IR_TRAS_LAT, IR_TRAS_LAT); });
      for (var kt = 1; kt < ordT.length; kt++) ordT[kt].lat = Math.max(ordT[kt].lat, ordT[kt - 1].lat + BARRA_IR_GAP);
      var sobraT = ordT[ordT.length - 1].lat - IR_TRAS_LAT;
      if (sobraT > 0) ordT.forEach(function (s) { s.lat -= sobraT; });
      irsT.forEach(function (s) { s.lat = r1(s.lat); });
    }
    var irs = list.filter(function (s) { return ehIR(s) && !ehTras(s); });
    if (irs.length) {
      var fs = irs.map(function (s) { return clamp(Number(s.fwd) || 22, BARRA_IR_FWD_MIN, BARRA_IR_FWD_MAX); }).sort(function (a, b) { return a - b; });
      var fBarra = r1(fs[Math.floor(fs.length / 2)]);
      irs.forEach(function (s) {
        s.fwd = fBarra;
        s.lat = clamp(Number(s.lat) || 0, -BARRA_IR_LAT, BARRA_IR_LAT);
        s.angleDeg = 0;
      });
      // espaço mínimo entre IR vizinhos (um componente não ocupa o lugar do outro)
      var ord = irs.slice().sort(function (a, b) { return a.lat - b.lat; });
      for (var k = 1; k < ord.length; k++) ord[k].lat = Math.max(ord[k].lat, ord[k - 1].lat + BARRA_IR_GAP);
      var sobra = ord[ord.length - 1].lat - BARRA_IR_LAT;
      if (sobra > 0) ord.forEach(function (s) { s.lat -= sobra; });
      if (ord[0].lat < -BARRA_IR_LAT) {
        var passo = ord.length > 1 ? (2 * BARRA_IR_LAT) / (ord.length - 1) : 0;
        ord.forEach(function (s, k2) { s.lat = -BARRA_IR_LAT + k2 * passo; });
      }
      irs.forEach(function (s) { s.lat = r1(s.lat); });
    }
    list.forEach(function (s) {
      if (ehDist(s)) encaixarDistNaBorda(s);
      else if (ehGyro(s)) { s.pin = 'I2C'; s.mode = 'gyro'; s.fwd = 0; s.lat = 0; s.angleDeg = 0; }
    });
    return list;
  }

  function contarSensores(list) {
    var c = { ir: 0, dist: 0, outros: 0, total: 0 };
    (list || []).forEach(function (s) {
      if (ehIR(s)) c.ir++;
      else if (ehDist(s)) c.dist++;
      else c.outros++;
      c.total++;
    });
    return c;
  }

  function normalizarOrcamento(o) {
    var src = o || {};
    function n(v, d, hi) {
      var x = Math.round(Number(v));
      return (v === null || v === undefined || v === '' || !isFinite(x)) ? d : clamp(x, 0, hi);
    }
    var r = {
      irMin: n(src.irMin, ORCAMENTO_PADRAO.irMin, IR_MAX_PINOS),
      irMax: n(src.irMax, ORCAMENTO_PADRAO.irMax, IR_MAX_PINOS),
      usMin: n(src.usMin, ORCAMENTO_PADRAO.usMin, US_MAX),
      usMax: n(src.usMax, ORCAMENTO_PADRAO.usMax, US_MAX)
    };
    if (r.irMax < r.irMin) r.irMax = r.irMin;
    if (r.usMax < r.usMin) r.usMax = r.usMin;
    return r;
  }

  function loadOrcamento() {
    try { return normalizarOrcamento(JSON.parse(localStorage.getItem(STORAGE_SENSORES) || 'null')); } catch (e) { return normalizarOrcamento(null); }
  }

  function saveOrcamento(o) {
    try { localStorage.setItem(STORAGE_SENSORES, JSON.stringify(normalizarOrcamento(o))); } catch (e) {}
  }

  // Pinos para sensores novos: dependem do driver de motor (Ponte H L298N ou shield AFMotor).
  function ctxPinos(af) {
    return {
      af: Boolean(af),
      trig: af ? 'D9' : 'D11',
      ecoPool: af ? ['D2', 'D13', 'D10', 'A5', 'A4', 'A3'] : ['D12', 'D7', 'D8', 'D13', 'D4', 'D3', 'D2'],
      irPool: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']
    };
  }

  function pinosUsados(list, cp) {
    var u = {};
    (list || []).forEach(function (s) { if (s.pin) u[s.pin] = true; });
    u[cp.trig] = true;
    if ((list || []).some(ehGyro)) { u.A4 = true; u.A5 = true; } // SDA e SCL do giroscópio no Uno/Nano
    (cp.af ? MOTOR_PINOS_AF : MOTOR_PINOS_PONTE_H).forEach(function (p) { u[p] = true; });
    return u;
  }

  function proximoPino(pool, usados) {
    for (var i = 0; i < pool.length; i++) if (!usados[pool[i]]) return pool[i];
    return null;
  }

  function pinosLivresTexto(list, cp) {
    var u = pinosUsados(list, cp);
    return {
      ir: cp.irPool.filter(function (p) { return !u[p]; }),
      eco: cp.ecoPool.filter(function (p) { return !u[p]; }),
      trig: cp.trig
    };
  }

  // Giroscópio MPU-6050 (I2C). No Uno e no Nano o I2C ocupa A4 e A5: quem estava neles muda de pino.
  function adicionarGiro(list, cp) {
    if (list.some(ehGyro)) return list;
    list.push({ typeId: 'mpu6050', pin: 'I2C', mode: 'gyro', fwd: 0, lat: 0, angleDeg: 0 });
    list.slice().forEach(function (s) {
      if (s.pin !== 'A4' && s.pin !== 'A5') return;
      var novo = proximoPino(ehDist(s) ? cp.ecoPool : cp.irPool, pinosUsados(list, cp));
      if (novo) s.pin = novo;
      else list.splice(list.indexOf(s), 1);
    });
    return list;
  }

  // Novo IR no maior vão lateral (ou por fora da fileira); rnd = sorteio ponderado, sem rnd = o maior vão.
  function adicionarIR(list, cp, rnd) {
    var pin = proximoPino(cp.irPool, pinosUsados(list, cp));
    if (!pin) return false;
    var irs = list.filter(function (s) { return ehIR(s) && !ehTras(s); });
    var lats = irs.map(function (s) { return Number(s.lat) || 0; }).sort(function (a, b) { return a - b; });
    var fwds = irs.map(function (s) { return Number(s.fwd) || 22; }).sort(function (a, b) { return a - b; });
    var fwd = fwds.length ? fwds[Math.floor(fwds.length / 2)] : 22;
    var lat = 0;
    if (lats.length) {
      var cands = [];
      var esq = lats[0];
      var dir = lats[lats.length - 1];
      if (esq - 4 > -LAT_MAX_SENSOR) cands.push({ lat: Math.max(-LAT_MAX_SENSOR, esq - 9), peso: esq + LAT_MAX_SENSOR });
      if (dir + 4 < LAT_MAX_SENSOR) cands.push({ lat: Math.min(LAT_MAX_SENSOR, dir + 9), peso: LAT_MAX_SENSOR - dir });
      for (var i = 0; i < lats.length - 1; i++) {
        var vao = lats[i + 1] - lats[i];
        if (vao >= 6) cands.push({ lat: (lats[i] + lats[i + 1]) / 2, peso: vao });
      }
      if (!cands.length) return false;
      var esc = cands[0];
      if (rnd) {
        var tot = cands.reduce(function (a, c) { return a + c.peso; }, 0);
        var sorteio = rnd() * tot;
        for (var k = 0; k < cands.length; k++) { sorteio -= cands[k].peso; if (sorteio <= 0) { esc = cands[k]; break; } }
      } else {
        cands.forEach(function (c) { if (c.peso > esc.peso) esc = c; });
      }
      lat = esc.lat;
    }
    list.push({ typeId: 'tcrt5000', pin: pin, mode: 'analog', fwd: fwd, lat: Math.round(lat * 2) / 2, angleDeg: 0 });
    return true;
  }

  // Novo ultrassom: completa o leque frente / diagonal esquerda / diagonal direita.
  function adicionarDist(list, cp, preset, rnd, simetrico) {
    var pin = proximoPino(cp.ecoPool, pinosUsados(list, cp));
    if (!pin) return false;
    var ds = list.filter(ehDist);
    var diag = pistaDeRumo(preset) ? 47 : (isLinePreset(preset) ? 18 : (preset === 'labirinto' ? 66 : 55));
    var latDiag = (isLinePreset(preset) && !pistaDeRumo(preset)) ? 10 : 16;
    var temC = ds.some(function (d) { return Math.abs(Number(d.angleDeg) || 0) <= 10; });
    var temE = ds.some(function (d) { var a = Number(d.angleDeg) || 0; return a < -10 && a > -55; });
    var temD = ds.some(function (d) { var a = Number(d.angleDeg) || 0; return a > 10 && a < 55; });
    var temLatE = ds.some(function (d) { var a = Number(d.angleDeg) || 0; return a <= -55 && a > -120; });
    var temLatD = ds.some(function (d) { var a = Number(d.angleDeg) || 0; return a >= 55 && a < 120; });
    var p;
    var tentarPar = function (p1, p2) {
      if (!simetrico) return false;
      var pin2 = proximoPino(cp.ecoPool, Object.assign(pinosUsados(list, cp), (function () { var u = {}; u[pin] = true; return u; })()));
      if (!pin2) return false;
      list.push({ typeId: 'hcsr04', pin: pin, mode: 'pulse', fwd: p1.fwd, lat: p1.lat, angleDeg: p1.angleDeg });
      list.push({ typeId: 'hcsr04', pin: pin2, mode: 'pulse', fwd: p2.fwd, lat: p2.lat, angleDeg: p2.angleDeg });
      return true;
    };
    if (!temC) p = { fwd: 24, lat: 0, angleDeg: 0 };
    else if (!temE && !temD && tentarPar({ fwd: 24, lat: -latDiag, angleDeg: -diag }, { fwd: 24, lat: latDiag, angleDeg: diag })) return true;
    else if (!temE) p = { fwd: 24, lat: -latDiag, angleDeg: -diag };
    else if (!temD) p = { fwd: 24, lat: latDiag, angleDeg: diag };
    else if (!temLatE && !temLatD && tentarPar({ fwd: 4, lat: -15, angleDeg: -85 }, { fwd: 4, lat: 15, angleDeg: 85 })) return true;
    else if (!temLatE) p = { fwd: 4, lat: -15, angleDeg: -85 };
    else if (!temLatD) p = { fwd: 4, lat: 15, angleDeg: 85 };
    else {
      var lado = (rnd ? rnd() : 0.5) < 0.5 ? -1 : 1;
      var angN = Math.round(25 + (rnd ? rnd() : 0.5) * 75);
      p = angN >= 55 ? { fwd: 4, lat: lado * 15, angleDeg: lado * angN } : { fwd: 24, lat: lado * (angN > 30 ? 16 : 10), angleDeg: lado * angN };
      if (tentarPar(p, { fwd: p.fwd, lat: -p.lat, angleDeg: -p.angleDeg })) return true;
    }
    list.push({ typeId: 'hcsr04', pin: pin, mode: 'pulse', fwd: p.fwd, lat: p.lat, angleDeg: p.angleDeg });
    return true;
  }

  // Remove um sensor da família: sorteado (mutação) ou o mais redundante (o mais colado a um vizinho).
  function removerDaFamilia(list, fam, rnd) {
    var idxs = [];
    list.forEach(function (s, i) { if (fam(s)) idxs.push(i); });
    if (!idxs.length) return false;
    var alvo = idxs[0];
    if (rnd) {
      alvo = idxs[Math.floor(rnd() * idxs.length)];
    } else {
      var chave = fam === ehDist
        ? function (s) { return Number(s.angleDeg) || 0; }
        : function (s) { return Number(s.lat) || 0; };
      var menor = Infinity;
      idxs.forEach(function (i) {
        var viz = Infinity;
        idxs.forEach(function (j) { if (j !== i) viz = Math.min(viz, Math.abs(chave(list[i]) - chave(list[j]))); });
        var custo = viz + Math.abs(chave(list[i])) * 0.01; // empate: tira o mais central, mantém a largura
        if (custo < menor) { menor = custo; alvo = i; }
      });
    }
    list.splice(alvo, 1);
    return true;
  }

  // ==================== SIMETRIA (dois olhos, dois ouvidos) ====================
  // Robô real é simétrico: cada sensor fora do centro tem o seu espelho (mesmo tipo, mesma distância da frente,
  // lado oposto, ângulo oposto, mesma altura), ou é um sensor CENTRAL (no eixo, olhando reto para frente/trás).
  var SIM_TOL_LAT = 2.5;  // ≈ 1,2 cm do eixo ainda é "central"
  var SIM_TOL_ANG = 8;
  var SIM_PAR_MAX = 14;   // custo máximo para dois sensores contarem como um par espelhado
  // Peso no máximo do controle = simetria OBRIGATÓRIA: layout torto não pode vencer
  // e o layout pedido pela IA é endireitado (sensor sem par vai para o eixo).
  var SIM_OBRIGATORIA = 150;
  var SIM_PEN_OBRIGATORIA = 5000;
  function simetriaObrigatoria(rc) { return (Number(rc && rc.penAssimetria) || 0) >= SIM_OBRIGATORIA; }

  function angNorm(a) {
    a = Number(a) || 0;
    while (a > 180) a -= 360;
    while (a < -180) a += 360;
    return a;
  }
  function ehCentral(s) {
    if (ehGyro(s)) return true;
    var a = Math.abs(angNorm(s.angleDeg));
    return Math.abs(Number(s.lat) || 0) <= SIM_TOL_LAT && (a <= SIM_TOL_ANG || a >= 180 - SIM_TOL_ANG);
  }
  function alturaSim(s) { return ehDist(s) ? alturaAtualCm(s) : 0; }
  // Quanto falta para B ser o espelho de A (0 = espelho perfeito).
  function custoEspelho(a, b) {
    return Math.abs((Number(a.fwd) || 0) - (Number(b.fwd) || 0)) +
      Math.abs((Number(a.lat) || 0) + (Number(b.lat) || 0)) +
      0.25 * Math.abs(angNorm((Number(a.angleDeg) || 0) + (Number(b.angleDeg) || 0))) +
      0.5 * Math.abs(alturaSim(a) - alturaSim(b));
  }
  // Pareia a lista: { pares: [[i, j, custo]], centrais: [i], orfaos: [i], desvio }.
  function parearSimetria(list) {
    var centrais = [], livres = [];
    (list || []).forEach(function (s, i) { if (ehCentral(s)) centrais.push(i); else livres.push(i); });
    var cands = [];
    for (var a = 0; a < livres.length; a++) {
      for (var b = a + 1; b < livres.length; b++) {
        var sa = list[livres[a]], sb = list[livres[b]];
        if (sa.typeId !== sb.typeId) continue;
        var c = custoEspelho(sa, sb);
        if (c <= SIM_PAR_MAX) cands.push([livres[a], livres[b], c]);
      }
    }
    cands.sort(function (x, y) { return x[2] - y[2]; });
    var usado = {}, pares = [], desvio = 0;
    cands.forEach(function (c) {
      if (usado[c[0]] || usado[c[1]]) return;
      usado[c[0]] = usado[c[1]] = true;
      pares.push(c);
      desvio += c[2];
    });
    var orfaos = livres.filter(function (i) { return !usado[i]; });
    return { pares: pares, centrais: centrais, orfaos: orfaos, desvio: desvio };
  }
  // Unidades de assimetria: 1 por sensor sem par (nem central) + desvio dos pares tortos (10 ≈ 1 órfão).
  function assimetriaSensores(list) {
    var p = parearSimetria(list || []);
    var u = p.orfaos.length + p.desvio / 10;
    return { unidades: Math.round(u * 100) / 100, orfaos: p.orfaos.length, pares: p.pares.length, centrais: p.centrais.length };
  }

  // Deixa a lista simétrica. IR da barra: espelha a fileira em torno do eixo (mantém espaçamento e limites).
  // Distância: pares viram espelhos exatos (média), centrais vão para o eixo; um sensor sem par ganha
  // o espelho (se houver pino e orçamento), vira central ou sai (se o orçamento deixar).
  function simetrizarSensores(list, ctx) {
    ctx = ctx || {};
    var out = list;
    var irs = out.filter(ehIR).sort(function (a, b) { return (Number(a.lat) || 0) - (Number(b.lat) || 0); });
    var latsIR = irs.map(function (s) { return Number(s.lat) || 0; });
    var nI = irs.length;
    // arredonda o módulo (Math.round puxa −x,x5 e +x,x5 para lados diferentes)
    function r1s(v) { return v < 0 ? -r1(-v) : r1(v); }
    irs.forEach(function (s, k) { s.lat = r1s((latsIR[k] - latsIR[nI - 1 - k]) / 2); });

    function resolver() {
      var ds = out.filter(ehDist);
      var p = parearSimetria(ds);
      p.pares.forEach(function (c) {
        var a = ds[c[0]], b = ds[c[1]];
        var lado = (Number(a.lat) || 0) < (Number(b.lat) || 0) ? -1 : 1;
        if (Math.abs((Number(a.lat) || 0) - (Number(b.lat) || 0)) < 0.5) lado = angNorm(a.angleDeg) < angNorm(b.angleDeg) ? -1 : 1;
        var f = r1(((Number(a.fwd) || 0) + (Number(b.fwd) || 0)) / 2);
        var L = (Math.abs(Number(a.lat) || 0) + Math.abs(Number(b.lat) || 0)) / 2;
        var A = (Math.abs(angNorm(a.angleDeg)) + Math.abs(angNorm(b.angleDeg))) / 2;
        a.fwd = b.fwd = f;
        a.lat = lado * r1(L); b.lat = -lado * r1(L);
        a.angleDeg = lado * Math.round(A); b.angleDeg = -lado * Math.round(A);
        if (typeof a.alturaCm === 'number' || typeof b.alturaCm === 'number') {
          a.alturaCm = b.alturaCm = Math.round((alturaAtualCm(a) + alturaAtualCm(b)) / 2);
        }
        encaixarDistNaBorda(a); encaixarDistNaBorda(b);
      });
      p.centrais.forEach(function (i) {
        var s = ds[i];
        s.lat = 0;
        s.angleDeg = Math.abs(angNorm(s.angleDeg)) >= 90 ? 180 : 0;
        encaixarDistNaBorda(s);
      });
      return { ds: ds, orfaos: p.orfaos.map(function (i) { return ds[i]; }) };
    }

    var r = resolver();
    var rnd = ctx.rnd || Math.random;
    var guarda = 0;
    while (r.orfaos.length && guarda++ < 8) {
      var o = r.orfaos[0];
      var nDist = r.ds.length;
      var centralIgual = r.ds.some(function (d) {
        return d !== o && ehCentral(d) && d.typeId === o.typeId && Math.abs(alturaSim(d) - alturaSim(o)) < 3 &&
          (Math.abs(angNorm(d.angleDeg)) >= 90) === (Math.abs(angNorm(o.angleDeg)) >= 90);
      });
      var ops = [];
      if (ctx.orc && ctx.cp && nDist + 1 <= ctx.orc.usMax && proximoPino(ctx.cp.ecoPool, pinosUsados(out, ctx.cp))) ops.push('espelhar');
      if (!centralIgual) ops.push('centralizar');
      if (ctx.orc && nDist - 1 >= ctx.orc.usMin) ops.push('remover');
      if (!ops.length) break; // sem saída: fica torto e a penalidade de assimetria cobra
      var op = ops[Math.floor(rnd() * ops.length)];
      if (op === 'espelhar') {
        var m = cloneSensorSpecs([o])[0];
        m.pin = proximoPino(ctx.cp.ecoPool, pinosUsados(out, ctx.cp));
        m.lat = -(Number(o.lat) || 0);
        m.angleDeg = -angNorm(o.angleDeg);
        encaixarDistNaBorda(m);
        out.push(m);
      } else if (op === 'centralizar') {
        o.lat = 0;
        o.angleDeg = Math.abs(angNorm(o.angleDeg)) >= 90 ? 180 : 0;
        encaixarDistNaBorda(o);
      } else {
        out.splice(out.indexOf(o), 1);
      }
      r = resolver();
    }
    return out;
  }

  // Mutação simétrica: o mesmo sorteio vale para os dois lados do par; central só anda para frente/trás.
  function mutarSimetrico(list, mutRate, ms, fwdDelta, spreadMult, angDelta) {
    var p = parearSimetria(list);
    var pequeno = list.length <= 4;
    function mexer(s, sinal, dF, dL, dA) {
      if (ehTras(s)) {
        // traseira: o par abre/fecha de lado; ultrassom de trás continua olhando para trás
        if (sinal) s.lat = sinal * Math.round(clamp(Math.abs(Number(s.lat) || 0) * spreadMult + dL, 0, IR_TRAS_LAT) * 10) / 10;
        if (ehDist(s) && sinal) s.angleDeg = sinal * Math.round(clamp(Math.abs(angNorm(s.angleDeg)) + dA, 150, 180));
        return;
      }
      var ehLatDist = ehDist(s) && Math.abs(angNorm(s.angleDeg)) >= 55;
      s.fwd = Math.round(clamp((Number(s.fwd) || 0) + fwdDelta + dF, ehLatDist ? -10 : 10, ehLatDist ? 16 : 32) * 10) / 10;
      if (sinal) {
        var L = Math.abs(Number(s.lat) || 0) * spreadMult + dL;
        s.lat = sinal * Math.round(clamp(L, 0, 28) * 10) / 10;
        var A = Math.abs(angNorm(s.angleDeg));
        // par pode fechar (10°: os dois olham o caminho) ou abrir até as laterais (90°, 100° = um pouco para trás).
        // Ultrassom que nasceu reto também pode começar a abrir (antes ficava preso em 0° para sempre).
        if (A > 5) s.angleDeg = sinal * Math.round(clamp(A + angDelta + dA, 10, 100));
        else if (ehDist(s) && abrePar) s.angleDeg = sinal * Math.round(clamp(15 + Math.abs(dA) * 3 + Math.random() * 30, 10, 100));
      }
    }
    var abrePar = false;
    p.pares.forEach(function (c) {
      if (!(Math.random() < mutRate || pequeno)) return;
      abrePar = Math.random() < 0.25;
      var dF = (Math.random() * 2 - 1) * 4.5 * ms;
      var dL = (Math.random() * 2 - 1) * 4.5 * ms;
      var dA = (Math.random() * 2 - 1) * 6 * ms;
      var a = list[c[0]], b = list[c[1]];
      var sa = (Number(a.lat) || 0) < (Number(b.lat) || 0) ? -1 : 1;
      mexer(a, sa, dF, dL, dA);
      mexer(b, -sa, dF, dL, dA);
    });
    p.centrais.concat(p.orfaos).forEach(function (i) {
      if (!(Math.random() < mutRate || pequeno)) return;
      var s = list[i];
      if (ehGyro(s)) return;
      var sinal = ehCentral(s) ? 0 : ((Number(s.lat) || 0) < 0 ? -1 : 1);
      mexer(s, sinal, (Math.random() * 2 - 1) * 4.5 * ms, (Math.random() * 2 - 1) * 4.5 * ms, (Math.random() * 2 - 1) * 6 * ms);
    });
    return encaixarNoChassi(list);
  }

  // Leva a lista para dentro do orçamento (tira acima do máximo, põe até o mínimo).
  function ajustarOrcamento(list, orc, cp, preset, simetrico) {
    var out = cloneSensorSpecs(list);
    if (!orc) return out;
    var guarda = 0;
    while (contarSensores(out).ir > orc.irMax && guarda++ < 30) removerDaFamilia(out, ehIR, null);
    while (contarSensores(out).dist > orc.usMax && guarda++ < 60) removerDaFamilia(out, ehDist, null);
    while (contarSensores(out).ir < orc.irMin && guarda++ < 90) { if (!adicionarIR(out, cp, null)) break; }
    while (contarSensores(out).dist < orc.usMin && guarda++ < 120) {
      if (!adicionarDist(out, cp, preset, null, Boolean(simetrico && contarSensores(out).dist + 2 <= orc.usMax))) break;
    }
    return out;
  }

  // O modelo de Lógica desta prova lê sensores de distância? (sem isso, ultrassom extra seria peso morto)
  function templateUsaDist(preset, env) {
    var kind = hybridKindForPreset(preset);
    if (kind === 'futebol') return true; // a bola só é vista pelo ultrassom
    if (kind === 'sumo') return true;
    return arenaHasObstacles(preset, env);
  }

  // Mutação de quantidade: +1/−1 IR ou ultrassom, sempre dentro do orçamento.
  function mutarQuantidade(list, orc, cp, preset, usaDist, simetrico) {
    var c = contarSensores(list);
    var ops = [];
    if (c.ir < orc.irMax) ops.push('+ir');
    if (c.ir > orc.irMin) ops.push('-ir');
    if (usaDist && c.dist < orc.usMax) ops.push('+us');
    if (c.dist > orc.usMin) ops.push('-us');
    // sumô: sensores na traseira (IR de borda atrás e ultrassom olhando para trás)
    var temIrT = list.some(function (s) { return ehIR(s) && ehTras(s); });
    var temUsT = list.some(function (s) { return ehDist(s) && ehTras(s); });
    if (preset === 'sumo' && !temIrT && c.ir + (simetrico ? 2 : 1) <= orc.irMax) ops.push('+irT');
    if (preset === 'sumo' && usaDist && !temUsT && c.dist < orc.usMax) ops.push('+usT');
    if (!ops.length) return list;
    var out = cloneSensorSpecs(list);
    var op = ops[Math.floor(Math.random() * ops.length)];
    if (op === '+irT') adicionarTras(out, cp, 'ir', simetrico);
    else if (op === '+usT') adicionarTras(out, cp, 'us', simetrico);
    else if (op === '+ir') adicionarIR(out, cp, Math.random);
    else if (op === '-ir') removerDaFamilia(out, ehIR, Math.random);
    else if (op === '+us') adicionarDist(out, cp, preset, Math.random, simetrico && c.dist + 2 <= orc.usMax);
    else if (simetrico) removerUnidadeDist(out, orc, Math.random);
    else removerDaFamilia(out, ehDist, Math.random);
    return encaixarNoChassi(out);
  }

  // Sensor novo na traseira: par de IR de borda (um em cada canto de trás) ou ultrassom central olhando para trás.
  function adicionarTras(list, cp, tipo, simetrico) {
    var usados = pinosUsados(list, cp);
    if (tipo === 'ir') {
      var p1 = proximoPino(cp.irPool, usados);
      if (!p1) return false;
      if (!simetrico) { list.push({ typeId: 'tcrt5000', pin: p1, mode: 'analog', fwd: BORDA_TRAS, lat: 0, angleDeg: 0 }); return true; }
      usados[p1] = true;
      var p2 = proximoPino(cp.irPool, usados);
      if (!p2) return false;
      list.push({ typeId: 'tcrt5000', pin: p1, mode: 'analog', fwd: BORDA_TRAS, lat: -12, angleDeg: 0 });
      list.push({ typeId: 'tcrt5000', pin: p2, mode: 'analog', fwd: BORDA_TRAS, lat: 12, angleDeg: 0 });
      return true;
    }
    var pu = proximoPino(cp.ecoPool, usados);
    if (!pu) return false;
    list.push({ typeId: 'hcsr04', pin: pu, mode: 'pulse', fwd: BORDA_TRAS, lat: 0, angleDeg: 180 });
    return true;
  }

  // Tira um ultrassom central ou um par inteiro; se o par não couber no mínimo, tira um e o outro vira central.
  function removerUnidadeDist(list, orc, rnd) {
    var ds = list.filter(ehDist);
    var p = parearSimetria(ds);
    var unidades = p.centrais.map(function (i) { return [i]; })
      .concat(p.orfaos.map(function (i) { return [i]; }))
      .concat(p.pares.map(function (c) { return [c[0], c[1]]; }));
    if (!unidades.length) return false;
    var u = unidades[Math.floor(rnd() * unidades.length)];
    var tirar = u.map(function (i) { return ds[i]; });
    if (tirar.length === 2 && ds.length - 2 < orc.usMin) {
      var fica = tirar.pop();
      fica.lat = 0;
      fica.angleDeg = Math.abs(angNorm(fica.angleDeg)) >= 90 ? 180 : 0;
      encaixarDistNaBorda(fica);
    }
    tirar.forEach(function (s) { list.splice(list.indexOf(s), 1); });
    return true;
  }

  // Resumo legível da mudança de sensores (ex.: "3→5 sensores (+2 IR)").
  function resumoSensores(base, novo) {
    var a = contarSensores(base);
    var b = contarSensores(novo);
    var partes = [];
    if (b.ir !== a.ir) partes.push((b.ir > a.ir ? '+' : '−') + Math.abs(b.ir - a.ir) + ' IR');
    if (b.dist !== a.dist) partes.push((b.dist > a.dist ? '+' : '−') + Math.abs(b.dist - a.dist) + ' US');
    if (b.outros !== a.outros) partes.push((b.outros > a.outros ? '+' : '−') + Math.abs(b.outros - a.outros) + ' outros');
    var porPino = {};
    (base || []).forEach(function (s) { porPino[s.pin] = s; });
    var movidos = 0;
    (novo || []).forEach(function (s) {
      var o = porPino[s.pin];
      if (o && (Math.abs((Number(o.fwd) || 0) - (Number(s.fwd) || 0)) > 0.6 || Math.abs((Number(o.lat) || 0) - (Number(s.lat) || 0)) > 0.6 ||
        Math.abs((Number(o.angleDeg) || 0) - (Number(s.angleDeg) || 0)) > 1.5)) movidos++;
    });
    var txt = '';
    if (partes.length) txt = a.total + '→' + b.total + ' sensores (' + partes.join(', ') + ')';
    if (movidos) txt += (txt ? ' · ' : '') + movidos + ' movido' + (movidos > 1 ? 's' : '');
    var supA = suporteCm(base), supB = suporteCm(novo);
    if (supA !== supB) {
      var tSup = !supA ? ('+ suporte frontal ' + String(supB).replace('.', ',') + ' cm')
        : (!supB ? '− suporte frontal' : ('suporte frontal ' + String(supA).replace('.', ',') + '→' + String(supB).replace('.', ',') + ' cm'));
      txt += (txt ? ' · ' : '') + tSup;
    }
    return {
      mudou: Boolean(txt),
      txt: txt,
      lista: (novo || []).map(function (s) { return s.pin + ' ' + s.typeId; }).join(', ')
    };
  }

  // Conjunto de sensores da Lógica evolutiva. Com "Sensores" marcado: mínimo útil do modelo da prova
  // (leque de ultrassons, 3 IR na linha), limitado pelo orçamento, e depois o próprio orçamento.
  function ensureSensorSetForHybrid(sensorsList, preset, allowAddSensors, env, orc, cp) {
    var hasObs = arenaHasObstacles(preset, env) || preset === 'futebol';
    var manterDist = Boolean(allowAddSensors && orc && orc.usMin > 0);
    var list = cloneSensorSpecs(sensorsList).filter(function (s) {
      return hasObs || manterDist || !ehDist(s);
    });
    if (!allowAddSensors) return list;
    cp = cp || ctxPinos(false);
    var capUs = orc ? orc.usMax : 3;
    var capIr = orc ? orc.irMax : 3;
    if (pistaDeRumo(preset) && capUs > 0) adicionarGiro(list, cp);
    var used = pinosUsados(list, cp);
    function nextDistPin() {
      var p = proximoPino(cp.ecoPool, used);
      if (p) used[p] = true;
      return p;
    }
    function pushDist(spec) {
      if (list.filter(ehDist).length >= capUs) return;
      var pin = nextDistPin();
      if (pin) list.push(Object.assign({ typeId: 'hcsr04', pin: pin, mode: 'pulse' }, spec));
    }
    var distSensors = list.filter(ehDist);
    if (isObstaclePreset(preset) || (isLinePreset(preset) && hasObs)) {
      if (distSensors.length < 3 && capUs >= 3) {
        var hasLeft = distSensors.some(function (s) { var a = Number(s.angleDeg) || 0; return a < -10 && a > -55; });
        var hasCenter = distSensors.some(function (s) { return Math.abs(Number(s.angleDeg) || 0) <= 10; });
        var hasRight = distSensors.some(function (s) { var a = Number(s.angleDeg) || 0; return a > 10 && a < 55; });
        var diagAng = pistaDeRumo(preset) ? 47 : (isLinePreset(preset) ? 18 : 66);
        var diagLat = (isLinePreset(preset) && !pistaDeRumo(preset)) ? 10 : 16;
        if (!hasCenter) pushDist({ fwd: 24, lat: 0, angleDeg: 0 });
        if (!hasLeft) pushDist({ fwd: 24, lat: -diagLat, angleDeg: -diagAng });
        if (!hasRight) pushDist({ fwd: 24, lat: diagLat, angleDeg: diagAng });
      }
    } else if (preset === 'futebol') {
      // bola: um ultrassom de cada lado da frente, levemente abertos (o lado mais perto diz para onde virar)
      if (!distSensors.some(function (s) { return (s.lat || 0) < 0 || (s.angleDeg || 0) < 0; })) pushDist({ fwd: 24, lat: -8, angleDeg: -8 });
      if (!distSensors.some(function (s) { return (s.lat || 0) > 0 || (s.angleDeg || 0) > 0; })) pushDist({ fwd: 24, lat: 8, angleDeg: 8 });
    } else if ((hasObs || preset === 'sumo') && !distSensors.length) {
      pushDist({ fwd: 24, lat: 0, angleDeg: 0 });
    }
    var irCount = list.filter(ehIR).length;
    if ((isLinePreset(preset) || preset === 'futebol') && irCount < 3) {
      ['A0', 'A1', 'A2'].forEach(function (pin, idx) {
        if (!used[pin] && irCount < Math.min(3, capIr)) {
          used[pin] = true;
          list.push({ typeId: 'tcrt5000', pin: pin, mode: 'analog', fwd: 22, lat: (idx - 1) * 16, angleDeg: 0 });
          irCount++;
        }
      });
    }
    if (orc) list = ajustarOrcamento(list, orc, cp, preset, simetriaObrigatoria(env && env.rewardCfg));
    return garantirVisaoFrontalDist(list, preset, env);
  }

  // Garante que provas de linha com obstáculos nunca percam cobertura frontal de distância
  // (evita cone cego em "V" aberto onde frente fica sempre 999).
  function garantirVisaoFrontalDist(list, preset, env) {
    if (!Array.isArray(list) || !isLinePreset(preset) || !arenaHasObstacles(preset, env)) return list;
    var ds = list.filter(function (s) { return ehDist(s) && !ehTras(s); });
    if (!ds.length) return list;
    var cobreFrente = ds.some(function (s) {
      return Math.abs(angNorm(s.angleDeg)) <= 20 && Math.abs(Number(s.lat) || 0) <= 13;
    });
    if (cobreFrente) return list;
    if (ds.length === 1) {
      ds[0].lat = 0;
      ds[0].angleDeg = 0;
      encaixarDistNaBorda(ds[0]);
      return list;
    }
    var ord = ds.slice().sort(function (a, b) {
      return (Math.abs(angNorm(a.angleDeg)) + Math.abs(Number(a.lat) || 0)) - (Math.abs(angNorm(b.angleDeg)) + Math.abs(Number(b.lat) || 0));
    });
    var s1 = ord[0], s2 = ord[1];
    var sign = (Number(s1.lat) || 0) <= (Number(s2.lat) || 0) ? -1 : 1;
    var ang = clamp(Math.round((Math.abs(angNorm(s1.angleDeg)) + Math.abs(angNorm(s2.angleDeg))) / 2), 12, 18);
    var lat = clamp(Math.round(((Math.abs(Number(s1.lat) || 0) + Math.abs(Number(s2.lat) || 0)) / 2) * 10) / 10, 6, 10);
    s1.lat = sign * lat; s2.lat = -sign * lat;
    s1.angleDeg = sign * ang; s2.angleDeg = -sign * ang;
    encaixarDistNaBorda(s1);
    encaixarDistNaBorda(s2);
    return list;
  }

  // Obstáculo NO CAMINHO a partir dos ultrassons: cada eco vira um ponto (à frente, ao lado) pela direção
  // do sensor; está no caminho se cair dentro da largura do robô (± CORREDOR_CM). Vale para sensor
  // central, par aberto (só um dos dois vê o bloco à frente) ou leque. f = distância à frente do mais perto.
  var CORREDOR_CM = 12;   // meia largura do robô (≈ 8 cm) + folga
  var CM_POR_UNID = 0.45; // posição dos sensores no chassi → cm
  function frenteLados(beams) {
    var f = 999, e = Infinity, d = Infinity, temE = false, temD = false, latE = 999, latD = 999;
    beams.forEach(function (b) {
      var cm = (typeof b.cm === 'number' && b.cm > 0) ? b.cm : 999;
      var ang = Number(b.ang) || 0;
      var angAbs = Math.abs(ang);
      if (cm < 999 && angAbs < 55) {
        var a = ang * Math.PI / 180;
        var frente = cm * Math.cos(a);
        var lado = (Number(b.lat) || 0) * CM_POR_UNID + cm * Math.sin(a);
        if (frente > 0 && Math.abs(lado) < CORREDOR_CM && frente < f) f = frente;
      }
      if (b.lat < 0 || (b.lat === 0 && ang < 0)) {
        temE = true; e = Math.min(e, cm);
        if (ang <= -55 && ang > -120) latE = Math.min(latE, cm);
      } else if (b.lat > 0 || (b.lat === 0 && ang > 0)) {
        temD = true; d = Math.min(d, cm);
        if (ang >= 55 && ang < 120) latD = Math.min(latD, cm);
      }
    });
    return { f: f, e: temE ? e : null, d: temD ? d : null, latE: latE, latD: latD };
  }
  // Lado do desvio: se um lado estiver apertado perto de parede/borda, escolhe o lado mais livre;
  // fora isso usa gene −1/1, ou o lado mais livre (>5 cm), ou 1 (determinístico entre voltas).
  function ladoDesvio(g, agent, fl) {
    if (fl.e !== null && fl.d !== null) {
      var minL = Math.min(fl.e, fl.d);
      if (minL < 55 && Math.abs(fl.e - fl.d) > 12) return fl.d > fl.e ? 1 : -1;
    }
    var lb = Math.round(Number(g.evadeLado) || 0);
    if (lb !== 0) return lb < 0 ? -1 : 1;
    if (fl.e !== null && fl.d !== null && Math.abs(fl.e - fl.d) > 5) return fl.d > fl.e ? 1 : -1;
    return 1;
  }

  function stepHybridAgent(agent, dtSec, env, preset) {
    var g = agent.genome;
    if (!g) return;
    var dtMs = dtSec * 1000;
    var irList = [];
    var distCm = 165;
    var usBeams = [];
    var useDist = arenaHasObstacles(preset, env) || preset === 'futebol';
    var maxAbsLat = 16;

    // sensores de trás: só o sumô sabe usar (borda atrás / rival atrás); nas outras modalidades são ignorados
    var irTras = [], usTras = [], usLadoE = 999, usLadoD = 999;
    var ehSumo = g._kind === 'sumo';
    for (var i = 0; i < agent.sensors.length; i++) {
      var s = agent.sensors[i];
      var tras = ehTras(s);
      if (tras && !ehSumo) continue;
      if (s.typeId === 'tcrt5000' || s.typeId === 'qtr1a') {
        var val = lerSensorKernel(agent, s, env).analog;
        if (tras) { irTras.push({ lat: s.lat || 0, val: val }); continue; }
        irList.push({ lat: s.lat || 0, val: val });
        if (Math.abs(s.lat || 0) > maxAbsLat) maxAbsLat = Math.abs(s.lat || 0);
      } else if (useDist && (s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80')) {
        var ang = Number(s.angleDeg) || 0;
        var lidoUs = lerSensorKernel(agent, s, env);
        // o mesmo número que lerCm() do código gerado devolve: pulso/58 (divisão inteira); sem eco no tempo limite = 999
        var c = (typeof lidoUs.pulsoUs === 'number' && lidoUs.pulsoUs > 0) ? (lidoUs.pulsoUs > 25000 ? 999 : Math.floor(lidoUs.pulsoUs / 58)) : lidoUs.cm;
        if (tras) { usTras.push(c); continue; }
        // sumô: ultrassom olhando a lateral (60° a 119°) não manda atacar reto; vira para o lado dele
        if (ehSumo && Math.abs(ang) >= SUMO_ANG_LADO) { if (ang < 0) usLadoE = Math.min(usLadoE, c); else usLadoD = Math.min(usLadoD, c); continue; }
        usBeams.push({ ang: ang, cm: c, lat: Number(s.lat) || 0 });
        if (c < distCm) distCm = c;
      }
    }

    var vE = 0, vD = 0;
    if (g._kind === 'line') {
      if (agent._evadeCooldownMs > 0) agent._evadeCooldownMs -= dtMs;
      var gyroSen = null;
      for (var gi = 0; gi < agent.sensors.length; gi++) {
        if (ehGyro(agent.sensors[gi])) { gyroSen = agent.sensors[gi]; break; }
      }
      var giroDeg = gyroSen ? (lerSensorKernel(agent, gyroSen, env).yawDeg || 0) : 0;
      var giroMax = g.giroMaxGraus || 135;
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
      // Desvio de obstáculo (igual ao código gerado): máquina de estados que continua lendo os sensores.
      // Obstáculo À FRENTE (sensor central, ou os dois do par vendo) dispara; no meio do contorno, outro
      // obstáculo à frente faz virar de novo; achar a linha na volta encerra na hora (sem pausa cega).
      var fl = frenteLados(usBeams);
      var distObs = g.distObsCm || 14;
      var obsFrente = useDist && fl.f > 0 && fl.f < distObs;
      var turnMs = g.evadeGiroMs || 300;
      if (!agent._evadeStep && obsFrente) {
        agent._evadeSide = ladoDesvio(g, agent, fl);
        agent._evadeStep = 1;
        agent._evadeMs = turnMs;
        agent._evadeViuLado = 0;
        agent._evadePassElapsed = 0;
      }
      if (agent._evadeStep) {
        var side = agent._evadeSide || 1;
        var st = agent._evadeStep;
        var passoMs = g.evadePassoMs || 820;
        // indo para fora ou no trecho paralelo: outro obstáculo à frente → vira mais para o lado do desvio;
        // voltando para a linha e o bloco ainda à frente → voltou cedo: retoma o paralelo e anda mais
        if ((st === 2 || st === 4) && obsFrente) { agent._evadeStep = st = 1; agent._evadeMs = turnMs; agent._evadeViuLado = 0; }
        else if (st === 6 && obsFrente) { agent._evadeStep = st = 7; agent._evadeMs = turnMs; }
        if ((st === 4 && agent._evadeMs < passoMs * 0.6 && ativos > 0) || ((st === 5 || st === 6) && ativos > 0)) {
          agent._evadeStep = 0; agent._ultimoLado = side; // volta cruzando a linha: alinhar girando para o lado do desvio
        } else {
          agent._evadeMs -= dtMs;
          var fim = agent._evadeMs <= 0;
          if (st === 1) { vE = side * 160; vD = -side * 160; if (fim) { agent._evadeStep = 2; agent._evadeMs = g.evadeSaidaMs || 500; } }
          else if (st === 2) { vE = 170; vD = 170; if (fim) { agent._evadeStep = 3; agent._evadeMs = turnMs; } }
          else if (st === 3) { vE = -side * 160; vD = side * 160; if (fim) { agent._evadeStep = 4; agent._evadeMs = passoMs; agent._evadeViuLado = 0; agent._evadePassElapsed = 0; } }
          else if (st === 4) {
            agent._evadePassElapsed = (agent._evadePassElapsed || 0) + dtMs;
            var cmLado = side > 0 ? fl.latE : fl.latD;
            if (!agent._evadeViuLado && cmLado < 34) agent._evadeViuLado = 1;
            if (agent._evadeViuLado === 1 && cmLado > 38 && agent._evadePassElapsed >= 200) {
              agent._evadeViuLado = 2;
              if (agent._evadeMs > 110) { agent._evadeMs = 110; fim = false; }
            } else if (agent._evadeViuLado === 1 && cmLado < 30 && agent._evadePassElapsed < passoMs + 600 && agent._evadeMs < 140) {
              agent._evadeMs = 140;
              fim = false;
            }
            vE = 170; vD = 170;
            if (fim) { agent._evadeStep = 5; agent._evadeMs = Math.round(turnMs * 0.9); }
          }
          else if (st === 5) { vE = -side * 155; vD = side * 155; if (fim) { agent._evadeStep = 6; agent._evadeMs = 1200; } }
          else if (st === 7) { vE = side * 160; vD = -side * 160; if (fim) { agent._evadeStep = 4; agent._evadeMs = Math.round(passoMs / 2); agent._evadeViuLado = 0; agent._evadePassElapsed = 0; } }
          else { vE = 160; vD = 160; if (fim) { agent._evadeStep = 0; agent._ultimoLado = -side; } }
          agent.leftPower = clamp(vE / 255, -1, 1);
          agent.rightPower = clamp(vD / 255, -1, 1);
          return;
        }
      }

      // Trava de curva (quina de 90°): só o IR de um lado vê a linha e o do meio não -> gira para esse
      // lado até o do meio achar a linha (limite 1,5 s). Igual ao código gerado.
      if (travaCurvaAtiva(g, irList)) {
        if (agent._curva) {
          agent._curvaMs -= dtMs;
          if (gyroSen && Math.abs(giroDeg) >= giroMax) {
            agent._ultimoLado = giroDeg > 0 ? -1 : 1;
            agent._curva = 0;
            agent._prevErr = 0;
          } else if (hasCenter || agent._curvaMs <= 0) {
            agent._curva = 0;
            agent._prevErr = 0;
          }
        }
        if (!agent._curva && !hasCenter && hasLeft !== hasRight) {
          agent._curva = hasRight ? 1 : -1;
          agent._ultimoLado = agent._curva;
          agent._curvaMs = 1500;
        }
        if (agent._curva) {
          if (agent._curva > 0) { vE = g.velPivoFrente; vD = -g.velPivoRe; } else { vE = -g.velPivoRe; vD = g.velPivoFrente; }
          agent.leftPower = clamp(vE / 255, -1, 1);
          agent.rightPower = clamp(vD / 255, -1, 1);
          return;
        }
      }
      if (ativos > 0) {
        agent._emGap = false;
        agent._lostMs = 0;
        if (gyroSen) agent._gyroZeroRad = agent.theta;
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
        } else {
          if (gyroSen && Math.abs(giroDeg) >= giroMax) {
            agent._ultimoLado = giroDeg > 0 ? -1 : 1;
          }
          if ((agent._ultimoLado || 1) >= 0) {
            vE = g.velPivoFrente; vD = -g.velPivoRe;
          } else {
            vE = -g.velPivoRe; vD = g.velPivoFrente;
          }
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
      var sBE = irList.some(function (x) { return x.lat < 0 && x.val < g.limite; });
      var sBD = irList.some(function (x) { return x.lat > 0 && x.val < g.limite; });
      var bordaTras = irTras.some(function (x) { return x.val < g.limite; });
      var rivalTras = usTras.some(function (c2) { return c2 > 0 && c2 < g.distAlvoCm; });
      if (agent._sPhase === 3 && agent._sTimer > 0 && bordaSumo) agent._sTimer = 0; // indo para frente e achou a borda na frente
      if (agent._sTimer > 0) {
        agent._sTimer -= dtMs;
        if (agent._sPhase === 1 && bordaTras) {
          // dando ré e o IR de trás viu a borda: para a ré e já vira
          agent._sPhase = 2; agent._sTimer = g.tempoGiroMs;
          vE = (agent._sGiro || 1) * g.velBusca; vD = -vE;
        } else if (agent._sPhase === 1) {
          vE = -g.velRe; vD = -g.velRe;
          // fim da ré: como no código gerado, já começa a girar neste mesmo passo
          if (agent._sTimer <= 0) { agent._sPhase = 2; agent._sTimer = g.tempoGiroMs; vE = (agent._sGiro || 1) * g.velBusca; vD = -vE; }
        }
        else if (agent._sPhase === 3) { vE = g.velAtaque; vD = g.velAtaque; if (agent._sTimer <= 0) agent._sPhase = 0; }
        else if (distCm > 0 && distCm < g.distAlvoCm) {
          // virando para dentro e o rival apareceu: interrompe a fuga e ataca
          agent._sTimer = 0; agent._sBuscando = false;
          vE = g.velAtaque; vD = g.velAtaque;
        } else { vE = (agent._sGiro || 1) * g.velBusca; vD = -vE; }
      } else if (bordaSumo) {
        agent._sPhase = 1; agent._sTimer = g.tempoReMs; agent._sBuscando = false;
        // foge para o lado oposto ao IR que viu o branco; de frente (os dois / o central): regra do gene
        agent._sGiro = (sBE && !sBD) ? 1 : ((sBD && !sBE) ? -1 : proximoLadoBusca(g, agent));
        vE = -g.velRe; vD = -g.velRe;
      } else if (bordaTras) {
        // borda atrás (o rival empurrou para trás): vai para frente
        agent._sPhase = 3; agent._sTimer = g.tempoReMs; agent._sBuscando = false;
        vE = g.velAtaque; vD = g.velAtaque;
      } else if (distCm > 0 && distCm < g.distAlvoCm) {
        agent._sBuscando = false;
        vE = g.velAtaque; vD = g.velAtaque;
      } else if (usLadoE < g.distAlvoCm || usLadoD < g.distAlvoCm || rivalTras) {
        // rival ao lado ou atrás: gira no eixo para ele (atrás: lado da última procura)
        agent._sBuscando = false;
        var vira = (usLadoE < g.distAlvoCm && usLadoE <= usLadoD) ? -1 : (usLadoD < g.distAlvoCm ? 1 : (agent._sLado || 1));
        vE = vira * g.velBusca; vD = -vE;
      } else {
        if (!agent._sBuscando) { agent._sBuscando = true; agent._sLado = proximoLadoBusca(g, agent); }
        var dentro = Math.trunc((g.velBusca * (g.arcoBusca !== undefined ? Math.round(g.arcoBusca) : -100)) / 100);
        if (agent._sLado > 0) { vE = g.velBusca; vD = dentro; } else { vE = dentro; vD = g.velBusca; }
      }
    } else {
      // Futebol: borda primeiro; depois a bola pelos ultrassons (lado mais perto); sem bola, gira e avança.
      var leftW = irList.some(function (x) { return x.lat <= 0 && x.val < g.limite; });
      var rightW = irList.some(function (x) { return x.lat > 0 && x.val < g.limite; });
      var cmBE = 999, cmBD = 999;
      usBeams.forEach(function (b) {
        var esq = b.lat < 0 || (b.lat === 0 && b.ang < 0);
        var dir = b.lat > 0 || (b.lat === 0 && b.ang > 0);
        if (!esq && !dir) { esq = dir = true; }
        if (esq) cmBE = Math.min(cmBE, b.cm);
        if (dir) cmBD = Math.min(cmBD, b.cm);
      });
      var distB = g.distBolaCm || 80;
      if (agent._fTimer > 0 && agent._fPhase !== 3) {
        agent._fTimer -= dtMs;
        if (agent._fPhase === 1) { vE = -g.velRe; vD = -g.velRe; if (agent._fTimer <= 0) { agent._fPhase = 2; agent._fTimer = g.tempoCurvaMs; } }
        else { vE = agent._fDir >= 0 ? g.velCurva : -g.velCurva; vD = -vE; }
      } else if (leftW || rightW) {
        agent._fPhase = 1; agent._fTimer = g.tempoReMs; agent._fBuscando = false;
        agent._fDir = (leftW && !rightW) ? 1 : ((rightW && !leftW) ? -1 : proximoLadoBusca(g, agent));
        vE = -g.velRe; vD = -g.velRe;
      } else if (Math.min(cmBE, cmBD) < distB) {
        agent._fPhase = 0; agent._fTimer = 0;
        agent._fBusca = 0;
        agent._fBuscando = false; agent._fVisto = true;
        agent._fLado = cmBE < cmBD ? -1 : 1;
        if (Math.abs(cmBE - cmBD) <= 6) { vE = g.velBase; vD = g.velBase; }
        else if (cmBE < cmBD) { vE = g.velBase - g.desvioBola; vD = g.velBase; }
        else { vE = g.velBase; vD = g.velBase - g.desvioBola; }
      } else if (agent._fPhase === 3 && agent._fTimer > 0) {
        agent._fTimer -= dtMs; // fase 3: avança procurando em outro lugar (a borda continua vigiada)
        vE = g.velBase; vD = g.velBase;
      } else {
        agent._fPhase = 0;
        if (!agent._fBuscando) {
          // procura nova: para o lado onde a bola sumiu (se acabou de vê-la) ou pela regra do gene
          agent._fBuscando = true;
          agent._fLadoProc = agent._fVisto ? (agent._fLado || 1) : proximoLadoBusca(g, agent);
          agent._fVisto = false;
        }
        agent._fBusca = (agent._fBusca || 0) + dtMs;
        var ladoB = agent._fLadoProc || 1;
        vE = ladoB * g.velBusca; vD = -ladoB * g.velBusca;
        if (agent._fBusca > (g.tempoBuscaMs || 900)) { agent._fBusca = 0; agent._fPhase = 3; agent._fTimer = 450; }
      }
    }

    agent.leftPower = clamp(vE / 255, -1, 1);
    agent.rightPower = clamp(vD / 255, -1, 1);
  }

  function detectMotorHeaderForCode(baseCode, sensors) {
    var usesAf = /\bAF_DCMotor\b/.test(baseCode || '');
    // Lista explícita de sensores: usa exatamente os IR dela (nenhum = nenhuma leitura, como no kernel).
    var irPins = Array.isArray(sensors)
      ? sensors.filter(ehIR)
      : [{ pin: 'A0', lat: -16 }, { pin: 'A1', lat: 0 }, { pin: 'A2', lat: 16 }];
    var usList = (sensors || []).filter(ehDist);
    var usPin = usList.length ? (usList[0].pin || 'D12') : null;
    var ecos = usList.map(function (s) { return String(s.pin || 'D12').replace(/^D/i, ''); });
    var trigPin = usesAf ? '9' : '11'; // shield AFMotor usa o D11 no PWM do motor 1
    if (ecos.indexOf(trigPin) !== -1) trigPin = '10';
    var echoNum = ecos.length ? ecos[0] : '12';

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

    return { irPins: irPins, usPin: usPin, usList: usList, hasGyro: (sensors || []).some(ehGyro), trigPin: trigPin, echoNum: echoNum, decls: decls, setupLines: setupLines, moverFn: moverFn };
  }

  // Trechos comuns do código gerado.
  function exprOu(pins, op) {
    return pins.length ? pins.map(function (p) { return '(analogRead(' + p + ') ' + op + ' limite)'; }).join(' || ') : 'false';
  }
  function numPino(pin) { return String(pin || 'D12').replace(/^D/i, ''); }
  // Ecos nomeados (ECHO, ou ECHO_1..N; com prefixo de setor: ECHO_E, ECHO_E1...).
  function nomearEcos(lista, base) {
    return lista.map(function (s, i) { return { nome: base + (lista.length > 1 ? (base === 'ECHO' ? '_' : '') + (i + 1) : ''), pino: numPino(s.pin) }; });
  }
  function exprMinCm(ecos) {
    var partes = ecos.map(function (e) { return 'lerCm(' + e.nome + ')'; });
    if (!partes.length) return '999';
    var expr = partes[partes.length - 1];
    for (var i = partes.length - 2; i >= 0; i--) expr = 'min(' + partes[i] + ', ' + expr + ')';
    return expr;
  }
  function ladoBuscaGene(g) { var lb = Math.round(Number(g.ladoBusca) || 0); return lb < 0 ? -1 : (lb > 0 ? 1 : 0); }
  var PROXIMO_LADO_FN = [
    '// lado da próxima procura sem pista dos sensores: fixo (ladoBusca) ou alternando',
    'int proximoLado() {',
    '  if (ladoBusca == 0) { alterna = -alterna; return alterna; }',
    '  return ladoBusca;',
    '}'
  ].join('\n');
  // Ultrassom HC-SR04 com pulso de disparo (vale no Arduino real); 999 = nada no alcance.
  var LER_CM_FN = [
    'int lerCm(int eco) {',
    '  digitalWrite(TRIG, LOW); delayMicroseconds(2);',
    '  digitalWrite(TRIG, HIGH); delayMicroseconds(10);',
    '  digitalWrite(TRIG, LOW);',
    '  long us = pulseIn(eco, HIGH, 25000);',
    '  if (us == 0) return 999;',
    '  return us / 58;',
    '}'
  ].join('\n');
  function declararEcos(lines, hw, ecos) {
    lines.push('const int TRIG = ' + hw.trigPin + ';');
    ecos.forEach(function (e) { lines.push('const int ' + e.nome + ' = ' + e.pino + ';'); });
    hw.setupLines.push('  pinMode(TRIG, OUTPUT);' + ecos.map(function (e) { return ' pinMode(' + e.nome + ', INPUT);'; }).join(''));
  }

  // A trava de curva precisa de um IR no meio e de IR dos lados.
  function travaCurvaAtiva(g, irs) {
    if (Math.round(Number(g && g.travaCurva) || 0) < 1) return false;
    var meio = false, lado = false;
    (irs || []).forEach(function (x) { if (Math.abs(x.lat || 0) <= 4) meio = true; else lado = true; });
    return meio && lado;
  }

  // ==================== MEMÓRIA DE RUMO (Slalom e Mapa Misto) ====================
  // O robô se perdia: desviava, ficava de costas e contornava a pista. Aqui ele guarda três coisas, todas
  // medidas por ele mesmo: o rumo da largada (giroscópio), quanto andou (velocidade dos motores × tempo) e
  // os últimos ecos do ultrassom como pontos no chão. Escolhe, entre 13 rumos de −90° a +90° da largada,
  // o mais perto da frente que esteja livre. No Misto, o chão diz se é linha ou campo (labirinto e cones).
  var ALCANCE_LADO_CM = 112; // da linha do meio até a faixa branca do campo infinito
  function codigoDeRumo(lines, hw, g, kind, mov, infinito) {
    var speedPx = (mov && mov.speedPx) || 142;
    var axle = (mov && typeof mov.axleFwd === 'number') ? mov.axleFwd : -10;
    var inercia = speedPx >= 240 ? 50 : speedPx >= 200 ? 60 : speedPx >= 160 ? 150 : 100;
    var irs = hw.irPins.slice().sort(function (a, b) { return (a.lat || 0) - (b.lat || 0); });
    var us = hw.usList.slice().sort(function (a, b) { return (Number(a.angleDeg) || 0) - (Number(b.angleDeg) || 0); });
    var ecos = nomearEcos(us, 'ECHO');
    var nIr = irs.length;
    var cm = function (v) { return (Math.round((Number(v) || 0) * CM_POR_UNID * 10) / 10).toFixed(1); };
    var latMax = irs.reduce(function (m, x) { return Math.max(m, Math.abs(x.lat || 0)); }, 1);

    lines.push(
      '// Memória de rumo: giroscópio MPU-6050 + ultrassons. lerGiroGraus() e zerarGiro() já existem no simulador.',
      '// No Arduino de verdade (biblioteca MPU6050_light), tire as barras destas linhas; direita é positivo:',
      '// #include <Wire.h>',
      '// #include <MPU6050_light.h>',
      '// MPU6050 mpu(Wire);',
      '// float giroZero = 0;',
      '// float lerGiroGraus() { mpu.update(); return giroZero - mpu.getAngleZ(); }',
      '// void zerarGiro() { mpu.update(); giroZero = mpu.getAngleZ(); }',
      '// e no setup(): Wire.begin(); mpu.begin(); delay(1000); mpu.calcOffsets();');
    declararEcos(lines, hw, ecos);
    lines.push('float cmPorSeg = ' + (speedPx * CM_POR_UNID).toFixed(1) + '; // velocidade com PWM 255: meça no seu robô');
    (GENOME_SPECS[kind] || []).forEach(function (sp) { if (sp.k !== 'kAcerto' || infinito) lines.push('int ' + sp.k + ' = ' + Math.round(g[sp.k] !== undefined ? g[sp.k] : sp.def) + ';'); });
    lines.push(
      'int inerciaMs = ' + inercia + ';      // tempo que o motor leva para responder',
      'float eixoCm = ' + cm(-axle) + ';     // do eixo das rodas ao centro do robô',
      'float limE = ' + (-ALCANCE_LADO_CM) + ';      // borda da esquerda e da direita (cm); o IR corrige ao ver o branco',
      'float limD = ' + ALCANCE_LADO_CM + ';',
      '// ecos guardados como pontos do chão, em cm a partir da largada',
      'int memX[16];', 'int memY[16];', 'int memR[16];', 'unsigned long memT[16];', 'int memN = 0;',
      'int livre[13];              // quanto dá para andar em cada rumo, de -90 a +90 graus',
      'int pena[13];',
      'float px = 0;', 'float py = 0;', 'float cx = 0;', 'float cy = 0;',
      'float rumo = 0;', 'float seno = 0;', 'float cosseno = 1;', 'float velCmd = 0;', 'float velEst = 0;',
      'float maisPerto = 999;', 'float ladoX = 0;', 'float dt = 0;',
      'float trim = 0;             // diferença entre os dois motores, aprendida andando',
      'int lado = 0;               // contornando pela esquerda (-1), pela direita (1) ou nada (0)',
      'int alvo = 0;', 'int rumoFinal = 0;', 'int folgaFrente = 0;', 'int perto = 999;',
      'unsigned long reAte = 0;', 'unsigned long antes = 0;');
    if (kind === 'campo' && !infinito) lines.push('int chegou = 0;');
    if (infinito) lines.push('float ajuste = 0;           // correção do giroscópio, em graus', 'float fixoX = 0;            // onde viu uma borda pela última vez');
    if (kind === 'misto') {
      lines.push(
        'int modo = 0;               // 0 trecho de linha, 1 campo (labirinto e cones)',
        'int estado = 0;             // na linha: 0 segue, 1 volta para a linha lembrada, 2 procura a linha',
        'float yLinha = 0;', 'int ladoBusca = 1;', 'int ultimoLado = 1;', 'int erroAnterior = 0;',
        'unsigned long semLinha = 0;', 'unsigned long escuroDesde = 0;', 'unsigned long claroDesde = 0;', 'unsigned long estadoDesde = 0;', 'unsigned long virouEm = 0;');
    }
    hw.setupLines.push('  zerarGiro();');
    lines.push('', 'void setup() {', hw.setupLines.join('\n'), '}', '', hw.moverFn.join('\n'), '',
      'void andar(int e, int d) {',
      '  e = constrain(e, -255, 255);',
      '  d = constrain(d, -255, 255);',
      '  velCmd = (e + d) / 2.0;',
      '  mover(e, d);',
      '}',
      'int lerCm(int eco) {',
      '  digitalWrite(TRIG, LOW); delayMicroseconds(2);',
      '  digitalWrite(TRIG, HIGH); delayMicroseconds(10);',
      '  digitalWrite(TRIG, LOW);',
      '  long us = pulseIn(eco, HIGH, 9000);   // 9 ms = 155 cm: mais longe que isso não interessa',
      '  if (us == 0) return 999;',
      '  return us / 58;',
      '}',
      '// guarda o eco como ponto e apaga os pontos que este feixe atravessou',
      'void guardar(int cm, float fx, float fy, float ang) {',
      '  float a = (rumo + ang) * 0.01745;',
      '  float ca = cos(a);',
      '  float sa = sin(a);',
      '  float ox = cx + fx * cosseno - fy * seno;',
      '  float oy = cy + fx * seno + fy * cosseno;',
      '  int lim = min(cm, 150) + 12;',
      '  int k = memN;',
      '  for (int i = 0; i < 16; i++) {',
      '    if (memT[i] == 0) { k = i; continue; }',
      '    float dx = memX[i] - ox;',
      '    float dy = memY[i] - oy;',
      '    float ao = dx * ca + dy * sa;',
      '    if (ao > 0 && ao < lim && abs(dy * ca - dx * sa) < ao * limpaPct / 100.0 + 2) { memT[i] = 0; k = i; }',
      '  }',
      '  if (cm < alcanceCm + 20) {',
      '    if (k == memN) memN = (memN + 1) % 16;',
      '    memX[k] = ox + (cm + fundoCm) * ca;',
      '    memY[k] = oy + (cm + fundoCm) * sa;',
      '    memR[k] = folgaCm + cm * abertura / 100;',
      '    memT[k] = millis();',
      '  }',
      '}',
      '// escolhe o rumo livre mais perto do alvo (0 = a frente da largada)',
      'void escolherRumo() {',
      '  unsigned long agora = millis();',
      '  unsigned long validade = memoriaMs;',
      '  if (lado != 0) validade = validade * mLado / 10;   // contornando, lembra da parede por mais tempo',
      '  maisPerto = 999;',
      '  for (int k = 0; k < 13; k++) {',
      '    float sk = sin((k * 15 - 90) * 0.01745);',
      '    livre[k] = alcanceCm;',
      '    pena[k] = 0;',
      '    if (sk > 0.1 && (limD - 12 - cy) / sk < livre[k]) livre[k] = max(0, (limD - 12 - cy) / sk);',
      '    if (sk < -0.1 && (limE + 12 - cy) / sk < livre[k]) livre[k] = max(0, (limE + 12 - cy) / sk);',
      '  }',
      '  for (int i = 0; i < 16; i++) {',
      '    if (memT[i] == 0) continue;',
      '    if (agora - memT[i] > validade) { memT[i] = 0; continue; }',
      '    float dx = memX[i] - cx;',
      '    float dy = memY[i] - cy;',
      '    float d = sqrt(dx * dx + dy * dy);',
      '    int raio = memR[i];',
      '    if (d < maisPerto) maisPerto = d;',
      '    if (d > alcanceCm + raio) continue;',
      '    float ang = atan2f(dy, dx) * 57.3;',
      '    float meia = d <= raio ? 80 : atan2f(raio, sqrt(d * d - raio * raio)) * 57.3;',
      '    if (d < colaCm) meia = min(85.0, meia + (colaCm - d) * colaGraus / 10.0);   // colado: anda de lado, junto da parede',
      '    int de = max(0, (int)((ang - meia + 90) / 15 + 0.999));',
      '    int ate = min(12, (int)((ang + meia + 90) / 15));',
      '    int f = max(0, d - raio);',
      '    for (int k = de; k <= ate; k++) { if (f < livre[k]) livre[k] = f; }',
      '    raio = raio + macioCm;',
      '    if (d > alcanceCm) continue;',
      '    meia = d <= raio ? 85 : atan2f(raio, sqrt(d * d - raio * raio)) * 57.3;',
      '    de = max(0, (int)((ang - meia + 90) / 15 + 0.999));',
      '    ate = min(12, (int)((ang + meia + 90) / 15));',
      '    int pm = pesoMacio * (alcanceCm - d) / alcanceCm;',
      '    for (int k = de; k <= ate; k++) { if (pm > pena[k]) pena[k] = pm; }',
      '  }',
      '  // memória de lado: contornando, só troca quando a frente abre, quando já passou ou na borda',
      '  int kA = constrain((int)((alvo + 97) / 15), 0, 12);',
      '  if (lado != 0 && (livre[kA] >= alcanceCm * soltaPct / 100 || cx - ladoX > 25)) lado = 0;',
      '  if (lado != 0) alvo = 0;',
      '  if (lado > 0 && limD - cy < 22) lado = -1;',
      '  else if (lado < 0 && cy - limE < 22) lado = 1;',
      '  float melhor = 99999;',
      '  int anterior = rumoFinal;',
      '  for (int k = 0; k < 13; k++) {',
      '    int h = k * 15 - 90;',
      '    float c = pena[k] + (alcanceCm - livre[k]) * pesoLivre / 10.0 + abs(h - alvo) + abs(h - anterior) * pesoTroca / 100.0;',
      '    if (lado != 0 && (h - alvo) * lado < 0) c = c + pesoLado;',
      '    if (livre[k] < curtoCm) c = c + (curtoCm - livre[k]) * 20;   // rumo que acaba logo ali não leva a nada',
      '    if (c < melhor) { melhor = c; rumoFinal = h; folgaFrente = livre[k]; }',
      '  }',
      '  if (lado == 0 && livre[kA] < 45) {',
      '    ladoX = cx;',
      '    if (rumoFinal - alvo >= 25) lado = 1;',
      '    else if (rumoFinal - alvo <= -25) lado = -1;',
      '  }',
      '}',
      infinito ? [
        '// a faixa branca fica sempre no mesmo lugar: ao vê-la, acerta a posição e o desvio do giroscópio',
        'void acertar(float falta) {',
        '  if (cx - fixoX > 40) {',
        '    ajuste += constrain(falta / (cx - fixoX) * 57.3 * kAcerto / 100.0, -10, 10);',
        '    fixoX = cx;',
        '  }',
        '  py += falta;',
        '  cy += falta;',
        '}',
        'void acertarNaBorda() {',
        '  float real = limD;',
        '  if (cy < -30 || (cy < 30 && rumo < 0)) real = limE;',
        '  acertar(real - (cy + 10 * seno));',
        '}'].join('\n') : '',
      'void navegar() {',
      '  escolherRumo();',
      '  int mira = rumoFinal;',
      '  if (lado == 0 && abs(rumoFinal - alvo) <= 8) mira = alvo;   // livre: usa o alvo exato, sem arredondar',
      '  if (abs(rumoFinal) >= 75 && maisPerto < afastaCm) mira = rumoFinal > 0 ? 105 : -105;   // raspando na parede: abre um pouco',
      '  float erro = mira - rumo;',
      '  if (abs(erro) < 25 && millis() >= reAte) trim = constrain(trim + erro * dt * kTrim / 10.0, -60, 60);',
      '  int giro = constrain(erro * kRumo / 100.0 + trim, -velGiro, velGiro);',
      '  int v = velBase;',
      '  if (abs(erro) > 40 || folgaFrente < freioCm || maisPerto < beiraCm) v = min(velBase, velCurva);',
      '  if (abs(erro) > 70 || (abs(erro) > 20 && folgaFrente < 12)) v = 0;',
      '  if (perto < reCm) reAte = millis() + reMs;',
      '  if (millis() < reAte) v = -velCurva;',
      '  andar(v + giro, v - giro);',
      '}',
      '',
      'void loop() {',
      '  unsigned long agora = millis();',
      '  dt = (agora - antes) / 1000.0;',
      '  if (antes == 0 || dt > 0.3) dt = 0;',
      '  antes = agora;',
      '  // onde estou: rumo do giroscópio e distância pela velocidade dos motores',
      '  rumo = lerGiroGraus()' + (infinito ? ' + ajuste' : '') + ';',
      '  seno = sin(rumo * 0.01745);',
      '  cosseno = cos(rumo * 0.01745);',
      '  velEst += (velCmd - velEst) * min(1.0, dt * 1000.0 / inerciaMs);',
      '  px += velEst / 255.0 * cmPorSeg * dt * cosseno;',
      '  py += velEst / 255.0 * cmPorSeg * dt * seno;',
      '  cx = px + eixoCm * cosseno;',
      '  cy = py + eixoCm * seno;');
    us.forEach(function (u, i) {
      lines.push('  int cm' + (i + 1) + ' = lerCm(' + ecos[i].nome + ');',
        '  guardar(cm' + (i + 1) + ', ' + cm(u.fwd) + ', ' + cm(u.lat) + ', ' + (Math.round(Number(u.angleDeg) || 0)) + ');');
    });
    var frontais = us.map(function (u, i) { return Math.abs(Number(u.angleDeg) || 0) < 50 ? 'cm' + (i + 1) : null; }).filter(Boolean);
    lines.push('  perto = 999;');
    frontais.forEach(function (v) { lines.push('  if (' + v + ' < perto) perto = ' + v + ';'); });

    if (kind === 'campo') {
      lines.push('  int branco = 0;');
      irs.forEach(function (x) { lines.push('  if (analogRead(' + x.pin + ') < limite) branco++;'); });
      if (!infinito) {
        lines.push(
          '  // faixa branca do fundo, de frente e longe da largada: chegou',
          '  if (branco > 0 && abs(rumo) < 60 && px > 250) chegou = 1;',
          '  if (chegou == 1) { andar(0, 0); return; }');
      }
      lines.push(
        infinito ? '  if (branco > 0) acertarNaBorda();'
          : '  if (branco > 0) { if (rumo < 0) limE = cy + 10 * seno; else limD = cy + 10 * seno; }',
        '  alvo = constrain((centroCm - cy) * kCentro / 10.0, -60, 60);',
        '  navegar();',
        '}');
      return lines.join('\n');
    }

    lines.push('  int ativos = 0;', '  int soma = 0;');
    irs.forEach(function (x) { lines.push('  if (analogRead(' + x.pin + ') > limite) { ativos++; soma += ' + Math.round((x.lat || 0) / latMax * 100) + '; }'); });
    lines.push(
      '  // que chão é este? Todo escuro = labirinto ou cones; claro longe das bordas = trecho de linha',
      '  if (ativos < ' + nIr + ') escuroDesde = 0; else if (escuroDesde == 0) escuroDesde = agora;',
      '  if (modo == 0 && escuroDesde > 0 && agora - escuroDesde >= (unsigned long)trocaMs) {',
      '    modo = 1; estado = 0; lado = 0; claroDesde = 0; limE = -' + ALCANCE_LADO_CM + '; limD = ' + ALCANCE_LADO_CM + ';',
      '  }',
      '  if (modo == 1) {',
      '    if (ativos == ' + nIr + ') claroDesde = 0;',
      '    else if (abs(cy) > 78) { if (rumo * cy > 0) acertarNaBorda(); }',
      '    else if (claroDesde == 0) claroDesde = agora;',
      '    if (claroDesde > 0 && agora - claroDesde >= 60) { modo = 0; estado = 2; lado = 0; ladoBusca = cy > 0 ? -1 : 1; estadoDesde = agora; }',
      '    else { alvo = constrain((centroCm - cy) * kCentro / 10.0, -60, 60); navegar(); return; }',
      '  }',
      '  // saiu do campo: atravessa a pista até achar a linha, indo e voltando entre as bordas',
      '  if (estado == 2) {',
      '    if (ativos > 0) { estado = 1; yLinha = cy + 10 * seno; estadoDesde = agora; lado = 0; }',
      '    else {',
      '      limE = -300; limD = 300;',
      '      // chegou à borda (pela conta ou porque o ultrassom vê a parede): procura para o outro lado',
      '      int k = 1;',
      '      if (ladoBusca > 0) k = 11;',
      '      if (livre[k] < viraCm && agora - virouEm > 900) {',
      '        float falta = ladoBusca * (132 - 0.97 * (livre[k] + folgaCm)) - cy;',
      '        if (abs(falta) < 70) acertar(falta);   // longe demais: era um obstáculo, não a parede',
      '        ladoBusca = -ladoBusca; virouEm = agora;',
      '      }',
      '      else if (agora - virouEm > 900) { if (cy > 84) ladoBusca = -1; else if (cy < -84) ladoBusca = 1; }',
      '      alvo = ladoBusca * 70; navegar(); return;',
      '    }',
      '  }',
      '  // obstáculo na linha: guarda onde ela está e contorna',
      '  if (estado == 0 && abs(rumo) < 35 && perto < 60) {',
      '    escolherRumo();',
      '    if (livre[6] < distObsCm) { estado = 1; yLinha = cy; estadoDesde = agora; }',
      '  }',
      '  if (estado == 1) {',
      '    alvo = constrain((yLinha - py) * kVolta / 10.0, -60, 60);',
      '    navegar();',
      '    int achou = ativos > 0 && ativos < ' + nIr + ' && abs(rumo) < 40 && livre[6] > distObsCm && abs(yLinha - cy) < 14;',
      '    if (!achou && agora - estadoDesde <= 4000) return;',
      '    estado = 0; lado = 0; semLinha = 0; erroAnterior = 0; ultimoLado = yLinha > cy ? 1 : -1;',
      '  }',
      '  // segue a linha; a pista nunca volta, então de costas ele gira para a frente da largada',
      '  if (ativos > 0) {',
      '    semLinha = 0;',
      '    int erro = soma / ativos;',
      '    if (abs(erro) >= 5) ultimoLado = erro > 0 ? 1 : -1;',
      '    int corr = (erro * kp) / 100 + ((erro - erroAnterior) * kd) / 100;',
      '    erroAnterior = erro;',
      '    if (rumo > 115) andar(-velPivoRe, velPivoFrente);',
      '    else if (rumo < -115) andar(velPivoFrente, -velPivoRe);',
      '    else andar(velLinha + corr, velLinha - corr);',
      '  } else {',
      '    if (semLinha == 0) semLinha = agora;',
      '    if (rumo > 60) ultimoLado = -1; else if (rumo < -60) ultimoLado = 1;',
      '    if (agora - semLinha <= (unsigned long)tempoGapMs) andar(velLinha, velLinha);',
      '    else if (ultimoLado > 0) andar(velPivoFrente, -velPivoRe);',
      '    else andar(-velPivoRe, velPivoFrente);',
      '  }',
      '}');
    return lines.join('\n');
  }

  // mov: { speedPx, axleFwd } do robô que vai rodar o código (só a memória de rumo usa).
  function compileHybridPolicyToArduino(genome, baseCode, preset, sensors, tagNote, env, mov) {
    var kind = (genome && genome._kind) || hybridKindForPreset(preset);
    var g = genome || defaultGenomeForPreset(preset);
    var hw = detectMotorHeaderForCode(baseCode, sensors);
    // sensores de trás: só o sumô usa; nas outras modalidades ficam fora do código (como no modelo interno)
    var irTrasHw = hw.irPins.filter(ehTras);
    var usTrasHw = (hw.usList || []).filter(ehTras);
    hw.irPins = hw.irPins.filter(function (x) { return !ehTras(x); });
    hw.usList = (hw.usList || []).filter(function (x) { return !ehTras(x); });
    hw.usPin = hw.usList.length ? (hw.usList[0].pin || 'D12') : null;
    var lines = ['// ' + (tagNote || ('Otimizado RoboStorm - ' + preset))];
    lines = lines.concat(hw.decls, '');

    if (kind === 'campo' || kind === 'misto') return codigoDeRumo(lines, hw, g, kind, mov, Boolean(env && env.infinito));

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
      var comTrava = travaCurvaAtiva(g, hw.irPins);
      if (comTrava) lines.push('int curva = 0;            // trava de curva: -1 girando à esquerda, 1 à direita', 'unsigned long curvaFim = 0;');
      if (hw.hasGyro) lines.push('int giroMaxGraus = ' + (g.giroMaxGraus || 135) + '; // MPU-6050: impede acumular 180° e voltar pela mesma linha');
      var allowLineUs = Boolean(hw.usPin && arenaHasObstacles(preset, env));
      var ecosLinha = allowLineUs ? nomearEcos(hw.usList, 'ECHO') : [];
      if (allowLineUs) {
        declararEcos(lines, hw, ecosLinha);
        var evLb = Math.round(Number(g.evadeLado) || 0);
        lines.push(
          'int distObsCm = ' + (g.distObsCm || 14) + ';',
          'int corredorCm = ' + CORREDOR_CM + '; // meia largura do robô + folga',
          'int giroDesvioMs = ' + (g.evadeGiroMs || 300) + ';',
          'int saidaDesvioMs = ' + (g.evadeSaidaMs || 500) + ';',
          'int passoDesvioMs = ' + (g.evadePassoMs || 820) + ';',
          'int ladoDesvioGene = ' + (evLb < 0 ? -1 : (evLb > 0 ? 1 : 0)) + '; // -1 esquerda, 1 direita, 0 lado mais livre (determinístico)',
          'int desvio = 0;          // etapa do contorno (0 = seguindo linha)',
          'int ladoDesvio = 1;',
          'int desvioViuLado = 0;',
          'unsigned long desvioInicio4 = 0;',
          'unsigned long desvioFim = 0;'
        );
      }
      lines.push('', 'void setup() {', hw.setupLines.join('\n'), '}', '', hw.moverFn.join('\n'), '');
      if (allowLineUs) lines.push(LER_CM_FN, '');
      lines.push('void loop() {');
      lines.push('  int ativos = 0, temEsq = 0, temCen = 0, temDir = 0;', '  int soma = 0;');
      for (var ri = 0; ri < pinArr.length; ri++) {
        var latRi = hw.irPins[ri] ? (hw.irPins[ri].lat || 0) : 0;
        var sideFlag = latRi < -4 ? ' temEsq = 1;' : (latRi > 4 ? ' temDir = 1;' : ' temCen = 1;');
        lines.push('  if (analogRead(' + pinArr[ri] + ') > limite) { soma += ' + wArr[ri] + '; ativos++;' + sideFlag + ' }');
      }
      if (allowLineUs) {
        // classifica os ultrassons: à frente (|ângulo| ≤ 25°), esquerda, direita (lido uma vez por volta)
        var usL = hw.usList.map(function (u, i) { return { u: u, e: ecosLinha[i], v: 'cm' + (i + 1) }; });
        usL.forEach(function (x) { lines.push('  int ' + x.v + ' = lerCm(' + x.e.nome + ');'); });
        var minDe = function (arr) {
          if (!arr.length) return '999';
          var ex = arr[arr.length - 1].v;
          for (var k2 = arr.length - 2; k2 >= 0; k2--) ex = 'min(' + arr[k2].v + ', ' + ex + ')';
          return ex;
        };
        var cE = usL.filter(function (x) { var l = Number(x.u.lat) || 0, a = Number(x.u.angleDeg) || 0; return l < 0 || (l === 0 && a < 0); });
        var cD = usL.filter(function (x) { var l = Number(x.u.lat) || 0, a = Number(x.u.angleDeg) || 0; return !(l < 0 || (l === 0 && a < 0)) && (l > 0 || a > 0); });
        var cLatE = usL.filter(function (x) { var a = Number(x.u.angleDeg) || 0; return a <= -55 && a > -120; });
        var cLatD = usL.filter(function (x) { var a = Number(x.u.angleDeg) || 0; return a >= 55 && a < 120; });
        lines.push(
          '  // obstáculo NO CAMINHO: cada eco vira um ponto (à frente, ao lado) pela direção do sensor;',
          '  // conta se cair dentro da largura do robô (corredorCm)',
          '  float frente = 999;');
        usL.forEach(function (x) {
          var a = Number(x.u.angleDeg) || 0;
          if (Math.abs(a) >= 55) return;
          var rad = a * Math.PI / 180;
          var cosA = Math.round(Math.cos(rad) * 1000) / 1000, sinA = Math.round(Math.sin(rad) * 1000) / 1000;
          var latCm = Math.round((Number(x.u.lat) || 0) * CM_POR_UNID * 10) / 10;
          lines.push('  if (' + x.v + ' < 999) { float fr = ' + x.v + ' * ' + cosA.toFixed(3) + '; float la = ' + latCm.toFixed(1) + ' + ' + x.v + ' * ' + sinA.toFixed(3) +
            '; if (fr > 0 && abs(la) < corredorCm && fr < frente) frente = fr; }');
        });
        lines.push(
          '  int livreE = ' + (cE.length ? minDe(cE) : '999') + ';',
          '  int livreD = ' + (cD.length ? minDe(cD) : '999') + ';',
          '  int latE = ' + (cLatE.length ? minDe(cLatE) : '999') + ';',
          '  int latD = ' + (cLatD.length ? minDe(cLatD) : '999') + ';',
          '  bool obsFrente = frente > 0 && frente < distObsCm;',
          '  unsigned long agora = millis();',
          '  if (desvio == 0 && obsFrente) {',
          '    // lado: se um lado estiver perto de parede/obstaculo (<55 cm), escolhe sempre o mais livre; fora isso usa gene ou diferenca >5 cm',
          (cE.length && cD.length)
            ? '    if (min(livreE, livreD) < 55 && abs(livreE - livreD) > 12) ladoDesvio = livreD > livreE ? 1 : -1;'
            : '    if (false) {}',
          '    else if (ladoDesvioGene != 0) ladoDesvio = ladoDesvioGene;',
          (cE.length && cD.length)
            ? '    else if (abs(livreE - livreD) > 5) ladoDesvio = livreD > livreE ? 1 : -1;'
            : '    // (sem ultrassom dos dois lados: não há lado mais livre para comparar)',
          '    else { ladoDesvio = 1; }',
          '    desvio = 1; desvioFim = agora + giroDesvioMs; desvioViuLado = 0;',
          '  }',
          '  if (desvio > 0) {',
          '    // indo para fora ou no trecho paralelo: outro obstáculo à frente -> vira mais para o lado do desvio',
          '    if ((desvio == 2 || desvio == 4) && obsFrente) { desvio = 1; desvioFim = agora + giroDesvioMs; desvioViuLado = 0; }',
          '    // voltando para a linha e o bloco ainda à frente: voltou cedo; retoma o paralelo e anda mais',
          '    else if (desvio == 6 && obsFrente) { desvio = 7; desvioFim = agora + giroDesvioMs; }',
          '    if (((desvio == 4 && desvioFim > agora && (desvioFim - agora) < (unsigned long)((passoDesvioMs * 6) / 10)) || desvio == 5 || desvio == 6) && ativos > 0) {',
          '      desvio = 0; ultimoLado = ladoDesvio; // achou a linha: volta a seguir na hora',
          '    } else {',
          '      bool fim = agora >= desvioFim;',
          '      if (desvio == 1) { mover(ladoDesvio * 160, -ladoDesvio * 160); if (fim) { desvio = 2; desvioFim = agora + saidaDesvioMs; } }',
          '      else if (desvio == 2) { mover(170, 170); if (fim) { desvio = 3; desvioFim = agora + giroDesvioMs; } }',
          '      else if (desvio == 3) { mover(-ladoDesvio * 160, ladoDesvio * 160); if (fim) { desvio = 4; desvioFim = agora + passoDesvioMs; desvioViuLado = 0; desvioInicio4 = agora; } }',
          '      else if (desvio == 4) { int cmLado = ladoDesvio > 0 ? latE : latD; unsigned long passElapsed = agora - desvioInicio4; if (desvioViuLado == 0 && cmLado < 34) desvioViuLado = 1; if (desvioViuLado == 1 && cmLado > 38 && passElapsed >= 200) { desvioViuLado = 2; if (desvioFim > agora + 110) { desvioFim = agora + 110; fim = false; } } else if (desvioViuLado == 1 && cmLado < 30 && passElapsed < (unsigned long)passoDesvioMs + 600 && desvioFim < agora + 140) { desvioFim = agora + 140; fim = false; } mover(170, 170); if (fim) { desvio = 5; desvioFim = agora + (giroDesvioMs * 9) / 10; } }',
          '      else if (desvio == 5) { mover(-ladoDesvio * 155, ladoDesvio * 155); if (fim) { desvio = 6; desvioFim = agora + 1200; } }',
          '      else if (desvio == 7) { mover(ladoDesvio * 160, -ladoDesvio * 160); if (fim) { desvio = 4; desvioFim = agora + passoDesvioMs / 2; desvioViuLado = 0; desvioInicio4 = agora; } }',
          '      else { mover(160, 160); if (fim) { desvio = 0; ultimoLado = -ladoDesvio; } }',
          '      return;',
          '    }',
          '  }'
        );
      }
      if (comTrava) {
        lines.push(
          '  // trava de curva (quina de 90°): só o IR de um lado vê a linha -> gira até o do meio achar',
          hw.hasGyro
            ? '  if (curva != 0) { float gCurva = lerGiroGraus(); if (abs(gCurva) >= giroMaxGraus) { ultimoLado = gCurva > 0 ? -1 : 1; curva = 0; erroAnterior = 0; } else if (temCen || millis() >= curvaFim) { curva = 0; erroAnterior = 0; } }'
            : '  if (curva != 0 && (temCen || millis() >= curvaFim)) { curva = 0; erroAnterior = 0; }',
          '  if (curva == 0 && !temCen && temEsq != temDir) { curva = temDir ? 1 : -1; ultimoLado = curva; curvaFim = millis() + 1500; }',
          '  if (curva != 0) {',
          '    if (curva > 0) mover(velPivoFrente, -velPivoRe); else mover(-velPivoRe, velPivoFrente);',
          '    return;',
          '  }'
        );
      }
      lines.push(
        '  if (ativos > 0) {',
        '    emGap = 0;',
        hw.hasGyro ? '    zerarGiro();' : '',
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
        '    } else {'
      );
      if (hw.hasGyro) {
        lines.push(
          '      float giroAtual = lerGiroGraus();',
          '      if (abs(giroAtual) >= giroMaxGraus) ultimoLado = giroAtual > 0 ? -1 : 1;'
        );
      }
      lines.push(
        '      if (ultimoLado >= 0) mover(velPivoFrente, -velPivoRe);',
        '      else mover(-velPivoRe, velPivoFrente);',
        '    }',
        '  }',
        '}'
      );
      return lines.join('\n');
    }

    if (kind === 'maze') {
      var mPins = hw.irPins.map(function (s) { return s.pin; });
      var setE = [], setC = [], setD = [];
      (hw.usList || []).forEach(function (s) {
        var ang = Number(s.angleDeg) || 0;
        if (ang < -10) setE.push(s);
        else if (ang > 10) setD.push(s);
        else setC.push(s);
      });
      var hasFanCode = Boolean(setE.length && setC.length && setD.length);
      var hasUsMaze = Boolean(hw.usPin);

      if (hasFanCode) {
        var ecosE = nomearEcos(setE, 'ECHO_E');
        var ecosC = nomearEcos(setC, 'ECHO_C');
        var ecosD = nomearEcos(setD, 'ECHO_D');
        declararEcos(lines, hw, ecosE.concat(ecosC, ecosD));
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
          LER_CM_FN,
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
          '    int dE = ' + exprMinCm(ecosE) + ';',
          '    int dC = ' + exprMinCm(ecosC) + ';',
          '    int dD = ' + exprMinCm(ecosD) + ';',
          '    bool borda = ' + exprOu(mPins, '<') + ';',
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

      var ecosMaze = hasUsMaze ? nomearEcos(hw.usList, 'ECHO') : [];
      if (hasUsMaze) declararEcos(lines, hw, ecosMaze);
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
          LER_CM_FN,
          '',
          'int lerDistCm() {',
          '  return ' + exprMinCm(ecosMaze) + ';',
          '}',
          '',
          'void loop() {',
          '  unsigned long agora = millis();',
          '  if (mState == 0) {',
          '    int dist = lerDistCm();',
          '    bool borda = ' + exprOu(mPins, '<') + ';',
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
          '  bool borda = ' + exprOu(mPins, '<') + ';',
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
      var sPins = hw.irPins.map(function (s) { return s.pin; });
      var sPinsE = hw.irPins.filter(function (s) { return (s.lat || 0) < 0; }).map(function (s) { return s.pin; });
      var sPinsD = hw.irPins.filter(function (s) { return (s.lat || 0) > 0; }).map(function (s) { return s.pin; });
      var sPinsT = irTrasHw.map(function (s) { return s.pin; });
      // ultrassons: frente (ataca reto), laterais (gira para o rival) e traseira, na mesma ordem dos ecos
      var usFr = (hw.usList || []).filter(function (x) { return Math.abs(Number(x.angleDeg) || 0) < SUMO_ANG_LADO; });
      var usLE = (hw.usList || []).filter(function (x) { return Math.abs(Number(x.angleDeg) || 0) >= SUMO_ANG_LADO && (Number(x.angleDeg) || 0) < 0; });
      var usLD = (hw.usList || []).filter(function (x) { return Math.abs(Number(x.angleDeg) || 0) >= SUMO_ANG_LADO && (Number(x.angleDeg) || 0) > 0; });
      var todosEcos = nomearEcos(usFr.concat(usLE, usLD, usTrasHw), 'ECHO');
      var ecosSumo = todosEcos.slice(0, usFr.length);
      var ecosLE = todosEcos.slice(usFr.length, usFr.length + usLE.length);
      var ecosLD = todosEcos.slice(usFr.length + usLE.length, usFr.length + usLE.length + usLD.length);
      var ecosT = todosEcos.slice(usFr.length + usLE.length + usLD.length);
      var temTras = sPinsT.length > 0, temLado = ecosLE.length + ecosLD.length > 0, temUsT = ecosT.length > 0;
      if (todosEcos.length) declararEcos(lines, hw, todosEcos);
      lines.push(
        'int velBusca = ' + g.velBusca + ';',
        'int velAtaque = ' + g.velAtaque + ';',
        'int velRe = ' + g.velRe + ';',
        'int tempoReMs = ' + g.tempoReMs + ';',
        'int tempoGiroMs = ' + g.tempoGiroMs + ';',
        'int distAlvoCm = ' + g.distAlvoCm + ';',
        'int limite = ' + g.limite + ';',
        'int ladoBusca = ' + ladoBuscaGene(g) + '; // -1 esquerda, 1 direita, 0 alterna a cada procura',
        'int arcoBusca = ' + (g.arcoBusca !== undefined ? Math.round(g.arcoBusca) : -100) + '; // roda de dentro na procura (% de velBusca): -100 gira no eixo',
        'int sPhase = 0;',
        'unsigned long sFim = 0;',
        'int lado = 1;',
        'int giro = 1;',
        'int alterna = 1;',
        'bool buscando = false;',
        '',
        'void setup() {', hw.setupLines.join('\n'), '}',
        '',
        hw.moverFn.join('\n'),
        '',
        PROXIMO_LADO_FN,
        '',
        todosEcos.length ? LER_CM_FN + '\n' : '',
        'void loop() {',
        '  unsigned long agora = millis();',
        '  bool bE = ' + exprOu(sPinsE, '<') + ';',
        '  bool bD = ' + exprOu(sPinsD, '<') + ';',
        '  bool borda = ' + exprOu(sPins, '<') + ';',
        temTras ? '  bool bT = ' + exprOu(sPinsT, '<') + ';   // IR de trás na borda' : '',
        '  int dist = ' + exprMinCm(ecosSumo) + ';',
        temLado ? '  int distE = ' + exprMinCm(ecosLE) + ';   // ultrassom da lateral esquerda' : '',
        temLado ? '  int distD = ' + exprMinCm(ecosLD) + ';   // ultrassom da lateral direita' : '',
        temUsT ? '  int distT = ' + exprMinCm(ecosT) + ';   // ultrassom de trás' : '',
        temTras ? '  if (sPhase == 3 && borda) sPhase = 0;   // indo para frente e achou a borda na frente' : '',
        '  if (sPhase == 1) {',
        temTras ? '    if (bT) { sPhase = 2; sFim = agora + tempoGiroMs; mover(giro * velBusca, -giro * velBusca); return; }   // ré chegou na borda' : '',
        '    mover(-velRe, -velRe);',
        '    if (agora >= sFim) { sPhase = 2; sFim = agora + tempoGiroMs; mover(giro * velBusca, -giro * velBusca); }',
        temTras ? '  } else if (sPhase == 3) {\n    mover(velAtaque, velAtaque);\n    if (agora >= sFim) sPhase = 0;' : '',
        '  } else if (sPhase == 2) {',
        '    if (dist > 0 && dist < distAlvoCm) {',
        '      sPhase = 0; buscando = false;          // rival apareceu na virada: ataca',
        '      mover(velAtaque, velAtaque);',
        '    } else {',
        '      mover(giro * velBusca, -giro * velBusca);',
        '      if (agora >= sFim) { sPhase = 0; }',
        '    }',
        '  } else if (borda) {',
        '    // foge para o lado oposto ao sensor que viu o branco; de frente, regra da procura',
        '    sPhase = 1; sFim = agora + tempoReMs; buscando = false;',
        '    if (bE && !bD) giro = 1; else if (bD && !bE) giro = -1; else giro = proximoLado();',
        '    mover(-velRe, -velRe);',
        temTras ? '  } else if (bT) {\n    // borda atrás (o rival empurrou para trás): vai para frente\n    sPhase = 3; sFim = agora + tempoReMs; buscando = false;\n    mover(velAtaque, velAtaque);' : '',
        '  } else if (dist > 0 && dist < distAlvoCm) {',
        '    buscando = false;',
        '    mover(velAtaque, velAtaque);',
        (temLado || temUsT) ? '  } else if (' + [temLado ? 'distE < distAlvoCm || distD < distAlvoCm' : '', temUsT ? '(distT > 0 && distT < distAlvoCm)' : ''].filter(Boolean).join(' || ') + ') {\n' +
          '    // rival ao lado ou atrás: gira no eixo para ele (atrás: lado da última procura)\n' +
          '    buscando = false;\n' +
          '    int vira = ' + (temLado ? '(distE < distAlvoCm && distE <= distD) ? -1 : (distD < distAlvoCm ? 1 : lado)' : 'lado') + ';\n' +
          '    mover(vira * velBusca, -vira * velBusca);' : '',
        '  } else {',
        '    if (!buscando) { buscando = true; lado = proximoLado(); }',
        '    int dentro = velBusca * arcoBusca / 100;  // procura em arco (ou no eixo, com -100)',
        '    if (lado > 0) mover(velBusca, dentro); else mover(dentro, velBusca);',
        '  }',
        '}'
      );
      return lines.join('\n');
    }

    var fE = hw.irPins.filter(function (s) { return (s.lat || 0) <= 0; }).map(function (s) { return s.pin; });
    var fD = hw.irPins.filter(function (s) { return (s.lat || 0) > 0; }).map(function (s) { return s.pin; });
    if (kind === 'futebol' && (hw.usList || []).length) {
      var usOrd = hw.usList.slice().sort(function (a, b) { return ((a.lat || 0) + (a.angleDeg || 0) * 0.1) - ((b.lat || 0) + (b.angleDeg || 0) * 0.1); });
      var ecosF = nomearEcos(usOrd, 'ECHO');
      declararEcos(lines, hw, ecosF);
      var ladoDe = function (s) { var l = s.lat || 0, a = s.angleDeg || 0; return l < 0 || (l === 0 && a < 0) ? 'E' : ((l > 0 || a > 0) ? 'D' : 'C'); };
      var ladosEcos = usOrd.map(ladoDe);
      var ecoE = ecosF.filter(function (e, i) { return ladosEcos[i] !== 'D'; });
      var ecoD = ecosF.filter(function (e, i) { return ladosEcos[i] !== 'E'; });
      lines.push(
        'int velBase = ' + g.velBase + ';',
        'int velBusca = ' + g.velBusca + ';',
        'int desvioBola = ' + g.desvioBola + ';',
        'int distBolaCm = ' + g.distBolaCm + ';',
        'int tempoBuscaMs = ' + g.tempoBuscaMs + ';',
        'int velRe = ' + g.velRe + ';',
        'int velCurva = ' + g.velCurva + ';',
        'int tempoReMs = ' + g.tempoReMs + ';',
        'int tempoCurvaMs = ' + g.tempoCurvaMs + ';',
        'int limite = ' + g.limite + ';',
        'int ladoBusca = ' + ladoBuscaGene(g) + '; // sem bola vista: -1 esquerda, 1 direita, 0 alterna',
        'int lado = 1;',
        'int ladoBola = 1;',
        'int alterna = 1;',
        'bool buscando = false;',
        'bool visto = false;',
        'unsigned long inicioBusca = 0;',
        '',
        'void setup() {', hw.setupLines.join('\n'), '}',
        '',
        hw.moverFn.join('\n'),
        '',
        PROXIMO_LADO_FN,
        '',
        LER_CM_FN,
        '',
        'void loop() {',
        '  bool bE = ' + exprOu(fE, '<') + ';',
        '  bool bD = ' + exprOu(fD, '<') + ';',
        '  if (bE || bD) {',
        '    buscando = false;',
        '    mover(-velRe, -velRe); delay(tempoReMs);',
        '    int fuga = (bE && !bD) ? 1 : ((bD && !bE) ? -1 : proximoLado());',
        '    mover(fuga * velCurva, -fuga * velCurva);',
        '    delay(tempoCurvaMs);',
        '    inicioBusca = millis();',
        '    return;',
        '  }',
        '  int cmE = ' + exprMinCm(ecoE) + ';',
        '  int cmD = ' + exprMinCm(ecoD) + ';',
        '  if (min(cmE, cmD) < distBolaCm) {',
        '    // bola à vista: vira para o lado mais perto e empurra',
        '    ladoBola = cmE < cmD ? -1 : 1;',
        '    buscando = false; visto = true;',
        '    inicioBusca = millis();',
        '    if (abs(cmE - cmD) <= 6) mover(velBase, velBase);',
        '    else if (cmE < cmD) mover(velBase - desvioBola, velBase);',
        '    else mover(velBase, velBase - desvioBola);',
        '  } else if (millis() - inicioBusca > tempoBuscaMs) {',
        '    // girou e não achou: avança um pouco (sem delay: a borda continua vigiada)',
        '    mover(velBase, velBase);',
        '    if (millis() - inicioBusca > tempoBuscaMs + 450) inicioBusca = millis();',
        '  } else {',
        '    // procura nova: para onde a bola sumiu (se acabou de vê-la) ou pela regra ladoBusca',
        '    if (!buscando) { buscando = true; lado = visto ? ladoBola : proximoLado(); visto = false; }',
        '    mover(lado * velBusca, -lado * velBusca);',
        '  }',
        '}'
      );
      return lines.join('\n');
    }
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
      '  bool bE = ' + exprOu(fE, '<') + ';',
      '  bool bD = ' + exprOu(fD, '<') + ';',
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

    out = out.replace(/^\/\/ \[(?:IA|Otimizado) RoboStorm\][^\n]*\n?/gm, '');
    if (noteText) {
      out = '// [Otimizado RoboStorm] ' + noteText + '\n' + out;
    }
    return out;
  }

  // ==================== 2. KERNEL RÁPIDO DE AVALIAÇÃO / ENXAME ====================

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

  function buildVirtualAgents(compiled, popCount, paramsList, baseVec, eliteVec, mutRate, mutStrength, hwCfg, preset, poseFn, freeOpts) {
    var optsF = freeOpts || {};
    var freedom = optsF.freedom || { params: true, logic: false, sensorPos: false, addSensors: false, drive: false };
    var allowParams = freedom.params !== false;
    var allowHybrid = Boolean(optsF.hybridMode);
    var allowSensorPos = Boolean(freedom.sensorPos);
    var allowDrive = Boolean(freedom.drive);
    var alturaMax = alturaLivre(freedom);
    // Quantidade de sensores só muda na Lógica evolutiva (o código gerado lê o que existir);
    // com código fixo (só parâmetros), sensores novos não seriam lidos.
    var orc = (allowHybrid && freedom.addSensors) ? normalizarOrcamento(optsF.orcamento) : null;
    var allowCount = Boolean(orc);
    var cp = ctxPinos(optsF.af);
    var usaDist = templateUsaDist(preset, optsF.env);
    var rcSim = (optsF.env && optsF.env.rewardCfg) || DEFAULT_REWARD_CFG;
    var simetrico = (Number(rcSim.penAssimetria) || 0) > 0;

    var baseSensorsSpec = (hwCfg && Array.isArray(hwCfg.sensors)) ? cloneSensorSpecs(hwCfg.sensors) : [];
    var hybridBaseSensors = allowHybrid
      ? ensureSensorSetForHybrid(baseSensorsSpec, preset, Boolean(freedom.addSensors), optsF.env, orc, cp)
      : baseSensorsSpec;
    var temElite = (allowSensorPos || allowCount || alturaMax > 0) && Array.isArray(optsF.eliteSensors) && optsF.eliteSensors.length > 0;
    var eliteSensorsSpec = hybridBaseSensors;
    if (temElite) {
      if (allowCount) eliteSensorsSpec = ajustarOrcamento(optsF.eliteSensors, orc, cp, preset); // o elite evoluído não volta ao mínimo do modelo
      else if (allowHybrid) eliteSensorsSpec = ensureSensorSetForHybrid(cloneSensorSpecs(optsF.eliteSensors), preset, false, optsF.env);
      else eliteSensorsSpec = cloneSensorSpecs(optsF.eliteSensors);
      // o elite veio de treino (talvez de uma versão sem a regra de montagem): também vai para o chassi
      eliteSensorsSpec = encaixarNoChassi(eliteSensorsSpec);
    }
    // ponto de partida das mutações já simétrico (o Manual, agente 0, fica como o usuário montou)
    if (simetrico && (allowSensorPos || allowCount || alturaMax > 0)) {
      eliteSensorsSpec = simetrizarSensores(cloneSensorSpecs(eliteSensorsSpec), { orc: orc, cp: cp, rnd: Math.random });
    }
    eliteSensorsSpec = garantirVisaoFrontalDist(eliteSensorsSpec, preset, optsF.env);
    var baseDriveId = (hwCfg && hwCfg.driveId) || '2wd-traseira';
    var eliteDriveId = (allowDrive && optsF.eliteDriveId) ? optsF.eliteDriveId : baseDriveId;

    var elitePool = Array.isArray(optsF.elitePool) && optsF.elitePool.length ? optsF.elitePool : null;
    var defGenome = allowHybrid ? defaultGenomeForPreset(preset, eliteSensorsSpec, optsF.env) : null;
    // elite de outra lógica (ex.: treinou sem giroscópio) não serve de pai para esta
    if (defGenome && elitePool && elitePool[0] && elitePool[0]._kind !== defGenome._kind) elitePool = null;
    var wps = getWaypointsForPreset(preset);
    var inShock = Boolean(optsF.diversityShock);
    var fineEnd = inShock ? Math.max(3, Math.floor(popCount * 0.16)) : Math.max(4, Math.floor(popCount * 0.40));
    var wildStart = inShock ? Math.floor(popCount * 0.35) : Math.floor(popCount * 0.74);

    var agents = [];
    for (var i = 0; i < popCount; i++) {
      var vec = {};
      var genome = null;
      var isHybridAgent = allowHybrid && i > 0;
      var isFineBand = i >= 2 && i < fineEnd;
      var isWildBand = i >= wildStart;

      if (isHybridAgent) {
        if (i === 1) {
          genome = Object.assign({}, elitePool ? elitePool[0] : defGenome);
        } else if (i === 2 && elitePool && elitePool[1] && elitePool[1] !== elitePool[0]) {
          genome = Object.assign({}, elitePool[1]);
        } else if (isFineBand) {
          var pChamp = elitePool ? elitePool[0] : defGenome;
          genome = mutateGenome(pChamp, pChamp, preset, Math.min(0.22, mutRate * 0.65), mutStrength * 0.35);
        } else if (!isWildBand) {
          var pA = elitePool ? elitePool[0] : defGenome;
          var pB = elitePool ? elitePool[Math.floor(Math.random() * elitePool.length)] : defGenome;
          var midRate = (i % 2 === 0 && (allowSensorPos || allowCount)) ? Math.min(0.24, mutRate * 0.7) : Math.max(0.30, mutRate);
          var midStr = (i % 2 === 0 && (allowSensorPos || allowCount)) ? mutStrength * 0.55 : mutStrength;
          genome = mutateGenome(pA, pB, preset, midRate, midStr);
        } else {
          var wA = elitePool ? elitePool[Math.floor(Math.random() * elitePool.length)] : defGenome;
          var wB = elitePool ? elitePool[Math.floor(Math.random() * elitePool.length)] : defGenome;
          var wRate = inShock ? Math.max(0.75, mutRate) : Math.max(0.65, mutRate);
          var wStr = inShock ? Math.max(0.65, mutStrength) : Math.max(0.55, mutStrength);
          genome = mutateGenome(wA, wB, preset, wRate, wStr);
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
          var pStr = isFineBand ? mutStrength * 0.38 : mutStrength;
          paramsList.forEach(function (p) {
            var v = center[p.name];
            if (Math.random() < mutRate || paramsList.length <= 2) {
              var span = (p.max - p.min) * pStr;
              var sign = (i % 2 === 0) ? 1 : -1;
              var delta = (Math.random() * 2 - 1) * span * 0.7 + sign * span * 0.15;
              v = clamp(v + delta, p.min, p.max);
            }
            vec[p.name] = p.isFloat ? Math.round(v * 100) / 100 : Math.round(v);
          });
        }
      }

      var agentSensors;
      if (i === 0) agentSensors = cloneSensorSpecs(baseSensorsSpec);
      else if (i === 1) agentSensors = cloneSensorSpecs(eliteSensorsSpec);
      else if (isFineBand) {
        // Banda de ajuste fino herda exatamente os sensores do campeão (só micro-ajuste eventual de posição em 1/3 deles)
        agentSensors = (allowSensorPos && i % 3 === 0)
          ? mutateSensorSpecs(eliteSensorsSpec, Math.min(0.2, mutRate), mutStrength * 0.35, simetrico)
          : cloneSensorSpecs(eliteSensorsSpec);
        if (simetrico && allowSensorPos && i % 3 === 0) {
          agentSensors = simetrizarSensores(agentSensors, { orc: orc, cp: cp, rnd: Math.random });
        }
      } else {
        var mutHwHere = isWildBand || (i % 2 === 0);
        agentSensors = (allowSensorPos && mutHwHere)
          ? mutateSensorSpecs(eliteSensorsSpec, mutRate, isWildBand ? mutStrength : mutStrength * 0.7, simetrico)
          : cloneSensorSpecs(eliteSensorsSpec);
        if (allowCount && mutHwHere && Math.random() < (isWildBand ? 0.55 : 0.30)) {
          agentSensors = mutarQuantidade(agentSensors, orc, cp, preset, usaDist, simetrico);
        }
        if (allowCount && isWildBand && usaDist && orc && orc.usMax >= 5 && (i % 2 === 0)) {
          var temLatPar = agentSensors.some(function (s) { return ehDist(s) && Math.abs(angNorm(s.angleDeg)) >= 55 && !ehTras(s); });
          if (!temLatPar && contarSensores(agentSensors).dist + (simetrico ? 2 : 1) <= orc.usMax) {
            adicionarDist(agentSensors, cp, preset, Math.random, simetrico);
            agentSensors = encaixarNoChassi(agentSensors);
          }
        }
        if (alturaMax && mutHwHere) agentSensors = mutarAltura(agentSensors, alturaMax, mutRate, mutStrength);
        // pares espelhados ou central: o que muda de um lado muda igual do outro
        if (simetrico && mutHwHere && (allowSensorPos || allowCount || alturaMax)) {
          agentSensors = simetrizarSensores(agentSensors, { orc: orc, cp: cp, rnd: Math.random });
        }
        agentSensors = garantirVisaoFrontalDist(agentSensors, preset, optsF.env);
      }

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
      _gyroZeroRad: pose.theta,
      _gyroLastOmega: 0,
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
      leituras: {}, // última leitura que o código fez em cada pino (o que ele "viu")
      pinosFantasma: {}, // pinos lidos que não têm sensor no robô
      erroExec: '',
      baseSensorCount: c.baseSensorCount || 0,
      sensorCostApplied: false,
      prevOmega: 0,
      elapsedSec: 0,
      biasSign: e.bias,
      rand: criarRng(e.semente),
      inf: {},
      distInf: 0,
      morto: null,
      bola: (preset === 'futebol' && !(env && env.infinito)) ? bolaInicial(e) : null,
      gols: 0,
      golsContra: 0,
      toquesBola: 0
    };
  }

  // ==================== FUTEBOL NO TREINO: bola, gols e pontuação ====================
  var FUT_GOL_Y0 = ARENA_H / 2 - 80, FUT_GOL_Y1 = ARENA_H / 2 + 80, FUT_BOLA_R = 11, FUT_BORDA = 36;
  function bolaInicial(ep) {
    // largada padrão: bola no centro (como na arena); outros cenários: deslocada pela semente
    var r = criarRng(((ep && ep.semente) || 101) * 7 + 13);
    var padrao = !ep || ep === EPISODIO_PADRAO || ((ep.semente || 101) === 101);
    return {
      x: ARENA_W / 2 + (padrao ? 0 : (r() * 2 - 1) * 90),
      y: ARENA_H / 2 + (padrao ? 0 : (r() * 2 - 1) * 130),
      vx: 0, vy: 0, r: FUT_BOLA_R, rng: r
    };
  }
  function recolocarBola(b) {
    b.x = ARENA_W / 2 + (b.rng() * 2 - 1) * 70;
    b.y = ARENA_H / 2 + (b.rng() * 2 - 1) * 110;
    b.vx = b.vy = 0;
  }
  // Mesma física da bola da arena (robo-sim.js · _stepJogo): chute no contato, atrito, tabela na linha.
  function passoBola(agent, dtSec, prevX, prevY) {
    var b = agent.bola;
    var ovx = (agent.x - prevX) / Math.max(dtSec, 1e-3), ovy = (agent.y - prevY) / Math.max(dtSec, 1e-3);
    var dx = b.x - agent.x, dy = b.y - agent.y, d = Math.hypot(dx, dy) || 0.001;
    var lim = 18 + b.r;
    var tocou = false;
    if (d < lim) {
      var nx = dx / d, ny = dy / d;
      b.x = agent.x + nx * lim; b.y = agent.y + ny * lim;
      var vn = ovx * nx + ovy * ny;
      var bn = b.vx * nx + b.vy * ny;
      var alvo = Math.max(0, vn) * 1.25 + 22;
      if (bn < alvo) { b.vx += nx * (alvo - bn); b.vy += ny * (alvo - bn); }
      tocou = true;
    }
    b.x += b.vx * dtSec; b.y += b.vy * dtSec;
    var atr = Math.exp(-0.85 * dtSec);
    b.vx *= atr; b.vy *= atr;
    var vb = Math.hypot(b.vx, b.vy);
    if (vb > 420) { b.vx *= 420 / vb; b.vy *= 420 / vb; }
    var naBoca = b.y > FUT_GOL_Y0 + b.r * 0.5 && b.y < FUT_GOL_Y1 - b.r * 0.5;
    var B0 = FUT_BORDA + b.r;
    if (b.y < B0) { b.y = B0; b.vy = Math.abs(b.vy) * 0.7; }
    if (b.y > ARENA_H - B0) { b.y = ARENA_H - B0; b.vy = -Math.abs(b.vy) * 0.7; }
    if (!naBoca) {
      if (b.x < B0) { b.x = B0; b.vx = Math.abs(b.vx) * 0.7; }
      if (b.x > ARENA_W - B0) { b.x = ARENA_W - B0; b.vx = -Math.abs(b.vx) * 0.7; }
    }
    var gol = 0;
    if (naBoca && b.x > ARENA_W - FUT_BORDA + b.r) gol = 1;       // gol laranja (direita) = gol do R1
    else if (naBoca && b.x < FUT_BORDA - b.r) gol = -1;           // contra
    return { tocou: tocou, gol: gol };
  }
  // Distância do raio do ultrassom até a bola (cm), ou Infinity.
  function raioAteBolaCm(b, x, y, th, maxCm) {
    var cx = Math.cos(th), cy = Math.sin(th);
    var ox = b.x - x, oy = b.y - y;
    var t = ox * cx + oy * cy;
    if (t <= 0) return Infinity;
    var perp2 = ox * ox + oy * oy - t * t;
    var r2 = b.r * b.r;
    if (perp2 > r2) return Infinity;
    var dPx = t - Math.sqrt(r2 - perp2);
    var cm = Math.max(2, Math.round(dPx * 0.45));
    return cm <= (maxCm || 165) ? cm : Infinity;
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
        var v = s ? readSensor(s).analog : 1023;
        if (lbl) {
          if (!s) agent.pinosFantasma[lbl] = 'analogRead';
          agent.leituras[lbl] = v;
        }
        return v;
      },
      digitalRead: function (pin) {
        var lbl = normalizePinLabel(pin, false);
        var s = findPin(lbl);
        var v = s ? readSensor(s).digital : (pinState[pin] ? 1 : 0);
        if (lbl) {
          if (!s && outputOrder.indexOf(pin) === -1) agent.pinosFantasma[lbl] = 'digitalRead';
          agent.leituras[lbl] = v;
        }
        return v;
      },
      pulseIn: function (pin, nivel, timeoutUs) {
        var lbl = normalizePinLabel(pin, false);
        var s = findPin(lbl);
        var lido = s ? readSensor(s) : null;
        var cm = lido ? lido.cm : env.raycast(agent.x, agent.y, agent.theta, 165);
        var pulso = (lido && typeof lido.pulsoUs === 'number') ? lido.pulsoUs : Math.round(cm * 58);
        if (lbl) {
          if (!s) agent.pinosFantasma[lbl] = 'pulseIn';
          agent.leituras[lbl] = lido && lido.semEco ? 'sem eco' : Math.round(cm) + 'cm';
        }
        // como no Arduino: pulso maior que o timeout (padrão 1 s) => 0
        var lim = (typeof timeoutUs === 'number' && timeoutUs > 0) ? timeoutUs : 1000000;
        return pulso > lim ? 0 : pulso;
      },
      lerGiroGraus: function () {
        var gSen = null;
        for (var i = 0; i < agent.sensors.length; i++) {
          if (ehGyro(agent.sensors[i])) { gSen = agent.sensors[i]; break; }
        }
        if (!gSen) return 0;
        var out = lerSensorKernel(agent, gSen, env);
        var deg = Math.round((out.yawDeg || 0) * 10) / 10;
        agent.leituras['I2C'] = (deg >= 0 ? '+' : '') + deg + '°';
        return deg;
      },
      gyroYaw: function () { return hw.lerGiroGraus(); },
      lerGiroVel: function () {
        var hasG = agent.sensors.some(ehGyro);
        if (!hasG) return 0;
        return Math.round((((agent._gyroLastOmega || 0) * 180) / Math.PI) * 10) / 10;
      },
      zerarGiro: function () {
        agent._gyroZeroRad = agent.theta;
        for (var i = 0; i < agent.sensors.length; i++) {
          if (ehGyro(agent.sensors[i])) lerSensorKernel(agent, agent.sensors[i], env);
        }
      },
      gyroReset: function () { hw.zerarGiro(); },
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
      toInt: function (v) { var n = Number(v); return n < 0 ? Math.ceil(n) : Math.floor(n); },
      reg: {}, bv: function (b) { return 1 << (Number(b) || 0); },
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
      sin: Math.sin, cos: Math.cos, tan: Math.tan, atan2f: Math.atan2,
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

  // Lado único (vale em todas as provas): conta as DECISÕES LIVRES de virar, isto é, quando o robô
  // começa a girar sem que os sensores apontem um lado (cada par espelhado lendo igual há mais de
  // LADO_MEMORIA_MS: perdeu a linha há tempo, obstáculo bem à frente, nenhuma bola à vista, procurando o
  // rival). Virar para onde o sensor indica é reação e não conta, então a geometria da pista (oval, curva
  // sempre para o mesmo lado) não pesa. Se as decisões livres vão sempre para o mesmo lado, a nota cai.
  // Desconto = peso × 4 × viés × confiança (satura em LADO_DECISOES decisões).
  var LADO_GIRO_ON = 1.0;    // rad/s: começou a virar
  var LADO_GIRO_OFF = 0.5;   // rad/s: parou de virar (histerese)
  var LADO_MEMORIA_MS = 600; // leitura torta recente = decisão informada (memória do último lado visto)
  var LADO_DECISOES = 8;
  function leiturasEquilibradas(agent) {
    if (!agent._paresSim) agent._paresSim = parearSimetria(agent.sensors || []).pares;
    var ss = agent.sensors || [];
    for (var k = 0; k < agent._paresSim.length; k++) {
      var a = ss[agent._paresSim[k][0]], b = ss[agent._paresSim[k][1]];
      if (!a || !b) continue;
      if (ehIR(a)) {
        if (typeof a.lastAnalog === 'number' && typeof b.lastAnalog === 'number' && Math.abs(a.lastAnalog - b.lastAnalog) > 120) {
          // memória do chão: lado do IR mais escuro (linha preta / fugir do branco da borda)
          var esc = a.lastAnalog > b.lastAnalog ? a : b;
          agent._ladoIR = (Number(esc.lat) || 0) < 0 ? -1 : 1;
          return false;
        }
      } else if (a.typeId === 'e18d80') {
        if (typeof a.lastDigital === 'number' && typeof b.lastDigital === 'number' && a.lastDigital !== b.lastDigital) return false;
      } else if (typeof a.lastCm === 'number' && typeof b.lastCm === 'number') {
        var ca = Math.min(a.lastCm, 200), cb = Math.min(b.lastCm, 200);
        if (Math.abs(ca - cb) > Math.max(6, 0.2 * Math.min(ca, cb))) return false;
      }
    }
    return true;
  }
  function penLadoDe(peso, nE, nD) {
    var tot = nE + nD;
    var vies = tot > 0 ? Math.abs(nE - nD) / tot : 0;
    // margem do acaso: uma decisão sozinha não mostra preferência (conta o excesso acima de 1)
    var excesso = Math.max(0, Math.abs(nE - nD) - 1);
    return { pen: peso * 4 * excesso / Math.max(tot, LADO_DECISOES), vies: vies };
  }
  function penalizarLadoUnico(agent, omega, peso) {
    var agoraMs = (agent.elapsedSec || 0) * 1000;
    var equil = leiturasEquilibradas(agent);
    if (!equil) agent._ultTortoMs = agoraMs;
    var est = agent._giroEstado || 0;
    var novo = Math.abs(omega) >= LADO_GIRO_ON ? (omega > 0 ? 1 : -1) : (Math.abs(omega) < LADO_GIRO_OFF ? 0 : est);
    agent._giroEstado = novo;
    if (!novo || novo === est) return;
    var livre = equil && (agent._ultTortoMs === undefined || agoraMs - agent._ultTortoMs > LADO_MEMORIA_MS) &&
      novo !== agent._ladoIR; // voltar para onde o IR viu a linha por último é memória, não lado fixo
    if (!livre) return;
    if (novo > 0) agent.decLivreD = (agent.decLivreD || 0) + 1;
    else agent.decLivreE = (agent.decLivreE || 0) + 1;
    var r = penLadoDe(peso, agent.decLivreE || 0, agent.decLivreD || 0);
    agent.score -= (r.pen - (agent.penLadoAplicada || 0));
    agent.penLadoAplicada = r.pen;
    agent.viesLado = { esq: agent.decLivreE || 0, dir: agent.decLivreD || 0, vies: r.vies };
  }

  // Pontua progresso em 4 etapas ao contornar um bloco sem colidir:
  // (1) sair da frente, (2) desfazer ângulo ficando paralelo ao lado, (3) ultrapassar o bloco, (4) reengatar na linha.
  function pontuarContornoObstaculo(agent, obsList, onTrack, obsHit, wallHit, v, advMult) {
    if (onTrack && !obsHit && !wallHit) agent._rumoLinha = agent.theta;
    if (!obsList || !obsList.length) return;
    var mapProg = agent._obsProg || (agent._obsProg = {});
    for (var oi = 0; oi < obsList.length; oi++) {
      var ob = obsList[oi];
      var key = (agent.laps || 0) + ':' + Math.round(ob.x) + ':' + Math.round(ob.y);
      var st = mapProg[key] || (mapProg[key] = { hit: false, s1: false, s2: false, s3: false, s4: false, rumo: null });
      var distCenter = Math.hypot(agent.x - ob.x, agent.y - ob.y);
      var half = Math.max(ob.w || 30, ob.h || 30) * 0.5;
      if (obsHit && distCenter <= half + 24) st.hit = true;
      if (st.hit || distCenter > 115 || agent._rumoLinha === undefined) continue;
      var rumo = st.rumo !== null ? st.rumo : agent._rumoLinha;
      var ux = Math.cos(rumo), uy = Math.sin(rumo);
      var rx = agent.x - ob.x, ry = agent.y - ob.y;
      var lon = rx * ux + ry * uy;
      var latOff = Math.abs(-rx * uy + ry * ux);
      var dAng = Math.abs(Math.atan2(Math.sin(agent.theta - rumo), Math.cos(agent.theta - rumo)));
      if (!st.s1 && !wallHit && lon > -82 && lon < 12 && latOff >= 15 && latOff <= 80 && dAng >= 0.24) {
        st.s1 = true;
        st.rumo = rumo;
        agent.score += 35 * advMult;
      }
      if (st.s1 && !st.s2 && !wallHit && lon >= -28 && lon <= 38 && latOff >= 20 && latOff <= 84 && dAng <= 0.42 && v > 15) {
        st.s2 = true;
        agent.score += 80 * advMult;
      }
      if ((st.s1 || st.s2) && !st.s3 && !wallHit && lon > half + 8 && latOff <= 88) {
        st.s3 = true;
        agent.score += (st.s2 ? 95 : 55) * advMult;
        var temParLat = Boolean(agent.sensors && agent.sensors.some(function (s) { return ehDist(s) && angNorm(s.angleDeg) <= -55 && !ehTras(s); }) &&
          agent.sensors.some(function (s) { return ehDist(s) && angNorm(s.angleDeg) >= 55 && !ehTras(s); }));
        if (agent._evadeViuLado === 2 || temParLat) agent.score += 25 * advMult;
      }
      if (st.s3 && !st.s4 && onTrack) {
        st.s4 = true;
        agent.score += 70 * advMult;
      }
    }
  }

  function stepVirtualAgent(agent, dtSec, env, preset) {
    var rc = (env && env.rewardCfg) || DEFAULT_REWARD_CFG;
    var dtMs = dtSec * 1000;
    agent.elapsedSec = (agent.elapsedSec || 0) + dtSec;
    if (!agent.sensorCostApplied && agent.baseSensorCount !== undefined && agent.sensors && rc.penSensorExtra > 0) {
      // Cada sensor a mais que o robô original custa; cada um a menos devolve o mesmo valor.
      agent.score -= (agent.sensors.length - agent.baseSensorCount) * rc.penSensorExtra;
      agent.sensorCostApplied = true;
    }
    if (!agent.assimAplicada && agent.sensors) {
      // Robô real é simétrico: sensor sem espelho do outro lado (e que não é central) custa pontos.
      agent.assimAplicada = true;
      agent.assimetria = assimetriaSensores(agent.sensors);
      if (rc.penAssimetria > 0) agent.score -= agent.assimetria.unidades * (simetriaObrigatoria(rc) ? SIM_PEN_OBRIGATORIA : rc.penAssimetria);
    }
    if (agent._advanceClock) agent._advanceClock(dtMs);
    if (agent.isHybrid && !agent._viaCodigo) stepHybridAgent(agent, dtSec, env, preset);

    var speedPx = agent._speedPx || 142;
    var axleFwd = agent._axleFwd !== undefined ? agent._axleFwd : -10;
    var biasFrac = ((rc.simBiasPct || 0) / 100) * 0.5 * (agent.biasSign || 1);
    // inércia do motor, igual ao simulador (constante de tempo pela rotação do motor)
    var tauIn = agent._tauS || (speedPx >= 240 ? 0.05 : speedPx >= 200 ? 0.06 : speedPx >= 160 ? 0.15 : 0.10);
    var kIn = 1 - Math.exp(-dtSec / tauIn);
    agent._vL = (agent._vL || 0) + (agent.leftPower * speedPx * (1 + biasFrac) - (agent._vL || 0)) * kIn;
    agent._vR = (agent._vR || 0) + (agent.rightPower * speedPx * (1 - biasFrac) - (agent._vR || 0)) * kIn;
    var vL = agent._vL;
    var vR = agent._vR;
    var v = (vL + vR) * 0.5;
    var omega = (vL - vR) / WHEELBASE;
    agent._gyroLastOmega = omega;
    var efPisoFn = env && ((env.infinito && env.infinito.efeitoPiso) || env.efeitoPiso);
    if (efPisoFn) {
      var efPiso = efPisoFn(agent.x, agent.y);
      v *= efPiso.multVel;
      omega += efPiso.desvioOmega;
    }
    if (rc.penZigzag > 0 && agent.prevOmega !== undefined) {
      var dOm = Math.abs(omega - agent.prevOmega);
      if (dOm > 1.2) agent.score -= rc.penZigzag * 0.35;
    }
    agent.prevOmega = omega;
    if (rc.penLadoUnico > 0) penalizarLadoUnico(agent, omega, rc.penLadoUnico);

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
    var empacou = false;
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
          // empurrando CONTRA o bloco: a roda patina e o robô empaca (não escorrega pela lateral)
          if ((agent.x - prevX) * nx + (agent.y - prevY) * ny < 0) empacou = true;
          agent.x = clamp(agent.x + nx * overlap, lim.x0, lim.x1);
          agent.y = clamp(agent.y + ny * overlap, lim.y0, lim.y1);
        }
      }
      if (empacou) { agent.x = prevX; agent.y = prevY; }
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
      pontuarContornoObstaculo(agent, obsList, onTrack, obsHit, wallHit, v, advMult);
      var dLinha = distLinha(env, agent.x, agent.y);
      if (dLinha !== null) {
        agent._tFora = dLinha > FORA_LINHA_PX ? (agent._tFora || 0) + dtSec : 0;
        if (agent._tFora > tempoForaLinha(preset, env)) {
          agent.morto = 'saiu da linha';
          agent.aborted = true;
        }
      }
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
    } else if (agent.bola) {
      // Futebol: achar a bola, levá-la ao gol laranja (direita) e não sair do campo
      var inWhiteF = lum > 0.72 || agent.x < 38 || agent.x > ARENA_W - 38 || agent.y < 38 || agent.y > ARENA_H - 38;
      if (inWhiteF) {
        if (!agent.prevInBorder) agent.errBorda++;
        agent.score -= rc.penBorda;
      }
      agent.prevInBorder = inWhiteF;
      if (wallHit) agent.score -= rc.penColisao * 0.5;
      var bl = agent.bola;
      var golX = ARENA_W - FUT_BORDA, golY = ARENA_H / 2;
      var dAg0 = Math.hypot(agent.x - bl.x, agent.y - bl.y);
      var dGol0 = Math.hypot(bl.x - golX, bl.y - golY);
      var rb = passoBola(agent, dtSec, prevX, prevY);
      var dAg1 = Math.hypot(agent.x - bl.x, agent.y - bl.y);
      var dGol1 = Math.hypot(bl.x - golX, bl.y - golY);
      agent.score += (dAg0 - dAg1) * 0.35 * advMult;   // aproximar da bola
      agent.score += (dGol0 - dGol1) * 1.6 * advMult;  // bola indo para o gol (para o próprio gol, perde)
      if (rb.tocou) {
        if (!agent._tocando) { agent.toquesBola++; agent.score += 4 * advMult; }
        agent._tocando = true;
      } else {
        agent._tocando = false;
      }
      if (rb.gol === 1) {
        agent.gols++;
        agent.completed = true;
        agent.score += rc.rewCompleta + ((agent.gols === 1 && rc.rewRapidez > 0) ? rc.rewRapidez * Math.max(0.1, 1 - agent.elapsedSec / 28) : 0);
        recolocarBola(bl);
      } else if (rb.gol === -1) {
        agent.golsContra++;
        agent.score -= rc.rewCompleta * 0.5;
        recolocarBola(bl);
      }
    } else {
      // Desvio de branco (sem bola)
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
      var wpBloqueado = Boolean(isLinePreset(preset) && obsList && obsList.length && obsList.some(function (ob) {
        return Math.hypot(curWp[0] - ob.x, curWp[1] - ob.y) <= Math.max(ob.w || 30, ob.h || 30) * 0.5 + 26;
      }));
      var lineOk = !isLinePreset(preset) || lum < 0.42 || dWp <= 34;
      var nextAfter = wps[(agent.wpIdx + 1) % wps.length];
      var bypassNextOk = wpBloqueado && !obsHit && !wallHit && lum < 0.42 && Math.hypot(agent.x - nextAfter[0], agent.y - nextAfter[1]) <= captureRadius + 16;
      var bypassSideOk = wpBloqueado && !obsHit && !wallHit && dWp <= 76;
      var canAdvanceWp = (!agent.completed || /^segue-linha/.test(preset));
      if (canAdvanceWp && !obsHit && ((dWp <= captureRadius && lineOk) || bypassSideOk || bypassNextOk)) {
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
          // Slalom: a prova acaba na chegada. Antes o robô seguia pontuando (ou batendo na borda) até o
          // fim do tempo, e a nota premiava quem dava voltas por fora dos cones. O tempo que sobra dos 28 s
          // conta como andado, senão chegar devagar renderia mais.
          if (preset === 'slalom') { agent.score += Math.max(0, 28 - agent.elapsedSec) * 100 * advMult; agent.aborted = true; }
        }
      }
      var nextWp = wps[agent.wpIdx % wps.length];
      agent.prevWpDist = Math.hypot(agent.x - nextWp[0], agent.y - nextWp[1]);
    }

    // Penalidades leves por erro discreto
    if (agent.errTravado > 0 && agent.stuckTimer === 0) agent.score -= rc.penTravado;
  }

  // Duração de uma rodada (passos de 40 ms): 28 s nas provas curtas; no Resgate, 60 s, porque o robô base
  // já leva ~28 s sem obstáculo nenhum e cada bloco contornado custa uns 4 s (sem isso, terminar o
  // percurso desviando direito seria impossível e a evolução não teria como ser premiada por isso).
  var TICKS_PADRAO = 700;
  // Pista infinita no ▶ Otimizar: a geração termina aqui mesmo com robô vivo (3000 × 40 ms = 120 s).
  // Sem teto, um robô que nunca sai da linha prendia o treino na geração 1.
  var HORIZONTE_VIVO_MAX = 3000;
  var TICKS_POR_PROVA = { resgate: 1500 };
  function ticksDaProva(preset, env) {
    if (TICKS_POR_PROVA[preset]) return TICKS_POR_PROVA[preset];
    if (isLinePreset(preset) && arenaHasObstacles(preset, env)) return 1550;
    return TICKS_PADRAO;
  }

  // ==================== 2b. PASSO DO KERNEL (compartilhado: treino, enxame ao vivo, avaliação do LLM) ====================

  function agenteOcupado(a) {
    return Boolean(a.program) && (!a.isHybrid || a._viaCodigo) && !a.aborted && a.loopRunning && !a.delayResolve;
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

  function traduzirErroExec(err) {
    var m = String((err && err.message) || err || '');
    if (m === '__LOOP_LIMIT__') return 'um while/for passou de 600 voltas num único passo (espera ativa sem delay/millis)';
    return m.slice(0, 160);
  }

  function iniciarLoop(a) {
    a.loopRunning = true;
    a.program.loop().then(
      function () { a.loopRunning = false; },
      function (err) {
        if (!err || err.message !== '__ABORT__') {
          a.errCodigo++;
          if (!a.erroExec) a.erroExec = traduzirErroExec(err);
        }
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
      if (a._rec) a._rec(a);
      if (a.isHybrid && !a._viaCodigo) continue;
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
      if (ag.isHybrid && !(ctx.codigoHibrido && ag.genome)) {
        ag._speedPx = ctx.speedPx;
        ag._axleFwd = agAxle;
        continue;
      }
      // Lógica evolutiva: o candidato roda o CÓDIGO ARDUINO gerado do seu genoma (o mesmo que vai para o
      // robô), não um modelo à parte; assim a nota que escolhe o campeão é a do código real.
      if (ag.isHybrid) ag._viaCodigo = true;
      var codeStr = ag.isHybrid ? ctx.codigoHibrido(ag) : ctx.codigoDe(ag);
      var comp = ctx.cache[codeStr] || global.RoboStormTranspiler.transpileArduino(codeStr);
      ctx.cache[codeStr] = comp;
      if (!comp.ok) {
        ag.errCodigo++;
        ag.erroExec = 'não compila: ' + comp.error;
        continue;
      }
      if (attachVirtualProgram(ag, comp, ctx.env, ctx.speedPx, agAxle)) {
        ag._inSetup = true;
        try { await ag.program.setup(); } catch (e) { ag.errCodigo++; ag.erroExec = 'setup(): ' + traduzirErroExec(e); } finally { ag._inSetup = false; }
      } else {
        ag.erroExec = 'o programa não pôde ser iniciado no simulador';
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
      var o = { score: a.score, completos: a.completed ? 1 : 0, penLado: a.penLadoAplicada || 0, decE: a.decLivreE || 0, decD: a.decLivreD || 0 };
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
        (somas[i].notas = somas[i].notas || []).push(c.score);
        if (c.completed) somas[i].completos++;
        somas[i].penLado += c.penLadoAplicada || 0;
        somas[i].decE += c.decLivreE || 0;
        somas[i].decD += c.decLivreD || 0;
        CAMPOS_ERRO.forEach(function (k) { somas[i][k] += c[k] || 0; });
      });
    }
    var n = eps.length + 1;
    agents.forEach(function (a, i) {
      a.scoreEpisodio1 = a.score;
      a.score = somas[i].score / n;
      CAMPOS_ERRO.forEach(function (k) { a[k] = Math.round(somas[i][k] / n); });
      a.notasExtras = somas[i].notas;
      a.cenarios = n;
      a.cenariosCompletos = somas[i].completos;
      // Lado único se mede no conjunto dos cenários (decisões livres somadas): troca a média por
      // episódio pelo desconto calculado sobre todas as decisões.
      var pesoL = Number(ctx.env && ctx.env.rewardCfg && ctx.env.rewardCfg.penLadoUnico) || 0;
      var rL = penLadoDe(pesoL, somas[i].decE, somas[i].decD);
      a.score += somas[i].penLado / n - rL.pen;
      a.penLadoAplicada = rL.pen;
      a.viesLado = { esq: somas[i].decE, dir: somas[i].decD, vies: rL.vies };
    });
  }

  // Slalom e Mapa Misto: com 2 ou 3 cenários, o primeiro da lista muitas vezes só teve sorte, e o campeão era
  // trocado por um pior. Os 3 melhores e o campeão atual (agente 1) correm mais 6 cenários iguais para todos,
  // e só toma o lugar do campeão quem ganha dele com folga (diferença média maior que 1,5 erro-padrão).
  var FINAL_POSES = [[0, 0, 0], [6, -5, 0.03], [-6, 5, -0.03], [0, 0, 0], [4, 6, -0.02], [-4, -6, 0.02]];
  async function finalDosMelhores(agents, ctx, ticks, dtSec, preset) {
    if (!pistaDeRumo(preset)) return;
    var ref = agents.filter(function (a) { return a.idx === 1 && a.genome && (a.genome._kind === 'campo' || a.genome._kind === 'misto'); })[0];
    if (!ref) return;
    var fin = agents.filter(function (a) { return a !== ref && a.genome && a.genome._kind === ref.genome._kind && a.score > ref.score; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    if (!fin.length) return;
    var notaRef = ref.score;
    fin = fin.concat(ref);
    var env = ctx.envBase || ctx.env;
    var sorteia = env.aleatoria && global.RoboStormPista;
    var eps = FINAL_POSES.map(function (d, i) {
      var ep = { nome: 'Final ' + (i + 1), bias: i % 2 ? -1 : 1, dx: sorteia ? 0 : d[0], dy: sorteia ? 0 : d[1], dth: sorteia ? 0 : d[2], semente: 707 + i * 101 };
      if (sorteia) ep.pistaSemente = global.RoboStormPista.novaSemente();
      return ep;
    });
    var guardado = fin.map(function (a) {
      var o = { score: a.score, scoreEpisodio1: a.scoreEpisodio1, penLadoAplicada: a.penLadoAplicada, viesLado: a.viesLado, cenarios: a.cenarios, cenariosCompletos: a.cenariosCompletos };
      CAMPOS_ERRO.forEach(function (k) { o[k] = a[k]; });
      return o;
    });
    await episodiosExtras(fin, eps, ctx, ticks, dtSec, preset);
    var notasRef = ref.notasExtras;
    fin.forEach(function (a, i) {
      Object.assign(a, guardado[i]);
      if (a === ref) return;
      var d = a.notasExtras.map(function (n, k) { return n - notasRef[k]; });
      var m = d.reduce(function (x, y) { return x + y; }, 0) / d.length;
      var dp = Math.sqrt(d.reduce(function (x, y) { return x + (y - m) * (y - m); }, 0) / (d.length - 1));
      a.score = m > 0 && m > 1.5 * dp / Math.sqrt(d.length) ? notaRef + m : Math.min(a.score, notaRef - 1);
    });
    var melhor = Math.max.apply(null, fin.map(function (a) { return a.score; }));
    agents.forEach(function (a) { if (fin.indexOf(a) < 0 && a.score >= melhor) a.score = melhor - 1; });
  }

  // Melhor agente da geração. Numa linhagem cujo código não é o do Manual (ex.: a do Aprimorado), o agente 0
  // roda o Manual só como referência: ele não pode virar o campeão (senão o código da linhagem herdaria a nota dele).
  function melhorAgente(lote, excluirBase) {
    var ini = (excluirBase && lote.length > 1) ? 1 : 0;
    var best = lote[ini];
    for (var k = ini + 1; k < lote.length; k++) if (lote[k].score > best.score) best = lote[k];
    return best;
  }

  function buildCompetitiveElitePool(sortedGenomes, fallbackPool) {
    if (!Array.isArray(sortedGenomes) || !sortedGenomes.length) {
      return Array.isArray(fallbackPool) && fallbackPool.length
        ? fallbackPool.map(function (g) { return Object.assign({}, g); })
        : null;
    }
    var a0 = sortedGenomes[0];
    var a1 = sortedGenomes[1];
    var g0 = Object.assign({}, a0.genome);
    var secondOk = a1 && a1.genome && (!a0.completed || a1.completed) && a1.score >= a0.score * 0.85;
    var g1 = secondOk ? Object.assign({}, a1.genome) : Object.assign({}, g0);
    return [g0, g1];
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
    var totalTicks = opts.ticks || ticksDaProva(preset, env);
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
      orcamento: opts.orcamento,
      af: /\bAF_DCMotor\b/.test(evolveSource || ''),
      env: env0,
      episodio: eps[0]
    });
    var compiledCache = {};
    if (baseCompile.ok) compiledCache[baseCode] = baseCompile;
    var ctx = {
      codigoDe: function (ag) { return ag.idx === 0 ? baseCode : applyParamsToCode(evolveSource, paramsList, ag.vec, ''); },
      codigoHibrido: opts.modeloInterno ? null : function (ag) { return compileHybridPolicyToArduino(ag.genome, evolveSource, preset, ag.sensors, '', env, { speedPx: speedPx, axleFwd: ag.axleFwd }); },
      cache: compiledCache,
      env: env0,
      envBase: env,
      speedPx: speedPx,
      axleFwd: axleFwd
    };

    await prepararAgentes(agents, ctx);
    await simularEpisodio(agents, totalTicks, dtSec, env0, preset);
    var extraHeadlessTicks = env.infinito ? totalTicks : Math.min(totalTicks, 1000);
    await episodiosExtras(agents, eps.slice(1), ctx, extraHeadlessTicks, dtSec, preset);
    await finalDosMelhores(agents, ctx, extraHeadlessTicks, dtSec, preset);

    var baseAg = agents[0];
    var bestAg = melhorAgente(agents, evolveSource !== baseCode);

    var sortedGenomes = agents
      .filter(function (a) { return a.isHybrid && a.genome; })
      .sort(function (a, b) { return b.score - a.score; });
    var elitePool = buildCompetitiveElitePool(sortedGenomes, opts.elitePool);

    var bestCodeOut = baseCode;
    if (bestAg.isHybrid && bestAg.genome) {
      var candCode = compileHybridPolicyToArduino(
        bestAg.genome,
        evolveSource,
        preset,
        bestAg.sensors,
        'Otimizado RoboStorm (' + preset + ') · Score ' + Math.round(bestAg.score) + ' pts',
        env,
        { speedPx: speedPx, axleFwd: bestAg.axleFwd }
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

  // ==================== 2c. AVALIAÇÃO DETALHADA DE UM CÓDIGO (autoteste da IA) ====================

  var NOME_ERRO = {
    errBorda: 'saiu para a borda branca',
    errLinha: 'perdeu a linha',
    errColisao: 'bateu em parede/obstáculo',
    errTravado: 'ficou travado/parado',
    errCodigo: 'erro de execução'
  };

  function fmt1(v) { return (Math.round((Number(v) || 0) * 10) / 10).toFixed(1).replace('.', ','); }

  function grauRumo(th) {
    var d = Math.round(((Number(th) || 0) * 180) / Math.PI) % 360;
    if (d > 180) d -= 360;
    if (d <= -180) d += 360;
    return d;
  }

  function fotoAgente(a, tipo) {
    var lt = a.leituras || {};
    return {
      tipo: tipo,
      morte: tipo === 'morte' ? (a.morto || '') : '',
      t: a.elapsedSec || 0,
      x: Math.round(a.x),
      y: Math.round(a.y),
      rumo: grauRumo(a.theta),
      mE: Math.round((a.leftPower || 0) * 255),
      mD: Math.round((a.rightPower || 0) * 255),
      leit: Object.keys(lt).sort().slice(0, 10).map(function (p) { return p + '=' + lt[p]; })
    };
  }

  // Linha do tempo de um agente: eventos de erro (com o que o código leu e mandou aos motores),
  // amostras a cada 1 s e a trilha para desenhar na arena.
  function criarGravador(maxTrilha, maxEventos, maxAmostras) {
    var g = { eventos: [], amostras: [], trilha: [], ticks: 0, re: 0, giro: 0, parado: 0, prev: {}, morteReg: false, tMorte: 0 };
    g.fn = function (a) {
      g.ticks++;
      var pe = a.leftPower || 0;
      var pd = a.rightPower || 0;
      if (pe < -0.05 && pd < -0.05) g.re++;
      else if (pe * pd < 0 && Math.abs(pe - pd) > 0.6) g.giro++;
      else if (Math.abs(pe) < 0.05 && Math.abs(pd) < 0.05) g.parado++;
      if (maxTrilha && g.ticks % 2 === 0 && g.trilha.length < maxTrilha) g.trilha.push([Math.round(a.x), Math.round(a.y)]);
      if (maxAmostras && g.ticks % 25 === 0 && g.amostras.length < maxAmostras) g.amostras.push(fotoAgente(a, 'amostra'));
      for (var i = 0; i < CAMPOS_ERRO.length; i++) {
        var k = CAMPOS_ERRO[i];
        var v = a[k] || 0;
        if (v > (g.prev[k] || 0)) {
          g.prev[k] = v;
          if (a.morto && !g.morteReg) continue; // a morte vai abaixo, com o motivo
          if (g.eventos.length < maxEventos) g.eventos.push(fotoAgente(a, k));
        }
      }
      if (a.morto && !g.morteReg) {
        g.morteReg = true;
        g.tMorte = a.elapsedSec || 0;
        g.eventos.push(fotoAgente(a, 'morte'));
      }
    };
    return g;
  }

  // Roda UM código sozinho em cada cenário (mesma física, sensores e nota da arena); nota = média,
  // pela mesma regra da avaliação lado a lado. Leva milissegundos: dá para testar várias versões da IA.
  async function avaliarCodigoDetalhado(codigo, hw, env, eps, o) {
    var cfg = o || {};
    var ticks = cfg.ticks || ticksDaProva(env.preset, env);
    var dt = 0.04;
    var preset = env.preset;
    var t0 = Date.now();
    var comp = global.RoboStormTranspiler.transpileArduino(codigo || '');
    if (!comp.ok) return { ok: false, erro: comp.error, score: null, causas: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 1 }, cenarios: [], trilha: [], eventos: [], pinosFantasma: {}, erroExec: '', serial: [], ticks: ticks, ms: 0 };
    var cache = {};
    cache[codigo] = comp;
    var sensores = cloneSensorSpecs((hw && hw.sensors) || []);
    var driveId = (hw && hw.driveId) || '2wd-traseira';
    var baseCount = cfg.baseSensorCount !== undefined ? cfg.baseSensorCount : sensores.length;
    var cen = [];
    for (var e = 0; e < eps.length; e++) {
      var ep = eps[e];
      var envE = envDoEpisodio(env, ep);
      var pose = poseDoEpisodio(envE, ep);
      var ag = novoAgente({ idx: 0, driveId: driveId, sensors: cloneSensorSpecs(sensores), baseSensorCount: baseCount }, pose, preset, ep, envE);
      ag._codigo = codigo;
      var grav = criarGravador(e === 0 ? 420 : 0, e === 0 ? 8 : 3, e === 0 ? 8 : 0);
      ag._rec = grav.fn;
      await prepararAgentes([ag], {
        codigoDe: function () { return codigo; },
        cache: cache,
        env: envE,
        speedPx: cfg.speedPx || 142,
        axleFwd: cfg.axleFwd !== undefined ? cfg.axleFwd : axleFwdForDrive(driveId)
      });
      await simularEpisodio([ag], ticks, dt, envE, preset);
      if (grav.trilha.length) grav.trilha.push([Math.round(ag.x), Math.round(ag.y)]);
      cen.push({
        nome: ep.nome,
        score: ag.score,
        completou: Boolean(ag.completed),
        cp: ag.maxWpReached || 0,
        cpTotal: (ag.waypoints || []).length,
        voltas: ag.laps || 0,
        morte: ag.morto || '',
        tMorte: grav.tMorte,
        causas: { borda: ag.errBorda || 0, linha: ag.errLinha || 0, colisao: ag.errColisao || 0, travado: ag.errTravado || 0, codigo: ag.errCodigo || 0 },
        noLinhaPct: (isLinePreset(preset) && !env.infinito && grav.ticks) ? (ag.onLineTicks || 0) / grav.ticks : null,
        rePct: grav.ticks ? grav.re / grav.ticks : 0,
        giroPct: grav.ticks ? grav.giro / grav.ticks : 0,
        paradoPct: grav.ticks ? grav.parado / grav.ticks : 0,
        eventos: grav.eventos,
        amostras: grav.amostras,
        trilha: grav.trilha,
        serial: (ag.serialSamples || []).slice(),
        pinosFantasma: Object.assign({}, ag.pinosFantasma),
        erroExec: ag.erroExec || '',
        _penLado: ag.penLadoAplicada || 0, _decE: ag.decLivreE || 0, _decD: ag.decLivreD || 0
      });
    }
    var n = cen.length || 1;
    // Lado único: mesma conta do treino (decisões livres somadas em todos os cenários, não cenário a cenário)
    var pesoLado = Number(env.rewardCfg && env.rewardCfg.penLadoUnico) || 0;
    var decE = 0, decD = 0, penPorCen = 0;
    cen.forEach(function (c) { decE += c._decE; decD += c._decD; penPorCen += c._penLado; delete c._decE; delete c._decD; delete c._penLado; });
    var rLado = penLadoDe(pesoLado, decE, decD);
    var ajusteLado = penPorCen / n - rLado.pen;
    var causas = {};
    ['borda', 'linha', 'colisao', 'travado', 'codigo'].forEach(function (k) {
      causas[k] = Math.round(cen.reduce(function (acc, c) { return acc + c.causas[k]; }, 0) / n);
    });
    var fant = {};
    var erroExec = '';
    cen.forEach(function (c) {
      Object.keys(c.pinosFantasma).forEach(function (p) { fant[p] = c.pinosFantasma[p]; });
      if (!erroExec && c.erroExec) erroExec = c.erroExec;
    });
    return {
      ok: true,
      score: Math.round(cen.reduce(function (acc, c) { return acc + c.score; }, 0) / n + ajusteLado),
      viesLado: { esq: decE, dir: decD, vies: rLado.vies, pen: Math.round(rLado.pen) },
      causas: causas,
      cenarios: cen,
      trilha: cen[0] ? cen[0].trilha : [],
      eventos: cen[0] ? cen[0].eventos : [],
      pinosFantasma: fant,
      erroExec: erroExec,
      serial: cen[0] ? cen[0].serial : [],
      ticks: ticks,
      ms: Date.now() - t0
    };
  }

  function linhaEvento(ev) {
    var oque = ev.tipo === 'morte' ? ('FIM DA CORRIDA: ' + ev.morte) : (ev.tipo === 'amostra' ? '' : NOME_ERRO[ev.tipo]);
    return '  t=' + fmt1(ev.t) + 's' + (oque ? ' ' + oque : '') + ' · pos (' + ev.x + ',' + ev.y + ') rumo ' + ev.rumo + '°' +
      ' · leu ' + (ev.leit.length ? ev.leit.join(' ') : '(nenhum sensor ainda)') + ' · motores E=' + ev.mE + ' D=' + ev.mD;
  }

  function errosTexto(c) {
    var p = [];
    if (c.borda) p.push('borda ' + c.borda + 'x');
    if (c.linha) p.push('perdeu a linha ' + c.linha + 'x');
    if (c.colisao) p.push('colisões ' + c.colisao + 'x');
    if (c.travado) p.push('travado ' + c.travado + 'x');
    if (c.codigo) p.push('erro de execução ' + c.codigo + 'x');
    return p.length ? ('erros: ' + p.join(', ')) : 'sem erros';
  }

  // Relatório para o LLM: nota, erros por cenário e a linha do tempo do que o código leu e fez.
  function textoFeedback(av, o) {
    var cfg = o || {};
    if (!av) return '';
    if (!av.ok) return 'NÃO COMPILA no simulador: ' + av.erro;
    var L = [];
    L.push('Nota: ' + av.score + ' pts (média de ' + av.cenarios.length + ' cenário' + (av.cenarios.length > 1 ? 's' : '') + ' de ' + fmt1(av.ticks * 0.04) + ' s)' +
      (cfg.alvoNome ? (' · ALVO A SUPERAR: ' + cfg.alvo + ' pts (' + cfg.alvoNome + ', nos mesmos cenários)') : '') + '.');
    av.cenarios.forEach(function (c, i) {
      var p = ['"' + c.nome + '": ' + Math.round(c.score) + ' pts'];
      if (c.cpTotal) p.push('checkpoints ' + (c.completou ? (c.cpTotal + '/' + c.cpTotal + ' (completou' + (c.voltas > 1 ? ', ' + c.voltas + ' voltas' : '') + ')') : (c.cp + '/' + c.cpTotal)));
      if (c.noLinhaPct !== null) p.push(Math.round(c.noLinhaPct * 100) + '% do tempo sobre a linha');
      if (c.morte) p.push('corrida encerrada em ' + fmt1(c.tMorte) + ' s (' + c.morte + ')');
      p.push(errosTexto(c.causas));
      if (c.rePct > 0.15) p.push(Math.round(c.rePct * 100) + '% do tempo de ré');
      if (c.giroPct > 0.25) p.push(Math.round(c.giroPct * 100) + '% do tempo girando no lugar');
      if (c.paradoPct > 0.2) p.push(Math.round(c.paradoPct * 100) + '% do tempo com os motores parados');
      L.push('- ' + p.join(' · '));
      c.eventos.slice(0, i === 0 ? 6 : 2).forEach(function (ev) { L.push(linhaEvento(ev)); });
    });
    var c0 = av.cenarios[0];
    if (c0 && c0.amostras.length && c0.eventos.length < 3) {
      L.push('- Comportamento em "' + c0.nome + '" (a cada 1 s):');
      c0.amostras.slice(0, 4).forEach(function (ev) { L.push(linhaEvento(ev)); });
    }
    var fant = Object.keys(av.pinosFantasma || {});
    if (fant.length) {
      L.push('- PINOS LIDOS SEM SENSOR NO ROBÔ: ' + fant.map(function (p) { return p + ' (' + av.pinosFantasma[p] + ')'; }).join(', ') +
        ' · analogRead nesses pinos devolve 1023 e pulseIn usa um ultrassom frontal genérico. Leia só os pinos dos sensores ativos.');
    }
    if (av.erroExec) L.push('- ERRO DE EXECUÇÃO: ' + av.erroExec);
    if (av.serial && av.serial.length) L.push('- Serial: ' + av.serial.slice(0, 6).join(' | '));
    return L.join('\n');
  }

  // Só o estoque da equipe (TCRT5000, HC-SR04 e MPU-6050); sensor fora do estoque precisa ser aprovado para compra antes.
  var TIPOS_NOVOS_IA = { tcrt5000: true, hcsr04: true, mpu6050: true };

  function faixaTxt(a, b) { return a === b ? String(a) : (a + ' a ' + b); }

  // Sensores do código da IA: pinos que o código lê (detectMetadata) + os que ela listou em "sensores",
  // com as posições pedidas (sempre para sensores novos; para os existentes só se Posição estiver liberada).
  // Valida o orçamento (só com "Sensores" liberado).
  // Sensores que a IA posicionou ou criou vão para a montagem real; os intocados ficam onde estavam.
  // IR: se algum IR mudou, a barra inteira é alinhada.
  function encaixarMexidos(list) {
    var algumIr = list.some(function (s) { return s._mexido && ehIR(s); });
    var irs = list.filter(ehIR);
    if (algumIr && irs.length) encaixarNoChassi(irs);
    list.forEach(function (s) {
      if (s._mexido && ehDist(s)) encaixarDistNaBorda(s);
      delete s._mexido;
    });
    return list;
  }

  function montarHwDaIa(res, hwBase, fr, orc, cp, rc) {
    var info0 = montarHwDaIaBruto(res, hwBase, fr, orc, cp);
    if (simetriaObrigatoria(rc) && info0.hw && Array.isArray(info0.hw.sensors)) {
      // mesmos pinos que o código lê: só endireita (par vira espelho exato, sem par vai para o eixo)
      var antes = assimetriaSensores(info0.hw.sensors).orfaos;
      info0.hw.sensors = simetrizarSensores(info0.hw.sensors, {});
      var p = parearSimetria(info0.hw.sensors);
      if (p.orfaos.length) {
        // não deu para endireitar sem mudar os pinos que o código lê (o eixo já tem um igual): rodada recusada
        info0.violacoes.push('simetria obrigatória: ' + p.orfaos.map(function (i) { return info0.hw.sensors[i].pin; }).join(', ') +
          ' sem espelho do outro lado (use pares espelhados ou um sensor central)');
      } else if (antes) {
        info0.ajusteSimetria = antes + ' sensor(es) sem par movido(s) para o eixo (simetria obrigatória)';
      }
    }
    return info0;
  }
  function montarHwDaIaBruto(res, hwBase, fr, orc, cp) {
    var base = cloneSensorSpecs((hwBase && hwBase.sensors) || []);
    var info = { violacoes: [], hw: { driveId: (hwBase && hwBase.driveId) || '2wd-traseira', sensors: base } };
    var hMax = alturaLivre(fr);
    if (!fr.sensorPos && !fr.addSensors && !hMax) return info;
    var proibidos = pinosUsados([], cp || ctxPinos(false)); // pinos de motor e TRIG
    var pedido = {};
    (Array.isArray(res && res.sensores) ? res.sensores : []).forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var bruto = String(it.pino !== undefined ? it.pino : (it.pin !== undefined ? it.pin : ''));
      var pin = normalizePinLabel(bruto, /^A/i.test(bruto.trim()));
      if (pin && !proibidos[pin]) pedido[pin] = it;
    });
    function posicionar(s, it, novo) {
      if (ehGyro(s)) { s.pin = 'I2C'; s.mode = 'gyro'; s.fwd = 0; s.lat = 0; s.angleDeg = 0; return s; }
      if (it && hMax && ehDist(s) && isFinite(Number(it.altura))) s.alturaCm = Math.round(clamp(Number(it.altura), 1, hMax));
      if (!it || !(fr.sensorPos || novo)) return s;
      var f = Number(it.fwd);
      var l = Number(it.lat);
      var a = Number(it.angulo !== undefined ? it.angulo : it.angleDeg);
      if (isFinite(f)) s.fwd = f < 0 && !ehDist(s) ? BORDA_TRAS : Math.round(clamp(f, 10, 32) * 10) / 10; // IR com fwd negativo = traseira
      if (isFinite(l)) s.lat = Math.round(clamp(l, -LAT_MAX_SENSOR, LAT_MAX_SENSOR) * 10) / 10;
      if (ehDist(s) && isFinite(a)) s.angleDeg = Math.round(clamp(a, -180, 180));
      s._mexido = true;
      return s;
    }
    var porPino = {};
    base.forEach(function (s) { porPino[s.pin] = s; });
    if (!fr.addSensors) {
      info.hw.sensors = encaixarMexidos(base.map(function (s) { return posicionar(s, pedido[s.pin], false); }));
      return info;
    }
    var meta = global.RoboStormTranspiler.detectMetadata ? global.RoboStormTranspiler.detectMetadata((res && res.codigo_ino) || '') : null;
    var lidos = ((meta && meta.detectedSensors) || []).filter(function (d) { return d.pin && !proibidos[d.pin]; });
    var pinos = lidos.map(function (d) { return d.pin; });
    Object.keys(pedido).forEach(function (pin) { if (pinos.indexOf(pin) === -1) pinos.push(pin); });
    var out = pinos.map(function (pin, idx) {
      var ex = porPino[pin];
      var it = pedido[pin];
      var det = lidos.filter(function (d) { return d.pin === pin; })[0] || {};
      var s;
      if (ex) {
        s = Object.assign({}, ex);
      } else {
        var tipoIa = it ? String(it.tipo || it.typeId || '').toLowerCase() : '';
        var tipo = TIPOS_NOVOS_IA[tipoIa] ? tipoIa : (pin === 'I2C' || det.typeId === 'mpu6050' ? 'mpu6050' : (det.mode === 'pulse' ? 'hcsr04' : (/^A/.test(pin) ? 'tcrt5000' : (det.typeId || 'tcrt5000'))));
        var t = pinos.length <= 1 ? 0 : (idx / (pinos.length - 1)) - 0.5;
        s = tipo === 'mpu6050'
          ? { typeId: 'mpu6050', pin: 'I2C', mode: 'gyro', fwd: 0, lat: 0, angleDeg: 0 }
          : { typeId: tipo, pin: pin, mode: tipo === 'hcsr04' ? 'pulse' : (det.mode === 'digital' ? 'digital' : 'analog'), fwd: 22, lat: Math.round(t * 32 * 10) / 10, angleDeg: 0 };
      }
      return posicionar(s, it, !ex);
    });
    if (!out.length) out = base; // nenhuma leitura detectável: mantém o hardware de partida
    out = encaixarMexidos(out);
    info.hw.sensors = out;
    if (orc) {
      var c = contarSensores(out);
      if (c.ir < orc.irMin || c.ir > orc.irMax) info.violacoes.push('o código usa ' + c.ir + ' IR e o orçamento pede ' + faixaTxt(orc.irMin, orc.irMax));
      if (c.dist < orc.usMin || c.dist > orc.usMax) info.violacoes.push('o código usa ' + c.dist + ' sensor(es) de distância e o orçamento pede ' + faixaTxt(orc.usMin, orc.usMax) + ' ultrassom(s)');
      var foraTipo = out.filter(function (x) { return !porPino[x.pin] && !TIPOS_NOVOS_IA[x.typeId]; });
      if (foraTipo.length) info.violacoes.push('tipo de sensor não permitido: ' + foraTipo.map(function (x) { return x.pin + ' ' + x.typeId; }).join(', '));
    }
    return info;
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

    var orc = fr.addSensors ? normalizarOrcamento(ctxInfo.orcamento) : null;
    var livres = ctxInfo.pinosLivres || null;
    function faixa(a, b) { return a === b ? ('exatamente ' + a + ' (FIXO)') : ('entre ' + a + ' e ' + b); }
    var permLines = [
      '- Parâmetros numéricos (velocidade, limite, kp, delays): ' + (fr.params !== false ? 'PERMITIDO ajustar.' : 'PROIBIDO alterar valores existentes.'),
      '- Lógica e estrutura do código (.ino): ' + (fr.logic !== false ? 'PERMITIDO reescrever if/else, PID, millis(), memória de curva.' : 'PROIBIDO alterar a estrutura if/else; mantenha a lógica atual.'),
      '- Posição dos sensores no chassi: ' + (fr.sensorPos ? 'PERMITIDO mudar: informe a posição de cada sensor no campo "sensores".' : 'Mantenha as posições atuais.'),
      '- Quantidade de sensores: ' + (orc
        ? ('PERMITIDO adicionar ou remover, dentro deste ORÇAMENTO OBRIGATÓRIO: IR de linha/borda (TCRT5000, analogRead) ' + faixa(orc.irMin, orc.irMax) +
          '; ultrassom HC-SR04 (pulseIn) ' + faixa(orc.usMin, orc.usMax) + '. Não use outros tipos de sensor.' +
          (livres ? (' Pinos livres: IR ' + (livres.ir.join(', ') || 'nenhum') + '; ECHO ' + (livres.eco.join(', ') || 'nenhum') + ' (TRIG compartilhado no pino ' + String(livres.trig).replace(/^D/, '') + ').') : ''))
        : 'PROIBIDO adicionar novos pinos/sensores fora dos ativos abaixo.'),
      '- Altura dos ultrassons (cm do chão; bola 7 cm, robôs 10–12 cm, rival de sumô 6 cm, paredes 25 cm — o sensor só vê o que for MAIS ALTO que ele): ' + (alturaLivre(fr) ? ('PERMITIDO mudar de 2 a ' + alturaLivre(fr) + ' cm: informe "altura" de cada ultrassom no campo "sensores".') : 'Mantenha as alturas atuais.'),
      '- Trocar rodas / tração: ' + (fr.drive ? 'PERMITIDO sugerir no campo JSON opcional "tracao_id": "2wd-traseira" | "2wd-dianteira" | "4wd".' : 'Mantenha a tração atual.')
    ].concat((function () {
      var rcP = ctxInfo.rewardCfg || DEFAULT_REWARD_CFG;
      var linhas = [];
      if ((Number(rcP.penAssimetria) || 0) > 0 && (fr.sensorPos || fr.addSensors || alturaLivre(fr))) {
        linhas.push('- SIMETRIA (como num robô real: dois olhos, dois ouvidos): cada sensor fora do eixo precisa do ESPELHO do outro lado (mesmo tipo, mesmo fwd, lat oposto, ângulo oposto, mesma altura); senão, use um sensor CENTRAL (lat 0, ângulo 0). ' + (simetriaObrigatoria(rcP) ? 'OBRIGATÓRIO: layout sem simetria não é aceito.' : 'Sensor sem par custa pontos.'));
      }
      if ((Number(rcP.penLadoUnico) || 0) > 0) {
        linhas.push('- ALTERNAR LADOS (vale em todas as provas): quando os sensores não indicam um lado (linha perdida há tempo, obstáculo bem à frente, nada à vista ao procurar a bola ou o rival), não vire sempre para o mesmo lado: escolha pelo que mediu (o lado mais livre, o último lado visto) ou alterne. Decidir sempre para um lado só custa pontos.');
      }
      return linhas;
    })()).join('\n');

    var pedeSensores = Boolean(fr.sensorPos || fr.addSensors || alturaLivre(fr));
    var jsonKeys = ['"diagnostico":"1-2 frases explicando a causa raiz dos erros detectados"', '"melhorias":["melhoria 1","melhoria 2"]', '"codigo_ino":"codigo Arduino completo e compilavel"'];
    if (fr.drive) jsonKeys.push('"tracao_id":"opcional: 2wd-traseira | 2wd-dianteira | 4wd"');
    if (pedeSensores) jsonKeys.push('"sensores":[{"pino":"A0","tipo":"tcrt5000","fwd":22,"lat":-12,"angulo":0}' + (alturaLivre(fr) ? ',{"pino":"D12","tipo":"hcsr04","fwd":24,"lat":0,"angulo":0,"altura":4}' : '') + ']');

    var arenaGoalMap = {
      labirinto: 'Contornar as 3 paredes do labirinto (evitando colisões e travamentos) para avançar até a zona verde no canto inferior direito.',
      slalom: 'Desviar dos cones laranjas avançando para a direita pelo campo escuro sem tocar a borda branca.',
      sumo: 'Permanecer dentro do círculo preto (r=224), desviar da borda branca e empurrar o rival detectado pelo ultrassom.',
      futebol: 'Achar a bola com os ultrassons frontais e empurrá-la para o GOL LARANJA (lado direito, x≈864, faixa y 214–374), sem sair pela borda branca do campo. Gol a favor vale muito; gol contra (esquerda, azul) perde pontos.',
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
      (ctxInfo.preset === 'futebol'
        ? '- FUTEBOL: a bola só é vista pelo ULTRASSOM (HC-SR04). Use pelo menos 2 ultrassons na frente (um de cada lado): o lado com menor distância indica para onde virar; distâncias iguais = bola à frente, empurre. Sem bola à vista, gire procurando e avance um pouco. Os IR servem só para não sair pela borda branca. O ultrassom também enxerga os outros carrinhos.'
        : !arenaHasObstacles(ctxInfo.preset)
        ? '- ATENÇÃO ARENA SEM PAREDES: NÃO adicione nem leia sensores ultrassônicos (HC-SR04/pulseIn) nesta prova; use apenas os sensores IR de linha/borda.'
        : '- DESVIO CONTÍNUO COM PAREDES: evite dar ré por padrão; use sensores angulados (ex.: -38°/0°/+38°) para esterçar em frente pelo lado mais aberto.'),
      '- Se o código usa AFMotor, mantenha `#include <AFMotor.h>` e `AF_DCMotor`. Se usa Ponte H L298N (`IN1..IN4`), mantenha os pinos digitais/PWM.',
      '- Funções suportadas: setup(), loop(), pinMode, digitalWrite, analogWrite, analogRead, digitalRead, pulseIn, lerGiroGraus(), lerGiroVel(), zerarGiro(), delay, millis, constrain, map, abs, min, max, Serial.print/println, tone.',
      '- GIROSCÓPIO MPU-6050 (pino "I2C", tipo "mpu6050"): `lerGiroGraus()` retorna o ângulo acumulado em graus desde `zerarGiro()`. Em Segue-Linha, chame `zerarGiro()` quando estiver na linha e limite buscas/curvas (ex.: `abs(lerGiroGraus()) < 135`) para nunca acumular 180° e voltar pela mesma linha.',
      '- Evite delay() dentro de setup() e mantenha o código .ino direto (até ~120 linhas, comentários curtos) para caber no JSON sem truncar. Declare os números ajustáveis como variáveis globais `int nome = valor;` no topo: eles serão otimizados automaticamente depois.',
      '- Pinos ativos neste robô: ' + sensorDesc + '. Tração: ' + (hw.driveId || '2wd-traseira') + '.',
      pedeSensores
        ? '- CAMPO "sensores": liste TODOS os sensores que o código lê, com pino, tipo (tcrt5000 | hcsr04), fwd (à frente do centro do robô), lat (lado: negativo = esquerda, positivo = direita) e angulo (só ultrassom, em graus; positivo = para a direita). MONTAGEM REAL: o chassi vai de fwd −16 a 18 e lat −15 a 15, com para-choque até fwd 24 e lat ±18. IR de linha ficam numa barra frontal, todos no mesmo fwd (18 a 24 = sobre o para-choque; 24 a 32 exige um SUPORTE FRONTAL, peça extra de até 4 cm que será listada) e lat −20 a 20. Ultrassom fica na borda apontando para fora: frente (fwd 24, ângulo −30 a 30, nas quinas |lat| ≥ 12 até ±90), laterais do para-choque (lat ±18, fwd 18 a 24) ou traseira (fwd −16, ângulo ±150 a 180). Ultrassom nas LATERAIS (lat ±18, ângulo ±90) é permitido e útil: vê o rival, a bola ou a parede ao lado antes de o robô virar. No SUMÔ também vale sensor na TRASEIRA: IR de borda em fwd −16 (lat −15 a 15) faz o robô parar a ré na borda e fugir para frente quando é empurrado; ultrassom em fwd −16 com ângulo 150 a 180 vê o rival atrás e o robô gira para ele. Nas outras modalidades o código ignora sensores de trás. Posições fora disso são encaixadas no ponto válido mais perto. Sensores que o código não lê saem do robô.'
        : '',
      ctxInfo.compileError ? ('\nERRO DE COMPILAÇÃO ATUAL (corrija primeiro):\n' + ctxInfo.compileError) : '',
      ctxInfo.feedback
        ? ('\n' + (ctxInfo.tituloFeedback || 'RESULTADO DO CÓDIGO ATUAL NO SIMULADOR') + ':\n' + ctxInfo.feedback)
        : ('\nDIAGNÓSTICO NA ARENA (Base Score: ' + ctxInfo.baseScore + ' pts | Melhor otimizado: ' + ctxInfo.bestScore + ' pts):\n' + errLines),
      (!ctxInfo.feedback && ctxInfo.serialSample && ctxInfo.serialSample.length) ? ('\nAmostra Serial:\n' + ctxInfo.serialSample.join(' | ')) : '',
      ctxInfo.instrucaoRodada ? ('\n' + ctxInfo.instrucaoRodada) : '',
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
        'SOMENTE CORREÇÃO DE COMPILAÇÃO: mantenha exatamente a mesma estratégia, lógica, pinos e valores; corrija apenas o que impede a compilação. Retorne JSON {"diagnostico":"...","melhorias":["..."],"codigo_ino":"..."}.',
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

  var NOME_VER = { manual: 'Manual', otimizado: 'Otimizado', aprimorado: 'Aprimorado' };
  var RODADAS_IA = 4;        // versões que a IA escreve e testa no simulador por consulta
  var RODADAS_IA_CICLO = 3;  // por volta do Ciclo (automático)
  var GENS_POLIR = 5;        // gerações só de números no código da IA antes da comparação final (total)
  var GENS_POLIR_RODADA = 2; // dessas, as que cada rodada já recebe antes de ser comparada com o alvo

  var TIPS = {
    def: { t: 'Guia rápido da Otimização', b: 'Escolha a versão (Manual, Otimizado ou Aprimorado), o robô alvo e o que pode mudar. Depois rode Otimizar, +1 Ger. ou Turbo; com chave de API também dá para Aprimorar com IA.' },
    target: { t: 'Robô Alvo do Treinamento', b: 'Define antes de treinar quem recebe o código otimizado: Robô 2 (laranja, ideal para competir contra seu Robô 1) ou Robô 1 (principal).' },
    freedom: { t: 'Checklist de Graus de Liberdade', b: 'Escolha exatamente o que o treino pode alterar: parâmetros numéricos, lógica .ino, posição dos sensores no chassi, adição de sensores novos (API) ou troca de rodas/tração.' },
    live: { t: 'Otimização na arena (1 clique: Auto · 2 cliques: sem limite ∞)', b: '1 clique inicia ou pausa usando a parada selecionada (Auto / Rápida / Profunda / ∞). 2 cliques rápidos inicia em modo ∞ sem limite de gerações nem parada automática. Ciano = melhor variante; laranja = Manual; verde = variantes.' },
    gen1: { t: '+1 Geração em Enxame', b: 'Anima 1 geração inteira de enxame na tela, mede os erros na arena e aplica a melhoria no robô selecionado.' },
    turbo5: { t: 'Turbo +5 Gerações em Enxame', b: 'Passa 5 gerações rápidas em enxame diretamente na tela, evoluindo velocidades, tempos e limites para o robô alvo.' },
    reset: { t: 'Reiniciar otimização', b: 'Apaga o Otimizado e o Aprimorado desta sessão e zera o histórico. O Manual (seu código) é mantido.' },
    api: { t: 'IA via API (DeepSeek / Gemini / OpenAI)', b: 'Sua chave fica salva apenas no navegador (localStorage), detecta o provedor automaticamente e envia código + erros para aplicar no robô alvo.' },
    loadR2: { t: 'Aplicar versão no robô alvo', b: 'Copia a versão escolhida (Manual, Otimizado ou Aprimorado) para o robô alvo (Robô 1 ou Robô 2), com sensores e rodas quando permitido.' },
    duel: { t: 'Competição: Manual × versão escolhida', b: 'Coloca o Robô 1 (Manual) contra o Robô 2 (Otimizado ou Aprimorado) numa partida cronometrada, com placar ao vivo na arena.' },
    saveVer: { t: 'Salvar como nova versão', b: 'Adiciona a versão escolhida (Otimizado ou Aprimorado) como nova versão no cartão do robô, sem sobrescrever o código original.' }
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
      optAltura: document.getElementById('aiOptAltura'),
      orc: document.getElementById('aiOrcamento'),
      orcIrMin: document.getElementById('aiOrcIrMin'),
      orcIrMax: document.getElementById('aiOrcIrMax'),
      orcUsMin: document.getElementById('aiOrcUsMin'),
      orcUsMax: document.getElementById('aiOrcUsMax'),
      orcInfo: document.getElementById('aiOrcInfo'),
      btnLive: document.getElementById('aiBtnLive'),
      btnGen1: document.getElementById('aiBtnGen1'),
      btnTurbo: document.getElementById('aiBtnTurbo5'),
      btnReset: document.getElementById('aiBtnReset'),
      modeBadge: document.getElementById('aiModeBadge'),
      popSelect: document.getElementById('aiPopSelect'),
      mutSelect: document.getElementById('aiMutSelect'),
      speedSelect: document.getElementById('aiSpeedSelect'),
      stopSelect: document.getElementById('aiStopSelect'),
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
      btnCiclo: document.getElementById('aiBtnCiclo'),
      apR1: document.getElementById('aiApR1'),
      apR2: document.getElementById('aiApR2'),
      apAmbos: document.getElementById('aiApAmbos'),
      apInfo: document.getElementById('aiApInfo'),
      duelInfo: document.getElementById('aiDuelInfo'),
      compInfo: document.getElementById('aiCompInfo'),
      btnCorrigir: document.getElementById('aiBtnCorrigir'),
      vers: Array.prototype.slice.call(document.querySelectorAll('#aiVersoes [data-ver]')),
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
      bestOrigin: 'Otimização',
      selVer: 'manual', // versão em foco: manual | otimizado | aprimorado
      apiVer: null, // { code, hw, score, causas, label, model, params, vec, addSensors, polido }
      cicloAtivo: false,
      robotVer: ['manual', null], // versão carregada em cada robô
      duelVers: ['manual', 'otimizado'],
      compCache: { code: null, ok: true, error: '' },
      cicloCancel: false,
      cicloAtual: 0,
      trainedGens: 0, // gerações da linhagem atual do Otimizado
      manualAvaliado: false,
      duelVer: 'otimizado',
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
      stopMode: (ui.stopSelect && ui.stopSelect.value) || 'auto',
      bestErrors: Infinity,
      bestGen: 0,
      perfectStreak: 0,
      lastSigBestScore: -Infinity,
      duelActive: false,
      duelRafId: 0,
      duelLastTs: 0,
      duelRemainSec: 25,
      duelStats: null,
      rewardCfg: loadRewardCfg(),
      orcamento: loadOrcamento(),
      diagText: ''
    };

    try {
      var savedFreedom = JSON.parse(localStorage.getItem(STORAGE_FREEDOM) || 'null');
      if (savedFreedom && typeof savedFreedom === 'object') {
        if (ui.optParams && savedFreedom.params !== undefined) ui.optParams.checked = Boolean(savedFreedom.params);
        if (ui.optLogic && savedFreedom.logic !== undefined) ui.optLogic.checked = Boolean(savedFreedom.logic);
        if (ui.optSensorPos && savedFreedom.sensorPos !== undefined) ui.optSensorPos.checked = Boolean(savedFreedom.sensorPos);
        if (ui.optAddSensors && savedFreedom.addSensors !== undefined) ui.optAddSensors.checked = Boolean(savedFreedom.addSensors);
        if (ui.optDrive && savedFreedom.drive !== undefined) ui.optDrive.checked = Boolean(savedFreedom.drive);
        state.alturaMaxCm = alturaLivre(savedFreedom);
      }
    } catch (e) {}

    // Otimizar uma linhagem que veio da IA ajusta só os números: a lógica da IA é preservada.
    function getFreedomTreino() {
      var f = getFreedom();
      if (state.trainFrom === 'aprimorado') f.logic = false;
      return f;
    }
    function getFreedom() {
      return {
        params: ui.optParams ? ui.optParams.checked : true,
        logic: ui.optLogic ? ui.optLogic.checked : true,
        sensorPos: ui.optSensorPos ? ui.optSensorPos.checked : false,
        addSensors: ui.optAddSensors ? ui.optAddSensors.checked : false,
        drive: ui.optDrive ? ui.optDrive.checked : false,
        alturaMaxCm: alturaLivre({ alturaMaxCm: state.alturaMaxCm })
      };
    }

    function saveFreedom() {
      var f = getFreedom();
      if (state.sensAuto) f.addSensors = false; // ligado pela pista, não pelo usuário
      try { localStorage.setItem(STORAGE_FREEDOM, JSON.stringify(f)); } catch (e) {}
    }

    // Liga Sensores nas pistas que pedem ultrassom quando o robô não tem nenhum, e desliga ao sair delas.
    // Quem desmarca a opção continua sem ela até trocar de pista.
    function sincronizarSensAuto() {
      if (!ui.optAddSensors || !sim.getArenaInfo) return;
      var arena = sim.getArenaInfo();
      var preset = arena.preset;
      if (state.sensRecusado && state.sensRecusado !== preset) state.sensRecusado = '';
      var fr = getFreedom();
      var pede = pistaPedeUltrassom(preset) && fr.logic !== false;
      // ligado pela pista, só desliga ao sair dela: o Otimizado aplicado no Robô 1 já traz ultrassom
      if (pede && !state.sensAuto && (fr.addSensors || state.sensRecusado || temSensoresDeRumo(sensoresDoRobo()))) return;
      if (pede === Boolean(state.sensAuto)) return;
      state.sensAuto = pede;
      ui.optAddSensors.checked = pede;
      state.bestSensors = null;
      state.apiAddedSensors = false;
      state.elitePool = null;
      state.bestGenome = null;
    }

    // Orçamento de sensores: só vale com "Sensores" marcado.
    function orcamentoAtivo() {
      return getFreedom().addSensors ? normalizarOrcamento(state.orcamento) : null;
    }
    function motorAf() { return /\bAF_DCMotor\b/.test(state.evolveCode || state.baseCodeSnapshot || ''); }

    function renderOrcamento() {
      if (!ui.orc) return;
      var fr = getFreedom();
      ui.orc.hidden = !fr.addSensors;
      var lblSens = ui.optAddSensors ? ui.optAddSensors.closest('.ai-perm') : null;
      var semLogica = fr.addSensors && fr.logic === false;
      if (lblSens) lblSens.classList.toggle('aviso', Boolean(semLogica));
      if (!fr.addSensors) return;
      var o = normalizarOrcamento(state.orcamento);
      [[ui.orcIrMin, o.irMin], [ui.orcIrMax, o.irMax], [ui.orcUsMin, o.usMin], [ui.orcUsMax, o.usMax]].forEach(function (pr) {
        if (pr[0] && document.activeElement !== pr[0] && String(pr[0].value) !== String(pr[1])) pr[0].value = String(pr[1]);
      });
      if (ui.orcIrMin) ui.orcIrMin.closest('.ai-orc-par').classList.toggle('fixo', o.irMin === o.irMax);
      if (ui.orcUsMin) ui.orcUsMin.closest('.ai-orc-par').classList.toggle('fixo', o.usMin === o.usMax);
      if (ui.orcInfo) {
        var c = contarSensores(sensoresDoRobo());
        var txt;
        var tip;
        if (semLogica) {
          txt = '⚠ Sem Lógica: só a IA muda';
          tip = 'Sem "Lógica", a otimização ajusta só números do seu código, que lê pinos fixos: sensores novos não seriam lidos. Marque Lógica para a otimização pôr/tirar sensores; a IA pode mudar mesmo assim.';
        } else {
          txt = (state.sensAuto ? 'Ligado pela pista · ' : '') + 'Robô: ' + c.ir + ' IR · ' + c.dist + ' US';
          tip = 'Seu robô tem ' + c.ir + ' IR e ' + c.dist + ' sensor(es) de distância. A otimização e a IA ficam dentro da quantidade escolhida; mínimo = máximo fixa.' +
            (state.sensAuto ? ' Sensores foi ligado porque esta pista pede ultrassom e giroscópio e o robô não tem os dois; desmarque se não quiser.' : '');
        }
        if (ui.orcInfo.textContent !== txt) ui.orcInfo.textContent = txt;
        ui.orcInfo.classList.toggle('aviso', Boolean(semLogica));
        if (ui.orcInfo.getAttribute('data-tip') !== tip) ui.orcInfo.setAttribute('data-tip', tip);
      }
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

    var SEM_CHAVE_MSG = 'Sem chave · otimização local';
    var SEM_CHAVE_TIP = 'Nenhuma chave de API informada · a otimização local funciona normalmente';
    function setApiAlert(msg, tipo, tip) {
      ui.apiStatus.setAttribute('data-tip', tip || msg);
      ui.apiStatus.textContent = msg;
      ui.apiStatus.className = 'ai-alerta ' + tipo;
      ui.apiStatus.style.color = '';
    }
    function updateApiStatus(customMsg, isErr) {
      if (!ui.apiStatus) return;
      if (customMsg) {
        setApiAlert(customMsg, isErr ? 'erro' : 'info');
        return;
      }
      var rawVal = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (rawVal) {
        var info = detectProviderAndModel(rawVal, ui.modelSelect ? ui.modelSelect.value : 'auto');
        setApiAlert('Chave ' + info.label + ' detectada', 'ok', 'Chave ' + info.label + ' detectada (' + info.model + ') · salva só neste navegador');
      } else {
        setApiAlert(SEM_CHAVE_MSG, 'aviso', SEM_CHAVE_TIP);
      }
      renderVersoes();
    }
    updateApiStatus();

    function buildEnv() {
      var info = sim.getArenaInfo();
      AVAL_TICKS = ticksDaProva(info.preset, info); // avaliação da IA dura o mesmo que o treino desta prova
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
        infExtras: info.infExtras || null,
        efeitoPiso: info.efeitoPiso || null,
        rewardCfg: rwCfg,
        sampleFloor: function (x, y) { return sim.sampleFloorLuminance(x, y); },
        raycast: function (x, y, th, maxCm, hCm) { return sim.raycastDistanceCm(x, y, th, maxCm, -1, hCm); }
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
      ctx.fillText('━ Manual: ' + state.baseScore + '   ━ Otimizado: ' + state.bestScore, 8, 12);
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

    var SVG_CADEADO = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    function renderAltura() {
      var b = ui.optAltura;
      if (!b) return;
      var v = alturaLivre({ alturaMaxCm: state.alturaMaxCm });
      var chave = String(v);
      if (b.getAttribute('data-alt') === chave) return;
      b.setAttribute('data-alt', chave);
      b.classList.toggle('on', v > 0);
      b.setAttribute('aria-pressed', v > 0 ? 'true' : 'false');
      b.querySelector('.alt-ico').innerHTML = v ? ('<span class="alt-num">' + v + '<small>cm</small></span>') : SVG_CADEADO;
      b.querySelector('.alt-txt').textContent = v ? 'Altura até' : 'Altura fixa';
      b.setAttribute('aria-label', v
        ? ('Altura dos ultrassons pode variar de 1 até ' + v + ' cm · clique para mudar')
        : 'Altura dos ultrassons: fixa · clique para deixar variar');
    }

    function renderUI() {
      sincronizarSensAuto();
      renderAltura();
      renderOrcamento();
      if (ui.kpiGen) ui.kpiGen.textContent = NOME_VER[versaoEmFoco()];
      if (ui.kpiStatus) {
        var stCfg = getStopConfig();
        var infMark = state.stopMode === 'infinito' ? ' ∞' : '';
        var liveTxt = 'Otimizando' + infMark + ' (' + targetLabel() + ')';
        if (state.liveMode) {
          if (!state.completed && state.stagnantGens >= 5) {
            liveTxt = 'Buscando rota' + infMark + ' (choque Gen ' + state.generation + ')';
          } else if (state.completed && stCfg.patience !== Infinity && state.stagnantGens > 0) {
            liveTxt = 'Refinando (platô ' + state.stagnantGens + '/' + stCfg.patience + ')';
          }
        }
        ui.kpiStatus.textContent = state.duelActive ? 'Competindo' : (state.liveMode ? liveTxt : (temOtimizado() ? state.bestOrigin : 'Aguardando'));
      }
      renderVersoes();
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
        var verAp = versaoEmFoco();
        var loadR2Html = '<i class="logo-rs" aria-hidden="true"></i> Aplicar o ' + NOME_VER[verAp] + ' no Robô ' + (state.targetRobot === 0 ? '1' : '2');
        if (ui.btnLoadR2.innerHTML !== loadR2Html) ui.btnLoadR2.innerHTML = loadR2Html;
      }
      if (ui.btnLive) {
        ui.btnLive.textContent = (state.liveMode && state.liveRunKind === 'live') ? '⏸ Pausar' : '▶ Otimizar';
        var tipLive = (state.liveMode && state.liveRunKind === 'live') ? 'Pausar a otimização (o Otimizado fica guardado)' : textoPartida('Otimizar');
        if (ui.btnLive.getAttribute('data-tip') !== tipLive) ui.btnLive.setAttribute('data-tip', tipLive);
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
      if (ui.stopSelect && ui.stopSelect.value !== state.stopMode) {
        ui.stopSelect.value = state.stopMode;
      }
      if (ui.modeBadge) {
        var frMode = getFreedom();
        ui.modeBadge.textContent = frMode.logic !== false ? 'Lógica evolutiva → .ino' : 'Só Parâmetros';
      }
      if (ui.btnDuel) {
        ui.btnDuel.textContent = state.duelActive ? '⏹ Parar Duelo' : ('🏆 Competir: R1 ' + NOME_VER[verR(0)] + ' × R2 ' + NOME_VER[verR(1)]);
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
      if (st0 && st0.hwConfig && (state.robotVer[0] === 'manual' || !state.robotVer[0])) {
        state.hwManual = { driveId: st0.hwConfig.driveId, sensors: cloneSensorSpecs(st0.hwConfig.sensors || []) };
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
          state.trainedGens = 0;
          state.manualAvaliado = false;
          if (state.selVer === 'otimizado') state.selVer = 'manual';
          state.elitePool = null;
          state.bestGenome = null;
          state.bestSensors = null;
          state.apiAddedSensors = false;
          state.eliteVec = Object.assign({}, bVec);
          state.bestAiCode = code;
          state.otimHw = null;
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
        } else if (g._kind === 'campo' || g._kind === 'misto') {
          diffs.push('<code>Memória de rumo' + (g._kind === 'misto' ? ' + linha' : '') + ': vel ' + g.velBase + ' · folga ' + g.folgaCm + 'cm · alcance ' + g.alcanceCm + 'cm' + (g._kind === 'misto' ? ' · linha ' + g.velLinha : '') + '</code>');
        } else if (g._kind === 'maze') {
          var usCnt = (state.bestSensors || []).filter(function (s) { return s.typeId === 'hcsr04' || s.typeId === 'vl53l0x' || s.typeId === 'e18d80'; }).length;
          if (usCnt >= 3) {
            diffs.push('<code>Desvio 3×US: vel ' + g.velBase + ' · front ' + g.distFrontCm + 'cm · lat ' + g.distSideCm + 'cm · kpObs ' + g.kpObs + '</code>');
          } else {
            diffs.push('<code>Labirinto 1×US: vel ' + g.velBase + ' · dist ' + g.distFrontCm + 'cm · peek ' + g.tempoPeekMs + 'ms</code>');
          }
        } else if (g._kind === 'sumo') {
          diffs.push('<code>Sumô: atq ' + g.velAtaque + ' · busca ' + g.velBusca + ' · dist ' + g.distAlvoCm + 'cm · procura ' + (['esq.', 'alterna', 'dir.'][ladoBuscaGene(g) + 1]) + '</code>');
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
      if (state.otimHw) {
        var rsD = resumoSensores(sensoresDoRobo(), state.otimHw.sensors);
        if (rsD.mudou) diffs.push('<code>Sensores: <b>' + escHtml(rsD.txt) + '</b></code>');
      }
      return diffs.length ? ('<div>Ajustes: ' + diffs.join(' · ') + '</div>') : '<div>Sem alteração paramétrica ainda.</div>';
    }

    // Hardware com que o campeão de uma geração roda (guardado junto com o código do Otimizado).
    function hwOtimDe(hwBase, fr, sensores, driveId) {
      return {
        driveId: (fr.drive && driveId) ? driveId : ((hwBase && hwBase.driveId) || '2wd-traseira'),
        sensors: cloneSensorSpecs(((fr.sensorPos || fr.addSensors || alturaLivre(fr)) && Array.isArray(sensores) && sensores.length) ? sensores : ((hwBase && hwBase.sensors) || []))
      };
    }
    function hwDoOtimizado(hwBase) {
      return state.otimHw || { driveId: (hwBase && hwBase.driveId) || '2wd-traseira', sensors: (hwBase && hwBase.sensors) || [] };
    }
    // Sensores de referência = os do Manual (o robô como o usuário montou).
    function sensoresDoRobo() {
      if (state.hwManual) return state.hwManual.sensors || [];
      var st = sim.getRobotState ? sim.getRobotState(0) : null;
      return (st && st.hwConfig && st.hwConfig.sensors) || [];
    }

    // Na linhagem do Aprimorado, avalia com o hardware que a IA usou (sensores/rodas novos).
    function hwParaTreino() {
      var base = getActiveRobotDriveSpeed();
      if (state.trainFrom !== 'aprimorado' || !state.apiVer || !state.apiVer.hw) return base;
      var hwA = state.apiVer.hw;
      var cfg = Object.assign({}, base.hwCfg);
      if (state.apiVer.drive && hwA.driveId) cfg.driveId = hwA.driveId;
      if (state.apiVer.addSensors && Array.isArray(hwA.sensors) && hwA.sensors.length) cfg.sensors = hwA.sensors;
      var drv = ((global.RoboStormCatalog || {}).DRIVES || []).find(function (d) { return d.id === cfg.driveId; });
      return { hwCfg: cfg, speedPx: base.speedPx, axleFwd: drv ? drv.axleFwd : base.axleFwd };
    }

    function getActiveRobotDriveSpeed() {
      var st = sim.getRobotState(0);
      var cat = global.RoboStormCatalog || {};
      var hwCfg = st.hwConfig;
      // Robô 1 com outra versão aplicada: o Manual continua medido com o hardware original dele.
      if (hwCfg && state.hwManual && state.robotVer[0] && state.robotVer[0] !== 'manual') {
        hwCfg = Object.assign({}, hwCfg, { driveId: state.hwManual.driveId || hwCfg.driveId, sensors: state.hwManual.sensors });
      }
      var mot = (cat.MOTORS || []).find(function (m) { return m.id === (hwCfg && hwCfg.motorId); });
      var drv = (cat.DRIVES || []).find(function (d) { return d.id === (hwCfg && hwCfg.driveId); });
      return {
        hwCfg: hwCfg,
        speedPx: mot ? mot.speedPx : 142,
        axleFwd: drv ? drv.axleFwd : -10
      };
    }

    // Pista fixa: compara com a nota guardada. Pista aleatória: as pistas mudam a cada geração, então
    // só vale vencer o campeão atual (o "elite", reavaliado nas MESMAS pistas desta geração).
    // Aviso de estagnação coerente com o que realmente está sendo otimizado.
    function avisoEstagnacao(hibrido) {
      var n = state.stagnantGens;
      var dica;
      if (state.trainFrom === 'aprimorado') {
        dica = 'ajustando só os números do código da IA (a lógica dela é mantida). Pause e tente <b>⟳ Ciclo</b> ou <b>✨ Aprimorar</b> de novo, ou otimize a partir do <b>Manual</b>.';
      } else if (hibrido) {
        dica = 'com a Lógica evolutiva: o modelo da arena chegou ao limite. Pause e tente <b>✨ Aprimorar com IA</b> para outra estratégia' + (getFreedom().addSensors ? ' ou mais sensores' : '') + '.';
      } else {
        dica = 'ajustando só os números. Marque <b>Lógica</b> ou tente <b>✨ Aprimorar com IA</b>.';
      }
      return '<div style="margin-top:4px;color:#FBBF24">⚠ Sem avanço há ' + n + ' gerações ' + dica + '</div>';
    }

    var STOP_PRESETS = {
      auto:     { label: 'Auto',     minGens: 15,       patience: 12,       perfectGens: 5,        maxGens: 60,       minGainPct: 0.01,  minGainPts: 15 },
      rapida:   { label: 'Rápida',   minGens: 10,       patience: 8,        perfectGens: 3,        maxGens: 30,       minGainPct: 0.01,  minGainPts: 15 },
      profunda: { label: 'Profunda', minGens: 25,       patience: 20,       perfectGens: 6,        maxGens: 120,      minGainPct: 0.008, minGainPts: 10 },
      infinito: { label: '∞ Manual', minGens: Infinity, patience: Infinity, perfectGens: Infinity, maxGens: Infinity, minGainPct: 0,     minGainPts: 0 }
    };
    function getStopConfig() {
      return STOP_PRESETS[state.stopMode] || STOP_PRESETS.auto;
    }
    function totalErrosAg(ag) {
      if (!ag) return Infinity;
      return (ag.errBorda || 0) + (ag.errLinha || 0) + (ag.errColisao || 0) + (ag.errTravado || 0) + (ag.errCodigo || 0);
    }

    function superouCampeao(bestAg, eliteAg, bestScore, aleatoria) {
      if (state.generation === 1) return true;
      // Trava anti-descarte: se removeu sensor, nao promove com perda de conclusao, mais erros ou ganho irrisorio (memorizacao).
      if (state.bestSensors && bestAg && Array.isArray(bestAg.sensors) && bestAg.sensors.length < state.bestSensors.length) {
        if (state.completed && !bestAg.completed) return false;
        if (Number.isFinite(state.bestErrors) && totalErrosAg(bestAg) > state.bestErrors) return false;
        if (bestScore < state.bestScore + Math.max(15, Math.abs(state.bestScore) * 0.015)) return false;
      }
      if (aleatoria && eliteAg) return bestAg !== eliteAg && bestAg.score > eliteAg.score;
      return bestScore > state.bestScore;
    }

    async function runOneGeneration(withNote, interno) {
      if (!interno && activeAiAbort) activeAiAbort.abort();
      stopDuel();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();
      sincronizarSensAuto();
      if (!interno) prepararLinhagem();

      var env = buildEnv();
      var hwStats = hwParaTreino();
      var popCount = Number(ui.popSelect ? ui.popSelect.value : 20) || 20;
      var mutRate = Number(ui.mutSelect ? ui.mutSelect.value : 0.28) || 0.28;

      var evolveSource = state.evolveCode || state.baseCodeSnapshot;
      var fr = getFreedomTreino();
      var isHybridMode = (fr.logic !== false);
      if (!state.baseDriveId && hwStats.hwCfg && hwStats.hwCfg.driveId) state.baseDriveId = hwStats.hwCfg.driveId;
      var runTicks = env.infinito ? (state.infHorizonTicks || 2000) : ticksDaProva(env.preset, env);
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
        eliteDriveId: state.bestDriveId,
        orcamento: orcamentoAtivo()
      });

      if (env.infinito && res.ok && res.bestAgent && !res.bestAgent.morto) {
        state.infHorizonTicks = Math.min(15000, Math.round((state.infHorizonTicks || 2000) * 1.6));
      }

      state.baseScore = res.baseScore;
      state.manualAvaliado = true;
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
        if ((fr.sensorPos || isHybridMode || alturaLivre(fr)) && res.bestSensors) {
          state.bestSensors = cloneSensorSpecs(res.bestSensors);
          state.apiAddedSensors = false;
        }
        if (fr.drive && res.bestDriveId) state.bestDriveId = res.bestDriveId;
        state.otimHw = hwOtimDe(hwStats.hwCfg, fr, res.bestSensors, res.bestDriveId);
        previaXray();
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
          state.bestOrigin = 'Otimização (Gen ' + state.generation + ')';
        }
      } else {
        state.stagnantGens++;
        // Pista aleatória: o campeão foi medido de novo nas pistas desta geração; vale essa nota.
        if (res.ok && res.pistaAleatoria && res.eliteAgent) state.bestScore = Math.round(res.eliteAgent.score);
      }
      state.history.push({ gen: state.generation, base: res.baseScore, best: state.bestScore });
      state.generation++;
      if (res.ok) state.trainedGens++;

      var stagWarn = state.stagnantGens >= 3 ? avisoEstagnacao(isHybridMode) : '';
      if (!res.ok) {
        state.diagText = '<span style="color:#FCA5A5">Erro de sintaxe no código: ' + escHtml(res.error) + '. Use "Aprimorar com IA" para corrigir automaticamente.</span>';
      } else {
        state.diagText = '<b>Geração ' + (state.generation - 1) + ':</b> Manual ' + res.baseScore + ' pts · Otimizado ' + state.bestScore + ' pts.' + buildParamDiffHtml() + stagWarn;
      }
      if (withNote !== false) renderUI();
      return res;
    }

    async function runTurbo(count) {
      var n = count || 5;
      if (ui.btnTurbo) ui.btnTurbo.disabled = true;
      state.turboAtivo = true;
      renderVersoes();
      try {
        for (var i = 0; i < n; i++) {
          await runOneGeneration(false);
          if (i % 2 === 1) renderUI();
          await new Promise(function (r) { setTimeout(r, 0); });
        }
        renderUI();
      } finally {
        state.turboAtivo = false;
        if (ui.btnTurbo) ui.btnTurbo.disabled = false;
        renderVersoes();
      }
    }

    // A arena esconde a partida parada (bola laranja, rivais, robôs) enquanto o enxame treina.
    drawSwarmOverlay.ocultaPartida = true;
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
      // Raio-X ao vivo: sensores do líder do enxame × Manual (no máximo ~3 vezes por segundo).
      var agoraPv = Date.now();
      if (agoraPv - previaUlt > 330) {
        previaUlt = agoraPv;
        var lid = (isInf && leaderCam) ? leaderCam : best;
        if (lid && lid.sensors) previaXray(lid.sensors, 'LÍDER');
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
        if ((isInf || a.morto) && a.aborted) {
          ctx.save();
          ctx.fillStyle = '#EF4444';
          ctx.font = '700 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✕', a.x, a.y - 16);
          ctx.restore();
        }
      }

      // Futebol: cada agente treina com a sua própria bola (o líder em destaque, as outras apagadas).
      var lidBola = leaderCam || best;
      for (var bi = 0; bi < state.liveAgents.length; bi++) {
        var ab = state.liveAgents[bi];
        if (!ab.bola || ab === lidBola) continue;
        ctx.save();
        ctx.globalAlpha = ab.aborted ? 0.10 : 0.22;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(ab.bola.x, ab.bola.y, ab.bola.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (lidBola.bola) {
        var lb = lidBola.bola;
        ctx.save();
        ctx.shadowColor = 'rgba(56, 189, 248, 0.9)';
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(lb.x, lb.y, lb.r * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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
      sincronizarSensAuto();
      if (!cfg.forceRestart) prepararLinhagem();

      var baseCompile = global.RoboStormTranspiler.transpileArduino(state.baseCodeSnapshot);
      var evolveSource = state.evolveCode || state.baseCodeSnapshot;
      var evolveCompile = evolveSource === state.baseCodeSnapshot
        ? baseCompile
        : global.RoboStormTranspiler.transpileArduino(evolveSource);
      if (!baseCompile.ok && !evolveCompile.ok) {
        state.diagText = '<span style="color:#FCA5A5">Corrija o erro de sintaxe ou clique em "Aprimorar com IA" primeiro: ' + escHtml(baseCompile.error) + '</span>';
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
      var hwStats = hwParaTreino();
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
        liveEps = episodiosPara(env.rewardCfg, false, env, true, Boolean(getFreedomTreino().addSensors));
        hwStats = hwParaTreino(); // na linhagem do Aprimorado: sensores/rodas da IA
        popCount = Number(ui.popSelect ? ui.popSelect.value : 24) || 24;
        mutRate = Number(ui.mutSelect ? ui.mutSelect.value : 0.28) || 0.28;
        evolveSource = state.evolveCode || state.baseCodeSnapshot;
        evolveCompile = evolveSource === state.baseCodeSnapshot
          ? baseCompile
          : global.RoboStormTranspiler.transpileArduino(evolveSource);
        if (!evolveCompile.ok) evolveSource = state.baseCodeSnapshot;

        var fr = getFreedomTreino();
        isHybridGen = (fr.logic !== false);
        liveMaxTicks = env.infinito
          ? (kind === 'live' ? Math.min(HORIZONTE_VIVO_MAX, state.infHorizonTicks || 2000) : (state.infHorizonTicks || 2000))
          : ticksDaProva(env.preset, env);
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
            orcamento: orcamentoAtivo(),
            af: /\bAF_DCMotor\b/.test(evolveSource || ''),
            env: env,
            episodio: liveEps[0],
            diversityShock: Boolean(!state.completed && state.stagnantGens >= 5)
          }
        );
        state.liveTickIdx = 0;
        var cache = {};
        if (baseCompile.ok) cache[state.baseCodeSnapshot] = baseCompile;
        var srcGen = evolveSource;
        liveCtx = {
          codigoDe: function (ag) { return ag.idx === 0 ? state.baseCodeSnapshot : applyParamsToCode(srcGen, state.params, ag.vec, ''); },
          codigoHibrido: function (ag) { return compileHybridPolicyToArduino(ag.genome, srcGen, env.preset, ag.sensors, '', env, { speedPx: hwStats.speedPx, axleFwd: ag.axleFwd }); },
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
          if (lote.every(function (ag) { return ag.aborted; })) {
            state.liveTickIdx = liveMaxTicks;
            break;
          }
          if (state.liveTickIdx >= liveMaxTicks) break;
        }

        sim._drawFrame();

        if (state.liveTickIdx >= liveMaxTicks) {
          var survivedHorizon = env.infinito && lote.some(function (ag) { return !ag.morto; });
          if (survivedHorizon) {
            state.infHorizonTicks = Math.min(15000, Math.round((state.infHorizonTicks || 2000) * 1.6));
          }
          lote.forEach(function (ag) { ag.aborted = true; });
          // Cenários extras (desvio de motor para o outro lado...) rodam sem desenhar; nota = média.
          var extraCap = env.infinito ? liveMaxTicks : Math.min(liveMaxTicks, 1000);
          if (liveEps.length > 1 && liveCtx) {
            await episodiosExtras(lote, liveEps.slice(1), liveCtx, extraCap, 0.04, env.preset);
            if (!state.liveMode || state.liveAgents !== lote) return;
          }
          if (liveCtx) {
            await finalDosMelhores(lote, liveCtx, extraCap, 0.04, env.preset);
            if (!state.liveMode || state.liveAgents !== lote) return;
          }
          var bAg = lote[0];
          var bestAg = melhorAgente(lote, evolveSource !== state.baseCodeSnapshot);
          var sortedGenomes = state.liveAgents
            .filter(function (a) { return a.isHybrid && a.genome; })
            .sort(function (a, b) { return b.score - a.score; });
          var eliteLive = lote.filter(function (a) { return a.isBestPrev; })[0] || null;
          var aleatLive = Boolean(env.aleatoria);
          state.baseScore = Math.round(bAg.score);
          state.manualAvaliado = true;
          state.causas = {
            base: { borda: bAg.errBorda, linha: bAg.errLinha, colisao: bAg.errColisao, travado: bAg.errTravado, codigo: bAg.errCodigo },
            ia: { borda: bestAg.errBorda, linha: bestAg.errLinha, colisao: bestAg.errColisao, travado: bestAg.errTravado, codigo: bestAg.errCodigo }
          };
          var frStag = getFreedomTreino();
          var wpsNow = getWaypointsForPreset(env.preset, null, env.waypoints) || [];
          var venceuAgora = superouCampeao(bestAg, eliteLive, Math.round(bestAg.score), aleatLive);
          if (sortedGenomes.length && (aleatLive || venceuAgora || !state.elitePool)) {
            state.elitePool = buildCompetitiveElitePool(sortedGenomes, state.elitePool);
          } else if (!aleatLive && state.bestGenome) {
            // Garante que o genoma vencedor nunca seja contaminado por uma geracao mais fraca
            var gLock = Object.assign({}, state.bestGenome);
            state.elitePool = [gLock, Object.assign({}, gLock)];
          }
          if (!venceuAgora && aleatLive && eliteLive) {
            state.bestScore = Math.round(eliteLive.score); // campeão reavaliado nas pistas desta geração
          }
          if (venceuAgora) {
            var prevCompleted = Boolean(state.completed);
            var stopCfgNow = getStopConfig();
            state.bestScore = Math.round(bestAg.score);
            state.bestErrors = totalErrosAg(bestAg);
            state.bestGen = state.generation;
            var minDelta = Math.max(stopCfgNow.minGainPts, Math.abs(Number.isFinite(state.lastSigBestScore) ? state.lastSigBestScore : 0) * stopCfgNow.minGainPct);
            if (!Number.isFinite(state.lastSigBestScore) || state.bestScore >= state.lastSigBestScore + minDelta || (!prevCompleted && bestAg.completed)) {
              state.stagnantGens = 0;
              state.lastSigBestScore = state.bestScore;
            } else {
              state.stagnantGens++;
            }
            state.eliteVec = bestAg.vec;
            state.maxWpReached = bestAg.maxWpReached || 0;
            state.wpTotal = wpsNow.length;
            if (bestAg.completed) state.completed = true;
            if ((frStag.sensorPos || isHybridGen || alturaLivre(frStag)) && bestAg.sensors) {
              state.bestSensors = cloneSensorSpecs(bestAg.sensors);
              state.apiAddedSensors = false;
            }
            if (frStag.drive && bestAg.driveId) {
              state.bestDriveId = bestAg.driveId;
            }
            state.otimHw = hwOtimDe(hwStats.hwCfg, frStag, bestAg.sensors, bestAg.driveId);
            previaXray();
            if (isHybridGen && bestAg.isHybrid && bestAg.genome) {
              state.bestGenome = Object.assign({}, bestAg.genome);
              var genCode = compileHybridPolicyToArduino(
                bestAg.genome,
                evolveSource,
                env.preset,
                bestAg.sensors,
                'Geração ' + state.generation + ' · Score ' + state.bestScore + ' pts',
                env,
                { speedPx: hwStats.speedPx, axleFwd: bestAg.axleFwd }
              );
              var genCheck = global.RoboStormTranspiler.transpileArduino(genCode);
              if (genCheck.ok) state.bestAiCode = genCode;
              state.bestOrigin = 'Lógica evolutiva' + (bestAg.completed ? ' · completa' : '') + ' (Gen ' + state.generation + ')';
            } else {
              state.bestGenome = null;
              state.bestAiCode = applyParamsToCode(evolveSource, state.params, state.eliteVec, 'Geração ' + state.generation + ' · Score ' + state.bestScore + ' pts');
              if (state.trainFrom === 'aprimorado') {
                state.bestOrigin = 'Aprimorado + Otimização (Gen ' + state.generation + ')';
              } else {
                state.bestOrigin = 'Otimização (Gen ' + state.generation + ')';
              }
            }
          } else {
            state.stagnantGens++;
          }
          if (!env.infinito && state.completed && state.bestErrors === 0) state.perfectStreak++;
          else state.perfectStreak = 0;

          state.history.push({ gen: state.generation, base: state.baseScore, best: state.bestScore });
          state.generation++;
          state.trainedGens++;
          state.liveGensLeft--;

          var cpSummary = state.wpTotal > 0
            ? (' · ' + (state.completed ? '✓ PROVA COMPLETA!' : ('CP ' + state.maxWpReached + '/' + state.wpTotal)))
            : '';
          var liveStagWarn = state.stagnantGens >= 3 ? avisoEstagnacao(isHybridGen) : '';

          var stopCfg = getStopConfig();
          var canConverge = env.infinito ? (state.bestScore > Math.max(state.baseScore, 1500)) : Boolean(state.completed);
          var autoStopReason = '';
          var autoStopWarn = false;
          if (state.liveRunKind === 'live' && stopCfg.maxGens !== Infinity) {
            if (state.perfectStreak >= stopCfg.perfectGens) {
              autoStopReason = '🏆 Meta atingida: prova completa com 0 erros (estável por ' + stopCfg.perfectGens + ' gerações · Gen ' + state.bestGen + ')';
            } else if (canConverge && state.trainedGens >= stopCfg.minGens && state.stagnantGens >= stopCfg.patience) {
              autoStopReason = '✓ Convergiu: platô de ' + state.stagnantGens + ' gerações (melhor código na Gen ' + (state.bestGen || state.generation - 1) + ')';
            } else if (state.trainedGens >= stopCfg.maxGens) {
              autoStopWarn = !canConverge;
              autoStopReason = canConverge
                ? ('⏱ Limite de ' + stopCfg.maxGens + ' gerações atingido (melhor código na Gen ' + (state.bestGen || state.generation - 1) + ')')
                : ('⚠ Limite de ' + stopCfg.maxGens + ' gerações sem completar a prova (melhor na Gen ' + (state.bestGen || state.generation - 1) + ') — tente ✨ IA cria ou aumente o limite');
            }
          }

          if (autoStopReason) {
            stopLiveSwarm();
            applyBestCodeToTargetRobot(true);
            state.diagText = '<b style="color:' + (autoStopWarn ? '#FBBF24' : '#34D399') + '">' + autoStopReason + ' (' + env.preset + ') → ' + targetLabel() + ':</b> Manual ' + state.baseScore + ' pts · Otimizado ' + state.bestScore + ' pts' + cpSummary + '.' + buildParamDiffHtml();
            renderUI();
            return;
          }

          if (state.liveGensLeft <= 0) {
            stopLiveSwarm();
            applyBestCodeToTargetRobot(true);
            state.diagText = '<b>Otimização Gen ' + (state.generation - 1) + ' concluído (' + env.preset + ') → ' + targetLabel() + ':</b> Manual ' + state.baseScore + ' pts · Otimizado ' + state.bestScore + ' pts' + cpSummary + '.' + buildParamDiffHtml() + liveStagWarn;
            renderUI();
            return;
          }
          if (bestAg.completed && state.targetRobot === 1) {
            applyBestCodeToTargetRobot(false);
            sim.setOverlayRenderer(drawSwarmOverlay);
          }

          state.diagText = '<b>Otimização Gen ' + (state.generation - 1) + ' (' + env.preset + ' · ' + targetLabel() + '):</b> Manual ' + state.baseScore + ' pts · Otimizado ' + state.bestScore + ' pts' + cpSummary + '.' + buildParamDiffHtml() + liveStagWarn;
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

    var AVAL_TICKS = TICKS_PADRAO;  // 700 × 40 ms = 28 s simulados (igual ao treino; buildEnv ajusta por prova)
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
        '.ia-aval.cartao{top:50%;left:50%;right:auto;transform:translate(-50%,-50%);width:340px}',
        // Rodadas da IA (cada código testado no simulador) e tabela da decisão.
        '.ia-aval .av-rodadas{margin:6px 0 2px;font:12px/1.3 var(--sans,sans-serif)}',
        '.ia-aval .av-rodadas[hidden],.ia-aval .av-rod-acoes[hidden],.ia-aval .av-tab:empty{display:none}',
        '.ia-aval .av-rodadas>div,.ia-aval .av-tab>div{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:6px;align-items:baseline;padding:3px 0;border-top:1px solid rgba(148,163,184,.12)}',
        '.ia-aval .av-tab>div{grid-template-columns:auto minmax(0,1fr) auto}',
        '.ia-aval .av-tab span{white-space:nowrap}',
        '.ia-aval .av-tab small{text-align:right}',
        '.ia-aval.cartao h4,.ia-aval.cartao .av-etapa,.ia-aval.cartao .av-tempo,.ia-aval.cartao .av-barra,.ia-aval.cartao .av-linha,.ia-aval.cartao .av-vel{display:none}',
        '.ia-aval .av-rodadas>div>span:first-child{font:700 11px var(--mono,monospace);color:#94a3b8}',
        '.ia-aval .av-rodadas>div>span:nth-child(2),.ia-aval .av-tab small{color:#cbd5e1;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.ia-aval .av-rodadas b,.ia-aval .av-tab b{font:700 13px var(--mono,monospace);color:#e2e8f0}',
        '.ia-aval .av-rodadas .alvo span,.ia-aval .av-rodadas .alvo b{color:#FDBA74}',
        '.ia-aval .av-rodadas .melhor b,.ia-aval .av-tab .top b{color:#6EE7B7}',
        '.ia-aval .av-rodadas .ruim b{color:#FCA5A5}',
        '.ia-aval .av-rodadas .vazia span:nth-child(2){color:#64748b;font-style:italic}',
        '.ia-aval .av-tab .ia span{color:#7DD3FC;font-weight:700}',
        '.ia-aval .av-tab{margin:0 0 8px;font:12px/1.35 var(--sans,sans-serif)}',
        '.ia-aval .av-rod-acoes{display:flex;justify-content:flex-end;margin-top:6px}'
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
        '<div class="av-rodadas" data-r="rodadas" hidden></div>' +
        '<div class="av-rod-acoes" data-r="rodAcoes" hidden><button type="button" data-r="encerrar" title="Para de pedir novas versões e segue com o melhor código testado">⏭ Seguir com a melhor</button></div>' +
        '<div class="av-res" data-r="res" hidden>' +
          '<div class="av-titulo" data-r="rTit"></div>' +
          '<div class="av-msg" data-r="rMsg"></div>' +
          '<div class="av-tab" data-r="rTab"></div>' +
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
          r('lCamp').style.display = on ? '' : 'none';
          r('lIa').style.display = on ? '' : 'none';
        },
        // caixa = canto da arena (rodadas) · barra = faixa fina (corrida) · cartao = centro (decisão)
        modo: function (m) { el.className = 'ia-aval' + (m === 'barra' ? ' barra' : (m === 'cartao' ? ' cartao' : '')); },
        setVel: function (v) {
          ctl.vel = v;
          Array.prototype.forEach.call(r('vel').querySelectorAll('button[data-v]'), function (x) {
            x.setAttribute('aria-pressed', Number(x.getAttribute('data-v')) === v ? 'true' : 'false');
          });
        },
        encerrar: false,
        aoEncerrar: null,
        mostrarRodadas: function (on) {
          r('rodadas').hidden = !on;
          if (!on) r('rodAcoes').hidden = true;
        },
        rodadas: function (lista, alvo, alvoNome, max, melhor, fim) {
          var html = '<div class="alvo"><span>Alvo</span><span>' + escHtml(alvoNome ? ('melhor atual: ' + alvoNome) : 'nenhuma versão válida') + '</span><b>' + (alvo === null || alvo === undefined ? '—' : alvo + ' pts') + '</b></div>';
          for (var i = 0; i < max; i++) {
            var rd = lista[i];
            if (!rd) {
              html += '<div class="vazia"><span>R' + (i + 1) + '</span><span>' + (!fim && i === lista.length ? 'IA escrevendo…' : '—') + '</span><b></b></div>';
              continue;
            }
            var desc = rd.desc || (rd.av ? errosTexto(rd.av.causas).replace(/^erros: /, '') : (rd.motivo + (rd.erro ? ': ' + rd.erro : '')));
            html += '<div class="' + (rd === melhor ? 'melhor' : (rd.av ? '' : 'ruim')) + '" title="' + escHtml(desc) + '"><span>R' + rd.n + '</span><span>' + escHtml(desc) + '</span><b>' + (rd.av ? rd.av.score + ' pts' : '✗') + '</b></div>';
          }
          r('rodadas').innerHTML = html;
          r('rodAcoes').hidden = Boolean(fim) || !melhor;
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
          r('rMsg').title = cfg.msgTip || '';
          r('rTab').innerHTML = (cfg.tabela || []).map(function (ln) {
            return '<div class="' + (ln.cls || '') + '"><span>' + escHtml(ln.nome) + '</span><small>' + escHtml(ln.info || '') + '</small><b>' + escHtml(ln.pts) + '</b></div>';
          }).join('');
          r('rodadas').hidden = true;
          r('rodAcoes').hidden = true;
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

      r('encerrar').addEventListener('click', function () {
        ctl.encerrar = true;
        r('encerrar').disabled = true;
        r('encerrar').textContent = 'Encerrando…';
        if (ctl.aoEncerrar) ctl.aoEncerrar();
      });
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
          ctx.globalAlpha = (inf && a.aborted) || a.morto ? 0.35 : 1;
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
          var lbl = rotulos[i] + (a.morto ? ' ✕' : '');
          ctx.strokeText(lbl, a.x, a.y - 18);
          ctx.fillStyle = a.morto ? '#FCA5A5' : cor;
          ctx.fillText(lbl, a.x, a.y - 18);
        }
      };
    }

    // Trilhas já calculadas (avaliação headless): por onde cada código andou e onde errou (✕ com o tempo).
    function desenharTrilhas(lista) {
      return function (ctx) {
        lista.forEach(function (tr) {
          if (!tr.pts || tr.pts.length < 2) return;
          ctx.save();
          ctx.globalAlpha = tr.fraco ? 0.6 : 0.95;
          ctx.strokeStyle = tr.cor;
          ctx.lineWidth = tr.fraco ? 2 : 3;
          if (ctx.setLineDash) ctx.setLineDash(tr.fraco ? [6, 5] : []);
          ctx.beginPath();
          ctx.moveTo(tr.pts[0][0], tr.pts[0][1]);
          for (var i = 1; i < tr.pts.length; i++) ctx.lineTo(tr.pts[i][0], tr.pts[i][1]);
          ctx.stroke();
          if (ctx.setLineDash) ctx.setLineDash([]);
          var f = tr.pts[tr.pts.length - 1];
          ctx.globalAlpha = 1;
          ctx.fillStyle = tr.cor;
          ctx.fillRect(f[0] - 6, f[1] - 6, 12, 12);
          (tr.eventos || []).slice(0, 8).forEach(function (ev) {
            ctx.strokeStyle = '#EF4444';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(ev.x - 5, ev.y - 5); ctx.lineTo(ev.x + 5, ev.y + 5);
            ctx.moveTo(ev.x + 5, ev.y - 5); ctx.lineTo(ev.x - 5, ev.y + 5);
            ctx.stroke();
            if (!tr.fraco) {
              ctx.font = '700 11px monospace';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'bottom';
              ctx.lineWidth = 3;
              ctx.strokeStyle = 'rgba(8, 16, 28, 0.9)';
              ctx.strokeText(fmt1(ev.t) + 's', ev.x + 7, ev.y - 4);
              ctx.fillStyle = '#FCA5A5';
              ctx.fillText(fmt1(ev.t) + 's', ev.x + 7, ev.y - 4);
            }
          });
          ctx.font = '700 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(8, 16, 28, 0.9)';
          ctx.strokeText(tr.rotulo, f[0], f[1] - 9);
          ctx.fillStyle = tr.cor;
          ctx.fillText(tr.rotulo, f[0], f[1] - 9);
          ctx.restore();
        });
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
            var dtMs = ultimo === null ? 16 : Math.min(250, Math.max(0, agora - ultimo));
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
              if (lote.every(function (a) { return a.aborted; })) {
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
      var eps = o.eps || episodiosPara(env.rewardCfg, true, env);
      var pose = poseDoEpisodio(env, eps[0]);
      function montar(idx, codigo, hw) {
        var ag = novoAgente({
          idx: idx,
          driveId: hw.driveId || '2wd-traseira',
          sensors: cloneSensorSpecs(hw.sensors || []),
          baseSensorCount: o.baseSensorCount !== undefined ? o.baseSensorCount : (hw.sensors || []).length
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
      ctl.pular = Boolean(o.pular);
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

    // ---------- Aprimorar com IA: rodadas em que a IA testa o próprio código ----------
    // Cada versão que a IA escreve é testada na hora (milissegundos, sem animar) nos MESMOS cenários;
    // ela recebe a linha do tempo dos próprios erros e tenta de novo. A melhor rodada passa pela
    // otimização (IA cria, otimização fecha) e enfrenta a MELHOR versão que já existe, não só a que
    // está em foco: assim a IA não "parece melhor" só por ter sido comparada com o Manual.
    function hwDaVersao(v, hwMan) {
      if (v === 'aprimorado' && state.apiVer && state.apiVer.hw) return state.apiVer.hw;
      if (v === 'otimizado') return hwDoOtimizado(hwMan);
      return hwMan;
    }
    function sensoresDiferentes(a, b) {
      var la = a || [];
      var lb = b || [];
      if (la.length !== lb.length) return true;
      function chave(l) { return l.map(function (s) { return s.pin + ':' + s.typeId; }).sort().join(','); }
      return chave(la) !== chave(lb) || resumoSensores(la, lb).mudou;
    }
    function resumoAval(av) {
      if (!av || !av.ok) return 'não compila';
      var c0 = av.cenarios[0] || {};
      var p = [];
      if (c0.morte) p.push(c0.morte + ' em ' + fmt1(c0.tMorte) + ' s');
      var e = errosTexto(av.causas).replace(/^erros: /, '');
      if (e !== 'sem erros' || !p.length) p.push(e);
      return p.join(' · ');
    }
    // Desenha na arena (parada) as trilhas já calculadas; na pista infinita a câmera vai até onde a IA parou.
    function mostrarTrilhas(ctl, itens) {
      var vis = itens.filter(function (t) { return t && t.pts && t.pts.length > 1; });
      if (sim.isPistaInfinita && sim.isPistaInfinita() && sim.setFocoCamera) {
        var foco = vis.filter(function (t) { return !t.fraco; })[0] || vis[0];
        if (foco) sim.setFocoCamera(foco.pts[foco.pts.length - 1][0]);
      }
      ctl.overlay = desenharTrilhas(vis);
      sim.setOverlayRenderer(ctl.overlay);
    }

    async function runGeminiImprovement(opts) {
      opts = (opts && typeof opts === 'object' && !opts.type) ? opts : {};
      var auto = Boolean(opts.auto);
      var maxRodadas = Math.max(1, Math.min(6, Number(opts.rodadas) || (auto ? RODADAS_IA_CICLO : RODADAS_IA)));
      var prefixo = opts.rotulo ? opts.rotulo + ' · ' : '';
      var resultado = { aceito: false, motivo: '' };
      if (activeAiAbort) {
        activeAiAbort.abort();
        return resultado;
      }

      stopDuel();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();

      var key = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (!key) {
        updateApiStatus('Cole sua chave API (DeepSeek, Gemini ou OpenAI) acima primeiro.', true);
        if (ui.apiKeyInput) ui.apiKeyInput.focus();
        return resultado;
      }

      var selModel = ui.modelSelect ? ui.modelSelect.value : 'auto';
      var provInfo = detectProviderAndModel(key, selModel);
      var stageMsg = prefixo + 'Medindo as versões atuais...';
      var etapaPainel = '';
      var tEtapa = 0;
      var startedAt = Date.now();

      activeAiAbort = typeof AbortController !== 'undefined'
        ? new AbortController()
        : { signal: { aborted: false }, abort: function () { this.signal.aborted = true; } };
      var thisAbort = activeAiAbort;
      function isCancelled() {
        return Boolean(thisAbort && thisAbort.signal && thisAbort.signal.aborted);
      }
      function checar() {
        if (isCancelled()) throw new Error('Consulta cancelada pelo usuário.');
      }
      var origBtnHtml = ui.btnGemini ? ui.btnGemini.innerHTML : '✨ Aprimorar com IA';
      if (ui.btnGemini) ui.btnGemini.textContent = '⏹ Cancelar';

      var ctl = null;
      function refreshProgress() {
        var secs = Math.floor((Date.now() - startedAt) / 1000);
        updateApiStatus(stageMsg + (secs > 0 ? ' ' + secs + 's' : ''), false);
        renderEtapas(versaoEmFoco());
        if (ctl && tEtapa) ctl.etapa(etapaPainel + ' ' + Math.floor((Date.now() - tEtapa) / 1000) + ' s');
      }
      function etapa(txt, cronometrar) {
        etapaPainel = txt || '';
        tEtapa = cronometrar ? Date.now() : 0;
        if (ctl) ctl.etapa(etapaPainel);
      }
      refreshProgress();
      var progressTimer = setInterval(refreshProgress, 1000);
      var wasPaused = Boolean(sim.paused);

      try {
        var env = buildEnv();
        var hwStats = getActiveRobotDriveSpeed(); // hardware do Manual (o robô como o usuário montou)
        var hwMan = {
          driveId: (hwStats.hwCfg && hwStats.hwCfg.driveId) || '2wd-traseira',
          sensors: cloneSensorSpecs((hwStats.hwCfg && hwStats.hwCfg.sensors) || [])
        };
        var frApi = getFreedom();
        var orc = orcamentoAtivo();
        var cp = ctxPinos(motorAf());
        var baseCount = sensoresDoRobo().length;
        if (!state.baseDriveId && hwMan.driveId) state.baseDriveId = hwMan.driveId;
        // Os mesmos cenários para tudo nesta consulta (na pista aleatória/infinita, as pistas surpresa são sorteadas UMA vez).
        var epsRun = episodiosPara(env.rewardCfg, true, env);
        var optsAval = function (hw) {
          return { ticks: AVAL_TICKS, speedPx: hwStats.speedPx, axleFwd: axleFwdForDrive(hw.driveId), baseSensorCount: baseCount };
        };

        // IA cria, otimização fecha: gerações só de números num código da IA (sem mexer na linhagem do Otimizado).
        var polirCodigoIa = async function (codigo, hw, gens, rotulo) {
          var prm = extractTunableParams(codigo);
          var vec0 = {};
          prm.forEach(function (pp) { vec0[pp.name] = pp.initial; });
          var tv = {
            code: codigo,
            hw: { driveId: hw.driveId, sensors: cloneSensorSpecs(hw.sensors || []) },
            score: 0, causas: {}, label: provInfo.label, model: provInfo.model,
            params: prm, vec: vec0,
            drive: Boolean(hw.driveId && hw.driveId !== hwMan.driveId),
            addSensors: sensoresDiferentes(sensoresDoRobo(), hw.sensors)
          };
          var apiAnt0 = state.apiVer;
          var selAnt0 = state.selVer;
          var faseAnt = state.faseIa;
          state.apiVer = tv;
          state.faseIa = 'polir';
          renderVersoes();
          try {
            await polirAprimorado(gens, function (g, tot) {
              etapa(rotulo + ' · otimizando os números · geração ' + g + '/' + tot + '...');
              stageMsg = prefixo + rotulo + ' · otimizando os números · geração ' + g + '/' + tot;
              refreshProgress();
            }, isCancelled);
          } finally {
            state.apiVer = apiAnt0;
            state.selVer = selAnt0;
            state.faseIa = faseAnt;
            renderEtapas(versaoEmFoco());
          }
          return tv;
        };

        ctl = abrirPainelAval(thisAbort.signal);
        ctl.modo('caixa');
        ctl.mostrarCronometro(false);
        ctl.titulo(prefixo + 'IA testando o próprio código');
        sim.setPaused(true);
        etapa('Medindo as versões atuais nos mesmos ' + epsRun.length + ' cenários...');

        // 1) Todas as versões que existem, medidas agora nos mesmos cenários: o alvo é a MELHOR delas.
        var medidas = {};
        var vers = ['manual', 'otimizado', 'aprimorado'].filter(versaoExiste);
        for (var iv = 0; iv < vers.length; iv++) {
          var hwV = hwDaVersao(vers[iv], hwMan);
          var codV = codigoDaVersao(vers[iv]);
          medidas[vers[iv]] = {
            v: vers[iv],
            nome: NOME_VER[vers[iv]],
            codigo: codV,
            hw: hwV,
            av: await avaliarCodigoDetalhado(codV, hwV, env, epsRun, optsAval(hwV))
          };
          checar();
        }
        var melhorExist = null;
        vers.forEach(function (vv) {
          var m = medidas[vv];
          if (m.av.ok && (!melhorExist || m.av.score > melhorExist.av.score)) melhorExist = m;
        });
        var fonteVer = versaoEmFoco();
        var fonte = medidas[fonteVer] || medidas.manual;
        var alvo = melhorExist ? melhorExist.av.score : null;
        var alvoNome = melhorExist ? melhorExist.nome : '';
        if (!state.manualAvaliado && medidas.manual.av.ok) {
          state.baseScore = medidas.manual.av.score;
          state.causas.base = Object.assign({}, medidas.manual.av.causas);
          state.manualAvaliado = true;
        }

        state.faseIa = 'ia';
        renderVersoes();
        var rodadas = [];
        var melhor = null;
        var ultima = null;
        var pendente = null; // tentativa que não pôde ser testada (não compilou / fora do orçamento)
        var trilhaAlvo = melhorExist
          ? { pts: melhorExist.av.trilha, cor: COR_CAMPEAO, fraco: true, eventos: melhorExist.av.eventos, rotulo: melhorExist.nome.toUpperCase() }
          : null;
        mostrarTrilhas(ctl, [trilhaAlvo, (fonte !== melhorExist && fonte.av.ok)
          ? { pts: fonte.av.trilha, cor: '#94A3B8', fraco: true, eventos: [], rotulo: fonte.nome.toUpperCase() }
          : null]);
        var atualizarLista = function (fim) { ctl.rodadas(rodadas, alvo, alvoNome, maxRodadas, melhor, fim); };
        ctl.mostrarRodadas(true);
        atualizarLista(false);

        var userExtraGoal = ui.promptExtra ? ui.promptExtra.value.trim() : '';
        var pLabel = provInfo.label;
        var pModel = provInfo.model;
        var metaTxt = alvo !== null ? ('superar ' + alvo + ' pts (' + alvoNome + ', a melhor versão atual, nos mesmos cenários)') : 'rodar sem erros e chegar o mais longe possível';
        var sinalDaRodada = function () {
          if (typeof AbortController === 'undefined') return thisAbort.signal;
          var c = new AbortController();
          var repassa = function () { c.abort(); };
          if (thisAbort.signal.aborted) c.abort();
          else if (thisAbort.signal.addEventListener) thisAbort.signal.addEventListener('abort', repassa);
          ctl.aoEncerrar = repassa; // "Seguir com a melhor": encerra só a consulta desta rodada
          return c.signal;
        };

        for (var r = 1; r <= maxRodadas; r++) {
          checar();
          if (ctl.encerrar) break;
          // 2) O que a IA melhora nesta rodada e o que ela fica sabendo do resultado anterior.
          var base;
          var feedback;
          var titulo;
          var instr;
          var compileErr = '';
          if (pendente) {
            base = pendente;
            if (pendente.motivo === 'não compila') {
              compileErr = pendente.erro;
              feedback = 'NÃO COMPILA no simulador: ' + pendente.erro;
              titulo = 'RODADA ' + r + ' de ' + maxRodadas + ' · SUA RESPOSTA ANTERIOR (R' + pendente.n + ')';
              instr = 'SOMENTE CORREÇÃO DE COMPILAÇÃO: o CÓDIGO ATUAL abaixo é a sua resposta anterior (R' + pendente.n + ') e não compilou. Mantenha exatamente a mesma estratégia, lógica, pinos e valores; corrija apenas o que impede a compilação.';
            } else {
              feedback = 'ORÇAMENTO DE SENSORES VIOLADO: ' + pendente.erro + '.';
              titulo = 'RODADA ' + r + ' de ' + maxRodadas + ' · SUA RESPOSTA ANTERIOR (R' + pendente.n + ') NÃO PÔDE SER TESTADA';
              instr = 'CORREÇÃO DE SENSORES: o CÓDIGO ATUAL abaixo é a sua resposta anterior (R' + pendente.n + '). Ajuste a quantidade e os tipos de sensores ao orçamento (o código deve ler só os sensores listados em "sensores") e mantenha o resto da estratégia.';
            }
          } else if (melhor) {
            base = melhor;
            feedback = textoFeedback(melhor.av, { alvo: alvo, alvoNome: alvoNome });
            titulo = 'RODADA ' + r + ' de ' + maxRodadas + ' · RESULTADO DO SEU MELHOR CÓDIGO ATÉ AGORA (R' + melhor.n + ') NO SIMULADOR';
            instr = 'RODADA ' + r + ' de ' + maxRodadas + ': o CÓDIGO ATUAL abaixo é o SEU melhor código até agora (R' + melhor.n + ', ' + melhor.av.score + ' pts' +
              (melhor.avCru && melhor.avCru !== melhor.av ? (', já com os números otimizados pelo simulador: ' + melhor.avCru.score + ' → ' + melhor.av.score + ' pts') : '') + '). ' +
              'Ele foi testado no simulador e o resultado está acima: use a linha do tempo (o que cada sensor leu e o que os motores fizeram em cada erro) para corrigir a CAUSA dos erros. Meta: ' + metaTxt + '.' +
              ((ultima && ultima !== melhor)
                ? (' Sua última tentativa (R' + ultima.n + ') ' + (ultima.av
                  ? ('fez ' + ultima.av.score + ' pts, pior que a melhor (' + resumoAval(ultima.av) + '): não repita aquela mudança.')
                  : ('falhou (' + ultima.motivo + ').')))
                : '');
          } else {
            base = fonte;
            compileErr = fonte.av.ok ? '' : fonte.av.erro;
            feedback = textoFeedback(fonte.av, { alvo: alvo, alvoNome: alvoNome });
            titulo = 'DIAGNÓSTICO DO CÓDIGO ATUAL (' + fonte.nome + ') NO SIMULADOR';
            instr = 'RODADA 1 de ' + maxRodadas + ': sua resposta será testada no simulador logo em seguida, nos mesmos cenários, e você receberá a linha do tempo dos erros dela para corrigir (até ' + maxRodadas + ' tentativas). Meta: ' + metaTxt + '.';
          }

          etapa('R' + r + ' · ' + provInfo.label + (pendente
            ? (' corrigindo R' + pendente.n + ' (' + pendente.motivo + ')...')
            : (melhor
              ? (' melhorando R' + melhor.n + ' (' + melhor.av.score + ' pts · ' + resumoAval(melhor.av) + ')...')
              : (' escrevendo a partir do ' + fonte.nome + '...'))), true);
          stageMsg = prefixo + 'Rodada ' + r + '/' + maxRodadas + ' · consultando ' + provInfo.label + '...';
          refreshProgress();
          atualizarLista(false);
          var res;
          try {
            res = await refineCodeWithGemini({
              apiKey: key,
              model: selModel,
              code: base.codigo,
              preset: env.preset,
              hwCfg: base.hw,
              freedom: frApi,
              orcamento: orc,
              pinosLivres: pinosLivresTexto(base.hw.sensors, cp),
              compileError: compileErr,
              feedback: feedback,
              tituloFeedback: titulo,
              instrucaoRodada: instr,
              rewardSummary: summarizeRewardCfg(state.rewardCfg),
              rewardCfg: state.rewardCfg,
              pistaAleatoria: Boolean(env.aleatoria),
              infinito: Boolean(env.infinito),
              extraGoal: userExtraGoal,
              timeoutMs: 60000,
              signal: sinalDaRodada(),
              onProgress: function (msg) {
                stageMsg = prefixo + 'Rodada ' + r + '/' + maxRodadas + ' · ' + msg;
                refreshProgress();
              }
            });
          } catch (eReq) {
            checar();
            if (ctl.encerrar) break;
            var msgE = eReq && eReq.message ? eReq.message : String(eReq);
            var invalida = (eReq instanceof SyntaxError) || /codigo_ino|vazia|cortada/i.test(msgE);
            if (!melhor && !invalida) throw eReq;
            ultima = { n: r, motivo: invalida ? 'resposta inválida' : 'falha na consulta', erro: msgE, av: null };
            ultima.desc = ultima.motivo + ': ' + msgE;
            rodadas.push(ultima);
            atualizarLista(false);
            if (invalida) continue;
            break;
          } finally {
            ctl.aoEncerrar = null;
            tEtapa = 0;
          }
          checar();
          if (res._providerLabel) pLabel = res._providerLabel;
          if (res._modelUsed) pModel = res._modelUsed;

          // 3) Hardware que a IA pediu (sensores/posições/rodas) e teste imediato nos mesmos cenários.
          var hwInfo = montarHwDaIa(res, base.hw, frApi, orc, cp, state.rewardCfg);
          var hwR = hwInfo.hw;
          if (frApi.drive && res.tracao_id && DRIVE_CHOICES.some(function (d) { return d.id === res.tracao_id; })) hwR.driveId = res.tracao_id;
          var rd = { n: r, codigo: res.codigo_ino, hw: hwR, res: res, av: null, motivo: '', erro: '' };
          if (hwInfo.violacoes.length) {
            rd.motivo = 'fora do orçamento';
            rd.erro = hwInfo.violacoes.join('; ');
          } else {
            etapa('R' + r + ' · testando no simulador...');
            var avR = await avaliarCodigoDetalhado(res.codigo_ino, hwR, env, epsRun, optsAval(hwR));
            checar();
            if (avR.ok) {
              rd.av = avR;
              rd.avCru = avR;
              // Comparação justa já na rodada: o alvo é uma versão otimizada, então a rodada também recebe
              // algumas gerações só de números antes de ser medida contra ele.
              var pr = await polirCodigoIa(res.codigo_ino, hwR, GENS_POLIR_RODADA, 'R' + r);
              checar();
              if (pr.polido) {
                var avP = await avaliarCodigoDetalhado(pr.code, pr.hw, env, epsRun, optsAval(pr.hw));
                checar();
                if (avP.ok && avP.score >= avR.score) {
                  rd.codigo = pr.code;
                  rd.hw = pr.hw;
                  rd.av = avP;
                  rd.gensPol = pr.gensOtim || 0;
                }
              }
            } else { rd.motivo = 'não compila'; rd.erro = avR.erro; }
          }
          rd.sens = resumoSensores(sensoresDoRobo(), rd.hw.sensors);
          rd.desc = rd.av
            ? ((rd.gensPol ? ('crua ' + rd.avCru.score + ' → otim. · ') : '') + resumoAval(rd.av) + (rd.sens.mudou ? ' · ' + rd.sens.txt : ''))
            : (rd.motivo + (rd.erro ? ': ' + rd.erro : ''));
          rodadas.push(rd);
          ultima = rd;
          pendente = rd.av ? null : rd;
          if (rd.av && (!melhor || rd.av.score > melhor.av.score)) melhor = rd;
          atualizarLista(false);
          if (rd.av) {
            mostrarTrilhas(ctl, [trilhaAlvo, { pts: rd.av.trilha, cor: COR_IA, fraco: false, eventos: rd.av.eventos, rotulo: 'IA R' + r }]);
            etapa('R' + r + ': ' + (rd.gensPol ? (rd.avCru.score + ' → ' + rd.av.score) : rd.av.score) + ' pts · ' + resumoAval(rd.av) +
              (alvo !== null ? (rd.av.score >= alvo ? ' · superou o alvo' : ' · alvo ' + alvo + ' pts') : ''));
          } else {
            etapa('R' + r + ': ' + rd.motivo + (r < maxRodadas ? ' · pedindo a correção...' : ''));
          }
          if (melhor && alvo !== null && melhor.av.score >= alvo) break;
        }
        ctl.aoEncerrar = null;
        atualizarLista(true);
        var trajeto = rodadas.map(function (x) { return 'R' + x.n + ' ' + (x.av ? x.av.score + ' pts' : '✗ ' + x.motivo); }).join(' → ');

        if (!melhor) {
          resultado.motivo = 'a IA não gerou um código que rode no simulador';
          state.diagText = '<span style="color:#FBBF24">Nenhum código da IA rodou no simulador (' + escHtml(trajeto || 'sem rodadas') + '). Nada foi alterado.</span>';
          updateApiStatus('A IA não gerou um código válido. Nada foi alterado no robô.', true);
          return resultado;
        }

        // 4) IA cria, otimização fecha: a melhor rodada completa as gerações só de números antes da disputa.
        var gensJa = melhor.gensPol || 0;
        var tmpVer = await polirCodigoIa(melhor.codigo, melhor.hw, Math.max(1, GENS_POLIR - gensJa), 'Melhor código (R' + melhor.n + ')');
        checar();
        if (!tmpVer.polido) throw new Error('A otimização do código da IA não terminou.');
        tmpVer.label = pLabel;
        tmpVer.model = pModel;
        tmpVer.gensOtim = (tmpVer.gensOtim || 0) + gensJa;
        state.faseIa = 'final';
        renderVersoes();

        // 5) Comparação final na arena, nos mesmos cenários: IA (já otimizada) × a MELHOR versão atual.
        var camp = melhorExist || fonte;
        ctl.mostrarRodadas(false);
        ctl.modo('barra');
        ctl.titulo(prefixo + 'Comparação final');
        ctl.nomes(camp.nome + ' (melhor atual)', 'IA R' + melhor.n + ' + otimização');
        ctl.setVel(4);
        etapa('');
        stageMsg = prefixo + 'Comparando com o ' + camp.nome + ' na arena...';
        refreshProgress();
        var avF = await avaliarCampeaoVsIa({
          env: env,
          eps: epsRun,
          baseSensorCount: baseCount,
          campeao: { codigo: camp.codigo, hw: camp.hw, rotulo: camp.nome.toUpperCase() },
          codigoIa: tmpVer.code,
          hwIa: tmpVer.hw,
          speedPx: hwStats.speedPx,
          axleFwd: axleFwdForDrive(tmpVer.hw.driveId),
          ctl: ctl,
          cancelado: isCancelled,
          pular: auto
        });
        checar();

        var venceu = avF.iaScore >= avF.campScore;
        var tabela = vers.map(function (vv) {
          var m = medidas[vv];
          var pts = m.av.ok ? (m === camp ? avF.campScore : m.av.score) : null;
          return {
            nome: m.nome + (vv === fonteVer ? ' · partida' : ''),
            info: m.av.ok ? resumoAval(m.av) : 'não compila',
            pts: pts === null ? '✗' : (pts + ' pts'),
            s: pts === null ? -Infinity : pts
          };
        });
        tabela.push({
          nome: 'IA · ' + pLabel,
          cls: 'ia',
          info: 'R' + melhor.n + ' + ' + tmpVer.gensOtim + ' ger. · ' + errosTexto(avF.iaCausas).replace(/^erros: /, ''),
          pts: avF.iaScore + ' pts',
          s: avF.iaScore
        });
        var topS = Math.max.apply(null, tabela.map(function (l) { return l.s; }));
        tabela.forEach(function (l) { if (l.s === topS) l.cls = (l.cls ? l.cls + ' ' : '') + 'top'; });
        var trajetoCurto = rodadas.map(function (x) { return 'R' + x.n + ' ' + (x.av ? x.av.score : '✗'); }).join(' → ');
        var placarTxt = 'Mesmos ' + avF.cenarios + ' cenários de ' + fmtSeg(AVAL_TICKS * AVAL_DT) + ' s para todos. Rodadas da IA: ' + trajetoCurto + '.';
        var placarTip = 'Cenários: ' + avF.nomesCenarios.join(' · ') + ' · Rodadas: ' + trajeto;
        var cfgDec = venceu
          ? {
            tom: 'ok', titulo: '✓ A IA superou a melhor versão (' + camp.nome + ')', msg: placarTxt, msgTip: placarTip, tabela: tabela,
            ok: 'Aplicar o código da IA no ' + targetLabel() + ' e guardá-lo como Aprimorado.',
            cancelar: 'Descartar o código da IA.'
          }
          : {
            tom: 'ruim', titulo: '✗ A IA não superou o ' + camp.nome, msg: placarTxt, msgTip: placarTip, tabela: tabela,
            ok: 'Descartar o código da IA e manter as versões atuais.',
            cancelar: 'Aplicar o código da IA mesmo assim no ' + targetLabel() + '.'
          };
        var aplicar;
        if (auto) {
          aplicar = venceu;
        } else {
          stageMsg = 'Aguardando sua decisão no painel da arena...';
          refreshProgress();
          var okClicado = await ctl.decidir(cfgDec);
          aplicar = venceu ? okClicado : !okClicado;
        }
        resultado.arena = avF.iaScore;
        resultado.campScore = avF.campScore;

        if (!aplicar) {
          resultado.motivo = 'a IA (' + avF.iaScore + ' pts) não superou o ' + camp.nome + ' (' + avF.campScore + ' pts)';
          state.diagText = '<span style="color:#FBBF24">Código ' + escHtml(pLabel) + ' descartado: IA ' + avF.iaScore + ' pts × ' + escHtml(camp.nome) + ' ' + avF.campScore +
            ' pts nos mesmos cenários. Rodadas: ' + escHtml(trajeto) + '.</span>';
          updateApiStatus('Código ' + pLabel + ' descartado. Nada foi alterado no robô.', false);
          return resultado;
        }

        state.apiVer = {
          code: tmpVer.code,
          hw: tmpVer.hw,
          score: tmpVer.score,
          causas: tmpVer.causas,
          label: pLabel,
          model: pModel,
          params: tmpVer.params,
          vec: tmpVer.vec,
          drive: tmpVer.drive,
          addSensors: tmpVer.addSensors,
          polido: true,
          gensOtim: tmpVer.gensOtim,
          arena: avF.iaScore,
          vs: { nome: camp.nome, pts: avF.campScore },
          forcado: !venceu,
          rodadas: trajeto
        };
        state.selVer = 'aprimorado';
        resultado.aceito = true;
        var rsF = resumoSensores(sensoresDoRobo(), tmpVer.hw.sensors);
        var melhorias = Array.isArray(melhor.res.melhorias) ? melhor.res.melhorias : [];
        var melHtml = melhorias.length
          ? ('<ul style="margin:4px 0 0 16px;padding:0">' + melhorias.map(function (m) { return '<li>' + escHtml(m) + '</li>'; }).join('') + '</ul>')
          : '';
        state.diagText = '<b>Aprimorado (' + escHtml(pLabel) + ' R' + melhor.n + ' + ' + tmpVer.gensOtim + ' gerações de otimização) · ' + avF.iaScore + ' pts × ' +
          escHtml(camp.nome) + ' ' + avF.campScore + ' pts nos mesmos cenários · partiu do ' + NOME_VER[fonteVer] + ' → ' + targetLabel() + ':</b> ' +
          escHtml(melhor.res.diagnostico || 'Código aprimorado.') +
          '<div>Rodadas (a IA testou o próprio código): ' + escHtml(trajeto) + '</div>' +
          (rsF.mudou ? '<div>Sensores: <code>' + escHtml(rsF.txt) + '</code> · ' + escHtml(rsF.lista) + '</div>' : '') + melHtml;
        applyVersionToTarget('aprimorado', true);
        updateApiStatus('Aprimorado (' + pLabel + ') aplicado no ' + targetLabel() + ' · ' + avF.iaScore + ' pts na arena', false);
      } catch (err) {
        resultado.motivo = err && err.message ? err.message : String(err);
        updateApiStatus(resultado.motivo, true);
      } finally {
        clearInterval(progressTimer);
        if (ctl) {
          ctl.fechar();
          // Só devolve a arena se nenhum outro modo (enxame, duelo) já a assumiu.
          var aindaMinha = !state.liveMode && !state.duelActive &&
            (!sim.overlayRenderer || sim.overlayRenderer === ctl.overlay);
          if (aindaMinha) {
            if (sim.setFocoCamera) sim.setFocoCamera(null);
            sim.setOverlayRenderer(null);
            sim.setPaused(wasPaused);
          }
        }
        if (activeAiAbort === thisAbort) activeAiAbort = null;
        state.faseIa = '';
        if (ui.btnGemini) ui.btnGemini.innerHTML = origBtnHtml;
        renderUI();
      }
      return resultado;
    }

    // Sensores para o simulador, casados por pino com os do robô (mantém uid/ajustes de cada um).
    function mesclarSensores(lista, origem) {
      return (lista || []).map(function (sx) {
        var orig = (origem || []).filter(function (o) { return o.pin === sx.pin; })[0] || {};
        return Object.assign({}, orig, {
          typeId: sx.typeId || orig.typeId || 'tcrt5000',
          pin: sx.pin || orig.pin,
          mode: sx.mode || orig.mode || 'analog',
          fwd: sx.fwd,
          lat: sx.lat,
          angleDeg: sx.angleDeg || 0
        });
      });
    }

    // Hardware do Manual (o do Robô 1 enquanto ele roda o seu código): para voltar a ele depois de aplicar outra versão.
    function hwDoManual() {
      var atual = sim.getHardwareConfig(0);
      return state.hwManual || { driveId: atual.driveId, sensors: atual.sensors || [] };
    }

    // Aplica código + hardware (sensores/rodas) num robô; no Robô 2 sempre define os sensores da versão.
    function aplicarCodigoHw(alvo, code, hwV, autoSelectTarget) {
      var hw1 = sim.getHardwareConfig(0);
      var base = alvo === 0 ? hw1 : (sim.isSecondRobotEnabled() ? sim.getHardwareConfig(1) : hw1);
      var sensV = (hwV && Array.isArray(hwV.sensors)) ? hwV.sensors : (hw1.sensors || []);
      var driveV = (hwV && hwV.driveId) || hw1.driveId;
      var mudouS = resumoSensores(base.sensors || [], sensV).mudou || (base.sensors || []).length !== sensV.length;
      if (alvo === 0) {
        var patch0 = {};
        if (driveV && driveV !== hw1.driveId) { patch0.driveId = driveV; patch0.driveCustomized = true; }
        if (mudouS) { patch0.sensors = mesclarSensores(sensV, hw1.sensors); patch0.sensorsCustomized = true; }
        sim.applyCodeToRobot(0, code);
        if (Object.keys(patch0).length) sim.setHardwareConfig(patch0, 0, true);
        if (hooks.syncMultiRobotUI) hooks.syncMultiRobotUI();
        return;
      }
      var hw2 = {
        driveId: driveV,
        driveCustomized: Boolean(driveV !== hw1.driveId || hw1.driveCustomized),
        motorId: hw1.motorId,
        batteryId: hw1.batteryId,
        sensors: mesclarSensores(sensV, hw1.sensors),
        sensorsCustomized: resumoSensores(hw1.sensors || [], sensV).mudou || (hw1.sensors || []).length !== sensV.length
      };
      if (!sim.isSecondRobotEnabled()) {
        sim.setSecondRobotEnabled(true, code, hw2);
        sim.setHardwareConfig(hw2, 1, true);
        sim.applyCodeToRobot(1, code);
      } else {
        sim.setHardwareConfig(hw2, 1, true);
        sim.applyCodeToRobot(1, code);
      }
      if (autoSelectTarget && sim.selectRobot) sim.selectRobot(1);
      if (hooks.syncMultiRobotUI) hooks.syncMultiRobotUI();
    }

    // Raio-X: com outra versão aplicada, mostra os sensores do Manual (antes) tracejados sob os da versão (depois).
    // Ao vivo no treino: campeão atual (sensores) × Manual no Raio-X; some sozinho quando o treino para.
    var previaTimer = 0;
    function treinoRodando() { return Boolean(state.liveMode || state.turboAtivo || activeAiAbort); }
    var previaUlt = 0;
    function previaXray(sensores, quem) {
      if (!sim.setXrayPrevia) return;
      // com o enxame na arena, mostra o líder (tem leituras, então os sensores acendem) e não a cópia do campeão
      if (!sensores && state.liveMode && state.liveAgents && state.liveAgents.length) {
        var lider = null;
        state.liveAgents.forEach(function (ag) { if (ag && ag.sensors && (!lider || ag.score > lider.score)) lider = ag; });
        if (lider) { sensores = lider.sensors; quem = 'LÍDER'; }
      }
      var lista = sensores || (state.otimHw && state.otimHw.sensors);
      if (!lista) return;
      var ia = state.trainFrom === 'aprimorado';
      sim.setXrayPrevia({
        antes: hwDoManual().sensors || [],
        depois: lista,
        rotulo: 'Manual',
        titulo: 'AO VIVO · ' + (quem || 'CAMPEÃO') + ' · ' + (ia ? 'IA · ' : '') + 'GEN ' + Math.max(1, state.generation - (quem ? 0 : 1))
      });
      if (!previaTimer) {
        previaTimer = setInterval(function () {
          if (treinoRodando()) { if (sim._drawXray) sim._drawXray(); return; }
          clearInterval(previaTimer);
          previaTimer = 0;
          sim.setXrayPrevia(null);
        }, 600);
      }
    }

    function marcarAntesDepois(alvo, ver) {
      if (!sim.setXrayComparacao) return;
      var antes = hwDoManual().sensors || [];
      var depois = (sim.getHardwareConfig(alvo) || {}).sensors || [];
      if (ver === 'manual' || !sensoresDiferentes(antes, depois)) sim.setXrayComparacao(alvo, null);
      else sim.setXrayComparacao(alvo, antes, 'Manual');
    }

    function applyBestCodeToTargetRobot(autoSelectTarget) {
      syncSourceCodeIfNeeded();
      var alvo = state.targetRobot === 0 ? 0 : 1;
      state.robotVer[alvo] = 'otimizado';
      var aiCode = state.bestAiCode || state.baseCodeSnapshot;
      if (!aiCode) return;
      if (alvo === 0) state.lastAppliedR1Code = aiCode;
      aplicarCodigoHw(alvo, aiCode, hwDoOtimizado(hwDoManual()), autoSelectTarget);
      marcarAntesDepois(alvo, 'otimizado');
    }

    function loadAiIntoRobot2(ver) {
      var prev = state.targetRobot;
      state.targetRobot = 1;
      applyVersionToTarget(ver || versaoEmFoco());
      state.targetRobot = prev;
    }

    // ---------- Versões: Manual · Otimizado · Aprimorado ----------
    function temOtimizado() { return state.trainedGens > 0 && Boolean(state.bestAiCode); }
    function versaoExiste(v) {
      return v === 'manual' || (v === 'otimizado' && temOtimizado()) || (v === 'aprimorado' && Boolean(state.apiVer && state.apiVer.polido));
    }
    function versaoEmFoco() { return versaoExiste(state.selVer) ? state.selVer : 'manual'; }
    function versaoDuelo() {
      var v = versaoEmFoco();
      if (v !== 'manual') return v;
      if (temOtimizado()) return 'otimizado';
      return state.apiVer ? 'aprimorado' : 'otimizado';
    }
    function codigoDaVersao(v) {
      if (v === 'aprimorado' && state.apiVer) return state.apiVer.code;
      if (v === 'otimizado' && temOtimizado()) return state.bestAiCode;
      return state.baseCodeSnapshot;
    }
    function textoPartida(acao) {
      var v = versaoEmFoco();
      if (v === 'otimizado') return acao + ' · continua a partir do Otimizado';
      if (v === 'aprimorado') return acao + ' · começa do Aprimorado e ajusta só os números do código da IA' + (temOtimizado() ? ' (substitui o Otimizado atual)' : '');
      return acao + ' · começa do ' + NOME_VER[v] + (temOtimizado() ? ' (substitui o Otimizado atual)' : '');
    }

    // Otimizar a partir do Manual ou do Aprimorado começa uma linhagem nova; do Otimizado, continua.
    function prepararLinhagem(vForcada) {
      var v = vForcada || versaoEmFoco();
      if (v === 'otimizado') return;
      var src = codigoDaVersao(v);
      state.generation = 1;
      state.stagnantGens = 0;
      state.bestErrors = Infinity;
      state.bestGen = 0;
      state.perfectStreak = 0;
      state.lastSigBestScore = -Infinity;
      state.infHorizonTicks = 2000;
      state.bestScore = 0;
      state.bestGenome = null;
      state.elitePool = null;
      state.completed = false;
      state.maxWpReached = 0;
      state.wpTotal = 0;
      state.bestSensors = null;
      state.bestDriveId = null;
      state.apiAddedSensors = false;
      state.championHw = null;
      state.history = [];
      state.causas.ia = { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 };
      state.evolveCode = src;
      if (v === 'aprimorado' && state.apiVer && state.apiVer.params) {
        state.params = state.apiVer.params;
        state.eliteVec = Object.assign({}, state.apiVer.vec);
      } else {
        state.params = extractTunableParams(src);
        var vec0 = {};
        state.params.forEach(function (p) { vec0[p.name] = p.initial; });
        state.eliteVec = vec0;
      }
      state.otimHw = null;
      if (v === 'aprimorado' && state.apiVer) {
        if (state.apiVer.drive) state.bestDriveId = state.apiVer.hw.driveId;
        if (state.apiVer.addSensors) state.apiAddedSensors = true;
        state.championHw = { code: src, hw: state.apiVer.hw };
        if (state.apiVer.hw) state.otimHw = { driveId: state.apiVer.hw.driveId, sensors: cloneSensorSpecs(state.apiVer.hw.sensors || []) };
      }
      state.bestAiCode = src;
      state.trainFrom = v;
      state.trainedGens = 0;
      state.bestOrigin = v === 'aprimorado' ? 'Aprimorado + Otimização' : 'Otimização';
      state.selVer = 'otimizado';
    }

    // IA cria, otimização fecha: o código aceito da IA passa por N gerações só de números.
    var CAMPOS_LINHAGEM = ['generation', 'stagnantGens', 'bestErrors', 'bestGen', 'perfectStreak', 'lastSigBestScore', 'infHorizonTicks', 'bestScore', 'bestGenome', 'elitePool', 'completed',
      'maxWpReached', 'wpTotal', 'bestSensors', 'bestDriveId', 'apiAddedSensors', 'championHw', 'evolveCode', 'params',
      'eliteVec', 'bestAiCode', 'trainFrom', 'trainedGens', 'bestOrigin', 'diagText', 'otimHw'];
    async function polirAprimorado(gens, onGen, cancelado) {
      if (!state.apiVer) return false;
      var snap = {};
      CAMPOS_LINHAGEM.forEach(function (k) { snap[k] = state[k]; });
      snap.history = state.history.slice();
      snap.causasIa = Object.assign({}, state.causas.ia);
      snap.causasBase = Object.assign({}, state.causas.base);
      snap.baseScore = state.baseScore;
      snap.manualAvaliado = state.manualAvaliado;
      var feitas = 0;
      try {
        prepararLinhagem('aprimorado');
        for (var g = 0; g < gens; g++) {
          if (cancelado && cancelado()) break;
          await runOneGeneration(false, true);
          feitas++;
          if (onGen) onGen(feitas, gens);
          await new Promise(function (r) { setTimeout(r, 0); });
        }
        if (feitas > 0 && state.bestAiCode) {
          state.apiVer.code = state.bestAiCode;
          state.apiVer.score = state.bestScore;
          state.apiVer.causas = Object.assign({}, state.causas.ia);
          state.apiVer.params = state.params;
          state.apiVer.vec = Object.assign({}, state.eliteVec || {});
          if (state.otimHw) {
            var roboS = sensoresDoRobo();
            var roboD = (state.hwManual && state.hwManual.driveId) || (sim.getRobotState && sim.getRobotState(0) && sim.getRobotState(0).hwConfig || {}).driveId;
            state.apiVer.hw = { driveId: state.otimHw.driveId, sensors: cloneSensorSpecs(state.otimHw.sensors) };
            state.apiVer.addSensors = resumoSensores(roboS, state.apiVer.hw.sensors).mudou || contarSensores(roboS).total !== state.apiVer.hw.sensors.length;
            state.apiVer.drive = Boolean(roboD && state.apiVer.hw.driveId && state.apiVer.hw.driveId !== roboD);
          }
          state.apiVer.polido = true;
          state.apiVer.gensOtim = feitas;
        }
      } finally {
        CAMPOS_LINHAGEM.forEach(function (k) { state[k] = snap[k]; });
        state.history = snap.history;
        state.causas.ia = snap.causasIa;
        state.causas.base = snap.causasBase;
        state.baseScore = snap.baseScore;
        state.manualAvaliado = snap.manualAvaliado;
        state.selVer = (state.apiVer && state.apiVer.polido) ? 'aprimorado' : state.selVer;
      }
      return feitas > 0;
    }

    function pontosDaVersao(v) {
      if (v === 'aprimorado' && state.apiVer && state.apiVer.polido) return state.apiVer.score;
      if (v === 'otimizado' && temOtimizado()) return state.bestScore;
      return state.baseScore;
    }

    var CICLOS_MAX = 3;
    async function runCiclo() {
      if (state.cicloAtivo) {
        state.cicloCancel = true;
        if (activeAiAbort) activeAiAbort.abort();
        renderUI();
        return;
      }
      var key = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (!key) {
        updateApiStatus('Cole sua chave de API acima para usar o ciclo IA + otimização.', true);
        if (ui.apiKeyInput) ui.apiKeyInput.focus();
        return;
      }
      state.cicloAtivo = true;
      state.cicloCancel = false;
      var inicio = versaoEmFoco();
      var feitos = 0;
      var arena = [];
      var motivo = 'limite de ' + CICLOS_MAX + ' ciclos';
      renderUI();
      try {
        for (var c = 1; c <= CICLOS_MAX; c++) {
          state.cicloAtual = c;
          renderUI();
          // Cada volta: a IA testa o próprio código em rodadas; só é aceita se vencer a MELHOR versão nos mesmos cenários.
          var r = await runGeminiImprovement({ auto: true, rotulo: 'Ciclo ' + c + '/' + CICLOS_MAX });
          if (state.cicloCancel) { motivo = 'interrompido por você'; break; }
          if (!r || !r.aceito) { motivo = (r && r.motivo) ? r.motivo : 'a IA não superou a melhor versão'; break; }
          feitos++;
          arena.push(r.arena);
          state.selVer = 'aprimorado';
        }
      } finally {
        state.cicloAtivo = false;
        state.cicloAtual = 0;
        var resumo = '<b>Ciclo IA + otimização encerrado (' + escHtml(motivo) + ').</b> ' +
          (feitos ? (feitos + ' volta(s) aceita(s) · arena ' + arena.join(' → ') + ' pts · Aprimorado ' + pontosDaVersao('aprimorado') + ' pts no treino (partiu do ' + NOME_VER[inicio] + ').') : 'Nenhuma volta aceita; nada mudou.');
        state.diagText = resumo + (state.diagText ? '<div style="margin-top:4px">' + state.diagText + '</div>' : '');
        if (motivo !== 'interrompido por você' || feitos) {
          updateApiStatus(feitos
            ? ('Ciclo: ' + feitos + ' volta(s) aceita(s) · arena ' + arena.join(' → ') + ' pts · Aprimorado no ' + targetLabel())
            : 'Ciclo: nenhuma volta aceita · nada mudou', false);
        }
        renderUI();
      }
    }

    function applyVersionToTarget(ver, autoSelectTarget) {
      ver = versaoExiste(ver) ? ver : 'manual';
      if (ver === 'otimizado') return applyBestCodeToTargetRobot(autoSelectTarget);
      var alvo = state.targetRobot === 0 ? 0 : 1;
      state.robotVer[alvo] = ver;
      syncSourceCodeIfNeeded();
      var code = codigoDaVersao(ver);
      if (!code) return;
      var hwV = (ver === 'aprimorado' && state.apiVer && state.apiVer.hw) ? state.apiVer.hw : hwDoManual();
      if (alvo === 0) state.lastAppliedR1Code = ver === 'manual' ? '' : code;
      aplicarCodigoHw(alvo, code, hwV, autoSelectTarget);
      marcarAntesDepois(alvo, ver);
    }

    function verR(i) {
      if (i === 0) return versaoExiste(state.robotVer[0]) ? state.robotVer[0] : 'manual';
      return (sim.isSecondRobotEnabled && sim.isSecondRobotEnabled() && versaoExiste(state.robotVer[1])) ? state.robotVer[1] : versaoDuelo();
    }
    function checarCompilacao(code) {
      if (state.compCache.code === code) return state.compCache;
      var r = { code: code, ok: true, error: '' };
      try {
        var c = global.RoboStormTranspiler.transpileArduino(code || '');
        r.ok = Boolean(c && c.ok);
        r.error = (c && c.error) || '';
      } catch (e) { r.ok = false; r.error = String(e && e.message || e); }
      state.compCache = r;
      return r;
    }
    function renderFluxoExtra(foco, temChave) {
      var nome = NOME_VER[foco];
      if (ui.compInfo) {
        var cc = checarCompilacao(codigoDaVersao(foco));
        var noC = ui.compInfo.closest('.ai-no');
        if (noC) { noC.classList.toggle('ok', cc.ok); noC.classList.toggle('erro', !cc.ok); }
        var txtComp = cc.ok ? ('✓ ' + nome + ' compila') : ('✗ ' + nome + ' com erro');
        if (ui.compInfo.textContent !== txtComp) ui.compInfo.textContent = txtComp;
        ui.compInfo.setAttribute('data-tip', cc.ok ? (nome + ' compila sem erros') : (nome + ': ' + cc.error));
        if (ui.btnCorrigir) {
          ui.btnCorrigir.hidden = cc.ok;
          ui.btnCorrigir.disabled = !temChave || Boolean(activeAiAbort);
          var tipCo = temChave ? ('Corrigir só a compilação do ' + nome + ' com IA') : 'Corrigir compilação · requer chave de API';
          if (ui.btnCorrigir.getAttribute('data-tip') !== tipCo) ui.btnCorrigir.setAttribute('data-tip', tipCo);
        }
      }
      var r2on = Boolean(sim.isSecondRobotEnabled && sim.isSecondRobotEnabled());
      var v1 = versaoExiste(state.robotVer[0]) ? state.robotVer[0] : 'manual';
      var v2 = (r2on && versaoExiste(state.robotVer[1])) ? state.robotVer[1] : null;
      if (ui.apInfo) {
        var txtAp = 'R1: ' + NOME_VER[v1] + ' · R2: ' + (v2 ? NOME_VER[v2] : '—');
        if (ui.apInfo.textContent !== txtAp) ui.apInfo.textContent = txtAp;
        ui.apInfo.setAttribute('data-tip', txtAp);
      }
      [[ui.apR1, 'Robô 1'], [ui.apR2, 'Robô 2'], [ui.apAmbos, 'os dois robôs']].forEach(function (pr) {
        if (!pr[0]) return;
        var t = 'Aplicar o ' + nome + ' n' + (pr[1] === 'os dois robôs' ? 'os dois robôs' : 'o ' + pr[1]);
        if (pr[0].getAttribute('data-tip') !== t) pr[0].setAttribute('data-tip', t);
      });
      if (ui.apR1) ui.apR1.classList.toggle('ativo', v1 === foco);
      if (ui.apR2) ui.apR2.classList.toggle('ativo', v2 === foco);
      if (ui.apAmbos) ui.apAmbos.classList.toggle('ativo', v1 === foco && v2 === foco);
      if (ui.duelInfo) {
        var d1 = state.duelActive ? state.duelVers[0] : verR(0);
        var d2 = state.duelActive ? state.duelVers[1] : verR(1);
        var igual = d1 === d2;
        var txtD = igual ? ('R1 e R2: ' + NOME_VER[d1] + ' (iguais)') : ('R1 ' + NOME_VER[d1] + ' × R2 ' + NOME_VER[d2]);
        if (ui.duelInfo.textContent !== txtD) ui.duelInfo.textContent = txtD;
        ui.duelInfo.style.color = igual ? '#FBBF24' : '';
        ui.duelInfo.setAttribute('data-tip', igual
          ? ('Os dois robôs estão com o ' + NOME_VER[d1] + ': escolha outra versão e aplique em R1 ou R2 para comparar')
          : ('Competição: ' + txtD));
      }
    }

    async function corrigirCompilacao() {
      var foco = versaoEmFoco();
      var code = codigoDaVersao(foco);
      var cc = checarCompilacao(code);
      if (cc.ok) return;
      var key = ui.apiKeyInput ? cleanApiKey(ui.apiKeyInput.value) : '';
      if (!key) { updateApiStatus('Cole a chave de API para corrigir a compilação.', true); return; }
      if (activeAiAbort) return;
      activeAiAbort = typeof AbortController !== 'undefined' ? new AbortController() : { signal: { aborted: false }, abort: function () { this.signal.aborted = true; } };
      var meu = activeAiAbort;
      state.corrigindo = true;
      updateApiStatus('Corrigindo a compilação do ' + NOME_VER[foco] + '...', false);
      renderUI();
      try {
        var env = buildEnv();
        var hwStats = getActiveRobotDriveSpeed();
        var res = await refineCodeWithGemini({
          apiKey: key, model: 'auto', code: code, preset: env.preset, hwCfg: hwStats.hwCfg,
          freedom: { params: false, logic: false, sensorPos: false, addSensors: false, drive: false },
          baseScore: state.baseScore, bestScore: state.bestScore, causas: state.causas.base,
          compileError: cc.error,
          extraGoal: 'SOMENTE CORREÇÃO DE COMPILAÇÃO: mantenha exatamente a mesma estratégia, lógica, pinos e valores; corrija apenas o que impede a compilação.',
          timeoutMs: 45000, signal: meu.signal
        });
        var fixed = res && res.codigo_ino;
        if (!fixed || !checarCompilacao(fixed).ok) throw new Error('A IA não conseguiu corrigir a compilação. Revise o código manualmente.');
        if (foco === 'manual') {
          state.lastAppliedR1Code = '';
          sim.applyCodeToRobot(0, fixed);
          if (hooks.syncMultiRobotUI) hooks.syncMultiRobotUI();
          syncSourceCodeIfNeeded();
        } else if (foco === 'otimizado') {
          state.bestAiCode = fixed;
        } else if (state.apiVer) {
          state.apiVer.code = fixed;
        }
        state.diagText = '<b>Compilação corrigida (' + NOME_VER[foco] + ').</b> A lógica foi mantida; só o que impedia compilar foi ajustado.';
        updateApiStatus('', false);
        updateApiStatus();
      } catch (err) {
        updateApiStatus(err && err.message ? err.message : String(err), true);
      } finally {
        if (activeAiAbort === meu) activeAiAbort = null;
        state.corrigindo = false;
        renderUI();
      }
    }

    // Passos 5–7 nunca dependem da IA: se uma consulta/ciclo estiver aberta, ela é encerrada.
    function liberarDaIa() {
      if (state.cicloAtivo) state.cicloCancel = true;
      if (activeAiAbort) activeAiAbort.abort();
    }

    function aplicarEm(robos) {
      liberarDaIa();
      stopLiveSwarm();
      var foco = versaoEmFoco();
      var prev = state.targetRobot;
      robos.forEach(function (ri) {
        state.targetRobot = ri;
        applyVersionToTarget(foco, ri === robos[robos.length - 1]);
      });
      state.targetRobot = robos.indexOf(1) >= 0 ? 1 : (robos.length ? robos[0] : prev);
      state.diagText = '<b>' + NOME_VER[foco] + ' aplicado ' + (robos.length > 1 ? 'nos dois robôs' : ('no Robô ' + (robos[0] + 1))) + '.</b>';
      renderUI();
    }

    function renderVersoes() {
      if (!ui.vers) return;
      var temChave = Boolean(ui.apiKeyInput && cleanApiKey(ui.apiKeyInput.value));
      var foco = versaoEmFoco();
      var dados = {
        manual: state.manualAvaliado
          ? [state.baseScore + ' pts', sumErrs(state.causas.base) + ' erros · seu código']
          : ['— pts', 'seu código · não avaliado'],
        otimizado: temOtimizado()
          ? [state.bestScore + ' pts', sumErrs(state.causas.ia) + ' erros · Gen ' + state.trainedGens]
          : ['— pts', 'ainda não otimizado'],
        aprimorado: (state.apiVer && state.apiVer.polido)
          ? [state.apiVer.score + ' pts', state.apiVer.vs
            ? ('arena ' + state.apiVer.arena + ' × ' + state.apiVer.vs.pts + ' ' + ({ Manual: 'Man.', Otimizado: 'Otim.', Aprimorado: 'Apr.' }[state.apiVer.vs.nome] || state.apiVer.vs.nome))
            : (sumErrs(state.apiVer.causas) + ' erros · ' + state.apiVer.label + ' + otim.')]
          : state.apiVer
          ? ['— pts', 'aguardando otimização']
          : ['— pts', temChave ? 'ainda não aprimorado' : 'requer chave de API']
      };
      var sensRef = sensoresDoRobo();
      var rsVer = {
        otimizado: (temOtimizado() && state.otimHw) ? resumoSensores(sensRef, state.otimHw.sensors) : null,
        aprimorado: (state.apiVer && state.apiVer.hw) ? resumoSensores(sensRef, state.apiVer.hw.sensors) : null
      };
      ui.vers.forEach(function (b) {
        var v = b.getAttribute('data-ver');
        var d = dados[v];
        if (!d) return;
        var pts = b.querySelector('.ai-ver-pts');
        var inf = b.querySelector('.ai-ver-info');
        if (pts && pts.textContent !== d[0]) pts.textContent = d[0];
        if (inf && inf.textContent !== d[1]) inf.textContent = d[1];
        var existe = versaoExiste(v);
        var rsv = rsVer[v] || null;
        var temSens = Boolean(existe && rsv && rsv.mudou);
        var sensEl = b.querySelector('.ai-ver-sens');
        if (sensEl) {
          sensEl.hidden = !temSens;
          if (temSens && sensEl.textContent !== rsv.txt) sensEl.textContent = rsv.txt;
        }
        b.disabled = !existe;
        b.classList.toggle('sel', v === foco);
        b.classList.toggle('sem-chave', v === 'aprimorado' && !state.apiVer && !temChave);
        b.setAttribute('aria-checked', String(v === foco));
        var tip = !existe
          ? (v === 'otimizado' ? 'Otimizado · rode Otimizar, +1 Ger. ou Turbo para criar' : (temChave ? 'Aprimorado · clique em Aprimorar com IA para criar' : 'Aprimorado · informe uma chave de API para usar'))
          : (NOME_VER[v] + ' · ' + d[0] + ' · ' + d[1] + (temSens ? (' · sensores ' + rsv.txt + ': ' + rsv.lista) : '') +
            ((v === 'aprimorado' && state.apiVer && state.apiVer.vs) ? (' · comparação final nos mesmos cenários: IA ' + state.apiVer.arena + ' × ' + state.apiVer.vs.nome + ' ' + state.apiVer.vs.pts + ' pts') : '') +
            (v === foco ? ' · em uso' : ' · clique para usar'));
        if (b.getAttribute('data-tip') !== tip) b.setAttribute('data-tip', tip);
      });
      if (ui.btnGemini && !activeAiAbort) {
        var tipG = 'Aprimorar com IA · parte do ' + NOME_VER[foco] + ' · a IA testa cada versão no simulador (até ' + RODADAS_IA + ' rodadas) e só fica se vencer a melhor versão';
        if (ui.btnGemini.getAttribute('data-tip') !== tipG) ui.btnGemini.setAttribute('data-tip', tipG);
      }
      if (ui.btnGen1) {
        var tg = textoPartida('+1 geração');
        if (ui.btnGen1.getAttribute('data-tip') !== tg) ui.btnGen1.setAttribute('data-tip', tg);
      }
      if (ui.btnSaveVer) ui.btnSaveVer.disabled = foco === 'manual';
      renderFluxoExtra(foco, temChave);
      renderEtapas(foco);
      if (ui.btnCiclo) {
        var txtC = state.cicloAtivo ? ('⏹ Parar ciclo ' + (state.cicloAtual || 1) + '/' + CICLOS_MAX) : '⟳ Ciclo IA + otimização';
        if (ui.btnCiclo.textContent !== txtC) ui.btnCiclo.textContent = txtC;
        ui.btnCiclo.classList.toggle('ativo', Boolean(state.cicloAtivo));
        var tipC = state.cicloAtivo
          ? ('Parar o ciclo (rodada ' + (state.cicloAtual || 1) + ' de ' + CICLOS_MAX + ')')
          : (temChave
            ? ('Ciclo IA + otimização · parte do ' + NOME_VER[foco] + ': a IA testa o próprio código (até ' + RODADAS_IA_CICLO + ' rodadas), ' + GENS_POLIR + ' gerações otimizam e só fica se vencer a melhor versão; repete até ' + CICLOS_MAX + 'x')
            : 'Ciclo IA + otimização · requer chave de API');
        if (ui.btnCiclo.getAttribute('data-tip') !== tipC) ui.btnCiclo.setAttribute('data-tip', tipC);
        ui.btnCiclo.disabled = !temChave && !state.cicloAtivo;
      }
    }

    // Borda verde na etapa concluída; verde piscando na etapa em andamento.
    function renderEtapas(foco) {
      var fluxo = document.getElementById('aiVersoes');
      if (!fluxo) return;
      var r2on = Boolean(sim.isSecondRobotEnabled && sim.isSecondRobotEnabled());
      var iaRodando = Boolean(activeAiAbort) && !state.corrigindo;
      var aplicado = (r2on && state.robotVer[1] === foco) || (foco !== 'manual' && state.robotVer[0] === foco);
      var etapas = {
        n1: { feito: state.manualAvaliado, and: false },
        n2: { feito: temOtimizado(), and: Boolean(state.liveMode || state.turboAtivo) },
        n3: { feito: Boolean(state.apiVer && state.apiVer.polido), and: iaRodando && (state.faseIa === 'ia' || !state.faseIa) },
        n4: { feito: Boolean(state.apiVer && state.apiVer.polido), and: iaRodando && (state.faseIa === 'polir' || state.faseIa === 'final') },
        n5: { feito: checarCompilacao(codigoDaVersao(foco)).ok, and: Boolean(state.corrigindo) },
        n6: { feito: aplicado, and: false },
        n7: { feito: Boolean(state.duelStats && state.duelStats.winner !== undefined && !state.duelActive), and: Boolean(state.duelActive) }
      };
      Array.prototype.forEach.call(fluxo.querySelectorAll('.ai-no'), function (no) {
        var area = (no.getAttribute('style') || '').match(/grid-area:\s*(n\d)/);
        var e = area && etapas[area[1]];
        if (!e) return;
        no.classList.toggle('andamento', Boolean(e.and));
        no.classList.toggle('feito', Boolean(e.feito) && !e.and);
      });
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
      ctx.fillText('R1 ' + NOME_VER[state.duelVers[0]].toUpperCase() + ': ' + Math.round(st.r1.pts) + 'pts (' + st.r1.errs + ' err)', vp.x + 26, 30);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      var midTxt = state.duelActive
        ? ('⚔ ' + state.duelRemainSec.toFixed(1) + 's')
        : (st.winner === 0 ? 'EMPATE!' : (st.winner === 1 ? ('🏆 VENCEU R1: ' + NOME_VER[state.duelVers[0]].toUpperCase() + '!') : ('🏆 VENCEU R2: ' + NOME_VER[state.duelVer].toUpperCase() + '!')));
      ctx.fillText(midTxt, vp.x + vp.w / 2, 30);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FB923C';
      ctx.fillText('R2 ' + NOME_VER[state.duelVer] + ': ' + Math.round(st.r2.pts) + 'pts (' + st.r2.errs + ' err)', vp.x + vp.w - 26, 30);
    }

    function stopDuel() {
      state.duelActive = false;
      cancelAnimationFrame(state.duelRafId);
      if (!state.liveMode) sim.setOverlayRenderer(null);
    }

    function startDuel() {
      if (state.cicloAtivo) state.cicloCancel = true;
      if (activeAiAbort) activeAiAbort.abort();
      stopLiveSwarm();
      syncSourceCodeIfNeeded();
      var ver1 = versaoExiste(state.robotVer[0]) ? state.robotVer[0] : 'manual';
      var ver2 = (sim.isSecondRobotEnabled() && versaoExiste(state.robotVer[1])) ? state.robotVer[1] : versaoDuelo();
      state.duelVers = [ver1, ver2];
      state.duelVer = ver2;
      var codeR1 = codigoDaVersao(ver1);
      var codeR2 = versaoExiste(ver2)
        ? codigoDaVersao(ver2)
        : (state.bestAiCode || applyParamsToCode(codeR1, state.params, state.eliteVec || state.baseVec, 'Otimizado RoboStorm'));
      if (ver1 !== 'manual') {
        var prevT = state.targetRobot;
        state.targetRobot = 0;
        applyVersionToTarget(ver1);
        state.targetRobot = prevT;
      }
      loadAiIntoRobot2(ver2);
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
          state.diagText = '<b>Fim do Duelo (25s):</b> R1 ' + NOME_VER[state.duelVers[0]] + ' <b>' + p1 + ' pts</b> (' + state.duelStats.r1.errs + ' erros) × R2 ' + NOME_VER[state.duelVer] + ' <b>' + p2 + ' pts</b> (' + state.duelStats.r2.errs + ' erros).';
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
      state.bestErrors = Infinity;
      state.bestGen = 0;
      state.perfectStreak = 0;
      state.lastSigBestScore = -Infinity;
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
      state.otimHw = null;
      state.bestOrigin = 'Otimização';
      state.selVer = 'manual';
      state.apiVer = null;
      state.trainedGens = 0;
      state.manualAvaliado = false;
      state.history = [];
      state.duelStats = null;
      state.causas = { base: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 }, ia: { borda: 0, linha: 0, colisao: 0, travado: 0, codigo: 0 } };
      state.diagText = '';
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
      state.diagText = '';
      renderUI();
    }

    [ui.optParams, ui.optLogic, ui.optSensorPos, ui.optAddSensors, ui.optDrive].forEach(function (chk) {
      if (chk) chk.addEventListener('change', function () {
        if (chk === ui.optAddSensors) {
          state.sensAuto = false;
          state.sensRecusado = (!chk.checked && sim.getArenaInfo) ? sim.getArenaInfo().preset : '';
        }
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
    if (ui.optAltura) ui.optAltura.addEventListener('click', function () {
      var i = ALTURAS_LIVRES.indexOf(alturaLivre({ alturaMaxCm: state.alturaMaxCm }));
      state.alturaMaxCm = ALTURAS_LIVRES[(i + 1) % ALTURAS_LIVRES.length];
      saveFreedom();
      renderUI();
    });
    [ui.orcIrMin, ui.orcIrMax, ui.orcUsMin, ui.orcUsMax].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener('change', function () {
        var o = normalizarOrcamento({
          irMin: ui.orcIrMin && ui.orcIrMin.value, irMax: ui.orcIrMax && ui.orcIrMax.value,
          usMin: ui.orcUsMin && ui.orcUsMin.value, usMax: ui.orcUsMax && ui.orcUsMax.value
        });
        // Mexeu no mínimo acima do máximo (ou o contrário): o outro acompanha.
        if (inp === ui.orcIrMin && o.irMin > Number(ui.orcIrMax.value)) o.irMax = o.irMin;
        if (inp === ui.orcIrMax && o.irMax < Number(ui.orcIrMin.value)) o.irMin = o.irMax;
        if (inp === ui.orcUsMin && o.usMin > Number(ui.orcUsMax.value)) o.usMax = o.usMin;
        if (inp === ui.orcUsMax && o.usMax < Number(ui.orcUsMin.value)) o.usMin = o.usMax;
        state.orcamento = normalizarOrcamento(o);
        saveOrcamento(state.orcamento);
        [[ui.orcIrMin, state.orcamento.irMin], [ui.orcIrMax, state.orcamento.irMax], [ui.orcUsMin, state.orcamento.usMin], [ui.orcUsMax, state.orcamento.usMax]].forEach(function (pr) {
          if (pr[0]) pr[0].value = String(pr[1]);
        });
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
        setTimeout(renderUI, 0); // a arena só troca depois deste evento; Sensores depende da pista nova
      });
    }
    ['simPistaInfinita', 'simPistaAleatoria'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () { setTimeout(renderUI, 0); });
    });
    if (ui.btnLive) ui.btnLive.addEventListener('click', function (e) {
      if (e && e.detail >= 2) {
        state.stopMode = 'infinito';
        if (ui.stopSelect) {
          ui.stopSelect.value = 'infinito';
          ui.stopSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (!state.liveMode) startSwarmRun({ kind: 'live', maxGens: Infinity });
        else renderUI();
        return;
      }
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
    if (ui.stopSelect) ui.stopSelect.addEventListener('change', function () {
      state.stopMode = STOP_PRESETS[this.value] ? this.value : 'auto';
      renderUI();
    });
    if (ui.btnReset) ui.btnReset.addEventListener('click', resetTraining);
    if (ui.btnGemini) ui.btnGemini.addEventListener('click', function () { if (!state.cicloAtivo) runGeminiImprovement(); });
    if (ui.btnCiclo) ui.btnCiclo.addEventListener('click', runCiclo);
    if (ui.btnCorrigir) ui.btnCorrigir.addEventListener('click', corrigirCompilacao);
    if (ui.apR1) ui.apR1.addEventListener('click', function () { aplicarEm([0]); });
    if (ui.apR2) ui.apR2.addEventListener('click', function () { aplicarEm([1]); });
    if (ui.apAmbos) ui.apAmbos.addEventListener('click', function () { aplicarEm([0, 1]); });
    ui.vers.forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-ver');
        if (!versaoExiste(v)) return;
        state.selVer = v;
        renderUI();
      });
    });
    if (ui.btnLoadR2) ui.btnLoadR2.addEventListener('click', function () {
      stopLiveSwarm();
      var verAplic = versaoEmFoco();
      applyVersionToTarget(verAplic, true);
      state.diagText = state.targetRobot === 0
        ? '<b>' + NOME_VER[verAplic] + ' aplicado no Robô 1.</b> Teste agora o robô principal na arena ou edite o código.'
        : '<b>' + NOME_VER[verAplic] + ' aplicado no Robô 2.</b> Os dois robôs aparecem juntos na arena; alterne entre "Robô 1" e "Robô 2" na barra superior.';
      renderUI();
    });
    if (ui.btnDuel) ui.btnDuel.addEventListener('click', function () {
      if (state.duelActive) { stopDuel(); renderUI(); }
      else startDuel();
    });
    if (ui.btnSaveVer) ui.btnSaveVer.addEventListener('click', function () {
      liberarDaIa();
      syncSourceCodeIfNeeded();
      var verS = versaoEmFoco();
      if (verS === 'manual') return;
      var codeToSave = codigoDaVersao(verS);
      var notaS = verS === 'aprimorado'
        ? ('Aprimorado com IA · ' + state.apiVer.label + ' · ' + state.apiVer.score + ' pts')
        : ('Otimizado · ' + state.bestOrigin + ' · ' + state.bestScore + ' pts');
      if (hooks.createNewVersionFromAI) hooks.createNewVersionFromAI(codeToSave, notaS);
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
      getState: function () { return state; },
      // Liberdade de altura dos ultrassons no treino/otimização: 0 (fixa), 10, 15 ou 20 cm.
      getAlturaMax: function () { return alturaLivre({ alturaMaxCm: state.alturaMaxCm }); },
      setAlturaMax: function (cm) { state.alturaMaxCm = alturaLivre({ alturaMaxCm: cm }); saveFreedom(); renderUI(); return state.alturaMaxCm; },
      ciclarAlturaMax: function () {
        var i = ALTURAS_LIVRES.indexOf(alturaLivre({ alturaMaxCm: state.alturaMaxCm }));
        state.alturaMaxCm = ALTURAS_LIVRES[(i + 1) % ALTURAS_LIVRES.length];
        saveFreedom(); renderUI();
        return state.alturaMaxCm;
      }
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
      encaixarNoChassi: encaixarNoChassi,
      suporteCm: suporteCm,
      resumoSensores: resumoSensores,
      mutateSensorSpecs: mutateSensorSpecs,
      parearSimetria: parearSimetria,
      assimetriaSensores: assimetriaSensores,
      simetrizarSensores: simetrizarSensores,
      mutarAltura: mutarAltura,
      alturaLivre: alturaLivre,
      montarHwDaIa: montarHwDaIa,
      episodiosPara: episodiosPara,
      poseDoEpisodio: poseDoEpisodio,
      novoAgente: novoAgente,
      prepararAgentes: prepararAgentes,
      passoKernel: passoKernel,
      lerSensorKernel: lerSensorKernel,
      buildVirtualAgents: buildVirtualAgents,
      ensureSensorSetForHybrid: ensureSensorSetForHybrid,
      ajustarOrcamento: ajustarOrcamento,
      mutarQuantidade: mutarQuantidade,
      contarSensores: contarSensores,
      resumoSensores: resumoSensores,
      normalizarOrcamento: normalizarOrcamento,
      ctxPinos: ctxPinos,
      avaliarCodigoDetalhado: avaliarCodigoDetalhado,
      textoFeedback: textoFeedback,
      montarHwDaIa: montarHwDaIa,
      simetriaObrigatoria: simetriaObrigatoria,
      compileHybridPolicyToArduino: compileHybridPolicyToArduino,
      defaultGenomeForPreset: defaultGenomeForPreset,
      simularEpisodio: simularEpisodio,
      envDoEpisodio: envDoEpisodio
    }
  };
})(window);
