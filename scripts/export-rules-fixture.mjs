// Выгрузка образца каталога для тестов движка правил (packages/rules).
// Читает catalog.db и пишет packages/rules/src/fixtures/catalog-sample.json в формате
// CatalogEntry движка (packages/rules/src/model/catalog.ts). Это же — образец отображения
// строк catalog.db в CatalogEntry для загрузчика части В.
//
// Запуск: node scripts/export-rules-fixture.mjs [путь к catalog.db]

import { DatabaseSync } from 'node:sqlite';
import process from 'node:process';
import console from 'node:console';
import { writeFileSync } from 'node:fs';

const dbPath = process.argv[2] ?? 'apps/desktop/resources/catalog.db';
const out = 'packages/rules/src/fixtures/catalog-sample.json';
const db = new DatabaseSync(dbPath, { readOnly: true });

const ROOT_IDS = [
  'race:tiefling',
  'race:human',
  'race:variant-human',
  'race:dwarf',
  'race:hill-dwarf',
  'race:mountain-dwarf',
  'race:elf',
  'race:high-elf',
  'race:wood-elf',
  'race:halfling',
  'race:lightfoot-halfling',
  'race:half-elf',
  'race:half-orc',
  'race:dragonborn',
  'race:gnome',
  'race:rock-gnome',
  'race:custom-lineage',
  'subclass:cleric-life',
  'subclass:sorcerer-draconic',
  'subclass:warlock-fiend',
  'background:acolyte',
  'background:sage',
  'background:soldier',
  'background:criminal',
  'background:entertainer',
  'background:folk-hero',
  'background:noble',
  'background:outlander',
  'background:sailor',
  'background:guild-artisan',
  'background:hermit',
  'background:charlatan',
  'background:urchin',
  'feat:alert',
  'feat:tough',
  'feat:skilled',
  'feat:resilient',
];

const ids = new Set(ROOT_IDS);
const add = (sql, ...args) => {
  for (const row of db.prepare(sql).all(...args)) ids.add(row.id);
};
add(
  "select id from content_entities where category in ('class','subclass','skill','language','item')",
);
add('select entity_id as id from spell_index where level <= 1');
add("select to_id as id from content_links where kind = 'feat_spell'");
// Все черты (тесты механики данными, часть Б) и заклинания, которые выдаёт их механика.
add("select id from content_entities where category = 'feat'");
for (const row of db
  .prepare(
    `select r.rules_json from content_entities e join content_revisions r on r.id = e.current_revision_id
      where e.category in ('feat','class','race','subclass') and r.rules_json like '%"effects"%'`,
  )
  .all()) {
  for (const match of row.rules_json.matchAll(/"spell\.spell-([a-z0-9-]+)"/g))
    ids.add(`spell:${match[1]}`);
}

const entityRow = db.prepare(
  `select e.id, e.category, e.name_ru, e.edition, e.automation, e.withdrawn,
          r.revision, r.data_json, r.rules_json
     from content_entities e join content_revisions r on r.id = e.current_revision_id
    where e.id = ?`,
);
const sourcesOf = db.prepare('select source_id, url from entity_sources where entity_id = ?');
const linksFrom = db.prepare('select to_id from content_links where from_id = ? and kind = ?');
const linksTo = db.prepare('select from_id from content_links where to_id = ? and kind = ?');
const skillIndex = db.prepare('select ability_id from skill_index where entity_id = ?');

function toEntry(id) {
  const row = entityRow.get(id);
  if (!row) return null;
  const data = JSON.parse(row.data_json);
  const sources = sourcesOf.all(id);
  const entry = {
    id: row.id,
    revision: row.revision,
    category: row.category,
    nameRu: row.name_ru,
    edition: row.edition,
    automation: row.automation,
    withdrawn: Boolean(row.withdrawn),
    sourceIds: sources.map((s) => s.source_id),
    url: sources[0]?.url ?? null,
    rules: row.rules_json === null ? null : JSON.parse(row.rules_json),
  };
  switch (row.category) {
    case 'race':
      entry.race = {
        kind: data.kind,
        variantOf: data.variantOf,
        features: data.features.map((f) => f.name),
      };
      break;
    case 'class':
    case 'subclass':
      entry.features = data.features.map((f) => ({
        key: f.key,
        nameRu: f.nameRu,
        levels: f.levels,
        optionalRule: f.optionalRule,
      }));
      break;
    case 'background':
      entry.background = {
        featureName: data.feature?.name ?? null,
        grantsFeats: linksFrom.all(id, 'grants_feat').map((l) => l.to_id),
      };
      break;
    case 'item':
      entry.item = {
        kind: data.kind,
        category: data.category,
        weightLb: data.weight.lb,
        costCp: data.cost.cp,
        quantity: data.quantity,
        optionalRule: data.optionalRule,
        contents: data.contents.map((c) => ({
          itemId: c.itemId,
          name: c.name,
          quantity: c.quantity,
        })),
      };
      break;
    case 'spell':
      entry.spell = {
        level: data.level,
        classes: data.classes,
        optionalClasses: data.optionalClasses,
        subclassIds: linksTo.all(id, 'subclass_spell').map((l) => l.from_id),
        ritual: data.ritual,
        concentration: data.concentration,
        school: data.school,
      };
      break;
    case 'language':
      entry.language = { secret: data.kind === 'secret' };
      break;
    case 'skill':
      entry.skill = { ability: skillIndex.get(id).ability_id };
      break;
    default:
      break;
  }
  return entry;
}

const entries = [...ids]
  .sort()
  .map(toEntry)
  .filter((e) => e !== null);
const catalogVersion = db
  .prepare("select value from catalog_info where key = 'catalog_version'")
  .get();
writeFileSync(
  out,
  JSON.stringify({ catalogVersion: catalogVersion?.value ?? null, entries }, null, 1) + '\n',
);
console.log(`${entries.length} объектов → ${out}`);
