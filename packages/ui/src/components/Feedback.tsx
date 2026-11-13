import { useEffect, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

// Бейджи, теги, карточки, пустое состояние, ошибка, скелетон, уведомление (components.html).

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'accent';

export function Badge({
  tone = 'neutral',
  children,
  testId,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  testId?: string | undefined;
}) {
  return (
    <span className={`badge badge--${tone}`} data-testid={testId}>
      {children}
    </span>
  );
}

/** Тег фильтра: нажатие снимает фильтр. */
export function Tag({
  children,
  onRemove,
  disabledReason,
}: {
  children: ReactNode;
  onRemove: () => void;
  disabledReason?: string | undefined;
}) {
  return (
    <Button
      variant="quiet"
      className="tag"
      onClick={onRemove}
      disabledReason={disabledReason}
      aria-label={typeof children === 'string' ? `Снять фильтр: ${children}` : undefined}
    >
      <>
        {children} <span aria-hidden="true">×</span>
      </>
    </Button>
  );
}

/** Карточка объекта: знак, название, мелкая строка. */
export function ObjectCard({
  icon,
  title,
  meta,
  children,
}: {
  icon?: IconName | undefined;
  title: ReactNode;
  meta?: ReactNode | undefined;
  children?: ReactNode | undefined;
}) {
  return (
    <div className="object-card">
      {icon && <Icon name={icon} size="large" className="object-card__icon" />}
      <div>
        <div className="object-card__title">{title}</div>
        {meta && <div className="object-card__meta">{meta}</div>}
        {children}
      </div>
    </div>
  );
}

/** Пустое состояние: знак, заголовок, пояснение и действие. */
export function EmptyState({
  icon = 'scroll',
  title,
  children,
  action,
  testId,
}: {
  icon?: IconName | undefined;
  title: string;
  children?: ReactNode | undefined;
  action?: ReactNode | undefined;
  testId?: string | undefined;
}) {
  return (
    <div className="empty-state" data-testid={testId}>
      <Icon name={icon} size="large" />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Блок ошибки: знак, текст и, если можно, «Повторить». */
export function ErrorBlock({
  title,
  children,
  onRetry,
}: {
  title: string;
  children?: ReactNode | undefined;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="error-block" role="alert">
      <span className="error-block__mark" aria-hidden="true">
        !
      </span>
      <div>
        <b>{title}</b>
        {children && <p>{children}</p>}
        {onRetry && (
          <Button variant="quiet" onClick={onRetry}>
            Повторить
          </Button>
        )}
      </div>
    </div>
  );
}

/** Скелетон: серые строки на время загрузки. */
export function Skeleton({ lines = 3, label = 'Загрузка' }: { lines?: number; label?: string }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className="skeleton__line" />
      ))}
    </div>
  );
}

/** Уведомление внизу экрана; закрывается само через `timeout` мс. */
export function Toast({
  children,
  onClose,
  timeout = 4000,
}: {
  children: ReactNode;
  onClose: () => void;
  timeout?: number | undefined;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, timeout);
    return () => window.clearTimeout(timer);
  }, [onClose, timeout]);
  return (
    <div className="toast" role="status">
      {children}
    </div>
  );
}
