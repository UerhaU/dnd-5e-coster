import type { ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * Верхняя панель экрана (макеты Д1): возврат, путь и действия справа.
 * Путь — текст, не ссылки: ссылка назад одна.
 */
export function Toolbar({
  back,
  path,
  actions,
}: {
  back?: { to: string; label: string };
  path?: readonly string[];
  actions?: ReactNode;
}) {
  return (
    <header className="toolbar">
      {back && (
        <Link className="toolbar__back" to={back.to}>
          ← {back.label}
        </Link>
      )}
      {path && path.length > 0 && (
        <span className="toolbar__path" aria-label="Где вы">
          {path.join(' / ')}
        </span>
      )}
      {actions && <div className="toolbar__actions">{actions}</div>}
    </header>
  );
}

/** Экран программы: панель сверху и рабочая область во всю высоту окна. */
export function Screen({
  toolbar,
  className,
  children,
}: {
  toolbar?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={['screen', className].filter(Boolean).join(' ')}>
      {toolbar}
      <div className="screen__body">{children}</div>
    </div>
  );
}
