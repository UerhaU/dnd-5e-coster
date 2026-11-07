import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api/api-context';
import { STATUS_TEXT, summaryLine, updatedText } from '../characters/sheet-format';
import { QueryError } from '../components/QueryError';

// «Мои персонажи» (этап 4.1, временная тема Р14): список, открыть лист, удалить черновик.
// Конструктора пока нет (часть Г, после Д1): черновики создаются через API.

export function CharacterList() {
  const api = useApi();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['characters'],
    queryFn: () => api.characters({ pageSize: 100 }),
    staleTime: 0,
  });
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCharacter(id),
    onSuccess: async () => {
      setConfirming(null);
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
    },
  });

  return (
    <main className="page">
      <Link className="back-link" to="/">
        ← Главное меню
      </Link>
      <h1>Мои персонажи</h1>
      <p className="muted">
        Лист только для просмотра: конструктор появится позже. Нажмите на число, чтобы увидеть, из
        чего оно сложилось.
      </p>

      {list.isError && <QueryError error={list.error} />}
      {remove.isError && <QueryError error={remove.error} />}
      {list.data && list.data.items.length === 0 && (
        <p data-testid="characters-empty">Персонажей пока нет.</p>
      )}
      {list.data && list.data.items.length > 0 && (
        <ul className="result-list" aria-label="Персонажи">
          {list.data.items.map((character) => (
            <li key={character.id} className="character-row">
              <Link className="result" to={`/characters/${encodeURIComponent(character.id)}`}>
                <span>
                  <span className="result__name">{character.name || 'Без имени'}</span>{' '}
                  <span className={`badge${character.status === 'final' ? ' badge--ok' : ''}`}>
                    {STATUS_TEXT[character.status]}
                  </span>
                  <br />
                  <span className="result__meta">{summaryLine(character)}</span>
                  <br />
                  <span className="muted">Изменён {updatedText(character.updatedAt)}</span>
                </span>
              </Link>
              {character.status === 'draft' &&
                (confirming === character.id ? (
                  <span className="character-row__actions">
                    <button
                      type="button"
                      className="button--danger"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(character.id)}
                    >
                      Да, удалить
                    </button>
                    <button type="button" onClick={() => setConfirming(null)}>
                      Отмена
                    </button>
                  </span>
                ) : (
                  <span className="character-row__actions">
                    <button
                      type="button"
                      aria-label={`Удалить черновик ${character.name || 'без имени'}`}
                      onClick={() => setConfirming(character.id)}
                    >
                      Удалить
                    </button>
                  </span>
                ))}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
