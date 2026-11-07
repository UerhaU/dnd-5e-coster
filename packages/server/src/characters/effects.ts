import type { CatalogConnection } from '@koster/db';
import type { FeatureEffects } from '@koster/rules';

/**
 * Механика черт и особенностей данными (`feature-effects/v1`, Р77, Р85) сверх каталога —
 * `CatalogSnapshot.effects`. Единственное место, откуда сервер её берёт.
 * Часть Б перенесла механику в каталог: движок сам читает `rules.effects` объектов,
 * поэтому дополнений нет. Если источник механики сменится, он меняется здесь.
 */
export function loadFeatureEffects(catalog: CatalogConnection): readonly FeatureEffects[] {
  void catalog;
  return [];
}
