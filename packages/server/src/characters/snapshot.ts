import type { CatalogConnection } from '@koster/db';
import type { CatalogEntry, CatalogSnapshot } from '@koster/rules';
import { loadFeatureEffects } from './effects';

// Снимок каталога для движка правил: все объекты с текущей ревизией. Отображение
// строк catalog.db в CatalogEntry — как в scripts/export-rules-fixture.mjs.
// Каталог целиком (~1,7 тыс. объектов): движку нужны варианты выборов — например,
// весь список заклинаний класса для подготовленных у жреца и друида.
// Каталог не меняется, пока программа работает (Р21), поэтому снимок собирается один раз.

interface EntityRow {
  id: string;
  category: CatalogEntry['category'];
  name_ru: string;
  edition: CatalogEntry['edition'];
  automation: CatalogEntry['automation'];
  withdrawn: number;
  revision: number;
  data_json: string;
  rules_json: string | null;
}

type SpellData = NonNullable<CatalogEntry['spell']>;

/** Нужные движку поля `data_json` (остальное — тексты карточек). */
interface EntityData {
  kind?: string;
  variantOf?: string | null;
  features?: {
    name: string;
    key: string | null;
    nameRu: string;
    levels: number[];
    optionalRule: boolean;
  }[];
  feature?: { name: string } | null;
  category?: string | null;
  weight?: { lb: number | null };
  cost?: { cp: number | null };
  quantity?: number;
  optionalRule?: boolean;
  contents?: { itemId: string | null; name: string; quantity: number }[];
  level?: number;
  classes?: SpellData['classes'];
  optionalClasses?: SpellData['optionalClasses'];
  ritual?: boolean;
  concentration?: boolean;
  school?: string;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

function toEntry(
  row: EntityRow,
  sources: { source_id: string; url: string | null }[],
  extra: {
    feats: string[];
    subclasses: string[];
    skillAbility: string | undefined;
    languageKind: string | null | undefined;
  },
): CatalogEntry {
  const data = JSON.parse(row.data_json) as EntityData;
  const entry: CatalogEntry = {
    id: row.id,
    revision: row.revision,
    category: row.category,
    nameRu: row.name_ru,
    edition: row.edition,
    automation: row.automation,
    withdrawn: Boolean(row.withdrawn),
    sourceIds: sources.map((s) => s.source_id),
    url: sources[0]?.url ?? null,
    rules: row.rules_json === null ? null : (JSON.parse(row.rules_json) as unknown),
  };
  switch (row.category) {
    case 'race':
      entry.race = {
        kind: data.kind === 'variant' ? 'variant' : 'race',
        variantOf: data.variantOf ?? null,
        features: (data.features ?? []).map((f) => f.name),
      };
      break;
    case 'class':
    case 'subclass':
      entry.features = (data.features ?? []).map((f) => ({
        key: f.key,
        nameRu: f.nameRu,
        levels: f.levels,
        optionalRule: f.optionalRule,
      }));
      break;
    case 'background':
      entry.background = { featureName: data.feature?.name ?? null, grantsFeats: extra.feats };
      break;
    case 'item':
      entry.item = {
        kind: data.kind ?? '',
        category: data.category ?? null,
        weightLb: data.weight?.lb ?? null,
        costCp: data.cost?.cp ?? null,
        quantity: data.quantity ?? 1,
        optionalRule: data.optionalRule ?? false,
        contents: (data.contents ?? []).map((c) => ({
          itemId: c.itemId,
          name: c.name,
          quantity: c.quantity,
        })),
      };
      break;
    case 'spell':
      entry.spell = {
        level: data.level ?? 0,
        classes: data.classes ?? [],
        optionalClasses: data.optionalClasses ?? [],
        subclassIds: extra.subclasses,
        ritual: data.ritual ?? false,
        concentration: data.concentration ?? false,
        ...(data.school ? { school: data.school } : {}),
      };
      break;
    case 'language':
      entry.language = { secret: extra.languageKind === 'secret' };
      break;
    case 'skill':
      if (extra.skillAbility) entry.skill = { ability: extra.skillAbility };
      break;
    default:
      break;
  }
  return entry;
}

export function buildCatalogSnapshot(catalog: CatalogConnection): CatalogSnapshot {
  const { sqlite } = catalog;
  const rows = sqlite
    .prepare(
      `select e.id, e.category, e.name_ru, e.edition, e.automation, e.withdrawn,
              r.revision, r.data_json, r.rules_json
         from content_entities e join content_revisions r on r.id = e.current_revision_id
        order by e.id`,
    )
    .all() as EntityRow[];
  const sources = groupBy(
    sqlite.prepare('select entity_id, source_id, url from entity_sources order by rowid').all() as {
      entity_id: string;
      source_id: string;
      url: string | null;
    }[],
    (s) => s.entity_id,
  );
  const links = sqlite
    .prepare(
      `select from_id, to_id, kind from content_links
        where kind in ('grants_feat', 'subclass_spell') order by from_id, to_id`,
    )
    .all() as { from_id: string; to_id: string; kind: string }[];
  const featsOf = groupBy(
    links.filter((l) => l.kind === 'grants_feat'),
    (l) => l.from_id,
  );
  const subclassesOf = groupBy(
    links.filter((l) => l.kind === 'subclass_spell'),
    (l) => l.to_id,
  );
  const skillRows = sqlite.prepare('select entity_id, ability_id from skill_index').all() as {
    entity_id: string;
    ability_id: string;
  }[];
  const skillAbility = new Map(skillRows.map((s) => [s.entity_id, s.ability_id]));
  const languageRows = sqlite.prepare('select entity_id, kind from language_index').all() as {
    entity_id: string;
    kind: string | null;
  }[];
  const languageKind = new Map(languageRows.map((l) => [l.entity_id, l.kind]));

  const entries = new Map<string, CatalogEntry>();
  for (const row of rows) {
    entries.set(
      row.id,
      toEntry(row, sources.get(row.id) ?? [], {
        feats: (featsOf.get(row.id) ?? []).map((l) => l.to_id),
        subclasses: (subclassesOf.get(row.id) ?? []).map((l) => l.from_id),
        skillAbility: skillAbility.get(row.id),
        languageKind: languageKind.get(row.id),
      }),
    );
  }

  const itemHistory = new Map<string, CatalogEntry>();
  const previous = sqlite
    .prepare(
      `select e.id,e.category,e.name_ru,e.edition,e.automation,e.withdrawn,
 r.revision,r.data_json,r.rules_json from content_entities e join content_revisions r on r.entity_id=e.id
 where e.category='item' and r.id<>e.current_revision_id`,
    )
    .all() as EntityRow[];
  for (const row of previous) {
    itemHistory.set(
      `${row.id}@${row.revision}`,
      toEntry(row, sources.get(row.id) ?? [], {
        feats: [],
        subclasses: [],
        skillAbility: undefined,
        languageKind: undefined,
      }),
    );
  }
  // Р84: персонаж вне кампании — все официальные книги 2014.
  const official = sqlite
    .prepare("select id from sources where edition = '5e_2014' order by id")
    .all() as { id: string }[];

  return {
    entries,
    itemHistory,
    effects: loadFeatureEffects(catalog),
    officialSourceIds: official.map((s) => s.id),
  };
}

const cache = new WeakMap<CatalogConnection, CatalogSnapshot>();

/** Снимок каталога этого соединения: собирается при первом обращении. */
export function catalogSnapshot(catalog: CatalogConnection): CatalogSnapshot {
  let snapshot = cache.get(catalog);
  if (!snapshot) {
    snapshot = buildCatalogSnapshot(catalog);
    cache.set(catalog, snapshot);
  }
  return snapshot;
}

/** Есть ли в каталоге эта ревизия объекта (текущая или прежняя, Р21). */
export function revisionExists(catalog: CatalogConnection, id: string, revision: number): boolean {
  const row: unknown = catalog.sqlite
    .prepare('select 1 from content_revisions where entity_id = ? and revision = ?')
    .get(id, revision);
  return row !== undefined;
}
