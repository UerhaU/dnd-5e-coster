// Выборка этапа 3.5: docs/v2/handoff/stage-03-5-sample.md из собранного catalog.db.
//
//   node packages/importer/src/cli/make-scaling-sample.ts
//
// Только числа и подписи из rules_json, без текстов сайта (Р47). Числа для отчёта — в консоль.

import fs from 'node:fs';
import path from 'node:path';
import { openCatalogReadOnly, readCatalogInfo, readEntity, catalogSchema } from '@koster/db';
import {
  formatScalingEntry,
  formatScalingValue,
  scalingEntryTitle,
  type SpellData,
  type SpellRules,
  type SpellScalingEntry,
} from '@koster/shared';
import { DEFAULT_PATHS, REPO_ROOT } from '../paths.ts';

/** 40 заклинаний на сложные случаи: slug → что проверить. */
const SAMPLE: Record<string, string> = {
  fireball: 'простой случай: кость за уровень',
  'chromatic-orb': 'варианты типа урона, одна база',
  'flame-blade': 'шаг в два уровня ячейки',
  'spiritual-weapon': 'шаг в два уровня; начало на сайте не сходится с шагом',
  'spirit-shroud': 'шаг в два уровня; начало на сайте не сходится с шагом',
  'hail-of-thorns': 'предел роста 6к10',
  disintegrate: 'база с числом: 10к6 + 40',
  heal: 'лечение числом',
  'cure-wounds': 'лечение с модификатором',
  'false-life': 'число к формуле с костью',
  'armor-of-agathys': 'два значения одной прибавкой',
  'chaos-bolt': 'база из двух разных костей',
  enervation: 'две базы (успех и провал), см. вопрос в отчёте',
  'ice-storm': 'две кости, растёт одна',
  'flame-strike': 'растёт один вид урона на выбор',
  'bigbys-hand': 'варианты с разной базой и модификатором',
  'wall-of-ice': 'два броска с разной прибавкой',
  'melfs-acid-arrow': 'два броска одной прибавкой',
  'glyph-of-warding': 'варианты: урон и уровень заклинания',
  bless: 'цели: база 3',
  etherealness: 'цели: три за уровень, таблицей',
  'air-bubble': 'числа словами: два за уровень',
  'magic-missile': 'снаряды',
  'chain-lightning': 'дополнительные разряды',
  'animate-objects': 'существа: база 10',
  'conjure-animals': 'кратный рост по четырём вариантам',
  'summon-lesser-demons': 'кратный рост по вариантам броска',
  'create-undead': 'таблица по вариантам, база 0',
  hex: 'длительность таблицей',
  'bestow-curse': 'длительность таблицей, концентрация снимается',
  'mass-suggestion': 'год и один день',
  'immovable-object': 'три значения таблицами',
  'vortex-warp': 'дальность',
  'fog-cloud': 'область: радиус',
  'create-or-destroy-water': 'вода и ребро куба',
  counterspell: 'порог равен уровню ячейки',
  'eldritch-blast': 'заговор: лучи',
  'toll-the-dead': 'заговор: две кости',
  'booming-blade': 'заговор: два броска, база 0',
  'green-flame-blade': 'заговор: модификатор сохраняется',
};

interface Spell {
  slug: string;
  nameRu: string;
  level: number;
  rules: SpellRules;
}

const catalog = openCatalogReadOnly(DEFAULT_PATHS.catalog);
const info = readCatalogInfo(catalog);
const ids = catalog.db
  .select({
    id: catalogSchema.contentEntities.id,
    category: catalogSchema.contentEntities.category,
  })
  .from(catalogSchema.contentEntities)
  .all()
  .filter((row) => row.category === 'spell')
  .map((row) => row.id)
  .sort();

const spells: Spell[] = [];
for (const id of ids) {
  const entity = readEntity(catalog, id);
  const rules = entity?.rules as SpellRules | null | undefined;
  if (entity && rules?.scaling) {
    spells.push({
      slug: id.replace(/^spell:/, ''),
      nameRu: entity.nameRu,
      level: (entity.data as SpellData).level,
      rules,
    });
  }
}
catalog.close();

const baseText = (entry: SpellScalingEntry) =>
  `${scalingEntryTitle(entry)}: ${formatScalingValue(entry.base)}`;
const cell = (text: string) => text.replaceAll('|', '\\|');

function row(spell: Spell, note: string): string {
  const { scaling } = spell.rules;
  const entries = scaling?.entries ?? [];
  const bases = entries.map(baseText).join('<br>') || '—';
  const growth = entries.map(formatScalingEntry).join('<br>') || '—';
  const origin = scaling?.origin === 'parser' ? 'разбор' : 'вручную';
  return `| ${spell.nameRu} (\`${spell.slug}\`) | ${spell.level} | ${origin} | ${cell(bases)} | ${cell(growth)} | ${note} |`;
}

const bySlug = new Map(spells.map((spell) => [spell.slug, spell]));
const sampleRows = Object.entries(SAMPLE).map(([slug, note]) => {
  const spell = bySlug.get(slug);
  if (!spell) {
    throw new Error(`Нет роста у ${slug}`);
  }
  return row(spell, note);
});
const textOnly = spells.filter((spell) => spell.rules.scaling?.textOnly);

const lines = [
  '# Выборка этапа 3.5 — рост заклинаний',
  '',
  `Каталог v${info['catalog_version']}. Собрано скриптом \`packages/importer/src/cli/make-scaling-sample.ts\` из \`catalog.db\`. Текстов сайта нет (Р47).`,
  '',
  'Как проверять: открыть заклинание в программе или на DnD.su и сравнить базу и значения с текстом. Значения показаны как в строке карточки; «мод.» — модификатор базовой характеристики.',
  '',
  `## ${sampleRows.length} заклинаний на сложные случаи`,
  '',
  '| Заклинание | Ур. | Откуда | База | Рост | Что проверить |',
  '| --- | --- | --- | --- | --- | --- |',
  ...sampleRows,
  '',
  `## Только текст: ${textOnly.length}`,
  '',
  '| Заклинание | Ур. | Причина |',
  '| --- | --- | --- |',
  ...textOnly.map(
    (spell) =>
      `| ${spell.nameRu} (\`${spell.slug}\`) | ${spell.level} | ${spell.rules.scaling?.textOnly?.reason} |`,
  ),
  '',
];
fs.writeFileSync(
  path.join(REPO_ROOT, 'docs', 'v2', 'handoff', 'stage-03-5-sample.md'),
  lines.join('\n'),
);

const count = (pick: (spell: Spell) => boolean) => spells.filter(pick).length;
const cantrips = spells.filter((spell) => spell.level === 0);
console.log({
  withScaling: spells.length,
  parser: count((spell) => spell.rules.scaling?.origin === 'parser'),
  manual: count((spell) => spell.rules.scaling?.origin === 'manual'),
  textOnly: textOnly.length,
  cantrips: cantrips.length,
  verifiedWithScaling: count((spell) => spell.rules.effects.length > 0),
  scalingOnly: count((spell) => spell.rules.effects.length === 0),
});
