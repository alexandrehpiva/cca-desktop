/** Filtro por conta: a escolha, a regra de "todas" e a gravação local. Sem texto de tela. */

/** A linha "sem conta" é uma opção própria; este valor nunca coincide com o id de uma conta. */
export const UNASSIGNED = "\u0000unassigned";

/** Valor da opção de uma conta; `null` é "sem conta". */
export const optionValue = (accountId: string | null): string => accountId ?? UNASSIGNED;

/**
 * Escolha efetiva: só o que ainda existe entre as opções, sem repetir. Nenhuma sobrando, ou todas escolhidas,
 * volta a "todas" (lista vazia). Ids de contas removidas somem sem aviso.
 */
export function resolveSelection(chosen: readonly string[], available: readonly string[]): string[] {
  const known = available.filter((value, index) => available.indexOf(value) === index);
  const kept = known.filter((value) => chosen.includes(value));
  return kept.length === 0 || kept.length === known.length ? [] : kept;
}

/** Com a lista vazia ("todas") tudo passa. */
export const passes = (selection: readonly string[], accountId: string | null): boolean =>
  selection.length === 0 || selection.includes(optionValue(accountId));

export interface AccountFilterStore {
  read(): string[];
  write(chosen: readonly string[]): void;
}

/** Conteúdo ilegível vale como "todas". Fica só neste computador, no armazenamento local da janela. */
export function localAccountFilterStore(
  key: string,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): AccountFilterStore {
  return {
    read() {
      try {
        const raw = storage.getItem(key);
        const parsed: unknown = raw === null ? [] : JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
      } catch {
        return [];
      }
    },
    write(chosen) {
      try {
        storage.setItem(key, JSON.stringify(chosen));
      } catch {
        // Armazenamento cheio ou bloqueado: a escolha vale nesta sessão e se perde ao fechar.
      }
    },
  };
}
