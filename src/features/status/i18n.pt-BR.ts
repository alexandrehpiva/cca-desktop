import type { StatusMessages } from "./i18n.en";

export const statusPtBR: StatusMessages = {
  summary: {
    count_one: "{count} conta",
    count_other: "{count} contas",
    updated: "Atualizado {age}",
    updatedNow: "Atualizado agora há pouco",
  },
  measure: {
    now: "Medir agora",
    measuring: "Medindo...",
    measuringHint: "Lendo o uso atual de cada conta. Você pode continuar usando o app.",
    failed: "Não foi possível medir agora",
    failedBody: "Os números na tela são da última leitura. Tente de novo em instantes.",
    dismiss: "Dispensar",
  },
  account: {
    inUse: "Em uso",
    inUseMark: "Conta em uso",
    excludedFromAuto: "Fora das trocas automáticas",
    classWork: "Trabalho",
    classPersonal: "Pessoal",
    fiveHours: "5 horas",
    weekCaption: "7 d",
    fiveHoursShort: "5 h",
    week: "Semana",
    renews: "Renova {when}",
    renewed: "Renovou {when}",
    measuredAgo: "Medido {age}",
    measureStale: "Esta leitura pode estar desatualizada.",
    blockedUntil: "Bloqueada até {when}",
    blockedNoTime: "Bloqueada",
  },
  states: {
    available: "Disponível",
    blocked: "Bloqueada",
    unmeasured: "Sem medida",
    noLogin: "Sem login",
    identityMismatch: "Outra identidade",
  },
  help: {
    unmeasured: "Ainda não há leitura desta conta. Use Medir agora para ler o uso dela.",
    blocked: "Esta conta chegou ao limite. Espere a renovação ou use outra conta.",
    noLogin: "Esta conta não está com login. Entre nela de novo para medir e usar.",
    identityMismatch:
      "Esta conta está logada com um usuário diferente do cadastrado. Entre de novo com o usuário certo.",
  },
  list: {
    heading: "Contas",
    none: "Nenhuma conta em uso",
  },
  empty: {
    title: "Nenhuma conta ainda",
    body: "Quando você adicionar contas do Claude Code, elas aparecem aqui com o quanto de cada limite foi usado.",
  },
  loading: "Lendo suas contas",
  errors: {
    title: "Não foi possível ler suas contas",
    "cca-not-installed":
      "A ferramenta cca não foi encontrada neste computador. Instale-a e abra o app de novo.",
    "cca-version-unsupported":
      "O cca instalado é mais antigo do que este app precisa. Atualize-o e tente de novo.",
    "environment-unavailable": "O lugar onde o cca roda não está disponível agora. Confira e tente de novo.",
    "timed-out": "A leitura das contas demorou demais. Tente de novo.",
    cancelled: "A leitura foi cancelada.",
    "command-failed": "O cca não conseguiu ler as contas. Tente de novo em instantes.",
    "bad-output": "A resposta do cca não foi entendida. Atualize o cca e tente de novo.",
    retry: "Tentar de novo",
  },
  startup: {
    heading: "Início",
    label: "Abrir ao iniciar o computador",
    hint: "O app sobe discreto na barra de menus ou na bandeja, sem abrir a janela.",
    unavailable: "Esta opção não está disponível aqui.",
    failed: "Não foi possível mudar esta opção. Nada foi alterado.",
  },
  capacity: {
    heading: "Uso total das contas",
    intro:
      "Quanto ainda está livre em cada janela (livre = 100% menos o usado) e quanto ainda dá para gastar em cada conta.",
    columns: {
      account: "Conta",
      fiveHoursUsed: "5 h usado",
      weekUsed: "Semana usado",
      fiveHoursFree: "Livre 5 h",
      weekFree: "Livre semana",
      spare: "Sobra da conta",
    },
    total: "Total",
    exhausted: "Janela esgotada",
    noNumber: "Sem número",
    counted_one: "Total calculado com {counted} de {count} conta.",
    counted_other: "Total calculado com {counted} de {count} contas.",
    noneCounted: "Nenhuma conta tem leitura ainda, então não há total.",
    howTo:
      "A sobra da conta é o quanto ainda dá para gastar nela antes de a troca automática sair dela. Conta a janela que acaba primeiro, a de 5 horas ou a da semana, e uma janela que renova logo já conta como renovada. O total é a média da sobra das contas contadas. Contas sem leitura mostram o estado e ficam fora da conta.",
    estimated:
      "A versão instalada ainda não informa a sobra calculada pela troca automática, então aqui vale a janela mais cheia (o menor dos dois livres).",
  },
  panel: {
    title: "Contas",
    openFull: "Abrir a janela completa",
    openFailed: "Não foi possível abrir a janela.",
    others: "Todas as contas",
    weekShort: "Semana",
  },
};
