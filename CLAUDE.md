# CCA Desktop

App Tauri 2 para macOS e Windows que mostra e controla as contas do Claude Code por meio do `cca`.

## Comandos

| Tarefa                        | Comando                                                 |
| ----------------------------- | ------------------------------------------------------- |
| Instalar dependências e hooks | `pnpm install`                                          |
| Rodar                         | `pnpm tauri dev`                                        |
| Verificar tudo                | `pnpm check`                                            |
| Formatar                      | `pnpm format`                                           |
| Testes da tela / um arquivo   | `pnpm test` / `pnpm vitest run tests/contracts.test.ts` |
| Testes nativos                | `pnpm rust:test`                                        |
| Instalador                    | `pnpm tauri build`                                      |

## Arquitetura

`src/` (tela) fala com `src/contracts` (tipos e portas). Só `src/platform/` importa `@tauri-apps/*` (o Biome barra o resto). No lado nativo, `src-tauri/core` não depende do Tauri (o compilador garante); `src-tauri/src` é a casca. Detalhe em `docs/architecture.md`, decisões em `docs/adr/`.

## Convenções

- Identificadores, arquivos e valores internos em inglês; comentários e documentos em português; commits em inglês (Conventional Commits).
- Texto de tela em `src/i18n`, sempre em inglês e pt-BR, em linguagem de produto: nada de nome de arquivo interno, comando, token ou versão de ferramenta.
- Testes em Given-When-Then, um por critério de aceite de `docs/specs/cca-desktop.md`.
- Mudou um contrato: altere TypeScript, Rust e fixtures no mesmo commit.

## Segurança

- Nunca mexa no login real: nada de `cca swap`, `cca auto --apply`, `--live`, Keychain ou pastas do Claude Code. Testes usam `CCA_HOME` e `CCA_USER_HOME` temporários e dados fictícios.
- Nenhum dado pessoal, e-mail real, nome de empresa ou caminho de máquina no repositório.
- Nada que dependa de quantas contas existem, de quais classes ou planos.
- O app nunca pede nem guarda senha ou token.
- Sem `--no-verify`, sem teste relaxado, sem mock no lugar do comportamento.
