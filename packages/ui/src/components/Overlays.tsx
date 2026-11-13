import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';

// Подсказка, модальное окно и опасное подтверждение (components.html).

/**
 * Подсказка: открывается наведением и фокусом. Клавиша T (или Е в русской раскладке)
 * закрепляет её и затемняет фон, Esc закрывает (Решения Д1).
 */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!pinned) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPinned(false);
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pinned]);

  return (
    <span
      className={pinned ? 'tooltip is-pinned' : 'tooltip'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => !pinned && setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => !pinned && setOpen(false)}
      onKeyDown={(event) => {
        const key = event.key.toLowerCase();
        if (open && (key === 't' || key === 'е')) {
          event.preventDefault();
          setPinned(true);
        } else if (event.key === 'Escape') {
          setPinned(false);
          setOpen(false);
        }
      }}
    >
      <span aria-describedby={open ? id : undefined}>{children}</span>
      {pinned && <span className="tooltip__scrim" aria-hidden="true" />}
      {(open || pinned) && (
        <span id={id} role="tooltip" className="tooltip__body">
          {content}
          <span className="tooltip__hint">
            {pinned ? 'Esc — закрыть' : 'T — закрепить подсказку'}
          </span>
        </span>
      )}
    </span>
  );
}

/** Модальное окно на `<dialog>`: фокус внутри, Esc и «Закрыть» вызывают `onClose`. */
export function Modal({
  title,
  open,
  onClose,
  children,
  actions,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && (
        <>
          <header className="modal__top">
            <h2 id={titleId}>{title}</h2>
            <Button variant="quiet" aria-label="Закрыть" onClick={onClose}>
              ×
            </Button>
          </header>
          <div className="modal__body">{children}</div>
          {actions && <footer className="modal__actions">{actions}</footer>}
        </>
      )}
    </dialog>
  );
}

/** Опасное подтверждение: что именно пропадёт и кнопка «Да, …». */
export function ConfirmDialog({
  title,
  open,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  open: boolean;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      title={title}
      open={open}
      onClose={onCancel}
      actions={
        <>
          <Button onClick={onCancel}>Отмена</Button>
          <Button variant="danger" loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
