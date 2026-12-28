import type { z } from 'zod';
import type { CatalogRef } from '../model/build.ts';
import type { CatalogEntry, CatalogSnapshot } from '../model/catalog.ts';
import { featureEffectsSchema, type FeatureEffects } from '../model/choice.ts';
import type { Collector } from './collector.ts';

// Доступ к каталогу внутри одного расчёта: поиск объекта, проверка ревизии, редакции
// и источника, разбор `rules` схемой. Каждый использованный объект попадает в
// `references` листа.

export class CatalogAccess {
  private readonly effectsByKey = new Map<string, FeatureEffects>();
  /** Объекты, чьи `rules.effects` уже разобраны. */
  private readonly effectsLoaded = new Set<string>();
  readonly snapshot: CatalogSnapshot;
  private readonly out: Collector;
  /** Включённые книги; `null` — все. */
  private readonly enabledSources: ReadonlySet<string> | null;

  constructor(
    snapshot: CatalogSnapshot,
    out: Collector,
    enabledSources: ReadonlySet<string> | null,
  ) {
    this.snapshot = snapshot;
    this.out = out;
    this.enabledSources = enabledSources;
    for (const effects of snapshot.effects) {
      this.effectsByKey.set(`${effects.entityId}|${effects.feature}`, effects);
    }
  }

  get(id: string): CatalogEntry | undefined {
    return this.snapshot.entries.get(id);
  }

  item(id: string, revision?: number): CatalogEntry | undefined {
    const current = this.get(id);
    if (revision === undefined || current?.revision === revision) return current;
    return this.snapshot.itemHistory?.get(`${id}@${revision}`);
  }
  /** Объект по ссылке сборки: проверка наличия, ревизии, редакции, источника. */
  resolve(ref: CatalogRef, path: string): CatalogEntry | undefined {
    const entry = this.get(ref.id);
    if (!entry) {
      this.out.issue('missing_entity', 'error', `В каталоге нет объекта ${ref.id}`, { path });
      return undefined;
    }
    if (entry.revision !== ref.revision) {
      this.out.issue(
        'revision_mismatch',
        'warning',
        `${entry.nameRu}: в сборке ревизия ${ref.revision}, в каталоге — ${entry.revision}; расчёт по текущей`,
        { path, sourceId: entry.id },
      );
    }
    this.use(entry, path);
    return entry;
  }

  /** Объект, выбранный по ID (вариант выбора, предмет снаряжения). */
  use(entry: CatalogEntry, path: string): void {
    this.out.reference(entry.id, entry.revision);
    if (entry.edition !== '5e_2014') {
      this.out.issue('edition_mix', 'error', `${entry.nameRu}: не редакция 5e 2014`, {
        path,
        sourceId: entry.id,
      });
    }
    if (entry.withdrawn) {
      this.out.issue('withdrawn', 'warning', `${entry.nameRu}: объект снят из каталога`, {
        path,
        sourceId: entry.id,
      });
    }
    if (!this.sourceEnabled(entry)) {
      this.out.issue('source_disabled', 'error', `${entry.nameRu}: источник выключен`, {
        path,
        sourceId: entry.id,
      });
    }
  }

  sourceEnabled(entry: CatalogEntry): boolean {
    if (this.enabledSources === null || entry.sourceIds.length === 0) return true;
    return entry.sourceIds.some((id) => this.enabledSources?.has(id));
  }

  /** `rules` объекта по схеме; ошибка схемы — блокирующая (механика неизвестна). */
  rules<T extends z.ZodTypeAny>(entry: CatalogEntry, schema: T): z.infer<T> | null {
    if (entry.rules === null || entry.rules === undefined) {
      this.out.needsReview(entry.id, entry.nameRu, 'нет механики (rules_json пуст)');
      return null;
    }
    const parsed = schema.safeParse(entry.rules);
    if (!parsed.success) {
      this.out.issue('bad_rules', 'error', `${entry.nameRu}: механика не прошла схему`, {
        sourceId: entry.id,
      });
      return null;
    }
    return parsed.data;
  }

  /**
   * Механика особенности данными: `rules.effects` объекта каталога (часть Б, Р85) или
   * `snapshot.effects` (тесты, ручные дополнения; они важнее записи каталога).
   */
  effects(entityId: string, feature: string): FeatureEffects | undefined {
    this.loadEffects(entityId);
    return this.effectsByKey.get(`${entityId}|${feature}`);
  }

  private loadEffects(entityId: string): void {
    if (this.effectsLoaded.has(entityId)) return;
    this.effectsLoaded.add(entityId);
    const entry = this.get(entityId);
    const list = (entry?.rules as { effects?: unknown } | null | undefined)?.effects;
    if (!entry || list === undefined) return;
    const parsed = featureEffectsSchema.array().safeParse(list);
    if (!parsed.success) {
      this.out.issue(
        'bad_rules',
        'error',
        `${entry.nameRu}: механика особенностей не прошла схему`,
        {
          sourceId: entry.id,
        },
      );
      return;
    }
    for (const effects of parsed.data) {
      const key = `${entityId}|${effects.feature}`;
      if (!this.effectsByKey.has(key)) this.effectsByKey.set(key, effects);
    }
  }
}
