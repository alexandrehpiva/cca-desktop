# Contribuir

## Antes de começar

1. Instale as ferramentas listadas no [README](README.md) e rode `pnpm install` (instala também os hooks do git).
2. `pnpm check` roda tudo o que a CI roda (lint, texto, tipos, testes, build e as verificações do Rust). Ele precisa passar antes de cada pull request.

## Convenções

- Identificadores, arquivos e valores internos em inglês; comentários e documentos em português.
- Commits em inglês, no padrão Conventional Commits, em uma linha.
- Texto de tela em `src/i18n` e nos catálogos de cada funcionalidade, sempre em português (pt-BR) e inglês, em linguagem de produto: nada de nome de arquivo interno, comando, token ou versão de ferramenta. O teste `tests/copy-audit.test.ts` confere.
- Testes no formato Given-When-Then, um por critério de aceite de [docs/specs/cca-desktop.md](docs/specs/cca-desktop.md).
- Mudou um contrato com o `cca`: altere TypeScript, Rust e fixtures no mesmo commit.

## Segurança

- Nunca mexa no login real em testes: nada de `cca swap`, `cca auto --apply`, `--live`, Keychain ou pastas do Claude Code. Os testes usam `CCA_HOME` e `CCA_USER_HOME` temporários e dados fictícios.
- Nenhum dado pessoal, e-mail real, nome de empresa ou caminho de máquina no repositório.
- O app nunca pede nem guarda senha ou token.
- Sem `--no-verify` e sem teste relaxado.
