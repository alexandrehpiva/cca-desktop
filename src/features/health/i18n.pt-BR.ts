import type { HealthMessages } from "./i18n.en";

export const healthPtBR: HealthMessages = {
  heading: "Saúde",
  allGood: "Tudo funcionando",
  needsAttention: "Algo pede atenção",
  loading: "Conferindo os serviços em segundo plano",
  refresh: "Conferir de novo",
  names: {
    auto: "Verificação periódica",
    guard: "Vigia",
    router: "Roteador",
  },
  about: {
    auto: "Mede as suas contas e troca sozinha quando for preciso.",
    guard: "Confere o Claude Code e pausa a troca automática se algo quebrar.",
    router:
      "Opcional. Quando o Claude Code bate num limite de uso, registra o bloqueio na conta que fez o pedido, mesmo que a conta em uso já tenha mudado.",
  },
  states: {
    running: "Funcionando",
    stopped: "Parado",
    paused: "Pausado",
    off: "Desligado",
    unknown: "Sem leitura",
  },
  reasons: {
    "schedule-running": {
      why: "Mediu e decidiu pela última vez {age}.",
      todo: null,
    },
    "schedule-never-ran": {
      why: "Ainda não há registro de que tenha rodado. Sem ela, a troca automática não acontece.",
      todo: "Ligue a verificação periódica para o cca medir e trocar sozinho.",
    },
    "schedule-silent": {
      why: "Sem sinal desde {age}: a verificação periódica parou ou travou.",
      todo: "Ligue de novo. Trocar à mão na tela Contas continua funcionando.",
    },
    "guard-free": {
      why: "A troca automática está livre para rodar. O Claude Code foi conferido pela última vez {age}.",
      todo: null,
    },
    "guard-never-checked": {
      why: "O vigia ainda não conferiu o Claude Code.",
      todo: "Ligue o vigia para uma atualização do Claude Code não quebrar a troca sem você saber.",
    },
    "guard-last-check-failed": {
      why: "A última conferência do Claude Code, {age}, não passou.",
      todo: "Troque à mão na tela Contas enquanto isso. O cca tenta se corrigir sozinho.",
    },
    "guard-paused-mark-missing": {
      why: "A troca automática está pausada: o Claude Code {version} mudou algo de que o cca depende.",
      todo: "Troque à mão na tela Contas enquanto isso. O cca tenta se corrigir sozinho; atualizar o cca pode ajudar.",
    },
    "guard-paused-lab-failed": {
      why: "A troca automática está pausada: o teste de segurança do Claude Code {version} falhou.",
      todo: "Troque à mão na tela Contas enquanto isso. O cca tenta se corrigir sozinho; atualizar o cca pode ajudar.",
    },
    "guard-paused-unreadable": {
      why: "A troca automática está pausada: não foi possível ler o Claude Code instalado.",
      todo: "Confira se o Claude Code está instalado e abre. Trocar à mão continua funcionando.",
    },
    "guard-paused-incoherent-slot": {
      why: "A troca automática está pausada: o login atual está incoerente (uma credencial sem identidade, ou o contrário).",
      todo: "Abra o Claude Code e entre de novo, depois confira aqui. Até lá, a troca à mão fica bloqueada.",
    },
    "guard-paused-other": {
      why: "A troca automática está pausada pelo vigia desde {age}.",
      todo: "Troque à mão na tela Contas enquanto isso. O cca tenta se corrigir sozinho.",
    },
    "guard-watch-stopped": {
      why: "O vigia percebeu que a verificação periódica parou.",
      todo: "Ligue a verificação periódica de novo.",
    },
    "guard-watch-hung": {
      why: "O vigia percebeu que a verificação periódica travou.",
      todo: "Ligue a verificação periódica de novo.",
    },
    "guard-watch-not-measuring": {
      why: "A verificação periódica está rodando, mas não está medindo as suas contas.",
      todo: "Ligue a verificação periódica de novo.",
    },
    "router-up": {
      why: "Funcionando: o Claude Code passa por ele.",
      todo: null,
    },
    "router-not-in-use": {
      why: "Não está em uso. Ele é opcional.",
      todo: null,
    },
    "router-down": {
      why: "Está configurado, mas parado.",
      todo: "Ligue o roteador de novo.",
    },
    "router-down-pointed": {
      why: "O Claude Code está configurado para usar o roteador, mas ele está parado: as suas conversas podem falhar.",
      todo: "Ligue o roteador de novo agora.",
    },
    "read-failed": {
      why: "O cca não respondeu sobre este item.",
      todo: "Confira de novo em instantes.",
    },
  },
  reactivate: {
    auto: "Ligar a verificação periódica",
    guard: "Ligar o vigia",
    router: "Ligar o roteador",
    dialogTitle: "Mudar um serviço em segundo plano",
    dialogOn: "O cca vai deixar {name} rodando em segundo plano neste computador.",
    dialogOff: "O cca vai tirar {name} do segundo plano deste computador.",
    confirm: "Continuar",
    cancel: "Cancelar",
    close: "Fechar",
    working: "Trabalhando...",
    doneOn: "{name} está ligado.",
    doneOff: "{name} foi removido.",
    failedTitle: "Não foi possível mudar {name}",
    failed: "O cca não conseguiu. Tente de novo em instantes.",
    unsupportedTitle: "Atualize o cca para mudar isto",
    unsupported: "O cca instalado ainda não configura serviços em segundo plano por aqui.",
    dismiss: "Dispensar",
  },
  errors: {
    "cca-not-installed": "O cca não foi encontrado neste computador.",
    "cca-version-unsupported": "O cca instalado não combina com esta versão do app. Atualize o cca.",
    "environment-unavailable": "O lugar onde o cca roda não está disponível agora.",
    "timed-out": "O cca demorou demais para responder.",
    cancelled: "Foi cancelado.",
    "command-failed": "O cca não conseguiu. Tente de novo em instantes.",
    "bad-output": "O cca respondeu de um jeito que este app não entende. Atualize os dois.",
  },
};
