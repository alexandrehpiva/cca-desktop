/**
 * Confirmação de uma ação que dá mais poder ao cca (modo do app, docs do protocolo): quem decide é a pessoa,
 * por um botão numa janela. O cca descreve a ação em `summary`; o app só mostra e devolve a decisão.
 * A janela é uma só, a da área de contas (`WithConfirmation` em `features/accounts`); aqui fica só a forma
 * como as Configurações a pedem.
 */
export const ConfirmDecision = { Approve: "approve", Deny: "deny" } as const;
export type ConfirmDecision = (typeof ConfirmDecision)[keyof typeof ConfirmDecision];

export interface ConfirmationRequest {
  /** Ação como o cca a nomeia; um código novo continua válido (a janela usa `summary`). */
  readonly action: string;
  /** Frase do cca, em inglês, que descreve o que vai acontecer. */
  readonly summary: string;
  /** Como a pessoa concorda; hoje só `button`. */
  readonly method: string;
  /** Prazo que o cca dá para responder. */
  readonly timeoutSeconds: number;
}

/**
 * Quem mostra a janela e devolve a decisão. Fechar a janela sem decidir é `deny`; `signal` avisa que o pedido
 * acabou (prazo, cancelamento) e a janela deve sair da tela.
 */
export interface ConfirmationPort {
  confirm(request: ConfirmationRequest, signal: AbortSignal): Promise<ConfirmDecision>;
}
