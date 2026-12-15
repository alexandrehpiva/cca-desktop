import { useCallback, useEffect, useState } from "react";
import type { NoticeKind, NoticePrefs, NotificationsView } from "../../contracts/notifications";
import type { NotificationsPort } from "../../platform/notifications";
import { Banner, BannerTone, Card, StateKind, StateView, Switch } from "../../ui";
import type { SettingsMessages } from "./messages";

const KINDS: readonly { readonly kind: NoticeKind; readonly pref: keyof NoticePrefs }[] = [
  { kind: "active-changed", pref: "activeChanged" },
  { kind: "all-blocked", pref: "allBlocked" },
  { kind: "account-returned", pref: "accountReturned" },
];

/** Notificações do sistema quando o app está no ícone (AC-17): liga e desliga por tipo. */
export function NoticesSection({
  port,
  messages,
}: {
  readonly port: NotificationsPort;
  readonly messages: SettingsMessages;
}) {
  const [view, setView] = useState<NotificationsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await port.read();
    if (result.ok) {
      setView(result.value);
      setFailed(false);
    } else setFailed(true);
  }, [port]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(pref: keyof NoticePrefs, on: boolean) {
    if (view === null) return;
    setBusy(true);
    const result = await port.write({ ...view.prefs, [pref]: on });
    setBusy(false);
    if (result.ok) {
      setView(result.value);
      setSaved(true);
      setFailed(false);
    } else {
      setSaved(false);
      setFailed(true);
    }
  }

  if (view === null) {
    return failed ? (
      <StateView kind={StateKind.Error} title={messages.notices.unavailable} />
    ) : (
      <StateView kind={StateKind.Loading} title={messages.notices.loading} />
    );
  }

  return (
    <div className="settings-notices">
      {view.permission === "denied" && (
        <Banner tone={BannerTone.Warning} title={messages.notices.permissionDeniedTitle}>
          {messages.notices.permissionDenied}
        </Banner>
      )}
      {failed && <Banner tone={BannerTone.Danger}>{messages.notices.failed}</Banner>}
      <Card>
        <fieldset className="settings-notices__list">
          <legend className="sr-only">{messages.sections.appNotices.title}</legend>
          {KINDS.map(({ kind, pref }) => {
            const covered = view.coveredByCca.includes(kind);
            const text = messages.notices.kinds[kind];
            return (
              <div className="settings-field" key={kind}>
                <Switch
                  label={text.label}
                  hint={covered ? messages.notices.coveredBy : text.hint}
                  checked={view.prefs[pref] && !covered}
                  disabled={busy || covered}
                  onChange={(on) => void toggle(pref, on)}
                />
              </div>
            );
          })}
        </fieldset>
        {view.permission === "prompt" && (
          <p className="settings-muted">{messages.notices.permissionPromptHint}</p>
        )}
        <p className="settings-muted">{messages.notices.note}</p>
        <p className="settings-muted" role="status" aria-live="polite">
          {saved ? messages.notices.saved : ""}
        </p>
      </Card>
    </div>
  );
}
