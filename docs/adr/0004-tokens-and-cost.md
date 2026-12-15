# ADR 0004: tokens somados pelo cca, custo calculado pelo app

Data: 2026-12-14. Situação: aceita.

## Contexto

Os registros de sessão do Claude Code (`~/.claude/projects/**/*.jsonl`) trazem os tokens de cada resposta, mas quase nunca a conta. O histórico pode ter vários gigabytes e, no Windows, fica dentro do WSL.

## Decisão

- A leitura e a soma ficam no `cca` (comando novo), que roda ao lado dos arquivos, conhece as trocas e guarda totais diários.
- O app recebe tokens por dia, conta e modelo e aplica uma tabela de preços que é dado versionado, atualizável e sobreponível.

## Descartado

Ler no app: no Windows atravessaria a fronteira do WSL, e o app passaria a depender de arquivos internos. Usar o `totalCostUSD` que o Claude Code grava por sessão: é acumulado da sessão, que pode ter passado por várias contas.

## Consequências

A tela de consumo depende de uma versão nova do cca. A precisão e seus limites estão em docs/contract-cca.md.
