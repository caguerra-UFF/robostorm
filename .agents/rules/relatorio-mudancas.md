---
trigger: always_on
---

# Regra permanente: toda mudança alimenta o RELATÓRIO MESTRE (projeto RoboStorm / `h:\SITEROBOSTORM`)

**Fonte única de verdade:** `docs/RELATORIO-MESTRE.md` + planilhas `docs/metricas/mudancas.csv` (resumo por mudança) e
`docs/metricas/experimentos-rl-gpu.csv` (um treino por linha). **Não criar outros relatórios.** A regra completa está no §1.1 do mestre.

Resumo (aplica-se a código, treino RL/Otimização, simulador, site, interface, texto, hardware, dados e documentação):
1. Na **mesma sessão**: entrada no §14 do mestre + linha(s) em `mudancas.csv`; cada treino também em `experimentos-rl-gpu.csv`.
2. Sempre **dia e hora** (fuso -03:00; hora = fim do lote pelo arquivo de log) e a linha do tempo do §3.
3. Conteúdo: arquivos, configuração (modo, passos, rede, robôs, semente), métrica e como foi medida, **antes → depois (Δ pp e Δ %)**, FPS,
   se está confundida com outra mudança, **régua** (antiga/honesta, §1.3), decisão e verificação.
4. **Mesma semente e mesma base** ao comparar; se a avaliação mudar, **reavaliar os checkpoints antigos**.
5. Perdas, custos, neutros e descartados entram com o mesmo peso. Selos: [M] medido · [P] captura · [C] calculado · [—] não medido (nunca estimar).
6. Antes de sobrescrever `history.json`/`output/rl/...`, copiar para `output/rl/historico/AAAA-MM-DD_*`.
7. Nunca facilitar o mapa/obstáculos/corredores/adversário/punições de colisão (se ficar mais difícil: "reinício de baseline").
8. Commit só quando o usuário pedir. Ao encerrar, citar na resposta a entrada do §14 acrescentada.
