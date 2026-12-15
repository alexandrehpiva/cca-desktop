import type { ReactNode } from "react";
import { Button, ButtonVariant } from "./Button";
import { Icon } from "./Icon";

export const MessageRole = { User: "user", Assistant: "assistant" } as const;
export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];

/** Mensagem da conversa. O papel aparece para leitor de tela; para quem vê, o alinhamento e o fundo dizem. */
export function ChatMessage({
  role,
  roleLabel,
  children,
}: {
  readonly role: MessageRole;
  readonly roleLabel: string;
  readonly children: ReactNode;
}) {
  return (
    <article className={`ui-message ui-message--${role}`}>
      <span className="sr-only">{roleLabel}</span>
      <div className="ui-message__bubble">{children}</div>
    </article>
  );
}

export interface ApprovalLabels {
  readonly heading: string;
  readonly allow: string;
  readonly deny: string;
}

/**
 * Cartão de aprovação: montado pelo app a partir da ação e dos argumentos, nunca pelo texto do modelo.
 * Nada acontece até a pessoa escolher.
 */
export function ApprovalCard({
  action,
  args,
  labels,
  onDecide,
}: {
  readonly action: string;
  readonly args: readonly (readonly [string, string])[];
  readonly labels: ApprovalLabels;
  readonly onDecide: (allowed: boolean) => void;
}) {
  return (
    <section className="ui-approval" aria-label={labels.heading}>
      <div className="ui-approval__head">
        <Icon name="shield" />
        {labels.heading}
      </div>
      <div className="ui-approval__action">{action}</div>
      <dl className="ui-approval__args">
        {args.map(([name, value]) => (
          <div key={name} className="ui-approval__pair">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="ui-approval__buttons">
        <Button variant={ButtonVariant.Primary} size="sm" onClick={() => onDecide(true)}>
          {labels.allow}
        </Button>
        <Button size="sm" onClick={() => onDecide(false)}>
          {labels.deny}
        </Button>
      </div>
    </section>
  );
}
