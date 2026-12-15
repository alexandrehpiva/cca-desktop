/**
 * Só no desenvolvimento (`?demo=usage`): responde no lugar do lado nativo, com os dados fictícios das fixtures,
 * para ver a tela no navegador. O gateway e a leitura do contrato são os de verdade.
 * `?demo=usage&state=empty|legacy|error|slow|many|local-models` mostra os outros estados (`many`: oito contas; `local-models`: modelos sem preço).
 */

import full from "../../../contracts/fixtures/usage.v1.json" with { type: "json" };
import empty from "../../../contracts/fixtures/usage-empty.v1.json" with { type: "json" };
import type { Invoke } from "../../platform/cca";

const MANY_ACCOUNTS = ["work-a", "work-b", "personal", "studio", "lab", "client-a", "client-b", "side"];

/** Espalha os grupos do exemplo por oito contas, para ver o filtro com busca. */
function spread(report: typeof full): typeof full {
  return {
    ...report,
    buckets: report.buckets.map((bucket, index) =>
      bucket.accountId === null
        ? bucket
        : { ...bucket, accountId: MANY_ACCOUNTS[index % MANY_ACCOUNTS.length] ?? bucket.accountId },
    ),
  };
}

export function demoInvoke(state: string | null): Invoke {
  return async (command) => {
    if (state === "slow") await new Promise(() => undefined);
    if (command === "cca_probe") {
      return state === "legacy"
        ? { kind: "legacy" }
        : { kind: "current", ccaVersion: "0.6.0", features: ["usage-tokens"] };
    }
    if (command === "cca_usage_tokens") {
      if (state === "error") throw { code: "timed-out", detail: null, ccaCode: null };
      if (state === "many") return spread(full);
      if (state === "local-models") return withLocalModels();
      return state === "empty" ? empty : full;
    }
    throw { code: "command-failed", detail: null, ccaCode: null };
  };
}

/** Consumo com modelos que a tabela não cobre: um sem preço único e dois que vêm de configurações locais. */
function withLocalModels() {
  const buckets = full.buckets.filter((bucket) => bucket.model !== "claude-future-model-9");
  const sample = buckets[0];
  if (sample === undefined) return full;
  const extra = ["claude-haiku-5-5", "grok-4.7-low", "grok-4.7-medium"].map((model) => ({
    ...sample,
    model,
  }));
  return { ...full, buckets: [...buckets, ...extra] };
}
