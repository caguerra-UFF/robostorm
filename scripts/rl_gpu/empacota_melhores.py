"""Empacota cada assets/rl-melhores/*.ino em <nome>.ino.js (window.RL_INO['<nome>'] = "...").

Por que: abrindo o site direto do disco (file:///.../index.html) o Chrome bloqueia fetch() de arquivos locais,
entao o botao "-> R1" nao conseguia ler o .ino. Um <script src="...ino.js"> e permitido em file://.
Rodar sempre que trocar ou adicionar um treino pronto:  python scripts/rl_gpu/empacota_melhores.py
"""
import json
from pathlib import Path

PASTA = Path(__file__).resolve().parents[2] / "assets" / "rl-melhores"

n = 0
for ino in sorted(PASTA.glob("*.ino")):
    nome = ino.stem
    codigo = ino.read_text(encoding="utf-8")
    js = (
        "// gerado por scripts/rl_gpu/empacota_melhores.py a partir de " + ino.name + " (nao editar a mao)\n"
        "window.RL_INO = window.RL_INO || {};\n"
        "window.RL_INO[" + json.dumps(nome) + "] = " + json.dumps(codigo, ensure_ascii=False) + ";\n"
    )
    (PASTA / (nome + ".ino.js")).write_text(js, encoding="utf-8")
    n += 1
print(f"{n} arquivos .ino.js gerados em {PASTA}")
