import { z } from 'zod';
import { ruleConditionSchema, ruleOperationSchema } from './rule-grant.ts';

// Обязательные выборы сборки. Каждый источник (раса, класс, предыстория, черта,
// особенность) объявляет выборы `ChoiceDef` со стабильным `id`; игрок отвечает в сборке
// `choices[id] = [значения]`. Значения — ID каталога или коды; выбранное превращается
// в выдачи `RuleGrant` (`expand-choice.ts`).

/**
 * Виды выбора и что значит каждое значение:
 * - `skill` — `skill:perception` → владение навыком;
 * - `expertise` — навык или инструмент, которым уже есть владение, → компетентность;
 * - `tool` — `item:lute` → владение инструментом;
 * - `weapon` — `item:longsword` → владение видом оружия;
 * - `language` — `language:elvish`;
 * - `proficiency` — смешанный: навык или инструмент;
 * - `ability` — код характеристики (`str`) → `+amount`;
 * - `ability_option` — номер варианта увеличения характеристик расы (`"0"`);
 * - `equipment_option` — номер варианта строки стартового снаряжения (`"1"`);
 * - `equipment_item` — предмет из группы («любое простое оружие»);
 * - `spell` — `spell:fire-bolt` в список источника магии;
 * - `feat` — `feat:alert`;
 * - `option` — вариант особенности (`ChoiceDef.optionGrants`): боевой стиль;
 * - `subrace` — разновидность расы (выбирается полем сборки, здесь — для проверки).
 */
export const CHOICE_KINDS = [
  'skill',
  'expertise',
  'tool',
  'weapon',
  'language',
  'proficiency',
  'ability',
  'ability_option',
  'equipment_option',
  'equipment_item',
  'spell',
  'feat',
  'option',
] as const;
export const choiceKindSchema = z.enum(CHOICE_KINDS);
export type ChoiceKind = z.infer<typeof choiceKindSchema>;

/**
 * Шаблон допустимого значения: точный ID (`skill:history`) или группа:
 * `any:skill`, `any:tool`, `any:language`, `any:feat`, `any:ability`;
 * `group:<категория предмета>` (`group:musical_instrument`, `group:simple_melee`);
 * `category:simple` / `category:martial` — оружие этой категории;
 * `proficient:skill` / `proficient:tool` — то, чем уже есть владение (компетентность);
 * `spells:class:wizard:0` — заклинание списка класса этого уровня (заговор высшего эльфа).
 */
export const optionPatternSchema = z.string().min(1);

/** Выдача в данных (без источника): так части Б и В записывают механику особенностей. */
export const effectSpecSchema = z.strictObject({
  target: z.string().min(1),
  operation: ruleOperationSchema.exclude(['choice']),
  value: z.unknown(),
  conditions: z.array(ruleConditionSchema).optional(),
  stackingGroup: z.string().min(1).optional(),
  /** Уровень получения, если он не совпадает с уровнем особенности: «Тьма» тифлинга с 5-го. */
  unlockLevel: z.number().int().min(1).max(20).optional(),
});
export type EffectSpec = z.infer<typeof effectSpecSchema>;

const spellChoiceSchema = z.strictObject({
  /** Ключ источника магии: `class:wizard`, `race:high-elf`. */
  sourceKey: z.string().min(1),
  /** Как заклинание попадает в список (документ движка, 15.3). */
  mode: z.enum(['choiceKnown', 'spellbook', 'prepared', 'atWill', 'oncePerRest', 'granted']),
  /** Уровни заклинаний: `[0]` — заговоры, `[1]` — 1-го уровня. */
  levels: z.array(z.number().int().min(0).max(9)).min(1),
  /** Списки классов, из которых можно выбрать; пусто — любые (`options` решают). */
  classLists: z.array(z.string().min(1)),
  /** Базовая характеристика для выданных выбором заклинаний (раса, черта). */
  ability: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']).optional(),
  /** Выбор только из уже выбранного в другом выборе: подготовленные — из книги. */
  subsetOf: z.string().min(1).optional(),
});

export interface ChoiceDefShape {
  id: string;
  label: string;
  kind: ChoiceKind;
  count: number;
  options: string[] | null;
  except?: string[] | undefined;
  amount?: number | undefined;
  max?: number | undefined;
  allowRepeat?: boolean | undefined;
  /** Меньше `count` — допустимо (подготовленные заклинания); иначе — точное число. */
  upTo?: boolean | undefined;
  spell?: z.infer<typeof spellChoiceSchema> | undefined;
  optionGrants?:
    Record<string, { label: string; grants: EffectSpec[]; choices: ChoiceDefShape[] }> | undefined;
  /** Предметы варианта строки снаряжения: для `equipment_option`. */
  equipment?: EquipmentOptionShape[] | undefined;
  /** Дополнительные выдачи за каждое значение; `{option}` в цели — выбранный код. */
  yields?: EffectSpec[] | undefined;
}

export interface EquipmentOptionShape {
  parts: {
    text: string;
    itemId: string | null;
    group: string | null;
    quantity: number;
  }[];
}

/** Выбор в данных и в движке. `id` — полный стабильный ключ (`class:wizard#skills.0`). */
export const choiceDefSchema: z.ZodType<ChoiceDefShape> = z.lazy(() =>
  z.strictObject({
    id: z.string().min(1),
    label: z.string().min(1),
    kind: choiceKindSchema,
    count: z.number().int().positive(),
    options: z.array(optionPatternSchema).nullable(),
    except: z.array(z.string().min(1)).optional(),
    amount: z.number().int().optional(),
    max: z.number().int().optional(),
    allowRepeat: z.boolean().optional(),
    upTo: z.boolean().optional(),
    spell: spellChoiceSchema.optional(),
    yields: z.array(effectSpecSchema).optional(),
    optionGrants: z
      .record(
        z.string(),
        z.strictObject({
          label: z.string().min(1),
          grants: z.array(effectSpecSchema),
          choices: z.array(choiceDefSchema),
        }),
      )
      .optional(),
    equipment: z
      .array(
        z.strictObject({
          parts: z.array(
            z.strictObject({
              text: z.string(),
              itemId: z.string().nullable(),
              group: z.string().nullable(),
              quantity: z.number().int().positive(),
            }),
          ),
        }),
      )
      .optional(),
  }),
);
export type ChoiceDef = ChoiceDefShape;

/**
 * Механика особенности данными (`feature-effects/v1`): что часть Б записывает для
 * черт, особенностей рас, классов и подклассов. `feature` — ключ особенности класса
 * (`unarmored-defense`), название особенности расы из `textOnly` (`Дьявольское наследие`)
 * или `*` — объект целиком (черта). `textReason` — механики на листе нет, только текст
 * (повествовательное умение, действие в бою): тогда `grants` и `choices` пустые.
 */
export const FEATURE_EFFECTS_SCHEMA_VERSION = 'feature-effects/v1';

export const featureEffectsSchema = z.strictObject({
  schemaVersion: z.literal(FEATURE_EFFECTS_SCHEMA_VERSION),
  entityId: z.string().min(1),
  feature: z.string().min(1),
  grants: z.array(effectSpecSchema),
  /** `id` выбора — короткий ключ; движок дописывает к нему `entityId#feature.`. */
  choices: z.array(choiceDefSchema),
  textReason: z.string().min(1).optional(),
});
export type FeatureEffects = z.infer<typeof featureEffectsSchema>;
