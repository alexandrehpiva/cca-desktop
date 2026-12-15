/**
 * Só no desenvolvimento (`?demo=settings`): responde no lugar do lado nativo, com os dados fictícios das
 * fixtures, para ver as telas de configurações e histórico no navegador. As portas, a leitura do contrato e
 * a janela de confirmação (a das contas) são as de verdade; só o cca e o sistema são de mentirinha.
 * `?demo=settings&state=legacy|error|empty|paused|denied` mostra os outros estados. O cca de mentirinha é o novo
 * (modos, semana que expira, simulação); `state=pre-modes` é um cca sem essas funções, com o schema antigo,
 * `state=no-modes` declara tudo menos `auto-modes`, `state=no-explain` tudo menos `auto-explain` e `state=sim-error` faz a simulação falhar e `state=customized` traz os valores do arquivo, com a janela de 20 h.
 *
 * Para onde vão os avisos (AC-56): `state=whatsapp-ready` (o WhatsApp conectado), `state=custom-command` (já há um
 * programa salvo), `state=test-fails` (o aviso de teste não chega) e `state=no-notify` (um cca sem a função, que
 * mostra o pedido de atualização). `state=configured` é um cca com arquivo de configuração: sem o aviso de que a
 * troca automática vem ligada. `state=auto-off` traz o arquivo com a troca automática desligada.
 *
 * Os avisos do sistema são simulados: `notifications_set` guarda a escolha e nada é mostrado fora do app.
 */

import simulateSwap from "../../../contracts/fixtures/auto-simulate-swap.v1.json" with { type: "json" };
import simulateWith from "../../../contracts/fixtures/auto-simulate-with.v1.json" with { type: "json" };
import autoDefaultOn from "../../../contracts/fixtures/auto-status-default-on.v1.json" with { type: "json" };
import autoRunning from "../../../contracts/fixtures/auto-status-running.v1.json" with { type: "json" };
import autoSilent from "../../../contracts/fixtures/auto-status-silent.v1.json" with { type: "json" };
import guardFree from "../../../contracts/fixtures/guard-status-free.v1.json" with { type: "json" };
import guardPaused from "../../../contracts/fixtures/guard-status-paused.v1.json" with { type: "json" };
import notifyOs from "../../../contracts/fixtures/notify-status-os.v1.json" with { type: "json" };
import notifyTestCommandFailed from "../../../contracts/fixtures/notify-test-command-failed.v1.json" with {
  type: "json",
};
import notifyTestFallback from "../../../contracts/fixtures/notify-test-fallback-not-delivered.v1.json" with {
  type: "json",
};
import notifyTestOs from "../../../contracts/fixtures/notify-test-os.v1.json" with { type: "json" };
import notifyTestWhatsApp from "../../../contracts/fixtures/notify-test-whatsapp.v1.json" with {
  type: "json",
};
import policyCustom from "../../../contracts/fixtures/policy-custom.v1.json" with { type: "json" };
import routerDown from "../../../contracts/fixtures/router-status-down.v1.json" with { type: "json" };
import routerUp from "../../../contracts/fixtures/router-status-up.v1.json" with { type: "json" };
import valuesOld from "../../../contracts/fixtures/settings-get.v1.json" with { type: "json" };
import valuesModes from "../../../contracts/fixtures/settings-get-modes.v1.json" with { type: "json" };
import schemaOld from "../../../contracts/fixtures/settings-schema.v1.json" with { type: "json" };
import schemaModes from "../../../contracts/fixtures/settings-schema-modes.v1.json" with { type: "json" };
import status from "../../../contracts/fixtures/status.v1.json" with { type: "json" };
import swapLog from "../../../contracts/fixtures/swap-log.v1.json" with { type: "json" };
import type { NativeInvoke } from "../../platform/runtime";

const FEATURES_OLD = ["settings-json", "scheduler-json", "account-events", "usage-tokens", "app-confirm"];
const FEATURES_NEW = [
  ...FEATURES_OLD,
  "auto-explain",
  "week-expiry",
  "auto-modes",
  "priority",
  "auto-default-on",
  "notify-config",
];
const DEMO_PROGRAM = ["/usr/local/bin/send-notice", "--topic", "accounts"];
const refuse = (ccaCode: string) => ({ code: "command-failed", detail: null, ccaCode });
const failed = (ccaCode: string) => ({ status: "failed", ccaCode, reason: null, message: null });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Spec {
  readonly key: string;
  readonly kind: string;
  readonly default: boolean | number | string;
  readonly min?: number;
  readonly max?: number | null;
  readonly step?: number;
  readonly values?: string[];
  readonly confirmation: "none" | "required" | { requiredFor: unknown[] } | { requiredUnless: unknown[] };
}

function check(spec: Spec, raw: string): boolean | number | string {
  const bad = () => {
    throw refuse("invalid-value");
  };
  if (spec.kind === "boolean") return raw === "true" ? true : raw === "false" ? false : bad();
  if (spec.kind === "number" || spec.kind === "integer") {
    const value = Number(raw);
    const { min: lo, max: hi, step } = spec;
    if (!Number.isFinite(value)) return bad();
    if (spec.kind === "integer" && !Number.isInteger(value)) return bad();
    if (lo !== undefined && value < lo) return bad();
    if (hi !== undefined && hi !== null && value > hi) return bad();
    if (step !== undefined && Math.abs(value / step - Math.round(value / step)) > 1e-9) return bad();
    return value;
  }
  if (spec.kind === "enum") return (spec as { values?: string[] }).values?.includes(raw) ? raw : bad();
  return raw.length > 0 && raw.length <= 500 ? raw : bad();
}

/** O programa de avisos como o cca o confere (sem olhar o disco): o motivo em inglês, o programa ou `null`. */
function parseProgram(raw: string): readonly string[] | null | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "give the program and its arguments as a JSON list of 1 to 16 texts, or null to clear it";
  }
  if (parsed === null || (Array.isArray(parsed) && parsed.length === 0)) return null;
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
    return "give the program and its arguments as a JSON list of 1 to 16 texts, or null to clear it";
  }
  if (parsed.length > 16) return "at most 16 items (the program and its arguments)";
  if (parsed.some((item) => item === "")) return "every item must be a text that is not empty";
  const [name = ""] = parsed;
  if (name.includes("/") && !name.startsWith("/")) {
    return "the program must be an absolute path or a bare name found on the PATH";
  }
  // No demo, o nome que traz "missing" não existe: mostra a recusa do campo sem tocar no computador.
  if (name.includes("missing")) return "the program does not exist or is not an executable file";
  return parsed;
}

interface DemoChannel {
  onmessage: (message: unknown) => void;
}

export function createSettingsDemo(state: string | null): { readonly invoke: NativeInvoke } {
  const preModes = state === "pre-modes";
  const missing =
    state === "no-modes"
      ? "auto-modes"
      : state === "no-explain"
        ? "auto-explain"
        : state === "no-notify"
          ? "notify-config"
          : null;
  const features = preModes ? FEATURES_OLD : FEATURES_NEW.filter((name) => name !== missing);
  const base = (preModes ? schemaOld : schemaModes) as {
    readonly version: number;
    readonly settings: Spec[];
  };
  // Um cca sem a função não conhece o ajuste do programa de avisos.
  const schema = {
    ...base,
    settings: features.includes("notify-config")
      ? base.settings
      : base.settings.filter((spec) => spec.key !== "notify.command"),
  };
  const values = preModes ? valuesOld : valuesModes;
  const current = new Map<string, boolean | number | string>(
    values.settings
      .filter((entry) => entry.key !== "notify.command")
      .map((entry) => [
        entry.key,
        // O arquivo de exemplo traz uma janela de 20 h para mostrar um valor mudado; `state=customized` a mantém.
        (state === "customized" || preModes ? entry.value : entry.default) as boolean | number | string,
      ]),
  );
  // `state=auto-off`: há um arquivo de configuração com a troca automática desligada (ligar pede confirmação).
  if (state === "auto-off") current.set("autoSwap", false);
  const hasConfigFile = state === "configured" || state === "auto-off";
  let program: readonly string[] | null = state === "custom-command" ? DEMO_PROGRAM : null;
  const whatsappReady = state === "whatsapp-ready";
  /** Por onde um aviso sairia com os valores de agora (a mesma regra do cca: programa, WhatsApp, sistema, registro). */
  const routeNow = () => {
    const channel = String(current.get("notify.channel") ?? "auto");
    if (channel === "none") return "fallback";
    if (channel === "auto" && program !== null) return "command";
    if ((channel === "auto" || channel === "whatsapp") && whatsappReady) return "whatsapp";
    if (channel === "auto" || channel === "os") return "os";
    return "fallback";
  };
  let policy = structuredClone(policyCustom);
  let prefs = { activeChanged: true, allBlocked: true, accountReturned: false };
  const waiting = new Map<number, (approve: boolean) => void>();
  let nextRequest = 0;
  let scheduled = { auto: true, guard: true, router: true };

  const paused = state === "paused";
  const invoke: NativeInvoke = async (command, args) => {
    switch (command) {
      case "cca_probe":
        return state === "legacy" ? { kind: "legacy" } : { kind: "current", ccaVersion: "0.6.0", features };
      case "cca_status":
        return status;
      case "startup_status":
        return false;
      case "cca_read": {
        if (state === "error") throw { code: "timed-out", detail: null, ccaCode: null };
        switch (args?.reading) {
          case "settings-schema":
            return schema;
          case "settings-get":
            return {
              version: 1,
              settings: schema.settings.map((spec) =>
                spec.key === "notify.command"
                  ? { key: spec.key, value: program, default: null, isDefault: program === null }
                  : {
                      key: spec.key,
                      value: current.get(spec.key) ?? spec.default,
                      default: spec.default,
                      isDefault: (current.get(spec.key) ?? spec.default) === spec.default,
                    },
              ),
            };
          case "notify-status":
            return {
              ...notifyOs,
              settings: {
                ...notifyOs.settings,
                command: program,
                channel: String(current.get("notify.channel") ?? "auto"),
              },
              whatsapp: whatsappReady ? "ready" : "not-connected",
              wouldUse: routeNow(),
            };
          case "notify-test": {
            await sleep(400);
            const route = routeNow();
            if (state === "test-fails") {
              return program === null ? notifyTestFallback : notifyTestCommandFailed;
            }
            if (route === "command") {
              return { ...notifyTestOs, wouldUse: "command", sentThrough: "command" };
            }
            if (route === "whatsapp") return notifyTestWhatsApp;
            return route === "os" ? notifyTestOs : notifyTestFallback;
          }
          case "policy":
            return policy;
          case "swap-log":
            return state === "empty" ? [] : swapLog;
          case "auto-status":
            // Sem arquivo de configuração a troca automática vem ligada e o cca avisa isso.
            if (!hasConfigFile && !paused && features.includes("auto-default-on")) return autoDefaultOn;
            return paused ? autoSilent : scheduled.auto ? autoRunning : { ...autoRunning, lastTickAt: null };
          case "guard-status":
            return paused ? guardPaused : guardFree;
          case "router-status":
            return paused ? { ...routerDown, settingsPointsToRouter: true } : routerUp;
          default:
            throw { code: "command-failed", detail: null, ccaCode: null };
        }
      }
      case "cca_auto_simulate": {
        await sleep(150);
        if (state === "sim-error") throw { code: "timed-out", detail: null, ccaCode: null };
        const overrides = (args?.with ?? null) as Record<string, unknown> | null;
        const base = overrides?.autoMode === "balance" ? simulateWith : simulateSwap;
        const { with: _echo, ...report } = base as Record<string, unknown>;
        return overrides === null ? report : { ...report, with: overrides };
      }
      case "account_session_start": {
        const operation = args?.operation as
          | { kind: string; key?: string; value?: string; policy?: typeof policy }
          | undefined;
        const channel = args?.onEvent as DemoChannel;
        await sleep(200);
        if (operation?.kind === "policy-set") {
          const sent = operation.policy;
          if (sent === undefined || sent.folderRules.some((rule) => rule.glob.trim() === "")) {
            return failed("invalid-value");
          }
          policy = { ...sent, isProposal: false };
          return {
            status: "completed",
            result: { version: 1, ok: true, folderRules: sent.folderRules.length },
          };
        }
        if (operation?.kind !== "settings-set") return failed("invalid-input");
        const key = String(operation.key);
        if (key === "notify.command") {
          const outcome = parseProgram(String(operation.value));
          if (typeof outcome === "string")
            return { ...failed("invalid-value"), message: `notify.command: ${outcome}` };
          if (outcome !== null) {
            const requestId = ++nextRequest;
            const answer = new Promise<boolean>((resolve) => waiting.set(requestId, resolve));
            const [name = "", ...rest] = outcome;
            channel.onmessage({
              kind: "confirm-required",
              requestId,
              action: "notify-command",
              summary: `Allow cca to send its notices to a program of yours. This program will run by itself whenever a notice is sent, with the notice text on its standard input. Program: ${JSON.stringify(name)}. Arguments: ${rest.length === 0 ? "none" : rest.map((item) => JSON.stringify(item)).join(" ")}.`,
              method: "button",
              timeoutSeconds: 120,
            });
            if (!(await answer)) return { status: "cancelled" };
            channel.onmessage({ kind: "confirmed" });
          }
          const previous = program;
          program = outcome;
          return {
            status: "completed",
            result: { version: 1, key, value: program, previous, changed: previous !== program },
          };
        }
        const spec = schema.settings.find((item) => item.key === key);
        if (spec === undefined) return failed("unknown-setting");
        let value: boolean | number | string;
        try {
          value = check(spec, String(operation.value));
        } catch {
          return failed("invalid-value");
        }
        const rule = spec.confirmation as "none" | "required" | { requiredFor: unknown[] };
        const needs = rule === "required" || (rule !== "none" && rule.requiredFor.includes(value));
        if (needs) {
          const requestId = ++nextRequest;
          const answer = new Promise<boolean>((resolve) => waiting.set(requestId, resolve));
          channel.onmessage({
            kind: "confirm-required",
            requestId,
            action: key === "autoSwap" ? "auto-swap-enable" : "settings-grant",
            summary: "Allow a change.",
            method: "button",
            timeoutSeconds: 120,
          });
          if (!(await answer)) return { status: "cancelled" };
          channel.onmessage({ kind: "confirmed" });
        }
        const previous = current.get(key) ?? spec.default;
        current.set(key, value);
        return {
          status: "completed",
          result: { version: 1, key, value, previous, changed: previous !== value },
        };
      }
      case "account_session_decide": {
        const resolve = waiting.get(Number(args?.requestId));
        waiting.delete(Number(args?.requestId));
        resolve?.(args?.approve === true);
        return resolve !== undefined;
      }
      case "cca_schedule": {
        await sleep(300);
        scheduled = { ...scheduled, [String(args?.target)]: args?.install === true };
        return { version: 1, ok: true, messages: [] };
      }
      case "notifications_state":
        return {
          prefs,
          coveredByCca: state === "covered" ? ["active-changed"] : [],
          permission: state === "denied" ? "denied" : "granted",
        };
      case "notifications_set":
        prefs = args?.prefs as typeof prefs;
        return {
          prefs,
          coveredByCca: state === "covered" ? ["active-changed"] : [],
          permission: state === "denied" ? "denied" : "granted",
        };
      default:
        throw { code: "command-failed", detail: null, ccaCode: null };
    }
  };
  return { invoke };
}
