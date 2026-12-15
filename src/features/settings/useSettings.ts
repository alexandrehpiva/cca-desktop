import { useCallback, useEffect, useMemo, useState } from "react";
import {
  SCHEDULER_FEATURE,
  SETTINGS_FEATURE,
  type SettingSpec,
  type SettingValue,
} from "../../contracts/ccaSettings";
import type { ConfirmationPort } from "../../contracts/confirmation";
import type { CcaError } from "../../contracts/errors";
import { CcaErrorCode } from "../../contracts/errors";
import type { SettingsPort } from "../../platform/settings";
import { type Drafts, type FieldError, FieldProblem, groupSpecs, planChanges, toDraft } from "./model";

export type SettingsLoad =
  | { readonly status: "loading" }
  | { readonly status: "upgrade" }
  | { readonly status: "error"; readonly error: CcaError }
  | {
      readonly status: "ready";
      readonly specs: readonly SettingSpec[];
      readonly saved: Readonly<Record<string, SettingValue>>;
      /** Funções que o cca declarou (`capabilities`); decidem o que a tela oferece (modos, simulação). */
      readonly features: readonly string[];
    };

/** Resultado de salvar, para a mensagem da tela. */
export interface SaveOutcome {
  readonly kind: "saved" | "invalid" | "partial";
  /** Chaves que a pessoa não confirmou (ficaram como estavam). */
  readonly notConfirmed: readonly string[];
  /** Chaves que o cca recusou por valor fora do permitido. */
  readonly refused: readonly string[];
  /** Chaves que não puderam ser gravadas por outro motivo. */
  readonly failed: readonly string[];
}

function draftsOf(specs: readonly SettingSpec[], saved: Readonly<Record<string, SettingValue>>): Drafts {
  return Object.fromEntries(
    specs.flatMap((spec) => {
      const value = saved[spec.key];
      return value === undefined ? [] : [[spec.key, toDraft(spec, value)] as const];
    }),
  );
}

/**
 * Carrega o schema e os valores do cca e guarda o que a pessoa edita. Antes de tudo pergunta ao cca se ele
 * configura por aqui: um cca antigo vira o estado "atualize" (AC-31).
 */
export function useSettings(port: SettingsPort) {
  const [load, setLoad] = useState<SettingsLoad>({ status: "loading" });
  const [drafts, setDrafts] = useState<Drafts>({});
  const [errors, setErrors] = useState<Readonly<Record<string, FieldError>>>({});
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt é o gatilho da nova leitura
  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    (async () => {
      const probe = await port.probeCompatibility();
      if (!current) return;
      if (!probe.ok) return setLoad({ status: "error", error: probe.error });
      const features = probe.value.kind === "current" ? probe.value.features : [];
      if (!features.includes(SETTINGS_FEATURE) || !features.includes(SCHEDULER_FEATURE)) {
        return setLoad({ status: "upgrade" });
      }
      const [schema, values] = await Promise.all([port.readSchema(), port.readValues()]);
      if (!current) return;
      if (!schema.ok) return setLoad({ status: "error", error: schema.error });
      if (!values.ok) return setLoad({ status: "error", error: values.error });
      const saved = Object.fromEntries(values.value.map((entry) => [entry.key, entry.value]));
      setLoad({ status: "ready", specs: schema.value, saved, features });
      setDrafts(draftsOf(schema.value, saved));
      setErrors({});
    })();
    return () => {
      current = false;
    };
  }, [port, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  const grouped = useMemo(() => (load.status === "ready" ? groupSpecs(load.specs) : null), [load]);

  const dirty = useMemo(() => {
    if (load.status !== "ready") return false;
    return load.specs.some((spec) => {
      const value = load.saved[spec.key];
      const draft = drafts[spec.key];
      return value !== undefined && draft !== undefined && draft !== toDraft(spec, value);
    });
  }, [load, drafts]);

  const edit = useCallback((key: string, value: string | boolean) => {
    setDrafts((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (current[key] === undefined) return current;
      const { [key]: _gone, ...rest } = current;
      return rest;
    });
    setOutcome(null);
  }, []);

  /** Vários campos de uma vez (escolher um modo preenche os ajustes dele). */
  const editMany = useCallback((patch: Readonly<Record<string, string | boolean>>) => {
    setDrafts((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = Object.fromEntries(Object.entries(current).filter(([key]) => !(key in patch)));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
    setOutcome(null);
  }, []);

  const discard = useCallback(() => {
    if (load.status !== "ready") return;
    setDrafts(draftsOf(load.specs, load.saved));
    setErrors({});
    setOutcome(null);
  }, [load]);

  const save = useCallback(
    async (confirmation: ConfirmationPort) => {
      if (load.status !== "ready" || saving) return;
      const plan = planChanges(load.specs, load.saved, drafts);
      if (!plan.ok) {
        setErrors(plan.errors);
        return setOutcome({ kind: "invalid", notConfirmed: [], refused: [], failed: [] });
      }
      setSaving(true);
      setErrors({});
      const notConfirmed: string[] = [];
      const refused: string[] = [];
      const failed: string[] = [];
      const fieldErrors: Record<string, FieldError> = {};
      for (const change of plan.changes) {
        const result = await port.setSetting(change.spec.key, change.value, confirmation);
        if (result.ok) continue;
        const code = result.error.ccaCode;
        if (code === "not-confirmed") notConfirmed.push(change.spec.key);
        else if (code === "invalid-value") {
          refused.push(change.spec.key);
          fieldErrors[change.spec.key] = { problem: FieldProblem.Refused };
        } else failed.push(change.spec.key);
        // Se o cca nem responde, insistir nos outros só repete a falha.
        if (result.error.code !== CcaErrorCode.CommandFailed) break;
      }
      // O cca é a fonte da verdade: relê os valores para o que ficou valer, inclusive o que não foi aplicado.
      const values = await port.readValues();
      if (values.ok) {
        const saved = Object.fromEntries(values.value.map((entry) => [entry.key, entry.value]));
        setLoad({ status: "ready", specs: load.specs, saved, features: load.features });
        const fresh = draftsOf(load.specs, saved);
        // O que a pessoa digitou e o cca recusou fica na tela, apontado; o resto volta ao valor gravado.
        setDrafts(
          Object.fromEntries(
            Object.entries(fresh).map(([key, value]) => [
              key,
              fieldErrors[key] === undefined ? value : (drafts[key] ?? value),
            ]),
          ),
        );
      }
      setErrors(fieldErrors);
      setOutcome({
        kind: notConfirmed.length + refused.length + failed.length === 0 ? "saved" : "partial",
        notConfirmed,
        refused,
        failed,
      });
      setSaving(false);
    },
    [load, saving, drafts, port],
  );

  return { load, grouped, drafts, errors, dirty, saving, outcome, edit, editMany, discard, save, reload };
}
