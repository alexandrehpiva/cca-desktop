/** Porta dos avisos do sistema. Quem observa o cca e envia a notificação é o lado nativo; a tela só escolhe. */
import type { Result } from "../contracts/gateway";
import {
  type NoticePrefs,
  type NotificationsView,
  notificationsViewSchema,
} from "../contracts/notifications";
import { callNative } from "./call";
import { type NativeInvoke, nativeInvoke } from "./runtime";

export interface NotificationsPort {
  read(): Promise<Result<NotificationsView>>;
  write(prefs: NoticePrefs): Promise<Result<NotificationsView>>;
}

export function createNotificationsPort(invoke: NativeInvoke = nativeInvoke): NotificationsPort {
  return {
    read: () => callNative(invoke, "notifications_state", notificationsViewSchema),
    write: (prefs) => callNative(invoke, "notifications_set", notificationsViewSchema, { prefs }),
  };
}
