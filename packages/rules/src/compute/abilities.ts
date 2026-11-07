import { ABILITIES } from '@koster/shared';
import type { CharacterBuild } from '../model/build.ts';
import type { AbilityKey, CharacterSheet } from '../model/sheet.ts';
import type { Collector } from '../collect/collector.ts';
import {
  abilityModifier,
  aggregateNumber,
  type ConditionState,
  type GrantIndex,
} from './aggregate.ts';

// Характеристики и закуп очков (раздел 10).

export const ABILITY_KEYS: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_NAMES: Record<AbilityKey, string> = Object.fromEntries(
  ABILITIES.map((ability) => [ability.id, ability.nameRu]),
) as Record<AbilityKey, string>;

/** Полная стоимость базового значения (10.1). */
export const POINT_BUY_COST: Readonly<Record<number, number>> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};
export const POINT_BUY_BUDGET = 27;
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
/** Общий предел характеристики (PHB): поднимается только явным правилом. */
export const ABILITY_CAP = 20;

export function pointBuyCost(score: number): number | null {
  return POINT_BUY_COST[score] ?? null;
}

export function baseScores(build: CharacterBuild): Record<AbilityKey, number> {
  return Object.fromEntries(
    ABILITY_KEYS.map((key) => [key, build.abilities.base[key] ?? 8]),
  ) as Record<AbilityKey, number>;
}

export function computePointBuy(build: CharacterBuild, out: Collector): CharacterSheet['pointBuy'] {
  const base = baseScores(build);
  for (const key of ABILITY_KEYS) {
    if (build.abilities.base[key] === undefined) {
      out.issue('ability_missing', 'error', `Не задано значение: ${ABILITY_NAMES[key]}`, {
        path: `abilities.base.${key}`,
      });
    }
  }
  if (build.abilities.method === 'standard_array') {
    const sorted = ABILITY_KEYS.map((key) => base[key]).sort((a, b) => b - a);
    if (sorted.join() !== STANDARD_ARRAY.join()) {
      out.issue(
        'standard_array',
        'error',
        'Значения не совпадают со стандартным набором 15, 14, 13, 12, 10, 8',
        {
          path: 'abilities.base',
        },
      );
    }
    return null;
  }
  if (build.abilities.method !== 'point_buy') return null;
  let spent = 0;
  for (const key of ABILITY_KEYS) {
    const cost = pointBuyCost(base[key]);
    if (cost === null) {
      out.issue('point_buy_range', 'error', `${ABILITY_NAMES[key]}: база закупа — от 8 до 15`, {
        path: `abilities.base.${key}`,
      });
      continue;
    }
    spent += cost;
  }
  const remaining = POINT_BUY_BUDGET - spent;
  if (remaining < 0) {
    out.issue('point_buy_over', 'error', `Потрачено ${spent} очков из ${POINT_BUY_BUDGET}`, {
      path: 'abilities.base',
    });
  } else if (remaining > 0) {
    out.issue('point_buy_left', 'warning', `Осталось ${remaining} очков закупа`, {
      path: 'abilities.base',
    });
  }
  return { spent, remaining, budget: POINT_BUY_BUDGET };
}

export function computeAbilities(
  build: CharacterBuild,
  index: GrantIndex,
  state: ConditionState,
): CharacterSheet['abilities'] {
  const base = baseScores(build);
  const result = {} as CharacterSheet['abilities'];
  for (const key of ABILITY_KEYS) {
    const name = ABILITY_NAMES[key];
    const capGrants = index.of(`ability_cap.${key}`);
    const cap = Math.max(ABILITY_CAP, ...capGrants.map((g) => Number(g.value) || 0));
    const score = aggregateNumber(index.of(`ability.${key}`), name, state, [
      { label: build.abilities.method === 'point_buy' ? 'База закупа' : 'База', value: base[key] },
    ]) ?? { label: name, total: base[key], parts: [] };
    if (score.total > cap) {
      score.parts.push({ label: `Предел ${cap}`, value: cap - score.total });
      score.total = cap;
    }
    result[key] = { base: base[key], score, modifier: abilityModifier(score.total) };
  }
  return result;
}
