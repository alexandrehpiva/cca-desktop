import { describe, expect, it } from "vitest";
import notifyOs from "../contracts/fixtures/notify-status-os.v1.json" with { type: "json" };
import notifyTerminal from "../contracts/fixtures/notify-status-terminal.v1.json" with { type: "json" };
import notifyWhatsApp from "../contracts/fixtures/notify-status-whatsapp.v1.json" with { type: "json" };
import testCommandFailed from "../contracts/fixtures/notify-test-command-failed.v1.json" with {
  type: "json",
};
import testFallback from "../contracts/fixtures/notify-test-fallback-not-delivered.v1.json" with {
  type: "json",
};
import testOs from "../contracts/fixtures/notify-test-os.v1.json" with { type: "json" };
import testWhatsApp from "../contracts/fixtures/notify-test-whatsapp.v1.json" with { type: "json" };
import getWithProgram from "../contracts/fixtures/settings-get-notify-command.v1.json" with { type: "json" };
import schemaModes from "../contracts/fixtures/settings-schema-modes.v1.json" with { type: "json" };
import {
  commandArgv,
  commandValueText,
  settingChangeSchema,
  settingsSchemaReportSchema,
  settingsValuesReportSchema,
} from "../src/contracts/ccaSettings";
import {
  NotifyCommandProblem,
  notifyCommandProblemOf,
  notifyStatusSchema,
  notifyTestSchema,
} from "../src/contracts/notify";
import { settingsEn } from "../src/features/settings/i18n.en";
import { settingsPtBR } from "../src/features/settings/i18n.pt-BR";
import { needsConfirmation } from "../src/features/settings/model";
import {
  argvFromForm,
  channelOf,
  describeTest,
  formFromArgv,
  unavailableChannels,
} from "../src/features/settings/notifyModel";

describe("notify contract (AC-56)", () => {
  it("given the status fixtures, when parsed, then each shape is read", () => {
    for (const fixture of [notifyOs, notifyTerminal, notifyWhatsApp]) {
      expect(notifyStatusSchema.safeParse(fixture).success).toBe(true);
    }
  });

  it("given the test fixtures, when parsed, then each shape is read", () => {
    for (const fixture of [testOs, testWhatsApp, testFallback, testCommandFailed]) {
      expect(notifyTestSchema.safeParse(fixture).success).toBe(true);
    }
  });

  it("given the schema with the program setting, when parsed, then a null default and the requiredUnless rule are read", () => {
    const report = settingsSchemaReportSchema.parse(schemaModes);
    const spec = report.settings.find((item) => item.key === "notify.command");

    expect(spec?.kind).toBe("command");
    expect(needsConfirmation(spec as NonNullable<typeof spec>, '["/bin/x"]')).toBe(true);
    expect(needsConfirmation(spec as NonNullable<typeof spec>, "")).toBe(false);
  });

  it("given values with a program, when parsed, then the list is read back as the program and arguments", () => {
    const report = settingsValuesReportSchema.parse(getWithProgram);
    const entry = report.settings.find((item) => item.key === "notify.command");

    expect(commandArgv(entry?.value)).toEqual(["/usr/local/bin/send-notice", "--topic", "accounts"]);
    expect(commandArgv("")).toBeNull();
    expect(commandArgv("not json")).toBeNull();
  });

  it("given a change result with null on both sides, when parsed, then it is a change without a program", () => {
    const change = settingChangeSchema.parse({
      version: 1,
      key: "notify.command",
      value: null,
      previous: ["/bin/x"],
      changed: true,
    });

    expect(commandArgv(change.value)).toBeNull();
    expect(commandArgv(change.previous)).toEqual(["/bin/x"]);
  });

  it("given a program or none, when sent, then the value is the JSON list or null", () => {
    expect(commandValueText(["/bin/x", "a b"])).toBe('["/bin/x","a b"]');
    expect(commandValueText(null)).toBe("null");
    expect(commandValueText([])).toBe("null");
  });

  it.each([
    ["give the program and its arguments as a JSON list of 1 to 16 texts, or null to clear it", "not-a-list"],
    ["notify.command: at most 16 items (the program and its arguments)", "too-many-items"],
    ["notify.command: every item must be a text that is not empty", "empty-item"],
    ["notify.command: an item is longer than 500 characters", "item-too-long"],
    ["notify.command: an item has a line break or a character that cannot be shown", "hidden-characters"],
    ["the program must be an absolute path or a bare name found on the PATH", "relative-path"],
    ["the program does not exist or is not an executable file", "not-executable"],
    ["the program was not found in the PATH", "not-on-path"],
    ["something nobody planned", "unknown"],
  ])("given the reason %s from cca, when recognised, then it is %s", (reason, expected) => {
    expect(notifyCommandProblemOf(reason)).toBe(expected);
  });

  it("given no reason at all, when recognised, then it is the generic one", () => {
    expect(notifyCommandProblemOf(null)).toBe(NotifyCommandProblem.Unknown);
  });
});

describe("notify presentation (AC-56)", () => {
  const text = settingsEn.notify;

  it("given each test result, when described, then it is said in words without codes", () => {
    const say = (fixture: unknown) => describeTest(notifyTestSchema.parse(fixture), text.test);

    expect(say(testOs)).toEqual({ kind: "delivered", text: "Delivered by the system notification." });
    expect(say(testWhatsApp)).toEqual({ kind: "delivered", text: "Delivered by WhatsApp." });
    expect(say(testFallback)).toEqual({ kind: "problem", text: "Not delivered: it only stayed in the log." });
    expect(say(testCommandFailed).text).toMatch(/program failed/);
    expect(say({ ...testOs, sentThrough: "command", wouldUse: "command" })).toEqual({
      kind: "delivered",
      text: "Delivered by your program.",
    });
    expect(say({ ...testOs, errorCode: "something-new", delivered: false })).toEqual({
      kind: "problem",
      text: text.test.failedOther,
    });
  });

  it("given the status fixtures, when the unavailable channels are listed, then each has a plain reason", () => {
    const say = (fixture: unknown) =>
      unavailableChannels(notifyStatusSchema.parse(fixture), settingsPtBR.notify.now);

    expect(say(notifyWhatsApp)).toEqual([]);
    expect(say(notifyOs)).toEqual([{ name: "WhatsApp", reason: "está desligado para o cca." }]);
    expect(say(notifyTerminal).map((line) => line.reason)).toEqual([
      "não está conectado.",
      "não está disponível neste computador.",
    ]);
    expect(say({ ...notifyOs, whatsapp: "brand-new-state" })[0]?.reason).toBe("não está disponível.");
  });

  it("given a channel text, when read, then only the four known channels pass and the rest is automatic", () => {
    expect(channelOf("whatsapp")).toBe("whatsapp");
    expect(channelOf("os")).toBe("os");
    expect(channelOf("none")).toBe("none");
    expect(channelOf("carrier-pigeon")).toBe("auto");
  });

  it("given the program form, when turned into a list and back, then blank lines go and the order stays", () => {
    expect(argvFromForm(" /bin/x ", "--a\n\n  \nb c\r\n")).toEqual(["/bin/x", "--a", "b c"]);
    expect(formFromArgv(["/bin/x", "--a", "b c"])).toEqual({ program: "/bin/x", args: "--a\nb c" });
    expect(formFromArgv(null)).toEqual({ program: "", args: "" });
  });

  it("given both languages, when the texts are compared, then they have the same keys", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      typeof value === "object" && value !== null
        ? Object.entries(value).flatMap(([key, item]) => keys(item, `${prefix}${key}.`))
        : [prefix];
    expect(keys(settingsPtBR.notify)).toEqual(keys(settingsEn.notify));
  });
});
