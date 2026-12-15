import type { AutoUiMessages } from "./autoUi.en";

/** Textos da parte da troca automática nas configurações (pt-BR). */
export const autoUiPtBR: AutoUiMessages = {
  autoSections: {
    mode: { title: "Modo", intro: "Como a troca automática decide. Todo modo pode ser ajustado abaixo." },
    leave: {
      title: "Quando sair da conta em uso",
      intro: "O que faz o cca se afastar da conta que você está usando.",
    },
    destination: { title: "Para onde ir", intro: "Como o cca escolhe a conta que passa a ser usada." },
    week: {
      title: "Semana que está para expirar",
      intro: "Usar o que a semana ainda tem antes de ela renovar.",
    },
    manual: { title: "Minha escolha manual", intro: "O que o cca faz depois que você troca de conta." },
    pace: {
      title: "Ritmo e avisos",
      intro: "De quanto em quanto tempo o cca confere e quanta paciência tem com uma medida que falta.",
    },
  },
  mode: {
    legend: "Modo da troca automática",
    labels: {
      default: "Padrão",
      max: "Aproveitar ao máximo",
      cautious: "Cauteloso",
      balance: "Balancear",
      "notify-only": "Só avisar",
      custom: "Personalizado",
    },
    help: {
      default:
        'Padrão: fica na conta em uso enquanto ela tem folga. Quando a pior janela dela (a de 5 h ou a da semana) chega a {threshold}%, passa para outra conta com folga, e só volta a trocar depois de {interval} min, a não ser que a conta bloqueie ou chegue perto do limite. Se o ritmo de uso indica que a conta encheria em poucos minutos, ela sai antes. Se a janela dela está para renovar, ela fica até perto do limite, porque o que falta volta sozinho. Com "Aproveitar a semana que está para expirar" ligado, o que ia expirar é gasto primeiro.',
      max: "Aproveitar ao máximo: sai mais tarde e gasta mais de cada conta, para quem trabalha sozinho e aceita bater no limite de vez em quando. Você pode ajustar cada valor abaixo.",
      cautious:
        "Cauteloso: sai mais cedo e se antecipa mais ao ritmo de uso. Para muitas sessões ao mesmo tempo. Você pode ajustar cada valor abaixo.",
      balance:
        "Balancear: divide o uso entre as contas para que fiquem com consumo parecido e folga nas duas janelas, a de 5 h e a da semana.",
      "notify-only": "Só avisar: não troca de conta; o cca avisa qual troca faria e por quê.",
      custom: "Personalizado: os valores abaixo formam uma combinação sua, diferente dos modos prontos.",
    },
    chosenNote: 'Escolher um modo não altera as opções de "Semana que está para expirar", mais abaixo.',
  },
  balance: {
    title: "Balancear",
    intro:
      "Passa para a conta mais leve quando a conta em uso pesa bem mais que ela, para as contas ficarem com consumo parecido.",
    weekNote:
      'Com "Aproveitar a semana que está para expirar" ligado, a conta cuja semana está para renovar é usada primeiro, antes de equilibrar as outras. Desligado, o equilíbrio vale para todas as contas.',
  },
  week: {
    switchLabel: "Aproveitar a semana que está para expirar",
    switchHint: "Usa o que sobra da semana antes de ela renovar.",
    windowLabel: "Janela antes da renovação",
    decrease: "Menos {step}",
    increase: "Mais {step}",
    stepHint: "De {step} em {step} h, mínimo {min} h.",
    shareHint: "{hours} h equivale a {percent}% da semana de 168 h.",
    shareWhole: "{hours} h cobre a semana inteira de 168 h.",
    infoLarge:
      "Uma janela longa cobre boa parte da semana, então a conta passa a ser aproveitada mais cedo e com mais frequência.",
    disabledKept:
      "Desativado enquanto o interruptor acima estiver desligado. O valor de {hours} h fica guardado.",
    effectOn:
      "Efeito: a conta cuja semana renova em até {hours} h e ainda tem sobra é usada até bloquear; as outras contas nessa situação são usadas antes das demais.",
    effectOff:
      "Efeito: a semana que vai expirar não recebe tratamento especial. A conta em uso sai ao chegar a {threshold}%, mesmo com a semana prestes a renovar, e as outras contas são escolhidas pela ordem normal.",
    nearTitle: "Perto da renovação (vale com o interruptor ligado ou desligado)",
    nearFiveHour: "Janela de 5 h: se ela renova em até {minutes} min, a conta fica em uso até {ceiling}%.",
    nearWeekLabel: "Semana: em até",
    nearWeekHint: "Se a semana que limita renova nesta janela, a conta fica até {ceiling}%.",
  },
  manual: {
    switchLabel: "Respeitar minha troca manual",
    switchHint:
      "Depois de você trocar de conta, o cca não troca de volta por conta própria por este tempo, exceto se a conta bloquear.",
    minutesLabel: "Por quanto tempo",
    minutesHint: "Vale só com a opção acima ligada.",
    offNote: "Desligado: o cca pode trocar de volta a qualquer momento.",
  },
  fieldMeta: {
    defaultIs: "Padrão: {value}",
    on: "ligado",
    off: "desligado",
    restore: "Restaurar o padrão",
    units: {
      percent: "%",
      minutes: "min",
      hours: "h",
      seconds: "s",
      ms: "ms",
      points: "pontos",
      times: "x",
      runs: "verificações",
    },
  },
  sim: {
    button: "Ver o efeito com estes valores",
    running: "Simulando com estes valores",
    nothingSaved: "Isto é só uma simulação. Nada foi salvo.",
    decisionTitle: "O que o cca faria agora",
    fixFirst: "Corrija antes os campos apontados acima.",
    errorTitle: "Não foi possível simular agora",
    errorUnsupported: "O cca instalado ainda não simula. Atualize o cca e tente de novo.",
    errorGeneric: "O cca não conseguiu simular. Tente de novo em instantes.",
    retry: "Tentar de novo",
    actions: {
      swap: "Trocaria para {to}.",
      keep: "Manteria {from}.",
      wait: "Esperaria: nenhuma conta serve agora.",
      unknown: "O cca não indicou uma ação que dê para descrever aqui.",
    },
    because: "Por quê: {reason}",
    reasons: {
      "no-active-account": "Não há conta em uso agora.",
      "active-not-measured": "A conta em uso ainda não foi medida.",
      "exit-unmeasured":
        "A conta em uso ficou sem medida vezes demais, então sairia para uma medida com folga.",
      "active-within-limit": "A conta em uso está dentro do limite.",
      "active-reserved": "A conta em uso está reservada e não sai.",
      "min-interval": "Houve uma troca há pouco, então espera o intervalo mínimo.",
      "exit-threshold": "A conta em uso passou do limiar.",
      "exit-blocked": "A conta em uso está bloqueada.",
      "exit-ceiling": "A conta em uso passou do teto.",
      "exit-projected": "No ritmo de agora, a conta em uso chegaria ao limite em poucos minutos.",
      "return-preferred": "Volta para a classe preferida, que tem folga.",
      "no-candidate": "Nenhuma outra conta serve agora.",
      "no-lighter": "Nenhuma outra conta está mais leve.",
      "stay-near-reset": "A renovação está perto, então a conta em uso fica até o teto desta regra.",
      "burn-expiring": "A semana da conta em uso está para expirar, então ela vai até bloquear.",
      "all-spent": "Todas as contas estão esgotadas.",
      "harvest-expiring": "A semana de outra conta está para expirar com sobra, então ela é usada primeiro.",
      "harvest-return": "Volta para a conta de antes, depois de usar a semana que ia expirar.",
      "guard-paused": "O vigia pausou a troca automática.",
      "balance-spread":
        "A conta em uso pesa bem mais que a mais leve, então o Balancear move para a mais leve.",
      "priority-hold": "Uma prioridade está segurando esta conta.",
      "priority-enter": "Passa para a conta priorizada.",
      "priority-return": "A janela de 5 h da conta priorizada reabriu, então volta para ela.",
      "priority-ended": "A prioridade acabou.",
      "priority-blocked-by-folder": "A política de pastas não permite a conta priorizada aqui.",
      "manual-swap-respected": "Você trocou de conta há pouco, então a conta fica em uso por um tempo.",
      unknown: "O cca decidiu por um motivo que não dá para detalhar aqui.",
    },
  },
};
