# Spec: app de computador para o cca

Status: em evolução.

## Exigências

| #   | Exigência                                                                                 |
| --- | ----------------------------------------------------------------------------------------- |
| E1  | Painel com o status de todas as contas, o percentual de uso de cada uma e qual está ativa |
| E2  | Cadastrar e configurar contas sem terminal, sem os erros do caminho atual                 |
| E3  | Ícone na barra de menus (ou bandeja) e início automático                                  |
| E4  | Trocar de conta pelo app                                                                  |
| E5  | Configurações do cca pelo app                                                             |
| E6  | Contagem de tokens e estimativa de custo por conta                                        |
| E7  | Outras informações úteis sobre as contas                                                  |
| E8  | Chat com um assistente que controla o cca por MCP, usando o Claude Code da máquina        |
| E9  | Interface com interação segura: ações sensíveis só com a confirmação da pessoa            |
| E10 | Um só app, bonito, instalável em macOS e Windows                                          |

## Para quem e até onde

Quem usa: qualquer pessoa que tenha o Claude Code e uma ou mais contas, e hoje precise abrir o terminal para saber quanto resta, qual conta está em uso e para trocar.

Objetivo: ver e controlar as contas num clique, sem decorar comandos.

Alcance: quantas contas existirem, de qualquer classe e plano; um computador por instalação; macOS 13 ou mais novo e Windows 10/11 com WSL2; interface em português e inglês. Contas, pastas e planos são dados de cada pessoa, nunca regra do produto.

Ao final, a pessoa abre o ícone, vê todas as contas e qual está ativa, troca, cadastra uma conta nova entrando pelo navegador, ajusta a troca automática, vê o consumo e conversa com um assistente que faz o mesmo pedindo aprovação.

## Critérios de aceite

### Painel e ícone

- AC-01 (E1): Dado um computador com N contas cadastradas (N maior ou igual a 1), quando o painel abre, então todas aparecem com nome, classe, percentual da janela de 5 horas, percentual da semana e horário em que cada janela renova, e a ativa é identificada por texto e marca visual, não só por cor.
- AC-02 (E1): Dado que uma conta não tem medida, está bloqueada, sem login ou logada em outra identidade, quando o painel abre, então o estado aparece com o que a pessoa pode fazer, e nenhum número é inventado.
- AC-03 (E1): Dado um painel aberto, quando a medida tem mais de 5 minutos, então a idade dela aparece; quando a pessoa pede "medir agora", então os números são medidos de novo e a tela mostra o andamento sem travar.
- AC-04 (E3): Dado o app aberto, quando a pessoa clica no ícone da barra ou bandeja, então abre um painel compacto com a conta ativa, o uso de todas e o acesso à janela completa; o menu do ícone permite abrir e sair.
- AC-05 (E3): Dado que a pessoa ligou "abrir ao iniciar o computador", quando ela entra na sessão, então o app sobe só no ícone, e desligar a opção remove o registro. Uma segunda abertura traz a primeira à frente.
- AC-06 (E3): Dado que a janela foi fechada, quando a pessoa olha a barra, então o ícone continua lá e o app segue ativo até "Sair".

- AC-32 (E1, E7): Dado o painel com contas, quando a pessoa o abre, então uma tabela de uso total mostra por conta o usado e o livre (100 menos o usado) nas janelas de 5 horas e da semana, e a sobra da conta, com o total (média das sobras). A sobra da conta é o quanto ainda dá para gastar nela antes de a troca automática sair dela: o app mostra o número que o próprio cca calcula para guiar a troca (a janela que acaba primeiro, com a janela de 5 horas que renova logo contada como renovada), nunca uma média dos dois livres; uma conta com a semana a 99% e a janela de 5 horas a 0% mostra cerca de 1%, e nada sobra (0%) se alguma janela esgotou. Conta sem medida mostra o estado, não entra na média e a tela diz quantas contas entraram. Com um cca que ainda não informa esse número, a sobra é o menor dos dois livres e a tela avisa, de forma discreta, que é uma estimativa. O texto explicativo diz em palavras simples o que a sobra significa e como o total é feito.

### Contas

- AC-07 (E2): Dado um computador sem contas, quando a pessoa abre o app, então um assistente de primeiro uso confere o cca e o Claude Code, explica o que falta e oferece guardar a conta que já está logada.
- AC-08 (E2): Dado o formulário de nova conta, quando a pessoa informa um nome e uma classe e confirma, então o navegador abre para o login, o app mostra cada etapa (incluindo o segundo login, o de medição, quando necessário), aceita o código de confirmação se o Claude Code pedir, e ao fim a conta aparece medida no painel. O app nunca pede senha nem token.
- AC-09 (E2): Dado um cadastro em andamento, quando a pessoa cancela, o navegador é fechado sem concluir ou o login falha, então nada fica guardado pela metade e a tela diz o que aconteceu e como tentar de novo.
- AC-10 (E2): Dado um login que caiu na conta errada ou numa conta já cadastrada, quando o cadastro termina, então o app avisa que é a mesma conta real e não cria duplicata.
- AC-11 (E2): Dada uma conta cadastrada, quando a pessoa muda o nome ou a classe, refaz o login ou a remove, então o painel reflete a mudança; remover pede confirmação e não é permitido para a conta ativa.

### Troca

- AC-12 (E4): Dada uma conta com folga, quando a pessoa escolhe "usar esta conta" e confirma, então a conta ativa muda, o painel mostra a nova e há um botão "desfazer".
- AC-13 (E4): Dado que o cca recusa a troca (escrita recente no login, pausa do vigia, conta sem folga, política de pasta), quando a pessoa tenta, então o motivo aparece em linguagem simples, nada muda, e há como tentar de novo.

### Configurações e informações

- AC-14 (E5): Dado o app, quando a pessoa abre Configurações, então vê e altera a troca automática (ligar, limite, gastar o que vai expirar, o que fazer com sessões paradas), o agendamento, o vigia e a política de pastas; ligar troca sem a presença da pessoa pede confirmação própria e diz o que passa a acontecer.
- AC-15 (E5): Dado um valor fora do permitido, quando a pessoa salva, então o app aponta o campo e o arquivo do cca não muda.
- AC-16 (E7): Dado que houve trocas, bloqueios ou alarmes, quando a pessoa abre o Histórico, então vê data, de qual conta para qual, motivo e quem pediu; e a tela de saúde mostra se o agendamento, o vigia e o roteador estão funcionando.
- AC-17 (E7): Dado que a conta ativa trocou, todas estão bloqueadas ou uma voltou, quando isso acontece com o app no ícone, então há uma notificação do sistema, que pode ser desligada, sem repetir o mesmo aviso e sem duplicar os avisos que o próprio cca já envia.

### Tokens e custo

- AC-18 (E6): Dado o histórico de sessões do computador, quando a pessoa abre Consumo, então vê tokens por conta, por modelo e por dia, separando entrada, saída, escrita e leitura de cache, cada resposta contada uma só vez.
- AC-19 (E6): Dado um período, quando o custo é mostrado, então aparece como "equivalente a preço de tabela da API", com a data da tabela, o aviso de que assinatura não é cobrada por token e de que o número cobre só este computador.
- AC-20 (E6): Dado consumo que não dá para atribuir a uma conta, ou modelo sem preço, quando o total é mostrado, então essa parte aparece separada como "sem conta" ou "sem preço", nunca repartida por palpite.
- AC-21 (E6): Dado que o Claude Code apaga o histórico antigo, quando a pessoa consulta um período passado já lido, então os totais diários continuam lá.
- AC-22 (E6, dado que envelhece): Dado a tabela de preços, quando ela tem mais de 45 dias ou falta um modelo em uso, então o app avisa; a tabela é atualizada por uma rotina agendada, com versão, verificação de formato e limites, volta para a anterior se falhar, e a pessoa pode sobrepor um preço.

### Assistente

- AC-23 (E8): Dado o Claude Code instalado e logado, quando a pessoa abre o assistente pela primeira vez, então o app diz o que será enviado à Anthropic e que a conversa gasta o limite da conta ativa, e só começa depois do aceite.
- AC-24 (E8): Dada uma pergunta sobre as contas, quando o assistente responde, então usa as ferramentas MCP do app e a resposta chega em partes; o histórico e o botão "parar" funcionam.
- AC-25 (E8, E9): Dado um pedido que muda algo (trocar, desfazer, remover, mudar ajuste, iniciar cadastro), quando o assistente o faz, então um cartão montado pelo app mostra a ação e os argumentos, e nada acontece sem aprovação; a recusa volta ao assistente como recusa.
- AC-26 (E8, E9): Dado o processo do assistente, quando roda, então não tem ferramentas de terminal ou de arquivo, não carrega hooks, skills, servidores MCP nem instruções da pessoa, roda numa pasta vazia e nunca recebe segredo nem e-mail completo.
- AC-27 (E8): Dado que o Claude Code não está instalado, sem login ou no limite, quando a pessoa abre o assistente, então o motivo aparece com o próximo passo, e o resto do app funciona.

### Segurança, plataformas e acabamento

- AC-28 (E9): Dado qualquer fluxo, quando se inspecionam tela, registros e argumentos de processo, então não há senha, token nem e-mail completo.
- AC-29 (E10): Dado o mesmo código, quando é compilado no macOS e no Windows, então sai um instalador para cada; no Windows o app acha o cca dentro do WSL, deixa escolher a distribuição e, se o WSL ou o cca faltarem, explica o que instalar.
- AC-30 (E10): Dado o sistema em tema claro ou escuro e em português ou inglês, quando o app abre, então segue o tema e a língua, com navegação por teclado, contraste AA e tamanho mínimo de janela utilizável.
- AC-31 (E2, E10): Dado um cca mais antigo do que o app precisa, quando o app abre, então diz qual atualização falta, mantém as funções de leitura que der e não tenta adivinhar o formato.
- AC-33 (E10): Dado qualquer tela do menu (Contas, Consumo, Histórico, Configurações), quando o conteúdo é maior que a janela, então só a área de conteúdo rola na vertical até o fim, com a barra lateral e o cabeçalho fixos.
- AC-34 (E1, E10): Dado o painel de contas em qualquer largura de janela, quando os cartões aparecem, então há no máximo 2 por linha (1 só em área estreita), os cartões da mesma linha têm a mesma altura mesmo sem o botão "Usar esta conta", os dois anéis (5 horas e Semana) ficam lado a lado e o pé do cartão (Usar esta conta e Gerenciar) fica numa só linha.
- AC-35 (E3, E10): Dado o painel compacto da bandeja, quando ele abre, então a janela é sem moldura e sem fundo, com o canto arredondado (14 px, como os popovers do sistema) e a sombra do sistema; no macOS isso exige a API privada de janela transparente, ligada na configuração e na dependência.
- AC-36 (E3, E10): Dado o painel compacto, quando o número de contas, a fonte ou o zoom mudam, então a janela cresce ou encolhe até o conteúdo caber, sem rolagem, e só para na área útil do monitor onde está (sem a barra de menus e o Dock ou a barra de tarefas, com uma folga de 8 px); só então o corpo rola, com o cabeçalho e o rodapé fixos, e a janela volta para dentro da tela se o crescimento a empurraria para fora.
- AC-37 (E3, E1): Dado o painel compacto, quando uma conta não está em uso e tem folga (ou ainda não foi medida), então a linha dela tem o botão "Usar" ao lado dos números de 5 horas e Semana; ele faz a mesma troca do botão "Usar esta conta" da tela Contas, pelo mesmo caminho (janela de confirmação, aviso de andamento, resultado, erro e "Desfazer"), sem segundo caminho, e some nas contas em uso, bloqueadas ou sem login.

### Troca automática, prioridade e modos

- AC-38 (E1, E7): Dado a tela Contas com um cca que explica a troca, quando ela abre, então o painel "Troca automática" mostra ligada ou desligada, o modo, a decisão agora com o motivo em linguagem comum e a conta escolhida, a última troca com motivo e origem, a próxima avaliação, a última medição, o estado da trava, a linha da prioridade, o estado da semana que está para expirar, o ranking com o porquê de cada outra conta ter ficado de fora e o histórico de decisões; sem número onde falta medida.
- AC-39 (E2): Dado um cca sem a função `auto-explain`, quando a tela Contas abre, então o painel é trocado pelo aviso "atualize o cca" e o resto da tela não muda; há estados de carregando e de erro.
- AC-40 (E1): Dado o Histórico, quando uma troca tem código de motivo, então o motivo aparece em linguagem comum; sem código, aparece a origem.
- AC-41 (E5): Dado Configurações, quando a troca automática é aberta, então os campos estão agrupados por pergunta (quando sair, para onde ir, como ler o ritmo, minha escolha manual), cada um com ajuda, o padrão e "restaurar o padrão".
- AC-42 (E5): Dado "Aproveitar a semana que está para expirar", quando a tela abre, então é um interruptor ligado por padrão; ligado habilita o campo de horas (passo 5, mínimo 5, sem máximo, padrão 15, com "equivale a X% da semana" e só nota informativa acima de 30 h); desligado desabilita o campo, guarda o valor e descreve o efeito em palavras; o campo "perto da renovação" é independente do interruptor e tem as mesmas regras.
- AC-43 (E5): Dado o seletor de modo, quando é aberto, então oferece Padrão, Aproveitar ao máximo, Cauteloso, Balancear e Só avisar, mostra "Personalizado" quando os valores não casam com nenhum, e escolher um modo não muda o interruptor nem as janelas da semana. O texto do Padrão explica como ele funciona, com o limite e o intervalo mínimo que valem no momento.
- AC-44 (E5): Dado o modo Balancear, quando é escolhido, então mostra os três campos (diferença 25, piso 15, peso da semana 1,5) com ajuda e uma nota que diz, em linguagem comum, o que acontece com a conta cuja semana está para renovar com o interruptor ligado e desligado.
- AC-45 (E5): Dado "Ver o efeito com estes valores", quando é acionado, então roda a simulação com os valores do formulário antes de salvar e mostra a decisão em linguagem comum, sem salvar nada.
- AC-46 (E5): Dado um valor fora do permitido, quando se tenta salvar, então o campo é apontado e o arquivo do cca não muda (vale o AC-15).
- AC-47 (E1): Dado o cartão de conta, quando "Priorizar..." é acionado, então abre um diálogo com horas e minutos (00:15 a 72:00, padrão 05:00, atalhos 5 h, 10 h, 24 h) e a hora do fim; fica desabilitado com "ligue a troca automática" quando ela está desligada.
- AC-48 (E1, E9): Dado a ativação da prioridade, quando é confirmada, então pede o botão de confirmação com o texto do que vai acontecer (os 4 pontos, com a opção "parar ao chegar a 99% para reduzir o risco de derrubar sessões em andamento", cuja explicação só promete a retomada da sessão na conta seguinte quando o cca está configurado para retomar as sessões paradas); uma segunda prioridade pede para substituir a primeira.
- AC-49 (E1): Dado uma prioridade ativa, quando a tela Contas abre, então um aviso mostra o estado (Mantendo, Em outra conta, Aguardando) com contagem regressiva, janela e semana, o que acontece se a janela de 5 h encher, e os botões Estender +1 h e Encerrar (sem confirmação); tom de alerta a 15 min ou menos; o cartão da conta priorizada leva uma marca.
- AC-50 (E1, E9): Dado uma prioridade em andamento, quando "Usar esta conta" é acionado em outra conta, então a confirmação diz "Isto encerra a prioridade da Conta X (restam hh:mm)".
- AC-51 (E3): Dado o painel compacto, quando abre, então mostra a linha de estado da troca automática e, com prioridade, a marca da conta e a contagem regressiva, sem quebrar o AC-35 nem o AC-36.
- AC-52 (E5, E1): Dado Configurações e Gerenciar, quando abertos, então "Respeitar minha troca manual" (interruptor, minutos, padrão 30), "Só avisar" e a autonomia mínima são configuráveis com ajuda, e "Usar esta conta nas trocas automáticas" é um interruptor por conta em Gerenciar, ligado por padrão, com a marca "Fora das trocas automáticas" no cartão quando desligado.
- AC-53 (E2): Dado um cca sem as funções `priority`, `auto-modes` ou `week-expiry`, quando as telas abrem, então o botão ou campo correspondente não aparece e só há o aviso "atualize o cca".
- AC-54 (E3, E10): Dado o ícone da bandeja no macOS, quando a barra de menus o mostra, então é monocromático (template), com tela de 22 pt (44 px em @2x), desenho de traço fino de cerca de 14 pt de altura com margem em volta, no mesmo peso visual dos demais ícones da barra; no Windows continua 16 px (32 px em @2x).
- AC-55 (E5, E1): Dado um cca em que a troca automática vem ligada quando não há arquivo de configuração, quando as Configurações e o painel "Troca automática" abrem, então o interruptor aparece ligado com "Padrão: ligado", e um aviso em palavras do app diz que ela vem ligada, que o cca troca de conta sozinho quando a conta em uso chega perto do limite e como desligar; o aviso pode ser dispensado e, dispensado, não volta; desligar usa o caminho de sempre, sem confirmação extra.
- AC-56 (E5, E9, E2): Dado um cca que oferece a configuração dos avisos, quando as Configurações abrem, então a seção "Para onde vão os avisos" mostra o canal (Automático, WhatsApp, Sistema, Nenhum) com a explicação de cada um, por onde um aviso sairia agora e por que os outros não servem, um interruptor por tipo de aviso (troca feita, troca recusada ou que falhou, vigia pausou, alarme), o tempo da janela de pergunta (de 5 a 600 segundos) e o programa próprio (programa e argumentos, usado só no canal Automático, salvo com a confirmação por botão que mostra o programa e cada argumento, removido sem confirmação, com o motivo da recusa dito no campo), e o botão "Enviar aviso de teste" diz por qual canal foi entregue ou por que não foi; as notificações do sistema do próprio app ficam numa seção à parte; com um cca sem essa função a seção não aparece e há só o aviso "atualize o cca".
- AC-57 (E5, E1): Dado a tela Contas com a troca automática disponível, quando ela abre, então o cartão "Troca automática" aparece logo abaixo de "Uso total das contas" e antes de "Início", e o "Histórico de decisões" dentro dele vem recolhido, aberto só quando a pessoa clica.
- AC-58 (E1, E5, E7): Dado qualquer tela, diálogo, ajuda, aviso, erro ou estado vazio, quando a pessoa o lê, então o texto é de produto: não cita arquivo, nome de ajuste ou de campo do cca, jargão interno (queima, colheita, slot, rotina, runway), versão, nem história de desenvolvimento ("de hoje", "sem mudança", "novo padrão"); frases em inglês que o cca devolve (motivo de uma troca, recusa sem frase própria, descrição de um ajuste que o app não explica) não são mostradas; ids de conta viram o nome da conta. Um teste varre os dois catálogos (pt-BR e en) e recusa essas palavras.

## Rastreio

E1: AC-01 a 03, 32, 34, 37. E2: AC-07 a 11, 31. E3: AC-04 a 06, 35 a 37. E4: AC-12, 13. E5: AC-14, 15. E6: AC-18 a 22. E7: AC-16, 17, 32. E8: AC-23 a 27. E9: AC-25, 26, 28. E10: AC-29 a 31, 33 a 36, 54. Troca automática, prioridade, modos e avisos (AC-38 a 56): E1 (38, 40, 47 a 50, 52, 55, 58), E2 (39, 53, 56), E3 (51, 54), E5 (41 a 46, 52, 55, 56, 58), E9 (48, 50, 56).

## Fora de escopo

- Linux (o ícone do Tauri não recebe cliques lá; o app não é testado nele).
- Celular, sincronização entre computadores e consumo de outras máquinas ou do claude.ai.
- Fatura real, câmbio e controle de gastos.
- Reescrever a regra de troca do cca: o app usa a do cca.
- Loja de aplicativos e atualização automática.
- Instalar o Claude Code, o WSL ou o Node pela pessoa.

## Suposições (reversíveis)

- S-1: o cca continua sendo quem guarda logins e troca contas; o app não toca em Keychain nem em arquivo de credencial. Se falsa, o app vira um segundo cca, com o dobro do risco.
- S-2: toda ação do assistente que muda algo passa por cartão de aprovação. Se a pessoa quiser troca direta, vira um ajuste.
- S-3: o cca é instalado à parte (o app não o embute).
- S-4: valores em dólar.
- S-5: o isolamento do processo do Claude, a leitura do fluxo de eventos, a tabela de risco e o painel da bandeja são escritos em Rust e TypeScript para valer nas duas plataformas.
