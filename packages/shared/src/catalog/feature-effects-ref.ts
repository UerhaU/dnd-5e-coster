import { z } from 'zod';

// Механика особенностей данными (`feature-effects/v1`, Р77, Р85) внутри `rules_json`
// расы, класса, подкласса, предыстории, черты. Полная схема и словарь целей — движок
// правил (`@koster/rules`, `model/choice.ts`, `model/targets.ts`); сборка каталога
// проверяет записи им. Здесь — только оболочка, чтобы `*-rules/v1` их пропускали.

export const FEATURE_EFFECTS_REF_SCHEMA_VERSION = 'feature-effects/v1';

export const featureEffectsRefSchema = z.looseObject({
  schemaVersion: z.literal(FEATURE_EFFECTS_REF_SCHEMA_VERSION),
  entityId: z.string().min(1),
  feature: z.string().min(1),
});

/**
 * Необязательное поле `effects` в `*-rules/v1`: у объекта без записей его нет, и
 * ревизии таких объектов не меняются.
 */
export const featureEffectsField = z.array(featureEffectsRefSchema).min(1).optional();
