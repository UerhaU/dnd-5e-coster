import type { Battle, Fighter } from '@koster/rules';
import { fighter } from '@koster/rules';
import type { BattleCommand, BattleRequest, TableRequest } from '@koster/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/Overlays';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { FightSetup } from './Tabletop';
import { Arena, Face, type GameProps } from '../battle/Arena';
import '../battle/battle.css';

function Initiative({ b, send, busy }: GameProps) {
  const [ids, set] = useState(b.order);
  function swap(i: number, j: number) {
    const next = ids.slice();
    const a = ids[i],
      d = ids[j];
    if (a === undefined || d === undefined) return;
    next[j] = a;
    next[i] = d;
    set(next);
  }
  const score = (n: number) => {
    const id = ids[n];
    return id === undefined ? null : fighter(b, id).total;
  };
  return (
    <main className="initiative">
      <h1>Порядок ходов</h1>
      <p>Одинаковые результаты можно поменять местами стрелками.</p>
      {ids.map((id, i) => {
        const u: Fighter = fighter(b, id);
        return (
          <div key={id} className="init-row">
            <Face u={u} />
            <strong>{u.name}</strong>
            <span>
              к20 · {u.initiativeRoll} {u.initiative < 0 ? '−' : '+'} {Math.abs(u.initiative)}
            </span>
            <b>{u.total}</b>
            <button
              type="button"
              disabled={busy || score(i - 1) !== u.total}
              aria-label={u.name + ' раньше'}
              onClick={() => swap(i, i - 1)}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy || score(i + 1) !== u.total}
              aria-label={u.name + ' позже'}
              onClick={() => swap(i, i + 1)}
            >
              ↓
            </button>
          </div>
        );
      })}
      <Button variant="primary" loading={busy} onClick={() => send({ type: 'order', order: ids })}>
        Начать бой
      </Button>
    </main>
  );
}

export function LocalBattle() {
  const api = useApi();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['battle'], queryFn: () => api.battle(), staleTime: 0 });
  const [setup, showSetup] = useState(false);
  const [confirm, setConfirm] = useState<TableRequest | null>(null);
  const save = useMutation({
    mutationFn: (r: BattleRequest) => api.play(r),
    onSuccess: (data) => {
      client.setQueryData(['battle'], data);
      showSetup(false);
      setConfirm(null);
    },
    onError: () => {
      setConfirm(null);
      void query.refetch();
    },
  });
  const data = query.data;
  const b = data?.state as Battle | null;
  const busy = save.isPending || query.isFetching;
  function send(command: BattleCommand) {
    if (!data || busy) return;
    save.mutate({ revision: data.revision, requestId: crypto.randomUUID(), command });
  }
  const error = save.error?.message ?? '';
  if (query.isError || !data)
    return (
      <Screen toolbar={<Toolbar back={{ to: '/', label: 'Главное меню' }} />}>
        <main className="page">
          {query.isError ? <QueryError error={query.error} /> : 'Загрузка боя…'}
        </main>
      </Screen>
    );
  if (!b || setup)
    return (
      <>
        <FightSetup
          local={{
            start: (party) => (b ? setConfirm(party) : send({ type: 'create', party })),
            busy,
            error,
            ...(b ? { resume: () => showSetup(false) } : {}),
          }}
        />
        <ConfirmDialog
          title="Начать новый бой?"
          open={!!confirm}
          confirmLabel="Начать заново"
          pending={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm) send({ type: 'create', party: confirm });
          }}
        >
          Сохранённая тренировка будет заменена. Листы персонажей останутся без изменений.
        </ConfirmDialog>
      </>
    );
  const props = { b, busy, send };
  return (
    <Screen
      className="battle-screen"
      toolbar={
        <Toolbar
          back={{ to: '/', label: 'Главное меню' }}
          path={['Локальный бой', b.round ? 'Раунд ' + b.round : 'Инициатива']}
          actions={
            <>
              <span className="save-label">{busy ? 'Запись…' : 'Сохранено'}</span>
              <Button disabled={!data.canUndo || busy} onClick={() => send({ type: 'undo' })}>
                Отменить шаг
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  save.reset();
                  showSetup(true);
                }}
              >
                Новый бой
              </Button>
            </>
          }
        />
      }
    >
      {error && (
        <p role="alert" className="error-block">
          {error}
        </p>
      )}
      {b.round ? (
        <Arena {...props} key={b.round + '-' + b.turn} />
      ) : (
        <Initiative {...props} key={data.revision} />
      )}
    </Screen>
  );
}
