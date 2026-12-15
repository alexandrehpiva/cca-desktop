# Contrato entre o app e o cca

Levantado no cca 0.5.0 (código-fonte e `cca status --json` real, em 14/12/2026). Os exemplos são fictícios.

## O que já existe

| Uso no app             | Comando                                                                                                    | JSON |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | ---- |
| Painel                 | `cca status --json` (cache) e `--live` (mede agora)                                                        | sim  |
| Contas                 | `cca accounts list --json`, `cca vault list --json`, `cca discover ... --json`                             | sim  |
| Política               | `cca policy show --json`, `cca policy check --json`, `cca choose --json`                                   | sim  |
| Troca automática       | `cca auto config --json`, `auto status --json`, `auto simulate --json`                                     | sim  |
| Pedir troca automática | `cca limit-hit --json`                                                                                     | sim  |
| Histórico              | `cca swap-log --json`                                                                                      | sim  |
| Saúde                  | `cca guard status --json`, `cca router status --json`, `cca notify status --json`                          | sim  |
| Sessões paradas        | `cca wake list --json`, `wake run --json`                                                                  | sim  |
| Atualização            | `cca update check --json`, `update apply --json`                                                           | sim  |
| Agentes                | `cca mcp` (`cca_status`, `cca_recommend`, `cca_swap`, `cca_undo`, `cca_setting`, `cca_ask_owner`)          | MCP  |
| Trocar                 | `cca swap <id>`, `swap --undo`, `swap <id> --dry-run`                                                      | não  |
| Cadastrar              | `cca vault login <id> --live`, `vault import <id> --from slot --live`, `accounts set-class`, `policy init` | não  |
| Ajustar                | `cca auto enable/disable`, `auto install-schedule`, `guard install-schedule`, `router install/uninstall`   | não  |

### Saída de `cca status --json` (versão 1)

Formato igual ao real, valores trocados. O exemplo completo está em `contracts/fixtures/status.v1.json`.

```json
{
  "version": 1,
  "generatedAt": "2026-01-10T12:00:05.000Z",
  "live": false,
  "accounts": [
    {
      "id": "work-a",
      "label": "Work A",
      "class": "work",
      "configDir": null,
      "orgName": "Example Org",
      "emailMasked": "w***@example.com",
      "accountHash": "0a1b2c",
      "sameRealAccountAs": [],
      "state": "available",
      "usage": {
        "measured": true,
        "origin": "cache",
        "source": "usage-command",
        "measuredAt": "2026-01-10T12:00:00.000Z",
        "fiveHourPercent": 42,
        "fiveHourResetsAt": "2026-01-10T15:00:00.000Z",
        "weeklyPercent": 18.5,
        "weeklyResetsAt": "2026-01-14T09:00:00.000Z",
        "blocked": false,
        "blockedUntil": null,
        "headroomPercent": 58
      },
      "reservation": null,
      "failures": [],
      "slotRole": "active",
      "inSlot": true,
      "vault": { "state": "active", "copyObsolete": false },
      "blockedReason": null,
      "identityIssue": null
    }
  ],
  "duplicateGroups": [],
  "slot": {
    "activeAccountId": "work-a",
    "activeLabel": "Work A",
    "parkedIds": [],
    "vaultOnlyIds": [],
    "changedAt": null
  }
}
```

`state` pode ser `available`, `blocked`, `unmeasured`, `no-login` ou `identity-mismatch` (este último não está no README do cca). Sem `--live`, leva cerca de 0,2 s e usa o cache.

## O que falta no cca

| #   | Falta                                                                                                                              | Por que o app precisa | Proposta                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Saber a versão e o que ela oferece (`--version` não existe)                                                                        | AC-31                 | `cca capabilities --json` → `{"version":1,"cca":"0.6.0","features":["account-events","usage-tokens"]}`                                                                                                                                                      |
| G2  | `vault login` e `vault import` exigem `--live`, terminal interativo e a palavra `confirm`, com saída em texto                      | AC-08 e 09            | `cca account add <id> --class <c> --label <n> --events jsonl`, um evento por linha: `started`, `browser-url`, `code-required` (código lido da entrada padrão), `measurement-login`, `stored`, `failed`. A confirmação vem da janela do app (ver pergunta 1) |
| G3  | Cadastrar para medir conta guardada exige um segundo login à mão (`CLAUDE_CONFIG_DIR=... claude auth login` e `discover --folder`) | AC-08                 | o `account add` faz os dois                                                                                                                                                                                                                                 |
| G4  | Não há renomear, remover nem refazer com eventos                                                                                   | AC-11                 | `cca account rename`, `account remove`, `account add --replace`                                                                                                                                                                                             |
| G5  | `swap` e `swap --undo` sem JSON e com palavra digitada                                                                             | AC-12 e 13            | `--json` com `outcome`, `from`, `to`, `journalId`, `messages` (o mesmo objeto que o MCP já devolve) e a confirmação da G2                                                                                                                                   |
| G6  | Não há contagem de tokens                                                                                                          | AC-18 a 21            | `cca usage tokens --from <dia> --to <dia> --json` (formato em `src/contracts/usage.ts`)                                                                                                                                                                     |
| G7  | Ajustes sem JSON; `auto enable` mistura autorizar com configurar; `policy` só tem `init`                                           | AC-14 e 15            | `cca settings get --json` e `settings set <chave> <valor> --json`; `auto enable/disable --json`; `policy set`                                                                                                                                               |
| G8  | Erros são texto em inglês com código de saída 1                                                                                    | AC-13 e 31            | `{"version":1,"error":{"code":"recent-write","message":"..."}}` com códigos estáveis                                                                                                                                                                        |
| G9  | Conferir a saída dos agendadores (`install-schedule`)                                                                              | AC-14                 | `--json` nos comandos de instalar e remover                                                                                                                                                                                                                 |

### O que o app usa de G1 a G5 e G8 (contas)

O contrato real está em `APP-PROTOCOL.md` do repositório do protocolo; o app o lê assim:

- Confirmação: o cca manda `confirm-required` (com `method`, `action`, `summary`, `timeoutSeconds`) e espera `{"event":"confirm","nonce","method","decision"}` na entrada padrão. O nonce nunca sai do núcleo em Rust; a janela só vê um número de pedido. O app só aprova pelo método `button`; qualquer outro método é negado e a janela explica.
- Cadastro: `started`, `browser-url`, `code-required`, `code-received`, `measurement-login`, `stored`, `failed` e o resultado final. O código vai só para a entrada padrão do cca e não é guardado nem registrado. O cancelamento é a linha `{"event":"cancel"}`.
- Troca e desfazer: `swap --json` e `swap --undo --json`; os desfechos vêm em `snake_case`.
- Recusas: códigos estáveis do envelope de erro viram frases de produto no app, com o que fazer e um botão para tentar de novo.
- Exemplos em `contracts/fixtures/` (`app-*.events.jsonl`, `app-capabilities.v1.json`) e os espelhos da janela em `app-ui-*.v1.json`.

### G10: guardar a conta que o Claude Code já está usando

Falta um comando do cca em modo app para guardar a conta que já está aberta no Claude Code. Hoje só existe `vault import <id> --from slot --live`, no terminal e com a palavra digitada. O primeiro uso (AC-07) não inventa isso: confere o cca e o Claude Code, e oferece o cadastro normal, orientando a entrar com a mesma conta no navegador.

Proposta: `cca account import <id> --class <c> --label <n> --events jsonl`, com a mesma confirmação por botão e o evento `stored`.

### Versão mínima do Claude Code

O app só confere se o `claude` existe e responde a `--version`. A versão mínima aceita não está definida pelo cca; quando estiver, entra no `capabilities`.

### Não verificado

Como o `claude auth login` se comporta sem terminal (se abre o navegador, se imprime o endereço, se lê o código pela entrada padrão) e se o mesmo vale no WSL. É a primeira prova a fazer no cadastro; precisa de um login de teste feito pela pessoa.

## Troca automática explicada, semana que expira, modos e prioridade

#### Sobra efetiva da conta (`usage.effectiveSlack`, cca 0.8.1)

Cada conta de `status --json` pode trazer `usage.effectiveSlack`: `{ "percent": 1, "points": 6.7, "bottleneck": "week" }`. É a mesma sobra efetiva com que o cca ordena os destinos da troca automática (`slackPercent` e `effectivePoints` de `auto simulate`), calculada com os ajustes do `auto.json` e o custo da semana que o cca aprendeu para aquela conta: o quanto ainda dá para gastar antes de a primeira janela parar a conta, com a janela de 5 horas que renova logo contada como renovada e a semana convertida em pontos de 5 horas. `percent` (0 a 100) é o que a tela mostra na coluna "Sobra da conta"; `points` e `bottleneck` (`five-hour` ou `week`) o app ainda não usa. Conta sem medida traz `null`; conta bloqueada traz 0.

O app lê o campo quando ele vem e não pede função nova no `capabilities` (a função `effective-slack-status` só existe para quem quiser saber antes): se o campo não vem (cca anterior à 0.8.1), a sobra mostrada é o menor dos dois livres (`min(livre 5 h, livre semana)`) e a tela avisa que é uma estimativa. O total é a média da sobra das contas que têm número; o cca não agrega contas, então a média é do app e é dita assim na tela. Exemplo: janela de 5 horas a 0% e semana a 99% dá 1% (antes, a média dos dois livres dava 50,5%).

O contrato completo é o `APP-PROTOCOL.md` do cca (seções "Explaining the automatic swap", "Week that is about to expire", "Modes and variants" e "Priority"). Aqui fica o que o app lê, como detecta e como falha. Os exemplos estão em `contracts/fixtures/` e os esquemas em `src/contracts/autoSwap.ts`, `priority.ts` e `ccaSettings.ts`. As contas dos exemplos são fictícias.

### Como o app detecta

`cca capabilities --json` lista seis funções novas. Sem elas o app mostra o que já mostra hoje e avisa "atualize o cca" (AC-31); nada é adivinhado.

| Função            | O que traz                                                                                                         | Constante no app                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `auto-explain`    | `auto decisions`, campos novos de `auto status`, `reasonCode` no `swap-log`, `auto simulate --with`                | `CcaFeature.AutoExplain`, `feature::AUTO_EXPLAIN` |
| `week-expiry`     | o ajuste `weekExpiryEnabled` e o passo de 5 horas de `harvestWeekHours` e `nearResetWeekHours`                     | `CcaFeature.WeekExpiry`, `feature::WEEK_EXPIRY`   |
| `auto-modes`      | os ajustes `autoMode`, `notifyOnly`, `respectManualMinutes`, `balance.*` e `account set-auto-swap`                 | `CcaFeature.AutoModes`, `feature::AUTO_MODES`     |
| `priority`        | `priority start`, `stop`, `extend` e `status`                                                                      | `CcaFeature.Priority`, `feature::PRIORITY`        |
| `auto-default-on` | a troca automática vem ligada sem arquivo de configuração; o aviso `auto-default-on`; `autoSwap` com padrão `true` | `AUTO_DEFAULT_ON_FEATURE`                         |
| `notify-config`   | o ajuste `notify.command`, `notify status` e `notify test`                                                         | `NOTIFY_CONFIG_FEATURE`, `feature::NOTIFY_CONFIG` |

O nativo confere a função antes de rodar o comando que a exige. Um cca que não a oferece dá `cca-version-unsupported` e nada roda. Exceções que valem para qualquer cca: `auto status` e `auto simulate` sem `--with` já existiam, então os campos novos de `auto status` são todos opcionais para o leitor e a simulação sem ajustes não pede função nenhuma.

### Leituras

| O que o app pede                          | Comando fixo do cca                             | Função          | Comando nativo (tela)                          |
| ----------------------------------------- | ----------------------------------------------- | --------------- | ---------------------------------------------- |
| Histórico de decisões                     | `auto decisions --json --limit <n>` (1 a 200)   | `auto-explain`  | `cca_auto_decisions { limit }`                 |
| O que a regra faria agora                 | `auto simulate --json`                          | nenhuma         | `cca_auto_simulate { with: null }`             |
| O mesmo com ajustes ainda não salvos      | `auto simulate --json --with <chave=valor> ...` | `auto-explain`  | `cca_auto_simulate { with: { chave: valor } }` |
| Estado da prioridade                      | `priority status --json`                        | `priority`      | `cca_read { reading: "priority-status" }`      |
| Por onde um aviso sairia agora            | `notify status --json`                          | nenhuma         | `cca_read { reading: "notify-status" }`        |
| Aviso de teste (não troca nada)           | `notify test --json`                            | `notify-config` | `cca_read { reading: "notify-test" }`          |
| Estado da troca automática (campos novos) | `auto status --json`                            | nenhuma         | `cca_read { reading: "auto-status" }`          |

A tela nunca monta um comando. Em `--with` o núcleo aceita no máximo 16 pares; a chave tem o formato das chaves do cca (começa por letra, depois letras, números e pontos, até 64) e o valor é um número, `true`/`false` ou nome de opção (letras, números, ponto, hífen e sublinhado, começando por letra ou número, até 40). Qualquer par fora disso recusa o conjunto inteiro com o código `invalid-input`, antes de rodar. O cca valida de novo (`invalid-value`).

### `auto decisions --json`

Eventos `auto.decision`, do mais novo para o mais antigo. Um evento repetido com a mesma ação e o mesmo motivo não é gravado de novo por um tempo, então a lista é um histórico de mudanças, não um registro a cada rodada.

```json
{
  "version": 1,
  "decisions": [
    {
      "at": "2026-12-15T14:00:03.000Z",
      "action": "swap",
      "reason": "exit-threshold",
      "from": "work-a",
      "to": "work-b",
      "applied": true,
      "unattended": true,
      "origin": "scheduled",
      "worstPercent": 88,
      "message": "Work A reached the threshold; going to Work B...",
      "rejected": [{ "accountId": "work-d", "reason": "below-min-slack" }]
    }
  ]
}
```

- `action`: `keep`, `swap` ou `undecided` no histórico. A simulação ao vivo usa `wait` em vez de `undecided`.
- `reason`: código estável (lista completa em `AUTO_REASON_CODES`). Um código novo nunca invalida a resposta: o app mostra o texto genérico (`reasonOrFallback`) e, no detalhe, a frase em inglês do cca. A frase `message` nunca é interpretada.
- `origin` falta nos eventos de versões antigas; `from`, `to` e `worstPercent` podem ser `null`.
- `rejected[].reason`: código de recusa (`REJECTION_CODES`). `blocked-until <instante>` conta como `blocked`.

### `auto status --json`, campos novos

Todos opcionais: `mode` (`default`, `balance`, `notify-only` ou `priority`), `lastDecision` (a mesma forma de uma linha do histórico, sem `applied`), `weekExpiry` (`enabled`, `harvestWeekHours`, `nearResetWeekHours`), `priority` (o mesmo objeto de `priority status`, ou `null`) e `notices` (`week-window-migrated` e `week-window-invalid`, cada um com `code`, `at` e `message`). Um modo ou um aviso de código desconhecido continua sendo lido.

### `auto simulate --json`

É a simulação de sempre, sem medir de novo, lida do estado real:

```json
{
  "version": 1,
  "simulated": true,
  "at": "2026-12-15T14:00:10.000Z",
  "configFound": true,
  "decision": {
    "action": "swap",
    "reason": "exit-threshold",
    "from": "work-a",
    "to": "work-b",
    "message": "...",
    "rejected": [{ "accountId": "work-c", "reason": "lower-ranked" }],
    "comebackAt": null,
    "plan": { "limitingWindow": "five-hour", "exitAtPercent": 85, "nearReset": false },
    "ranking": [
      {
        "accountId": "work-b",
        "tier": "harvest",
        "slackPercent": 42,
        "slackExpiresAt": "...",
        "worst": { "percent": 58, "window": "week" }
      }
    ]
  },
  "measurements": [{ "accountId": "work-a", "measuredAt": "...", "ageMinutes": 1 }]
}
```

O que o painel usa: `decision.action`, `reason`, `from`, `to`, `message`, `ranking` (nível `tier`, folga, expiração e autonomia `runway`), `rejected`, o resumo do plano `plan` e, em `wait`, `comebackAt` e `comebackAccountId`. Com `--with`, a resposta ganha `with`, o eco dos valores usados. Campos que o app não conhece são ignorados. A simulação não escreve nada.

### `priority status --json` e as operações

```json
{
  "version": 1,
  "active": true,
  "priority": {
    "accountId": "work-b",
    "label": "Work B",
    "startedAt": "2026-12-15T14:02:11.000Z",
    "until": "2026-12-15T19:02:11.000Z",
    "remainingSeconds": 13271,
    "stopAtPercent": 100,
    "phase": "holding",
    "phaseSince": "2026-12-15T14:02:15.000Z",
    "waiting": null,
    "relayingTo": null,
    "returnAt": null,
    "origin": "app"
  },
  "lastEnd": { "accountId": "work-b", "at": "...", "reason": "expired" },
  "expiringElsewhere": { "accountId": "work-d", "weekLeftPercent": 40, "resetsAt": "..." }
}
```

`phase` é `holding`, `relaying` (a janela de 5 horas encheu; a regra normal usa outra conta e a prioridade volta em `returnAt`) ou `waiting` (`waiting.kind` é `folder`, `reserved` ou `guard`). Sem prioridade, `active` é `false` e `priority` é `null`. `lastEnd.reason` é um destes: `cancelled`, `expired`, `week-exhausted`, `login-invalid`, `replaced`, `manual-swap`, `account-removed`; um motivo novo é lido e a tela usa o texto genérico.

As operações passam pela conversa de contas do app (`account_session_start`), como a troca:

| Operação do app                                          | Comando do cca                                                   | Confirmação                           |
| -------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------- |
| `{ kind: "priority-start", id, minutes, stopAtPercent }` | `priority start <id> --for hh:mm [--stop-at <p>] --events jsonl` | sim, por botão, ação `priority-start` |
| `{ kind: "priority-extend", minutes }`                   | `priority extend --by hh:mm --events jsonl`                      | não                                   |
| `{ kind: "priority-stop" }`                              | `priority stop --events jsonl`                                   | não                                   |

- A duração vai em minutos inteiros e o nativo a escreve como `hh:mm`. Iniciar vai de 15 minutos (`00:15`) a 72 horas (`72:00`); estender aceita de 1 minuto a 72 horas e o cca recusa o que passar de 72 horas a partir de agora. `stopAtPercent` vai de 1 a 100; `null` deixa o padrão do cca (100). Fora disso o nativo recusa com `invalid-input`.
- O pedido de confirmação de `priority-start` não é aprovado sozinho: sem o botão da pessoa nada é enviado, uma negação cancela, e a resposta carrega o nonce do pedido (que a tela nunca vê). A frase `summary` avisa quando a nova prioridade substitui outra.
- Uma troca manual (a do botão Usar, `swap`, `swap --undo`) encerra a prioridade com `manual-swap`; a frase de confirmação dessa troca diz "isto encerra a prioridade de X (restam hh:mm)". Iniciar exige a troca automática autorizada: sem ela o cca recusa com `not-authorized` e a tela explica "ligue a troca automática".
- O resultado dos três comandos é o estado da prioridade (a mesma forma de `priority status`). Iniciar traz também `replaced` (a conta da prioridade que esta substituiu, ou `null`) e `swap` (a troca que levou a conta ao slot, ou `null` quando ela já estava lá ou a prioridade espera); encerrar traz `ended` (a conta e o motivo, ou `null` quando não havia prioridade). O app não depende desses campos: trata o resultado como um registro e relê `priority status` depois.

A tela valida a duração digitada com `parseHoursMinutes` (`hh:mm`, de `00:15` a `72:00`) e a mostra com `formatHoursMinutes`.

### Conta fora das trocas automáticas (`auto-modes`)

Opção por conta: a conta continua utilizável à mão e pela prioridade, mas a troca automática nunca a escolhe como destino. O recurso é o `auto-modes`; sem ele, o interruptor some da tela e o resto não muda.

| Operação do app                          | Comando do cca                                      | Confirmação |
| ---------------------------------------- | --------------------------------------------------- | ----------- |
| `{ kind: "set-auto-swap", id, enabled }` | `account set-auto-swap <id> on\|off --events jsonl` | não         |

- O resultado é `{ "version": 1, "id": "work-a", "autoSwap": true }`: `autoSwap` é `false` quando a conta ficou de fora. Um `id` que o cca não conhece volta como `unknown-account`, e a tela relê a lista.
- `cca status --json` traz `excludedFromAuto` (booleano) em toda conta quando o cca tem o recurso. O campo é opcional no esquema (`src/contracts/status.ts`): um cca antigo não o traz e nenhuma conta aparece como excluída. Exemplo em `contracts/fixtures/status-excluded.v1.json`.
- A conta excluída aparece como recusada com o código `excluded-by-owner` no painel da troca automática e na simulação ("Marcada para ficar fora das trocas automáticas").
- O código de motivo `manual-swap-respected` (decisão que mantém uma troca manual recente) tem texto próprio nos dois idiomas; a frase não cita minutos, porque o motivo chega sem o tempo.
- Na tela: o interruptor "Usar esta conta nas trocas automáticas" fica em Gerenciar (ligado por padrão; desligar manda `enabled: false`), a lista é relida ao terminar e o cartão da conta mostra a marca "Fora das trocas automáticas".

### Ajustes novos em `settings schema` e `settings get`

- `max` pode vir `null` (sem máximo) e o esquema ganha o `step` opcional. `harvestWeekHours` e `nearResetWeekHours` vêm com `default` 15, `min` 5, `max` `null` e `step` 5: múltiplos de 5, nunca 0, sem máximo.
- Chaves novas (`SettingKey`): `weekExpiryEnabled` (liga ou desliga o uso da semana que expira, padrão ligado), `autoMode` (`default` ou `balance`), `notifyOnly`, `respectManualMinutes`, `balance.spreadPoints`, `balance.floorPercent`, `balance.weekWeight` e `minRunwayMinutes`. Nenhuma pede confirmação.
- `settings get` pode trazer `effective` quando uma variável de ambiente força outro valor para o processo do cca (`autoMode`, `burnExpiring`).
- `swap-log --json` ganha o `reasonCode` opcional: o código da decisão que causou a troca. Registros antigos não o têm.

### Troca automática ligada por padrão (`auto-default-on`)

- No esquema, `autoSwap` tem `default` `true`: sem arquivo de configuração a troca automática está ligada, e a tela mostra "Padrão: ligado" (o texto vem do padrão do esquema, não de uma constante da tela). Desligar é sempre permitido e não pede confirmação; ligar continua pedindo.
- `auto status` traz o aviso `auto-default-on` em `notices` enquanto não há arquivo (o `at` pode mudar a cada leitura). O app mapeia o CÓDIGO para o seu próprio texto nos dois idiomas e nunca mostra a frase do cca, que vem em inglês. O aviso se dispensa e a escolha fica no navegador do app, com a chave de armazenamento `cca-desktop.autoswap.notice-dismissed.auto-default-on`.
- `auto disable` sem arquivo agora grava o arquivo; é o cca que o faz, o app só usa o interruptor.
- Fixtures: `auto-status-default-on.v1.json`, `settings-schema-modes.v1.json` e `settings-get-modes.v1.json` (com `autoSwap` ligado).

### Para onde vão os avisos (`notify-config`)

O caminho de um aviso é: o programa da pessoa (`notify.command`, só com o canal `auto`), o WhatsApp quando está pronto, a notificação do sistema, e por fim o terminal e o registro. Os ajustes `notify.channel`, `notify.kinds.<swap|refusal|guardPause|alarm>` e `notify.dialogTimeoutSeconds` já existiam e não pedem confirmação.

- `notify.command` é um ajuste de tipo próprio, `command`, grupo `notifications`, padrão `null`. O valor é a lista de textos (o programa e os argumentos) ou `null`. O esquema o descreve com `confirmation: { "requiredUnless": [null] }`: todo valor pede o botão, menos tirar o programa (`null`). O leitor do app lê a lista como o texto JSON dela e `null` como texto vazio (`commandArgv` e `commandValueText` em `src/contracts/ccaSettings.ts`); um tipo ou regra que o app não conhece continua lido.
- Gravar o programa: operação `settings-set` com a lista em JSON como valor. O cca pergunta com a ação `notify-command` e o resumo mostra o programa e cada argumento entre aspas (até 2000 caracteres; o nativo não corta esse resumo, ao contrário dos de outras ações, que ficam em 200). Remover: valor `null`, sem pergunta. Um valor recusado volta como `invalid-value` e a frase do cca em inglês segue em `detail` só para o app reconhecer o motivo (`notifyCommandProblemOf`) e mostrar o seu texto; a frase nunca aparece na tela, e um motivo desconhecido vira a mensagem geral de recusa.
- `notify status --json` (leitura `notify-status`, já existia) e `notify test --json` (leitura nova `notify-test`, exige `notify-config`, só leitura, sem confirmação): o teste devolve `wouldUse`, `sentThrough` (`command`, `whatsapp`, `os`, `fallback` ou `null`), `failed`, `delivered` e `errorCode` (`null`, `command-failed` ou `not-delivered`). Com o programa falhando o cca sai com código 1 e o JSON explica; o nativo trata isso como resposta, não como erro. A tela traduz os códigos em palavras e nunca mostra o código nem o que o programa escreveu.
- A seção só aparece com `notify-config`; sem ela as Configurações mantêm a seção antiga "Avisos do cca" e dizem "atualize o cca" (AC-31).
- Fixtures: `notify-status-command.v1.json`, `notify-test-os.v1.json`, `notify-test-whatsapp.v1.json`, `notify-test-fallback-not-delivered.v1.json`, `notify-test-command-failed.v1.json`, `settings-get-notify-command.v1.json` e `settings-set-notify-command.v1.jsonl`.

## Tokens e custo por conta

### De onde vêm os tokens

Cada resposta do assistente nos arquivos `~/.claude/projects/**/*.jsonl` (e nas pastas das contas usadas com `cca run`) tem `message.model` e `message.usage`: `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation.ephemeral_5m_input_tokens`, `cache_creation.ephemeral_1h_input_tokens`, `server_tool_use`, `speed`, `inference_geo`.

Medido em 14/12/2026 numa máquina de uso intenso, lendo só nomes de campos e contagens:

- A mesma resposta aparece em mais de uma linha (107 mil registros para 57 mil respostas em 200 arquivos), com números iguais. Contar por (`requestId`, `message.id`).
- Sessões retomadas copiam o histórico: cerca de 9 mil de 45 mil respostas de 700 arquivos apareciam em mais de um arquivo. A contagem única precisa ser global.
- A maior parte dos arquivos é de subagentes.

### De onde vem a conta

1. Linhas `session-owner` trazem `accountUuid`; os 6 primeiros caracteres do SHA-256 dele são o `accountHash` do cca. Elas são recentes e raras: antes de dezembro quase nenhuma resposta tinha uma antes dela no mesmo arquivo, e em dezembro só cerca de 6%.
2. No resto, a conta sai do horário: o diário de trocas do cca (e os `/login` que ele detecta) diz quem estava no login padrão naquele momento.
3. Antes do primeiro registro do diário, ou fora do que ele cobre: "sem conta".

### Limites da precisão

- Só este computador. Claude.ai, outros computadores e medições do próprio `/usage` não entram.
- Na atribuição por horário, a resposta em andamento durante uma troca pode cair na conta errada; um `/login` que o cca não viu desloca tudo até a próxima observação.
- O Claude Code apaga registros antigos (`cleanupPeriodDays`, 30 dias por padrão); o que não foi lido antes some.
- Custo é equivalente de tabela. Assinatura não é cobrada por token, e o próprio Claude Code chama o seu número de estimativa: <https://code.claude.com/docs/en/costs>.
- Preços por modelo de <https://platform.claude.com/docs/en/about-claude/pricing>. A tabela precisa cobrir escrita de cache de 5 min e 1 h, leitura de cache com fator próprio de alguns modelos, modo rápido, preço maior do Haiku 5.5 acima de 100 mil tokens de entrada, multiplicador de 1,1 para inferência nos EUA e busca na web.
- Modelos de outros provedores que aparecem nos registros ficam "sem preço".
- O percentual do plano não se converte em tokens: são medidas diferentes.
