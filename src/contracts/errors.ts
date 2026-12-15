/** Falhas que a camada que chama o cca pode devolver. A tela traduz o código; nunca mostra saída crua. */
export const CcaErrorCode = {
  NotInstalled: "cca-not-installed",
  Unsupported: "cca-version-unsupported",
  EnvironmentUnavailable: "environment-unavailable",
  TimedOut: "timed-out",
  Cancelled: "cancelled",
  CommandFailed: "command-failed",
  BadOutput: "bad-output",
} as const;
export type CcaErrorCode = (typeof CcaErrorCode)[keyof typeof CcaErrorCode];

export interface CcaError {
  readonly code: CcaErrorCode;
  /** Frase do próprio cca, já sem segredo; só para o detalhe expansível. */
  readonly detail: string | null;
  /** Código estável da recusa do cca (por exemplo `recent-write`), quando houver; a tela o traduz. */
  readonly ccaCode: string | null;
}
