# Arquitetura

```
Tela (React)  ->  contracts (tipos e portas)  <-  platform (chamadas ao Tauri)
                                                        |
                                               casca Tauri (src-tauri/src)
                                                        |
                                    cca-core (contratos, transporte, porta de execução)
                                                        |
                                        processo `cca` (macOS)  |  wsl.exe -> `cca` (Windows)

Assistente: casca -> `claude` -> MCP do app (mesmo executável, modo mcp) -> canal local -> casca -> cca-core
```

## Regras de dependência

| Regra                                                 | Quem impõe                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| A tela não importa `@tauri-apps/*`; só `src/platform` | Biome (`noRestrictedImports`)                                    |
| `cca-core` não depende do Tauri                       | o crate não tem a dependência                                    |
| Contratos iguais nas duas pontas                      | fixtures de `contracts/fixtures` lidas por Vitest e `cargo test` |

## Organização por funcionalidade

- Tela: `src/features/<nome>/` (componentes, estado, textos em `i18n.en.ts` e `i18n.pt-BR.ts`), `src/platform/<nome>.ts`, `src/ui/` para o que duas ou mais usam.
- Nativo: `src-tauri/core/src/<nome>/` (regra) e `src-tauri/src/features/<nome>.rs` (comandos).
- Arquivos de composição (`src-tauri/src/lib.rs`, `src/app/`, `src/i18n/`, `capabilities/`) são alterados só na integração.
