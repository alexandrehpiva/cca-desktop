/** Sobreposições de preço guardadas só neste computador, no armazenamento local da janela do app. */
import { z } from "zod";
import { type PriceOverrides, priceOverrideSchema } from "./pricing";

const STORAGE_KEY = "cca-desktop.price-overrides";

const storedSchema = z.object({ version: z.literal(1), models: z.record(z.string(), priceOverrideSchema) });

export interface OverrideStore {
  read(): PriceOverrides;
  write(overrides: PriceOverrides): void;
}

/** Conteúdo ilegível ou fora do formato vale como nenhuma sobreposição: a tabela segue valendo. */
export function localOverrideStore(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): OverrideStore {
  return {
    read() {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw === null) return {};
        const parsed = storedSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data.models : {};
      } catch {
        return {};
      }
    },
    write(overrides) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, models: overrides }));
      } catch {
        // Sem espaço ou armazenamento bloqueado: a sobreposição vale nesta sessão e se perde ao fechar.
      }
    },
  };
}
