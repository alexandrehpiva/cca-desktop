/** Texto de ajuda de cada ajuste da troca automática (pt-BR). Base: a tabela de ajustes do plano. */
import type { AutoHelp } from "./autoHelp.en";

export const autoHelpPtBR: AutoHelp = {
  thresholdPercent: {
    label: "Trocar quando o uso chegar a",
    hint: "Percentual da pior janela, a de 5 h ou a da semana, a partir do qual a conta em uso deixa de ser a preferida. Maior: menos trocas e mais risco de bater no limite. Menor: mais trocas e mais contas com folga.",
  },
  ceilingPercent: {
    label: "Teto absoluto",
    hint: "Acima deste valor a conta sai na hora, sem esperar o intervalo mínimo e sem olhar mais nada. É a rede de segurança: subir demais deixa pouca margem entre duas medidas.",
  },
  projectionHorizonMinutes: {
    label: "Sair antes: horizonte do ritmo",
    hint: "Se o consumo recente enche a conta em poucos minutos, ela sai antes de chegar ao limite. Este é quantos minutos à frente o cca olha. Maior: sai mais cedo. Útil com vários agentes ao mesmo tempo.",
  },
  projectionSafetyFactor: {
    label: "Sair antes: fator do ritmo",
    hint: "Quanto o ritmo medido é multiplicado, para contar os agentes que começam entre duas medidas. Fator 1 confia no ritmo medido sem folga; maior sai mais cedo.",
  },
  minMinutesBetweenSwaps: {
    label: "Mínimo entre trocas",
    hint: "Depois de uma troca, o cca espera este tempo antes de outra que não seja urgente. Mais baixo: mais ida e volta. Não vale para conta bloqueada nem para o teto.",
  },
  preferClass: {
    label: "Preferir contas de",
    hint: "Entre contas parecidas, escolhe a desta classe, e volta para ela quando tiver folga. Serve de desempate e de destino de volta quando há folga.",
  },
  returnMarginPercent: {
    label: "Margem para voltar à classe preferida",
    hint: "Quantos pontos abaixo do limiar uma conta da classe preferida precisa estar para o cca voltar a ela.",
  },
  minCandidateSlackPercent: {
    label: "Folga mínima do destino",
    hint: "A conta que recebe precisa ter ao menos esta folga. Em emergência, basta a folga de emergência. Mais alto: destinos mais folgados, menos opções.",
  },
  minRunwayMinutes: {
    label: "Autonomia mínima do destino",
    hint: "Não vai para uma conta que acabaria antes deste tempo, no ritmo de agora. Mais alto: evita contas pequenas com muitos agentes.",
  },
  minDestinationGainPercent: {
    label: "Diferença mínima entre contas cheias",
    hint: "Entre duas contas acima do limiar, só troca se a outra estiver pelo menos esta diferença mais leve. Evita trocar de lugar por um ponto.",
  },
  moveToFirstReturn: {
    label: "Com todas esgotadas",
    hint: "Quando nenhuma conta serve, move para a que volta primeiro, para não precisar trocar na renovação. Desligado: só espera e avisa.",
  },
  weekExpiryEnabled: {
    label: "Aproveitar a semana que está para expirar",
    hint: "Se a semana de uma conta vai renovar com sobra, ela é usada até o fim, sem esperar o limite. Desligado: a sobra da semana se perde, e o limite vale também na hora da renovação.",
  },
  harvestWeekHours: {
    label: "Janela antes da renovação",
    hint: "Quantas horas antes de a semana renovar ela passa a contar como prestes a expirar. Só vale com o interruptor acima ligado. Maior: aproveita mais cedo e mais vezes, com mais ida e volta e mais conta levada até o bloqueio. Menor: perde mais sobra.",
  },
  burnExpiring: {
    label: "Gastar a própria conta até bloquear",
    hint: "Com o interruptor da semana ligado, a conta em uso, com a semana a expirar, vai até bloquear. Desligado: a conta em uso obedece ao limite mesmo na semana a expirar, e só as outras contas continuam sendo aproveitadas.",
  },
  harvestMinSlackPercent: {
    label: "Folga mínima para aproveitar outra conta",
    hint: "Uma conta só entra no aproveitamento se sobrar ao menos isto da semana. Mais alto: aproveita só o que vale a ida.",
  },
  nearResetWeekHours: {
    label: "Perto da renovação: semana",
    hint: "Se a semana que limita renova nesta janela, a conta pode passar do limite e ficar até o teto desta regra, porque o que falta volta sozinho. É uma regra à parte, com janela própria. Anda de 5 em 5 horas, no mínimo 5 h.",
  },
  nearResetFiveHourMinutes: {
    label: "Perto da renovação: janela de 5 h",
    hint: "Se a janela de 5 h renova em até este tempo, a conta pode passar do limite e ir até o teto desta regra. Janelas maiores seguram a conta por mais tempo antes do limite.",
  },
  nearResetCeilingPercent: {
    label: "Perto da renovação: até quanto",
    hint: "Com a renovação perto, até quantos por cento a conta em uso pode ir antes de sair.",
  },
  respectManualMinutes: {
    label: "Respeitar minha troca manual",
    hint: "Depois de você trocar de conta, o cca não troca de volta por conta própria por este tempo, exceto se a conta bloquear.",
  },
  unmeasuredSwapRounds: {
    label: "Conta sem medida",
    hint: "Quantas verificações seguidas sem conseguir medir a conta em uso antes de trocá-la por uma medida com folga. Mais alto: tolera falha de medição por mais tempo.",
  },
  checkMinSeconds: {
    label: "Ritmo de checagem: o mais rápido",
    hint: "O menor tempo entre duas conferências, quando o uso está alto ou perto de uma saída. Mais rápido detecta antes e mede mais vezes.",
  },
  checkMaxSeconds: {
    label: "Ritmo de checagem: o mais lento",
    hint: "O maior tempo entre duas conferências, com a conta parada. Com tudo calmo, a cada 5 minutos.",
  },
  projectionLookbackMinutes: {
    label: "Quanto do histórico conta no ritmo",
    hint: "Quantos minutos do histórico entram no cálculo do ritmo de uso.",
  },
  safetyMarginPercent: {
    label: "Margem da projeção",
    hint: "A conta sai antes se, no ritmo atual, chegaria a 100% menos esta margem dentro do horizonte.",
  },
  projectionShortMinutes: {
    label: "Janela curta do ritmo",
    hint: "Trecho recente, em minutos, cuja inclinação conta como o ritmo de curto prazo.",
  },
  projectionMinSpanMinutes: {
    label: "Menor intervalo para medir o ritmo",
    hint: "Menor trecho, em minutos, em que o ritmo é medido. Pontos mais próximos que isto não são considerados.",
  },
  measureLatencySeconds: {
    label: "Duração de uma medição",
    hint: "Quanto tempo, no máximo, uma medição da conta em uso leva. O cca usa isso para não conferir mais rápido que isto e para se antecipar à saída.",
  },
  inactiveMeasureSeconds: {
    label: "Idade da medida das outras contas",
    hint: "As outras contas só são medidas de verdade quando os números têm mais que isto; no resto do tempo vale o que já se sabe.",
  },
  emergencySlackPercent: {
    label: "Folga do destino em emergência",
    hint: "Folga que o destino precisa ter quando a conta em uso está bloqueada, em 99% ou prestes a estourar.",
  },
  weekPerFiveHourPoint: {
    label: "Custo de um ponto de 5 h na semana",
    hint: "Na folga efetiva: quantos pontos da semana custa um ponto da janela de 5 h. O cca aprende por conta, quando o histórico é longo o bastante.",
  },
  fiveHourRenewalMinutes: {
    label: "Renovação da janela de 5 h",
    hint: "Na folga efetiva: uma janela de 5 h que renova dentro de tantos minutos conta como já renovada.",
  },
  minMeasureSeconds: {
    label: "Tempo mínimo entre medições",
    hint: "Tempo mínimo entre duas medições de verdade; uma conferência que vem antes disso usa o que já se sabe.",
  },
  unknownLoadPercentPerMinute: {
    label: "Ritmo presumido quando se desconhece a carga",
    hint: "Pontos por minuto da janela de 5 h da conta de destino que o cca presume quando não há carga conhecida e há sessões abertas. Zero: sem piso.",
  },
  swapPersistMinutes: {
    label: "Quanto uma troca urgente insiste",
    hint: "Uma troca urgente continua tentando por este tempo antes de ficar para a próxima verificação. Zero: poucas tentativas.",
  },
  swapRetryInitialMs: {
    label: "Primeira espera entre tentativas",
    hint: "Quanto o cca espera, em milissegundos, antes de tentar de novo uma troca urgente que não passou. A espera cresce a cada tentativa.",
  },
  swapRetryMaxMs: {
    label: "Maior espera entre tentativas",
    hint: "A maior espera, em milissegundos, entre as tentativas de uma troca urgente.",
  },
  urgentRecentWriteMs: {
    label: "Tolerância a login recém-usado em troca urgente",
    hint: "Quanto tempo, em milissegundos, o Claude Code precisa ter ficado sem usar o login antes de uma troca urgente. Nas outras trocas, são 10 s.",
  },
  runLockWaitSeconds: {
    label: "Espera por outra verificação em andamento",
    hint: "Quanto tempo uma verificação que chegou durante outra espera a que já está rodando terminar.",
  },
  swapSlowNotifySeconds: {
    label: "Troca lenta aparece no aviso",
    hint: "Uma troca urgente que levou ao menos este tempo é citada no aviso.",
  },
  autoMode: {
    label: "Modo de decisão",
    hint: "Como o cca escolhe a conta em uso quando nada força uma troca: o jeito Padrão ou o Balancear.",
  },
  notifyOnly: {
    label: "Só avisar, não trocar",
    hint: "Em vez de trocar, o cca avisa qual troca faria e por quê. Nenhuma troca é feita.",
  },
  "balance.spreadPoints": {
    label: "Diferença para trocar",
    hint: "Troca quando a conta em uso pesa isto a mais que a mais leve.",
  },
  "balance.floorPercent": {
    label: "Só balancear acima de",
    hint: "Abaixo desta pressão a conta em uso fica onde está.",
  },
  "balance.weekWeight": {
    label: "Peso da semana",
    hint: "Quanto o uso da semana conta na pressão da conta.",
  },
};
