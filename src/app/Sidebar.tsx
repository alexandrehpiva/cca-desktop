import type { Messages } from "../i18n";
import { Icon, Segmented } from "../ui";
import { Logo } from "./Logo";
import { hashForSection, SECTIONS, type Section } from "./sections";
import { ThemePreference } from "./useTheme";

export function Sidebar({
  messages,
  current,
  theme,
  onTheme,
}: {
  readonly messages: Messages;
  readonly current: Section;
  readonly theme: ThemePreference;
  readonly onTheme: (next: ThemePreference) => void;
}) {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <Logo />
        <span className="sidebar__name">{messages.app.name}</span>
      </div>
      <nav className="sidebar__nav" aria-label={messages.nav.label}>
        {SECTIONS.map(({ id, icon }) => (
          <a
            key={id}
            className="nav-link"
            href={hashForSection(id)}
            aria-current={id === current ? "page" : undefined}
            title={messages.nav[id]}
          >
            <Icon name={icon} />
            <span className="nav-link__text">{messages.nav[id]}</span>
          </a>
        ))}
      </nav>
      <div className="sidebar__foot">
        <Segmented
          legend={messages.theme.label}
          iconOnly
          value={theme}
          onChange={onTheme}
          options={[
            { value: ThemePreference.System, label: messages.theme.system, icon: "monitor" },
            { value: ThemePreference.Light, label: messages.theme.light, icon: "sun" },
            { value: ThemePreference.Dark, label: messages.theme.dark, icon: "moon" },
          ]}
        />
      </div>
    </aside>
  );
}
