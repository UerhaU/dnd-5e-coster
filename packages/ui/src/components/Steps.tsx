import { Icon } from './Icon';

// Шаги мастера (components.html, «Шаги»): номер в кружке, готовый — галочка, с ошибкой — «!»,
// текущий — заливка акцентом и `aria-current="step"`. Недоступный шаг виден с причиной.

export type StepState = 'todo' | 'done' | 'error';

export interface StepItem {
  title: string;
  state: StepState;
  /** Почему шаг пока недоступен — подсказка и текст для чтения с экрана. */
  disabledReason?: string | undefined;
}

const STATE_TEXT: Record<StepState, string> = {
  todo: 'не завершён',
  done: 'готов',
  error: 'есть ошибки',
};

export function Steps({
  label,
  steps,
  current,
  onSelect,
}: {
  label: string;
  steps: readonly StepItem[];
  current: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className="steps" aria-label={label}>
      <ol>
        {steps.map((step, index) => {
          const active = index === current;
          const number = String(index + 1).padStart(2, '0');
          return (
            <li key={step.title}>
              <button
                type="button"
                className={['step', active && 'is-active', `is-${step.state}`]
                  .filter(Boolean)
                  .join(' ')}
                aria-current={active ? 'step' : undefined}
                aria-disabled={step.disabledReason ? true : undefined}
                title={step.disabledReason}
                aria-label={`Шаг ${index + 1}: ${step.title}, ${
                  step.disabledReason ?? STATE_TEXT[step.state]
                }`}
                onClick={() => onSelect(index)}
              >
                <span className="step__index" aria-hidden="true">
                  {step.state === 'done' && !active ? (
                    <Icon name="check" size="small" />
                  ) : step.state === 'error' && !active ? (
                    '!'
                  ) : (
                    number
                  )}
                </span>
                <span className="step__title">{step.title}</span>
                {step.disabledReason && <Icon name="lock" size="small" />}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Полоса готовности: «k из N шагов готовы». */
export function StepProgress({ done, total }: { done: number; total: number }) {
  return (
    <span className="step-progress">
      <span>
        {done} из {total} шагов готовы
      </span>
      <span
        className="step-progress__bar"
        role="progressbar"
        aria-label="Готовность персонажа"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span style={{ width: `${(done / total) * 100}%` }} />
      </span>
    </span>
  );
}
