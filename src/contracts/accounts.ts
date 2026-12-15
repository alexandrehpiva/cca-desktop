/**
 * Cadastro, troca e gerência de contas pelo modo do app do cca (docs/contract-cca.md e o APP-PROTOCOL.md do cca).
 * O nativo conversa com o cca e entrega à tela estes eventos já limpos: sem nonce, sem código, sem texto desconhecido.
 */
import { z } from "zod";
import type { AccountClass } from "./status";

/** O que a tela pede. Nunca um argumento: o nativo valida e monta o comando. */
export type AccountOperation =
  | { readonly kind: "swap"; readonly id: string }
  | { readonly kind: "undo" }
  | {
      readonly kind: "add";
      readonly id: string;
      readonly label: string | null;
      readonly class: AccountClass | null;
      readonly replace: boolean;
    }
  | { readonly kind: "rename"; readonly id: string; readonly label: string }
  | { readonly kind: "set-class"; readonly id: string; readonly class: AccountClass }
  | { readonly kind: "remove"; readonly id: string }
  /** Liga ou desliga o uso da conta como destino da troca automática. Sem confirmação; pede o recurso `auto-modes`. */
  | { readonly kind: "set-auto-swap"; readonly id: string; readonly enabled: boolean }
  /** Muda um ajuste do cca (Configurações). O valor vai como texto; o cca valida. */
  | { readonly kind: "settings-set"; readonly key: string; readonly value: string }
  /** Troca a política de pastas inteira (Configurações). */
  | { readonly kind: "policy-set"; readonly policy: Readonly<Record<string, unknown>> }
  /** Prioriza uma conta por um tempo (minutos, de 15 a 4320). Pede a confirmação por botão (`priority-start`). */
  | {
      readonly kind: "priority-start";
      readonly id: string;
      readonly minutes: number;
      /** Percentual da janela de 5 h em que a prioridade solta a conta; `null` deixa o padrão do cca (100). */
      readonly stopAtPercent: number | null;
    }
  /** Encerra a prioridade que está rodando. Não pede confirmação. */
  | { readonly kind: "priority-stop" }
  /** Estende a prioridade em minutos, até 72 h a partir de agora. Não pede confirmação. */
  | { readonly kind: "priority-extend"; readonly minutes: number };

/** O que o cca quer que a pessoa permita (códigos estáveis do protocolo). */
export const ConfirmAction = {
  Swap: "swap",
  Undo: "undo",
  AccountAdd: "account-add",
  AccountReplace: "account-replace",
  AccountRemove: "account-remove",
  AutoSwapEnable: "auto-swap-enable",
  SettingsGrant: "settings-grant",
  PriorityStart: "priority-start",
  /** O programa que recebe os avisos do cca (`notify.command`). */
  NotifyCommand: "notify-command",
} as const;

export const sessionEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("confirm-required"),
    requestId: z.number().int().nonnegative(),
    method: z.string(),
    action: z.string(),
    summary: z.string(),
    timeoutSeconds: z.number().int().positive(),
  }),
  z.object({ kind: z.literal("confirmed") }),
  z.object({
    kind: z.literal("started"),
    id: z.string(),
    label: z.string(),
    class: z.string().nullable(),
    replace: z.boolean(),
    steps: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("browser-url"),
    purpose: z.string(),
    url: z.string(),
    host: z.string(),
    opened: z.boolean(),
  }),
  z.object({ kind: z.literal("code-required"), purpose: z.string(), optional: z.boolean() }),
  z.object({ kind: z.literal("code-received"), purpose: z.string() }),
  z.object({ kind: z.literal("measurement-login") }),
  z.object({
    kind: z.literal("stored"),
    id: z.string(),
    label: z.string(),
    class: z.string().nullable(),
    replaced: z.boolean(),
  }),
  z.object({ kind: z.literal("failed"), stage: z.string(), code: z.string(), message: z.string() }),
]);
export type SessionEvent = z.infer<typeof sessionEventSchema>;
export type ConfirmRequired = Extract<SessionEvent, { kind: "confirm-required" }>;

export const sessionEndSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("completed"), result: z.record(z.string(), z.unknown()) }),
  z.object({
    status: z.literal("failed"),
    ccaCode: z.string().nullable(),
    reason: z.string().nullable(),
    message: z.string().nullable(),
  }),
  z.object({ status: z.literal("cancelled") }),
  z.object({ status: z.literal("timed-out") }),
]);
export type SessionEnd = z.infer<typeof sessionEndSchema>;

/** Mesmos termos do diário do cca. */
export const swapResultSchema = z.object({
  outcome: z.enum(["committed", "noop", "refused", "rolled_back", "restore_failed", "restored"]),
  from: z.string().nullable(),
  to: z.string().nullable(),
  journalId: z.string().nullable(),
  messages: z.array(z.string()),
});
export type SwapResult = z.infer<typeof swapResultSchema>;

export const claudeProbeSchema = z.object({
  installed: z.boolean(),
  version: z.string().nullable(),
});
export type ClaudeProbe = z.infer<typeof claudeProbeSchema>;
