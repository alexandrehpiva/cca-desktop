import { type ReactNode, useId } from "react";

/** Bloco da tela de configurações: título, uma linha de apresentação e o conteúdo. */
export function Section({
  title,
  intro,
  children,
}: {
  readonly title: string;
  readonly intro: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="settings-section" aria-labelledby={id}>
      <div className="settings-section__head">
        <h2 className="settings-section__title" id={id}>
          {title}
        </h2>
        <p className="settings-muted">{intro}</p>
      </div>
      {children}
    </section>
  );
}
