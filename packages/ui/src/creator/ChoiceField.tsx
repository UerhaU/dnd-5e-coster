import type { ChoiceOption } from '@koster/shared';
import { useId, useState } from 'react';
import { MultiChoice, Radio, SearchField, SelectField } from '../components/Fields';
import type { SheetChoice } from './build-edit';

// Один выбор движка (`sheet.choices[]`) на экране: сколько выбрать и из чего — от движка,
// варианты — от сервера (`choiceOptions`). Недоступные варианты видны с причиной.

/** Больше стольких вариантов — поиск по списку. */
const SEARCH_FROM = 16;
/** Один из многих — выпадающий список вместо переключателей. */
const SELECT_FROM = 12;

export function ChoiceField({
  choice,
  options,
  value,
  onChange,
  error,
}: {
  choice: SheetChoice;
  options: readonly ChoiceOption[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  error?: string | undefined;
}) {
  const [query, setQuery] = useState('');
  const groupId = useId();
  const needle = query.trim().toLocaleLowerCase('ru');
  const visible =
    needle === ''
      ? options
      : options.filter(
          (option) =>
            option.label.toLocaleLowerCase('ru').includes(needle) || value.includes(option.value),
        );
  const label = (option: ChoiceOption) =>
    option.hint ? `${option.label} · ${option.hint}` : option.label;

  if (options.length === 0) {
    return (
      <div className="choice-field" data-choice={choice.id}>
        <h3>{choice.label}</h3>
        <p className="muted">
          {choice.kind === 'spell' && choice.id.endsWith('#prepared')
            ? 'Сначала запишите заклинания в книгу — подготовить можно только из неё.'
            : 'Вариантов нет: проверьте источники и прошлые шаги.'}
        </p>
      </div>
    );
  }

  // Повтор разрешён («два воинских оружия»): по выпадающему списку на каждую штуку.
  if (choice.allowRepeat && choice.count > 1) {
    return (
      <fieldset className="choice-field" data-choice={choice.id}>
        <legend>{choice.label}</legend>
        {Array.from({ length: choice.count }, (_, index) => (
          <SelectField
            key={index}
            label={`${choice.label}: ${index + 1}-й`}
            value={value[index] ?? ''}
            error={index === 0 ? error : undefined}
            onChange={(event) => {
              const next = [...value];
              next[index] = event.target.value;
              onChange(next.filter(Boolean));
            }}
          >
            <option value="">— выберите —</option>
            {options.map((option) => (
              <option
                key={option.value}
                value={option.value}
                disabled={Boolean(option.disabledReason)}
              >
                {label(option)}
              </option>
            ))}
          </SelectField>
        ))}
      </fieldset>
    );
  }

  if (choice.count === 1 && options.length >= SELECT_FROM) {
    const current = options.find((option) => option.value === value[0]);
    return (
      <div className="choice-field" data-choice={choice.id}>
        <SelectField
          label={choice.label}
          value={value[0] ?? ''}
          error={error}
          onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}
        >
          <option value="">— выберите —</option>
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={Boolean(option.disabledReason)}
            >
              {option.disabledReason ? `${label(option)} — недоступно` : label(option)}
            </option>
          ))}
        </SelectField>
        {current?.hint && <p className="caption">{current.hint}</p>}
        <DisabledList options={options} />
      </div>
    );
  }

  if (choice.count === 1) {
    return (
      <fieldset
        className="choice-field"
        data-choice={choice.id}
        aria-describedby={error ? `${groupId}-e` : undefined}
      >
        <legend>{choice.label}</legend>
        <div className="choice-field__grid">
          {options.map((option) => (
            <Radio
              key={option.value}
              name={groupId}
              label={option.label}
              hint={option.hint}
              checked={value[0] === option.value}
              disabledReason={option.disabledReason}
              onChange={() => onChange([option.value])}
            />
          ))}
        </div>
        {error && (
          <p id={`${groupId}-e`} className="control__note control__note--error">
            ! {error}
          </p>
        )}
      </fieldset>
    );
  }

  return (
    <div className="choice-field" data-choice={choice.id}>
      {options.length >= SEARCH_FROM && (
        <SearchField
          label={`Поиск: ${choice.label}`}
          placeholder="Название…"
          value={query}
          onChange={setQuery}
        />
      )}
      <MultiChoice
        legend={choice.label}
        options={visible.map((option) => ({
          value: option.value,
          label: label(option),
          disabledReason: option.disabledReason,
        }))}
        selected={value}
        limit={choice.count}
        onChange={onChange}
      />
      {choice.upTo && (
        <p className="caption">Можно выбрать меньше: подготовленные меняются после отдыха.</p>
      )}
      {error && <p className="control__note control__note--error">! {error}</p>}
    </div>
  );
}

/** Под выпадающим списком: какие варианты недоступны и почему. */
function DisabledList({ options }: { options: readonly ChoiceOption[] }) {
  const disabled = options.filter((option) => option.disabledReason);
  if (disabled.length === 0) return null;
  return (
    <ul className="choice-field__disabled">
      {disabled.map((option) => (
        <li key={option.value}>
          <b>{option.label}</b> — {option.disabledReason}
        </li>
      ))}
    </ul>
  );
}
