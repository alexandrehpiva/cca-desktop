/**
 * O que a prioridade oferece às telas: o estado lido, a contagem local e os atos (iniciar, estender, encerrar).
 * O quadro das contas (`AccountsFrame`) monta e fornece; os componentes só leem. Sem quadro, ou com um cca sem a função
 * `priority`, o valor é `ABSENT` e nenhum componente da prioridade aparece.
 */
import { createContext, useContext } from "react";
import type { PriorityRun, PriorityStatus } from "../../contracts/priority";
import { Locale } from "../../i18n";

/** A última prioridade que terminou e que a pessoa ainda não dispensou. */
export interface EndedPriority {
  readonly accountId: string;
  readonly at: string;
  readonly reason: string;
}

export interface PriorityState {
  /** O app tem a porta e o cca oferece a função: os botões e o banner existem. */
  readonly supported: boolean;
  /** O app tem a porta, mas o cca é antigo demais: só a dica "atualize o cca" aparece. */
  readonly outdated: boolean;
  readonly status: PriorityStatus | null;
  readonly run: PriorityRun | null;
  /** Segundos que faltam, contados no relógio local a partir de `until`; 0 sem prioridade. */
  readonly secondsLeft: number;
  /** `true` ligada, `false` desligada, `null` quando ainda não se sabe (nunca bloqueia o botão). */
  readonly autoSwapOn: boolean | null;
  /** `true` quando o cca retoma sozinho as sessões que um limite parou; `null` quando não se sabe. */
  readonly wakeResumes: boolean | null;
  /** Uma operação está em andamento. */
  readonly busy: boolean;
  readonly locale: Locale;
  readonly timeZone: string | undefined;
  /** Milissegundos do relógio local, atualizado a cada segundo enquanto há prioridade. */
  readonly now: number;
  readonly ended: EndedPriority | null;
  readonly detailsOpen: boolean;
  start(accountId: string, minutes: number, stopAtPercent: number | null): void;
  extend(minutes: number): void;
  stop(): void;
  dismissEnded(): void;
  openDetails(): void;
  closeDetails(): void;
}

const noop = () => undefined;

export const ABSENT: PriorityState = {
  supported: false,
  outdated: false,
  status: null,
  run: null,
  secondsLeft: 0,
  autoSwapOn: null,
  wakeResumes: null,
  busy: false,
  locale: Locale.PtBr,
  timeZone: undefined,
  now: 0,
  ended: null,
  detailsOpen: false,
  start: noop,
  extend: noop,
  stop: noop,
  dismissEnded: noop,
  openDetails: noop,
  closeDetails: noop,
};

export const PriorityContext = createContext<PriorityState>(ABSENT);

export function usePriorityState(): PriorityState {
  return useContext(PriorityContext);
}
