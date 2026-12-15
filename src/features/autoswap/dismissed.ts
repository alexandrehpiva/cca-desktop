/** Avisos que a pessoa dispensou, lembrados neste computador (o aviso informativo não precisa voltar). */
const NOTICE_STORAGE_PREFIX = "cca-desktop.autoswap.notice-dismissed.";

export function readDismissed(key: string): boolean {
  try {
    return window.localStorage.getItem(NOTICE_STORAGE_PREFIX + key) === "1";
  } catch {
    return false;
  }
}

export function rememberDismissed(key: string): void {
  try {
    window.localStorage.setItem(NOTICE_STORAGE_PREFIX + key, "1");
  } catch {
    // Sem armazenamento, o aviso volta na próxima abertura: aceitável para um aviso informativo.
  }
}

/** O aviso de que a troca automática vem ligada não muda de dia para dia: a chave é só o código. */
export const DEFAULT_ON_DISMISS_KEY = "auto-default-on";
