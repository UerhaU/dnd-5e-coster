import {
  addDice,
  scalingValueAt,
  textBlocksToPlain,
  type SpellData,
  type SpellEffect,
  type SpellRules,
  type SpellScalingEntry,
} from '@koster/shared';
import { CANTRIP_GROWTH } from './parse-scaling.ts';

// Проверки роста при сборке (этап 3.5): рост не потерян и не расходится с ручными полями.

/** Признак роста от ячейки, спрятанного в описании заклинания без своего блока. */
const SLOT_GROWTH_IN_DESCRIPTION =
  /На больших уровнях\s*[:.]|ячейк\S*(?: заклинани\S+)? \d+(?:-го)? уровня или выше|за уровень ячейки/;

/** Есть ли в тексте заклинания рост, для которого обязана быть запись `scaling`. */
export function hasGrowthText(data: SpellData): boolean {
  if (data.higherLevels.length > 0) {
    return true;
  }
  const description = textBlocksToPlain(data.description);
  return data.level === 0
    ? CANTRIP_GROWTH.test(description)
    : SLOT_GROWTH_IN_DESCRIPTION.test(description);
}

const baseOf = (effect: SpellEffect): string | null =>
  effect.dice ?? (typeof effect.value === 'number' ? String(effect.value) : null);

const diceAt = (entry: SpellScalingEntry, level: number) => scalingValueAt(entry, level).dice;

/** Запись с той же базой и теми же значениями на всех уровнях, что и у поля эффекта. */
function findMatching(
  entries: SpellScalingEntry[],
  expected: (level: number) => string | null,
  levels: number[],
): boolean {
  return entries.some((entry) => levels.every((level) => diceAt(entry, level) === expected(level)));
}

const SLOT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const CANTRIP_LEVELS = [1, 4, 5, 10, 11, 16, 17, 20];

/**
 * Сверка `scaling` с полями роста в эффектах и числом целей (data.targets).
 * Движок берёт только `scaling`, поля оставлены для истории: они не должны расходиться.
 */
export function compareScalingWithEffects(rules: SpellRules, data: SpellData): string[] {
  const entries = rules.scaling?.entries ?? [];
  const slotEntries = entries.filter((entry) => entry.source === 'slot');
  const levels = SLOT_LEVELS.filter((level) => level >= data.level);
  const problems: string[] = [];
  const slotCheck = (name: string, expected: (level: number) => string | null) => {
    if (!findMatching(slotEntries, expected, levels)) {
      problems.push(`${name}: в scaling нет записи с такими значениями`);
    }
  };

  rules.effects.forEach((effect, index) => {
    const name = `эффект ${index + 1}`;
    const base = baseOf(effect);
    if (effect.scalingDice !== undefined && base !== null) {
      const start = effect.scalingStart ?? data.level + 1;
      const step = effect.scalingStep ?? 1;
      const add = effect.scalingDice;
      slotCheck(`${name}, scalingDice`, (level) =>
        level < start ? base : addDice(base, add, Math.floor((level - start) / step) + 1),
      );
    }
    if (effect.scalarPerSlot !== undefined) {
      const add = String(effect.scalarPerSlot);
      slotCheck(`${name}, scalarPerSlot`, (level) => addDice(base ?? '0', add, level - data.level));
    }
    if (effect.repeatPerSlot !== undefined && effect.repeatCount !== undefined) {
      const { repeatCount, repeatPerSlot } = effect;
      slotCheck(`${name}, repeatPerSlot`, (level) =>
        String(repeatCount + repeatPerSlot * (level - data.level)),
      );
    }
    if (effect.slotScaling !== undefined && base !== null) {
      const rows = effect.slotScaling;
      slotCheck(`${name}, slotScaling`, (level) => {
        const row = rows.findLast((candidate) => candidate.slotLevel <= level);
        return row ? (row.dice ?? String(row.value)) : base;
      });
    }
    if (effect.beamsByCharacterLevel !== undefined) {
      const rows = effect.beamsByCharacterLevel;
      const expected = (level: number) =>
        String(
          rows.findLast((row) => row.characterLevel <= level)?.count ?? effect.repeatCount ?? 1,
        );
      if (!findMatching(entries, expected, CANTRIP_LEVELS)) {
        problems.push(`${name}, beamsByCharacterLevel: в scaling нет таких лучей`);
      }
    }
    if (effect.cantripDice !== undefined) {
      const cantrip = effect.cantripDice;
      const expected = (level: number) => {
        const times = level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0;
        return addDice(cantrip, cantrip, times);
      };
      const variant = entries.filter((entry) => entry.variant === effect.choice);
      if (!findMatching(variant, expected, CANTRIP_LEVELS)) {
        problems.push(`${name}, cantripDice: в scaling нет таких значений`);
      }
    }
    if (
      (effect.type === 'damage' || effect.type === 'healing') &&
      effect.dice !== undefined &&
      effect.noScaling !== true
    ) {
      const same = entries.filter((entry) => entry.what === effect.type);
      if (same.length > 0 && !same.some((entry) => entry.base.dice === effect.dice)) {
        problems.push(`${name}: база ${effect.dice} не совпадает с базой в scaling`);
      }
    }
    if (effect.noScaling === true && base !== null) {
      const grows = entries.some((entry) => entry.what === 'damage' && entry.base.dice === base);
      if (grows) {
        problems.push(`${name}, noScaling: этот бросок записан в scaling как растущий`);
      }
    }
  });

  if (data.targets && data.targets.extraPerSlot > 0) {
    const { maxCount, extraPerSlot } = data.targets;
    slotCheck('data.targets', (level) => String(maxCount + extraPerSlot * (level - data.level)));
  }
  return problems;
}
