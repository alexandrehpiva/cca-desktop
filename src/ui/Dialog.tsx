import { type ReactNode, useEffect, useId, useRef } from "react";
import { IconButton } from "./Button";

/**
 * Janela modal sobre o elemento nativo <dialog>: o foco fica preso dentro, Esc fecha e o foco volta
 * para quem abriu. Ações destrutivas devem ter o botão de cancelar como primeiro foco (`autoFocus`).
 */
export function Dialog({
  open,
  title,
  onClose,
  closeLabel,
  children,
  footer,
  wide = false,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly closeLabel: string;
  readonly children: ReactNode;
  readonly footer: ReactNode;
  /** Para listas e formulários maiores: a janela fica mais larga. */
  readonly wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={wide ? "ui-dialog ui-dialog--wide" : "ui-dialog"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // O Esc já fecha (onCancel); tocar no fundo escurecido é um atalho para quem usa mouse ou toque.
      onPointerDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <>
          <div className="ui-dialog__body">
            <div className="ui-dialog__head">
              <h2 className="ui-dialog__title" id={titleId}>
                {title}
              </h2>
              <IconButton icon="close" label={closeLabel} size="sm" onClick={onClose} />
            </div>
            <div className="ui-dialog__text">{children}</div>
          </div>
          <div className="ui-dialog__footer">{footer}</div>
        </>
      )}
    </dialog>
  );
}
