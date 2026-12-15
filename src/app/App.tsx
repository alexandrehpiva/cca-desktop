import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { type Locale, messagesFor } from "../i18n";
import { IconButton, Spinner } from "../ui";
import { AssistantPane } from "./AssistantPane";
import { Sidebar } from "./Sidebar";
import { useHashSection } from "./useHashSection";
import { useTheme } from "./useTheme";
import { EmptyView, type Views } from "./views";

/** Catálogo de componentes, só no desenvolvimento (endereço #/design). Não entra no app instalado. */
const Gallery = import.meta.env.DEV ? lazy(() => import("../ui/Gallery")) : null;
const DOCKED_ASSISTANT_MIN_WIDTH = 1100;

export interface AppProps {
  readonly locale: Locale;
  /** Telas das funcionalidades; a seção sem tela própria mostra o estado vazio. */
  readonly views?: Views;
  readonly assistant?: {
    readonly onSend?: (text: string) => void;
    readonly conversation?: ReactNode;
  };
}

export function App({ locale, views = {}, assistant = {} }: AppProps) {
  const messages = messagesFor(locale);
  const { section, hash } = useHashSection();
  const theme = useTheme();
  const [assistantOpen, setAssistantOpen] = useState(() => window.innerWidth >= DOCKED_ASSISTANT_MIN_WIDTH);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const title = messages.nav[section];
  useEffect(() => {
    document.title = `${title} - ${messages.app.name}`;
    // Ao trocar de seção o foco vai para o título, para o teclado e o leitor de tela seguirem junto.
    if (firstRender.current) firstRender.current = false;
    else titleRef.current?.focus();
  }, [title, messages.app.name]);

  useEffect(() => {
    if (!assistantOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && window.innerWidth < DOCKED_ASSISTANT_MIN_WIDTH) setAssistantOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assistantOpen]);

  if (Gallery !== null && hash === "#/design") {
    return (
      <Suspense fallback={<Spinner label={messages.states.loading} />}>
        <Gallery />
      </Suspense>
    );
  }

  return (
    <div className="app" data-assistant={assistantOpen ? "open" : "closed"}>
      <a className="skip-link" href="#main">
        {messages.app.skipToContent}
      </a>
      <Sidebar messages={messages} current={section} theme={theme.preference} onTheme={theme.choose} />
      <div className="workspace">
        <header className="topbar">
          <h1 className="topbar__title" ref={titleRef} tabIndex={-1}>
            {title}
          </h1>
          <IconButton
            icon="sparkle"
            label={assistantOpen ? messages.assistant.close : messages.assistant.open}
            pressed={assistantOpen}
            onClick={() => setAssistantOpen((open) => !open)}
          />
        </header>
        <main className="content" id="main">
          <div className="content__inner">
            {views[section] ?? <EmptyView section={section} messages={messages} />}
          </div>
        </main>
      </div>
      {assistantOpen && (
        <>
          <button
            type="button"
            className="scrim"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setAssistantOpen(false)}
          />
          <AssistantPane
            messages={messages}
            onClose={() => setAssistantOpen(false)}
            {...(assistant.onSend === undefined ? {} : { onSend: assistant.onSend })}
          >
            {assistant.conversation}
          </AssistantPane>
        </>
      )}
    </div>
  );
}
