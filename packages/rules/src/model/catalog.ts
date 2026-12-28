import type { Automation, Category, ClassId } from '@koster/shared';
import type { FeatureEffects } from './choice.ts';

// Данные каталога на входе движка: объекты с текущей ревизией и `rules_json` как есть.
// Движок сам проверяет `rules` схемами `*-rules/v1`. Загрузчик из catalog.db — часть В;
// образец отображения строк — `scripts/export-rules-fixture.mjs`.

export interface CatalogFeature {
  key: string | null;
  nameRu: string;
  levels: number[];
  optionalRule: boolean;
}

export interface CatalogEntry {
  id: string;
  revision: number;
  category: Category;
  nameRu: string;
  edition: '5e_2014' | 'unknown';
  automation: Automation;
  withdrawn: boolean;
  /** Коды книг (`ph14`). */
  sourceIds: string[];
  url: string | null;
  /** `rules_json` ревизии; `null` — механики нет. */
  rules: unknown;
  race?: { kind: 'race' | 'variant'; variantOf: string | null; features: string[] };
  /** Особенности класса или подкласса (`data.features`). */
  features?: CatalogFeature[];
  background?: { featureName: string | null; grantsFeats: string[] };
  item?: {
    kind: string;
    category: string | null;
    weightLb: number | null;
    costCp: number | null;
    quantity: number;
    optionalRule: boolean;
    contents: { itemId: string | null; name: string; quantity: number }[];
  };
  spell?: {
    level: number;
    classes: ClassId[];
    optionalClasses: ClassId[];
    /** Подклассы, дающие заклинание (`subclass_spell`). */
    subclassIds: string[];
    ritual: boolean;
    concentration: boolean;
    /** Школа магии (`enchantment`): выбор «заклинание школы» у черт. */
    school?: string;
  };
  /** Язык: `secret` — тайный язык класса, как обычный не выбирается (Р85). */
  language?: { secret: boolean };
  skill?: { ability: string };
}

/**
 * Снимок каталога: объекты по ID (достаточно тех, на которые ссылается сборка, и
 * вариантов выбора) и механика особенностей данными (часть Б, `feature-effects/v1`).
 */
export interface CatalogSnapshot {
  /** Прежние версии купленных вещей, ключ — ID и ревизия. */
  itemHistory?: ReadonlyMap<string, CatalogEntry>;
  entries: ReadonlyMap<string, CatalogEntry>;
  effects: readonly FeatureEffects[];
  /** Официальные книги 2014 — набор источников по умолчанию (Р84). */
  officialSourceIds?: readonly string[];
}
