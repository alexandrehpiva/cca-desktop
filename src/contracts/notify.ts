/**
 * Para onde vão os avisos do cca: `cca notify status --json` e `cca notify test --json` (versão 1, função
 * `notify-config`). Códigos desconhecidos continuam lidos e a tela os mostra com o texto genérico.
 */
import { z } from "zod";

/** Canal que a pessoa escolhe (`notify.channel`). */
export const NotifyChannel = {
  Auto: "auto",
  WhatsApp: "whatsapp",
  System: "os",
  None: "none",
} as const;
export type NotifyChannel = (typeof NotifyChannel)[keyof typeof NotifyChannel];

/** Caminho que um aviso faz de fato: o programa, o WhatsApp, o sistema ou só o registro (`fallback`). */
export const NotifyRoute = {
  Command: "command",
  WhatsApp: "whatsapp",
  System: "os",
  Fallback: "fallback",
} as const;
export type NotifyRoute = (typeof NotifyRoute)[keyof typeof NotifyRoute];

/** Estado do WhatsApp em `notify status`. */
export const WhatsAppState = {
  Ready: "ready",
  Skipped: "skipped",
  NotInstalled: "not-installed",
  Unsupported: "unsupported",
  StatusFailed: "status-failed",
  NotConnected: "not-connected",
  SendFailed: "send-failed",
} as const;
export type WhatsAppState = (typeof WhatsAppState)[keyof typeof WhatsAppState];

const route = z.enum(NotifyRoute);

const osPartSchema = z.object({ available: z.boolean() });

export const notifyStatusSchema = z.object({
  version: z.literal(1),
  settings: z.object({
    command: z.array(z.string()).nullable(),
    channel: z.string(),
    kinds: z.record(z.string(), z.boolean()).optional(),
    dialogTimeoutSeconds: z.number().optional(),
  }),
  /** Um estado que o app não conhece vem como texto e a tela o descreve de forma genérica. */
  whatsapp: z.string(),
  os: z.object({ notification: osPartSchema, dialog: osPartSchema.optional() }).nullable(),
  wouldUse: route,
});
export type NotifyStatus = z.infer<typeof notifyStatusSchema>;

/** Resultado do aviso de teste. `errorCode` só tem os dois valores do contrato; outro vira falha genérica. */
export const NotifyTestError = {
  CommandFailed: "command-failed",
  NotDelivered: "not-delivered",
} as const;
export type NotifyTestError = (typeof NotifyTestError)[keyof typeof NotifyTestError];

export const notifyTestSchema = z.object({
  version: z.literal(1),
  wouldUse: route,
  sentThrough: route.nullable(),
  failed: z.boolean(),
  delivered: z.boolean(),
  errorCode: z.string().nullable(),
});
export type NotifyTest = z.infer<typeof notifyTestSchema>;

/** Por que o cca recusou o programa. O cca só manda a frase em inglês; o app a reconhece e escreve a sua. */
export const NotifyCommandProblem = {
  NotAList: "not-a-list",
  TooManyItems: "too-many-items",
  EmptyItem: "empty-item",
  ItemTooLong: "item-too-long",
  HiddenCharacters: "hidden-characters",
  RelativePath: "relative-path",
  NotExecutable: "not-executable",
  NotOnPath: "not-on-path",
  Unknown: "unknown",
} as const;
export type NotifyCommandProblem = (typeof NotifyCommandProblem)[keyof typeof NotifyCommandProblem];

const PROBLEM_MARKERS: readonly (readonly [string, NotifyCommandProblem])[] = [
  ["at most", NotifyCommandProblem.TooManyItems],
  ["is not empty", NotifyCommandProblem.EmptyItem],
  ["is longer than", NotifyCommandProblem.ItemTooLong],
  ["line break or a character", NotifyCommandProblem.HiddenCharacters],
  ["absolute path or a bare name", NotifyCommandProblem.RelativePath],
  ["does not exist or is not an executable", NotifyCommandProblem.NotExecutable],
  ["not found in the path", NotifyCommandProblem.NotOnPath],
  ["json", NotifyCommandProblem.NotAList],
  ["list", NotifyCommandProblem.NotAList],
];

/** Reconhece o motivo na frase do cca (sem diferenciar maiúsculas). Frase desconhecida: `unknown`. */
export function notifyCommandProblemOf(detail: string | null): NotifyCommandProblem {
  const text = (detail ?? "").toLowerCase();
  return PROBLEM_MARKERS.find(([marker]) => text.includes(marker))?.[1] ?? NotifyCommandProblem.Unknown;
}
