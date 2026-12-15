# CCA Desktop

App de computador para o [`cca`](https://github.com/alexandrehpiva/claude-code-account-switcher) (Claude Code Account Switcher). Mostra o uso de todas as suas contas do Claude Code, qual está em uso, e deixa cadastrar, trocar e configurar contas sem abrir o terminal. Para macOS e Windows (no Windows, com o `cca` dentro do WSL2).

## O que faz

- **Contas:** painel com todas as contas, o uso da janela de 5 horas e da semana, quanto ainda dá para gastar em cada uma e qual está ativa.
- **Trocar e cadastrar:** troca a conta ativa com um clique (e desfaz), cadastra conta nova entrando pelo navegador, renomeia, refaz o login e remove.
- **Troca automática:** liga e ajusta a troca automática do `cca`, com modos, prioridade de uma conta e o histórico das decisões.
- **Consumo:** tokens e custo equivalente a preço de tabela, por dia, por conta e por modelo, com filtro por contas e preços editáveis.
- **Histórico e saúde:** trocas, bloqueios e alarmes, e o estado do agendamento e do vigia.
- **Ícone na barra de menus ou bandeja**, início automático, avisos e tema claro e escuro, em português e inglês.
- **Assistente (opcional):** conversa que controla o `cca` pelo Claude Code da sua máquina, com cartão de aprovação para tudo que muda algo.

O app nunca pede nem guarda senha ou token: todo login acontece no seu navegador, feito por você. Quem guarda os logins e troca as contas é o `cca`.

## Requisitos

- O [`cca`](https://github.com/alexandrehpiva/claude-code-account-switcher) instalado (use a versão mais recente: com uma mais antiga o app mostra qual atualização falta e mantém as funções de leitura que der). No Windows, instalado dentro do WSL2.
- O [Claude Code](https://code.claude.com/docs) instalado e com login em pelo menos uma conta.
- macOS 13 ou mais novo, ou Windows 10/11 com WSL2.

## Rodar e compilar

Para desenvolver ou compilar você precisa de:

- Node.js 24 ou mais novo e pnpm 11
- Rust 1.95 ou mais novo, com `clippy` e `rustfmt`
- macOS: Command Line Tools da Apple. Windows: Microsoft C++ Build Tools e WebView2
- `gitleaks` (usado antes de cada commit)

```sh
pnpm install          # instala as dependências e os hooks do git
pnpm tauri dev        # abre o app em desenvolvimento
pnpm check            # tudo o que a CI verifica, menos o instalador
pnpm tauri build      # gera o instalador da plataforma atual
```

No macOS, se o build falhar no passo do `xattr`, há outro `xattr` antes do da Apple no PATH; rode `PATH="/usr/bin:$PATH" pnpm tauri build`.

Os instaladores não são assinados: na primeira abertura o macOS ou o Windows avisa que o programa é de um desenvolvedor desconhecido, e é preciso liberá-lo nas configurações do sistema.

## Estrutura

| Pasta                 | Conteúdo                                                                            |
| --------------------- | ----------------------------------------------------------------------------------- |
| `src/`                | tela (React + TypeScript); `contracts/` são os tipos combinados com a camada nativa |
| `src-tauri/`          | casca do app (janela, ícone, comandos); `core/` é a conversa com o `cca`, sem Tauri |
| `contracts/fixtures/` | exemplos fictícios lidos pelos testes das duas pontas                               |
| `tests/`              | testes da parte em TypeScript                                                       |
| `pricing/`            | tabela de preços usada no custo, atualizada por uma rotina semanal                  |
| `docs/`               | arquitetura, decisões, especificação e contrato com o `cca`                         |

## Contribuir

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Em resumo: commits em inglês, no padrão Conventional Commits, e `pnpm check` verde antes de abrir o pull request.

## Documentos

- [Especificação](docs/specs/cca-desktop.md)
- [Arquitetura](docs/architecture.md) e [decisões](docs/adr/)
- [Contrato com o cca](docs/contract-cca.md)

## Licença

[MIT](LICENSE)
