# ADR 0001: Tauri 2 com tela em React e TypeScript

Data: 2026-12-14. Situação: aceita.

## Contexto

Um só código para macOS e Windows, com ícone na barra ou bandeja, início automático, notificações, janela bonita e um processo longo (o assistente). O app é uma casca sobre o `cca`, que roda fora dele.

## Opções

| Opção                        | Ganha                                                                                                                                                 | Custa                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tauri 2                      | instalador pequeno (a base deste repositório gerou um `.app` de 8,75 MiB), usa o WebView do sistema, bandeja no núcleo, permissões negadas por padrão | parte nativa em Rust; WebViews diferentes (WKWebView e WebView2) pedem teste nas duas                                |
| Electron                     | mesmo navegador nas duas, tudo em TypeScript, poderia importar o cca como biblioteca                                                                  | leva Chromium e Node junto (tamanho e memória bem maiores); importar o cca não vale no Windows, onde ele roda no WSL |
| Flutter                      | desenho próprio idêntico nas duas                                                                                                                     | bandeja só por pacote de terceiros; segunda linguagem (Dart) sem ganho para este caso                                |
| Wails                        | Go na parte nativa, leve                                                                                                                              | o repositório mostra v2 e v3; a bandeja na v2 não foi confirmada; ecossistema menor                                  |
| Swift + outro app no Windows | o melhor acabamento no macOS                                                                                                                          | duas bases, o que o pedido quer evitar                                                                               |

## Decisão

Tauri 2 (linha estável 2.x; a 3.x está em alfa), React 19, TypeScript e Vite. Sem plugin de shell: os processos são lançados pelo Rust, então a tela não tem permissão de executar nada.

## Conferido na documentação oficial (14/12/2026)

- Bandeja: recurso `tray-icon` do núcleo; no Linux os eventos de clique não são emitidos. <https://v2.tauri.app/learn/system-tray/>
- Painel junto do ícone: plugin `positioner` com `tray-icon`. <https://v2.tauri.app/plugin/positioner/>
- Início automático: plugin `autostart` (LaunchAgent no macOS), Rust 1.94+. <https://v2.tauri.app/plugin/autostart/>
- Notificações: plugin `notification`; no Windows só funciona como deve no app instalado; botões de ação só no celular. <https://v2.tauri.app/plugin/notification/>
- Sidecar: possível, um binário por plataforma. Não usamos (ADR 0002). <https://v2.tauri.app/develop/sidecar/>
- Assinatura no macOS: ad-hoc funciona para uso próprio, mas o sistema pede liberação; notarizar exige conta paga da Apple (US$ 99 por ano). <https://v2.tauri.app/distribute/sign/macos/>
- Assinatura no Windows: sem certificado há aviso do SmartScreen em download, e o Smart App Control bloqueia. <https://v2.tauri.app/distribute/sign/windows/>
- Instalador do Windows: NSIS e MSI na própria CI Windows; MSI só no Windows; compilar de outro sistema é pouco testado. <https://v2.tauri.app/distribute/windows-installer/>
- CI: matriz com `macos-latest` e `windows-latest`. <https://v2.tauri.app/distribute/pipelines/github/>

Sobre Electron, Flutter e Wails: <https://www.electronjs.org/docs/latest/api/tray>, <https://docs.flutter.dev/platform-integration/desktop>, <https://github.com/wailsapp/wails>.

## Consequências

Regra de negócio fica em TypeScript e no cca; o Rust cuida de processo, ícone e assistente. Há duas línguas com os mesmos contratos, conferidas por fixtures comuns. Trocar de casca depois custa o lado nativo; a tela se aproveita.
