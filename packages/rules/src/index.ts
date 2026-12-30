// Движок правил D&D 5e 2014 (этап 4.1, часть А): чистые функции без базы и сети.

/** Редакция правил, которую поддерживает программа. */
export const RULES_EDITION = 'dnd5e-2014';
export * from './battle/roster.ts';
export * from './battle/encounter.ts';

export * from './model/rule-grant.ts';
export * from './model/choice.ts';
export * from './model/targets.ts';
export * from './model/build.ts';
export * from './model/catalog.ts';
export * from './model/sheet.ts';
export { computeCharacter } from './engine.ts';
export {
  POINT_BUY_BUDGET,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  pointBuyCost,
} from './compute/abilities.ts';
export { copperValue } from './compute/equipment.ts';
export { abilityModifier } from './compute/aggregate.ts';
export { SKILL_ABILITY } from './compute/proficiency.ts';
export { diceRange, formatDice, parseDice } from './compute/dice.ts';
export { SEED_EFFECTS } from './seed-effects.ts';
/** Шаблоны вариантов выбора: конструктор раскрывает их в списки (сервер, часть Г2). */
export { isAllowed, matchesPattern, patternsOf } from './resolve/options.ts';
