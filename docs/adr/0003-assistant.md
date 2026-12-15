# ADR 0003: assistente com o Claude Code da máquina e servidor MCP do próprio app

Data: 2026-12-14. Situação: aceita.

## Decisão

- O app mantém um processo `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages`, isolado com `--tools ""`, `--strict-mcp-config`, `--setting-sources ""`, `--disable-slash-commands`, `--no-session-persistence` e `--permission-mode dontAsk`, numa pasta vazia do app. É o mesmo desenho do assistente do Vaultcut.
- O único servidor MCP é o do app: o mesmo executável, em modo `mcp`, ligado ao app aberto por um canal local restrito ao usuário (socket no macOS, named pipe no Windows). Cada ferramenta passa pela tabela de risco do app; o que muda algo abre um cartão antes de rodar.
- O login é o da conta ativa (o mesmo que o cca troca). O app não tem chave de API.
- No Windows, o `claude` roda no WSL e inicia o executável do app pela interoperação (`/mnt/.../app.exe mcp`).

## Descartado

Registrar o `cca mcp` direto: a troca dele não pede aprovação (é o desenho de emergência para agentes) e o app não teria como mostrar o cartão. `--permission-prompt-tool`: resolveria a aprovação, mas ainda precisaria de um servidor MCP do app e deixaria a decisão fora de quem executa. Falar com a API direto: exigiria chave.

## Referências

<https://code.claude.com/docs/en/cli-reference>

## Riscos e pontos não verificados

A interoperação do WSL pode estar desligada, e o caminho Windows inteiro não foi testado. A conversa consome o limite da conta ativa; com todas bloqueadas o assistente para. As opções de linha de comando mudam entre versões do Claude Code: o app confere o evento de início e falha com mensagem clara.
