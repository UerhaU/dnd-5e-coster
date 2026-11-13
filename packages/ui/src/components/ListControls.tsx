import { CATALOG_QUERY_MAX } from '@koster/shared';
import { Button } from './Button';
import { SearchField, SelectField } from './Fields';

// Общие элементы экранов-списков каталога: поиск, выбор фильтра, страницы.

/**
 * Поле поиска. Запрос сразу пишется в адрес экрана, без задержки: каталог
 * локальный, а «Назад» из карточки всегда возвращает к набранному запросу.
 */
export function SearchInput({
  value,
  label,
  placeholder,
  onChange,
}: {
  value: string;
  label: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <SearchField
      className="list-search"
      label={label}
      placeholder={placeholder}
      maxLength={CATALOG_QUERY_MAX}
      value={value}
      onChange={onChange}
    />
  );
}

export interface FilterOption {
  value: string | number;
  label: string;
  count?: number;
}

export function FilterSelect({
  label,
  value,
  options,
  anyLabel = 'Любой',
  onChange,
}: {
  label: string;
  value: string;
  options: readonly FilterOption[];
  anyLabel?: string;
  onChange: (value: string) => void;
}) {
  return (
    <SelectField label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{anyLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.count === undefined ? option.label : `${option.label} (${option.count})`}
        </option>
      ))}
    </SelectField>
  );
}

export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) {
    return null;
  }
  return (
    <nav className="pager" aria-label="Страницы">
      <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Назад
      </Button>
      <span className="pager__page">
        Страница {page} из {pageCount}
      </span>
      <Button disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
        Дальше →
      </Button>
    </nav>
  );
}
