import { z } from 'zod';
import { ABILITIES, CONDITIONS, DAMAGE_TYPES, idsOf } from './codes.ts';

// Механика заклинания (`content_revisions.rules_json`, схема spell-rules/v1).
// `effects` заполняются только для проверенных вручную правил (review_status: rules_verified);
// `scaling` есть у всех заклинаний с ростом и статус не меняет (этап 3.5).
// Поля перенесены из v0.1 (scripts/spell-reviewed-rules.mjs) без потерь;
// словарь `stat` и `trigger` уточнит движок правил на этапе 4.

export const SPELL_RULES_SCHEMA_VERSION = 'spell-rules/v1';

const ability = z.enum(idsOf(ABILITIES));
const damageType = z.enum(idsOf(DAMAGE_TYPES));
const code = z.string().regex(/^[a-z][a-z0-9_]*$/);

/**
 * Формула броска: `8d6`, `1d4+1`, `5` (фиксированное число).
 * `SC` — модификатор базовой характеристики заклинателя: `1d8+SC`.
 */
export const diceSchema = z.string().regex(/^((\d+d\d+|\d+)(\+(\d+|SC))?|SC)$/);

export const spellEffectSchema = z.strictObject({
  type: z.enum(['modifier', 'damage', 'healing', 'control', 'creation', 'information']),
  /** Что меняет эффект: `armor_class`, `speed`, `saving_throws`, … */
  stat: code.optional(),
  op: z
    .enum([
      'add',
      'subtract',
      'set',
      'base',
      'multiply',
      'minimum',
      'cap',
      'advantage',
      'disadvantage',
      'resistance',
      'immunity',
    ])
    .optional(),
  value: z.number().nullable().optional(),
  dice: diceSchema.optional(),
  /** Характеристика, модификатор которой прибавляется (Доспехи мага: 13 + Ловкость). */
  ability: ability.optional(),
  /** Прибавляется модификатор базовой характеристики заклинателя. */
  spellcasting: z.literal(true).optional(),
  damageType: damageType.nullable().optional(),
  /** Тип урона выбирается из списка. */
  choices: z.array(damageType).min(2).optional(),
  condition: z.enum(idsOf(CONDITIONS)).optional(),
  /** Название варианта заклинания, к которому относится эффект. */
  choice: z.string().min(1).optional(),
  save: z.strictObject({ ability, onSuccess: z.enum(['half', 'none']).nullable() }).optional(),
  resolution: z.enum(['auto', 'ranged_spell_attack', 'melee_spell_attack']).optional(),
  trigger: code.optional(),
  scope: z.literal('weapon').optional(),
  conditionText: z.string().min(1).optional(),
  /** Значение или кость при ячейке указанного уровня и выше. */
  slotScaling: z
    .array(
      z.strictObject({
        slotLevel: z.number().int().min(1).max(9),
        value: z.number().optional(),
        dice: diceSchema.optional(),
      }),
    )
    .optional(),
  /** Кость, добавляемая за каждый уровень ячейки выше базового. */
  scalingDice: diceSchema.optional(),
  /** С какого уровня ячейки начинается рост и через сколько уровней шаг. */
  scalingStart: z.number().int().min(1).max(9).optional(),
  scalingStep: z.number().int().min(1).optional(),
  /** Рост от уровня ячейки не действует на этот эффект. */
  noScaling: z.literal(true).optional(),
  /** Число, добавляемое за каждый уровень ячейки выше базового. */
  scalarPerSlot: z.number().optional(),
  /** Сколько раз эффект повторяется (лучи, дротики) и прибавка за уровень ячейки. */
  repeatCount: z.number().int().min(1).optional(),
  repeatPerSlot: z.number().int().min(1).optional(),
  /** Число лучей от уровня персонажа (Мистический заряд). */
  beamsByCharacterLevel: z
    .array(
      z.strictObject({
        characterLevel: z.number().int().min(1).max(20),
        count: z.number().int().min(1),
      }),
    )
    .optional(),
  /** Кость заговора, растущая с уровнем персонажа. */
  cantripDice: diceSchema.optional(),
});

/** Что растёт (Р82). `projectiles` — снаряды, лучи, боеприпасы; `creatures` — призванные и оживлённые. */
export const SPELL_SCALING_WHAT = [
  'damage',
  'healing',
  'targets',
  'projectiles',
  'creatures',
  'duration',
  'range',
  'area',
  'other',
] as const;

/** Значение: формула с единицей измерения (`8d6`, `20` + `foot`) или особое (`until_dispelled`). */
export const spellScalingValueSchema = z
  .strictObject({
    dice: diceSchema.optional(),
    unit: code.optional(),
    special: code.optional(),
    /** При этом значении длительности концентрация не требуется. */
    noConcentration: z.literal(true).optional(),
  })
  .refine((value) => (value.dice === undefined) !== (value.special === undefined), {
    message: 'Нужно ровно одно из dice и special',
  });

export const spellScalingGrowthSchema = z.discriminatedUnion('kind', [
  /** Прибавка `add` за каждые `step` уровней начиная с `startLevel`, не больше `max`. */
  z.strictObject({
    kind: z.literal('per_step'),
    add: diceSchema,
    startLevel: z.number().int().min(1).max(20),
    step: z.number().int().min(1),
    max: diceSchema.optional(),
  }),
  /** Таблица «уровень → значение»: значение действует до следующей строки. */
  z.strictObject({
    kind: z.literal('table'),
    rows: z
      .array(
        z.strictObject({ level: z.number().int().min(1).max(20), value: spellScalingValueSchema }),
      )
      .min(1),
  }),
]);

export const spellScalingEntrySchema = z.strictObject({
  /** От чего растёт: ячейка или уровень персонажа. */
  source: z.enum(['slot', 'character_level']),
  what: z.enum(SPELL_SCALING_WHAT),
  /** Подпись значения, если названия вида мало: «Временные хиты». */
  label: z.string().min(1).optional(),
  /** Вариант заклинания, если база у вариантов разная. */
  variant: z.string().min(1).optional(),
  damageType: damageType.optional(),
  /** Значение без роста. */
  base: spellScalingValueSchema,
  growth: spellScalingGrowthSchema,
});

const spellScalingFields = {
  entries: z.array(spellScalingEntrySchema),
  /** Что нельзя честно записать числами: причина своими словами, без текста сайта (Р47). */
  textOnly: z.strictObject({ reason: z.string().min(1) }).optional(),
};

const hasScalingContent = (scaling: { entries: unknown[]; textOnly?: unknown }) =>
  scaling.entries.length > 0 || scaling.textOnly !== undefined;
const SCALING_EMPTY = { message: 'Рост: нужны значения или textOnly с причиной' };

/** Рост в `data/reviewed/spells/`: `origin` проставляет сборка. */
export const reviewedSpellScalingSchema = z
  .strictObject(spellScalingFields)
  .refine(hasScalingContent, SCALING_EMPTY);

/** Рост от ячейки и уровня персонажа: единственный источник для движка (Р82). */
export const spellScalingSchema = z
  .strictObject({
    /** Откуда записано: разбор текста или `data/reviewed/spells/`. */
    origin: z.enum(['parser', 'manual']),
    ...spellScalingFields,
  })
  .refine(hasScalingContent, SCALING_EMPTY);

export const spellRulesSchema = z
  .strictObject({
    schemaVersion: z.literal(SPELL_RULES_SCHEMA_VERSION),
    effects: z.array(spellEffectSchema),
    scaling: spellScalingSchema.optional(),
  })
  .refine((rules) => rules.effects.length > 0 || rules.scaling !== undefined, {
    message: 'Пустые effects допустимы только вместе со scaling',
  });

export type SpellScalingValue = z.infer<typeof spellScalingValueSchema>;
export type SpellScalingEntry = z.infer<typeof spellScalingEntrySchema>;
export type SpellScaling = z.infer<typeof spellScalingSchema>;
export type ReviewedSpellScaling = z.infer<typeof reviewedSpellScalingSchema>;

export type SpellEffect = z.infer<typeof spellEffectSchema>;
export type SpellRules = z.infer<typeof spellRulesSchema>;
