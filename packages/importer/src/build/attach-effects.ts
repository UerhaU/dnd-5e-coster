import type { ImportIssue } from '../report/issues.ts';
import type { ReviewedEffects } from '../reviewed/reviewed-effects.ts';
import type { CatalogEntity } from './catalog-entity.ts';

// Механика данными (Р77, Р85) → `rules.effects` объектов каталога. Здесь же — проверка
// полноты: у каждой черты и у каждой особенности класса и подкласса есть запись —
// механика данными или `textReason` (почему только текстом). Особенность без записи
// осталась бы `display_only` молча — в полной сборке это ошибка.

export interface EffectsStats {
  /** Записей с механикой данными (выдачи или выборы). */
  data: number;
  /** Записей только текстом (`textReason`). */
  text: number;
  /** Особенностей подклассов, получивших ключ (Р85). */
  subclassKeys: number;
}

const nameKey = (name: string): string => name.replace(/\s+/g, ' ').trim().toUpperCase();

/** Особенности класса, которые считает сам движок: заклинательство и выбор подкласса. */
function engineHandled(entity: Extract<CatalogEntity, { category: 'class' }>): Set<string> {
  const keys = new Set<string>([entity.rules.subclass.featureKey]);
  if (entity.rules.spellcasting?.featureKey) keys.add(entity.rules.spellcasting.featureKey);
  return keys;
}

export function attachEffects(
  entities: CatalogEntity[],
  reviewed: ReviewedEffects,
  issues: ImportIssue[],
  options: { full: boolean },
): EffectsStats {
  const stats: EffectsStats = { data: 0, text: 0, subclassKeys: 0 };
  const fail = (
    entityId: string | null,
    message: string,
    severity: 'error' | 'warning' = 'error',
  ) => issues.push({ severity, entityId, dndsuId: null, field: 'effects', message });
  for (const { file, message } of reviewed.invalid) {
    fail(null, `data/reviewed/effects/${file}: ${message}`);
  }
  const used = new Set<string>();

  for (const entity of entities) {
    if (
      entity.category !== 'feat' &&
      entity.category !== 'class' &&
      entity.category !== 'subclass' &&
      entity.category !== 'race' &&
      entity.category !== 'background'
    ) {
      continue;
    }
    const records = reviewed.byEntity.get(entity.id) ?? [];
    if (records.length > 0) used.add(entity.id);
    const byFeature = new Map(records.map((record) => [record.effects.feature, record]));

    // Какие особенности есть у объекта и какие обязаны иметь запись.
    let allowed: Set<string>;
    let required: string[] = [];
    switch (entity.category) {
      case 'feat':
        allowed = new Set(['*']);
        required = ['*'];
        break;
      case 'class': {
        const handled = engineHandled(entity);
        const keys = entity.data.features.flatMap((feature) => (feature.key ? [feature.key] : []));
        allowed = new Set([...keys, ...entity.rules.textOnly]);
        required = keys.filter((key) => !handled.has(key));
        break;
      }
      case 'subclass': {
        // Ключ особенности подкласса — из записи (`match` → название на сайте).
        const byName = new Map(records.map((record) => [nameKey(record.match ?? ''), record]));
        const keys = new Set<string>();
        for (const feature of entity.data.features) {
          const record = byName.get(nameKey(feature.nameRu));
          if (!record) continue;
          feature.key = record.effects.feature;
          keys.add(feature.key);
          stats.subclassKeys += 1;
        }
        for (const record of records) {
          if (!record.match)
            fail(entity.id, `«${record.effects.feature}»: у подкласса нужен match`);
          else if (!keys.has(record.effects.feature)) {
            fail(entity.id, `«${record.match}»: такой особенности у подкласса нет`);
          }
        }
        allowed = keys;
        required = entity.data.features.map((feature) => feature.key ?? feature.nameRu);
        break;
      }
      default:
        allowed = new Set(entity.rules.textOnly);
        break;
    }

    for (const record of records) {
      if (!allowed.has(record.effects.feature)) {
        fail(entity.id, `«${record.effects.feature}»: такой особенности у объекта нет`);
      }
      if (record.effects.grants.length > 0 || record.effects.choices.length > 0) stats.data += 1;
      else stats.text += 1;
    }
    if (options.full) {
      const missing = required.filter((feature) => !byFeature.has(feature));
      if (missing.length > 0) {
        fail(
          entity.id,
          `механика не записана ни данными, ни textReason (Р77): ${missing.join(', ')}`,
        );
      }
    }
    if (records.length > 0) {
      (entity.rules as { effects?: unknown }).effects = records.map((record) => record.effects);
    }
    if (entity.category === 'feat') entity.automation = featAutomation(entity, records);
  }

  if (options.full) {
    for (const id of reviewed.byEntity.keys()) {
      if (!used.has(id)) fail(id, 'data/reviewed/effects: объекта нет в каталоге', 'warning');
    }
  }
  return stats;
}

/**
 * Автоматизация черты по записи `*`: механика данными без остатка — `full`; данными и
 * остаток текстом — `assisted`; только текстом — как схема (`assisted`, если схема
 * что-то даёт, иначе `display_only`: на числа листа черта не влияет).
 */
function featAutomation(
  entity: Extract<CatalogEntity, { category: 'feat' }>,
  records: ReviewedEffects['byEntity'] extends Map<string, infer T> ? T : never,
): CatalogEntity['automation'] {
  const record = records.find((item) => item.effects.feature === '*');
  if (!record) return entity.automation;
  const hasData = record.effects.grants.length > 0 || record.effects.choices.length > 0;
  if (hasData) return record.effects.textReason ? 'assisted' : 'full';
  return entity.automation;
}
