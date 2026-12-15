import { useEffect, useState } from "react";
import { AutoNoticeCode } from "../../contracts/autoSwap";
import type { AutoSwapPort } from "../../contracts/gateway";
import type { Locale } from "../../i18n";
import { Banner, BannerTone } from "../../ui";
import { DEFAULT_ON_DISMISS_KEY, readDismissed, rememberDismissed } from "./dismissed";
import { autoSwapMessagesFor } from "./messages";

/**
 * O aviso de que a troca automática vem ligada, nas Configurações (AC-55): aparece enquanto o cca diz que
 * não há arquivo de configuração e some quando a pessoa o dispensa. O texto é do app, nunca o do cca.
 */
export function DefaultOnNotice({
  port,
  locale,
}: {
  readonly port: Pick<AutoSwapPort, "readStatus"> | undefined;
  readonly locale: Locale;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (port === undefined || readDismissed(DEFAULT_ON_DISMISS_KEY)) return;
    let current = true;
    void port.readStatus().then((result) => {
      if (!current || !result.ok) return;
      setShown(result.value.notices?.some((notice) => notice.code === AutoNoticeCode.AutoDefaultOn) === true);
    });
    return () => {
      current = false;
    };
  }, [port]);
  if (!shown) return null;
  const messages = autoSwapMessagesFor(locale);
  return (
    <Banner
      tone={BannerTone.Info}
      dismissLabel={messages.notices.dismiss}
      onDismiss={() => {
        rememberDismissed(DEFAULT_ON_DISMISS_KEY);
        setShown(false);
      }}
    >
      {messages.notices.defaultOn}
    </Banner>
  );
}
