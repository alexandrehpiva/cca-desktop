/** Marca do app: um anel de uso aberto com o ponto da conta em uso. Decorativa; o nome vem do texto ao lado. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" className="logo__plate" />
      <path className="logo__ring" d="M22.5 9.5A9.5 9.5 0 1 0 25.5 16" />
      <circle className="logo__dot" cx="16" cy="16" r="3" />
    </svg>
  );
}
