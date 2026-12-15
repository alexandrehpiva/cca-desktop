import type { Locale } from "../../i18n";
import { fill } from "../status/format";
import { autoSwapMessagesFor } from "./messages";
import { modeText, nextCheckText } from "./model";
import type { AutoSwapLineState } from "./useAutoSwap";

/** Linha de estado do painel da bandeja (AC-51): "Troca automática: ligada, modo Padrão · próxima avaliação em 38 s". */
export function AutoSwapLine({
  line,
  locale,
  now,
}: {
  readonly line: AutoSwapLineState | null;
  readonly locale: Locale;
  readonly now: Date;
}) {
  // Sem leitura do ajuste não se diz "ligada" nem "desligada": a linha some em vez de afirmar algo sem prova.
  if (line === null || line.enabled === null) return null;
  const messages = autoSwapMessagesFor(locale);
  let text: string;
  if (!line.enabled) {
    text = messages.tray.off;
  } else {
    const mode = modeText(messages, line.mode);
    text =
      line.nextCheckAt === null
        ? fill(messages.tray.onNoNext, { mode })
        : fill(messages.tray.on, { mode, next: nextCheckText(messages, line.nextCheckAt, now) });
  }
  return <p className="panel-autoswap">{text}</p>;
}
