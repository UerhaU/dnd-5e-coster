import type { CharacterStatus } from '@koster/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApi } from '../api/api-context';
import { STATUS_TEXT, summaryLine, updatedText } from '../characters/sheet-format';
import { Button, buttonClass } from '../components/Button';
import { EmptyState, Skeleton } from '../components/Feedback';
import { SearchField } from '../components/Fields';
import { Portrait } from '../components/Portrait';
import { ConfirmDialog } from '../components/Overlays';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { emptyBuild } from '../creator/build-edit';

// «Мои персонажи» (этап 4.1, макет design/d1/03-characters.html): список, открыть лист,
// удалить черновик, создать персонажа и продолжить черновик в конструкторе (часть Г2).

type Filter = 'all' | CharacterStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все персонажи' },
  { id: 'final', label: 'Готовые' },
  { id: 'draft', label: 'Черновики' },
];

export function CharacterList() {
  const api = useApi();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['characters'],
    queryFn: () => api.characters({ pageSize: 100 }),
    staleTime: 0,
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState<{ id: string; name: string } | null>(null);
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: () => api.createCharacter(emptyBuild()),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
      void navigate(`/characters/${encodeURIComponent(created.character.id)}/edit?step=1`);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCharacter(id),
    onSuccess: async () => {
      setConfirming(null);
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
    },
  });

  const needle = query.trim().toLocaleLowerCase('ru');
  const items = (list.data?.items ?? []).filter(
    (character) =>
      (filter === 'all' || character.status === filter) &&
      (needle === '' ||
        `${character.name} ${summaryLine(character)}`.toLocaleLowerCase('ru').includes(needle)),
  );

  return (
    <Screen
      className="characters-screen"
      toolbar={
        <Toolbar
          back={{ to: '/', label: 'Главное меню' }}
          path={['Личная библиотека', 'Мои персонажи']}
          actions={
            <Button
              variant="primary"
              loading={create.isPending}
              error={create.isError ? 'Не удалось создать черновик' : undefined}
              onClick={() => create.mutate()}
            >
              + Создать персонажа
            </Button>
          }
        />
      }
    >
      <div className="characters-layout">
        <aside className="library-sidebar">
          <span className="eyebrow">Библиотека</span>
          <h1>Мои персонажи</h1>
          <SearchField
            label="Поиск персонажей"
            placeholder="Имя, раса, класс…"
            value={query}
            onChange={setQuery}
          />
          <nav className="library-sidebar__filters" aria-label="Фильтр персонажей">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="library-sidebar__filter"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                <span>{item.label}</span>
                {item.id === 'all' && list.data && (
                  <span className="numeric">{list.data.total}</span>
                )}
              </button>
            ))}
          </nav>
          <p className="library-sidebar__note muted">
            Персонаж в библиотеке и его версии в кампаниях хранятся отдельно.
          </p>
        </aside>

        <main className="character-list">
          <span className="eyebrow">Личная библиотека</span>
          <div className="page-heading">
            <h2>Ваши персонажи</h2>
            <span className="muted">
              Лист только для просмотра. Нажмите на число, чтобы увидеть, из чего оно сложилось.
            </span>
          </div>

          {list.isError && <QueryError error={list.error} />}
          {remove.isError && <QueryError error={remove.error} />}
          {list.isPending && <Skeleton lines={4} label="Загрузка персонажей" />}
          {list.data && list.data.items.length === 0 && (
            <EmptyState icon="person" title="Персонажей пока нет" testId="characters-empty">
              Нажмите «+ Создать персонажа»: черновик сохраняется сам, его можно продолжить позже.
            </EmptyState>
          )}
          {list.data && list.data.items.length > 0 && items.length === 0 && (
            <EmptyState icon="search" title="Никого не нашлось">
              Измените поиск или фильтр.
            </EmptyState>
          )}
          {items.length > 0 && (
            <>
              <div className="character-columns" aria-hidden="true">
                <span>Персонаж</span>
                <span>Состояние</span>
                <span>Действия</span>
              </div>
              <ul className="character-records" aria-label="Персонажи">
                {items.map((character) => {
                  const name = character.name || 'Без имени';
                  return (
                    <li key={character.id} className="character-record">
                      <Link
                        className="character-record__link"
                        to={`/characters/${encodeURIComponent(character.id)}`}
                      >
                        <Portrait
                          characterId={character.id}
                          updatedAt={character.portraitUpdatedAt}
                        />
                        <span className="character-record__main">
                          <span className="character-record__name">{name}</span>
                          <span className="muted">{summaryLine(character)}</span>
                          <span className="character-record__updated muted">
                            Изменён {updatedText(character.updatedAt)}
                          </span>
                        </span>
                        <span className={`character-status character-status--${character.status}`}>
                          {STATUS_TEXT[character.status]}
                        </span>
                      </Link>
                      <span className="character-record__actions">
                        {character.status === 'draft' && (
                          <Link
                            className={buttonClass('secondary')}
                            to={`/characters/${encodeURIComponent(character.id)}/edit`}
                            aria-label={`Продолжить черновик ${name}`}
                          >
                            Продолжить
                          </Link>
                        )}
                        {character.status === 'draft' && (
                          <Button
                            variant="danger"
                            aria-label={`Удалить черновик ${character.name || 'без имени'}`}
                            onClick={() => setConfirming({ id: character.id, name })}
                          >
                            Удалить
                          </Button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <p className="import-note muted">
            Перенос персонажа на другой компьютер через файл появится позже.
          </p>
        </main>
      </div>

      <ConfirmDialog
        title="Удалить черновик?"
        open={confirming !== null}
        confirmLabel="Да, удалить"
        pending={remove.isPending}
        onConfirm={() => confirming && remove.mutate(confirming.id)}
        onCancel={() => setConfirming(null)}
      >
        <p>Черновик «{confirming?.name}» будет удалён из личной библиотеки. Это нельзя отменить.</p>
      </ConfirmDialog>
    </Screen>
  );
}
