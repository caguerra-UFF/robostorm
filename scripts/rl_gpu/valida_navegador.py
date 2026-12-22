"""Grava o primeiro uso de um cartão R1 no Chrome. A revisão visual é obrigatória."""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
import time

from playwright.sync_api import expect, sync_playwright


RAIZ = Path(__file__).resolve().parents[2]
AMBIENTES = {"sl": "line", "rg": "resgate", "lb": "labirinto", "slm": "slalom", "mx": "misto"}
TELA = {"width": 1536, "height": 960}


def gravar(browser, pasta, mapa, cartao, indice, segundos, raiz):
    pasta.mkdir()
    nome = cartao["arquivo"]
    firmware = (raiz / "assets/rl-melhores" / (nome + ".ino")).read_text(encoding="utf-8")
    dados = dict(inicio=datetime.now().astimezone().isoformat(), chrome=browser.version,
                 arquivo=nome, placa=cartao["alvo"], mapa=mapa, limite_s=segundos,
                 sha256_ino=hashlib.sha256(firmware.encode()).hexdigest(),
                 resultado="inconclusivo", revisao_visual="pendente", erros=[], leituras=[])
    contexto = browser.new_context(viewport=TELA, record_video_dir=pasta, record_video_size=TELA)
    pagina = contexto.new_page()
    pagina.on("pageerror", lambda e: dados["erros"].append(str(e)))
    pagina.set_default_timeout(15000)
    pagina.set_default_navigation_timeout(45000)
    try:
        pagina.goto((raiz / "index.html").as_uri(), wait_until="domcontentloaded")
        pagina.locator("#btnAbrirSimDireto").click()
        pagina.locator('.fl-vcard[data-mode="rl"]').click()
        escolha = "sl-90" if mapa == "sl-90-inf" else mapa
        pagina.locator(f'[data-fl-map="{escolha}"]').click()
        pagina.locator('.fl-code-card[data-kind="cat"]').first.click()
        if mapa == "sl-90-inf":
            pagina.locator("#simPistaInfinita").click()
        botao = pagina.locator(f'#rlGpuMelhores [data-rl-best="{indice}"][data-rl-role="r1"]')
        botao.click()
        inicio = time.monotonic()
        pagina.mouse.move(4, 4)
        expect(pagina.locator("#simStatus")).to_contain_text(cartao["titulo"])
        if pagina.locator("#dlgCodigoEditor").input_value() != firmware:
            raise ValueError("O código aplicado difere do .ino do cartão")
        expect(pagina.locator("#simCanvas")).to_be_visible()
        for campo in ("simPreset", "simVel", "simHwMotor", "simHwBattery", "simHwDrive"):
            dados[campo] = pagina.locator("#" + campo).input_value()
        dados["pista"] = pagina.locator("#simNovaPista").get_attribute("data-tip")
        dados["desafios"] = [b.get_attribute("data-inf-extra") for b in
                             pagina.locator('[data-inf-extra][aria-pressed="true"]').all()]
        for campo, sufixo in (("simPistaInfinita", "-inf"), ("simPistaAleatoria", "-rand")):
            ativo = pagina.locator("#" + campo).get_attribute("aria-pressed") == "true"
            if ativo != mapa.endswith(sufixo):
                raise ValueError("O modo aplicado difere do mapa escolhido")
        if dados["simVel"] != "1":
            raise ValueError("Velocidade diferente de 1×")
        if mapa == "sl-90-inf" and dados["simPreset"] != "segue-linha-90":
            raise ValueError("O botão R1 mudou o traçado de 90°")
        pagina.screenshot(path=pasta / "inicio.png")
        while True:
            t = time.monotonic() - inicio
            status = pagina.locator("#simStatus").text_content()
            manobra = pagina.locator("#simManobra").text_content()
            dados["leituras"].append(dict(tempo_parede_s=round(t, 3), status=status, manobra=manobra))
            if status.startswith("Fim do percurso") or manobra.startswith("FIM"):
                dados["resultado"] = "fim do percurso"
                break
            if t >= segundos:
                dados["resultado"] = "fim da janela de observação"
                break
            pagina.wait_for_timeout(250)
    except Exception as exc:
        dados["erros"].append(str(exc))
    finally:
        try:
            pagina.screenshot(path=pasta / "fim.png")
        except Exception as exc:
            dados["erros"].append(str(exc))
            dados["resultado"] = "inconclusivo"
        finally:
            contexto.close()
            dados["video"] = pagina.video.path().name
            (pasta / "registro.json").write_text(json.dumps(dados, ensure_ascii=False, indent=2),
                                                 encoding="utf-8")
    print(pasta, dados["resultado"], dados["leituras"][-1:] or dados["erros"], flush=True)
    if dados["erros"]:
        print(dados["erros"], flush=True)
        return 2
    return int(dados["resultado"] == "fim do percurso")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--mapa", default="sl-inf", help="Identificador do mapa no fluxo guiado")
    p.add_argument("--placa", required=True, choices=["esp32", "arduino"])
    p.add_argument("--tentativas", type=int, default=1)
    p.add_argument("--segundos", type=int, default=60, help="Tempo de relógio após clicar em R1")
    p.add_argument("--raiz", type=Path, default=RAIZ, help="Site local ou cópia com o candidato")
    args = p.parse_args()
    raiz = args.raiz.resolve()
    if min(args.segundos, args.tentativas) < 1:
        p.error("Duração e tentativas devem ser positivas")
    js = (raiz / "assets/rl-melhores/melhores.js").read_text(encoding="utf-8")
    cards = json.loads(js.split("=", 1)[1].strip().rstrip(";"))
    env = AMBIENTES.get(args.mapa.split("-")[0])
    selecao = [(i, c) for i, c in enumerate(cards) if c["env"] == env and c["alvo"] == args.placa]
    if len(selecao) != 1:
        p.error("Selecione um mapa e uma placa com um único cartão na galeria local")
    indice, cartao = selecao[0]
    lote = RAIZ / "output/rl/validacao_navegador" / datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    lote.mkdir(parents=True)
    print("Evidências em", lote, flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        try:
            return max(gravar(browser, lote / f"{i:03d}", args.mapa, cartao, indice, args.segundos, raiz)
                       for i in range(1, args.tentativas + 1))
        finally:
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
