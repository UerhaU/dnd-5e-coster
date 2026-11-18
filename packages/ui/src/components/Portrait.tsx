import { useQuery } from '@tanstack/react-query';
import { useApi } from '../api/api-context';
import { Icon } from './Icon';

// Портрет персонажа (Р38): PNG 128×128 с обводкой, масштаб — ближайшим соседом.
// Без портрета — пиктограмма в рамке (Решения Д1). Картинка декоративная: имя
// персонажа всегда рядом.

export function Portrait({
  characterId,
  updatedAt,
  size = 'small',
}: {
  characterId: string;
  /** Время изменения портрета из ответа API; `null` — портрета нет. */
  updatedAt: string | null;
  /** 64 px (вдвое меньше, без искажения пикселей) или 128 px. */
  size?: 'small' | 'large';
}) {
  const api = useApi();
  const portrait = useQuery({
    queryKey: ['portrait', characterId, updatedAt],
    queryFn: () => api.portrait(characterId),
    enabled: updatedAt !== null,
    staleTime: Infinity,
  });
  const png = updatedAt === null ? null : portrait.data?.png;
  if (!png) {
    return (
      <span className={`portrait-placeholder portrait--${size}`} aria-hidden="true">
        <Icon name="person" size="large" />
      </span>
    );
  }
  return (
    <img
      className={`portrait-image portrait--${size}`}
      src={`data:image/png;base64,${png}`}
      alt=""
      width={128}
      height={128}
      data-testid="portrait-image"
    />
  );
}
