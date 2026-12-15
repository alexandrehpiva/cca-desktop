import "./accounts.css";

import type { ReactNode } from "react";
import { PriorityBanner } from "../priority";
import type { AccountsExtension } from "../status";
import { CardActions, RowAction, Toolbar } from "./CardActions";
import { DepsContext, type FrameDeps } from "./context";
import { FirstUse } from "./FirstUse";
import { AccountsFrame } from "./Frame";

export { buttonMethod, type ConfirmationMethod, findConfirmationMethod } from "./confirmation";
export { WithConfirmation } from "./WithConfirmation";

/** As ações sobre as contas (trocar, desfazer, cadastrar, gerenciar, primeiro uso) para a tela Contas. */
export const accountsExtension: AccountsExtension = {
  Frame: AccountsFrame,
  Banner: PriorityBanner,
  Toolbar,
  CardActions,
  RowAction,
  Setup: FirstUse,
};

/** Dá às ações as portas para o nativo; envolve a tela Contas. */
export function AccountsProvider({
  deps,
  children,
}: {
  readonly deps: FrameDeps;
  readonly children: ReactNode;
}) {
  return <DepsContext.Provider value={deps}>{children}</DepsContext.Provider>;
}
