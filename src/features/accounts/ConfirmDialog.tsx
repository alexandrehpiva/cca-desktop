import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ConfirmRequired } from "../../contracts/accounts";
import { Banner, BannerTone, Button, Dialog } from "../../ui";
import { fill } from "../status/format";
import { findConfirmationMethod } from "./confirmation";
import type { AccountsMessages } from "./messages";

const SECOND = 1000;

/** Segundos que faltam para o pedido expirar; conta a partir do momento em que o pedido chegou. */
function useSecondsLeft(request: ConfirmRequired | null): number | null {
  const [left, setLeft] = useState<number | null>(null);
  const requestId = request?.requestId ?? null;
  const total = request?.timeoutSeconds ?? 0;

  useEffect(() => {
    if (requestId === null) {
      setLeft(null);
      return;
    }
    const deadline = Date.now() + total * SECOND;
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / SECOND)));
    tick();
    const timer = setInterval(tick, SECOND);
    return () => clearInterval(timer);
  }, [requestId, total]);

  return left;
}

function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function textFor<T extends Record<string, string>>(table: T, key: string): string {
  return (table as Record<string, string>)[key] ?? table.unknown ?? "";
}

/** O que outra função acrescenta ao texto de uma confirmação: um título próprio, o corpo no lugar do resumo do cca ou uma frase a mais. */
export interface ConfirmExtra {
  readonly title?: string;
  /** No lugar da frase de abertura e do resumo que o cca mandou. */
  readonly content?: ReactNode;
  /** Uma frase a mais, depois da abertura (por exemplo, o que a troca encerra). */
  readonly note?: string;
}

/**
 * Diálogo de confirmação de uma ação sensível. Mostra o que o cca descreveu, o prazo e os botões do método que o
 * cca anunciou. A resposta só sai por um clique: nada confirma sozinho, e fechar o diálogo (Esc, fundo ou X) é recusar.
 */
export function ConfirmDialog({
  request,
  messages,
  onDecide,
  extra,
}: {
  readonly request: ConfirmRequired | null;
  readonly messages: AccountsMessages;
  readonly onDecide: (approve: boolean) => void;
  readonly extra?: ConfirmExtra | undefined;
}) {
  const left = useSecondsLeft(request);
  const focus = useRef<HTMLButtonElement>(null);
  const requestId = request?.requestId ?? null;

  // O foco entra no diálogo, no botão que recusa; o diálogo nativo prende o Tab lá dentro.
  useEffect(() => {
    if (requestId === null) return;
    const frame = requestAnimationFrame(() => focus.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [requestId]);

  const method = request === null ? undefined : findConfirmationMethod(request.method);
  const expired = left === 0;
  const action = request?.action ?? "unknown";

  return (
    <Dialog
      open={request !== null}
      title={extra?.title ?? textFor(messages.confirm.title, action)}
      onClose={() => onDecide(false)}
      closeLabel={messages.actions.close}
      footer={
        request === null ? null : method === undefined ? (
          <Button ref={focus} onClick={() => onDecide(false)}>
            {messages.confirm.cancel}
          </Button>
        ) : (
          <method.Controls
            request={request}
            messages={messages}
            expired={expired}
            onDecide={onDecide}
            initialFocus={focus}
          />
        )
      }
    >
      {request !== null && (
        <div className="accounts-confirm">
          {extra?.content ?? (
            <>
              <p>{textFor(messages.confirm.lead, action)}</p>
              {extra?.note !== undefined && <p className="accounts-confirm__note">{extra.note}</p>}
              {request.summary !== "" && (
                <p className="accounts-confirm__detail">
                  <span className="accounts-confirm__detail-label">{messages.confirm.details}</span>
                  <span>{request.summary}</span>
                </p>
              )}
            </>
          )}
          {method === undefined && (
            <Banner tone={BannerTone.Warning}>{messages.confirm.methodUnsupported}</Banner>
          )}
          {left !== null && (
            <p
              className="accounts-confirm__timer"
              role="timer"
              aria-live="off"
              data-expired={expired || undefined}
            >
              {expired ? messages.confirm.expired : fill(messages.confirm.expiresIn, { time: clock(left) })}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
