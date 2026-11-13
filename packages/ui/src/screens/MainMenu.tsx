import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useApi } from '../api/api-context';
import { Icon, type IconName } from '../components/Icon';
import { describeHealth } from '../health-status';
import engraving from '../theme/images/menu-engraving.webp';

// Главное меню (Р33, макет design/d1/01-menu.html). Работают «Мои персонажи» (этап 4.1)
// и «Справочник», остальные пункты видны, но неактивны.
interface MenuItem {
  label: string;
  icon: IconName;
  to?: string;
}

const MAIN_ITEMS: MenuItem[] = [
  { label: 'Подключиться к игре', icon: 'flame' },
  { label: 'Мои персонажи', icon: 'person', to: '/characters' },
  { label: 'Мои кампании', icon: 'map' },
  { label: 'Справочник', icon: 'book', to: '/reference' },
  { label: 'Хоумбрю', icon: 'quill' },
];

const SMALL_ITEMS: MenuItem[] = [
  { label: 'Настройки', icon: 'settings' },
  { label: 'Выход', icon: 'exit' },
];

function MenuEntry({ item, small = false }: { item: MenuItem; small?: boolean }) {
  const className = small ? 'main-menu__item main-menu__item--small' : 'main-menu__item';
  if (item.to) {
    return (
      <Link className={className} to={item.to}>
        <Icon name={item.icon} />
        <span className="main-menu__label">{item.label}</span>
        {!small && (
          <span className="main-menu__chevron" aria-hidden="true">
            ›
          </span>
        )}
      </Link>
    );
  }
  return (
    <span className={`${className} main-menu__item--disabled`} aria-disabled="true">
      <Icon name={item.icon} />
      <span className="main-menu__label">{item.label}</span>
      <span className="main-menu__later">появится позже</span>
    </span>
  );
}

export function MainMenu() {
  const api = useApi();
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.health() });

  return (
    <main className="menu-screen">
      <img className="menu-screen__art" src={engraving} alt="" />
      <div className="menu-screen__panel">
        <h1 className="menu-screen__title">Костёр</h1>
        <p className="menu-screen__edition">
          <span>Dungeons &amp; Dragons</span>
          <span>5e / 2014</span>
        </p>
        <nav aria-label="Главное меню">
          <ul className="main-menu">
            {MAIN_ITEMS.map((item) => (
              <li key={item.label}>
                <MenuEntry item={item} />
              </li>
            ))}
          </ul>
          <ul className="main-menu main-menu--small">
            {SMALL_ITEMS.map((item) => (
              <li key={item.label}>
                <MenuEntry item={item} small />
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <footer className="menu-screen__footer">
        <span
          className={health.isError ? 'status-dot status-dot--error' : 'status-dot'}
          aria-hidden="true"
        />
        <span data-testid="health-status">
          {describeHealth(
            health.isPending
              ? { kind: 'loading' }
              : health.isError
                ? { kind: 'error', message: health.error.message }
                : { kind: 'ok', health: health.data },
          )}
        </span>
        <Link className="menu-screen__about" to="/about">
          О программе и лицензии
        </Link>
      </footer>
    </main>
  );
}
