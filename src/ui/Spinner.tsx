/** Indicador de andamento. Sem `label`, é decorativo (o botão ou a região já anunciam o andamento). */
export function Spinner({ label }: { readonly label?: string }) {
  if (label === undefined) return <span className="ui-spinner" aria-hidden="true" />;
  return <span className="ui-spinner" role="status" aria-label={label} />;
}

export function Skeleton({ width, height }: { readonly width?: string; readonly height?: string }) {
  return (
    <span
      className="ui-skeleton"
      aria-hidden="true"
      style={{ width: width ?? "100%", height: height ?? "1rem" }}
    />
  );
}
