/** Janela da semana que está para expirar: passo, texto de "equivale a X%" e o aviso só informativo. */

/** Horas de uma semana, para o "equivale a X% da semana". */
export const WEEK_HOURS = 168;
/** Acima disto a tela só informa; nada é recusado e não há máximo. */
export const WEEK_WINDOW_INFO_ABOVE_HOURS = 30;

/** Percentual da semana que a janela cobre, com uma casa decimal. */
export function weekShare(hours: number): number {
  return Math.round((hours / WEEK_HOURS) * 1000) / 10;
}

/**
 * Um passo para cima ou para baixo. Um valor fora do passo (um 12 que ficou gravado) vai para o múltiplo
 * mais próximo no sentido pedido; nunca abaixo do mínimo.
 */
export function stepWindow(current: number, direction: 1 | -1, step: number, min: number): number {
  const ratio = current / step;
  const next = direction === 1 ? Math.floor(ratio + 1e-9) + 1 : Math.ceil(ratio - 1e-9) - 1;
  return Math.max(min, next * step);
}
