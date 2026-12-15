/** Eventos da conversa com o assistente, entregues pela camada nativa à tela. */
export type AssistantEvent =
  | { readonly type: "text-delta"; readonly text: string }
  | { readonly type: "tool-started"; readonly callId: string; readonly tool: string }
  | { readonly type: "tool-finished"; readonly callId: string; readonly failed: boolean }
  | { readonly type: "approval-required"; readonly approval: ApprovalRequest }
  | { readonly type: "turn-finished"; readonly failed: boolean };

export interface ApprovalRequest {
  readonly approvalId: string;
  readonly tool: string;
  /** Montado pelo app a partir dos argumentos, nunca pelo texto do modelo. */
  readonly arguments: Readonly<Record<string, string | number | boolean>>;
}
