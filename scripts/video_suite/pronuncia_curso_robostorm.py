# -*- coding: utf-8 -*-
"""Roteiro completo e pronúncia PT-BR da Apresentação / Curso RoboStorm (6 módulos)."""
from __future__ import annotations

import re

MAPA_PRONUNCIA = [
    (r"\bRoboStorm\b", "Robô-Stórm"),
    (r"\bRoboCupJunior\b", "Robô-Câp Júnior"),
    (r"\bOBR\b", "ó-bê-érre"),
    (r"\bArduino\b", "Arduíno"),
    (r"\bIAs\b", "iás"),
    (r"\bIA\b", "iá"),
    (r"\b3D\b", "três dê"),
    (r"\bPWM\b", "pê-dáblio-ême"),
    (r"\bPID\b", "pê-i-dê"),
    (r"\bPD\b", "pê-dê"),
    (r"\bKp\b", "cá-pê"),
    (r"\bKd\b", "cá-dê"),
    (r"\bUFU\b", "U-Éfe-U"),
    (r"\bJSON\b", "djeisson"),
    (r"\bSlalom\b", "Eslálom"),
    (r"\bslalom\b", "eslálom"),
    (r"\berro\b", "êrro"),
    (r"\berros\b", "êrros"),
    (r"\bsim-to-real\b", "sim-tu-rial"),
]

TERMOS_PROIBIDOS = [
    "especialista",
    "localhost",
    "127.0.0.1",
    "4173",
    "index.html",
    ".html",
    "uma ia",
    "as found",
]


def limpar_texto_legenda(texto: str) -> str:
    out = re.sub(r"\bespecialistas?\b", "técnico", texto, flags=re.IGNORECASE)
    return re.sub(r"\s{2,}", " ", out).strip()


def fonetico_curso(texto: str) -> str:
    s = limpar_texto_legenda(texto)
    for padrao, sub in MAPA_PRONUNCIA:
        s = re.sub(padrao, sub, s)
    return re.sub(r"\s{2,}", " ", s).strip()


def auditar_roteiro(blocks_def: dict[str, list[dict]]) -> list[str]:
    erros: list[str] = []
    for bid, beats in blocks_def.items():
        for b in beats:
            low_txt = b["text"].lower()
            low_tts = b.get("tts", b["text"]).lower()
            for termo in TERMOS_PROIBIDOS:
                if termo in low_txt or termo in low_tts:
                    erros.append(f"{bid}/{b['id']}: termo proibido '{termo}'")
    return erros


BLOCKS_DEF: dict[str, list[dict]] = {
    "m1_historia": [
        {
            "id": "m1_1", "source": "html", "scene": "sc-m1-era1", "pause": 0.9,
            "text": "Em 1922, Nicolas Minorsky formalizou o controle PID observando timoneiros de navios: corrigir pelo erro atual, pelo histórico e pela tendência.",
            "tts": "Em mil novecentos e vinte e dois, Nícolas Minórski formalizou o controle PID observando timoneiros de navios: corrigir pelo erro atual, pelo histórico acumulado e pela tendência futura.",
        },
        {
            "id": "m1_2", "source": "html", "scene": "sc-m1-era2", "pause": 0.9,
            "text": "Décadas depois, essa matemática chegou aos microcontroladores e às competições OBR e RoboCupJunior, guiando robôs por sensores de luz e ultrassom.",
            "tts": "Décadas depois, essa mesma matemática chegou aos microcontroladores e às pistas da OBR e da RoboCupJunior, guiando robôs autônomos por sensores de luz e ultrassom.",
        },
        {
            "id": "m1_3", "source": "html", "scene": "sc-m1-era3", "pause": 0.9,
            "text": "Entre 2025 e 2026, surgiram sistemas em que inteligência artificial evolui código e recompensas em ciclo fechado, como AlphaEvolve, OpenEvolve e Eureka.",
            "tts": "Entre dois mil e vinte e cinco e dois mil e vinte e seis, surgiram sistemas em que inteligência artificial evolui código e funções de recompensa em ciclo fechado, como Alfa-Ivólvi, Oupen-Ivólvi e Euréca.",
        },
        {
            "id": "m1_4", "source": "html", "scene": "sc-m1-era4", "pause": 0.9,
            "text": "Um estudo amplo mostrou o gargalo na robótica física: gerar código ficou barato; difícil é validar com rapidez antes de desgastar o robô real.",
            "tts": "Um estudo recente mostrou o gargalo real na robótica física: gerar código ficou barato; o difícil é validar com rapidez e segurança antes de desgastar o robô real.",
        },
        {
            "id": "m1_5", "source": "real", "scene": "c_portal", "pause": 1.2,
            "text": "É aqui que entra o RoboStorm: ele une o acervo 3D da equipe, códigos versionados, esquemas e uma arena digital para testar e evoluir com evidência.",
            "tts": "É aqui que entra o portal RoboStorm: ele une o acervo 3D da equipe, códigos versionados, esquemas e uma arena digital para testar e evoluir com evidência antes da pista.",
        },
    ],
    "m2_codigo_hardware": [
        {
            "id": "m2_1", "source": "real", "scene": "c_codigo_setup", "pause": 1.0,
            "text": "Ao abrir um robô, encontramos o editor Arduino ao vivo. Vamos pausar nos comandos essenciais para entender como o código comanda o chassi.",
            "tts": "Ao abrir um robô, encontramos o editor Arduino ao vivo. Vamos pausar nos comandos essenciais para entender como o código comanda o chassi a cada ciclo.",
        },
        {
            "id": "m2_2", "source": "html", "scene": "sc-m2-comandos", "pause": 1.2,
            "text": "A função setup executa uma única vez ao ligar, definindo pinos e serial. Já o loop repete continuamente dezenas de vezes por segundo.",
            "tts": "A função setâp executa uma única vez ao ligar, definindo pinos e comunicação serial. Já o lúpi repete continuamente dezenas de vezes por segundo.",
        },
        {
            "id": "m2_3", "source": "html", "scene": "sc-m2-comandos2", "pause": 1.2,
            "text": "No loop, analogRead lê a linha entre zero e 1023, analogWrite dosa força nas rodas via PWM e delay regula pausas de manobra.",
            "tts": "Dentro do lúpi, análog Rídi lê a refletância da linha entre zero e mil e vinte e três, análog Ráiti dosa força nas rodas via PWM e dilêi regula pausas de manobra.",
        },
        {
            "id": "m2_4", "source": "real", "scene": "c_codigo_tabs", "pause": 1.0,
            "text": "Para estudo em equipe, a aba Comentado traduz cada linha em português, e a aba Esquema gera automaticamente o diagrama de ligações na placa.",
            "tts": "Para revisão em equipe, a aba Comentado traduz o papel de cada linha em português, e a aba Esquema gera automaticamente o diagrama de ligações na placa.",
        },
        {
            "id": "m2_5", "source": "real", "scene": "c_raiox_hw", "pause": 1.2,
            "text": "No Raio-X e no painel avançado à direita, trocamos tração, motor e bateria e arrastamos sensores no chassi com cálculo de consumo em tempo real.",
            "tts": "No Raio-Xis e no painel avançado à direita, trocamos tração, motor e bateria e arrastamos sensores no chassi com cálculo de corrente e autonomia em tempo real.",
        },
        {
            "id": "m2_6", "source": "real", "scene": "c_lab_modo", "pause": 1.2,
            "text": "Quem está começando na programação conta com o Modo Laboratório: monta regras visuais do tipo Se e Então e valida na pista, sem inteligência artificial.",
            "tts": "Quem está começando na programação conta com o Modo Laboratório: monta regras visuais do tipo Se e Então e valida na pista, sem usar inteligência artificial.",
        },
    ],
    "m3_teoria_metodo": [
        {
            "id": "m3_1", "source": "html", "scene": "sc-m3-pid", "pause": 1.1,
            "text": "Na teoria de seguimento de linha, cada sensor ativo recebe um peso lateral. A soma ponderada mede exatamente o desvio em relação ao centro da faixa.",
            "tts": "Na teoria de seguimento de linha, cada sensor ativo recebe um peso lateral. A soma ponderada mede exatamente o desvio em relação ao centro da faixa.",
        },
        {
            "id": "m3_2", "source": "html", "scene": "sc-m3-pid2", "pause": 1.1,
            "text": "O ganho Kp corrige proporcionalmente ao desvio instantâneo. O termo Kd observa a variação do erro para frear oscilações e manter o traçado firme.",
            "tts": "O ganho Kp corrige proporcionalmente ao desvio instantâneo. Já o termo Kd observa a velocidade com que o erro muda para frear oscilações e manter o traçado firme.",
        },
        {
            "id": "m3_3", "source": "html", "scene": "sc-m3-ultrassom", "pause": 1.1,
            "text": "Já em obstáculos, um único sensor frontal percebe paredes tarde demais. Um leque com sensores laterais dá percepção de corredor para desviar antes do toque.",
            "tts": "Já em pistas de obstáculos, um único sensor frontal percebe paredes tarde demais. Um leque com sensores laterais cria percepção de corredor para desviar antes do toque.",
        },
        {
            "id": "m3_4", "source": "html", "scene": "sc-m3-evolutivo", "pause": 1.2,
            "text": "Para otimizar sem chute manual, o RoboStorm usa um ciclo evolutivo: população de robôs, avaliação simultânea na pista, elitismo, cruzamento e mutação.",
            "tts": "Para otimizar sem chute manual, o RoboStorm usa um ciclo evolutivo em cinco etapas: população de candidatos, avaliação na pista, elitismo, cruzamento e mutação.",
        },
        {
            "id": "m3_5", "source": "html", "scene": "sc-m3-genoma", "pause": 1.2,
            "text": "Enquanto o modo só parâmetros altera constantes do código atual, a Lógica Evolutiva otimiza um genoma completo com velocidade, ganhos, falhas e sensores.",
            "tts": "Enquanto o modo só parâmetros ajusta constantes numéricas soltas, a Lógica Evolutiva otimiza um genoma completo com velocidade, ganhos, travessia de falhas e sensores.",
        },
        {
            "id": "m3_6", "source": "html", "scene": "sc-m3-niveis", "pause": 1.2,
            "text": "Essa estrutura evolui em camadas: da telemetria em metros ao ajuste de parâmetros e lógica, incorporando realismo de ruído e desbalanço de motores.",
            "tts": "Essa estrutura evolui em camadas: da telemetria em metros ao ajuste de lógica e sensores, incorporando realismo sim-to-real com ruído de leitura e desbalanço de motores.",
        },
    ],
    "m4_exemplos_treino": [
        {
            "id": "m4_1", "source": "real", "scene": "c_infinita_paisagem", "pause": 1.3,
            "text": "Vamos aos exemplos ao vivo. Na pista infinita em paisagem, a arena gera trechos contínuos por semente do nível um ao oito em sete modalidades.",
            "tts": "Vamos aos exemplos ao vivo. Na pista infinita em paisagem, a arena gera trechos contínuos por semente do nível um ao oito em sete modalidades diferentes.",
        },
        {
            "id": "m4_2", "source": "real", "scene": "c_infinita_fim", "pause": 1.3,
            "text": "Se o robô colidir, perder a pista ou parar de avançar, o percurso encerra imediatamente com banner na tela e grava o recorde em metros.",
            "tts": "Se o robô colidir, sair da pista por tempo demais ou parar de avançar, o percurso encerra na hora com aviso na tela e registra a distância recorde.",
        },
        {
            "id": "m4_3", "source": "real", "scene": "c_ml_ajustes", "pause": 1.3,
            "text": "Antes de treinar, abrimos o ajuste fino de recompensas e penalidades: controlamos desconto por falha, prêmio de avanço e simulações de imperfeição física.",
            "tts": "Antes de rodar o treino, abrimos o ajuste fino de recompensas e penalidades: controlamos descontos por falha, ganhos de avanço e imperfeições físicas do mundo real.",
        },
        {
            "id": "m4_4", "source": "real", "scene": "c_ex1_base", "pause": 1.3,
            "text": "Exemplo um: pista infinita com curvas de 90 graus. O código original de fábrica começa bem na reta, mas sai da linha nas primeiras curvas fechadas.",
            "tts": "Exemplo um: pista infinita com curvas de noventa graus. O código original de fábrica começa estável na reta, mas falha logo nas primeiras curvas fechadas.",
        },
        {
            "id": "m4_5", "source": "real", "scene": "c_ex1_enxame", "pause": 1.6,
            "text": "Ativando o enxame com 24 robôs, cada geração explora ganhos e tempos de giro diferentes. Acompanhe o líder avançando e o gráfico subindo em tempo real.",
            "tts": "Ativando o enxame com vinte e quatro robôs, cada geração testa ganhos e velocidades diferentes. Veja o líder superando as curvas de noventa graus enquanto a nota sobe no gráfico.",
        },
        {
            "id": "m4_6", "source": "real", "scene": "c_ex2_lab_par", "pause": 1.3,
            "text": "Exemplo dois: Labirinto infinito. Se restringirmos o treino a alterar só parâmetros, o robô com apenas um sensor frontal estagna e bate nas paredes.",
            "tts": "Exemplo dois: Labirinto infinito. Se restringirmos o treino a mexer só em parâmetros numéricos, o robô com apenas um sensor frontal estagna e continua batendo.",
        },
        {
            "id": "m4_7", "source": "real", "scene": "c_ex2_lab_log", "pause": 1.6,
            "text": "Ao liberar Lógica Evolutiva e adição de sensores, o sistema posiciona ultrassons laterais, alinha o robô nos portões e zera as colisões ao longo da pista.",
            "tts": "Ao liberar Lógica Evolutiva com adição de sensores, o sistema instala ultrassons laterais, alinha o robô pelos corredores e zera as colisões ao longo da pista.",
        },
        {
            "id": "m4_8", "source": "real", "scene": "c_ex3_duelo", "pause": 1.5,
            "text": "Exemplo três: aplicamos o código campeão no Robô dois e iniciamos o duelo na mesma pista-semente para comparar original e versão evoluída lado a lado.",
            "tts": "Exemplo três: aplicamos o campeão no segundo robô e iniciamos o duelo na mesma pista-semente, comparando o código original e a versão evoluída lado a lado.",
        },
    ],
    "m5_estatisticas": [
        {
            "id": "m5_1", "source": "html", "scene": "sc-m5-mapas", "pause": 1.2,
            "text": "Nos testes de 15 gerações nos sete mapas até o nível oito, a lógica evolutiva venceu em todos: destaque para 90 graus com mais 753,9% e Resgate com mais 571%.",
            "tts": "Nos testes de quinze gerações nos sete mapas até o nível oito, a lógica evolutiva venceu em todos: destaque para curvas de noventa graus com mais setecentos e cinquenta e três vírgula nove por cento e Resgate com mais quinhentos e setenta e um por cento.",
        },
        {
            "id": "m5_2", "source": "html", "scene": "sc-m5-obst", "pause": 1.2,
            "text": "Nos mapas de obstáculos, o Slalom saltou mais 177,3% e o Labirinto mais 65%, ambos zerando colisões e superando onze metros em pista contínua.",
            "tts": "Nos mapas de obstáculos, o Slalom saltou mais cento e setenta e sete vírgula três por cento e o Labirinto mais sessenta e cinco por cento, ambos zerando colisões e passando de onze metros.",
        },
        {
            "id": "m5_3", "source": "html", "scene": "sc-m5-metodos", "pause": 1.2,
            "text": "No comparativo de métodos em 12 gerações, só parâmetros rendeu 32% em linha e 0% no labirinto. A lógica evolutiva atingiu 108,9% e 90,4%.",
            "tts": "No comparativo de métodos em doze gerações, ajustar só parâmetros rendeu trinta e dois por cento em linha e zero por cento no labirinto. A lógica evolutiva atingiu cento e oito vírgula nove e noventa vírgula quatro por cento.",
        },
        {
            "id": "m5_4", "source": "html", "scene": "sc-m5-sweep", "pause": 1.4,
            "text": "Variando enxame entre 12, 24 e 36 robôs e mutação de 0,15 a 0,45, 24 robôs com mutação média ou alta entregaram o melhor custo-benefício em tempo e nota.",
            "tts": "Variando enxame entre doze, vinte e quatro e trinta e seis robôs e mutação entre zero vírgula quinze e zero vírgula quarenta e cinco, vinte e quatro robôs com mutação média ou alta entregaram o melhor equilíbrio.",
        },
    ],
    "m6_referencias_fim": [
        {
            "id": "m6_1", "source": "html", "scene": "sc-m6-refs1", "pause": 1.1,
            "text": "Entre as bases técnicas utilizadas estão o simulador gym-line-follower em PyBullet e a dissertação da UFU de 2026 comparando aprendizado por reforço e PID.",
            "tts": "Entre as referências utilizadas estão o simulador gím láine fólouer em Pái-Bâlet e a pesquisa brasileira da UFU de dois mil e vinte e seis comparando aprendizado profundo e controle PID.",
        },
        {
            "id": "m6_2", "source": "html", "scene": "sc-m6-refs2", "pause": 1.1,
            "text": "Na evolução automatizada, dialogamos com Robot-Sumo-RL de 2026, AlphaEvolve da DeepMind, OpenEvolve, Eureka e o estudo When the World Is the Test Suite.",
            "tts": "Na evolução automatizada, dialogamos com Robô Sumô érre-éle de dois mil e vinte e seis, Alfa-Ivólvi da Díp-Máinde, Oupen-Ivólvi, Euréca e o levantamento internacional sobre agentes no mundo físico.",
        },
        {
            "id": "m6_3", "source": "html", "scene": "sc-m6-vantagens", "pause": 1.2,
            "text": "Para a equipe, os ganhos práticos são diretos: menos desgaste de bateria e chassi, experimentos reprodutíveis por semente e código Arduino pronto para o robô.",
            "tts": "Para a equipe, os ganhos práticos são diretos: menos desgaste físico em bancada, experimentos reprodutíveis pela mesma pista-semente e código Arduino pronto para transferir ao robô.",
        },
        {
            "id": "m6_4", "source": "html", "scene": "sc-m6-fim", "pause": 2.4,
            "text": "RoboStorm: história, código, teoria de controle e evolução digital reunidos do projeto à competição.",
            "tts": "RoboStorm: história, código, teoria de controle e evolução digital reunidos do projeto até a competição.",
        },
    ],
}

FINAL_ORDER = [
    "m1_historia",
    "m2_codigo_hardware",
    "m3_teoria_metodo",
    "m4_exemplos_treino",
    "m5_estatisticas",
    "m6_referencias_fim",
]

if __name__ == "__main__":
    viol = auditar_roteiro(BLOCKS_DEF)
    assert not viol, f"Violações: {viol}"
    print(f"Curso auditado OK: {len(FINAL_ORDER)} módulos, {sum(len(v) for v in BLOCKS_DEF.values())} falas.")
