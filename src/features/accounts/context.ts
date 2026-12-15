import { createContext, useContext } from "react";
import type { AccountOperation, ClaudeProbe } from "../../contracts/accounts";
import type { CcaError } from "../../contracts/errors";
import type { AccountGateway, Result, StatusGateway } from "../../contracts/gateway";
import type { Locale } from "../../i18n";
import type { CcaGateway, Compatibility } from "../../platform/cca";
import type { PriorityDeps } from "../priority";
import type { AccountReading } from "../status";
import type { AccountsMessages } from "./messages";

export type CapabilityState =
  | { readonly state: "checking" }
  | { readonly state: "ready"; readonly compatibility: Compatibility }
  | { readonly state: "failed"; readonly error: CcaError };

export interface AccountActions {
  readonly messages: AccountsMessages;
  readonly capability: CapabilityState;
  /** O cca instalado oferece o que a operação precisa. */
  supports(operation: AccountOperation): boolean;
  /** Há uma operação em andamento: as demais esperam. */
  readonly busy: boolean;
  readonly readings: readonly AccountReading[];
  swapTo(reading: AccountReading): void;
  manage(reading: AccountReading): void;
  signInAgain(reading: AccountReading): void;
  openAdd(): void;
  recheck(): void;
  probeClaude(): Promise<Result<ClaudeProbe>>;
}

export const ActionsContext = createContext<AccountActions | null>(null);

export function useAccountActions(): AccountActions {
  const actions = useContext(ActionsContext);
  if (actions === null) throw new Error("account actions are only available inside the accounts frame");
  return actions;
}

/** O que as ações precisam de fora: as portas para o nativo e a língua. Entra por `AccountsProvider`. */
export interface FrameDeps {
  readonly accounts: AccountGateway;
  readonly cca: Pick<CcaGateway, "probeCompatibility">;
  readonly status: StatusGateway;
  readonly locale: Locale;
  /** A leitura da prioridade; sem ela as telas não mostram nada de prioridade. */
  readonly priority?: PriorityDeps;
}

export const DepsContext = createContext<FrameDeps | null>(null);

export function useAccountsDeps(): FrameDeps {
  const deps = useContext(DepsContext);
  if (deps === null) throw new Error("wrap the accounts screen in AccountsProvider");
  return deps;
}
