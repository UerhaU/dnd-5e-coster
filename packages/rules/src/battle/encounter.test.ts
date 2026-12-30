import { describe, it, expect } from 'vitest';
import { sparringPartner } from '@koster/shared';
import {
  active,
  armor,
  cell,
  distance,
  fighter,
  movement,
  outcome,
  playTurn,
  prepareBattle,
  preview,
  routes,
  speed,
  type Use,
  type Battle,
} from './encounter.ts';

const sample = { heroes: [], sample: true, enemies: [sparringPartner], images: false };
const ten = (s: number) => Math.min(s, 10);
const max = (s: number) => s;
const low = () => 1;
const cast = (action: number, target = 1, slot = 0): Use => ({
  type: 'use',
  action,
  target,
  slot,
  mode: 0,
  cover: 0,
});
function fight() {
  return playTurn(prepareBattle(sample, [], ten), { type: 'order', order: [0, 1] }, ten);
}
const pass = (b: Battle) => playTurn(b, { type: 'pass' }, ten);
const walk = (x: number) => ({ type: 'move' as const, x, y: 4, allowReaction: true });
const next = (b: Battle) => pass(pass(b));
describe('Локальный бой · 2014', () => {
  function withShield() {
    const b = fight();
    active(b).actions.push({
      kind: 'shield',
      level: 1,
      name: 'Щит',
      icon: 'shield',
      hit: 0,
      count: 0,
      sides: 0,
      bonus: 0,
      range: 0,
      type: '',
    });
    return b;
  }
  it('Щит прерывает попадание без повторного к20, сохраняется до начала хода', () => {
    const b = pass(playTurn(withShield(), walk(8), ten));
    const hit = playTurn(b, cast(0, 0), ten);
    expect(hit.block?.stops).toBe(true);
    expect(() => pass(hit)).toThrow('попадание');
    const blocked = playTurn(JSON.parse(JSON.stringify(hit)), { type: 'shield', slot: 1 }, () => {
      throw Error('повтор');
    });
    expect(fighter(blocked, 0)).toMatchObject({
      hp: 16,
      reaction: false,
      slots: [3, 2],
      shield: true,
    });
    expect(armor(blocked, fighter(blocked, 0))).toBe(18);
    expect(active(pass(blocked)).shield).toBeUndefined();
    const skipped = playTurn(hit, { type: 'shield', slot: null }, max);
    expect(fighter(skipped, 0)).toMatchObject({ hp: 8, reaction: true, slots: [4, 2] });
  });
  it('реакция на реакцию приостанавливает движение до решения и работает против Волшебной стрелы', () => {
    const b = playTurn(withShield(), walk(8), ten);
    const left = playTurn(b, walk(7), ten);
    const hit = playTurn(left, { type: 'reaction', attack: true }, ten);
    expect(active(hit).x).toBe(8);
    expect(hit.block).toBeDefined();
    const after = playTurn(hit, { type: 'shield', slot: 1 }, ten);
    expect(active(after).x).toBe(7);
    expect(active(after).hp).toBe(16);
    expect(after.levelSpell).toBe(true);
    expect(after.pending).toBeUndefined();
    const magic = withShield();
    const foe = fighter(magic, 1);
    foe.actions.push({
      kind: 'missile',
      name: 'Стрела',
      hit: 0,
      count: 1,
      sides: 4,
      bonus: 1,
      type: 'force',
      icon: 'force',
      level: 1,
      range: 120,
    });
    foe.slots = [1];
    const aimed = playTurn(pass(magic), cast(1, 0, 1), ten);
    expect(active(aimed).slots).toEqual([0]);
    expect(fighter(playTurn(aimed, { type: 'shield', slot: 2 }, ten), 0).hp).toBe(16);
  });
  it('инициатива позволяет поменять местами только равные броски', () => {
    const b = prepareBattle(sample, [], low);
    expect(active(playTurn(b, { type: 'order', order: [1, 0] }, low)).id).toBe(1);
    fighter(b, 0).total++;
    expect(() => playTurn(b, { type: 'order', order: [1, 0] }, low)).toThrow('равные');
    expect(() => playTurn(b, { type: 'order', order: [0, 0] }, low)).toThrow();
    expect(() => pass(b)).toThrow();
  });
  it('показывает риск и не тратит ресурсы при недопустимой атаке', () => {
    const b = fight(),
      attack = cast(1);
    expect(preview(b, attack).chance).toBe(65);
    expect(preview(b, { ...attack, cover: 5 }).chance).toBe(40);
    expect(() => playTurn(b, cast(0), ten)).toThrow('дальности');
    const near = playTurn(b, walk(8), ten);
    expect(movement(near)).toBe(15);
    expect(preview(near, attack).chance).toBe(42.25);
    expect(preview(near, { ...attack, mode: 1 }).chance).toBe(65);
    expect(near.log).toHaveLength(2);
    expect(movement(b)).toBe(30);
  });
  it('единица промахивается, крит удваивает только кости, защита округляет вниз', () => {
    const b = playTurn(fight(), walk(8), ten);
    fighter(b, 1).resist = ['piercing'];
    fighter(b, 1).temp = 2;
    const missed = playTurn(b, cast(0), low);
    expect(fighter(missed, 1).hp).toBe(14);
    const crit = playTurn(b, cast(0), max);
    expect(fighter(crit, 1)).toMatchObject({ hp: 11, temp: 0 });
    expect(() => playTurn(crit, cast(0), ten)).toThrow('потрачено');
  });
  it('движение не позволяет проходить сквозь врага, за поле и дальше скорости', () => {
    const b = fight();
    expect(routes(b).has(cell(fighter(b, 1)))).toBe(false);
    expect(() => playTurn(b, walk(14), ten)).toThrow();
    expect(() => playTurn(b, { ...walk(16), y: 3 }, ten)).toThrow();
    const dash = playTurn(b, { type: 'dash' }, ten);
    expect(movement(dash)).toBe(60);
    expect(() => playTurn(dash, { type: 'dodge' }, ten)).toThrow();
  });
  it('атака реакцией предшествует уходу, реакция возвращается в начале хода', () => {
    const b = playTurn(fight(), walk(8), ten);
    expect(() => playTurn(b, { ...walk(7), allowReaction: false }, ten)).toThrow('провоцированную');
    const wait = playTurn(b, walk(7), ten);
    expect(wait.pending?.reactors).toEqual([1]);
    expect(active(wait).x).toBe(8);
    expect(() => pass(wait)).toThrow('реакцию');
    const after = playTurn(wait, { type: 'reaction', attack: true }, ten);
    expect(active(after)).toMatchObject({ x: 7, hp: 8 });
    expect(fighter(after, 1).reaction).toBe(false);
    expect(active(pass(after)).reaction).toBe(true);
    const safe = playTurn(playTurn(b, { type: 'disengage' }, ten), walk(7), ten);
    expect(safe.pending).toBeUndefined();
    expect(active(safe).hp).toBe(16);
  });
  it('падение от реакции прерывает движение и концентрацию', () => {
    const b = playTurn(playTurn(fight(), walk(8), ten), cast(5, 0, 1), ten);
    expect(armor(b, active(b))).toBe(15);
    active(b).hp = 3;
    const after = playTurn(playTurn(b, walk(7), ten), { type: 'reaction', attack: true }, max);
    expect(active(after)).toMatchObject({ hp: 0, x: 8, prone: true });
    expect(after.pending).toBeUndefined();
    expect(active(after).faith).toBeUndefined();
  });
  it('уклонение влияет на спасбросок Ловкости и заканчивается к своему ходу', () => {
    const b = pass(playTurn(fight(), { type: 'dodge' }, ten));
    expect(active(b).id).toBe(1);
    expect(preview(b, cast(0, 0)).mode).toBe(-1);
    const c = pass(playTurn(b, { type: 'dodge' }, ten));
    expect(active(c).dodge).toBe(false);
    expect(preview(c, cast(4)).chance).toBe(25);
  });
  it('сочетает бонусное заклинание с заговором, блокирует две ячейки за ход', () => {
    const b = playTurn(fight(), cast(5, 0, 1), ten);
    expect(active(b).slots).toEqual([3, 2]);
    expect(() => playTurn(b, cast(2, 1, 1), ten)).toThrow('заговор');
    const c = playTurn(b, cast(7), ten);
    expect(speed(fighter(c, 1))).toBe(20);
    expect(speed(fighter(next(c), 1))).toBe(30);
    const d = playTurn(fight(), cast(2, 1, 1), low);
    expect(() => playTurn(d, cast(6, 0, 1), ten)).toThrow();
  });
  it('полученный урон вызывает отдельный спасбросок концентрации', () => {
    const b = pass(playTurn(playTurn(fight(), walk(8), ten), cast(5, 0, 1), ten));
    const results = [18, 2, 1];
    const c = playTurn(b, cast(0, 0), () => results.shift() ?? 1);
    expect(fighter(c, 0).hp).toBe(12);
    expect(armor(c, fighter(c, 0))).toBe(13);
    expect(c.log.join(' ')).toContain('концентрация');
  });
  it('ячейки договора, усиление и исчерпание', () => {
    const b = fight();
    active(b).slots = [0, 0];
    active(b).pact = { level: 2, count: 1 };
    expect(() => playTurn(b, cast(2, 1, 1), low)).toThrow();
    const c = playTurn(b, cast(2, 1, 10), low);
    expect(active(c).pact?.count).toBe(0);
    expect(fighter(c, 1).hp).toBe(6);
    expect(() => playTurn(next(c), cast(2, 1, 10), low)).toThrow();
  });
  it('спасброски от смерти идут только в начале хода, на 20 герой приходит в себя', () => {
    const b = pass(fight());
    fighter(b, 0).hp = 0;
    fighter(b, 0).prone = true;
    const c = playTurn(b, { type: 'pass' }, low);
    expect(active(c).failure).toBe(2);
    expect(() => playTurn(c, walk(6), ten)).toThrow();
    const d = playTurn(pass(c), { type: 'pass' }, max);
    expect(active(d)).toMatchObject({ hp: 1, failure: 0, prone: true });
    expect(movement(playTurn(d, { type: 'stand' }, ten))).toBe(15);
    expect(outcome(playTurn(pass(c), { type: 'pass' }, low))).toBe('Группа выбыла');
  });
  it('победа завершает очередь, диагональ занимает клетку', () => {
    const b = fight();
    expect(distance({ x: 2, y: 3 }, { x: 3, y: 4 })).toBe(5);
    const c = playTurn(b, cast(2, 1, 2), max);
    expect(outcome(c)).toBe('Победа');
    expect(() => pass(c)).toThrow();
  });
});
