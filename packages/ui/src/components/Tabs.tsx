import { useId, useRef, type ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: string;
  /** Почему вкладка недоступна (видно в подсказке и для диктора). */
  disabledReason?: string | undefined;
}

/**
 * Вкладки «Гравюры»: активная — киноварная полоса сверху. Стрелки ← → переключают,
 * Home/End — к первой и последней доступной вкладке.
 */
export function Tabs({
  label,
  items,
  active,
  onChange,
  children,
}: {
  label: string;
  items: readonly TabItem[];
  active: string;
  onChange: (id: string) => void;
  children: ReactNode;
}) {
  const baseId = useId();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const enabled = items.filter((item) => !item.disabledReason);

  const move = (offset: number | 'first' | 'last') => {
    const index = enabled.findIndex((item) => item.id === active);
    const next =
      offset === 'first'
        ? enabled[0]
        : offset === 'last'
          ? enabled[enabled.length - 1]
          : enabled[(index + offset + enabled.length) % enabled.length];
    if (next) {
      onChange(next.id);
      refs.current.get(next.id)?.focus();
    }
  };

  return (
    <div className="tabs">
      <div
        role="tablist"
        aria-label={label}
        className="tabs__list"
        onKeyDown={(event) => {
          const keys: Record<string, number | 'first' | 'last'> = {
            ArrowRight: 1,
            ArrowLeft: -1,
            Home: 'first',
            End: 'last',
          };
          const offset = keys[event.key];
          if (offset !== undefined) {
            event.preventDefault();
            move(offset);
          }
        }}
      >
        {items.map((item) => (
          <button
            key={item.id}
            ref={(node) => {
              if (node) refs.current.set(item.id, node);
              else refs.current.delete(item.id);
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${item.id}`}
            aria-selected={item.id === active}
            aria-controls={`${baseId}-panel`}
            tabIndex={item.id === active ? 0 : -1}
            disabled={Boolean(item.disabledReason)}
            title={item.disabledReason}
            className="tabs__tab"
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active}`}
        className="tabs__panel"
      >
        {children}
      </div>
    </div>
  );
}
