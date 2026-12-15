import { useEffect, useRef } from "react";
import type { PanelGateway } from "../../platform/panel";

/** As partes do painel, em pixels, no tamanho natural do conteúdo (sem limite de janela). */
export interface PanelParts {
  readonly head: number;
  readonly content: number;
  readonly foot: number;
  /** Folga de cima e de baixo do corpo, em volta do conteúdo. */
  readonly bodyPadding: number;
  /** Bordas do painel. */
  readonly border: number;
}

/** Altura que o painel inteiro teria sem rolagem; arredonda para cima para não sobrar 1 px de barra. */
export function naturalHeight(parts: PanelParts): number {
  return Math.ceil(parts.head + parts.content + parts.foot + parts.bodyPadding + parts.border);
}

const height = (element: HTMLElement | null) => element?.getBoundingClientRect().height ?? 0;

function paddingOf(element: HTMLElement | null): number {
  if (element === null) return 0;
  const style = getComputedStyle(element);
  return (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
}

function borderOf(element: HTMLElement | null): number {
  if (element === null) return 0;
  const style = getComputedStyle(element);
  return (Number.parseFloat(style.borderTopWidth) || 0) + (Number.parseFloat(style.borderBottomWidth) || 0);
}

export interface PanelFitRefs {
  readonly frame: React.RefObject<HTMLDivElement | null>;
  readonly head: React.RefObject<HTMLElement | null>;
  readonly body: React.RefObject<HTMLDivElement | null>;
  readonly content: React.RefObject<HTMLDivElement | null>;
  readonly foot: React.RefObject<HTMLElement | null>;
}

/**
 * Mede o conteúdo do painel e pede ao nativo a altura certa, sempre que algo muda: número de contas, avisos,
 * fonte, zoom ou tamanho da janela. Só pede de novo quando o número muda, então o redimensionamento que o próprio
 * pedido causa não vira laço. O corpo rola sozinho quando o nativo limita a janela à tela.
 */
export function usePanelFit(panel: PanelGateway): PanelFitRefs {
  const refs: PanelFitRefs = {
    frame: useRef<HTMLDivElement>(null),
    head: useRef<HTMLElement>(null),
    body: useRef<HTMLDivElement>(null),
    content: useRef<HTMLDivElement>(null),
    foot: useRef<HTMLElement>(null),
  };

  useEffect(() => {
    let last = 0;
    let scheduled = 0;
    const measure = () => {
      const next = naturalHeight({
        head: height(refs.head.current),
        content: height(refs.content.current),
        foot: height(refs.foot.current),
        bodyPadding: paddingOf(refs.body.current),
        border: borderOf(refs.frame.current),
      });
      if (next <= 0 || next === last) return;
      last = next;
      void panel.fitHeight(next);
    };
    const schedule = () => {
      cancelAnimationFrame(scheduled);
      scheduled = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    for (const part of [refs.head.current, refs.content.current, refs.foot.current]) {
      if (part !== null) observer?.observe(part);
    }
    // Zoom e mudança de monitor mudam a densidade sem mudar o conteúdo; a fonte, ao carregar, muda o texto.
    window.addEventListener("resize", schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(scheduled);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [panel, refs.body, refs.content, refs.foot, refs.frame, refs.head]);

  return refs;
}
