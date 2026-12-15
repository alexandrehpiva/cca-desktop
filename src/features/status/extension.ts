/**
 * Pontos de encaixe da tela Contas para quem age sobre as contas (cadastro, troca, gerência).
 * A tela Contas só lê e mostra; quem fornece uma `AccountsExtension` decide o que aparece nos cartões e na barra.
 */
import type { ComponentType, ReactNode } from "react";
import type { AccountReading } from "./model";
import type { StatusControls } from "./useStatusReport";

/** Por que o assistente de primeiro uso aparece no lugar da lista. */
export type SetupReason =
  | { readonly kind: "empty" }
  /** A leitura das contas falhou com este código (cca ausente, antigo ou fora do ar). */
  | { readonly kind: "error"; readonly code: string };

export interface AccountsFrameProps {
  readonly status: StatusControls;
  readonly readings: readonly AccountReading[];
  readonly children: ReactNode;
}

export interface AccountsExtension {
  /** Envolve a tela inteira: guarda o estado das ações (janelas, operação em andamento) e dá contexto aos demais. */
  readonly Frame: ComponentType<AccountsFrameProps>;
  /** Logo abaixo da barra, acima dos cartões (a prioridade e o aviso do fim dela). */
  readonly Banner?: ComponentType<{ readonly readings: readonly AccountReading[] }>;
  /** Ao lado de "Medir agora". */
  readonly Toolbar: ComponentType;
  /** No pé de cada cartão. */
  readonly CardActions: ComponentType<{ readonly reading: AccountReading }>;
  /** Na linha de cada conta da lista compacta do painel da bandeja (o "Usar" curto). */
  readonly RowAction: ComponentType<{ readonly reading: AccountReading }>;
  /** No lugar da lista vazia e dos erros de instalação. */
  readonly Setup: ComponentType<{ readonly reason: SetupReason }>;
}
