import type { Breakdown } from '@koster/rules';
import { signed } from './sheet-format';

// Число листа с разбором (раздел 22 документа движка): итог видно сразу,
// по щелчку — из чего он сложился и что ситуативно не вошло в итог.

export function BreakdownValue({
  value,
  format = 'plain',
  testId,
}: {
  value: Breakdown;
  /** `modifier` — со знаком (+2), `plain` — как есть (16). */
  format?: 'plain' | 'modifier';
  testId?: string;
}) {
  const total = format === 'modifier' ? signed(value.total) : String(value.total);
  return (
    <details className="breakdown" data-testid={testId}>
      <summary aria-label={`${value.label}: ${total}, разбор`}>
        <span className="breakdown__total" data-testid={testId && `${testId}-total`}>
          {total}
        </span>
      </summary>
      <div className="breakdown__parts">
        <div className="breakdown__title">{value.label}</div>
        {value.parts.length === 0 ? (
          <div className="muted">Нет слагаемых</div>
        ) : (
          <ul>
            {value.parts.map((part, index) => (
              <li key={`${part.grantId ?? part.label}-${index}`}>
                <span>{part.label}</span>{' '}
                <span className="breakdown__part">{signedPart(part.value, index)}</span>
              </li>
            ))}
          </ul>
        )}
        {value.notes && value.notes.length > 0 && (
          <ul className="breakdown__notes" aria-label="Не вошло в итог">
            {value.notes.map((note) => (
              <li key={note} className="muted">
                {note}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

/** Первое слагаемое — основа без знака плюс, остальные — со знаком. */
function signedPart(value: number, index: number): string {
  return index === 0 ? String(value) : signed(value);
}
