import { useCallback, useEffect, useState } from "react";
import { type AccountFilterStore, resolveSelection } from "./model";

/**
 * A escolha de contas, guardada no armazenamento local. `available` são os valores que existem agora; o que foi
 * guardado e já não existe é ignorado, e se nada sobra a escolha volta a "todas".
 */
export function useAccountFilter(store: AccountFilterStore, available: readonly string[]) {
  const [stored, setStored] = useState(() => store.read());
  const selection = resolveSelection(stored, available);

  useEffect(() => {
    store.write(stored);
  }, [store, stored]);

  const change = useCallback(
    (next: readonly string[]) => setStored(resolveSelection(next, available)),
    [available],
  );
  return { selection, change };
}
