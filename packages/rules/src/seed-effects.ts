import type { FeatureEffects } from './model/choice.ts';

/**
 * @deprecated Механика особенностей данными перенесена в каталог (часть Б, Р85):
 * `data/reviewed/effects/` → `rules.effects` объектов, движок читает её сам из
 * `CatalogEntry.rules`. Пустой список оставлен для совместимости вызовов.
 */
export const SEED_EFFECTS: readonly FeatureEffects[] = [];
