import {
  classRulesSchema,
  subclassRulesSchema,
  type ClassProficiencies,
  type ClassRules,
  type SubclassRules,
} from '@koster/shared';
import type { CatalogEntry } from '../model/catalog.ts';
import { idKey } from '../model/targets.ts';
import type { CatalogAccess } from './catalog-access.ts';
import type { Collector, GrantSource } from './collector.ts';
import { applyFeature } from './features.ts';
import { mixedChoice, toolChoice } from './from-race.ts';

// class-rules/v1 и subclass-rules/v1 → выдачи. Таблица класса — по уровню класса;
// спасброски и полные владения — только у первого класса.

export interface ClassContext {
  entry: CatalogEntry;
  rules: ClassRules;
  subclass: CatalogEntry | null;
  subclassRules: SubclassRules | null;
  classLevel: number;
  classLevels: number[];
  /** Номер строки сборки (`levels[i].level`), где лежат ответы выборов класса. */
  buildLevel: number;
  isFirstClass: boolean;
}

export function loadClass(
  catalog: CatalogAccess,
  entry: CatalogEntry,
  subclass: CatalogEntry | null,
): { rules: ClassRules; subclassRules: SubclassRules | null } | null {
  const rules = catalog.rules(entry, classRulesSchema);
  if (!rules) return null;
  const subclassRules = subclass ? catalog.rules(subclass, subclassRulesSchema) : null;
  return { rules, subclassRules };
}

export function collectClass(out: Collector, catalog: CatalogAccess, ctx: ClassContext): void {
  const { entry, rules, classLevel } = ctx;
  const source: GrantSource = {
    entityId: entry.id,
    type: 'class',
    title: entry.nameRu,
    url: entry.url,
    level: 1,
    classLevels: ctx.classLevels,
  };
  const row = rules.table[classLevel - 1];
  if (!row) return;

  out.grant(source, `hit_dice.d${rules.hitDie}`, 'add', classLevel);
  if (entry.id === 'class:wizard' && classLevel > 1) {
    out.grant(source, 'spells.spellbook.class:wizard', 'add', 2 * (classLevel - 1));
  }

  if (ctx.isFirstClass) {
    for (const ability of rules.savingThrows) {
      out.grant(source, `save.${ability}`, 'proficiency', 1);
    }
    classProficiencies(out, source, rules.proficiencies, ctx.buildLevel);
  } else {
    classProficiencies(out, source, rules.multiclass.proficiencies, ctx.buildLevel);
  }

  // Столбцы таблицы — ресурсы класса («Ярость: 2»).
  for (const [column, value] of Object.entries(row.values)) {
    if (value === null || value === undefined) continue;
    if (column === 'cantripsKnown' || column === 'spellsKnown') continue;
    if (column === 'pactSlots' || column === 'pactSlotLevel') continue;
    out.grant(source, `resource.${camelToSnake(column)}`, 'setBase', value, {
      unlockLevel: classLevel,
    });
  }

  // Магия класса.
  if (rules.spellcasting) {
    grantCasting(out, source, entry.id, rules.spellcasting, row, entry.id, classLevel);
  }

  // Особенности до текущего уровня класса.
  const handled = new Set([rules.spellcasting?.featureKey, rules.subclass.featureKey]);
  for (const feature of entry.features ?? []) {
    const level = feature.levels.find((value) => value <= classLevel);
    if (level === undefined || feature.key === null) continue;
    if (feature.optionalRule) continue; // Р74: опциональные особенности TCE — по выбору (этап 4.2)
    out.grant(
      source,
      `feature.${feature.key}`,
      'grant',
      { name: feature.nameRu, level },
      { unlockLevel: level },
    );
    if (
      ['asi', 'expertise', 'favored-enemy', 'magical-secrets', 'mystic-arcanum'].includes(
        feature.key,
      )
    ) {
      for (const at of feature.levels.filter((n) => n <= classLevel)) {
        applyFeature(
          out,
          catalog,
          { ...source, title: `${entry.nameRu}, уровень ${at}` },
          feature.key,
          at,
          ctx.classLevels[at - 1] ?? ctx.buildLevel,
          true,
          feature.key !== 'asi' && at === level ? feature.key : `${feature.key}-${at}`,
        );
      }
      continue;
    }
    applyFeature(
      out,
      catalog,
      { ...source, title: `${entry.nameRu}: ${feature.nameRu}` },
      feature.key,
      level,
      ctx.classLevels[level - 1] ?? ctx.buildLevel,
      !handled.has(feature.key),
    );
  }
  for (const text of rules.textOnly) {
    if (!catalog.effects(entry.id, text)) out.needsReview(entry.id, text, 'класс: только текстом');
  }

  collectSubclass(out, catalog, ctx);
}

function collectSubclass(out: Collector, catalog: CatalogAccess, ctx: ClassContext): void {
  const { subclass, subclassRules, classLevel } = ctx;
  if (!subclass || !subclassRules) return;
  const source: GrantSource = {
    entityId: subclass.id,
    type: 'subclass',
    title: subclass.nameRu,
    url: subclass.url,
    level: 1,
    classLevels: ctx.classLevels,
  };
  if (subclassRules.subclassOf !== ctx.entry.id) {
    out.issue(
      'subclass_mismatch',
      'error',
      `${subclass.nameRu} — не подкласс ${ctx.entry.nameRu}`,
      {
        sourceId: subclass.id,
      },
    );
    return;
  }
  for (const feature of subclass.features ?? []) {
    const level = feature.levels.find((value) => value <= classLevel);
    if (level === undefined) continue;
    const key = feature.key ?? featureSlug(feature.nameRu);
    out.grant(
      source,
      `feature.${key}`,
      'grant',
      { name: feature.nameRu, level },
      { unlockLevel: level },
    );
    applyFeature(
      out,
      catalog,
      { ...source, title: `${subclass.nameRu}: ${feature.nameRu}` },
      key,
      level,
      ctx.classLevels[level - 1] ?? ctx.buildLevel,
      true,
    );
  }
  // Магия подкласса (мистический рыцарь, мистический ловкач) — своя таблица, список
  // волшебника. Школы и обязательный заговор проверяются в checkSpellLearning.
  const subclassRow = subclassRules.spellTable?.find((value) => value.level === classLevel);
  if (subclassRules.spellcasting && subclassRow) {
    grantCasting(
      out,
      source,
      subclass.id,
      subclassRules.spellcasting,
      subclassRow,
      SUBCLASS_SPELL_LIST,
      classLevel,
    );
  }
  // Заклинания домена и клятвы (уровень класса) — всегда подготовлены. Если списков
  // несколько и запись подкласса объявляет выбор `spell-list` (круг земли: местность),
  // заклинания выдаёт выбранный вариант, а не движок.
  const listChosen = (subclass.features ?? []).some((feature) =>
    catalog
      .effects(subclass.id, feature.key ?? featureSlug(feature.nameRu))
      ?.choices.some((choice) => choice.id === 'spell-list'),
  );
  for (const list of subclassRules.spellLists) {
    if (list.levelKind !== 'class' || listChosen) continue;
    for (const row of list.rows) {
      if (row.level > classLevel) continue;
      for (const spellId of row.spellIds) {
        out.grant(
          source,
          `spell.${idKey(spellId)}`,
          'grant',
          {
            sourceKey: ctx.entry.id,
            mode: 'alwaysPrepared',
          },
          { unlockLevel: row.level },
        );
      }
    }
  }
  for (const text of subclassRules.textOnly) {
    if (!catalog.effects(subclass.id, text))
      out.needsReview(subclass.id, text, 'подкласс: только текстом');
  }
}

function classProficiencies(
  out: Collector,
  source: GrantSource,
  profs: ClassProficiencies,
  buildLevel: number,
): void {
  const id = source.entityId;
  for (const armor of profs.armor) out.grant(source, `armor.${armor}`, 'proficiency', 1);
  for (const category of profs.weapons.categories) {
    out.grant(source, `weapon.${category}`, 'proficiency', 1);
  }
  for (const item of profs.weapons.items)
    out.grant(source, `weapon.${idKey(item)}`, 'proficiency', 1);
  for (const tool of profs.tools.fixed) out.grant(source, `tool.${idKey(tool)}`, 'proficiency', 1);
  profs.tools.choices.forEach((choice, index) => {
    out.choose(source, toolChoice(`${id}#tools.${index}`, choice), buildLevel);
  });
  profs.mixed.forEach((choice, index) => {
    out.choose(source, mixedChoice(`${id}#mixed.${index}`, choice), buildLevel);
  });
  profs.skills.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#skills.${index}`,
        label: 'Навыки класса',
        kind: 'skill',
        count: choice.count,
        options: choice.from,
      },
      buildLevel,
    );
  });
}

function camelToSnake(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/** Ключ особенности подкласса без `key`: по названию, только для цели `feature.…`. */
/** Список заклинаний магии подкласса: у обоих подклассов PHB — список волшебника. */
const SUBCLASS_SPELL_LIST = 'class:wizard';

type CastingRow = { values: Record<string, unknown>; spellSlots?: number[] | null | undefined };

/** Источник магии по строке таблицы: заговоры, известные, ячейки, Магия договора. */
function grantCasting(
  out: Collector,
  source: GrantSource,
  key: string,
  casting: { ability: string; progression: string },
  row: CastingRow,
  classId: string,
  classLevel: number,
): void {
  out.grant(source, `spellcasting.${key}`, 'grant', {
    ability: casting.ability,
    progression: casting.progression,
    maxLevel:
      typeof row.values['pactSlotLevel'] === 'number'
        ? row.values['pactSlotLevel']
        : (row.spellSlots?.filter((n) => n > 0).length ?? 0),
    kind: row.values['spellsKnown'] !== undefined ? 'known' : 'prepared',
    classId,
    classLevel,
  });
  const cantrips = row.values['cantripsKnown'];
  if (typeof cantrips === 'number')
    out.grant(source, `spells.cantrips.${key}`, 'setBase', cantrips);
  const known = row.values['spellsKnown'];
  if (typeof known === 'number') {
    // Тайны магии входят в число известных барду и выбираются отдельно.
    const secrets =
      key === 'class:bard' ? 2 * [10, 14, 18].filter((n) => n <= classLevel).length : 0;
    out.grant(source, `spells.known.${key}`, 'setBase', known - secrets);
  }
  row.spellSlots?.forEach((count, index) => {
    if (count > 0) out.grant(source, `spell_slots.${index + 1}`, 'setBase', count);
  });
  const pactSlots = row.values['pactSlots'];
  const pactLevel = row.values['pactSlotLevel'];
  if (typeof pactSlots === 'number' && typeof pactLevel === 'number') {
    out.grant(source, 'pact_slots', 'setBase', { count: pactSlots, level: pactLevel });
  }
}

function featureSlug(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `sub_${hash.toString(36)}`;
}
