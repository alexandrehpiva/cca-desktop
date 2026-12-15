import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import type { ConfirmRequired } from "../../contracts/accounts";
import {
  type ConfirmationPort,
  type ConfirmationRequest,
  ConfirmDecision,
} from "../../contracts/confirmation";
import type { Locale } from "../../i18n";
import { ConfirmDialog } from "./ConfirmDialog";
import { accountsMessagesFor } from "./messages";

/**
 * A mesma janela de confirmação das contas (Confirmar/Cancelar, primeiro foco em Cancelar, Esc nega, contagem
 * do prazo) para quem pede a confirmação por fora do fluxo de contas, como as Configurações. Entrega a quem
 * está dentro uma porta `ConfirmationPort`; o nonce nunca passa por aqui, só o número do pedido.
 */
export function WithConfirmation({
  locale,
  children,
}: {
  readonly locale: Locale;
  readonly children: (confirmation: ConfirmationPort) => ReactNode;
}) {
  const messages = accountsMessagesFor(locale);
  const [request, setRequest] = useState<ConfirmRequired | null>(null);
  const resolver = useRef<((decision: ConfirmDecision) => void) | null>(null);
  const sequence = useRef(0);

  const settle = useCallback((decision: ConfirmDecision) => {
    resolver.current?.(decision);
    resolver.current = null;
    setRequest(null);
  }, []);

  const port = useMemo<ConfirmationPort>(
    () => ({
      confirm: (asked: ConfirmationRequest, signal: AbortSignal) =>
        new Promise<ConfirmDecision>((resolve) => {
          // Uma pergunta nova nunca fica por baixo de uma antiga: a antiga é negada.
          resolver.current?.(ConfirmDecision.Deny);
          resolver.current = resolve;
          sequence.current += 1;
          const mine = sequence.current;
          setRequest({ kind: "confirm-required", requestId: mine, ...asked });
          signal.addEventListener(
            "abort",
            () => {
              if (sequence.current === mine && resolver.current === resolve) settle(ConfirmDecision.Deny);
            },
            { once: true },
          );
        }),
    }),
    [settle],
  );

  return (
    <>
      {children(port)}
      <ConfirmDialog
        request={request}
        messages={messages}
        onDecide={(approve) => settle(approve ? ConfirmDecision.Approve : ConfirmDecision.Deny)}
      />
    </>
  );
}
