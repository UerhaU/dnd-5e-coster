import type { SpellScaling, SpellScalingEntry, SpellScalingValue } from './spell-rules.ts';

// Вычисление и показ роста заклинания (блок `scaling` в spell-rules/v1).
// Только чистые функции: их используют сборка каталога, карточка и (этап 4) движок.

interface ParsedDice {
  count: number;
  sides: number;
  flat: number;
  spellcasting: boolean;
}

function parseDice(formula: string): ParsedDice {
  const dice = { count: 0, sides: 0, flat: 0, spellcasting: false };
  for (const part of formula.split('+')) {
    const roll = /^(\d+)d(\d+)$/.exec(part);
    if (roll) {
      dice.count = Number(roll[1]);
      dice.sides = Number(roll[2]);
    } else if (part === 'SC') {
      dice.spellcasting = true;
    } else {
      dice.flat += Number(part);
    }
  }
  return dice;
}

function formatDice(dice: ParsedDice): string {
  const parts = [
    dice.count > 0 ? `${dice.count}d${dice.sides}` : null,
    dice.flat > 0 ? String(dice.flat) : null,
    dice.spellcasting ? 'SC' : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join('+') : '0';
}

/** Сумма формул: `8d6` + `1d6` = `9d6`. Разные кости не складываются — `null`. */
export function addDice(a: string, b: string, times = 1): string | null {
  const left = parseDice(a);
  const right = parseDice(b);
  if (left.count > 0 && right.count > 0 && left.sides !== right.sides) {
    return null;
  }
  return formatDice({
    count: left.count + right.count * times,
    sides: left.sides || right.sides,
    flat: left.flat + right.flat * times,
    spellcasting: left.spellcasting || right.spellcasting,
  });
}

function capped(formula: string, max: string | undefined): string {
  if (max === undefined) {
    return formula;
  }
  const value = parseDice(formula);
  const limit = parseDice(max);
  return value.count > limit.count || value.flat > limit.flat ? max : formula;
}

/** Значение при указанном уровне ячейки или персонажа. */
export function scalingValueAt(entry: SpellScalingEntry, level: number): SpellScalingValue {
  const { growth, base } = entry;
  if (growth.kind === 'table') {
    return growth.rows.findLast((row) => row.level <= level)?.value ?? base;
  }
  if (level < growth.startLevel || base.dice === undefined) {
    return base;
  }
  const steps = Math.floor((level - growth.startLevel) / growth.step) + 1;
  const sum = addDice(base.dice, growth.add, steps);
  if (sum === null) {
    throw new Error(`Рост не складывается: ${base.dice} + ${growth.add}`);
  }
  return { ...base, dice: capped(sum, growth.max) };
}

const MAX_LEVEL = { slot: 9, character_level: 20 } as const;

/** Все уровни, на которых значение меняется, с самим значением. */
export function scalingRows(
  entry: SpellScalingEntry,
): { level: number; value: SpellScalingValue }[] {
  const { growth } = entry;
  if (growth.kind === 'table') {
    return growth.rows;
  }
  const rows: { level: number; value: SpellScalingValue }[] = [];
  for (let level = growth.startLevel; level <= MAX_LEVEL[entry.source]; level += growth.step) {
    const value = scalingValueAt(entry, level);
    if (rows.at(-1)?.value.dice !== value.dice) {
      rows.push({ level, value });
    }
  }
  return rows;
}

const WHAT_NAMES: Record<SpellScalingEntry['what'], string> = {
  damage: 'Урон',
  healing: 'Лечение',
  targets: 'Цели',
  projectiles: 'Снаряды',
  creatures: 'Существа',
  duration: 'Длительность',
  range: 'Дальность',
  area: 'Область',
  other: 'Значение',
};

const UNIT_NAMES: Record<string, string> = {
  foot: 'фт.',
  pound: 'фнт.',
  gallon: 'галл.',
  minute: 'мин.',
  hour: 'ч.',
  day: 'дн.',
  year: 'г.',
  gp: 'зм',
};

const SPECIAL_NAMES: Record<string, string> = {
  until_dispelled: 'пока не рассеется',
  until_ended: 'пока не окончено указанными заклинаниями',
  year_and_day: '1 год и 1 день',
  any_time: 'любое время',
};

export function formatDiceRu(formula: string): string {
  return formula.replaceAll('d', 'к').replace(/\+SC$/, ' + мод.').replace(/^SC$/, 'мод.');
}

export function formatScalingValue(value: SpellScalingValue): string {
  const text =
    value.special !== undefined
      ? (SPECIAL_NAMES[value.special] ?? value.special)
      : [
          formatDiceRu(value.dice ?? ''),
          value.unit !== undefined ? (UNIT_NAMES[value.unit] ?? value.unit) : null,
        ]
          .filter((part) => part !== null)
          .join(' ');
  return value.noConcentration === true ? `${text}, без концентрации` : text;
}

/** Подпись значения: «Урон», «Временные хиты», «Существа (ПО 2)». */
export function scalingEntryTitle(entry: SpellScalingEntry): string {
  const title = entry.label ?? WHAT_NAMES[entry.what];
  return entry.variant !== undefined ? `${title} (${entry.variant})` : title;
}

/** Строка для карточки: «Урон: ячейка 4: 9к6, ячейка 5: 10к6». */
export function formatScalingEntry(entry: SpellScalingEntry): string {
  const word = entry.source === 'slot' ? 'ячейка' : 'уровень';
  const rows = scalingRows(entry).map(
    (row) => `${word} ${row.level}: ${formatScalingValue(row.value)}`,
  );
  return `${scalingEntryTitle(entry)}: ${rows.join(', ')}`;
}

export function formatScaling(scaling: SpellScaling): string[] {
  return scaling.entries.map(formatScalingEntry);
}
