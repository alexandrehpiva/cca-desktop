import type { ReactNode } from "react";
import type { Messages } from "../i18n";
import { StateKind, StateView } from "../ui";
import { Section } from "./sections";

/** Conteúdo de cada seção. As funcionalidades (painel, consumo, histórico, configurações) entram aqui. */
export type Views = Readonly<Partial<Record<Section, ReactNode>>>;

const ICONS = {
  [Section.Accounts]: "accounts",
  [Section.Usage]: "usage",
  [Section.History]: "history",
  [Section.Settings]: "settings",
} as const;

/** Estado de uma seção que ainda não tem dados: vazio, sem número algum. */
export function EmptyView({ section, messages }: { readonly section: Section; readonly messages: Messages }) {
  const view = messages.views[section];
  return (
    <StateView kind={StateKind.Empty} icon={ICONS[section]} title={view.emptyTitle}>
      {view.emptyBody}
    </StateView>
  );
}
