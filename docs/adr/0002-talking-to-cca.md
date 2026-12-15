# ADR 0002: o app chama o `cca` instalado, como processo, e lê JSON

Data: 2026-12-14. Situação: aceita.

## Contexto

O `cca` é quem sabe guardar login, trocar e medir. Ele roda no macOS e no Linux do WSL2; no Windows nativo, não.

## Decisão

- O app executa o `cca` da pessoa, um argumento por item, com prazo e cancelamento, e lê só saída JSON versionada. Texto para pessoas nunca é interpretado.
- macOS: o executável é localizado no `PATH` e nos lugares comuns (um app aberto pelo sistema não herda o `PATH` do terminal) e pode ser escolhido nas configurações. O `claude` e o Node precisam estar no `PATH` passado ao processo.
- Windows: `wsl.exe [--distribution <nome>] --exec bash -lc 'exec cca "$@"' cca <argumentos>`. O shell de login monta o `PATH`; os argumentos não passam por interpretação. A Microsoft documenta rodar comandos Linux por `wsl` (<https://learn.microsoft.com/en-us/windows/wsl/filesystems>); a opção `--exec` não foi conferida na documentação nem numa máquina Windows.
- O app não lê nem grava arquivos do `cca` ou do Claude Code. O que faltar vira comando no `cca` (docs/contract-cca.md).

## Descartado

Embutir o cca como sidecar ou biblioteca: duplicaria a versão instalada (os agendamentos usam a da pessoa), não serviria ao WSL e exigiria levar o Node junto. Ler os arquivos `~/.claude-accounts` direto: acopla a um formato interno.

## Consequências

O app depende de uma versão mínima do cca e precisa perguntar o que ela oferece. No Windows a máquina virtual do WSL pode desligar quando ninguém a usa; o app avisa quando o agendamento parou. Nada do caminho WSL foi testado numa máquina Windows.
