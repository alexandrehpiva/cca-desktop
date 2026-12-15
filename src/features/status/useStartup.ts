import { useCallback, useEffect, useState } from "react";
import type { StartupGateway } from "../../platform/startup";

export interface StartupControls {
  /** `null` enquanto lê ou quando o sistema não responde. */
  readonly enabled: boolean | null;
  readonly available: boolean;
  readonly busy: boolean;
  readonly failed: boolean;
  set(enabled: boolean): void;
}

/** "Abrir ao iniciar": o interruptor só muda para o que o sistema confirmou; se falhar, volta e avisa. */
export function useStartup(gateway: StartupGateway): StartupControls {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void gateway.isEnabled().then((result) => {
      if (!alive) return;
      if (result.ok) setEnabled(result.enabled);
      else setAvailable(false);
    });
    return () => {
      alive = false;
    };
  }, [gateway]);

  const set = useCallback(
    (wanted: boolean) => {
      setBusy(true);
      setFailed(false);
      void gateway.setEnabled(wanted).then((result) => {
        setBusy(false);
        if (result.ok) setEnabled(result.enabled);
        else setFailed(true);
      });
    },
    [gateway],
  );

  return { enabled, available, busy, failed, set };
}
