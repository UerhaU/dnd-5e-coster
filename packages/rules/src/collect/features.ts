import type { ChoiceDef, FeatureEffects } from '../model/choice.ts';
import type { CatalogAccess } from './catalog-access.ts';
import type { Collector, GrantSource } from './collector.ts';

// Механика особенности данными (`feature-effects/v1`, часть Б) поверх `rules` объекта.

/** Полный ID выбора особенности: `class:fighter#fighting-style.style`. */
export function featureChoiceId(entityId: string, feature: string, key: string): string {
  return `${entityId}#${feature}.${key}`;
}

export function prefixChoice(def: ChoiceDef, prefix: string): ChoiceDef {
  const optionGrants = def.optionGrants
    ? Object.fromEntries(
        Object.entries(def.optionGrants).map(([key, option]) => [
          key,
          { ...option, choices: option.choices.map((nested) => prefixChoice(nested, prefix)) },
        ]),
      )
    : undefined;
  const spell = def.spell?.subsetOf
    ? { ...def.spell, subsetOf: `${prefix}${def.spell.subsetOf}` }
    : def.spell;
  return {
    ...def,
    id: `${prefix}${def.id}`,
    ...(optionGrants ? { optionGrants } : {}),
    ...(spell ? { spell } : {}),
  };
}

/**
 * Применить механику особенности. Нет записи — пункт проверки `needs_rule_review`
 * (если `reviewIfMissing`). Возвращает, нашлась ли запись.
 */
export function applyFeature(
  out: Collector,
  catalog: CatalogAccess,
  source: GrantSource,
  feature: string,
  level: number,
  buildLevel: number | null,
  reviewIfMissing: boolean,
): boolean {
  const effects = catalog.effects(source.entityId, feature);
  if (!effects) {
    if (reviewIfMissing) {
      out.needsReview(source.entityId, feature, 'механика особенности не записана данными');
    }
    return false;
  }
  const featureSource = { ...source, level };
  for (const spec of effects.grants) {
    out.effect(featureSource, spec, level);
  }
  for (const choice of effects.choices) {
    out.choose(featureSource, prefixChoice(choice, `${source.entityId}#${feature}.`), buildLevel);
  }
  return true;
}

/** Все цели записи, включая варианты выбора (`optionGrants`). */
export function effectTargets(effects: FeatureEffects): Set<string> {
  const targets = new Set(effects.grants.map((spec) => spec.target));
  const walk = (choices: readonly ChoiceDef[]): void => {
    for (const choice of choices) {
      for (const option of Object.values(choice.optionGrants ?? {})) {
        for (const spec of option.grants) targets.add(spec.target);
        walk(option.choices);
      }
    }
  };
  walk(effects.choices);
  return targets;
}
