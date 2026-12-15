import { useCallback, useEffect, useState } from "react";
import { CcaErrorCode } from "../../contracts/errors";
import type { StatusGateway } from "../../contracts/gateway";
import type { FolderRule, Policy } from "../../contracts/policy";
import { AccountClass } from "../../contracts/status";
import type { SettingsPort } from "../../platform/settings";
import { Banner, BannerTone, Button, ButtonVariant, Card, StateKind, StateView, TextField } from "../../ui";
import { fill } from "../status/format";
import type { SettingsMessages } from "./messages";

interface RuleDraft {
  /** Chave estável da linha na tela, para o foco não pular ao reordenar. */
  readonly key: number;
  readonly glob: string;
  readonly classes: readonly AccountClass[];
  /** Contas específicas e anotação voltam como vieram: este editor só mexe em pasta e classes. */
  readonly ids: readonly string[];
  readonly note: string | undefined;
}

function toDrafts(rules: readonly FolderRule[], start: number): RuleDraft[] {
  return rules.map((rule, index) => ({
    key: start + index,
    glob: rule.glob,
    classes: rule.allowed.classes,
    ids: rule.allowed.ids,
    note: rule.note,
  }));
}

function toRules(drafts: readonly RuleDraft[]): FolderRule[] {
  return drafts.map((draft) => ({
    glob: draft.glob.trim(),
    allowed: { classes: [...draft.classes], ids: [...draft.ids] },
    ...(draft.note === undefined ? {} : { note: draft.note }),
  }));
}

function toggled(classes: readonly AccountClass[], value: AccountClass, on: boolean): AccountClass[] {
  const rest = classes.filter((item) => item !== value);
  return on ? [...rest, value] : rest;
}

function ClassBoxes({
  classes,
  onChange,
  messages,
  name,
}: {
  readonly classes: readonly AccountClass[];
  readonly onChange: (classes: AccountClass[]) => void;
  readonly messages: SettingsMessages;
  readonly name: string;
}) {
  const options = [
    { value: AccountClass.Work, label: messages.policy.classWork },
    { value: AccountClass.Personal, label: messages.policy.classPersonal },
  ];
  return (
    <fieldset className="settings-classes">
      <legend>{messages.policy.allowed}</legend>
      {options.map((option) => (
        <label className="settings-check" key={option.value}>
          <input
            type="checkbox"
            name={`${name}-${option.value}`}
            checked={classes.includes(option.value)}
            onChange={(event) => onChange(toggled(classes, option.value, event.target.checked))}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Política de pastas (AC-14): quem pode ser usado em cada pasta. Grava a política inteira, que o cca confere. */
/** O nome de cada conta pelo id, lido do `status`; enquanto não chega (ou se falhar), o mapa é vazio. */
function useAccountNames(status: StatusGateway | undefined): Readonly<Record<string, string>> {
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    if (status === undefined) return;
    let current = true;
    void status.readStatus({ live: false }).then((report) => {
      if (current && report.ok) {
        setNames(Object.fromEntries(report.value.accounts.map((account) => [account.id, account.label])));
      }
    });
    return () => {
      current = false;
    };
  }, [status]);
  return names;
}

export function PolicySection({
  port,
  status,
  messages,
}: {
  readonly port: Pick<SettingsPort, "readPolicy" | "savePolicy">;
  /** Dá os nomes das contas; sem ele, uma conta específica aparece como "uma conta". */
  readonly status?: StatusGateway | undefined;
  readonly messages: SettingsMessages;
}) {
  const names = useAccountNames(status);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [defaults, setDefaults] = useState<AccountClass[]>([]);
  const [rules, setRules] = useState<RuleDraft[]>([]);
  const [nextKey, setNextKey] = useState(0);
  const [folderErrors, setFolderErrors] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "refused" | "failed" | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    const result = await port.readPolicy();
    if (!result.ok) return setLoadFailed(true);
    setPolicy(result.value);
    setDefaults([...result.value.defaultAllowed.classes]);
    setRules(toDrafts(result.value.folderRules, 0));
    setNextKey(result.value.folderRules.length);
    setFolderErrors(new Set());
  }, [port]);

  useEffect(() => {
    void load();
  }, [load]);

  function update(key: number, change: Partial<RuleDraft>) {
    setRules((current) => current.map((rule) => (rule.key === key ? { ...rule, ...change } : rule)));
    setFolderErrors((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    setNotice(null);
  }

  function move(index: number, by: -1 | 1) {
    setRules((current) => {
      const target = index + by;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (moved !== undefined) next.splice(target, 0, moved);
      return next;
    });
    setNotice(null);
  }

  async function save() {
    if (policy === null) return;
    const missing = new Set(rules.filter((rule) => rule.glob.trim() === "").map((rule) => rule.key));
    setFolderErrors(missing);
    if (missing.size > 0) return;
    setSaving(true);
    const result = await port.savePolicy({
      version: 1,
      defaultAllowed: { classes: defaults, ids: [...policy.defaultAllowed.ids] },
      folderRules: toRules(rules),
    });
    setSaving(false);
    if (result.ok) {
      setNotice("saved");
      return void load();
    }
    setNotice(
      result.error.ccaCode === "invalid-value" || result.error.code === CcaErrorCode.Unsupported
        ? "refused"
        : "failed",
    );
  }

  if (loadFailed) {
    return (
      <StateView
        kind={StateKind.Error}
        title={messages.policy.errorTitle}
        action={<Button onClick={() => void load()}>{messages.policy.retry}</Button>}
      />
    );
  }
  if (policy === null) {
    return <StateView kind={StateKind.Loading} title={messages.policy.loading} />;
  }

  return (
    <div className="settings-policy">
      {policy.isProposal === true && <Banner tone={BannerTone.Info}>{messages.policy.proposal}</Banner>}
      <Card as="section" aria-labelledby="policy-default">
        <div className="settings-policy__block">
          <h3 className="settings-policy__title" id="policy-default">
            {messages.policy.defaultTitle}
          </h3>
          <p className="settings-muted">{messages.policy.defaultHint}</p>
          <ClassBoxes
            classes={defaults}
            onChange={(next) => {
              setDefaults(next);
              setNotice(null);
            }}
            messages={messages}
            name="default"
          />
          {defaults.length === 0 && policy.defaultAllowed.ids.length === 0 && (
            <p className="settings-warning">{messages.policy.nobody}</p>
          )}
        </div>
      </Card>

      <h3 className="settings-policy__title">{messages.policy.rulesTitle}</h3>
      {rules.length === 0 && <p className="settings-muted">{messages.policy.noRules}</p>}
      <ol className="settings-rules">
        {rules.map((rule, index) => {
          const number = String(index + 1);
          return (
            <li key={rule.key}>
              <Card padded>
                <div className="settings-rule">
                  <div className="settings-rule__head">
                    <strong>{fill(messages.policy.ruleNumber, { n: number })}</strong>
                    <div className="settings-rule__tools">
                      <Button
                        size="sm"
                        variant={ButtonVariant.Ghost}
                        disabled={index === 0}
                        aria-label={fill(messages.policy.up, { n: number })}
                        onClick={() => move(index, -1)}
                      >
                        {"↑"}
                      </Button>
                      <Button
                        size="sm"
                        variant={ButtonVariant.Ghost}
                        disabled={index === rules.length - 1}
                        aria-label={fill(messages.policy.down, { n: number })}
                        onClick={() => move(index, 1)}
                      >
                        {"↓"}
                      </Button>
                      <Button
                        size="sm"
                        variant={ButtonVariant.Ghost}
                        onClick={() => {
                          setRules((current) => current.filter((item) => item.key !== rule.key));
                          setNotice(null);
                        }}
                      >
                        {fill(messages.policy.remove, { n: number })}
                      </Button>
                    </div>
                  </div>
                  <TextField
                    label={messages.policy.folder}
                    hint={messages.policy.folderHint}
                    error={folderErrors.has(rule.key) ? messages.policy.folderRequired : undefined}
                    value={rule.glob}
                    onChange={(event) => update(rule.key, { glob: event.target.value })}
                  />
                  <ClassBoxes
                    classes={rule.classes}
                    onChange={(classes) => update(rule.key, { classes })}
                    messages={messages}
                    name={`rule-${rule.key}`}
                  />
                  {rule.ids.length > 0 && (
                    <p className="settings-muted">
                      {fill(messages.policy.onlyThese, {
                        names: rule.ids.map((id) => names[id] ?? messages.policy.unknownAccount).join(", "),
                      })}
                    </p>
                  )}
                  {rule.classes.length === 0 && rule.ids.length === 0 && (
                    <p className="settings-warning">{messages.policy.nobody}</p>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      {notice === "saved" && (
        <Banner
          tone={BannerTone.Success}
          onDismiss={() => setNotice(null)}
          dismissLabel={messages.policy.dismiss}
        >
          {messages.policy.saved}
        </Banner>
      )}
      {(notice === "refused" || notice === "failed") && (
        <Banner
          tone={BannerTone.Danger}
          title={messages.policy.failedTitle}
          onDismiss={() => setNotice(null)}
          dismissLabel={messages.policy.dismiss}
        >
          {messages.policy.refused}
        </Banner>
      )}
      <div className="settings-actions">
        <Button
          variant={ButtonVariant.Secondary}
          onClick={() => {
            setRules((current) => [
              ...current,
              { key: nextKey, glob: "", classes: [AccountClass.Work], ids: [], note: undefined },
            ]);
            setNextKey((value) => value + 1);
            setNotice(null);
          }}
        >
          {messages.policy.add}
        </Button>
        <Button variant={ButtonVariant.Primary} loading={saving} onClick={() => void save()}>
          {saving ? messages.policy.saving : messages.policy.save}
        </Button>
      </div>
    </div>
  );
}
