import { z } from 'zod';

// Сборка персонажа — вход движка и то, что хранит `user.db` (часть В). Только ввод
// игрока и ссылки на каталог: итоговые числа не хранятся, а пересчитываются (раздел 5).
// Выборы — по уровням (Р36): уровень 2–20 и мультикласс добавят строки `levels`,
// не меняя модель.

export const CHARACTER_BUILD_SCHEMA_VERSION = 'character-build/v1';

const ability = z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']);
const score = z.number().int().min(1).max(30);

/** Ссылка на каталог: ID объекта и номер ревизии (раздел 5.3 ТЗ). */
export const catalogRefSchema = z.strictObject({
  id: z.string().min(1),
  revision: z.number().int().positive(),
});
export type CatalogRef = z.infer<typeof catalogRefSchema>;

/** Ответы на выборы: `id` выбора → выбранные значения (ID каталога или коды). */
export const choiceAnswersSchema = z.record(z.string().min(1), z.array(z.string().min(1)));
export type ChoiceAnswers = z.infer<typeof choiceAnswersSchema>;

/** Одна строка повышения: 1-й уровень персонажа — первая строка. */
export const buildLevelSchema = z.strictObject({
  /** Уровень персонажа после этой строки. */
  level: z.number().int().min(1).max(20),
  class: catalogRefSchema,
  subclass: catalogRefSchema.nullable(),
  /** Хиты сверх 1-го уровня (Р37): среднее или сохранённый бросок; на 1-м — максимум. */
  hitPoints: z.discriminatedUnion('method', [
    z.strictObject({ method: z.literal('max') }),
    z.strictObject({ method: z.literal('average') }),
    z.strictObject({ method: z.literal('roll'), roll: z.number().int().positive() }),
  ]),
  /** Выборы этого уровня: навыки класса, заклинания, боевой стиль, снаряжение класса. */
  choices: choiceAnswersSchema,
});
export type BuildLevel = z.infer<typeof buildLevelSchema>;

export const equippedSchema = z.strictObject({
  /** Надетый доспех: `auto` — лучший из инвентаря, `null` — без доспеха. */
  armor: z.union([z.literal('auto'), z.string().min(1), z.null()]),
  shield: z.union([z.literal('auto'), z.boolean()]),
  /** Основное оружие (в руке): `auto` — первое оружие стартового снаряжения. */
  /** Двуручный хват универсального оружия. В старых сохранениях хват одноручный. */
  twoHands: z.boolean().optional(),
  mainHand: z.union([z.literal('auto'), z.string().min(1), z.null()]),
});

export const characterBuildSchema = z.strictObject({
  schemaVersion: z.literal(CHARACTER_BUILD_SCHEMA_VERSION),
  name: z.string(),
  playerName: z.string(),
  alignment: z.string().nullable(),
  /** Включённые источники (коды `sources.id`); `null` — все официальные книги 2014 (Р84). */
  sources: z.array(z.string().min(1)).nullable(),
  /** Опциональные правила TCE и т. п. (Р74): разрешение мастера. */
  optionalRules: z.boolean(),
  race: catalogRefSchema.nullable(),
  subrace: catalogRefSchema.nullable(),
  background: catalogRefSchema.nullable(),
  abilities: z.strictObject({
    method: z.enum(['point_buy', 'standard_array', 'manual']),
    base: z.record(ability, score),
  }),
  levels: z.array(buildLevelSchema).max(20),
  /** Выборы вне уровней: раса, разновидность, предыстория, их черты. */
  choices: choiceAnswersSchema,
  equipment: z.strictObject({
    /** `standard` — снаряжение класса и предыстории; `gold` — стартовое золото вместо них. */
    mode: z.enum(['standard', 'gold']),
    /** Брошенное стартовое золото (зм), только для `gold`. */
    goldGp: z.number().int().min(0).nullable(),
    equipped: equippedSchema,
  }),
});
export type CharacterBuild = z.infer<typeof characterBuildSchema>;
export type Equipped = z.infer<typeof equippedSchema>;
