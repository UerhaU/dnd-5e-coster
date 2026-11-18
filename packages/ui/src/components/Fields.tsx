import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Icon } from './Icon';

// Поля ввода «Гравюры» (components.html): подпись сверху, состояние — рамкой, знаком и текстом.

interface StateProps {
  /** Почему поле недоступно — текст под полем. */
  disabledReason?: string | undefined;
  /** Ошибка значения — текст под полем, рамка ошибки. */
  error?: string | undefined;
  /** Значение загружается: поле недоступно, знак ожидания. */
  loading?: boolean | undefined;
}

function FieldNote({
  id,
  error,
  reason,
}: {
  id: string;
  error?: string | undefined;
  reason?: string | undefined;
}) {
  if (error) {
    return (
      <span id={id} className="control__note control__note--error">
        <span aria-hidden="true">! </span>
        {error}
      </span>
    );
  }
  if (reason) {
    return (
      <span id={id} className="control__note">
        {reason}
      </span>
    );
  }
  return null;
}

function stateAttributes(id: string, { disabledReason, error, loading }: StateProps) {
  return {
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || disabledReason ? id : undefined,
    'aria-busy': loading || undefined,
  };
}

export interface TextFieldProps
  extends StateProps, Omit<InputHTMLAttributes<HTMLInputElement>, 'children'> {
  label: ReactNode;
}

/** Поле ввода с подписью. */
export function TextField({
  label,
  disabledReason,
  error,
  loading,
  disabled,
  className,
  ...rest
}: TextFieldProps) {
  const noteId = useId();
  return (
    <label className={['field', loading && 'is-loading', className].filter(Boolean).join(' ')}>
      <span className="field__label">{label}</span>
      <input
        {...rest}
        className="input"
        disabled={Boolean(disabled || disabledReason || loading)}
        {...stateAttributes(noteId, { disabledReason, error, loading })}
      />
      <FieldNote id={noteId} error={error} reason={disabledReason} />
    </label>
  );
}

export interface TextAreaFieldProps
  extends StateProps, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'children'> {
  label: ReactNode;
}

/** Многострочное поле с подписью: описание персонажа (часть Г3). */
export function TextAreaField({
  label,
  disabledReason,
  error,
  loading,
  disabled,
  className,
  ...rest
}: TextAreaFieldProps) {
  const noteId = useId();
  return (
    <label className={['field', loading && 'is-loading', className].filter(Boolean).join(' ')}>
      <span className="field__label">{label}</span>
      <textarea
        rows={4}
        {...rest}
        className="input input--area"
        disabled={Boolean(disabled || disabledReason || loading)}
        {...stateAttributes(noteId, { disabledReason, error, loading })}
      />
      <FieldNote id={noteId} error={error} reason={disabledReason} />
    </label>
  );
}

export interface SearchFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'value'
> {
  /** Подпись для диктора (видимой подписи у поиска нет — есть знак лупы). */
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** Поле поиска со знаком лупы. */
export function SearchField({ label, value, onChange, className, ...rest }: SearchFieldProps) {
  return (
    <span className={['search', className].filter(Boolean).join(' ')}>
      <Icon name="search" size="small" />
      <input
        {...rest}
        type="search"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

export interface SelectFieldProps
  extends StateProps, Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label: ReactNode;
  children: ReactNode;
}

/** Выпадающий список с подписью. */
export function SelectField({
  label,
  disabledReason,
  error,
  loading,
  disabled,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  const noteId = useId();
  return (
    <label className={['field', loading && 'is-loading', className].filter(Boolean).join(' ')}>
      <span className="field__label">{label}</span>
      <select
        {...rest}
        className="select"
        disabled={Boolean(disabled || disabledReason || loading)}
        {...stateAttributes(noteId, { disabledReason, error, loading })}
      >
        {children}
      </select>
      <FieldNote id={noteId} error={error} reason={disabledReason} />
    </label>
  );
}

/** Число ± (уровень, количество). Границы — от вызывающего; поле само ничего не считает. */
export function NumberStepper({
  label,
  value,
  min,
  max,
  onChange,
  disabledReason,
  error,
}: StateProps & {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const noteId = useId();
  const disabled = Boolean(disabledReason);
  return (
    <span className="control">
      <span className={error ? 'stepper is-error' : 'stepper'}>
        <button
          type="button"
          aria-label={`${label}: уменьшить`}
          disabled={disabled || value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <input
          type="number"
          aria-label={label}
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          {...stateAttributes(noteId, { disabledReason, error })}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
          }}
        />
        <button
          type="button"
          aria-label={`${label}: увеличить`}
          disabled={disabled || value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </span>
      <FieldNote id={noteId} error={error} reason={disabledReason} />
    </span>
  );
}

export interface CheckProps
  extends StateProps, Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> {
  label: ReactNode;
  /** Пояснение мелким текстом под подписью. */
  hint?: ReactNode | undefined;
}

function Check({
  kind,
  label,
  hint,
  disabledReason,
  error,
  loading,
  disabled,
  className,
  ...rest
}: CheckProps & { kind: 'checkbox' | 'switch' | 'radio' }) {
  const noteId = useId();
  return (
    <label
      className={['check', `check--${kind}`, error && 'is-error', className]
        .filter(Boolean)
        .join(' ')}
    >
      <input
        {...rest}
        type={kind === 'radio' ? 'radio' : 'checkbox'}
        role={kind === 'switch' ? 'switch' : undefined}
        disabled={Boolean(disabled || disabledReason || loading)}
        {...stateAttributes(noteId, { disabledReason, error, loading })}
      />
      <span className="check__text">
        {label}
        {hint && <small>{hint}</small>}
        <FieldNote id={noteId} error={error} reason={disabledReason} />
      </span>
    </label>
  );
}

export function Checkbox(props: CheckProps) {
  return <Check kind="checkbox" {...props} />;
}

/** Переключатель: флажок с ролью `switch`. */
export function Switch(props: CheckProps) {
  return <Check kind="switch" {...props} />;
}

export function Radio(props: CheckProps) {
  return <Check kind="radio" {...props} />;
}

/**
 * Выбор N из списка: счётчик «Выбрано k из N»; когда набрано N, остальные варианты
 * недоступны с причиной. Сколько можно выбрать — от вызывающего (из движка).
 */
export function MultiChoice({
  legend,
  options,
  selected,
  limit,
  onChange,
}: {
  legend: string;
  options: readonly { value: string; label: string; disabledReason?: string | undefined }[];
  selected: readonly string[];
  limit: number;
  onChange: (selected: string[]) => void;
}) {
  const full = selected.length >= limit;
  return (
    <fieldset className="multi-choice">
      <legend>{legend}</legend>
      <p className="multi-choice__count" aria-live="polite">
        Выбрано <b>{selected.length}</b> из {limit}
      </p>
      {options.map((option) => {
        const checked = selected.includes(option.value);
        const reason =
          option.disabledReason ?? (!checked && full ? `Уже выбрано ${limit}` : undefined);
        return (
          <Checkbox
            key={option.value}
            label={option.label}
            checked={checked}
            disabledReason={reason}
            onChange={() =>
              onChange(
                checked
                  ? selected.filter((value) => value !== option.value)
                  : [...selected, option.value],
              )
            }
          />
        );
      })}
    </fieldset>
  );
}
