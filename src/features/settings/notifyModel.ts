/** Regras de apresentação de "Para onde vão os avisos": o que a leitura do cca diz, em palavras da tela. */
import {
  NotifyChannel,
  type NotifyStatus,
  type NotifyTest,
  NotifyTestError,
  WhatsAppState,
} from "../../contracts/notify";
import type { SettingsMessages } from "./messages";

/** O canal como a tela o conhece; um valor que o app não conhece volta ao automático. */
export function channelOf(value: string): NotifyChannel {
  return (Object.values(NotifyChannel) as string[]).includes(value)
    ? (value as NotifyChannel)
    : NotifyChannel.Auto;
}

/** Os motivos de o WhatsApp e a notificação do sistema não estarem disponíveis agora, na ordem da tela. */
export function unavailableChannels(
  status: NotifyStatus,
  text: SettingsMessages["notify"]["now"],
): readonly { readonly name: string; readonly reason: string }[] {
  const lines: { name: string; reason: string }[] = [];
  if (status.whatsapp !== WhatsAppState.Ready) {
    const known = text.whatsapp as Readonly<Record<string, string>>;
    lines.push({ name: text.whatsappName, reason: known[status.whatsapp] ?? text.whatsapp.other });
  }
  if (status.os === null || !status.os.notification.available) {
    lines.push({ name: text.systemName, reason: text.system });
  }
  return lines;
}

export type TestResult =
  | { readonly kind: "delivered"; readonly text: string }
  | { readonly kind: "problem"; readonly text: string };

/** O resultado de `notify test` em palavras: por onde foi entregue, ou por que não foi. */
export function describeTest(report: NotifyTest, text: SettingsMessages["notify"]["test"]): TestResult {
  if (report.errorCode === NotifyTestError.CommandFailed)
    return { kind: "problem", text: text.commandFailed };
  if (report.errorCode === NotifyTestError.NotDelivered || (!report.delivered && report.errorCode === null)) {
    return { kind: "problem", text: text.notDelivered };
  }
  if (report.errorCode !== null || report.failed) return { kind: "problem", text: text.failedOther };
  const via = report.sentThrough;
  if (report.delivered && via !== null && via !== "fallback") {
    return { kind: "delivered", text: text.delivered[via] };
  }
  return { kind: "problem", text: text.notDelivered };
}

/** O programa e os argumentos como a pessoa os digitou: o programa numa linha e um argumento por linha. */
export function argvFromForm(program: string, argumentsText: string): readonly string[] {
  const args = argumentsText
    .split("\n")
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim() !== "");
  return [program.trim(), ...args];
}

export function formFromArgv(argv: readonly string[] | null): { program: string; args: string } {
  if (argv === null) return { program: "", args: "" };
  const [program = "", ...rest] = argv;
  return { program, args: rest.join("\n") };
}
