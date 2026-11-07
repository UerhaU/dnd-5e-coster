import fs from 'node:fs';
import { openCatalogReadOnly, readCatalogInfo, readEntity } from '@koster/db';
import {
  scalingValueAt,
  type SpellData,
  type SpellRules,
  type SpellScalingEntry,
} from '@koster/shared';
import { describe, expect, it } from 'vitest';
import { collectSpells } from '../build/collect-spells.ts';
import { openSpellCache } from '../dndsu/spell-cache.ts';
import { DEFAULT_PATHS } from '../paths.ts';
import type { ImportIssue } from '../report/issues.ts';
import { loadReviewedSpells } from '../reviewed/reviewed-spells.ts';
import { fixtureSpell } from './fixtures.test-helpers.ts';
import { parseSpellScaling } from './parse-scaling.ts';
import { compareScalingWithEffects, hasGrowthText } from './scaling-check.ts';

function parsedEntries(siteId: number): SpellScalingEntry[] {
  const result = parseSpellScaling(fixtureSpell(siteId).spell.data);
  if (result.kind !== 'parsed') {
    throw new Error(`Заклинание ${siteId} не разобрано: ${JSON.stringify(result)}`);
  }
  expect(result.scaling.origin).toBe('parser');
  return result.scaling.entries;
}

describe('разбор роста: шаблоны', () => {
  it('урон за каждый уровень ячейки, база из описания', () => {
    expect(parsedEntries(205)).toEqual([
      {
        source: 'slot',
        what: 'damage',
        damageType: 'fire',
        base: { dice: '8d6' },
        growth: { kind: 'per_step', add: '1d6', startLevel: 4, step: 1 },
      },
    ]);
    expect(parsedEntries(203)[0]?.base.dice).toBe('3d6');
  });

  it('«первичный урон»: подпись сохраняется', () => {
    // Синтетическое заклинание: своя фраза по образцу сайта, без его текста (Р47).
    const { data } = fixtureSpell(205).spell;
    const spell = {
      ...data,
      level: 1,
      damageTypes: ['lightning' as const],
      description: [{ type: 'paragraph' as const, text: 'Цель получает 1к12 урона.' }],
      higherLevels: [
        {
          type: 'paragraph' as const,
          text: 'Если вы используете ячейку 2-го уровня или выше, первичный урон увеличивается на 1к12 за каждый уровень ячейки выше первого.',
        },
      ],
    };
    expect(parseSpellScaling(spell)).toMatchObject({
      scaling: {
        entries: [{ label: 'Первичный урон', base: { dice: '1d12' }, growth: { add: '1d12' } }],
      },
    });
    expect(parsedEntries(205)[0]).not.toHaveProperty('label');
  });

  it('урон за два уровня ячейки', () => {
    expect(parsedEntries(48)[0]).toMatchObject({
      base: { dice: '3d6' },
      growth: { add: '1d6', startLevel: 4, step: 2 },
    });
  });

  it('лечение с модификатором', () => {
    expect(parsedEntries(144)[0]).toMatchObject({
      what: 'healing',
      base: { dice: '1d4+SC' },
      growth: { add: '1d4', startLevel: 2 },
    });
  });

  it('число целей: база из проверенных data.targets или прямой фразы описания', () => {
    const { data } = fixtureSpell(356).spell;
    expect(parseSpellScaling(data)).toMatchObject({ kind: 'unresolved' });
    const withTargets = { ...data, targets: { maxCount: 1, extraPerSlot: 1 } };
    expect(parseSpellScaling(withTargets)).toMatchObject({
      scaling: {
        entries: [{ what: 'targets', base: { dice: '1' }, growth: { add: '1', startLevel: 3 } }],
      },
    });
    expect(parsedEntries(1921)[0]?.base.dice).toBe('1');
  });

  it('заговор: значения на 5, 11 и 17 уровне', () => {
    expect(parsedEntries(204)[0]).toEqual({
      source: 'character_level',
      what: 'damage',
      damageType: 'fire',
      base: { dice: '1d10' },
      growth: {
        kind: 'table',
        rows: [
          { level: 5, value: { dice: '2d10' } },
          { level: 11, value: { dice: '3d10' } },
          { level: 17, value: { dice: '4d10' } },
        ],
      },
    });
    expect(parsedEntries(2441)[0]?.base.dice).toBe('1d4');
  });

  it('рост в описании без своего блока', () => {
    const { data } = fixtureSpell(1921).spell;
    expect(data.higherLevels).toHaveLength(0);
    expect(hasGrowthText(data)).toBe(true);
    expect(parsedEntries(1921)[0]).toMatchObject({ what: 'targets', growth: { startLevel: 4 } });
  });

  it('заклинание без роста: разбирать нечего', () => {
    const { data } = fixtureSpell(223).spell;
    expect(parseSpellScaling(data)).toEqual({ kind: 'none' });
    expect(hasGrowthText(data)).toBe(false);
    expect(parseSpellScaling(fixtureSpell(374).spell.data)).toEqual({ kind: 'none' });
  });
});

describe('разбор роста: неразобранное не угадывается', () => {
  it.each([
    [11, 'начало роста в тексте не сходится с шагом', /не совпадают/],
    [50, 'предел роста', /прибавкой/],
    [312, 'таблица длительности', /несколькими фразами/],
    [470, 'замена значения', /несколькими фразами/],
    [267, 'кратный рост', /Нет начала/],
    [57, 'два варианта', /прибавкой/],
    [27, 'снаряды', /шаблоны/],
    [259, 'длительность', /шаблоны/],
    [351, 'область', /шаблоны/],
    [3947, 'дальность', /шаблоны/],
    [3063, 'блок статистики', /прибавкой/],
    [168, 'лучи заговора', /шаблон/],
    [457, 'две кости заговора', /шаблон/],
    [458, 'рост заговора в двух фразах', /несколькими фразами/],
  ])('страница %i: %s', (siteId, _case, reason) => {
    const result = parseSpellScaling(fixtureSpell(siteId).spell.data);
    expect(result.kind).toBe('unresolved');
    expect(result.kind === 'unresolved' && result.reason).toMatch(reason);
  });
});

function collectFixtures() {
  const issues: ImportIssue[] = [];
  const { entities, stats } = collectSpells(
    openSpellCache(DEFAULT_PATHS.spellFixtures),
    loadReviewedSpells(DEFAULT_PATHS.reviewedSpells),
    issues,
  );
  return { issues, stats, entities };
}

type SpellEntity = { rules: SpellRules | null; data: SpellData; reviewStatus: string };

describe('сборка тестового каталога', () => {
  const { entities, issues, stats } = collectFixtures();
  const spell = (id: string) => {
    const entity = entities.find((candidate) => candidate.id === `spell:${id}`);
    if (!entity) {
      throw new Error(id);
    }
    return entity as unknown as SpellEntity & { automation: string };
  };
  const entries = (id: string) => spell(id).rules?.scaling?.entries ?? [];

  it('рост есть у всех с текстом о росте, ошибок нет', () => {
    expect(issues.filter((issue) => issue.field === 'scaling')).toEqual([]);
    for (const entity of entities) {
      const { data, rules } = entity as unknown as SpellEntity;
      if (hasGrowthText(data)) {
        expect(rules?.scaling, entity.id).toBeDefined();
      }
    }
    expect(stats.scaling.parser).toBeGreaterThan(0);
    expect(stats.scaling.manual).toBeGreaterThan(0);
    expect(stats.scaling.textOnly).toBeGreaterThan(0);
  });

  it('только рост: статус parsed, display_only, effects пустые', () => {
    expect(spell('burning-hands')).toMatchObject({
      reviewStatus: 'parsed',
      automation: 'display_only',
      rules: { effects: [], scaling: { origin: 'parser' } },
    });
  });

  it('проверенное правило: статус и effects сохраняются, рост добавлен', () => {
    const fireball = spell('fireball');
    expect(fireball).toMatchObject({ reviewStatus: 'rules_verified', automation: 'assisted' });
    expect(fireball.rules?.effects[0]).toMatchObject({ dice: '8d6', scalingDice: '1d6' });
    expect(fireball.rules?.scaling?.entries).toHaveLength(1);
  });

  it('без роста: rules_json пустой', () => {
    expect(spell('feather-fall').rules).toBeNull();
  });

  it('ручные записи: каждый вид роста', () => {
    expect(entries('hex')[0]).toMatchObject({ what: 'duration', source: 'slot' });
    expect(entries('hex').map((entry) => scalingValueAt(entry, 4))).toEqual([
      { dice: '8', unit: 'hour' },
    ]);
    expect(entries('magic-missile')[0]).toMatchObject({ what: 'projectiles', base: { dice: '3' } });
    expect(entries('fog-cloud')[0]).toMatchObject({
      what: 'area',
      base: { dice: '20', unit: 'foot' },
    });
    expect(entries('vortex-warp')[0]).toMatchObject({ what: 'range' });
    expect(entries('animal-messenger')[0]).toMatchObject({ what: 'duration' });
    expect(entries('hail-of-thorns')[0]).toMatchObject({ growth: { max: '6d10' } });
    expect(entries('spiritual-weapon')[0]).toMatchObject({ growth: { startLevel: 4, step: 2 } });
    expect(entries('bigbys-hand').map((entry) => entry.variant)).toEqual([
      'Сжатый кулак',
      'Сжимающая длань',
    ]);
    expect(entries('conjure-animals').map((entry) => scalingValueAt(entry, 9).dice)).toEqual([
      '4',
      '8',
      '16',
      '32',
    ]);
    expect(spell('summon-beast').rules?.scaling).toMatchObject({
      entries: [],
      textOnly: { reason: expect.stringContaining('блок') },
    });
    expect(entries('eldritch-blast').map((entry) => scalingValueAt(entry, 11).dice)).toEqual(['3']);
    expect(entries('toll-the-dead')).toHaveLength(2);
    expect(entries('booming-blade').map((entry) => scalingValueAt(entry, 5).dice)).toEqual([
      '1d8',
      '2d8',
    ]);
  });

  it('заговоры с ростом: значения на 5, 11 и 17 уровне', () => {
    for (const entity of entities) {
      const { data, rules } = entity as unknown as SpellEntity;
      if (data.level !== 0 || !rules?.scaling) {
        continue;
      }
      for (const entry of rules.scaling.entries) {
        expect(entry.source, entity.id).toBe('character_level');
        expect(
          entry.growth.kind === 'table' && entry.growth.rows.map((row) => row.level),
          entity.id,
        ).toEqual([5, 11, 17]);
      }
    }
  });

  it('заклинание с текстом о росте без записи — ошибка сборки', () => {
    const reviewed = loadReviewedSpells(DEFAULT_PATHS.reviewedSpells);
    const hex = reviewed.byId.get('spell:hex');
    if (!hex) {
      throw new Error('нет hex');
    }
    delete hex.scaling;
    const problems: ImportIssue[] = [];
    collectSpells(openSpellCache(DEFAULT_PATHS.spellFixtures), reviewed, problems);
    expect(
      problems.filter((issue) => issue.severity === 'error' && issue.field === 'scaling'),
    ).toMatchObject([{ entityId: 'spell:hex' }]);
  });
});

describe('сверка с полями роста в эффектах', () => {
  const data = (over: Partial<SpellData>) => ({ level: 3, targets: null, ...over }) as SpellData;
  const rules = (effect: object, entry: SpellScalingEntry): SpellRules =>
    ({
      schemaVersion: 'spell-rules/v1',
      effects: [effect],
      scaling: { origin: 'parser', entries: [entry] },
    }) as SpellRules;
  const entry: SpellScalingEntry = {
    source: 'slot',
    what: 'damage',
    base: { dice: '8d6' },
    growth: { kind: 'per_step', add: '1d6', startLevel: 4, step: 1 },
  };

  it('совпадение — без замечаний', () => {
    expect(
      compareScalingWithEffects(
        rules({ type: 'damage', dice: '8d6', scalingDice: '1d6' }, entry),
        data({}),
      ),
    ).toEqual([]);
  });

  it('другая прибавка и другая база — замечания', () => {
    expect(
      compareScalingWithEffects(
        rules({ type: 'damage', dice: '8d6', scalingDice: '2d6' }, entry),
        data({}),
      ),
    ).toHaveLength(1);
    expect(
      compareScalingWithEffects(rules({ type: 'damage', dice: '6d6' }, entry), data({})),
    ).toHaveLength(1);
  });

  it('noScaling: растущий бросок — замечание', () => {
    expect(
      compareScalingWithEffects(
        rules({ type: 'damage', dice: '8d6', noScaling: true }, entry),
        data({}),
      ),
    ).toHaveLength(1);
  });

  it('число целей сверяется с data.targets', () => {
    const targets: SpellScalingEntry = {
      source: 'slot',
      what: 'targets',
      base: { dice: '3' },
      growth: { kind: 'per_step', add: '1', startLevel: 2, step: 1 },
    };
    const spell = rules({ type: 'control' }, targets);
    expect(
      compareScalingWithEffects(
        spell,
        data({ level: 1, targets: { maxCount: 3, extraPerSlot: 1 } }),
      ),
    ).toEqual([]);
    expect(
      compareScalingWithEffects(
        spell,
        data({ level: 1, targets: { maxCount: 2, extraPerSlot: 1 } }),
      ),
    ).toHaveLength(1);
  });
});

// Ручная сверка: 23 заклинания с проверенным ростом и 6 проверенных заговоров. Числа — из правил,
// вписаны руками, а не взяты из сборки. Нужен полный catalog.db (Р47), в CI тест пропускается.
const HAND_CHECKED: Record<string, [string | undefined, number, string][]> = {
  'absorb-elements': [[undefined, 3, '3d6']],
  aid: [['Хиты', 4, '15']],
  'armor-of-agathys': [
    ['Временные хиты', 3, '15'],
    [undefined, 3, '15'],
  ],
  bane: [[undefined, 3, '5']],
  bless: [[undefined, 3, '5']],
  'chromatic-orb': [[undefined, 2, '4d8']],
  'color-spray': [['Пул хитов', 3, '10d10']],
  'cure-wounds': [[undefined, 3, '3d8+SC']],
  'elemental-weapon': [
    ['Бонус к атаке', 7, '3'],
    [undefined, 5, '2d4'],
  ],
  'false-life': [['Временные хиты', 3, '1d4+14']],
  fireball: [[undefined, 9, '14d6']],
  heroism: [[undefined, 2, '2']],
  hex: [[undefined, 5, '24']],
  'hunters-mark': [[undefined, 3, '8']],
  'ice-knife': [[undefined, 2, '3d6']],
  'jims-magic-missile': [['Дротики', 2, '4']],
  longstrider: [[undefined, 2, '2']],
  'magic-missile': [['Дротики', 9, '11']],
  'magic-weapon': [['Бонус к атаке и урону', 6, '3']],
  'scorching-ray': [['Лучи', 3, '4']],
  sleep: [['Пул хитов', 2, '7d8']],
  'spirit-guardians': [[undefined, 4, '4d8']],
  'spiritual-weapon': [
    [undefined, 3, '1d8+SC'],
    [undefined, 4, '2d8+SC'],
    [undefined, 8, '4d8+SC'],
  ],
  'eldritch-blast': [['Лучи', 17, '4']],
  frostbite: [[undefined, 11, '3d6']],
  'mind-sliver': [[undefined, 5, '2d6']],
  'ray-of-frost': [[undefined, 17, '4d8']],
  'toll-the-dead': [[undefined, 5, '2d8']],
  'vicious-mockery': [[undefined, 11, '3d4']],
};

function fullCatalogExists(): boolean {
  if (!fs.existsSync(DEFAULT_PATHS.catalog)) {
    return false;
  }
  const catalog = openCatalogReadOnly(DEFAULT_PATHS.catalog);
  try {
    return readCatalogInfo(catalog).source_kind === 'full';
  } finally {
    catalog.close();
  }
}

describe.skipIf(!fullCatalogExists())('полный catalog.db (нет в CI)', () => {
  it('рост 23 + 6 проверенных заклинаний совпадает с ручной таблицей и effects', () => {
    const catalog = openCatalogReadOnly(DEFAULT_PATHS.catalog);
    try {
      for (const [slug, checks] of Object.entries(HAND_CHECKED)) {
        const entity = readEntity(catalog, `spell:${slug}`);
        expect(entity?.reviewStatus, slug).toBe('rules_verified');
        const rules = entity?.rules as SpellRules;
        const list = rules.scaling?.entries ?? [];
        for (const [label, level, value] of checks) {
          const values = list
            .filter((entry) => entry.label === label)
            .map((entry) => scalingValueAt(entry, level).dice);
          expect(values, `${slug}, ${label ?? 'без подписи'}, уровень ${level}`).toContain(value);
        }
        expect(compareScalingWithEffects(rules, entity?.data as SpellData), slug).toEqual([]);
      }
    } finally {
      catalog.close();
    }
  });
});
