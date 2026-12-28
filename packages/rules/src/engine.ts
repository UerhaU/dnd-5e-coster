import type { BackgroundRules, ClassRules } from '@koster/shared';
import { CatalogAccess } from './collect/catalog-access.ts';
import { Collector, type DeclaredChoice, type GrantSource } from './collect/collector.ts';
import { collectBackground } from './collect/from-background.ts';
import { collectClass, loadClass, type ClassContext } from './collect/from-class.ts';
import { collectRace } from './collect/from-race.ts';
import { ABILITY_NAMES, computeAbilities, computePointBuy } from './compute/abilities.ts';
import { GrantIndex, type ConditionState } from './compute/aggregate.ts';
import { checkAdvancement } from './compute/advancement.ts';
import { computeAttacks } from './compute/attacks.ts';
import {
  computeArmorClass,
  computeHitDice,
  computeHitPoints,
  computeInitiative,
  computeSenses,
  computeSpeeds,
  type ClassLevelInfo,
} from './compute/combat.ts';
import { chooseEquipped } from './compute/equip.ts';
import {
  buildInventory,
  computeWeight,
  declareEquipmentItems,
  declareEquipmentOptions,
} from './compute/equipment.ts';
import {
  computePassive,
  computeProficiencyBonus,
  computeSavingThrows,
  computeSkills,
} from './compute/proficiency.ts';
import {
  checkSpellLearning,
  collectSheetSpells,
  computeSpellcasting,
  declarePrepared,
  planSpells,
  preparedLimit,
} from './compute/spells.ts';
import {
  checkExpertise,
  declareDuplicateReplacements,
  listFeatures,
  listProficiencies,
  listResources,
  listTraits,
  spellSlots,
} from './compute/lists.ts';
import type { CharacterBuild } from './model/build.ts';
import type { CatalogEntry, CatalogSnapshot } from './model/catalog.ts';
import type { CharacterSheet, EngineResult } from './model/sheet.ts';
import { resolveChoices, type ResolvedChoices } from './resolve/choices.ts';
import { validateBuild } from './validate.ts';

// Движок правил: сборка + каталог → лист с разбором и список ошибок. Чистая функция:
// без базы, сети и времени; одинаковый вход — одинаковый результат (раздел 4.3 ТЗ).
// Каждый расчёт — с нуля (раздел 5): смена расы или класса не оставляет старых выдач.

export function computeCharacter(build: CharacterBuild, snapshot: CatalogSnapshot): EngineResult {
  const out = new Collector();
  const enabled = build.sources ?? snapshot.officialSourceIds ?? null;
  const catalog = new CatalogAccess(snapshot, out, enabled ? new Set(enabled) : null);
  // Черновик без класса (конструктор, часть Г2) — тоже персонаж 1-го уровня: выдачи
  // расы и предыстории 1-го уровня применяются, а `class_required` остаётся ошибкой.
  const level = Math.max(1, build.levels.length);

  // 1. Источники: раса, предыстория, классы.
  const race = build.race ? catalog.resolve(build.race, 'race') : undefined;
  const subrace = build.subrace ? catalog.resolve(build.subrace, 'subrace') : undefined;
  if (race) {
    if (subrace && subrace.race?.variantOf !== race.id) {
      out.issue(
        'subrace_mismatch',
        'error',
        `${subrace.nameRu} — не разновидность расы ${race.nameRu}`,
        { path: 'subrace' },
      );
    }
    checkSubraceRequired(out, catalog, race, subrace ?? null);
    collectRace(
      out,
      catalog,
      race,
      subrace && subrace.race?.variantOf === race.id ? subrace : null,
    );
  }
  const backgroundEntry = build.background
    ? catalog.resolve(build.background, 'background')
    : undefined;
  const backgroundRules = backgroundEntry ? collectBackground(out, catalog, backgroundEntry) : null;

  const classes = collectClasses(out, catalog, build);
  const first = classes[0] ?? null;
  if (first)
    out.grant(
      { ...classSource(first.entry), title: `Уровень персонажа ${level}` },
      'proficiency_bonus',
      'setBase',
      2 + Math.floor((level - 1) / 4),
    );
  if (first && build.equipment.mode === 'standard') {
    declareEquipmentOptions(out, classSource(first.entry), first.rules, 1);
  }

  // 2. Выборы источников и снаряжения.
  const state: ResolvedChoices = { answers: new Map(), cursor: 0 };
  resolveChoices(out, catalog, build, state);
  if (first && build.equipment.mode === 'standard') {
    declareEquipmentItems(out, classSource(first.entry), first.rules, state.answers, 1);
    resolveChoices(out, catalog, build, state);
  }

  // 3. Заклинания: число зависит от выдач, подготовленные — от характеристик.
  const noArmor: ConditionState = { armor: 'none', shield: false };
  let index = new GrantIndex(out.grants, level);
  const subclassOf = (classId: string) =>
    classes.find((c) => c.entry.id === classId)?.subclass ?? null;
  const plans = planSpells(
    out,
    catalog,
    build,
    index,
    noArmor,
    subclassOf,
    (id) => classes.find((c) => c.entry.id === id || c.subclass?.id === id)?.buildLevel ?? 1,
  );
  resolveChoices(out, catalog, build, state);
  checkSpellLearning(out, catalog, plans, state.answers);
  // Условия проверяются до получения нового класса, без бонусов будущих уровней.
  for (const [i, next] of classes.entries()) {
    if (i === 0) continue;
    const before = computeAbilities(
      build,
      new GrantIndex(out.grants, next.buildLevel - 1),
      noArmor,
    );
    for (const cls of classes.slice(0, i + 1)) {
      for (const group of cls.rules.multiclass.requirements) {
        if (group.some((req) => before[req.ability].score.total >= req.min)) continue;
        const needs = group.map((req) => `${ABILITY_NAMES[req.ability]} ${req.min}`).join(' или ');
        out.issue(
          'multiclass_requirement',
          'error',
          `Уровень ${next.buildLevel}. Для мультикласса «${cls.entry.nameRu}» требуется ${needs}`,
          { path: `levels.${next.buildLevel - 1}.class` },
        );
      }
    }
  }
  const preAbilities = computeAbilities(build, index, noArmor);
  for (const plan of plans) {
    // Например, доменное заклинание жреца можно независимо записать и подготовить как волшебник.
    const always = new Set(
      index
        .withPrefix('spell.')
        .filter(([, grants]) =>
          grants.some((g) => {
            const value = g.value as { mode?: string; sourceKey?: string };
            return value.mode === 'alwaysPrepared' && value.sourceKey === plan.key;
          }),
        )
        .map(([target]) => target.slice(6).replace('-', ':')),
    );
    declarePrepared(
      out,
      plan,
      preparedLimit(plan, index, noArmor, preAbilities),
      state.answers,
      always,
    );
  }
  resolveChoices(out, catalog, build, state);

  // 4. Повторные владения: игрок выбирает другое (раздел 9).
  index = new GrantIndex(out.grants, level);
  declareDuplicateReplacements(out, index, first ? classSource(first.entry) : null);
  resolveChoices(out, catalog, build, state);
  index = new GrantIndex(out.grants, level);
  checkExpertise(out, index, state.answers);
  checkAdvancement(out, build, catalog, state.answers);

  // 5. Инвентарь и экипировка, затем все числа с учётом надетого.
  const abilities0 = computeAbilities(build, index, noArmor);
  const { inventory, coins } = buildInventory({
    build,
    catalog,
    out,
    answers: state.answers,
    firstClass: first ? { entry: first.entry, rules: first.rules } : null,
    background:
      backgroundEntry && backgroundRules
        ? { entry: backgroundEntry, rules: backgroundRules as BackgroundRules }
        : null,
  });
  const equipped = chooseEquipped({ build, catalog, out, index, inventory, abilities: abilities0 });
  const cond: ConditionState = {
    armor: equipped.armor ? equipped.armor.rules.category : 'none',
    shield: equipped.shield !== null,
    dualMelee: equipped.dualMelee,
    twoWeaponStyle: [...state.answers].some(
      ([key, values]) =>
        (key.endsWith('fighting-style.style') || key.startsWith('feat:fighting-initiate#')) &&
        values.includes('two_weapon'),
    ),
  };

  const abilities = computeAbilities(build, index, cond);
  const proficiencyBonus = computeProficiencyBonus(index, cond);
  const pb = proficiencyBonus.total;
  const skills = computeSkills(index, cond, abilities, pb);
  const sizeGrant = index.of('size').at(-1);
  const size = typeof sizeGrant?.value === 'string' ? sizeGrant.value : null;
  const spellList = collectSheetSpells(catalog, index, state.answers, plans, level);
  const traits = listTraits(index);

  const sheet: CharacterSheet = {
    name: build.name,
    playerName: build.playerName,
    alignment: build.alignment,
    level,
    raceId: race?.id ?? null,
    subraceId: subrace?.id ?? null,
    backgroundId: backgroundEntry?.id ?? null,
    classes: classes.map((c) => ({
      classId: c.entry.id,
      subclassId: c.subclass?.id ?? null,
      level: c.classLevel,
    })),
    proficiencyBonus,
    pointBuy: computePointBuy(build, out),
    abilities,
    savingThrows: computeSavingThrows(index, cond, abilities, pb),
    skills,
    passivePerception: computePassive('perception', index, cond, skills),
    hitPoints: {
      max: computeHitPoints(hitPointLevels(build, classes), index, cond, abilities),
      current: 0,
      temporary: 0,
    },
    hitDice: computeHitDice(index),
    initiative: computeInitiative(index, cond, abilities, pb),
    speed: computeSpeeds(index, cond, equipped.armor, abilities.str.score.total),
    armorClass: computeArmorClass({
      index,
      state: cond,
      abilities,
      armor: equipped.armor,
      shield: equipped.shield,
    }),
    size,
    creatureType: (index.of('creature_type').at(-1)?.value as string | undefined) ?? null,
    senses: computeSenses(index, cond),
    ...traits,
    proficiencies: listProficiencies(index, catalog),
    features: listFeatures(index),
    resources: listResources(index),
    inventory,
    coins,
    weight: computeWeight(
      inventory,
      coins,
      abilities.str.score.total,
      size,
      index.of('carry.size_steps').reduce((s, g) => s + Number(g.value), 0),
    ),
    attacks: computeAttacks(inventory, catalog, index, cond, abilities, pb),
    spellcasting: computeSpellcasting(plans, index, cond, abilities, pb, spellList.innate),
    ...spellSlots(index, cond),
    spells: spellList.spells,
    choices: out.choices.map((declared) => ({
      ...publicChoice(declared),
      answered: state.answers.get(declared.id) ?? [],
    })),
    review: out.review,
    references: [...out.references.entries()]
      .map(([id, revision]) => ({ id, revision }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
  sheet.hitPoints.current = sheet.hitPoints.max.total;

  validateBuild(out, build, sheet, {
    hasRace: race !== undefined,
    hasBackground: backgroundEntry !== undefined,
    classCount: classes.length,
    armorProficient: equipped.armorProficient,
  });
  const issues = out.issues;
  return { sheet, issues, canFinalize: !issues.some((issue) => issue.severity === 'error') };
}

interface CollectedClass extends ClassContext {
  rules: ClassRules;
}

function classSource(entry: CatalogEntry): GrantSource {
  return { entityId: entry.id, type: 'class', title: entry.nameRu, url: entry.url, level: 1 };
}

function collectClasses(
  out: Collector,
  catalog: CatalogAccess,
  build: CharacterBuild,
): CollectedClass[] {
  const result: CollectedClass[] = [];
  build.levels.forEach((row, i) => {
    if (row.level !== i + 1) {
      out.issue('level_order', 'error', `Строка ${i + 1} сборки: уровень ${row.level}`, {
        path: `levels.${i}`,
      });
    }
  });
  const ids = [...new Set(build.levels.map((row) => row.class.id))];
  if (build.levels.length > 20)
    out.issue('level_limit', 'error', 'Максимальный уровень — 20', { path: 'levels' });
  for (const id of ids) {
    const rows = build.levels.filter((row) => row.class.id === id);
    const firstRow = rows[0];
    if (!firstRow) continue;
    const entry = catalog.resolve(firstRow.class, `levels.${firstRow.level - 1}.class`);
    if (!entry) continue;
    const subRef = rows.map((row) => row.subclass).find((ref) => ref !== null) ?? null;
    const subclass = subRef ? (catalog.resolve(subRef, 'subclass') ?? null) : null;
    const loaded = loadClass(catalog, entry, subclass);
    if (!loaded) continue;
    const classLevel = rows.length;
    for (const row of rows) {
      const path = `levels.${row.level - 1}`;
      if (
        row.class.revision !== firstRow.class.revision ||
        (row.subclass &&
          (row.subclass.id !== subRef?.id || row.subclass.revision !== subRef.revision))
      ) {
        out.issue(
          'level_conflict',
          'error',
          'Класс и подкласс должны совпадать на всех уровнях одного класса',
          { path },
        );
      }
      const hp = row.hitPoints;
      if (
        (row.level === 1) !== (hp.method === 'max') ||
        (hp.method === 'roll' && (hp.roll < 1 || hp.roll > loaded.rules.hitDie))
      ) {
        out.issue(
          'level_hp',
          'error',
          `Проверьте хиты на уровне ${row.level} (к${loaded.rules.hitDie})`,
          { path },
        );
      }
    }
    if (subRef && classLevel < loaded.rules.subclass.level) {
      out.issue(
        'subclass_early',
        'error',
        `Подкласс доступен с уровня ${loaded.rules.subclass.level} класса ${entry.nameRu}`,
        { path: `levels.${firstRow.level - 1}.subclass` },
      );
    }
    if (classLevel >= loaded.rules.subclass.level && !subclass) {
      out.issue('subclass_required', 'error', `Нужно выбрать: ${loaded.rules.subclass.nameRu}`, {
        path: `levels.${firstRow.level - 1}.subclass`,
      });
    }
    const ctx: CollectedClass = {
      entry,
      rules: loaded.rules,
      subclass: classLevel >= loaded.rules.subclass.level ? subclass : null,
      subclassRules: classLevel >= loaded.rules.subclass.level ? loaded.subclassRules : null,
      classLevel,
      classLevels: rows.map((row) => row.level),
      buildLevel: firstRow.level,
      isFirstClass: result.length === 0,
    };
    collectClass(out, catalog, ctx);
    result.push(ctx);
  }
  return result;
}

function hitPointLevels(build: CharacterBuild, classes: CollectedClass[]): ClassLevelInfo[] {
  return build.levels.flatMap((row) => {
    const cls = classes.find((c) => c.entry.id === row.class.id);
    if (!cls) return [];
    return [
      {
        classId: cls.entry.id,
        title: cls.entry.nameRu,
        hitDie: cls.rules.hitDie,
        firstLevelHp: cls.rules.hitPointsFirstLevel,
        averageHp: cls.rules.hitPointsPerLevel,
        hitPoints: row.hitPoints,
      },
    ];
  });
}

/**
 * Обязательна ли разновидность: у расы есть включённая разновидность, которая добавляет
 * увеличение характеристик к расовому (`variantMode: add`, Р85).
 */
function checkSubraceRequired(
  out: Collector,
  catalog: CatalogAccess,
  race: CatalogEntry,
  subrace: CatalogEntry | null,
): void {
  if (subrace) return;
  const required = [...catalog.snapshot.entries.values()].some(
    (entry) =>
      entry.race?.variantOf === race.id &&
      catalog.sourceEnabled(entry) &&
      (entry.rules as { variantMode?: string } | null)?.variantMode !== 'replace',
  );
  if (required) {
    out.issue('subrace_required', 'error', `${race.nameRu}: нужно выбрать разновидность`, {
      path: 'subrace',
    });
  }
}

/** Выбор для листа: без служебных полей сборщика. */
function publicChoice(declared: DeclaredChoice): Omit<DeclaredChoice, 'source'> {
  const copy: Partial<DeclaredChoice> = { ...declared };
  delete copy.source;
  return copy as Omit<DeclaredChoice, 'source'>;
}
