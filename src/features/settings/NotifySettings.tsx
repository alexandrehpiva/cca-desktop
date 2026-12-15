import { useCallback, useEffect, useState } from "react";
import {
  commandArgv,
  NOTIFY_COMMAND_KEY,
  NotifyKindKey,
  SettingKey,
  type SettingSpec,
  type SettingValue,
} from "../../contracts/ccaSettings";
import type { ConfirmationPort } from "../../contracts/confirmation";
import { CcaErrorCode } from "../../contracts/errors";
import { NotifyChannel, type NotifyStatus, notifyCommandProblemOf } from "../../contracts/notify";
import type { SettingsPort } from "../../platform/settings";
import {
  Banner,
  BannerTone,
  Button,
  ButtonVariant,
  Card,
  Segmented,
  Spinner,
  TextAreaField,
  TextField,
} from "../../ui";
import type { SettingsMessages } from "./messages";
import type { Drafts, DraftValue, FieldError } from "./model";
import { toDraft } from "./model";
import {
  argvFromForm,
  channelOf,
  describeTest,
  formFromArgv,
  type TestResult,
  unavailableChannels,
} from "./notifyModel";
import { Section } from "./Section";
import { DefaultLine, SettingField } from "./SettingField";

export interface NotifySettingsProps {
  readonly specs: readonly SettingSpec[];
  readonly saved: Readonly<Record<string, SettingValue>>;
  readonly drafts: Drafts;
  readonly errors: Readonly<Record<string, FieldError>>;
  /** Gravando o formulário principal: a seção toda espera. */
  readonly disabled: boolean;
  readonly messages: SettingsMessages;
  readonly port: SettingsPort;
  readonly confirmation: ConfirmationPort;
  readonly edit: (key: string, value: DraftValue) => void;
}

const KIND_KEYS = Object.values(NotifyKindKey);

/** "Para onde vão os avisos" (AC-56): canal, quais avisos, tempo da pergunta, programa próprio e teste. */
export function NotifySettings(props: NotifySettingsProps) {
  const { specs, saved, drafts, errors, disabled, messages, port, confirmation, edit } = props;
  const text = messages.notify;
  const spec = (key: string) => specs.find((item) => item.key === key);
  const channelSpec = spec(SettingKey.NotifyChannel);
  const channelDraft = String(drafts[SettingKey.NotifyChannel] ?? channelSpec?.default ?? NotifyChannel.Auto);
  const channel = channelOf(channelDraft);
  const dirty = [SettingKey.NotifyChannel, SettingKey.NotifyDialogTimeout, ...KIND_KEYS].some((key) => {
    const item = spec(key);
    const value = saved[key];
    const draft = drafts[key];
    return item !== undefined && value !== undefined && draft !== undefined && draft !== toDraft(item, value);
  });
  const [savedProgram, setSavedProgram] = useState<readonly string[] | null>(() =>
    commandArgv(saved[NOTIFY_COMMAND_KEY]),
  );
  // O que vale no cca (e não o rascunho) decide por onde o aviso sai: relê quando o canal ou o programa mudam.
  const refreshKey = `${String(saved[SettingKey.NotifyChannel])}|${JSON.stringify(savedProgram)}`;

  const field = (key: string) => {
    const item = spec(key);
    const draft = drafts[key];
    return item === undefined || draft === undefined ? null : (
      <SettingField
        key={key}
        spec={item}
        draft={draft}
        saved={saved[key]}
        error={errors[key]}
        disabled={disabled}
        messages={messages}
        onChange={(value) => edit(key, value)}
      />
    );
  };

  return (
    <Section title={text.title} intro={text.intro}>
      <Card>
        <div className="settings-fields">
          {channelSpec !== undefined && (
            <div className="settings-field" data-key={channelSpec.key}>
              <Segmented
                legend={text.channel.legend}
                options={Object.values(NotifyChannel).map((value) => ({
                  value,
                  label: text.channel.options[value],
                }))}
                value={channel}
                onChange={(value) => !disabled && edit(channelSpec.key, value)}
              />
              <p className="settings-muted">{text.channel.explain[channel]}</p>
              <DefaultLine
                spec={channelSpec}
                draft={channelDraft}
                disabled={disabled}
                messages={messages}
                onChange={(value) => edit(channelSpec.key, value)}
              />
              <WhereNow port={port} refreshKey={refreshKey} messages={messages} />
            </div>
          )}
          <div className="settings-notify-block">
            <h3 className="settings-subtitle">{text.kinds.title}</h3>
            <p className="settings-muted">{text.kinds.intro}</p>
            <div className="settings-fields">{KIND_KEYS.map(field)}</div>
          </div>
          {field(SettingKey.NotifyDialogTimeout)}
        </div>
      </Card>
      {spec(NOTIFY_COMMAND_KEY) !== undefined && (
        <Card>
          <ProgramForm
            saved={savedProgram}
            channel={channel}
            disabled={disabled}
            messages={messages}
            port={port}
            confirmation={confirmation}
            onSaved={setSavedProgram}
          />
        </Card>
      )}
      <Card>
        <TestNotice port={port} messages={messages} blocked={disabled} dirty={dirty} />
      </Card>
    </Section>
  );
}

/** Por onde um aviso sairia agora e, em palavras, por que os outros caminhos não servem. */
function WhereNow({
  port,
  refreshKey,
  messages,
}: {
  readonly port: SettingsPort;
  readonly refreshKey: string;
  readonly messages: SettingsMessages;
}) {
  const text = messages.notify.now;
  const [status, setStatus] = useState<NotifyStatus | "error" | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey é o gatilho da nova leitura
  useEffect(() => {
    let current = true;
    setStatus(null);
    void port.readNotifyStatus().then((result) => {
      if (current) setStatus(result.ok ? result.value : "error");
    });
    return () => {
      current = false;
    };
  }, [port, refreshKey]);

  if (status === null) {
    return (
      <p className="settings-muted" role="status">
        <Spinner /> {text.loading}
      </p>
    );
  }
  if (status === "error") return <p className="settings-warning">{text.error}</p>;
  const missing = unavailableChannels(status, text);
  return (
    <div className="settings-notify-now" data-route={status.wouldUse}>
      <p>
        <strong>{text.title}:</strong> {text.route[status.wouldUse]}
      </p>
      {missing.length > 0 && (
        <p className="settings-muted">
          {text.unavailableTitle}: {missing.map((line) => `${line.name} ${line.reason}`).join(" ")}
        </p>
      )}
    </div>
  );
}

type ProgramOutcome =
  | { readonly kind: "saved" | "removed" | "declined" | "failed" | "required" }
  | { readonly kind: "refused"; readonly text: string };

/** O programa próprio: salvar passa pela janela de confirmação do cca; remover não pede nada. */
function ProgramForm({
  saved,
  channel,
  disabled,
  messages,
  port,
  confirmation,
  onSaved,
}: {
  readonly saved: readonly string[] | null;
  readonly channel: NotifyChannel;
  readonly disabled: boolean;
  readonly messages: SettingsMessages;
  readonly port: SettingsPort;
  readonly confirmation: ConfirmationPort;
  readonly onSaved: (argv: readonly string[] | null) => void;
}) {
  const text = messages.notify.program;
  const [form, setForm] = useState(() => formFromArgv(saved));
  const [busy, setBusy] = useState<"saving" | "removing" | null>(null);
  const [outcome, setOutcome] = useState<ProgramOutcome | null>(null);

  const run = useCallback(
    async (argv: readonly string[] | null) => {
      setBusy(argv === null ? "removing" : "saving");
      setOutcome(null);
      const result = await port.setNotifyCommand(argv, confirmation);
      setBusy(null);
      if (result.ok) {
        onSaved(argv);
        if (argv === null) setForm(formFromArgv(null));
        return setOutcome({ kind: argv === null ? "removed" : "saved" });
      }
      const code = result.error.ccaCode;
      if (code === "not-confirmed") return setOutcome({ kind: "declined" });
      if (code === "invalid-value") {
        const known = text.problems as Readonly<Record<string, string>>;
        const problem = notifyCommandProblemOf(result.error.detail);
        return setOutcome({ kind: "refused", text: known[problem] ?? text.problems.unknown });
      }
      setOutcome({ kind: "failed" });
    },
    [port, confirmation, onSaved, text.problems],
  );

  const submit = () => {
    if (form.program.trim() === "") return setOutcome({ kind: "required" });
    void run(argvFromForm(form.program, form.args));
  };
  const working = busy !== null;

  return (
    <div className="settings-notify-program">
      <h3 className="settings-subtitle">{text.title}</h3>
      <p>{text.help}</p>
      {channel !== NotifyChannel.Auto && <p className="settings-warning">{text.onlyAuto}</p>}
      <TextField
        label={text.programLabel}
        hint={text.programHint}
        error={outcome?.kind === "required" ? text.programRequired : undefined}
        value={form.program}
        disabled={disabled || working}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setForm({ ...form, program: event.target.value })}
        onKeyDown={(event) => {
          // Enter não pode enviar o formulário das configurações por trás.
          if (event.key === "Enter") event.preventDefault();
        }}
      />
      <TextAreaField
        label={text.argsLabel}
        hint={text.argsHint}
        rows={3}
        value={form.args}
        disabled={disabled || working}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setForm({ ...form, args: event.target.value })}
      />
      <details className="settings-example">
        <summary>{text.example.summary}</summary>
        <p>{text.example.body}</p>
        <p className="settings-muted">{text.example.note}</p>
      </details>
      <p className="settings-muted">{text.confirmNote}</p>
      <div className="settings-actions">
        {saved !== null && (
          <Button
            variant={ButtonVariant.Ghost}
            disabled={disabled || working}
            loading={busy === "removing"}
            onClick={() => void run(null)}
          >
            {busy === "removing" ? text.removing : text.remove}
          </Button>
        )}
        <Button
          variant={ButtonVariant.Primary}
          disabled={disabled || working}
          loading={busy === "saving"}
          onClick={submit}
        >
          {busy === "saving" ? text.saving : text.save}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {outcome?.kind === "saved" && <Banner tone={BannerTone.Success}>{text.saved}</Banner>}
        {outcome?.kind === "removed" && <Banner tone={BannerTone.Success}>{text.removed}</Banner>}
        {outcome?.kind === "declined" && <Banner tone={BannerTone.Info}>{text.declined}</Banner>}
        {outcome?.kind === "refused" && <Banner tone={BannerTone.Warning}>{outcome.text}</Banner>}
        {outcome?.kind === "failed" && <Banner tone={BannerTone.Danger}>{text.failed}</Banner>}
      </div>
    </div>
  );
}

type TestState =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | { readonly kind: "error" }
  | { readonly kind: "done"; readonly result: TestResult };

/** "Enviar aviso de teste": manda um aviso inofensivo pelo caminho de verdade e conta o que aconteceu. */
function TestNotice({
  port,
  messages,
  blocked,
  dirty,
}: {
  readonly port: SettingsPort;
  readonly messages: SettingsMessages;
  readonly blocked: boolean;
  readonly dirty: boolean;
}) {
  const text = messages.notify.test;
  const [state, setState] = useState<TestState>({ kind: "idle" });
  const running = state.kind === "running";

  async function send() {
    setState({ kind: "running" });
    const result = await port.testNotification();
    if (result.ok) return setState({ kind: "done", result: describeTest(result.value, text) });
    // Um aviso de teste que o cca recusa por ser antigo nem chega aqui (a seção some); o resto é falha de envio.
    setState(result.error.code === CcaErrorCode.Cancelled ? { kind: "idle" } : { kind: "error" });
  }

  return (
    <div className="settings-notify-test">
      <h3 className="settings-subtitle">{text.title}</h3>
      <p className="settings-muted">{text.intro}</p>
      <div className="settings-actions settings-actions--start">
        <Button disabled={blocked || dirty || running} loading={running} onClick={() => void send()}>
          {running ? text.running : text.button}
        </Button>
      </div>
      {dirty && <p className="settings-muted">{text.saveFirst}</p>}
      <div role="status" aria-live="polite">
        {state.kind === "done" && (
          <Banner tone={state.result.kind === "delivered" ? BannerTone.Success : BannerTone.Warning}>
            {state.result.text}
          </Banner>
        )}
        {state.kind === "error" && <Banner tone={BannerTone.Danger}>{text.error}</Banner>}
      </div>
    </div>
  );
}
