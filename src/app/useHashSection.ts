import { useSyncExternalStore } from "react";
import { type Section, sectionFromHash } from "./sections";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** Seção atual, guardada no endereço: o botão de voltar e um link direto funcionam. */
export function useHashSection(): { readonly section: Section; readonly hash: string } {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  return { section: sectionFromHash(hash), hash };
}
