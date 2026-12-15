/** Avisos do app no sistema (AC-17): o que a pessoa quer receber e o que o cca já avisa por conta própria. */
import { z } from "zod";

export const NoticeKind = {
  ActiveChanged: "active-changed",
  AllBlocked: "all-blocked",
  AccountReturned: "account-returned",
} as const;
export type NoticeKind = (typeof NoticeKind)[keyof typeof NoticeKind];

export const noticePrefsSchema = z.object({
  activeChanged: z.boolean(),
  allBlocked: z.boolean(),
  accountReturned: z.boolean(),
});
export type NoticePrefs = z.infer<typeof noticePrefsSchema>;

export const notificationsViewSchema = z.object({
  prefs: noticePrefsSchema,
  /** Tipos que o `cca` já manda pelo sistema ou pelo WhatsApp: o app não os repete. */
  coveredByCca: z.array(z.enum(NoticeKind)),
  /** `prompt`: o sistema ainda não perguntou à pessoa. */
  permission: z.enum(["granted", "denied", "prompt"]),
});
export type NotificationsView = z.infer<typeof notificationsViewSchema>;
