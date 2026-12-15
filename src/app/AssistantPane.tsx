import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import type { Messages } from "../i18n";
import { Icon, IconButton, StateKind, StateView } from "../ui";

/**
 * Painel lateral do assistente, cabeçalho, conversa e campo de envio.
 * Sem `onSend` o campo fica desligado e diz por quê; a conversa (D1) entra por `children`.
 */
export function AssistantPane({
  messages,
  onClose,
  onSend,
  children,
}: {
  readonly messages: Messages;
  readonly onClose: () => void;
  readonly onSend?: (text: string) => void;
  readonly children?: ReactNode;
}) {
  const t = messages.assistant;
  const [draft, setDraft] = useState("");
  const hintId = useId();
  const enabled = onSend !== undefined;
  const canSend = enabled && draft.trim() !== "";

  const send = () => {
    if (!canSend) return;
    onSend(draft.trim());
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  return (
    <aside className="assistant" aria-label={t.title}>
      <header className="assistant__head">
        <Icon name="sparkle" />
        <h2 className="assistant__title">{t.title}</h2>
        <IconButton icon="close" label={t.close} size="sm" onClick={onClose} />
      </header>
      <div className="assistant__log" role="log" aria-live="polite">
        {children ?? (
          <StateView kind={StateKind.Empty} icon="sparkle" title={t.emptyTitle}>
            {t.emptyBody}
          </StateView>
        )}
      </div>
      <form
        className="assistant__composer"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          className="ui-textarea"
          rows={1}
          aria-label={t.composerLabel}
          aria-describedby={enabled ? undefined : hintId}
          placeholder={t.placeholder}
          value={draft}
          disabled={!enabled}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <IconButton icon="send" label={t.send} disabled={!canSend} type="submit" />
        {!enabled && (
          <p className="assistant__hint" id={hintId}>
            {t.unavailable}
          </p>
        )}
      </form>
    </aside>
  );
}
