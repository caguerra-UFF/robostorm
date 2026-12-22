# -*- coding: utf-8 -*-
"""Regras fonéticas PT-BR e roteiro completo da apresentação RoboStorm.

Segue regras_narracao_videos_lma.md e producao-videos:
- Nunca usar "especialista" (apenas "técnico" ou "analista").
- Nunca mencionar localhost, porta, IP ou caminhos de arquivo.
- Nunca dizer "uma IA" (evita pronúncia errada "ía"); usar "inteligência artificial" ou "a IA" -> "a iá".
- Leitura natural de siglas e nomes técnicos sem vírgulas artificiais.
"""
from __future__ import annotations

import re

MAPA_PRONUNCIA = [
    (r"\bRoboStorm\b", "Robô-Stórm"),
    (r"\bIAs\b", "iás"),
    (r"\bIA\b", "iá"),
    (r"\b3D\b", "três dê"),
    (r"\bJSON\b", "djeisson"),
    (r"\bLMA\b", "éle-ême-á"),
    (r"\bISO/IEC\s*17025\b", "ízo dezessete mil e vinte e cinco"),
    (r"\bISO\s*17025\b", "ízo dezessete mil e vinte e cinco"),
    (r"\bSlalom\b", "Eslálom"),
    (r"\bslalom\b", "eslálom"),
    (r"\bPID\b", "pê-i-dê"),
    (r"\bPWM\b", "pê-dáblio-ême"),
    (r"\berro\b", "êrro"),
    (r"\berros\b", "êrros"),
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
    """Garante conformidade terminológica nas legendas e no SRT."""
    out = re.sub(r"\bespecialistas?\b", "técnico", texto, flags=re.IGNORECASE)
    return re.sub(r"\s{2,}", " ", out).strip()


def fonetico_robostorm(texto: str) -> str:
    """Converte termos e siglas para leitura fluida na Edge-TTS."""
    s = limpar_texto_legenda(texto)
    for padrao, sub in MAPA_PRONUNCIA:
        s = re.sub(padrao, sub, s)
    return re.sub(r"\s{2,}", " ", s).strip()


def auditar_roteiro(blocks_def: dict[str, list[dict]]) -> list[str]:
    """Retorna lista de violações encontradas no texto ou na pronúncia."""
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
    "b1_abertura": [
        {
            "id": "b1_1",
            "source": "html",
            "scene": "sc-abertura",
            "text": "Projetos de robótica de competição acumulam modelos 3D, códigos de controle e testes que se perdem rápido sem um ambiente único.",
            "tts": "Projetos de robótica de competição acumulam modelos três dê, códigos de controle e testes que se perdem rápido sem um ambiente único.",
        },
        {
            "id": "b1_2",
            "source": "real",
            "scene": "ato1_portal",
            "text": "O portal RoboStorm reúne o acervo de peças, documentação, códigos e uma arena digital para validar cada robô antes da pista real.",
            "tts": "O portal RoboStorm reúne o acervo de peças, documentação, códigos e uma arena digital para validar cada robô antes da pista real.",
        },
    ],
    "b2_codigo_lab": [
        {
            "id": "b2_1",
            "source": "real",
            "scene": "ato2_codigo_tabs",
            "text": "Ao abrir um robô, a equipe encontra o editor de código ao vivo, a visão comentada linha a linha e o esquema elétrico atualizado automaticamente.",
            "tts": "Ao abrir um robô, a equipe encontra o editor de código ao vivo, a visão comentada linha a linha e o esquema elétrico atualizado automaticamente.",
        },
        {
            "id": "b2_2",
            "source": "real",
            "scene": "ato2_codigo_xray",
            "text": "À direita, o raio-x interativo permite configurar tração, motores, bateria e arrastar sensores diretamente no chassi.",
            "tts": "À direita, o raio-xis interativo permite configurar tração, motores, bateria e arrastar sensores diretamente no chassi.",
        },
        {
            "id": "b2_3",
            "source": "real",
            "scene": "ato2_lab",
            "text": "Para quem está começando na lógica de programação, o modo laboratório permite montar regras visuais por sensor e testar na arena, sem inteligência artificial.",
            "tts": "Para quem está começando na lógica de programação, o modo laboratório permite montar regras visuais por sensor e testar na arena, sem inteligência artificial.",
        },
    ],
    "b3_pista_infinita": [
        {
            "id": "b3_1",
            "source": "real",
            "scene": "ato3_inf_linha",
            "text": "Na pista infinita em paisagem, o cenário é gerado por semente em sete modalidades, do segue-linha ao resgate, labirinto e slalom.",
            "tts": "Na pista infinita em paisagem, o cenário é gerado por semente em sete modalidades, do segue-linha ao resgate, labirinto e slalom.",
        },
        {
            "id": "b3_2",
            "source": "real",
            "scene": "ato3_inf_fim",
            "text": "A dificuldade cresce do nível um ao oito. Se o robô bater, sair da pista ou parar, o percurso encerra na hora e grava o recorde.",
            "tts": "A dificuldade cresce do nível um ao oito. Se o robô bater, sair da pista ou parar, o percurso encerra na hora e grava o recorde.",
        },
    ],
    "b4_area_ml": [
        {
            "id": "b4_1",
            "source": "real",
            "scene": "ato4_ml_cfg",
            "text": "Na aba de treino com inteligência artificial, o técnico escolhe o robô alvo e define o que a evolução altera: parâmetros, lógica, sensores ou tração.",
            "tts": "Na aba de treino com inteligência artificial, o técnico escolhe o robô alvo e define o que a evolução altera: parâmetros, lógica, sensores ou tração.",
        },
        {
            "id": "b4_2",
            "source": "real",
            "scene": "ato4_ml_rew",
            "text": "Também é possível calibrar recompensas e penalidades, ajustar enxame e mutação, e comparar ajuste de parâmetros contra lógica evolutiva completa.",
            "tts": "Também é possível calibrar recompensas e penalidades, ajustar enxame e mutação, e comparar ajuste de parâmetros contra lógica evolutiva completa.",
        },
    ],
    "b5_evolucao_duelo": [
        {
            "id": "b5_1",
            "source": "real",
            "scene": "ato5_base",
            "text": "Na prática, começamos com o código original da equipe, que ainda falha ou perde ritmo em trechos mais exigentes.",
            "tts": "Na prática, começamos com o código original da equipe, que ainda falha ou perde ritmo em trechos mais exigentes.",
        },
        {
            "id": "b5_2",
            "source": "real",
            "scene": "ato5_enxame",
            "text": "Com o enxame ativo, dezenas de candidatos correm juntos na pista infinita, a câmera segue o líder e a pontuação sobe a cada geração.",
            "tts": "Com o enxame ativo, dezenas de candidatos correm juntos na pista infinita, a câmera segue o líder e a pontuação sobe a cada geração.",
        },
        {
            "id": "b5_3",
            "source": "real",
            "scene": "ato5_duelo",
            "text": "Em seguida, aplicamos o campeão no segundo robô e colocamos o código original frente a frente com a versão evoluída em duelo ao vivo.",
            "tts": "Em seguida, aplicamos o campeão no segundo robô e colocamos o código original frente a frente com a versão evoluída em duelo ao vivo.",
        },
    ],
    "b6_estatisticas": [
        {
            "id": "b6_1",
            "source": "html",
            "scene": "sc-mapas",
            "text": "Nos sete mapas até o nível oito, a lógica evolutiva venceu em todos: de 65% no labirinto a mais de 750% nas curvas de 90 graus, zerando colisões no slalom.",
            "tts": "Nos sete mapas até o nível oito, a lógica evolutiva venceu em todos: de sessenta e cinco por cento no labirinto a mais de setecentos e cinquenta por cento nas curvas de noventa graus, zerando colisões no slalom.",
        },
        {
            "id": "b6_2",
            "source": "html",
            "scene": "sc-metodos",
            "text": "Ajustar só parâmetros rendeu 32% no segue-linha e estagnou no labirinto; já a lógica evolutiva passou de 108% em linha e chegou a 90,4% no labirinto.",
            "tts": "Ajustar só parâmetros rendeu trinta e dois por cento no segue-linha e estagnou no labirinto; já a lógica evolutiva passou de cento e oito por cento em linha e chegou a noventa vírgula quatro por cento no labirinto.",
        },
        {
            "id": "b6_3",
            "source": "html",
            "scene": "sc-parametros",
            "text": "Variando enxame e mutação, 24 robôs com mutação média ou alta entregaram o melhor equilíbrio entre pontuação e tempo de treino.",
            "tts": "Variando enxame e mutação, vinte e quatro robôs com mutação média ou alta entregaram o melhor equilíbrio entre pontuação e tempo de treino.",
        },
    ],
    "b7_vantagens_fim": [
        {
            "id": "b7_1",
            "source": "html",
            "scene": "sc-vantagens",
            "text": "Com o RoboStorm, a equipe reduz desgaste físico em bancada, compara hipóteses nas mesmas pistas e leva à competição um código validado por dados.",
            "tts": "Com o RoboStorm, a equipe reduz desgaste físico em bancada, compara hipóteses nas mesmas pistas e leva à competição um código validado por dados.",
        },
        {
            "id": "b7_2",
            "source": "html",
            "scene": "sc-fim",
            "text": "RoboStorm: do projeto em peças ao código evoluído, tudo em um só lugar.",
            "tts": "RoboStorm: do projeto em peças ao código evoluído, tudo em um só lugar.",
        },
    ],
}

FINAL_ORDER = [
    "b1_abertura",
    "b2_codigo_lab",
    "b3_pista_infinita",
    "b4_area_ml",
    "b5_evolucao_duelo",
    "b6_estatisticas",
    "b7_vantagens_fim",
]

if __name__ == "__main__":
    viol = auditar_roteiro(BLOCKS_DEF)
    assert not viol, f"Violações encontradas: {viol}"
    print(f"Roteiro auditado OK: {len(FINAL_ORDER)} blocos, {sum(len(v) for v in BLOCKS_DEF.values())} falas.")
