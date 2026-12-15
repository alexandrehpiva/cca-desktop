/** Regras puras do cadastro, da troca e da gerência: nada aqui toca em tela nem em processo. */
import type { AccountOperation, SessionEnd, SessionEvent } from "../../contracts/accounts";
import { type CcaError, CcaErrorCode } from "../../contracts/errors";
import type { Result } from "../../contracts/gateway";
import { CcaFeature } from "../../platform/cca";

export const MAX_LABEL_LENGTH = 80;
const MAX_ID_LENGTH = 40;
const SLUG_LENGTH = 32;
/** A conta de medição de `<id>` é guardada pelo cca como `<id>-measure`. */
const COMPANION_SUFFIX = "-measure";

export type LabelProblem = "required" | "too-long" | "dash";

export function labelProblem(label: string): LabelProblem | null {
  const text = label.trim();
  if (text === "") return "required";
  if ([...text].length > MAX_LABEL_LENGTH) return "too-long";
  if (text.startsWith("-")) return "dash";
  return null;
}

function slug(label: string): string {
  const text = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_LENGTH)
    .replace(/-+$/g, "");
  return text === "" ? "account" : text;
}

/**
 * O cca exige um identificador (minúsculas, números, `-` e `_`, até 40). A pessoa só vê o nome: o identificador sai
 * dele e nunca colide com um existente, nem com o de medição de uma conta (`<id>-measure`) nem o inverso.
 */
export function accountIdFor(label: string, existing: readonly string[]): string {
  const taken = new Set(existing);
  const clashes = (candidate: string) =>
    taken.has(candidate) ||
    taken.has(`${candidate}${COMPANION_SUFFIX}`) ||
    existing.some((id) => `${id}${COMPANION_SUFFIX}` === candidate);
  const base = slug(label);
  if (!clashes(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, MAX_ID_LENGTH - COMPANION_SUFFIX.length - suffix.length)}${suffix}`;
    if (!clashes(candidate)) return candidate;
  }
}

/** O que o cca instalado precisa oferecer para cada operação (o nativo confere de novo antes de executar). */
export function requiredFeatures(operation: AccountOperation): readonly string[] {
  switch (operation.kind) {
    case "swap":
    case "undo":
      return [CcaFeature.SwapJson, CcaFeature.AppConfirm];
    case "add":
      return operation.replace
        ? [CcaFeature.AccountEvents, CcaFeature.AccountManage, CcaFeature.AppConfirm]
        : [CcaFeature.AccountEvents, CcaFeature.AppConfirm];
    case "rename":
    case "set-class":
      return [CcaFeature.AccountManage];
    case "remove":
      return [CcaFeature.AccountManage, CcaFeature.AppConfirm];
    case "set-auto-swap":
      return [CcaFeature.AutoModes];
    case "settings-set":
    case "policy-set":
      return [CcaFeature.SettingsJson];
    case "priority-start":
      return [CcaFeature.Priority, CcaFeature.AppConfirm];
    case "priority-stop":
    case "priority-extend":
      return [CcaFeature.Priority];
  }
}

/** Como uma operação terminou, na linguagem da tela. */
export type Outcome =
  | { readonly kind: "done"; readonly result: Readonly<Record<string, unknown>> }
  /** O cca recusou ou falhou; `code` é o código estável. */
  | { readonly kind: "refused"; readonly code: string; readonly message: string | null }
  | { readonly kind: "declined" }
  | { readonly kind: "expired" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "outdated" }
  | { readonly kind: "missing" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "busy" }
  | { readonly kind: "timed-out" }
  | { readonly kind: "error" };

const EXPIRED_REASONS = ["timeout", "no-answer", "expired"];

function outcomeOfError(error: CcaError): Outcome {
  switch (error.code) {
    case CcaErrorCode.Unsupported:
      return { kind: "outdated" };
    case CcaErrorCode.NotInstalled:
      return { kind: "missing" };
    case CcaErrorCode.EnvironmentUnavailable:
      return { kind: "unavailable" };
    default:
      if (error.ccaCode === "busy") return { kind: "busy" };
      if (error.ccaCode === "invalid-input") return { kind: "refused", code: "invalid-input", message: null };
      return { kind: "error" };
  }
}

function outcomeOfEnd(end: SessionEnd): Outcome {
  switch (end.status) {
    case "completed":
      return { kind: "done", result: end.result };
    case "cancelled":
      return { kind: "cancelled" };
    case "timed-out":
      return { kind: "timed-out" };
    case "failed": {
      if (end.ccaCode === null) return { kind: "error" };
      if (end.ccaCode === "not-confirmed") {
        if (end.reason === "denied") return { kind: "declined" };
        if (end.reason !== null && EXPIRED_REASONS.includes(end.reason)) return { kind: "expired" };
      }
      return { kind: "refused", code: end.ccaCode, message: end.message };
    }
  }
}

export function outcomeOf(result: Result<SessionEnd>): Outcome {
  return result.ok ? outcomeOfEnd(result.value) : outcomeOfError(result.error);
}

/** O `swap` pode terminar sem trocar nada (`noop`) ou com o diário dizendo que não completou. */
export type SwapSummary =
  | { readonly kind: "switched"; readonly to: string | null }
  | { readonly kind: "restored"; readonly to: string | null }
  | { readonly kind: "noop"; readonly to: string | null }
  | { readonly kind: "unknown" };

export function summarizeSwap(result: Readonly<Record<string, unknown>>): SwapSummary {
  const to = typeof result.to === "string" ? result.to : null;
  switch (result.outcome) {
    case "committed":
      return { kind: "switched", to };
    case "restored":
      return { kind: "restored", to };
    case "noop":
      return { kind: "noop", to };
    default:
      return { kind: "unknown" };
  }
}

/** Etapas visíveis do cadastro. */
export type StepKey = "confirm" | "vault" | "measurement" | "stored";
export type StepState = "pending" | "active" | "done" | "failed";

export interface BrowserInfo {
  readonly url: string;
  readonly host: string;
  readonly opened: boolean;
}

export interface AddProgress {
  /** Etapa de entrada ativa; `confirm` até o cca confirmar. */
  readonly stage: StepKey;
  readonly hasMeasurement: boolean;
  readonly browser: Readonly<Partial<Record<"vault" | "measurement", BrowserInfo>>>;
  /** Pedido de código aberto na etapa indicada; `received` depois que o cca o recebeu. */
  readonly code: { readonly purpose: string; readonly state: "needed" | "received" } | null;
  /** Etapa em que o cca disse que falhou. */
  readonly failedStage: StepKey | null;
  /** O endereço de login recebido não era seguro. */
  readonly unsafeAddress: boolean;
}

export const INITIAL_PROGRESS: AddProgress = {
  stage: "confirm",
  hasMeasurement: true,
  browser: {},
  code: null,
  failedStage: null,
  unsafeAddress: false,
};

/** `verify` acontece depois de um login: a etapa que falhou é a que estava em andamento. */
function failedStep(stage: string, current: StepKey): StepKey {
  if (stage === "store") return "stored";
  if (stage === "measurement-login") return "measurement";
  if (stage === "vault-login") return "vault";
  return current === "confirm" || current === "stored" ? "vault" : current;
}

function purposeKey(purpose: string): "vault" | "measurement" {
  return purpose === "measurement" ? "measurement" : "vault";
}

export function reduceProgress(progress: AddProgress, event: SessionEvent): AddProgress {
  switch (event.kind) {
    case "confirmed":
      return { ...progress, stage: "vault" };
    case "started":
      return { ...progress, stage: "vault", hasMeasurement: event.steps.includes("measurement-login") };
    case "browser-url": {
      if (event.url === "") return { ...progress, unsafeAddress: true };
      const key = purposeKey(event.purpose);
      return {
        ...progress,
        browser: { ...progress.browser, [key]: { url: event.url, host: event.host, opened: event.opened } },
      };
    }
    case "code-required":
      return { ...progress, code: { purpose: event.purpose, state: "needed" } };
    case "code-received":
      return { ...progress, code: { purpose: event.purpose, state: "received" } };
    case "measurement-login":
      return { ...progress, stage: "measurement", code: null };
    case "stored":
      return { ...progress, stage: "stored", code: null };
    case "failed":
      return { ...progress, failedStage: failedStep(event.stage, progress.stage), code: null };
    default:
      return progress;
  }
}

/** O estado de cada etapa, na ordem em que a lista as mostra. */
export function stepStates(
  progress: AddProgress,
): readonly { readonly key: StepKey; readonly state: StepState }[] {
  const order: StepKey[] = progress.hasMeasurement
    ? ["confirm", "vault", "measurement", "stored"]
    : ["confirm", "vault", "stored"];
  const current = order.indexOf(progress.stage);
  return order.map((key, index) => {
    if (progress.failedStage === key) return { key, state: "failed" };
    if (progress.stage === "stored" && progress.failedStage === null) return { key, state: "done" };
    if (index < current) return { key, state: "done" };
    if (index === current) return { key, state: "active" };
    return { key, state: "pending" };
  });
}
