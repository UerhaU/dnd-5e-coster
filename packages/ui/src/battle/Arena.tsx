import {
  active,
  armor,
  BOARD,
  cell,
  distance,
  fighter,
  formatBonus,
  movement,
  outcome,
  preview,
  routes,
  slotOptions,
  shieldOptions,
  threatened,
  type Battle,
  type Fighter,
  type Point,
  type Use,
  type BattleAction,
} from '@koster/rules';
import type { BattleCommand } from '@koster/shared';
import { memo, useLayoutEffect, useRef, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Icon, type IconName } from '../components/Icon';
import { Portrait } from '../components/Portrait';
import { ConfirmDialog } from '../components/Overlays';
import { damageTypeName } from '../characters/sheet-format';

export interface GameProps {
  b: Battle;
  send: (c: BattleCommand) => void;
  busy: boolean;
}
export function Face({ u }: { u: Fighter }) {
  const p = u.portrait;
  return (
    <span
      aria-hidden
      className={
        'battle-face ' +
        (u.enemy ? 'foe-face' : p?.art ? 'elf-face' : p ? 'hero-face' : 'mage-face')
      }
    >
      {p?.time ? (
        <Portrait characterId={p.id} updatedAt={p.time} />
      ) : !u.enemy && !p ? (
        <Icon name="evocation" size="large" />
      ) : u.enemy || (p && !p.art) ? (
        <Icon name="person" size="large" />
      ) : null}
    </span>
  );
}
function effects(b: Battle, u: Fighter) {
  return [
    u.dead
      ? 'Погиб'
      : u.hp === 0
        ? u.stable
          ? 'Стабилен'
          : 'Спасброски от смерти · ' + u.success + ' успех. / ' + u.failure + ' пров.'
        : null,
    u.prone && 'Лежит',
    u.dodge && 'Уклонение',
    u.slowedBy !== undefined && 'Замедление',
    u.guidedBy !== undefined && 'Метка света',
    u.faith && 'Концентрация',
    b.units.some((c) => c.faith?.target === u.id) && 'Щит веры +2',
    u.shield && 'Щит +5',
  ]
    .filter(Boolean)
    .join(' · ');
}

const cells = Array.from({ length: BOARD.width * BOARD.height }, (_, i) => ({
  x: i % BOARD.width,
  y: Math.floor(i / BOARD.width),
}));
const Field = memo(function Field({
  b,
  send,
  busy,
  target,
  aim,
}: { target: number; aim: (id: number) => void } & GameProps) {
  const u = active(b);
  const paths = useMemo(() => routes(b), [b]);
  const markers = new Map(b.units.filter((v) => !v.dead).map((v) => [cell(v), v]));
  const [warning, warn] = useState<Point | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const track = new Set((hover ? paths.get(cell(hover)) : [])?.map(cell));
  const move = (p: Point, allowReaction = false) => {
    warn(null);
    send({ type: 'move', ...p, allowReaction });
  };
  const current = hover && paths.get(cell(hover));
  return (
    <div className="field-box">
      <div
        className="battle-grid"
        role="group"
        aria-label="Поле боя"
        onMouseLeave={() => setHover(null)}
      >
        {cells.map((p, i) => {
          const unit = markers.get(i);
          const path = paths.get(i);
          const title = unit
            ? unit.name + ' · ' + unit.hp + '/' + unit.max + ' ОЗ · КД ' + armor(b, unit)
            : path
              ? 'Перейти · ' + path.length * (u.prone ? 10 : 5) + ' фт'
              : 'Недоступно';
          return (
            <button
              key={i}
              type="button"
              disabled={busy || !!b.pending || !!b.block || (!unit && !path)}
              title={title}
              aria-label={unit ? 'Цель ' + unit.name : 'Клетка ' + (p.x + 1) + ' ' + (p.y + 1)}
              aria-pressed={unit ? target === unit.id : undefined}
              onMouseEnter={() => setHover(p)}
              onClick={() => {
                if (unit) aim(unit.id);
                else if (path && threatened(b, path)) warn(p);
                else move(p);
              }}
              className={[
                unit ? 'taken' : path ? 'reachable' : '',
                unit === u ? 'current' : '',
                unit?.id === target ? 'aimed' : '',
                track.has(i) ? 'route' : '',
                unit?.hp === 0 ? 'down' : '',
              ].join(' ')}
            >
              {unit && (
                <>
                  <Face u={unit} />
                  <span className="token-number">{unit.id + 1}</span>
                  <meter min={0} max={unit.max} value={unit.hp} />
                </>
              )}
            </button>
          );
        })}
      </div>
      <div className="field-hint">
        {current
          ? 'Путь · ' +
            current.length * (u.prone ? 10 : 5) +
            ' фт' +
            (threatened(b, current) ? ' · Возможна провоцированная атака' : '')
          : 'Выберите цель или клетку для движения · 5 футов в клетке'}
      </div>
      <ConfirmDialog
        title="Выйти из зоны досягаемости?"
        open={!!warning}
        onCancel={() => warn(null)}
        confirmLabel="Продолжить движение"
        onConfirm={() => {
          if (warning) move(warning, true);
        }}
      >
        Противник сможет атаковать реакцией. «Отход» позволяет избежать такой атаки, если действие
        ещё доступно.
      </ConfirmDialog>
    </div>
  );
});

function Target({ u, b }: { u: Fighter; b: Battle }) {
  return (
    <>
      <div className="focus-name">
        <Face u={u} />
        <div>
          <h2>{u.name}</h2>
          <span>
            {u.hp} / {u.max} ОЗ · КД {armor(b, u)}
            {u.temp > 0 ? ' · +' + u.temp + ' врем.' : ''}
          </span>
        </div>
      </div>
      <meter min={0} max={u.max} value={u.hp} />
      {effects(b, u) && <div className="effects">{effects(b, u)}</div>}
    </>
  );
}
function formula(a: BattleAction, count: number, level: number) {
  if (a.effect === 'faith') return '+2 КД · концентрация';
  const roll = count
    ? count + 'к' + a.sides + (a.bonus ? ' ' + formatBonus(a.bonus) : '')
    : String(a.bonus);
  return (
    (a.kind === 'missile' ? level + 2 + ' × (' + roll + ')' : roll) +
    (a.kind === 'heal' ? ' лечения' : a.type ? ' · ' + damageTypeName(a.type) : '')
  );
}

export function Arena({ b, busy, send }: GameProps) {
  const u = active(b);
  const opponent =
    b.units.find((v) => !!v.enemy !== !!u.enemy && !v.dead && v.hp > 0) ??
    b.units.find((v) => !v.dead && !!v.enemy !== !!u.enemy) ??
    u;
  const [target, aim] = useState(opponent.id);
  const [action, choose] = useState(() =>
    Math.max(
      0,
      u.actions.findIndex(
        (a) => a.kind === 'attack' && (a.long || a.range) >= distance(u, opponent) && !a.offhand,
      ),
    ),
  );
  const [pool, selectPool] = useState(0);
  const [shieldPool, setShieldPool] = useState(0);
  const [mode, setMode] = useState<Use['mode']>(0);
  const [cover, setCover] = useState<Use['cover']>(0);
  const [history, openHistory] = useState(false);
  const queue = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const row = queue.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="step"]');
    if (row && current && row.scrollWidth > row.clientWidth)
      row.scrollLeft =
        current.offsetLeft - row.offsetLeft - (row.clientWidth - current.clientWidth) / 2;
  }, [u.id]);
  const a = u.actions[action] ?? u.actions[0];
  if (!a) return <p>Нет действий</p>;
  const v = b.units[target]?.dead ? opponent : fighter(b, target);
  const slots = slotOptions(u, a);
  const slot = slots.find((s) => s.slot === pool)?.slot ?? slots[0]?.slot ?? 0;
  const cmd: Use = { type: 'use', action, target: v.id, slot, mode, cover };
  const info = preview(b, cmd);
  const end = outcome(b);
  const pending = b.pending?.reactors[0];
  const reactor = pending === undefined ? null : fighter(b, pending);
  const blocker = b.block ? fighter(b, b.block.target) : null;
  const shieldSlots = blocker ? shieldOptions(b, blocker) : [];
  const shieldSlot = shieldSlots.find((s) => s.slot === shieldPool)?.slot ?? shieldSlots[0]?.slot;
  const locked = busy || !!end || !!b.pending || !!b.block || !u.hp;
  const used = locked || b.used || b.strikes > 0;
  const change = (i: number, entry: BattleAction) => {
    choose(i);
    selectPool(0);
    if (entry.kind === 'heal') {
      if (!!v.enemy !== !!u.enemy) aim(u.id);
    } else if (!!v.enemy === !!u.enemy) aim(opponent.id);
  };
  return (
    <main className="arena">
      <nav
        ref={queue}
        className={'lineup' + (b.order.length >= 7 ? ' lineup-dense' : '')}
        aria-label="Инициатива"
      >
        {b.order.map((id) => {
          const unit = fighter(b, id);
          return (
            <button
              type="button"
              key={id}
              aria-current={unit === u ? 'step' : undefined}
              aria-pressed={unit === v}
              disabled={unit.dead || !!b.pending || !!b.block}
              onClick={() => aim(id)}
              title={unit.name + ' · инициатива ' + unit.total}
            >
              <Face u={unit} />
              <span>
                <b>
                  {id + 1}. {unit.name}
                </b>
                <small>{unit.dead ? 'Погиб' : unit.hp + ' / ' + unit.max + ' ОЗ'}</small>
              </span>
              <i>{unit.total}</i>
            </button>
          );
        })}
      </nav>
      <section className="arena-panel acting">
        <h3>Сейчас ходит</h3>
        <Target b={b} u={u} />
        <dl>
          <dt>Движение</dt>
          <dd>{movement(b)} фт</dd>
          <dt>Атаки</dt>
          <dd>
            {b.used ? 0 : u.attacks - b.strikes} / {u.attacks}
          </dd>
          <dt>Бонус</dt>
          <dd>{b.bonus ? 'Потрачен' : 'Есть'}</dd>
          <dt>Реакция</dt>
          <dd>{u.reaction ? 'Есть' : 'Потрачена'}</dd>
        </dl>
        {u.slots?.some((n) => n > 0) || u.pact ? (
          <p className="spell-pool">
            Ячейки · {u.slots?.flatMap((n, i) => (n ? [i + 1 + ' ур. ×' + n] : [])).join(' / ')}{' '}
            {u.pact ? 'Договор ×' + u.pact.count : ''}
          </p>
        ) : null}
        <div className="arena-tools">
          {u.prone && u.hp > 0 && (
            <Button disabled={locked} onClick={() => send({ type: 'stand' })}>
              Встать
            </Button>
          )}
          {u.faith && (
            <Button disabled={locked} onClick={() => send({ type: 'release' })}>
              Снять концентрацию
            </Button>
          )}
          <Button
            disabled={used}
            title="Добавить к движению ещё одну скорость"
            onClick={() => send({ type: 'dash' })}
          >
            Рывок
          </Button>
          <Button
            disabled={used}
            title="Выйти из боя без провоцированной атаки в этот ход"
            onClick={() => send({ type: 'disengage' })}
          >
            Отход
          </Button>
          <Button
            disabled={used}
            title="Помеха атакам против вас и преимущество на спасброски Ловкости"
            onClick={() => send({ type: 'dodge' })}
          >
            Уклонение
          </Button>
        </div>
        {b.disengage && <small>Отход активен</small>}
      </section>
      <Field b={b} send={send} busy={busy} target={v.id} aim={aim} />
      <section className="arena-panel focus">
        {end ? (
          <>
            <h2>{end}</h2>
            <p>Бой окончен на {b.round}-м раунде. Можно посмотреть журнал или начать новый бой.</p>
          </>
        ) : blocker && b.block ? (
          <>
            <h3>Реакция · Щит</h3>
            <Target b={b} u={blocker} />
            <p>
              {b.block.action.name} ·{' '}
              {b.block.stops ? 'Щит предотвратит попадание.' : 'Даже со Щитом атака попадёт.'} Бонус
              +5 КД действует до начала вашего следующего хода.
            </p>
            <select
              aria-label="Ячейка для Щита"
              value={shieldSlot}
              onChange={(e) => setShieldPool(Number(e.target.value))}
            >
              {shieldSlots.map((s) => (
                <option key={s.slot} value={s.slot}>
                  {s.label}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              disabled={busy || shieldSlot === undefined}
              onClick={() => send({ type: 'shield', slot: shieldSlot ?? null })}
            >
              Применить Щит
            </Button>
            <Button disabled={busy} onClick={() => send({ type: 'shield', slot: null })}>
              Принять удар
            </Button>
          </>
        ) : reactor ? (
          <>
            <h3>Реакция</h3>
            <Target b={b} u={reactor} />
            <p>{u.name} покидает зону досягаемости. Использовать атаку?</p>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => send({ type: 'reaction', attack: true })}
            >
              Ударить
            </Button>
            <Button disabled={busy} onClick={() => send({ type: 'reaction', attack: false })}>
              Пропустить
            </Button>
          </>
        ) : (
          <>
            <h3>Цель · {info.distance} фт</h3>
            <Target u={v} b={b} />
            <div className="hit-forecast">
              <strong data-testid="chance">
                {info.error
                  ? '—'
                  : info.chance === null
                    ? 'Без броска'
                    : info.chance.toLocaleString('ru-RU') + '%'}
              </strong>
              <small>
                {info.error ||
                  (a.kind === 'attack'
                    ? 'Попадание · ' + formatBonus(a.hit) + ' против КД ' + info.dc
                    : a.kind === 'save'
                      ? 'Провал спасброска · Сл ' + info.dc
                      : '')}
              </small>
              {!info.error && info.note && a.kind === 'attack' && (
                <small>
                  {info.mode === 1 ? 'Преимущество' : info.mode === -1 ? 'Помеха' : 'Обычно'} ·{' '}
                  {info.note}
                </small>
              )}
            </div>
            {a.kind === 'attack' && (
              <div className="situations">
                <select
                  aria-label="Условия броска"
                  value={mode}
                  onChange={(e) => setMode(Number(e.target.value) as Use['mode'])}
                >
                  <option value={0}>Обычно</option>
                  <option value={1}>Преимущество</option>
                  <option value={-1}>Помеха</option>
                </select>
                <select
                  aria-label="Укрытие"
                  value={cover}
                  onChange={(e) => setCover(Number(e.target.value) as Use['cover'])}
                >
                  <option value={0}>Без укрытия</option>
                  <option value={2}>КД +2</option>
                  <option value={5}>КД +5</option>
                </select>
              </div>
            )}
            {a.level !== undefined && !a.free && (
              <select
                aria-label="Ячейка"
                value={slot}
                onChange={(e) => selectPool(Number(e.target.value))}
              >
                {slots.length ? (
                  slots.map((s) => (
                    <option key={s.slot} value={s.slot}>
                      {s.label}
                    </option>
                  ))
                ) : (
                  <option value={0}>Нет ячеек</option>
                )}
              </select>
            )}
            <Button variant="primary" disabled={locked || !!info.error} onClick={() => send(cmd)}>
              {a.kind === 'attack' ? 'Атаковать' : 'Применить'}
            </Button>
            <Button disabled={busy} onClick={() => send({ type: 'pass' })}>
              Конец хода
            </Button>
          </>
        )}
      </section>
      <section className="arena-actions arena-panel">
        <div className="action-heading">
          <h2>{a.name}</h2>
          <span>
            {formula(a, info.count, info.level)} · {a.range}
            {a.long ? '/' + a.long : ''} фт{a.ammo ? ' · ' + a.ammo + ' ×' + u.ammo?.[a.ammo] : ''}
          </span>
        </div>
        <div className="action-row">
          {u.actions.map((entry, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={action === i}
              disabled={locked || entry.kind === 'manual' || entry.kind === 'shield'}
              title={entry.kind === 'manual' ? 'Эффект ещё не реализован' : entry.name}
              onClick={() => change(i, entry)}
            >
              <Icon name={entry.icon as IconName} size="large" />
              <span>
                {entry.name}
                <small>
                  {entry.kind === 'shield'
                    ? 'Реакция'
                    : entry.kind === 'manual'
                      ? 'Пока недоступно'
                      : entry.bonusSpell || entry.offhand
                        ? 'Бонусное'
                        : entry.level === 0
                          ? 'Заговор'
                          : entry.level
                            ? entry.level + ' уровень'
                            : 'Оружие'}
                </small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className={'arena-log arena-panel' + (history ? ' open' : '')}>
        <button type="button" aria-expanded={history} onClick={() => openHistory(!history)}>
          {history ? 'Свернуть журнал' : 'Журнал боя'}
        </button>
        <ol aria-live="polite">
          {b.log.slice(0, history ? 80 : 4).map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
