/** Porta entre a tela e a camada que chama o cca. A implementação com Tauri mora em src/platform. */
import type { AccountOperation, ClaudeProbe, SessionEnd, SessionEvent } from "./accounts";
import type { ApprovalRequest, AssistantEvent } from "./assistant";
import type { AutoStatusExtended, DecisionsReport, SimulationOverrides, SimulationReport } from "./autoSwap";
import type { CcaError } from "./errors";
import type { PriorityStatus } from "./priority";
import type { StatusReport } from "./status";
import type { UsageReport } from "./usage";

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CcaError };

export type Unsubscribe = () => void;

export interface StatusGateway {
  readStatus(options: { readonly live: boolean }): Promise<Result<StatusReport>>;
}

export interface AccountGateway {
  /**
   * Roda uma operação de conta no modo do app. Os eventos (confirmação, etapas do cadastro) chegam em
   * `onEvent` enquanto roda; o resultado diz como terminou. Um cca antigo demais é `cca-version-unsupported`.
   */
  run(operation: AccountOperation, onEvent: (event: SessionEvent) => void): Promise<Result<SessionEnd>>;
  /** Responde ao pedido de confirmação que está na tela (o nativo guarda o nonce; aqui só o número do pedido). */
  decide(requestId: number, approve: boolean, method: string): Promise<boolean>;
  /** O código que a página de login mostrou; vai direto à entrada do cca e não é guardado. */
  submitCode(code: string): Promise<boolean>;
  cancel(): Promise<boolean>;
  /** Abre de novo o endereço de login (só https). */
  openBrowser(url: string): Promise<boolean>;
  probeClaude(): Promise<Result<ClaudeProbe>>;
}

export interface UsageGateway {
  /** Tokens do período (dias `AAAA-MM-DD`, inclusive). Sem `refresh`, só o que o cca já guardou. */
  readUsage(range: {
    readonly from: string;
    readonly to: string;
    readonly refresh?: boolean;
  }): Promise<Result<UsageReport>>;
}

export interface AssistantGateway {
  subscribe(listener: (event: AssistantEvent) => void): Unsubscribe;
  send(text: string): Promise<Result<void>>;
  decide(approval: ApprovalRequest["approvalId"], allowed: boolean): Promise<Result<void>>;
  stop(): Promise<Result<void>>;
}

/** A troca automática explicada: só leitura. Um cca sem a função `auto-explain` é `cca-version-unsupported`. */
export interface AutoSwapPort {
  /** Decisões da mais nova para a mais antiga (`limit` de 1 a 200). */
  readDecisions(limit: number): Promise<Result<DecisionsReport>>;
  /** `auto status` com os campos novos (modo, última decisão, semana, prioridade, avisos). */
  readStatus(): Promise<Result<AutoStatusExtended>>;
  /** O que a regra faria agora, sem medir de novo; `with` simula ajustes ainda não salvos. */
  readSimulation(options?: { readonly with?: SimulationOverrides }): Promise<Result<SimulationReport>>;
}

/**
 * A prioridade de uma conta. A leitura é direta; iniciar, estender e encerrar são `AccountOperation`s e passam
 * pela conversa de contas (`AccountGateway.run`), com a confirmação por botão no início.
 */
export interface PriorityPort {
  readStatus(): Promise<Result<PriorityStatus>>;
}
