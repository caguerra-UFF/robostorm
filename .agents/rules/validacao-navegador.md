---
trigger: always_on
---

# Validar treinos e correções pela interface do RoboStorm

Aplicar o §1.5 de `docs/RELATORIO-MESTRE.md` a RL, Otimização, firmware e alterações que afetem corridas.

- Antes de aprovar, recomendar, substituir um modelo ou declarar uma correção concluída, usar o navegador pelo fluxo visível do usuário, a 1×, com renderização, ruído e relógio normais. Preservar a primeira tentativa e testar outras pistas, fáceis e difíceis.
- Gravar e revisar o trajeto. Registrar acertos, falhas, versão, placa, mapa, sementes disponíveis e evidências no §14. Comparar com a referência em condições equivalentes, separando os resultados por cenário.
- Métricas da GPU, ensaios acelerados e acerto no primeiro obstáculo não comprovam sucesso na corrida. Sem execução e revisão visual, registrar **pendente de validação no navegador** e manter o candidato fora dos padrões da galeria.
- Para cartões R1, consultar `scripts/rl_gpu/README.md` e usar `scripts/rl_gpu/valida_navegador.py`. Se o fluxo não estiver coberto, executar e registrar diretamente no navegador.
