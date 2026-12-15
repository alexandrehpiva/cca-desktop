import type { IconName } from "../ui";

export const Section = {
  Accounts: "accounts",
  Usage: "usage",
  History: "history",
  Settings: "settings",
} as const;
export type Section = (typeof Section)[keyof typeof Section];

/** Ordem da barra lateral: o que se olha todo dia primeiro, o ajuste por último. */
export const SECTIONS: readonly { readonly id: Section; readonly icon: IconName }[] = [
  { id: Section.Accounts, icon: "accounts" },
  { id: Section.Usage, icon: "usage" },
  { id: Section.History, icon: "history" },
  { id: Section.Settings, icon: "settings" },
];

const ROUTE_PREFIX = "#/";

export function sectionFromHash(hash: string): Section {
  const id = hash.startsWith(ROUTE_PREFIX) ? hash.slice(ROUTE_PREFIX.length) : "";
  return SECTIONS.find((section) => section.id === id)?.id ?? Section.Accounts;
}

export function hashForSection(section: Section): string {
  return `${ROUTE_PREFIX}${section}`;
}
