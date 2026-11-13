import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { useApi } from '../api/api-context';
import { searchParamsFromSearch, withFilter } from '../catalog/list-params';
import { categoryCountText, searchResultSummary } from '../catalog/search-format';
import { CategoryIcon } from '../components/CategoryIcon';
import { EmptyState } from '../components/Feedback';
import { Pager } from '../components/ListControls';
import { QueryError } from '../components/QueryError';

/**
 * Справочник: результаты поиска по всему каталогу (Р54). Строка поиска и категории —
 * в раскладке справочника (ReferenceLayout); пока запрос пуст, здесь подсказка.
 */
export function ReferenceHome() {
  const api = useApi();
  const [search, setSearch] = useSearchParams();
  const params = searchParamsFromSearch(search);
  const query = params.q ?? '';

  const results = useQuery({
    queryKey: ['search', params],
    queryFn: () => api.search(params),
    enabled: query !== '',
    placeholderData: keepPreviousData,
  });

  const change = (key: 'page', value: string) =>
    setSearch(withFilter(search, key, value), { replace: false });

  return (
    <main className="page">
      <h1>Справочник</h1>

      {query === '' ? (
        <EmptyState icon="book" title="Все нужные правила — без подключения">
          Выберите категорию слева или ищите по всему справочнику сразу: «меч», «щит», «эльф»,
          «fireball».
        </EmptyState>
      ) : (
        <>
          {results.isError && <QueryError error={results.error} />}
          {results.data && (
            <>
              <p className="muted" data-testid="result-count">
                Найдено: {results.data.total}
                {results.data.byCategory.length > 0 &&
                  ` (${results.data.byCategory.map(categoryCountText).join(', ')})`}
              </p>
              <ul className="result-list" aria-label="Результаты поиска">
                {results.data.items.map((item) => (
                  <li key={item.id}>
                    <Link className="result" to={`/reference/entity/${item.id}`}>
                      <CategoryIcon category={item.category} />
                      <span>
                        <span className="result__name">{item.nameRu}</span>{' '}
                        <span className="muted">{item.nameEn}</span>
                        <br />
                        <span className="result__meta" data-testid="result-category">
                          {searchResultSummary(item)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager
                page={results.data.page}
                total={results.data.total}
                pageSize={results.data.pageSize}
                onPage={(page) => change('page', String(page))}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
