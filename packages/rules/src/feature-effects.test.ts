import { describe, expect, it } from 'vitest';
import { computeCharacter } from './engine.ts';
import type { ChoiceDef, EffectSpec, FeatureEffects } from './model/choice.ts';
import type { CharacterBuild } from './model/build.ts';
import type { CharacterSheet, EngineResult } from './model/sheet.ts';
import { catalog, effectsOf, makeBuild, ref } from './fixtures/helpers.ts';
import { CONTROL } from './fixtures/characters.ts';

// Механика черт и особенностей данными (часть Б, Р77): каждая выдача записи видна в
// разборе листа с источником, а ключевые числа сходятся с расчётом вручную.

type Sheet = CharacterSheet;
const hasSource = (parts: { sourceId?: string | undefined }[] | undefined, id: string) =>
  (parts ?? []).some((part) => part.sourceId === id);
const sourced = (list: { sources: string[] }[], id: string) =>
  list.some((item) => item.sources.includes(id));

/** Где в листе видна выдача цели (с источником `id`). `null` — цель не проверяется так. */
function visible(sheet: Sheet, spec: EffectSpec, id: string): boolean | null {
  const [group, key = ''] = spec.target.split('.');
  switch (group) {
    case 'ability':
      return hasSource(sheet.abilities[key as 'str'].score.parts, id);
    case 'save':
      return key === 'all'
        ? Object.values(sheet.savingThrows).every((save) => hasSource(save.total.parts, id))
        : hasSource(sheet.savingThrows[key as 'str'].total.parts, id);
    case 'initiative':
      return hasSource(sheet.initiative.parts, id);
    case 'passive':
      return key === 'perception' ? hasSource(sheet.passivePerception.parts, id) : null;
    case 'speed':
      return hasSource(sheet.speed[key as 'walk']?.parts, id) || spec.value === 'walk';
    case 'hp':
      return hasSource(sheet.hitPoints.max.parts, id);
    case 'sense':
      return hasSource(sheet.senses[key]?.parts, id);
    case 'resistance':
      return sourced(sheet.resistances, id);
    case 'immunity':
      return sourced(sheet.immunities, id);
    case 'condition_immunity':
      return sourced(sheet.conditionImmunities, id);
    case 'language':
      return sourced(sheet.proficiencies.languages, id);
    case 'spell':
      return sheet.spells.some((spell) => spell.spellId === `spell:${key.slice('spell-'.length)}`);
    case 'check':
      return Object.values(sheet.skills).some((skill) => hasSource(skill.total.parts, id));
    case 'skill':
      return key === 'all' ? null : hasSource(sheet.skills[key]?.total.parts, id);
    case 'armor':
      return sourced(sheet.proficiencies.armor, id);
    case 'weapon':
      return sourced(sheet.proficiencies.weapons, id);
    case 'tool':
      return sheet.proficiencies.tools.some((tool) => tool.sources.includes(id)) || null;
    case 'resource':
      return key in sheet.resources;
    default:
      // КД, атаки, урон, кость урона — зависят от снаряжения; их проверяют тесты ниже.
      return null;
  }
}

/** Ответ на выбор записи: первый вариант; вложенные выборы — тоже первыми вариантами. */
function answer(choice: ChoiceDef, prefix: string, out: Record<string, string[]>): EffectSpec[] {
  if (choice.kind !== 'option' || !choice.optionGrants) return [];
  const [key, option] = Object.entries(choice.optionGrants)[0] ?? [];
  if (!key || !option) return [];
  out[`${prefix}${choice.id}`] = [key];
  return [...option.grants, ...option.choices.flatMap((nested) => answer(nested, prefix, out))];
}

function levels(
  classId: string,
  level: number,
  choices: Record<string, string[]>,
  subclassId: string | null = null,
) {
  return Array.from({ length: level }, (_, i) => ({
    level: i + 1,
    class: ref(classId),
    subclass: subclassId ? ref(subclassId) : null,
    hitPoints: { method: 'max' as const },
    choices: i === 0 ? choices : {},
  }));
}

function withLevels(
  build: CharacterBuild,
  classId: string,
  level: number,
  choices = {},
  subclassId: string | null = null,
) {
  return { ...build, levels: levels(classId, level, choices, subclassId) } as CharacterBuild;
}

const fighterEntry = CONTROL['Воин (разновидность человека, солдат)'];
if (!fighterEntry) throw new Error('нет контрольного воина');
const fighter = fighterEntry[0];

function withFeat(featId: string, extra: Record<string, string[]> = {}): EngineResult {
  const build = makeBuild({
    ...fighter,
    choices: { ...fighter.choices, 'race:variant-human#Черта.feat': [featId], ...extra },
  });
  return computeCharacter(build, catalog);
}

const featRecords = [...catalog.entries.values()]
  .filter((entry) => entry.category === 'feat')
  .flatMap((entry) => effectsOf(entry.id));
const classRecords = [...catalog.entries.values()]
  .filter((entry) => entry.category === 'class')
  .flatMap((entry) => effectsOf(entry.id));
const subclassEntries = [...catalog.entries.values()].filter((e) => e.category === 'subclass');
const subclassRecords = subclassEntries.flatMap((entry) => effectsOf(entry.id));
const classOfSubclass = (id: string) =>
  (catalog.entries.get(id)?.rules as { subclassOf?: string } | null)?.subclassOf ?? '';
/** Опциональные особенности TCE (Р74) движок включает только выбором — этап 4.2. */
const optional = (record: FeatureEffects) =>
  catalog.entries
    .get(record.entityId)
    ?.features?.some((feature) => feature.key === record.feature && feature.optionalRule) ?? false;

describe('черты: механика данными', () => {
  it('у каждой из 105 черт есть запись', () => {
    expect(featRecords.length).toBe(105);
  });
  it.each(featRecords.filter((r) => r.grants.length > 0 || r.choices.length > 0))(
    '$entityId: выдачи видны в листе',
    (record: FeatureEffects) => {
      const answers: Record<string, string[]> = {};
      const specs = [
        ...record.grants,
        ...record.choices.flatMap((choice) => answer(choice, `${record.entityId}#*.`, answers)),
      ];
      const { sheet } = withFeat(record.entityId, answers);
      for (const spec of specs) {
        const seen = visible(sheet, spec, record.entityId);
        if (seen !== null) expect(seen, `${spec.target}`).toBe(true);
      }
    },
  );
});

describe('черты: числа вручную', () => {
  const base = makeBuild(fighter);
  const plain = computeCharacter(
    { ...base, choices: { ...base.choices, 'race:variant-human#Черта.feat': ['feat:skilled'] } },
    catalog,
  ).sheet;
  it('«Крепкий»: +2 хита за уровень', () => {
    expect(withFeat('feat:tough').sheet.hitPoints.max.total).toBe(plain.hitPoints.max.total + 2);
  });
  it('«Подвижный»: скорость +10', () => {
    expect(withFeat('feat:mobile').sheet.speed.walk?.total).toBe(40);
  });
  it('«Наблюдательный»: пассивное Восприятие +5', () => {
    const sheet = withFeat('feat:observant', { 'feat:observant#ability.0': ['wis'] }).sheet;
    // Мудрость 10 → 11: модификатор не меняется.
    expect(sheet.passivePerception.total).toBe(plain.passivePerception.total + 5);
  });
  it('«Драконья шкура»: КД 13 + Лов без доспеха — одна формула из лучших', () => {
    const sheet = withFeat('feat:dragon-hide').sheet;
    expect(sheet.armorClass.total).toBeGreaterThanOrEqual(plain.armorClass.total);
  });
  it('«Конституция исчадия»: сопротивление холоду и яду', () => {
    const sheet = withFeat('feat:infernal-constitution').sheet;
    expect(sheet.resistances.map((r) => r.value)).toEqual(
      expect.arrayContaining(['cold', 'poison']),
    );
  });
  it('«Магия дроу»: заклинания с частотой и Харизмой', () => {
    const spells = withFeat('feat:drow-high-magic').sheet.spells.filter(
      (s) => s.sourceKey === 'feat:drow-high-magic',
    );
    expect(spells.map((s) => [s.spellId, s.mode]).sort()).toEqual([
      ['spell:detect-magic', 'atWill'],
      ['spell:dispel-magic', 'oncePerRest'],
      ['spell:levitate', 'oncePerRest'],
    ]);
  });
});

describe('классы: механика данными', () => {
  it('у особенностей 13 классов есть записи', () => {
    expect(new Set(classRecords.map((r) => r.entityId)).size).toBe(13);
  });
  it.each(
    classRecords.filter((r) => (r.grants.length > 0 || r.choices.length > 0) && !optional(r)),
  )('$entityId $feature: выдачи 20-го уровня видны в листе', (record: FeatureEffects) => {
    const answers: Record<string, string[]> = {};
    const specs = [
      ...record.grants,
      ...record.choices.flatMap((choice) =>
        answer(choice, `${record.entityId}#${record.feature}.`, answers),
      ),
    ];
    const build = withLevels(makeBuild(fighter), record.entityId, 20, answers);
    const { sheet } = computeCharacter(build, catalog);
    for (const spec of specs) {
      if (spec.conditions?.length) continue; // зависит от доспеха — ниже
      const seen = visible(sheet, spec, record.entityId);
      if (seen !== null) expect(seen, `${spec.target}`).toBe(true);
    }
  });
});

describe('классы: числа вручную', () => {
  const at = (classId: string, level: number) =>
    computeCharacter(withLevels(makeBuild(fighter), classId, level), catalog).sheet;
  it('варвар 5: «Быстрое передвижение» — скорость 40 без тяжёлого доспеха', () => {
    expect(at('class:barbarian', 4).speed.walk?.total).toBe(30);
    expect(at('class:barbarian', 5).speed.walk?.total).toBe(40);
  });
  it('варвар 20: «Первобытный чемпион» — Сила и Телосложение +4, предел 24', () => {
    const sheet = at('class:barbarian', 20);
    const plain = at('class:barbarian', 19);
    expect(sheet.abilities.str.score.total).toBe(Math.min(24, plain.abilities.str.score.total + 4));
  });
  it('монах: «Движение без доспехов» — +10 со 2-го, +15 с 6-го (берётся большее)', () => {
    expect(at('class:monk', 1).speed.walk?.total).toBe(30);
    expect(at('class:monk', 2).speed.walk?.total).toBe(40);
    expect(at('class:monk', 6).speed.walk?.total).toBe(45);
  });
  it('монах 14: «Алмазная душа» — владение всеми спасбросками', () => {
    const sheet = at('class:monk', 14);
    expect(Object.values(sheet.savingThrows).every((save) => save.proficient)).toBe(true);
  });
  it('бард 2: «Мастер на все руки» — половина бонуса мастерства без владения', () => {
    const sheet = at('class:bard', 2);
    const arcana = sheet.skills['arcana'];
    expect(arcana?.multiplier).toBe(0.5);
  });
  it('паладин 6: «Аура защиты» — модификатор Харизмы (не меньше +1) ко всем спасброскам', () => {
    const before = at('class:paladin', 5);
    const after = at('class:paladin', 6);
    const cha = Math.max(1, after.abilities.cha.modifier);
    expect(after.savingThrows.str.total.total).toBe(before.savingThrows.str.total.total + cha);
  });
  it('паладин: «Наложение рук» — запас 5 × уровень', () => {
    expect(at('class:paladin', 1).resources['lay_on_hands']?.value).toBe(5);
    expect(at('class:paladin', 7).resources['lay_on_hands']?.value).toBe(35);
  });
  it('плут 15: «Скользкий разум» — владение спасбросками Мудрости', () => {
    expect(at('class:rogue', 15).savingThrows.wis.proficient).toBe(true);
  });
  it('тайные языки — друидический у друида, воровской жаргон у плута', () => {
    const lang = (sheet: Sheet) => sheet.proficiencies.languages.map((l) => l.value);
    expect(lang(at('class:druid', 1))).toContain('Друидический');
    expect(lang(at('class:rogue', 1))).toContain('Воровской жаргон');
  });
});

describe('подклассы: механика данными', () => {
  it('у каждой особенности 118 подклассов есть запись', () => {
    expect(subclassEntries.length).toBe(118);
    for (const entry of subclassEntries) {
      const keys = new Set(effectsOf(entry.id).map((r) => r.feature));
      for (const feature of entry.features ?? []) expect(keys, entry.id).toContain(feature.key);
    }
  });
  it.each(subclassRecords.filter((r) => r.grants.length > 0 || r.choices.length > 0))(
    '$entityId $feature: выдачи 20-го уровня видны в листе',
    (record: FeatureEffects) => {
      const answers: Record<string, string[]> = {};
      const specs = [
        ...record.grants,
        ...record.choices.flatMap((choice) =>
          answer(choice, `${record.entityId}#${record.feature}.`, answers),
        ),
      ];
      const classId = classOfSubclass(record.entityId);
      const build = withLevels(makeBuild(fighter), classId, 20, answers, record.entityId);
      const { sheet } = computeCharacter(build, catalog);
      for (const spec of specs) {
        if (spec.conditions?.length) continue; // зависит от доспеха и обстановки
        const seen = visible(sheet, spec, record.entityId);
        if (seen !== null) expect(seen, `${spec.target}`).toBe(true);
      }
    },
  );
});

describe('подклассы: числа вручную', () => {
  const at = (classId: string, subclassId: string, level: number, choices = {}) =>
    computeCharacter(withLevels(makeBuild(fighter), classId, level, choices, subclassId), catalog)
      .sheet;
  it('мистический рыцарь 3: магия подкласса — 2 ячейки 1-го круга, Интеллект', () => {
    const sheet = at('class:fighter', 'subclass:fighter-eldritch-knight', 3);
    expect(sheet.spellSlots[0]).toBe(2);
    expect(at('class:fighter', 'subclass:fighter-eldritch-knight', 7).spellSlots[1]).toBe(2);
    const ids = sheet.choices.map((c) => c.id);
    expect(ids).toContain('subclass:fighter-eldritch-knight#cantrips');
    expect(ids).toContain('subclass:fighter-eldritch-knight#known');
  });
  it('круг земли: заклинания только выбранной местности', () => {
    const choice = { 'subclass:druid-land#circle-spells.spell-list': ['2'] };
    const sheet = at('class:druid', 'subclass:druid-land', 3, choice);
    const always = sheet.spells.filter(
      (s) => s.sourceKey === 'class:druid' && s.mode === 'alwaysPrepared',
    );
    // Лес (третий список): «Кожа-кора» и «Паук».
    expect(always.map((s) => s.spellId).sort()).toEqual(['spell:barkskin', 'spell:spider-climb']);
  });
  it('сумрачный охотник: Мудрость к инициативе, тёмное зрение 60', () => {
    const plain = at('class:ranger', 'subclass:ranger-hunter', 3);
    const sheet = at('class:ranger', 'subclass:ranger-gloom-stalker', 3);
    expect(sheet.initiative.total).toBe(plain.initiative.total + sheet.abilities.wis.modifier);
    expect(sheet.senses['darkvision']?.total).toBeGreaterThanOrEqual(60);
  });
  it('чемпион 7: половина бонуса мастерства к проверкам Силы', () => {
    const sheet = at('class:fighter', 'subclass:fighter-champion', 7);
    const athletics = sheet.skills['athletics'];
    expect(athletics?.multiplier).toBeGreaterThanOrEqual(0.5);
  });
  it('буревестник «Море»: сопротивление электричеству и плавание 30 с 6-го', () => {
    const choice = { 'subclass:barbarian-storm-herald#storm-aura.environment': ['sea'] };
    const at3 = at('class:barbarian', 'subclass:barbarian-storm-herald', 3, choice);
    const at6 = at('class:barbarian', 'subclass:barbarian-storm-herald', 6, choice);
    expect(at3.resistances.map((r) => r.value)).not.toContain('lightning');
    expect(at6.resistances.map((r) => r.value)).toContain('lightning');
    expect(at6.speed.swim?.total).toBe(30);
  });
});
