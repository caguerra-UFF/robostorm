# -*- coding: utf-8 -*-
"""Roteiro e pronúncia PT-BR da continuação do Curso RoboStorm V2 (RL GPU + Atualizações)."""
from __future__ import annotations

import re

MAPA_PRONUNCIA_V2 = [
    (r"\bRoboStorm\b", "Robô-Stórm"),
    (r"\bRoboCupJunior\b", "Robô-Câp Júnior"),
    (r"\bArduino Nano\b", "Arduíno Nâno"),
    (r"\bArduino UNO\b", "Arduíno Úno"),
    (r"\bArduino\b", "Arduíno"),
    (r"\bESP32\b", "é-ésse-pê trinta e dois"),
    (r"\bPPO\b", "pê-pê-ó"),
    (r"\bGPU\b", "gê-pê-u"),
    (r"\bRL\b", "érre-éle"),
    (r"\bC\+\+", "cê mais mais"),
    (r"\.ino\b", "ponto íno"),
    (r"\bR1\+R2\b", "érre um e érre dois"),
    (r"\bR1\b", "érre um"),
    (r"\bR2\b", "érre dois"),
    (r"\bJS\b", "djêi-ésse"),
    (r"\bJSON\b", "djeisson"),
    (r"\bOBR\b", "ó-bê-érre"),
    (r"\bIAs\b", "iás"),
    (r"\bIA\b", "iá"),
    (r"\bSlalom\b", "Eslálom"),
    (r"\bslalom\b", "eslálom"),
    (r"\berro\b", "êrro"),
    (r"\berros\b", "êrros"),
    (r"\b3D\b", "três dê"),
    (r"\bcm\b", "centímetros"),
    (r"\b0,003\b", "zero vírgula zero zero três"),
    (r"\b8\.192\b", "oito mil cento e noventa e dois"),
]

TERMOS_PROIBIDOS = [
    "especialista",
    "localhost",
    "127.0.0.1",
    "4173",
    "8795",
    "index.html",
    ".html",
    "uma ia",
    "as found",
]


def limpar_texto_legenda(texto: str) -> str:
    out = re.sub(r"\bespecialistas?\b", "técnico", texto, flags=re.IGNORECASE)
    return re.sub(r"\s{2,}", " ", out).strip()


def fonetico_v2(texto: str) -> str:
    s = limpar_texto_legenda(texto)
    for padrao, sub in MAPA_PRONUNCIA_V2:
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


FINAL_ORDER_V2 = [
    "m7_rl_gpu_intro",
    "m8_memoria_arquitetura",
    "m9_rl_tela_real",
    "m10_fluxo_mapas_otim",
    "m11_ficha_montagem",
    "m12_fechamento_v2",
]

BLOCKS_DEF_V2: dict[str, list[dict]] = {
    "m7_rl_gpu_intro": [
        {
            "id": "m7_1", "scene": "sc-m7-compare", "pause": 0.7,
            "text": "Além da evolução no navegador com dezenas de robôs, o RoboStorm ganhou um motor de Aprendizado por Reforço rodando direto na placa de vídeo.",
            "tts": "Além da evolução no navegador com dezenas de robôs, o RoboStorm ganhou um motor de Aprendizado por Reforço rodando direto na placa de vídeo.",
        },
        {
            "id": "m7_2", "scene": "sc-m7-ppo", "pause": 0.7,
            "text": "No método PPO, milhares de robôs virtuais percorrem pistas simultaneamente. A cada fração de segundo, os sensores entram em uma rede neural compacta, que decide a força de cada roda e ajusta seus pesos pelas recompensas.",
            "tts": "No método PPO, milhares de robôs virtuais percorrem pistas simultaneamente. A cada fração de segundo, os sensores entram em uma rede neural compacta, que decide a força de cada roda e ajusta seus pesos pelas recompensas.",
        },
        {
            "id": "m7_3", "scene": "sc-m7-speed", "pause": 0.9,
            "text": "Com 8.192 robôs em paralelo na placa de vídeo, o treino chega a mais de 340 mil passos por segundo, reduzindo treinos longos de dez para cerca de três minutos.",
            "tts": "Com 8.192 robôs em paralelo na placa de vídeo, o treino chega a mais de trezentos e quarenta mil passos por segundo, reduzindo treinos longos de dez para cerca de três minutos.",
        },
    ],
    "m8_memoria_arquitetura": [
        {
            "id": "m8_1", "scene": "sc-m8-mem", "pause": 0.7,
            "text": "Em corredores fechados e slalom, olhar apenas o instante atual não basta: o robô pode hesitar ou voltar na contramão. Ao incluir uma memória temporal com leituras recentes dos sensores, a superação saltou para cerca de 81% no labirinto e 91% no slalom.",
            "tts": "Em corredores fechados e slalom, olhar apenas o instante atual não basta: o robô pode hesitar ou voltar na contramão. Ao incluir uma memória temporal com leituras recentes dos sensores, a superação saltou para cerca de oitenta e um por cento no labirinto e noventa e um por cento no slalom.",
        },
        {
            "id": "m8_2", "scene": "sc-m8-arch", "pause": 0.9,
            "text": "E a rede continua enxuta. O modelo exportado sai em C++ puro, sem bibliotecas pesadas: uma rede de 20 por 12 neurônios roda no Arduino Nano com desempenho equivalente ao ESP32, com diferença máxima de 0,003 entre a rede treinada e o código final.",
            "tts": "E a rede continua enxuta. O modelo exportado sai em C++ puro, sem bibliotecas pesadas: uma rede de vinte por doze neurônios roda no Arduino Nano com desempenho equivalente ao ESP32, com diferença máxima de três milésimos entre a rede treinada e o código final.",
        },
    ],
    "m9_rl_tela_real": [
        {
            "id": "m9_1", "scene": "sc-m9-aba", "pause": 0.7,
            "text": "Na aba RL GPU do simulador, a equipe pode iniciar novos treinos ou carregar direto qualquer um dos 14 modelos pré-treinados — cobrindo linha com obstáculos, resgate, slalom, labirinto e mapa misto.",
            "tts": "Na aba RL GPU do simulador, a equipe pode iniciar novos treinos ou carregar direto qualquer um dos quatorze modelos pré-treinados, cobrindo linha com obstáculos, resgate, slalom, labirinto e mapa misto.",
        },
        {
            "id": "m9_2", "scene": "sc-m9-rede", "pause": 0.9,
            "text": "Ao aplicar o modelo no robô, a aba Rede do Raio-X mostra os neurônios e conexões pulsando em tempo real enquanto o robô lê a pista, desvia de blocos e acelera nas retas.",
            "tts": "Ao aplicar o modelo no robô, a aba Rede do Raio-X mostra os neurônios e conexões pulsando em tempo real enquanto o robô lê a pista, desvia de blocos e acelera nas retas.",
        },
    ],
    "m10_fluxo_mapas_otim": [
        {
            "id": "m10_1", "scene": "sc-m10-fluxo", "pause": 0.7,
            "text": "A navegação também foi simplificada com um fluxo guiado em três passos: primeiro o modo de trabalho, depois o mapa e, por fim, o robô ou código de partida.",
            "tts": "A navegação também foi simplificada com um fluxo guiado em três passos: primeiro o modo de trabalho, depois o mapa e, por fim, o robô ou código de partida.",
        },
        {
            "id": "m10_2", "scene": "sc-m10-misto", "pause": 0.7,
            "text": "Com o editor de mapas, a equipe desenha pistas próprias que entram direto no treino. Já o Mapa Misto combina linha, labirinto e cones em sequência variável, com calibração automática dos sensores na largada e duelo justo entre os dois robôs.",
            "tts": "Com o editor de mapas, a equipe desenha pistas próprias que entram direto no treino. Já o Mapa Misto combina linha, labirinto e cones em sequência variável, com calibração automática dos sensores na largada e duelo justo entre os dois robôs.",
        },
        {
            "id": "m10_3", "scene": "sc-m10-otim", "pause": 0.9,
            "text": "Na otimização evolutiva, o painel foi organizado em sete etapas claras, com critério de parada automática ao atingir o melhor resultado ou modo contínuo sem limite.",
            "tts": "Na otimização evolutiva, o painel foi organizado em sete etapas claras, com critério de parada automática ao atingir o melhor resultado ou modo contínuo sem limite.",
        },
    ],
    "m11_ficha_montagem": [
        {
            "id": "m11_1", "scene": "sc-m11-azul", "pause": 0.7,
            "text": "Para levar o robô da tela para a bancada sem erro de fiação, cada modelo ganhou uma ficha de montagem técnica. Basta clicar no ícone de chip para abrir a prancha única.",
            "tts": "Para levar o robô da tela para a bancada sem erro de fiação, cada modelo ganhou uma ficha de montagem técnica. Basta clicar no ícone de chip para abrir a prancha única.",
        },
        {
            "id": "m11_2", "scene": "sc-m11-branco", "pause": 0.7,
            "text": "Ela lê os pinos direto do código aberto, desenha as vistas de cima e de lado com medidas em centímetros, lista peças, avisos elétricos e passos de montagem — com opção de fundo azul quadriculado ou branco para impressão.",
            "tts": "Ela lê os pinos direto do código aberto, desenha as vistas de cima e de lado com medidas em centímetros, lista peças, avisos elétricos e passos de montagem, com opção de fundo azul quadriculado ou branco para impressão.",
        },
        {
            "id": "m11_3", "scene": "sc-m11-dinamica", "pause": 0.9,
            "text": "A ficha funciona tanto nos 14 pré-treinados quanto nos novos treinos RL — incluindo sumô e futebol — e também no robô que você estiver editando ou otimizando na hora.",
            "tts": "A ficha funciona tanto nos quatorze pré-treinados quanto nos novos treinos RL, incluindo sumô e futebol, e também no robô que você estiver editando ou otimizando na hora.",
        },
    ],
    "m12_fechamento_v2": [
        {
            "id": "m12_1", "scene": "sc-m12-timeline", "pause": 0.8,
            "text": "Para a equipe, o ganho vai do código à bancada: menos desgaste de peças, treinos reprodutíveis em minutos, código pronto para Arduino e ESP32 e a planta completa para montar o robô real.",
            "tts": "Para a equipe, o ganho vai do código à bancada: menos desgaste de peças, treinos reprodutíveis em minutos, código pronto para Arduino e ESP32 e a planta completa para montar o robô real.",
        },
        {
            "id": "m12_2", "scene": "sc-m12-outro", "pause": 2.2,
            "text": "RoboStorm: história, código, controle, aprendizado por reforço e engenharia reunidos do projeto à competição.",
            "tts": "RoboStorm: história, código, controle, aprendizado por reforço e engenharia reunidos do projeto à competição.",
        },
    ],
}
