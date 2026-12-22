"""Junta 3 treinos especialistas (linha, labirinto, cones) num unico .ino com seletor por sensores.

O seletor NAO usa a ordem dos trechos nem tempo/distancia percorrida; decide a cada volta do loop so pelo que os
sensores veem agora (com suavizacao):
  - chao: 7 ou 8 dos 8 IR escuros por ~0,3 s = trecho sem linha (no site e no mapa misto o labirinto e os cones
    ficam em piso escuro; o segue-linha em piso claro com linha preta). Volta para "linha" quando o chao clareia.
  - parede x cone (so no trecho sem linha): parede larga aparece ao mesmo tempo no ultrassom central e num lateral,
    com o lateral 1,1-2,1x mais longe (geometria de superficie plana a 0 e 50 graus). Cone/bloco pequeno aparece num
    feixe so. Eventos de parede somam pontos (0,25 s de parede = 1 ponto) que se apagam devagar (tau 6 s):
    >= 0,8 ponto = labirinto, <= 0,25 = cones. Ao entrar num trecho sem linha comeca em "cones".

Opcoes:
  --troca contraste: nao depende da cor do chao do campo. Vai para o campo com o chao todo escuro por ~0,3 s OU
    sem o "desenho de linha" (1-4 sensores escuros e 3+ claros) por 1,5 s (campo branco); volta para a linha quando
    esse desenho aparece por ~0,15 s.
  --calibra: na largada o robo gira para os dois lados sobre a linha (~2,4 s), guarda o minimo e o maximo de cada
    sensor IR e passa a usar esses limites (sem contraste suficiente, fica com os limites fixos IR_MIN/IR_MAX).

Uso: python export_seletor.py --linha L.pt --labirinto B.pt --cones C.pt --out seletor.ino [--alvo esp32]
     [--troca chao|contraste] [--calibra]
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import torch

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from export_ino import render_checkpoint_to_ino_str  # noqa: E402

PREF = {"linha": "RLL_", "labirinto": "RLB_", "cones": "RLC_"}
NOMES = ["linha", "labirinto", "cones"]


def blocos(ino: str) -> tuple[str, str]:
    """(pesos, corpo do rlInfer) de um .ino exportado."""
    ini = ino.index("const float RL_W0")
    fim = ino.index("void rlForwardLayer")
    m = re.search(r"void rlInfer\(const float\* obs, float\* actOut\) \{\n(.*?)\n\}\n", ino, re.S)
    return ino[ini:fim], m.group(1)


SELETOR_VARS = """
// ---- seletor de especialistas (decide so pelos sensores, nunca pela ordem dos trechos) ----
int especialista = 0;          // 0 linha, 1 labirinto, 2 cones
bool semLinha = false;
float zEsc = 0.0f;             // fracao suavizada de voltas com o chao todo escuro
float paredeScore = 0.0f;
unsigned long ultimoAviso = 0;
int espAvisado = -1;
void avisarEspecialista() {
  if (especialista == 1) Serial.println("Especialista: labirinto");
  else if (especialista == 2) Serial.println("Especialista: cones");
  else Serial.println("Especialista: linha");
}

void escolherEspecialista(const float* obs, float usE, float usC, float usD, float dtSec) {
  int nEsc = 0;
  for (int i = 0; i < 8; i++) if (obs[i] > 0.60f) nEsc++;
  zEsc += ((nEsc >= 7 ? 1.0f : 0.0f) - zEsc) * constrain(dtSec / 0.30f, 0.0f, 1.0f);
  if (!semLinha && zEsc > 0.70f) { semLinha = true; paredeScore = 0.0f; }
  else if (semLinha && zEsc < 0.30f) semLinha = false;
  // parede: central perto e um lateral vendo a mesma superficie 1,1-2,1x mais longe
  float dC = (1.0f - usC) * US_MAX_DIST_CM, dE = (1.0f - usE) * US_MAX_DIST_CM, dD = (1.0f - usD) * US_MAX_DIST_CM;
  bool parede = usC > 0.15f && ((usE > 0.03f && dE > 1.1f * dC && dE < 2.1f * dC) ||
                                (usD > 0.03f && dD > 1.1f * dC && dD < 2.1f * dC));
  paredeScore = paredeScore * (1.0f - constrain(dtSec / 6.0f, 0.0f, 1.0f)) + (parede ? dtSec / 0.25f : 0.0f);
  int novo;
  if (!semLinha) novo = 0;
  else if (especialista == 1) novo = paredeScore < 0.25f ? 2 : 1;
  else novo = paredeScore >= 0.80f ? 1 : 2;
#ifdef RL_FORCA_ESPECIALISTA
  novo = RL_FORCA_ESPECIALISTA;
#endif
  especialista = novo;
}
"""


SELETOR_CONTRASTE = """
// ---- seletor de especialistas sem depender da cor do chao do campo (nunca pela ordem dos trechos) ----
int especialista = 0;          // 0 linha, 1 labirinto, 2 cones
bool semLinha = false;
float zEsc = 0.0f;             // fracao suavizada de voltas com o chao todo escuro
float zLinha = 0.0f;           // fracao suavizada de voltas vendo o desenho de uma linha
float tSemLinha = 0.0f;        // tempo sem ver desenho de linha
float paredeScore = 0.0f;
unsigned long ultimoAviso = 0;
int espAvisado = -1;
void avisarEspecialista() {
  if (especialista == 1) Serial.println("Especialista: labirinto");
  else if (especialista == 2) Serial.println("Especialista: cones");
  else Serial.println("Especialista: linha");
}

void escolherEspecialista(const float* obs, float usE, float usC, float usD, float dtSec) {
  int nAlto = 0, nBaixo = 0;
  for (int i = 0; i < 8; i++) { if (obs[i] > 0.60f) nAlto++; if (obs[i] < 0.35f) nBaixo++; }
  bool desenhoLinha = nAlto >= 1 && nAlto <= 4 && nBaixo >= 3;  // faixa estreita escura em chao claro
  zEsc += ((nAlto >= 7 ? 1.0f : 0.0f) - zEsc) * constrain(dtSec / 0.30f, 0.0f, 1.0f);
  zLinha += ((desenhoLinha ? 1.0f : 0.0f) - zLinha) * constrain(dtSec / 0.15f, 0.0f, 1.0f);
  tSemLinha = desenhoLinha ? 0.0f : tSemLinha + dtSec;
  if (!semLinha && (zEsc > 0.70f || tSemLinha > 1.5f)) { semLinha = true; paredeScore = 0.0f; }
  else if (semLinha && zLinha > 0.70f && zEsc < 0.30f) semLinha = false;
  float dC = (1.0f - usC) * US_MAX_DIST_CM, dE = (1.0f - usE) * US_MAX_DIST_CM, dD = (1.0f - usD) * US_MAX_DIST_CM;
  bool parede = usC > 0.15f && ((usE > 0.03f && dE > 1.1f * dC && dE < 2.1f * dC) ||
                                (usD > 0.03f && dD > 1.1f * dC && dD < 2.1f * dC));
  paredeScore = paredeScore * (1.0f - constrain(dtSec / 6.0f, 0.0f, 1.0f)) + (parede ? dtSec / 0.25f : 0.0f);
  int novo;
  if (!semLinha) novo = 0;
  else if (especialista == 1) novo = paredeScore < 0.25f ? 2 : 1;
  else novo = paredeScore >= 0.80f ? 1 : 2;
#ifdef RL_FORCA_ESPECIALISTA
  novo = RL_FORCA_ESPECIALISTA;
#endif
  especialista = novo;
}
"""

CALIBRA = """
// ---- calibracao do IR na largada: gira sobre a linha para os dois lados e guarda min/max de cada sensor ----
// 1) gira 0,35 s para um lado, 2) 0,7 s para o outro, 3) volta ate os sensores do centro verem a linha (max 0,9 s)
const float CAL_GIRO = 0.40f;        // comando de giro (fracao do PWM maximo)
float calLo[8];
float calHi[8];
bool calOk = false;
bool calCentroNaLinha() {
  for (int k = 3; k <= 4; k++) {
    float faixa = calHi[k] - calLo[k];
    if (faixa < 0.35f * (IR_MAX - IR_MIN)) return false;
    float v = ((float)analogRead(SENSORES_IR[k]) - calLo[k]) / faixa;
    if (!LINHA_ESCURA) v = 1.0f - v;
    if (v > 0.60f) return true;
  }
  return false;
}
void calGirar(float g, unsigned long ms, bool paraNaLinha) {
  unsigned long ini = millis();
  while (millis() - ini < ms) {
    moverMotores(-g, g);
    for (int i = 0; i < 8; i++) {
      float raw = (float)analogRead(SENSORES_IR[i]);
      if (raw < calLo[i]) calLo[i] = raw;
      if (raw > calHi[i]) calHi[i] = raw;
    }
    if (paraNaLinha && millis() - ini > 120UL && calCentroNaLinha()) break;
    delay(5);
  }
}
void calibrarIR() {
  for (int i = 0; i < 8; i++) { calLo[i] = 100000.0f; calHi[i] = -100000.0f; }
  calGirar(CAL_GIRO, 350UL, false);
  calGirar(-CAL_GIRO, 700UL, false);
  calGirar(CAL_GIRO, 900UL, true);
  moverMotores(0.0f, 0.0f);
  calOk = true;
  for (int i = 0; i < 8; i++) if (calHi[i] - calLo[i] < 0.35f * (IR_MAX - IR_MIN)) calOk = false;
  Serial.println(calOk ? "Calibracao IR: ok" : "Calibracao IR: pouco contraste, usando IR_MIN/IR_MAX");
  delay(150);
}
"""


def main() -> None:
    ap = argparse.ArgumentParser(description="Seletor de especialistas: 3 redes num .ino.")
    ap.add_argument("--linha", required=True)
    ap.add_argument("--labirinto", required=True)
    ap.add_argument("--cones", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--alvo", default="esp32", choices=["esp32", "arduino"])
    ap.add_argument("--troca", default="chao", choices=["chao", "contraste"])
    ap.add_argument("--calibra", action="store_true")
    a = ap.parse_args()
    cks = {n: torch.load(getattr(a, n), map_location="cpu", weights_only=False) for n in NOMES}
    dims = {int(c["obs_dim"]) for c in cks.values()}
    vms = {round(float(c.get("vmax", 0.9)), 3) for c in cks.values()}
    if len(dims) != 1 or len(vms) != 1:
        raise SystemExit(f"especialistas incompativeis: obs_dim {dims}, vmax {vms}")
    base, _ = render_checkpoint_to_ino_str(cks["linha"], target=a.alvo)
    pesos_all, infers = [], []
    nparam = 0
    for n in NOMES:
        ino, summ = render_checkpoint_to_ino_str(cks[n], target=a.alvo)
        pesos, corpo = blocos(ino)
        pref = PREF[n]
        pesos_all.append(f"// ===== especialista: {n} =====\n" + pesos.replace("RL_W", pref + "W").replace("RL_B", pref + "B"))
        corpo = corpo.replace("RL_W", pref + "W").replace("RL_B", pref + "B")
        infers.append(f"void rlInfer_{n}(const float* obs, float* actOut) {{\n{corpo}\n}}\n")
        nparam += int(summ.get("total_floats", 0))
    p_ini = base.index("const float RL_W0")
    p_fim = base.index("void rlForwardLayer")
    base = base[:p_ini] + "\n".join(pesos_all) + "\n" + base[p_fim:]
    m = re.search(r"void rlInfer\(const float\* obs, float\* actOut\) \{\n.*?\n\}\n", base, re.S)
    despacho = (
        "\n".join(infers)
        + "\nint especialista_usado = 0;\n"
        + "void rlInfer(const float* obs, float* actOut);\n"
    )
    base = base[: m.start()] + despacho + base[m.end():]
    # o rlInfer de verdade (despacho) vai depois das variaveis do seletor
    base = base.replace("void loop() {", (SELETOR_CONTRASTE if a.troca == "contraste" else SELETOR_VARS) + """
void rlInfer(const float* obs, float* actOut) {
  if (especialista == 1) rlInfer_labirinto(obs, actOut);
  else if (especialista == 2) rlInfer_cones(obs, actOut);
  else rlInfer_linha(obs, actOut);
  especialista_usado = especialista;
}

void loop() {""", 1)
    alvo_chamada = "  float act[2];\n  rlInfer(obs, act);"
    if base.count(alvo_chamada) != 1:
        raise SystemExit("nao achei a chamada do rlInfer no loop")
    base = base.replace(alvo_chamada, """  escolherEspecialista(obs, usE, usC, usD, LOOP_MS * 0.001f);
  if (especialista != espAvisado || millis() - ultimoAviso > 1000UL) { ultimoAviso = millis(); espAvisado = especialista; avisarEspecialista(); }
  float act[2];
  rlInfer(obs, act);""")
    if "Serial.begin" not in base:
        base = base.replace("void setup() {", "void setup() {\n  Serial.begin(115200);", 1)
    if a.calibra:
        base = base.replace("void setup() {", CALIBRA + "\nvoid setup() {", 1)
        ini_setup = base.index("void setup() {")
        fim_setup = base.index("\n}\n", ini_setup)
        base = base[:fim_setup] + "\n  calibrarIR();" + base[fim_setup:]
        leitura = "    float norm = constrain((raw - IR_MIN) / (IR_MAX - IR_MIN), 0.0f, 1.0f);"
        if base.count(leitura) != 1:
            raise SystemExit("nao achei a leitura do IR no loop")
        base = base.replace(leitura, """    float irLo = calOk ? calLo[i] : IR_MIN;
    float irHi = calOk ? calHi[i] : IR_MAX;
    float norm = constrain((raw - irLo) / (irHi - irLo), 0.0f, 1.0f);""")
    # cabecalho
    modo = "troca sem depender da cor do campo" if a.troca == "contraste" else "troca pelo chao escuro"
    modo += ", calibra o IR na largada" if a.calibra else ""
    base = re.sub(r"  Arquitetura: [^\n]*\n", f"  Arquitetura: 3 especialistas (linha | labirinto | cones), {modo}\n", base, count=1)
    base = re.sub(r"  Parametros : [^\n]*\n", f"  Parametros : {nparam} floats (~{nparam * 4} bytes Flash)\n", base, count=1)
    base = re.sub(r"  Melhor ret\.: [^\n]*\n", "", base, count=1)
    Path(a.out).write_text(base, encoding="utf-8")
    print(f"-> {a.out} ({nparam} floats)")


if __name__ == "__main__":
    main()
