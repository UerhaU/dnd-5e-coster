import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'quiet';

/** Классы кнопки: и для `<button>`, и для ссылок, которые выглядят как кнопки. */
export function buttonClass(variant: ButtonVariant = 'secondary', extra?: string): string {
  return ['button', `button--${variant}`, extra].filter(Boolean).join(' ');
}

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ButtonVariant;
  icon?: IconName | undefined;
  /** Кнопка-иконка: текст только для диктора и подсказки. */
  iconOnly?: boolean;
  /** Идёт действие: кнопка недоступна, рядом крутится знак ожидания. */
  loading?: boolean | undefined;
  /** Почему кнопка недоступна. Показывается под ней (компоненты Д1: «недоступно с причиной»). */
  disabledReason?: string | undefined;
  /** Ошибка действия: рамка ошибки и текст под кнопкой. */
  error?: string | undefined;
  children: ReactNode;
}

/** Кнопка «Гравюры»: основная, второстепенная, опасная, тихая; все состояния Д1. */
export function Button({
  variant = 'secondary',
  icon,
  iconOnly = false,
  loading = false,
  disabledReason,
  error,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const noteId = useId();
  const isDisabled = Boolean(disabled || disabledReason || loading);
  const note = error ?? (disabledReason && !loading ? disabledReason : undefined);
  const button = (
    <button
      {...rest}
      type={type}
      className={buttonClass(
        variant,
        [iconOnly && 'button--icon', error && 'is-error', loading && 'is-loading', className]
          .filter(Boolean)
          .join(' ') || undefined,
      )}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={note ? noteId : rest['aria-describedby']}
      aria-label={iconOnly && typeof children === 'string' ? children : rest['aria-label']}
      title={iconOnly && typeof children === 'string' ? children : rest.title}
    >
      {icon && <Icon name={icon} size="small" />}
      {!iconOnly && <span className="button__text">{children}</span>}
      {loading && <span className="spinner" aria-hidden="true" />}
    </button>
  );
  if (!note) return button;
  return (
    <span className="control">
      {button}
      <span id={noteId} className={error ? 'control__note control__note--error' : 'control__note'}>
        {error && <span aria-hidden="true">! </span>}
        {note}
      </span>
    </span>
  );
}
