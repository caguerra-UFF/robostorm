"""Gera assets/css/ficha-montagem.css e assets/js/ficha-montagem.js a partir de preview-ficha-montagem.html."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = (ROOT / "preview-ficha-montagem.html").read_text(encoding="utf-8")

style = re.search(r"<style>(.*?)</style>", src, re.S).group(1).splitlines()
css = ["/* Ficha de montagem (gerado por scripts/build_ficha.py a partir da previa aprovada) */"]
ini = next(i for i, l in enumerate(style) if l.startswith(".folha{"))
texto = "\n".join(style[ini:])
texto = texto[: texto.index("@media(max-width")]  # media queries sao reescritas abaixo
for sel, corpo_regra in re.findall(r"([^{}]+)\{([^}]*)\}", texto):
    sels = [s.strip() for s in sel.split(",")]
    if any(".folhas" in s or s.startswith(".abas") or s.startswith(".lig") for s in sels):
        continue
    novos = [s if s.startswith(".folha") else ".folha " + s for s in sels]
    css.append(",".join(novos) + "{" + " ".join(corpo_regra.split()) + "}")
css += [
    ".folha .lig{margin-top:22px}",
    ".folha .abas{display:none}",
    "dialog.modal.modal-ficha{width:min(1240px,96vw);max-width:96vw;max-height:94vh;padding:0;background:#08101C;color:#EEF4FC;overflow:auto;border:1px solid #1E324D}",
    ".ficha-barra{display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:3;background:#08101C;padding:10px 14px;border-bottom:1px solid #1E324D}",
    ".ficha-barra b{flex:1;font:600 14px var(--sans);color:#C7D6EA;min-width:0;overflow-wrap:anywhere}",
    ".ficha-barra button{background:none;border:1px solid #2B4566;color:#C7D6EA;font:600 13px var(--sans);padding:6px 12px;cursor:pointer;border-radius:0}",
    ".ficha-barra button:hover,.ficha-barra button:focus-visible{border-color:#FF8A5C;color:#fff}",
    "dialog.modal.modal-ficha .folha{margin:0}",
    ".ficha-ico{background:none;border:0;padding:2px;color:#94a3b8;cursor:pointer;display:inline-grid;place-items:center;transition:color .15s;flex-shrink:0;border-radius:0}",
    ".ficha-ico svg{width:30px;height:30px;display:block}",
    ".ficha-ico:hover,.ficha-ico:focus-visible{color:#FF8A5C}",
    "@media(max-width:820px){.folha .vistas,.folha .textos{grid-template-columns:minmax(0,1fr)}.folha .moldura{padding:12px}.folha .carimbo{grid-template-columns:1fr}.folha .carimbo div{border-right:0;border-bottom:1px solid var(--t)}.folha .carimbo div:last-child{border-bottom:0}.folha .rola{overflow-x:auto}.folha .rola svg{min-width:600px}}",
    "@media print{@page{size:A3 landscape;margin:8mm}body *{visibility:hidden}#dlgFicha,#dlgFicha *{visibility:visible}#dlgFicha{position:absolute;left:0;top:0;width:100%;max-width:none;max-height:none;overflow:visible}.ficha-barra{display:none}.folha{print-color-adjust:exact;-webkit-print-color-adjust:exact}}",
]
(ROOT / "assets" / "css").mkdir(parents=True, exist_ok=True)
(ROOT / "assets" / "css" / "ficha-montagem.css").write_text("\n".join(css) + "\n", encoding="utf-8")

scr = re.search(r"<script>\n\(function \(\) \{\n  'use strict';\n(.*)\}\)\(\);\n</script>", src, re.S).group(1)
a = scr.index("  // Medidas do simulador")
b = scr.index("  var ICO = {")
c = scr.index("  // ---------- pinos lidos do .ino ----------")
d = scr.index("  var abaAtual = '1';")
corpo = scr[a:b] + scr[c:d]
corpo = corpo.replace("    window.__pinos = p;\n    aba(abaAtual);\n", "")
corpo = corpo.replace("$('folha')", "$('fichaFolha')")
head = (
    "/* Ficha de montagem: desenho com medidas, ligacao dos pinos, pecas e passos. Gerado por scripts/build_ficha.py. */\n"
    "(function () {\n  'use strict';\n"
    "  var $ = function (i) { return document.getElementById(i); };\n"
    "  var esc = function (s) { return String(s).replace(/[&<>\"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;' }[c]; }); };\n"
    "  var cm = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };\n\n"
)
tail = """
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
  window.RoboFicha = { abrir: abrir };
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ficha-acao]');
    if (!t) return;
    var a = t.getAttribute('data-ficha-acao');
    if (a === 'fechar') $('dlgFicha').close();
    else if (a === 'imprimir') window.print();
    else if (a === 'tema') $('fichaFolha').classList.toggle('branco');
  });
})();
"""
(ROOT / "assets" / "js" / "ficha-montagem.js").write_text(head + corpo + tail, encoding="utf-8")
print("ok", len(css), len(head + corpo + tail))
