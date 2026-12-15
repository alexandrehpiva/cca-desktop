import { autoHelpPtBR } from "./autoHelp.pt-BR";
import { autoUiPtBR } from "./autoUi.pt-BR";
import type { SettingsMessages } from "./i18n.en";
import { notifyUiPtBR } from "./notifyUi.pt-BR";

export const settingsPtBR: SettingsMessages = {
  ...autoUiPtBR,
  ...notifyUiPtBR,
  upgrade: {
    title: "Atualize o cca para mudar estes ajustes",
    body: "O cca instalado é antigo demais para ser configurado por este app. Atualize e confira de novo. Suas contas e o resto continuam funcionando.",
    action: "Conferir de novo",
  },
  loadingTitle: "Lendo os seus ajustes",
  errorTitle: "Não foi possível ler os ajustes",
  errorBody: {
    "cca-not-installed": "O cca não foi encontrado neste computador. Instale e tente de novo.",
    "cca-version-unsupported":
      "O cca instalado não combina com esta versão do app. Atualize o cca e tente de novo.",
    "environment-unavailable": "O lugar onde o cca roda não está disponível agora. Confira e tente de novo.",
    "timed-out": "Ler os ajustes demorou demais. Tente de novo.",
    cancelled: "A leitura foi cancelada.",
    "command-failed": "O cca não conseguiu ler os ajustes. Tente de novo em instantes.",
    "bad-output": "O cca respondeu de um jeito que este app não entende. Atualize os dois e tente de novo.",
  },
  retry: "Tentar de novo",
  sections: {
    auto: {
      title: "Troca automática",
      intro: "O cca pode trocar de conta sozinho quando a que está em uso chega perto do limite.",
    },
    wake: {
      title: "Sessões paradas",
      intro:
        "O que o cca faz, depois de uma troca, com as sessões do Claude Code que um limite de uso parou.",
    },
    schedule: {
      title: "Serviços em segundo plano",
      intro: "A verificação periódica, o vigia e o roteador rodam em segundo plano neste computador.",
    },
    policy: {
      title: "Política de pastas",
      intro:
        "Quais contas podem ser usadas em cada pasta de trabalho. Vale a primeira regra que combina com a pasta.",
    },
    appNotices: {
      title: "Notificações do sistema deste app",
      intro:
        "O que o próprio app mostra neste computador enquanto fica na barra de menus ou na bandeja. Elas não passam pelo WhatsApp nem pelo seu programa.",
    },
    ccaNotices: {
      title: "Avisos do cca",
      intro: "O que o próprio cca avisa a você, e por onde.",
    },
    advanced: {
      title: "Avançado",
      intro: "Ajuste fino da troca automática, para quem quer controlar cada detalhe.",
    },
  },
  fields: {
    ...autoHelpPtBR,
    autoSwap: {
      label: "Trocar de conta sozinho",
      hint: "Sem você por perto, quando a conta em uso chega perto do limite.",
    },
    "wake.mode": {
      label: "Depois de uma troca",
      hint: "O que fazer com as sessões que um limite de uso parou.",
    },
    "wake.maxSessions": {
      label: "Sessões tratadas de uma vez",
      hint: "De {min} a {max}.",
    },
    "wake.prompt": {
      label: "Mensagem enviada à sessão retomada",
      hint: "Digitada em cada sessão que o cca retoma.",
    },
    "notify.channel": {
      label: "Por onde o cca avisa",
      hint: "Automático usa o WhatsApp quando estiver configurado e, depois, uma notificação do sistema.",
    },
    "notify.kinds.swap": {
      label: "Uma troca foi feita",
      hint: "O cca avisa depois de trocar a conta em uso.",
    },
    "notify.kinds.refusal": {
      label: "Uma troca foi recusada ou falhou",
      hint: "O cca avisa quando quis trocar e não conseguiu.",
    },
    "notify.kinds.guardPause": {
      label: "O vigia pausou a troca automática",
      hint: "Depois de uma atualização do Claude Code em que o cca ainda não confia, e quando ela volta.",
    },
    "notify.kinds.alarm": {
      label: "Alarme: algo parou de funcionar",
      hint: "A medição continua falhando ou um serviço em segundo plano parou.",
    },
    "notify.dialogTimeoutSeconds": {
      label: "Quanto tempo a janela de pergunta espera",
      hint: "De {min} a {max}. É quanto tempo uma janela que pede a sua resposta fica aberta antes de desistir.",
    },
  },
  enums: {
    preferClass: { work: "Trabalho", personal: "Pessoal" },
    "wake.mode": { off: "Nada", notify: "Me avisar", resume: "Retomar as sessões" },
    "notify.channel": {
      auto: "Automático",
      whatsapp: "Só WhatsApp",
      os: "Só notificação do sistema",
      none: "Em lugar nenhum",
    },
  },
  otherSetting: "Outro ajuste",
  readOnly: "Este ajuste não pode ser mudado por aqui. Valor atual: {value}.",
  problems: {
    required: "Preencha este campo.",
    "not-number": "Digite um número.",
    "not-whole": "Digite um número inteiro.",
    "too-low": "Use {min} ou mais.",
    "too-high": "Use {max} ou menos.",
    "not-allowed": "Escolha um valor da lista.",
    "too-long": "Use no máximo {max} caracteres.",
    "not-step": "Use múltiplos de {step}, a partir de {min}.",
    "zero-window": "Use uma janela de {min} h ou mais; para não aproveitar, desligue o interruptor.",
    refused: "O cca não aceitou este valor. Nada foi mudado.",
  },
  effects: {
    autoSwap:
      "Ao salvar, você vai confirmar. A partir daí o cca troca a sua conta do Claude Code sozinho, mesmo quando você não estiver por perto.",
    "wake.mode":
      "Ao salvar, você vai confirmar. A partir daí o cca retoma sozinho as sessões paradas depois de uma troca.",
    "wake.prompt": "Ao salvar, você vai confirmar. Esta mensagem é digitada nas sessões que o cca retoma.",
    generic: "Ao salvar, você vai confirmar: isto dá mais poder ao cca para agir sozinho.",
  },
  save: {
    save: "Salvar mudanças",
    saving: "Salvando...",
    discard: "Descartar",
    unsaved: "Você tem mudanças que não foram salvas.",
    saved: "Ajustes salvos.",
    fixFields: "Alguns campos pedem atenção. Nada foi salvo.",
    partialTitle: "Nem tudo foi aplicado",
    notConfirmed: "Não confirmado: {names}. Ficaram como estavam.",
    refused: "O cca não aceitou: {names}.",
    failed: "O cca não conseguiu salvar: {names}. Tente de novo em instantes.",
    dismiss: "Dispensar",
  },
  policy: {
    loading: "Lendo a política de pastas",
    proposal: "Esta é a sugestão do cca. Salve para adotá-la.",
    defaultTitle: "Pastas sem regra",
    defaultHint: "Quem pode ser usado numa pasta que nenhuma regra abaixo cobre.",
    rulesTitle: "Regras por pasta",
    noRules: "Nenhuma regra ainda: todas as pastas seguem a linha acima.",
    folder: "Pasta",
    folderHint: "Use ** para incluir subpastas e ~ para a sua pasta pessoal.",
    allowed: "Contas que podem ser usadas",
    classWork: "Contas de trabalho",
    classPersonal: "Contas pessoais",
    onlyThese: "Também estas contas: {names}",
    unknownAccount: "uma conta que não existe mais",
    nobody: "Nenhuma conta pode ser usada nesta pasta.",
    add: "Adicionar regra",
    remove: "Remover a regra {n}",
    up: "Subir a regra {n}",
    down: "Descer a regra {n}",
    ruleNumber: "Regra {n}",
    save: "Salvar política",
    saving: "Salvando...",
    saved: "Política de pastas salva.",
    folderRequired: "Informe a pasta.",
    failedTitle: "Não foi possível salvar a política",
    refused: "O cca não aceitou esta política. Nada foi mudado.",
    dismiss: "Dispensar",
    retry: "Tentar de novo",
    errorTitle: "Não foi possível ler a política de pastas",
  },
  schedule: {
    turnOn: "Ligar",
    turnOff: "Remover",
    refresh: "Conferir de novo",
    loading: "Conferindo os serviços em segundo plano",
  },
  notices: {
    kinds: {
      "active-changed": {
        label: "A conta em uso mudou",
        hint: "Quando o cca ou outra coisa troca a conta ativa.",
      },
      "all-blocked": {
        label: "Todas as contas estão bloqueadas",
        hint: "Quando todas as contas chegam ao limite.",
      },
      "account-returned": {
        label: "Uma conta voltou",
        hint: "Quando uma conta bloqueada fica disponível de novo.",
      },
    },
    coveredBy: "O cca já avisa sobre isto, então o app não repete.",
    permissionPromptHint: "O sistema vai pedir permissão quando você ligar um aviso.",
    permissionDeniedTitle: "As notificações estão bloqueadas",
    permissionDenied: "Permita notificações para este app nos ajustes do sistema para receber estes avisos.",
    saved: "Salvo.",
    failed: "Não foi possível salvar esta escolha. Tente de novo.",
    loading: "Lendo os ajustes de avisos",
    unavailable: "Os avisos não estão disponíveis agora.",
    note: "O aviso só aparece enquanto o app não está à frente. O mesmo acontecimento nunca é avisado duas vezes.",
  },
};
