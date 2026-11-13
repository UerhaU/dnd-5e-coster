import { CATALOG_QUERY_MAX } from '@koster/shared';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useApi } from '../api/api-context';
import { CATEGORY_ICONS } from '../components/CategoryIcon';
import { SearchField } from '../components/Fields';
import { Icon } from '../components/Icon';
import { QueryError } from '../components/QueryError';
import { Toolbar } from '../components/Screen';

/**
 * Раскладка справочника (макет design/d1/02-reference.html): сверху — возврат в меню
 * и поиск по всему справочнику (Р54), слева — категории со счётчиками из API,
 * справа — список или карточка.
 */
export function ReferenceLayout() {
  const api = useApi();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api.categories() });

  // Общий поиск живёт в адресе главного экрана справочника: `#/reference?q=…`.
  const onHome = location.pathname === '/reference';
  // Карточка подсвечивает свою категорию: `/reference/entity/spell:fireball` → `spell`.
  const cardCategory = /^\/reference\/entity\/([a-z]+):/.exec(location.pathname)?.[1];
  const query = onHome ? (search.get('q') ?? '') : '';
  const changeQuery = (value: string) => {
    if (onHome) {
      const next = new URLSearchParams(search);
      if (value) next.set('q', value);
      else next.delete('q');
      next.delete('page');
      setSearch(next, { replace: true });
    } else {
      void navigate(`/reference?q=${encodeURIComponent(value)}`);
    }
  };

  return (
    <div className="screen reference-screen">
      <Toolbar
        back={{ to: '/', label: 'Главное меню' }}
        path={['Справочник']}
        actions={
          <SearchField
            className="toolbar__search"
            label="Поиск по всему справочнику"
            placeholder="Поиск по всему справочнику…"
            maxLength={CATALOG_QUERY_MAX}
            value={query}
            onChange={changeQuery}
          />
        }
      />
      <div className="reference-layout">
        <aside className="reference-nav" aria-label="Категории справочника">
          <span className="eyebrow">Библиотека правил</span>
          <p className="reference-nav__title">Справочник</p>
          {categories.isError && <QueryError error={categories.error} />}
          <nav>
            {categories.data?.categories.map((category) => (
              <NavLink
                key={category.id}
                to={`/reference/${category.id}`}
                className={({ isActive }) =>
                  isActive || category.id === cardCategory
                    ? 'reference-nav__link active'
                    : 'reference-nav__link'
                }
              >
                <Icon name={CATEGORY_ICONS[category.id]} />
                <span className="reference-nav__name">{category.nameRu}</span>
                <span className="reference-nav__count">{category.count}</span>
              </NavLink>
            ))}
          </nav>
          <p className="reference-nav__note">Правила D&amp;D 5e, редакция 2014 года.</p>
        </aside>
        <div className="reference-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
