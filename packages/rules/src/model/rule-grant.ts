import { z } from 'zod';

// Модель правила (документ движка, раздел 5): каждое итоговое число листа собирается
// из выдач `RuleGrant` с нуля при каждом расчёте. Выдача знает свой источник, уровень
// получения, цель (словарь — `targets.ts`), операцию (раздел 19) и группу суммирования.

/** Операции раздела 19. Смысл каждой для каждой цели — в `targets.ts`. */
export const RULE_OPERATIONS = [
  /** Выдать: владение языком, сопротивление, особенность, заклинание. */
  'grant',
  /** «Увеличивается на N»: складывается с другими `add` (кроме общей группы). */
  'add',
  /** Базовое значение: скорость расы, база закупа, бонус мастерства из таблицы. */
  'setBase',
  /** «Заменяет»: перекрывает `setBase` и прошлые `replace`. */
  'replace',
  /** «Не меньше N» / «берётся большее»: тёмное зрение из двух источников. */
  'max',
  /** Предел: «при максимуме 20». */
  'min',
  /** Формула: альтернативная формула КД, число подготовленных заклинаний. */
  'formula',
  /** Владение: `value` — множитель бонуса мастерства (1, ½ — «Мастер на все руки»). */
  'proficiency',
  /** Компетентность: удвоенный бонус мастерства. */
  'expertise',
  /** Обязательный выбор игрока: `value` — `ChoiceDef`. */
  'choice',
] as const;

export const ruleOperationSchema = z.enum(RULE_OPERATIONS);
export type RuleOperation = z.infer<typeof ruleOperationSchema>;

export const SOURCE_TYPES = [
  'race',
  'subrace',
  'class',
  'subclass',
  'background',
  'feat',
  'item',
  'spell',
  'feature',
  'base',
  'override',
] as const;
export const sourceTypeSchema = z.enum(SOURCE_TYPES);
export type SourceType = z.infer<typeof sourceTypeSchema>;

/**
 * Условие применения. Вычислимое (`armor`, `shield`) движок проверяет сам; `text` —
 * ситуативное («против очарования»): в итог не входит, показывается примечанием.
 */
export const ruleConditionSchema = z.discriminatedUnion('kind', [
  /** Состояние доспеха: `none` — без доспеха, `any` — в любом доспехе. */
  z.strictObject({
    kind: z.literal('armor'),
    state: z.enum(['none', 'any', 'light', 'medium', 'heavy']),
  }),
  z.strictObject({ kind: z.literal('shield'), equipped: z.boolean() }),
  z.strictObject({ kind: z.literal('text'), text: z.string().min(1) }),
]);
export type RuleCondition = z.infer<typeof ruleConditionSchema>;

const level = z.number().int().min(1).max(20);

/** Выдача правила. `id` стабилен: тот же вход — тот же `id` (раздел 22, отладка). */
export const ruleGrantSchema = z.strictObject({
  id: z.string().min(1),
  sourceEntityId: z.string().min(1),
  sourceType: sourceTypeSchema,
  /** Подпись для разбора: «Тифлинг», «Волшебник: Использование заклинаний». */
  sourceTitle: z.string().min(1),
  sourceUrl: z.string().nullable().optional(),
  edition: z.literal('5e_2014'),
  /** С какого уровня персонажа (или класса — для выдач класса) действует. */
  unlockLevel: level,
  target: z.string().min(1),
  operation: ruleOperationSchema,
  value: z.unknown(),
  conditions: z.array(ruleConditionSchema).optional(),
  /** Выдачи одной группы на одну цель не складываются: берётся наибольшая. */
  stackingGroup: z.string().min(1).optional(),
  /** Выдача появилась из выбора игрока. */
  choiceId: z.string().min(1).optional(),
});
export type RuleGrant = z.infer<typeof ruleGrantSchema>;
