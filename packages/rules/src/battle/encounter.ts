import type { BattleCommand, TableRequest } from '@koster/shared';
import type { CharacterSheet } from '../model/sheet.ts';
import { roster, type BattleAction, type Combatant } from './roster.ts';

export const BOARD = { width: 15, height: 9 };
export type Roll = (sides: number) => number;
export type Use = Extract<BattleCommand, { type: 'use' }>;
export type Point = { x: number; y: number };
export interface Fighter extends Combatant, Point {
  id: number;
  initiativeRoll: number;
  total: number;
  walk: number;
  temp: number;
  reaction: boolean;
  dodge: boolean;
  prone: boolean;
  success: number;
  failure: number;
  stable: boolean;
  dead: boolean;
  // Момент завершения эффекта считается по ходам наложившего его участника.
  faith?: { target: number; round: number };
  slowedBy?: number;
  guidedBy?: number;
  guideRound?: number;
  shield?: boolean;
  portrait?: { id: string; time: string | null; art: boolean };
}
export interface Battle {
  version: 1;
  units: Fighter[];
  order: number[];
  round: number;
  turn: number;
  used: boolean;
  bonus: boolean;
  strikes: number;
  levelSpell: boolean;
  bonusSpell: boolean;
  moved: number;
  dash: number;
  disengage: boolean;
  pending?: { path: Point[]; reactors: number[] };
  // Попадание уже определено. После ответа на реакцию к20 повторно не бросается.
  block?: {
    source: number;
    target: number;
    action: BattleAction;
    critical: boolean;
    stops: boolean;
    level: number;
    count: number;
  };
  log: string[];
}
export class BattleError extends Error {}
function check(value: unknown, reason: string): asserts value {
  if (!value) throw new BattleError(reason);
}
export function fighter(b: Battle, id: number) {
  const u = b.units[id];
  check(u, 'Участник не найден');
  return u;
}
export function active(b: Battle) {
  return fighter(b, b.order[b.turn] ?? -1);
}
export const distance = (a: Point, b: Point) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
export const speed = (u: Fighter) => Math.max(0, u.walk - (u.slowedBy === undefined ? 0 : 10));
export const movement = (b: Battle) => Math.max(0, speed(active(b)) + b.dash - b.moved);
export const armor = (b: Battle, u: Fighter) =>
  u.ac + (b.units.some((c) => c.faith?.target === u.id) ? 2 : 0) + (u.shield ? 5 : 0);
export const formatBonus = (n: number) => (n < 0 ? '−' + -n : '+' + n);
export function outcome(b: Battle) {
  if (!b.units.some((u) => u.enemy && !u.dead)) return 'Победа';
  if (!b.units.some((u) => !u.enemy && !u.dead && !u.stable)) return 'Группа выбыла';
  return null;
}
function record(b: Battle, text: string) {
  b.log.unshift('Раунд ' + b.round + ' · ' + text);
  if (b.log.length > 80) b.log.pop();
}

export function prepareBattle(party: TableRequest, sheets: CharacterSheet[], roll: Roll): Battle {
  const team = roster(party, sheets, true).units;
  const friends = team.filter((u) => !u.enemy).length;
  const units = team.map((u, id): Fighter => {
    const initiativeRoll = roll(20),
      n = u.enemy ? team.length - friends : friends;
    const sheet = sheets[id];
    if (party.sample && id === sheets.length) {
      u.actions.push(
        {
          name: 'Щит веры',
          kind: 'heal',
          effect: 'faith',
          level: 1,
          icon: 'shield',
          range: 60,
          bonusSpell: true,
          bonus: 0,
          hit: 0,
          count: 0,
          sides: 0,
          type: '',
        },
        {
          name: 'Лечащее слово',
          kind: 'heal',
          level: 1,
          icon: 'heart',
          range: 60,
          bonusSpell: true,
          bonus: 3,
          hit: 0,
          count: 1,
          sides: 4,
          type: '',
          upcast: true,
        },
        {
          name: 'Луч холода',
          kind: 'attack',
          level: 0,
          icon: 'cold',
          range: 60,
          free: true,
          bonus: 0,
          hit: 5,
          count: 1,
          sides: 8,
          type: 'cold',
          effect: 'slow',
        },
      );
    }
    return {
      ...u,
      id,
      initiativeRoll,
      total: initiativeRoll + u.initiative,
      walk: sheet?.speed.walk?.total ?? 30,
      x: u.enemy ? 9 : 5,
      y: Math.floor((BOARD.height - n) / 2) + (u.enemy ? id - friends : id),
      slots: [...(u.slots ?? [])],
      temp: sheet?.hitPoints.temporary ?? 0,
      reaction: true,
      dodge: false,
      prone: false,
      success: 0,
      failure: 0,
      stable: false,
      dead: false,
    };
  });
  const order = units
    .map((u) => u.id)
    .sort((a, b) => (units[b]?.total ?? 0) - (units[a]?.total ?? 0));
  return {
    version: 1,
    units,
    order,
    turn: 0,
    round: 0,
    log: [],
    used: false,
    bonus: false,
    strikes: 0,
    levelSpell: false,
    bonusSpell: false,
    moved: 0,
    dash: 0,
    disengage: false,
  };
}

function endFaith(b: Battle, u: Fighter) {
  if (!u.faith) return;
  delete u.faith;
  record(b, u.name + ' теряет концентрацию. Щит веры снят.');
}
function hurt(b: Battle, u: Fighter, raw: number, type: string, crit: boolean, roll: Roll) {
  let amount = Math.max(0, raw);
  if (u.immune?.includes(type)) amount = 0;
  if (u.resist?.includes(type)) amount = Math.floor(amount / 2);
  if (u.weak?.includes(type)) amount *= 2;
  const absorbed = Math.min(u.temp, amount);
  u.temp -= absorbed;
  const loss = amount - absorbed;
  const before = u.hp;
  u.hp = Math.max(0, u.hp - loss);
  record(
    b,
    u.name +
      ' · урон ' +
      amount +
      (amount !== raw ? ' из ' + raw : '') +
      (absorbed ? ' · временные ОЗ −' + absorbed : '') +
      ' · ' +
      u.hp +
      '/' +
      u.max +
      ' ОЗ',
  );
  if (!amount) return;
  if (u.hp === 0) {
    endFaith(b, u);
    u.dodge = false;
    u.prone = true;
    u.stable = false;
    if (before === 0) u.failure += crit ? 2 : 1;
    u.dead = !!u.enemy || loss - before >= u.max || u.failure >= 3;
    record(b, u.name + (u.dead ? ' погибает.' : ' без сознания.'));
  } else if (u.faith) {
    const dc = Math.max(10, Math.floor(amount / 2)),
      die = roll(20);
    record(b, u.name + ' · концентрация · ' + die + formatBonus(u.con) + ' против Сл ' + dc);
    if (die + u.con < dc) endFaith(b, u);
  }
}
function heal(b: Battle, u: Fighter, amount: number) {
  const restored = Math.min(Math.max(0, amount), u.max - u.hp);
  u.hp += restored;
  if (u.hp > 0) {
    u.stable = false;
    u.success = u.failure = 0;
  }
  record(b, u.name + ' · восстановлено ' + restored + ' ОЗ · ' + u.hp + '/' + u.max);
}
function deathSave(b: Battle, u: Fighter, roll: Roll) {
  const die = roll(20);
  record(b, u.name + ' · спасбросок от смерти · к20 = ' + die);
  if (die === 20) {
    heal(b, u, 1);
    return;
  }
  if (die < 10) u.failure += die === 1 ? 2 : 1;
  else u.success++;
  if (u.failure >= 3) {
    u.dead = true;
    record(b, u.name + ' погибает.');
  }
  if (u.success >= 3) {
    u.stable = true;
    u.success = u.failure = 0;
    record(b, u.name + ' стабилизирован.');
  }
}

function startTurn(b: Battle, roll: Roll) {
  const u = active(b);
  b.strikes = b.moved = b.dash = 0;
  b.bonus = b.used = b.bonusSpell = b.levelSpell = b.disengage = false;
  u.reaction = true;
  delete u.shield;
  u.dodge = false;
  for (const v of b.units) if (v.slowedBy === u.id) delete v.slowedBy;
  if (u.faith && u.faith.round <= b.round) endFaith(b, u);
  if (!u.hp && !u.dead && !u.stable) deathSave(b, u, roll);
}
function pass(b: Battle, roll: Roll) {
  do {
    const u = active(b);
    for (const v of b.units)
      if (v.guidedBy === u.id && v.guideRound !== undefined && v.guideRound <= b.round) {
        delete v.guidedBy;
        delete v.guideRound;
      }
    b.turn = (b.turn + 1) % b.order.length;
    if (b.turn === 0) b.round++;
    startTurn(b, roll);
  } while (active(b).dead && !outcome(b));
}

export function slotOptions(u: Fighter, a: BattleAction) {
  if (!a.level || a.free)
    return [
      {
        slot: 0,
        level: a.level ?? 0,
        label: a.once ? 'Раз за отдых' : a.level === 0 ? 'Заговор' : 'Без ячейки',
      },
    ];
  const choices = (u.slots ?? []).flatMap((n, i) =>
    n > 0 && i + 1 >= (a.level ?? 1)
      ? [{ slot: i + 1, level: i + 1, label: i + 1 + ' ур. · ' + n + ' шт.' }]
      : [],
  );
  if (u.pact?.count && u.pact.level >= a.level)
    choices.push({
      slot: 10,
      level: u.pact.level,
      label: 'Договор ' + u.pact.level + ' · ' + u.pact.count + ' шт.',
    });
  return choices;
}
function attackInfo(
  b: Battle,
  u: Fighter,
  v: Fighter,
  a: BattleAction,
  cover: number,
  mode: number,
) {
  const d = distance(u, v);
  const pros: string[] = [],
    cons: string[] = [];
  if (mode > 0) pros.push('преимущество');
  if (mode < 0) cons.push('помеха');
  if (v.dodge && speed(v) > 0) cons.push('уклонение');
  if (v.guidedBy !== undefined) pros.push('направляющий снаряд');
  if (v.hp === 0) pros.push('без сознания');
  if (u.prone) cons.push('атака лёжа');
  if (v.prone) (d <= 5 ? pros : cons).push('цель лежит');
  if (d > a.range) cons.push('дальняя дистанция');
  if (
    (a.icon === 'bow' || (a.level !== undefined && a.range > 5)) &&
    b.units.some((o) => !!o.enemy !== !!u.enemy && o.hp > 0 && distance(o, u) <= 5)
  )
    cons.push('враг рядом');
  const ac = armor(b, v) + cover;
  const m = Number(pros.length > 0) - Number(cons.length > 0);
  const p = Math.min(0.95, Math.max(0.05, (21 + a.hit - ac) / 20));
  return {
    dc: ac,
    mode: m,
    chance: percent(m === 1 ? 1 - (1 - p) ** 2 : m === -1 ? p * p : p),
    note: [...pros, ...cons].join(', '),
  };
}
function percent(p: number) {
  return Math.round(p * 10000) / 100;
}
export function preview(b: Battle, c: Use) {
  const u = active(b),
    v = fighter(b, c.target),
    a = u.actions[c.action];
  check(a, 'Действие не найдено');
  const slot = slotOptions(u, a).find((o) => o.slot === c.slot);
  const level = slot?.level ?? a.level ?? 0,
    d = distance(u, v);
  let error = '';
  if (!b.round || outcome(b) || b.pending || b.block) error = 'Сейчас действие недоступно';
  else if (u.hp === 0) error = 'Персонаж без сознания';
  else if (a.kind === 'manual') error = 'Эффект ещё не реализован';
  else if (a.kind === 'shield') error = 'Только реакцией на попадание';
  else if (v.dead) error = 'Цель выбыла';
  else if (a.kind === 'heal' ? !!v.enemy !== !!u.enemy : !!v.enemy === !!u.enemy)
    error = a.kind === 'heal' ? 'Выберите союзника' : 'Выберите противника';
  else if (a.offhand && b.strikes === 0) error = 'Сначала атакуйте основной рукой';
  else if (a.offhand || a.bonusSpell) {
    if (b.bonus) error = 'Бонусное действие потрачено';
    else if (a.bonusSpell && b.levelSpell) error = 'Уже применено заклинание уровнем выше нуля';
  } else if (
    b.used ||
    (b.strikes > 0 && (a.level !== undefined || b.strikes >= u.attacks || a.loading))
  )
    error = 'Действие потрачено';
  else if (a.level && b.bonusSpell) error = 'После бонусного заклинания доступен только заговор';
  if (!error) {
    if (!slot || a.spent) error = 'Нет доступного ресурса';
    else if (a.ammo && !u.ammo?.[a.ammo]) error = 'Кончились боеприпасы';
    else if (d > Math.max(a.range, a.long ?? 0)) error = 'Вне дальности';
  }
  const info = {
    distance: d,
    level,
    count: a.count + (a.upcast ? level - (a.level ?? 0) : 0),
    error,
    dc: 0,
    mode: 0,
    chance: null as number | null,
    note: '',
  };
  if (a.kind === 'attack') return { ...info, ...attackInfo(b, u, v, a, c.cover, c.mode) };
  if (a.kind === 'save' && a.dc && a.save) {
    const p = Math.min(1, Math.max(0, (a.dc - v[a.save] - 1) / 20));
    const adv = v.dodge && a.save === 'dex' && speed(v) > 0;
    return {
      ...info,
      dc: a.dc,
      mode: Number(adv),
      chance: v.hp === 0 ? 100 : percent(adv ? p * p : p),
      note:
        'Провал спасброска · ' +
        (a.save === 'dex' ? 'Ловкость' : 'Телосложение') +
        (adv ? ' с преимуществом' : ''),
    };
  }
  return info;
}
function d20(mode: number, roll: Roll) {
  const first = roll(20);
  if (!mode) return { result: first, text: String(first) };
  const other = roll(20);
  return {
    result: mode > 0 ? Math.max(first, other) : Math.min(first, other),
    text: first + ' / ' + other,
  };
}
function resolve(
  b: Battle,
  u: Fighter,
  v: Fighter,
  a: BattleAction,
  info: ReturnType<typeof preview>,
  roll: Roll,
) {
  let critical = false,
    stops = true;
  const title =
    u.name + ' → ' + v.name + ' · ' + a.name + (info.level ? ' (' + info.level + ' ур.)' : '');
  if (a.kind === 'attack') {
    const { result, text } = d20(info.mode, roll);
    delete v.guidedBy;
    delete v.guideRound;
    const hit = result === 20 || (result !== 1 && result + a.hit >= info.dc);
    critical = hit && (result === 20 || (v.hp === 0 && distance(u, v) <= 5));
    record(
      b,
      title +
        ' · к20 [' +
        text +
        '] ' +
        formatBonus(a.hit) +
        ' против КД ' +
        info.dc +
        ' · ' +
        (critical ? 'критическое попадание' : hit ? 'попадание' : 'промах'),
    );
    if (!hit) return;
    stops = result !== 20 && result + a.hit < info.dc + 5;
  } else if (a.kind === 'save' && a.save && v.hp > 0) {
    const { result, text } = d20(info.mode, roll);
    const saved = result + v[a.save] >= info.dc;
    record(
      b,
      title +
        ' · спасбросок [' +
        text +
        '] ' +
        formatBonus(v[a.save]) +
        ' против Сл ' +
        info.dc +
        (saved ? ' · успех' : ' · провал'),
    );
    if (saved) return;
  } else record(b, title);
  if (a.kind === 'missile' && v.shield) {
    record(b, v.name + ' · Щит отражает все стрелы');
    return;
  }
  if ((a.kind === 'attack' || a.kind === 'missile') && shieldOptions(b, v).length) {
    b.block = {
      source: u.id,
      target: v.id,
      action: a,
      critical,
      stops,
      level: info.level,
      count: info.count,
    };
    return;
  }
  effect(b, u, v, a, info, critical, roll);
}
function effect(
  b: Battle,
  u: Fighter,
  v: Fighter,
  a: BattleAction,
  info: { level: number; count: number },
  critical: boolean,
  roll: Roll,
) {
  if (a.effect === 'slow') v.slowedBy = u.id;
  if (a.effect === 'guide') {
    v.guidedBy = u.id;
    v.guideRound = b.round + 1;
  }
  if (a.effect === 'faith') {
    endFaith(b, u);
    u.faith = { target: v.id, round: b.round + 100 };
    record(b, v.name + ' · +2 КД до окончания концентрации');
    return;
  }
  const dice = Array.from({ length: info.count * (critical ? 2 : 1) }, () => roll(a.sides));
  const amount = dice.reduce((sum, n) => sum + n, a.bonus);
  const times = a.kind === 'missile' ? info.level + 2 : 1;
  record(
    b,
    (times > 1 ? times + ' × ' : '') +
      (dice.length
        ? dice.length + 'к' + a.sides + ' [' + dice.join(', ') + '] ' + formatBonus(a.bonus)
        : String(a.bonus)) +
      ' = ' +
      amount * times,
  );
  if (a.kind === 'heal') heal(b, v, amount);
  else for (let i = 0; i < times && !v.dead; i++) hurt(b, v, amount, a.type, critical, roll);
}
function spend(u: Fighter, a: BattleAction, slot: number) {
  if (slot === 10 && u.pact) u.pact.count--;
  else if (slot && u.slots) u.slots[slot - 1] = (u.slots[slot - 1] ?? 0) - 1;
  if (a.once) a.spent = true;
}
export function shieldOptions(b: Battle, u: Fighter) {
  if (!u.reaction || !u.hp || (u.id === active(b).id && b.bonusSpell)) return [];
  const a = u.actions.find((s) => s.kind === 'shield' && !s.spent);
  return a ? slotOptions(u, a) : [];
}
function shield(b: Battle, slot: number | null, roll: Roll) {
  const hit = b.block;
  check(hit, 'Сейчас нет попадания');
  const v = fighter(b, hit.target);
  if (slot !== null) {
    const spell = v.actions.find((s) => s.kind === 'shield' && !s.spent);
    check(spell && shieldOptions(b, v).some((s) => s.slot === slot), 'Щит недоступен');
    spend(v, spell, slot);
    v.shield = true;
    v.reaction = false;
    if (active(b) === v) b.levelSpell = true;
    record(
      b,
      v.name +
        ' · Щит · +5 КД' +
        (hit.stops ? ' · попадание отменено' : ' · попадание сохраняется'),
    );
  }
  delete b.block;
  if (slot === null || !hit.stops)
    effect(b, fighter(b, hit.source), v, hit.action, hit, hit.critical, roll);
  if (b.pending) resumeMove(b);
}
function use(b: Battle, c: Use, roll: Roll) {
  const info = preview(b, c);
  check(!info.error, info.error);
  const u = active(b),
    v = fighter(b, c.target),
    a = u.actions[c.action];
  check(a, 'Действие не найдено');
  spend(u, a, c.slot);
  if (a.ammo && u.ammo) u.ammo[a.ammo] = (u.ammo[a.ammo] ?? 0) - 1;
  if (a.bonusSpell || a.offhand) b.bonus = true;
  else if (a.level !== undefined) b.used = true;
  else b.strikes++;
  if (a.bonusSpell) b.bonusSpell = true;
  if (a.level) b.levelSpell = true;
  resolve(b, u, v, a, info, roll);
}

export function cell(p: Point) {
  return p.y * BOARD.width + p.x;
}
function inside(p: Point) {
  return p.x >= 0 && p.x < BOARD.width && p.y >= 0 && p.y < BOARD.height;
}
/** Открытая тренировочная площадка. Для каждого поля оставляем кратчайший путь. */
export function routes(b: Battle) {
  const u = active(b),
    paths = new Map<number, Point[]>();
  if (!b.round || b.pending || b.block || !u.hp || outcome(b)) return paths;
  const budget = movement(b),
    cost = u.prone ? 10 : 5;
  const occupied = new Set(b.units.filter((v) => !v.dead).map(cell));
  const queue: Point[] = [u];
  for (const p of queue) {
    const path = paths.get(cell(p)) ?? [];
    if ((path.length + 1) * cost > budget) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [-1, 1],
    ] as const) {
      const next = { x: p.x + dx, y: p.y + dy },
        key = cell(next);
      if (!inside(next) || occupied.has(key) || paths.has(key)) continue;
      paths.set(key, [...path, next]);
      queue.push(next);
    }
  }
  return paths;
}
function melee(u: Fighter) {
  return u.actions.find(
    (a) => a.level === undefined && a.kind === 'attack' && !a.offhand && a.icon !== 'bow',
  );
}
function leaving(b: Battle, from: Point, to: Point) {
  const u = active(b);
  if (b.disengage) return [];
  return b.units
    .filter((v) => {
      const a = melee(v);
      return (
        a &&
        v.hp > 0 &&
        v.reaction &&
        !!u.enemy !== !!v.enemy &&
        distance(v, from) <= a.range &&
        distance(v, to) > a.range
      );
    })
    .map((v) => v.id);
}
export function threatened(b: Battle, path: Point[]) {
  return path.some((p, i) => leaving(b, path[i - 1] ?? active(b), p).length > 0);
}
function step(b: Battle, path: Point[], responded = false) {
  const u = active(b);
  delete b.pending;
  for (const [i, p] of path.entries()) {
    const reactors = responded && i === 0 ? [] : leaving(b, u, p);
    if (reactors.length) {
      b.pending = { path: path.slice(i), reactors };
      return;
    }
    u.x = p.x;
    u.y = p.y;
    b.moved += u.prone ? 10 : 5;
  }
  record(b, u.name + ' · пройдено за ход ' + b.moved + ' фт');
}
function react(b: Battle, attack: boolean, roll: Roll) {
  const pending = b.pending;
  check(pending, 'Нет ожидающей реакции');
  const u = fighter(b, pending.reactors.shift() ?? -1),
    v = active(b);
  const a = melee(u);
  check(a && u.reaction, 'Реакция недоступна');
  if (attack) {
    u.reaction = false;
    record(b, u.name + ' · провоцированная атака');
    resolve(
      b,
      u,
      v,
      a,
      {
        ...attackInfo(b, u, v, a, 0, 0),
        distance: distance(u, v),
        count: a.count,
        level: 0,
        error: '',
      },
      roll,
    );
  }
  if (!b.block) resumeMove(b);
}
function resumeMove(b: Battle) {
  const pending = b.pending;
  if (!pending) return;
  if (!active(b).hp) delete b.pending;
  else if (!pending.reactors.length) step(b, pending.path, true);
}

export function playTurn(state: Battle, c: BattleCommand, roll: Roll): Battle {
  const b = structuredClone(state);
  check(!outcome(b), 'Бой окончен');
  if (c.type === 'order') {
    check(
      !b.round && new Set(c.order).size === b.units.length && c.order.length === b.units.length,
      'Неверный порядок инициативы',
    );
    let last = Infinity;
    for (const id of c.order) {
      const total = fighter(b, id).total;
      check(total <= last, 'Можно переставить только равные инициативы');
      last = total;
    }
    b.round = 1;
    b.order = c.order;
    startTurn(b, roll);
    record(
      b,
      'Инициатива · ' +
        b.order
          .map((i) => {
            const v = fighter(b, i);
            return v.name + ' ' + v.total;
          })
          .join(' → '),
    );
    return b;
  }
  check(b.round > 0, 'Сначала подтвердите инициативу');
  if (c.type === 'shield') {
    shield(b, c.slot, roll);
    return b;
  }
  check(!b.block, 'Сначала ответьте на попадание');
  if (c.type === 'reaction') {
    react(b, c.attack, roll);
    return b;
  }
  check(!b.pending, 'Сначала решите, использовать ли реакцию');
  if (c.type === 'pass') {
    pass(b, roll);
    return b;
  }
  const u = active(b);
  check(u.hp > 0, 'Персонаж без сознания');
  switch (c.type) {
    case 'move': {
      const path = routes(b).get(cell(c));
      check(inside(c) && path, 'Клетка недоступна');
      check(
        c.allowReaction || !threatened(b, path),
        'Этот путь может вызвать провоцированную атаку',
      );
      step(b, path);
      break;
    }
    case 'stand': {
      const cost = Math.floor(speed(u) / 2);
      check(u.prone && speed(u) > 0 && cost <= movement(b), 'Недостаточно движения, чтобы встать');
      u.prone = false;
      b.moved += cost;
      record(b, u.name + ' встаёт');
      break;
    }
    case 'release':
      check(u.faith, 'Нет концентрации');
      endFaith(b, u);
      break;
    case 'dash':
    case 'disengage':
    case 'dodge': {
      check(!b.used && !b.strikes, 'Действие потрачено');
      b.used = true;
      if (c.type === 'dash') b.dash = speed(u);
      if (c.type === 'dodge') u.dodge = true;
      if (c.type === 'disengage') b.disengage = true;
      record(b, u.name + ' · ' + { dash: 'Рывок', dodge: 'Уклонение', disengage: 'Отход' }[c.type]);
      break;
    }
    case 'use':
      use(b, c, roll);
      break;
    default:
      throw new BattleError('Неизвестная команда');
  }
  return b;
}
