import { describe, expect, it } from 'vitest';
import { spellRulesSchema, type SpellScalingEntry } from './spell-rules.ts';
import { addDice, formatScalingEntry, scalingRows, scalingValueAt } from './spell-scaling.ts';

const perStep = (
  base: string,
  add: string,
  startLevel: number,
  step = 1,
  max?: string,
): SpellScalingEntry => ({
  source: 'slot',
  what: 'damage',
  base: { dice: base },
  growth: { kind: 'per_step', add, startLevel, step, ...(max ? { max } : {}) },
});

const table: SpellScalingEntry = {
  source: 'slot',
  what: 'duration',
  base: { dice: '1', unit: 'hour' },
  growth: {
    kind: 'table',
    rows: [
      { level: 3, value: { dice: '8', unit: 'hour' } },
      { level: 5, value: { special: 'until_dispelled', noConcentration: true } },
    ],
  },
};

describe('addDice', () => {
  it('складывает кости, числа и модификатор', () => {
    expect(addDice('8d6', '1d6')).toBe('9d6');
    expect(addDice('8d6', '1d6', 3)).toBe('11d6');
    expect(addDice('1d4+4', '5', 2)).toBe('1d4+14');
    expect(addDice('1d8+SC', '1d8')).toBe('2d8+SC');
    expect(addDice('SC', '1d8')).toBe('1d8+SC');
    expect(addDice('0', '1d8')).toBe('1d8');
    expect(addDice('5', '5')).toBe('10');
  });

  it('разные кости не складывает', () => {
    expect(addDice('2d8', '1d6')).toBeNull();
  });
});

describe('значения роста', () => {
  it('прибавка за каждый уровень', () => {
    const entry = perStep('8d6', '1d6', 4);
    expect(scalingValueAt(entry, 3).dice).toBe('8d6');
    expect(scalingValueAt(entry, 4).dice).toBe('9d6');
    expect(scalingValueAt(entry, 9).dice).toBe('14d6');
    expect(scalingRows(entry)).toHaveLength(6);
  });

  it('прибавка за два уровня: значение держится между шагами', () => {
    const entry = perStep('3d6', '1d6', 4, 2);
    expect(scalingValueAt(entry, 3).dice).toBe('3d6');
    expect(scalingValueAt(entry, 5).dice).toBe('4d6');
    expect(scalingValueAt(entry, 6).dice).toBe('5d6');
    expect(scalingRows(entry).map((row) => row.level)).toEqual([4, 6, 8]);
  });

  it('предел роста: выше предела строк нет', () => {
    const entry = perStep('1d10', '1d10', 2, 1, '6d10');
    expect(scalingValueAt(entry, 9).dice).toBe('6d10');
    expect(scalingRows(entry).at(-1)).toMatchObject({ level: 6, value: { dice: '6d10' } });
  });

  it('таблица: значение действует до следующей строки', () => {
    expect(scalingValueAt(table, 2).dice).toBe('1');
    expect(scalingValueAt(table, 4).dice).toBe('8');
    expect(scalingValueAt(table, 9).special).toBe('until_dispelled');
  });
});

describe('строка карточки', () => {
  it('ячейки', () => {
    expect(formatScalingEntry(perStep('8d6', '1d6', 8))).toBe(
      'Урон: ячейка 8: 9к6, ячейка 9: 10к6',
    );
  });

  it('уровень персонажа, модификатор и вариант', () => {
    const entry: SpellScalingEntry = {
      source: 'character_level',
      what: 'damage',
      variant: 'Второе существо',
      base: { dice: 'SC' },
      growth: { kind: 'table', rows: [{ level: 5, value: { dice: '1d8+SC' } }] },
    };
    expect(formatScalingEntry(entry)).toBe('Урон (Второе существо): уровень 5: 1к8 + мод.');
  });

  it('единицы и особые значения', () => {
    expect(formatScalingEntry(table)).toBe(
      'Длительность: ячейка 3: 8 ч., ячейка 5: пока не рассеется, без концентрации',
    );
  });
});

describe('схема spell-rules/v1', () => {
  const schemaVersion = 'spell-rules/v1';

  it('пустые effects — только вместе со scaling', () => {
    expect(spellRulesSchema.safeParse({ schemaVersion, effects: [] }).success).toBe(false);
    const scaling = { origin: 'parser', entries: [perStep('8d6', '1d6', 4)] };
    expect(spellRulesSchema.safeParse({ schemaVersion, effects: [], scaling }).success).toBe(true);
  });

  it('рост без значений — только с причиной', () => {
    const empty = { origin: 'manual', entries: [] };
    expect(spellRulesSchema.safeParse({ schemaVersion, effects: [], scaling: empty }).success).toBe(
      false,
    );
    const textOnly = { ...empty, textOnly: { reason: 'Рост в блоке статистики' } };
    expect(
      spellRulesSchema.safeParse({ schemaVersion, effects: [], scaling: textOnly }).success,
    ).toBe(true);
  });

  it('значение — либо формула, либо особое', () => {
    const scaling = (base: object) => ({
      origin: 'manual',
      entries: [{ ...table, base }],
    });
    const parse = (base: object) =>
      spellRulesSchema.safeParse({ schemaVersion, effects: [], scaling: scaling(base) }).success;
    expect(parse({ dice: '1', special: 'until_dispelled' })).toBe(false);
    expect(parse({})).toBe(false);
    expect(parse({ dice: 'восемь' })).toBe(false);
  });
});
