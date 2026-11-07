import fs from 'node:fs';
import path from 'node:path';
import {
  FEATURE_EFFECTS_SCHEMA_VERSION,
  choiceDefSchema,
  effectSpecSchema,
  featureEffectsSchema,
  isKnownEffect,
  type ChoiceDef,
  type EffectSpec,
  type FeatureEffects,
} from '@koster/rules';
import { z } from 'zod';

// Механика черт и особенностей данными (Р77, Р85): data/reviewed/effects/**/*.json.
// Записи — формат `feature-effects/v1` движка правил; сборка кладёт их в `rules.effects`
// объекта. Тексты DnD.su сюда не попадают (Р47): только числа, коды и короткие причины.
//
// Файл: { "$comment"?, "entities": { "<ID>": [ запись, … ] } }, запись:
//   feature    — ключ особенности класса / подкласса, строка `textOnly` расы или
//                предыстории, `*` у черты;
//   match      — у подкласса: название особенности на сайте (`БОНУСНОЕ ВЛАДЕНИЕ`);
//                ключ `feature` становится её `key` (Р85: ключи, как у классов);
//   grants, choices — механика (по умолчанию пусто);
//   textReason — почему остальное текстом: повествовательное, действие в бою, ситуативное.

const recordSchema = z.strictObject({
  feature: z.string().min(1),
  match: z.string().min(1).optional(),
  grants: z.array(effectSpecSchema).default([]),
  choices: z.array(choiceDefSchema).default([]),
  textReason: z.string().min(1).optional(),
});

const fileSchema = z.strictObject({
  $comment: z.string().optional(),
  entities: z.record(z.string().regex(/^[a-z]+:[a-z0-9-]+$/), z.array(recordSchema).min(1)),
});

export interface ReviewedEffect {
  effects: FeatureEffects;
  /** У подкласса — название особенности на сайте. */
  match: string | null;
  file: string;
}

export interface ReviewedEffects {
  /** ID объекта → записи в порядке файла. */
  byEntity: Map<string, ReviewedEffect[]>;
  invalid: { file: string; message: string }[];
}

/** Все цели записи, включая варианты выбора и `yields`. */
function* allSpecs(effects: FeatureEffects): Generator<EffectSpec> {
  yield* effects.grants;
  const walk = function* (choices: ChoiceDef[]): Generator<EffectSpec> {
    for (const choice of choices) {
      yield* choice.yields ?? [];
      for (const option of Object.values(choice.optionGrants ?? {})) {
        yield* option.grants;
        yield* walk(option.choices);
      }
    }
  };
  yield* walk(effects.choices);
}

/** Цели вне словаря движка: `{option}` в `yields` проверяется на образце `str`. */
export function unknownTargets(effects: FeatureEffects): string[] {
  const bad: string[] = [];
  for (const spec of allSpecs(effects)) {
    const target = spec.target.replace('{option}', 'str');
    if (!isKnownEffect(target, spec.operation)) bad.push(`${spec.target} (${spec.operation})`);
  }
  return bad;
}

function listFiles(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

export function loadReviewedEffects(folder: string): ReviewedEffects {
  const byEntity = new Map<string, ReviewedEffect[]>();
  const invalid: ReviewedEffects['invalid'] = [];
  for (const file of listFiles(folder)) {
    const name = path.relative(folder, file).replaceAll('\\', '/');
    const parsed = fileSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!parsed.success) {
      invalid.push({ file: name, message: z.prettifyError(parsed.error) });
      continue;
    }
    for (const [entityId, records] of Object.entries(parsed.data.entities)) {
      if (byEntity.has(entityId)) {
        invalid.push({ file: name, message: `${entityId}: записи уже есть в другом файле` });
        continue;
      }
      const list: ReviewedEffect[] = [];
      const seen = new Set<string>();
      for (const record of records) {
        const effects = featureEffectsSchema.parse({
          schemaVersion: FEATURE_EFFECTS_SCHEMA_VERSION,
          entityId,
          feature: record.feature,
          grants: record.grants,
          choices: record.choices,
          ...(record.textReason ? { textReason: record.textReason } : {}),
        });
        if (seen.has(record.feature)) {
          invalid.push({
            file: name,
            message: `${entityId}: повтор особенности «${record.feature}»`,
          });
          continue;
        }
        seen.add(record.feature);
        if (effects.grants.length === 0 && effects.choices.length === 0 && !effects.textReason) {
          invalid.push({
            file: name,
            message: `${entityId} «${record.feature}»: нет ни механики, ни textReason`,
          });
        }
        const bad = unknownTargets(effects);
        if (bad.length > 0) {
          invalid.push({
            file: name,
            message: `${entityId} «${record.feature}»: цели вне словаря: ${bad.join(', ')}`,
          });
          continue;
        }
        list.push({ effects, match: record.match ?? null, file: name });
      }
      byEntity.set(entityId, list);
    }
  }
  return { byEntity, invalid };
}
