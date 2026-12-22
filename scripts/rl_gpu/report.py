"""Generate standalone HTML training report and history JSON for RoboStorm GPU RL."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def save_training_report(
    summary: dict[str, Any],
    history: list[dict[str, Any]],
    out_dir: str | Path,
) -> tuple[Path, Path]:
    """Write ``history.json`` and ``relatorio_treino.html`` inside ``out_dir``."""
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    history_path = out_path / "history.json"
    history_path.write_text(json.dumps(history, indent=2, ensure_ascii=False), encoding="utf-8")

    payload = json.dumps({"summary": summary, "history": history}, ensure_ascii=False)
    env_label = "Segue-Linha" if summary.get("env") == "line" else "Sumô Self-Play"
    target_label = str(summary.get("target", "")).upper()
    arch_str = " -> ".join(
        [str(summary.get("obs_dim", ""))]
        + [str(x) for x in summary.get("actor_hidden", [])]
        + [str(summary.get("act_dim", ""))]
    )

    html = f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Relatório de Treino RL GPU — {env_label} ({target_label})</title>
<style>
  :root {{
    --bg: #0b0f17; --card: #121926; --border: #243044; --text: #e6edf7;
    --muted: #8ea0b8; --accent: #38bdf8; --ok: #22c55e; --warn: #f59e0b; --bad: #ef4444;
  }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: var(--text); padding: 24px; }}
  h1 {{ margin: 0 0 6px; font-size: 22px; }}
  .sub {{ color: var(--muted); font-size: 13px; margin-bottom: 20px; }}
  .kpis {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin-bottom: 20px; }}
  .kpi {{ background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }}
  .kpi .lbl {{ font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }}
  .kpi .val {{ font-size: 20px; font-weight: 700; margin-top: 6px; font-family: ui-monospace, monospace; }}
  .charts {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; }}
  .chart-card {{ background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }}
  .chart-title {{ font-size: 13px; font-weight: 600; margin-bottom: 10px; color: var(--text); }}
  canvas {{ width: 100%; height: 220px; display: block; }}
</style>
</head>
<body>
  <h1>Relatório de Treino RL GPU — {env_label} ({target_label})</h1>
  <div class="sub">Arquitetura: <code>{arch_str}</code> · Arquivo: <code>{Path(summary.get("ino_file", "")).name}</code></div>
  <div class="kpis" id="kpis"></div>
  <div class="charts">
    <div class="chart-card"><div class="chart-title">Retorno Médio & Melhor Retorno</div><canvas id="cRet"></canvas></div>
    <div class="chart-card"><div class="chart-title">Duração Média do Episódio (passos)</div><canvas id="cLen"></canvas></div>
    <div class="chart-card"><div class="chart-title" id="tRate">Taxa de Desempenho (%)</div><canvas id="cRate"></canvas></div>
    <div class="chart-card"><div class="chart-title">Policy Loss, Value Loss & Entropia</div><canvas id="cLoss"></canvas></div>
  </div>
<script>
const DATA = {payload};
const s = DATA.summary || {{}};
const hist = DATA.history || [];
const last = hist.length ? hist[hist.length - 1] : (s.metrics || {{}});

function addKpi(lbl, val) {{
  const d = document.createElement('div');
  d.className = 'kpi';
  d.innerHTML = '<div class="lbl">' + lbl + '</div><div class="val">' + val + '</div>';
  document.getElementById('kpis').appendChild(d);
}}
addKpi('Passos Totais', (last.steps || 0).toLocaleString('pt-BR'));
addKpi('Velocidade (FPS)', Math.round(last.fps || 0).toLocaleString('pt-BR'));
addKpi('Melhor Retorno', (s.best_mean_ep_return ?? 0).toFixed(2));
addKpi('Duração Média', (last.mean_ep_len ?? 0).toFixed(1) + ' passos');
if (s.env === 'sumo') {{
  addKpi('Win Rate Final', last.win_rate != null ? (last.win_rate * 100).toFixed(1) + '%' : '—');
}} else {{
  addKpi('Saída de Pista', last.off_track_rate != null ? (last.off_track_rate * 100).toFixed(1) + '%' : '—');
}}
addKpi('Parâmetros / Flash', (s.total_floats || 0) + ' / ' + (s.estimated_flash_bytes || 0) + ' B');

function drawChart(canvasId, seriesList) {{
  const cv = document.getElementById(canvasId);
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 440;
  const h = cv.clientHeight || 220;
  cv.width = w * dpr;
  cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);

  const pad = {{ l: 48, r: 14, t: 22, b: 26 }};
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  let allVals = [];
  for (const sr of seriesList) {{
    for (const v of sr.vals) if (v != null && Number.isFinite(v)) allVals.push(v);
  }}
  if (!allVals.length) {{
    ctx.fillStyle = '#8ea0b8';
    ctx.font = '12px sans-serif';
    ctx.fillText('Sem dados', pad.l, pad.t + 20);
    return;
  }}
  let ymin = Math.min(...allVals);
  let ymax = Math.max(...allVals);
  if (Math.abs(ymax - ymin) < 1e-6) {{ ymin -= 1; ymax += 1; }}
  const margin = (ymax - ymin) * 0.08;
  ymin -= margin; ymax += margin;

  ctx.strokeStyle = '#1f2a3d';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#8ea0b8';
  ctx.font = '10px ui-monospace, monospace';
  for (let i = 0; i <= 4; i++) {{
    const y = pad.t + (ph * i) / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    const val = ymax - ((ymax - ymin) * i) / 4;
    ctx.fillText(val.toFixed(2), 4, y + 3);
  }}

  let lx = pad.l;
  for (const sr of seriesList) {{
    ctx.fillStyle = sr.color;
    ctx.fillRect(lx, 6, 10, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(sr.name, lx + 14, 11);
    lx += ctx.measureText(sr.name).width + 30;

    ctx.strokeStyle = sr.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    const n = sr.vals.length;
    for (let i = 0; i < n; i++) {{
      const v = sr.vals[i];
      if (v == null || !Number.isFinite(v)) continue;
      const x = pad.l + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
      const y = pad.t + (1 - (v - ymin) / (ymax - ymin)) * ph;
      if (!started) {{ ctx.moveTo(x, y); started = true; }} else ctx.lineTo(x, y);
    }}
    ctx.stroke();
  }}
}}

drawChart('cRet', [
  {{ name: 'Retorno Médio', color: '#38bdf8', vals: hist.map(r => r.mean_ep_return) }},
  {{ name: 'Melhor', color: '#22c55e', vals: hist.map(r => r.best_mean_ep_return) }}
]);
drawChart('cLen', [
  {{ name: 'Duração (passos)', color: '#a855f7', vals: hist.map(r => r.mean_ep_len) }}
]);
if (s.env === 'sumo') {{
  document.getElementById('tRate').textContent = 'Taxa de Vitória vs Derrota (%)';
  drawChart('cRate', [
    {{ name: 'Win %', color: '#22c55e', vals: hist.map(r => r.win_rate != null ? r.win_rate * 100 : null) }},
    {{ name: 'Loss %', color: '#ef4444', vals: hist.map(r => r.loss_rate != null ? r.loss_rate * 100 : null) }}
  ]);
}} else {{
  document.getElementById('tRate').textContent = 'Saída de Pista (%)';
  drawChart('cRate', [
    {{ name: 'Off-track %', color: '#f59e0b', vals: hist.map(r => r.off_track_rate != null ? r.off_track_rate * 100 : null) }}
  ]);
}}
drawChart('cLoss', [
  {{ name: 'Policy Loss', color: '#38bdf8', vals: hist.map(r => r.pg_loss) }},
  {{ name: 'Value Loss', color: '#f59e0b', vals: hist.map(r => r.v_loss) }},
  {{ name: 'Entropia', color: '#22c55e', vals: hist.map(r => r.entropy) }}
]);
</script>
</body>
</html>
"""
    report_path = out_path / "relatorio_treino.html"
    report_path.write_text(html, encoding="utf-8")
    return history_path, report_path
