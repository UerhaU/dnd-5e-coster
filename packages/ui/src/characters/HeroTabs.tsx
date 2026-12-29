import { Link } from 'react-router';
import { ItemArt } from './ItemArt';
export function HeroTabs({
  id,
  active,
  level,
}: {
  id: string;
  active: 'sheet' | 'gear' | 'spells';
  level: number;
}) {
  const path = '/characters/' + id;
  return (
    <header className="hero-nav">
      <Link to="/characters" aria-label="Мои персонажи">
        <ItemArt icon={34} />
        КОСТЁР
      </Link>
      <nav>
        <Link
          to={path}
          aria-label="Лист персонажа"
          aria-current={active === 'sheet' ? 'page' : undefined}
        >
          Персонаж
        </Link>
        <Link
          to={path + '/equipment'}
          aria-label="Экипировка"
          aria-current={active === 'gear' ? 'page' : undefined}
        >
          Инвентарь
        </Link>
        <Link to={path + '?spells'} aria-current={active === 'spells' ? 'page' : undefined}>
          Заклинания
        </Link>
      </nav>
      {level < 20 && (
        <Link className="advance-link" to={path + '/level-up'}>
          Повысить уровень
        </Link>
      )}
    </header>
  );
}
