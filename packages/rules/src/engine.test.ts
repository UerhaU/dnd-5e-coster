import { describe, expect, it } from 'vitest';
import { computeCharacter } from './engine.ts';
import { featureEffectsSchema } from './model/choice.ts';
import { isKnownEffect, TARGETS } from './model/targets.ts';
import { catalog, effectsOf, errors, makeBuild, run, withoutEffects } from './fixtures/helpers.ts';
import { CONTROL, TIEFLING_WIZARD } from './fixtures/characters.ts';
import type { CatalogSnapshot } from './model/catalog.ts';

// Правила движка: словарь, суммирование, валидация раздела 20, источники и ревизии.

const control = (name: string) => {
  const entry = CONTROL[name];
  if (!entry) throw new Error(name);
  return entry[0];
};

describe('словарь эффектов', () => {
  it('механика особенностей из каталога (`rules.effects`) проходит схему и словарь', () => {
    const all = [...catalog.entries.values()].flatMap((entry) => effectsOf(entry.id));
    expect(all.length).toBeGreaterThan(40);
    for (const effects of all) {
      expect(featureEffectsSchema.safeParse(effects).success, effects.feature).toBe(true);
      for (const grant of effects.grants) {
        expect(isKnownEffect(grant.target, grant.operation), grant.target).toBe(true);
      }
    }
  });
  it('у каждой цели — описание и операции', () => {
    for (const target of TARGETS) {
      expect(target.operations.length).toBeGreaterThan(0);
      expect(target.description.length).toBeGreaterThan(0);
    }
  });
  it('цель вне словаря — ошибка, движок не угадывает', () => {
    const snapshot: CatalogSnapshot = {
      ...catalog,
      effects: [
        {
          schemaVersion: 'feature-effects/v1',
          entityId: 'race:tiefling',
          feature: 'Дьявольское наследие',
          grants: [{ target: 'luck.bonus', operation: 'add', value: 1 }],
          choices: [],
        },
      ],
    };
    const result = computeCharacter(makeBuild(TIEFLING_WIZARD), snapshot);
    expect(errors(result)).toContain(
      'unknown_target: Цель «luck.bonus» с операцией «add» вне словаря эффектов',
    );
  });
  it('механика без данных — needs_rule_review, а не пропуск', () => {
    const snapshot = withoutEffects(['race:tiefling']);
    const result = computeCharacter(makeBuild(TIEFLING_WIZARD), snapshot);
    expect(result.sheet.review).toContainEqual({
      sourceId: 'race:tiefling',
      text: 'Дьявольское наследие',
      reason: 'механика особенности не записана данными',
    });
    expect(result.issues.find((i) => i.code === 'rule_review')?.severity).toBe('warning');
  });
  it('у 13 контрольных персонажей вся механика 1-го уровня записана данными', () => {
    for (const [name, [input]] of Object.entries(CONTROL)) {
      expect(run(input).sheet.review, name).toEqual([]);
    }
  });
});

describe('суммирование (раздел 19)', () => {
  it('альтернативные формулы КД: одна лучшая, не сумма', () => {
    // Варвар в кольчуге воина невозможен на 1-м уровне; проверим формулу без доспеха.
    const { sheet } = run(control('Варвар (полуорк, чужеземец)'));
    expect(sheet.armorClass.formula).toBe('class:barbarian');
    expect(sheet.armorClass.parts.map((p) => p.value)).toEqual([10, 2, 2]);
  });
  it('владение из двух источников: бонус мастерства один раз и выбор замены', () => {
    const input = control('Плут (полуэльф, преступник)');
    const { sheet } = run(input);
    const tools = sheet.proficiencies.tools.find((t) => t.value === 'Воровские инструменты');
    expect(tools?.sources.sort()).toEqual(['background:criminal', 'class:rogue']);
    expect(tools?.multiplier).toBe(2); // компетентность, а не 1 + 1
    expect(sheet.proficiencies.tools.map((t) => t.value)).toContain('Инструменты отравителя');
    const missing = run({
      ...input,
      choices: { ...input.choices, 'dup#tool.item-thieves-tools': [] },
    });
    expect(errors(missing).some((e) => e.includes('Замена повторного владения'))).toBe(true);
  });
  it('замена не может быть тем, чем уже есть владение', () => {
    const input = control('Плут (полуэльф, преступник)');
    const wrong = run({
      ...input,
      choices: { ...input.choices, 'dup#tool.item-thieves-tools': ['item:playing-card-set'] },
    });
    expect(errors(wrong).some((e) => e.startsWith('choice_invalid'))).toBe(true);
  });
  it('компетентность — удвоенный бонус мастерства', () => {
    const { sheet } = run(control('Плут (полуэльф, преступник)'));
    expect(sheet.skills.stealth?.total.total).toBe(7); // Лов 3 + 2 × 2
    expect(sheet.skills.stealth?.multiplier).toBe(2);
  });
  it('компетентность без владения — ошибка', () => {
    const input = control('Плут (полуэльф, преступник)');
    const wrong = run({
      ...input,
      classChoices: {
        ...input.classChoices,
        'class:rogue#expertise.skills': ['skill:arcana', 'item:thieves-tools'],
      },
    });
    expect(errors(wrong).some((e) => e.startsWith('expertise_without_proficiency'))).toBe(true);
  });
  it('скорость разновидности заменяет расовую, а не складывается', () => {
    const { sheet } = run(control('Друид (лесной эльф, отшельник)'));
    expect(sheet.speed.walk?.total).toBe(35);
    expect(sheet.speed.walk?.parts).toHaveLength(1);
  });
  it('Дуэлянт действует с мечом и щитом, но не при двуручном хвате', () => {
    const input = control('Воин (разновидность человека, солдат)');
    const { sheet } = run({
      ...input,
      classChoices: { ...input.classChoices, 'class:fighter#fighting-style.style': ['dueling'] },
    });
    const sword = sheet.attacks.find((a) => a.itemId === 'item:longsword');
    expect(sword?.damage?.bonus).toBe(5);
    expect(sword?.versatile?.bonus).toBe(3);
    expect(sword?.notes.some((n) => n.includes('+2'))).toBe(false);
    expect(sheet.armorClass.total).toBe(18); // без «Обороны»
    const axe = run({
      ...input,
      classChoices: {
        ...input.classChoices,
        'class:fighter#fighting-style.style': ['dueling'],
        'class:fighter#equipment.1.0.0': ['item:greataxe'],
      },
      equipment: { equipped: { armor: 'auto', shield: false, mainHand: 'item:greataxe' } },
    });
    expect(axe.sheet.attacks.find((a) => a.isPrimary)?.damage?.bonus).toBe(3);
  });
  it('черта со спасброском выбранной характеристики («Устойчивый»)', () => {
    const input = control('Воин (разновидность человека, солдат)');
    const { sheet } = run({
      ...input,
      choices: {
        ...input.choices,
        'race:variant-human#Черта.feat': ['feat:resilient'],
        'feat:resilient#ability.0': ['wis'],
      },
    });
    expect(sheet.abilities.wis.score.total).toBe(13);
    expect(sheet.savingThrows.wis.proficient).toBe(true);
    expect(sheet.savingThrows.wis.total.total).toBe(3); // Мдр 1 + 2
  });
});

describe('валидация (раздел 20)', () => {
  it('черновик без класса: выдачи расы применяются, класс — ошибка (Г2)', () => {
    const build = { ...makeBuild(TIEFLING_WIZARD), levels: [] };
    const result = computeCharacter(build, catalog);
    expect(result.issues.map((i) => i.code)).toContain('class_required');
    const cha = result.sheet.abilities.cha.score;
    expect(cha.parts.some((part) => part.sourceId === 'race:tiefling')).toBe(true);
    expect(result.sheet.level).toBe(1);
  });
  it('пустые имя, игрок, мировоззрение — ошибки', () => {
    const build = { ...makeBuild(TIEFLING_WIZARD), name: ' ', playerName: '', alignment: null };
    const codes = computeCharacter(build, catalog).issues.map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining(['name_required', 'player_required', 'alignment_required']),
    );
  });
  it('обязательная разновидность и подкласс 1-го уровня', () => {
    const dwarf = run({
      ...control('Жрец домена жизни (холмовой дварф, прислужник)'),
      subrace: undefined as never,
    });
    expect(errors(dwarf).some((e) => e.startsWith('subrace_required'))).toBe(true);
    const noDomain = run({
      ...control('Жрец домена жизни (холмовой дварф, прислужник)'),
      subclass: undefined as never,
    });
    expect(errors(noDomain).some((e) => e.startsWith('subclass_required'))).toBe(true);
  });
  it('разновидность у тифлинга не обязательна', () => {
    expect(errors(run(TIEFLING_WIZARD))).toEqual([]);
  });
  it('выключенный источник — ошибка', () => {
    const build = {
      ...makeBuild(control('Изобретатель (горный дварф, гильдейский ремесленник)')),
      sources: ['ph14'],
    };
    const result = computeCharacter(build, catalog);
    expect(
      result.issues.some((i) => i.code === 'source_disabled' && i.sourceId === 'class:artificer'),
    ).toBe(true);
    expect(result.canFinalize).toBe(false);
  });
  it('ревизия не совпала — предупреждение (ручной режим решает часть В)', () => {
    const build = makeBuild(TIEFLING_WIZARD);
    const result = computeCharacter(
      { ...build, race: { id: 'race:tiefling', revision: 99 } },
      catalog,
    );
    expect(result.issues.find((i) => i.code === 'revision_mismatch')?.severity).toBe('warning');
  });
  it('нет объекта в каталоге — ошибка', () => {
    const build = makeBuild(TIEFLING_WIZARD);
    const result = computeCharacter(
      { ...build, background: { id: 'background:nope', revision: 1 } },
      catalog,
    );
    expect(errors(result)).toContain('missing_entity: В каталоге нет объекта background:nope');
  });
  it('смешение редакций — ошибка', () => {
    const entries = new Map(catalog.entries);
    const race = entries.get('race:tiefling');
    if (race) entries.set('race:tiefling', { ...race, edition: 'unknown' });
    const result = computeCharacter(makeBuild(TIEFLING_WIZARD), { ...catalog, entries });
    expect(errors(result).some((e) => e.startsWith('edition_mix'))).toBe(true);
  });
  it('стартовое золото вместо снаряжения: в пределах броска', () => {
    const base = makeBuild(TIEFLING_WIZARD);
    const ok = computeCharacter(
      { ...base, equipment: { ...base.equipment, mode: 'gold', goldGp: 100 } },
      catalog,
    );
    expect(ok.sheet.coins.gp).toBe(100);
    expect(ok.sheet.inventory).toEqual([]);
    const wrong = computeCharacter(
      { ...base, equipment: { ...base.equipment, mode: 'gold', goldGp: 200 } },
      catalog,
    );
    expect(errors(wrong)).toContain('gold_range: Стартовое золото — от 40 до 160 зм');
  });
  it('выборы снаряжения обязательны', () => {
    const input = control('Бард (человек, артист)');
    const result = run({
      ...input,
      classChoices: { ...input.classChoices, 'class:bard#equipment.0': [] },
    });
    expect(errors(result).some((e) => e.includes('Снаряжение'))).toBe(true);
  });
  it('мультикласс проверяет требования к характеристикам', () => {
    const build = makeBuild(TIEFLING_WIZARD);
    build.abilities.base.cha = 8;
    const bard = makeBuild(control('Бард (человек, артист)')).levels[0];
    if (!bard) throw new Error('bard');
    const result = computeCharacter(
      {
        ...build,
        levels: [...build.levels, { ...bard, level: 2, hitPoints: { method: 'average' } }],
      },
      catalog,
    );
    expect(errors(result).some((e) => e.startsWith('multiclass_requirement'))).toBe(true);
  });
});

describe('выход', () => {
  it('каждое число с разбором: части складываются в итог', () => {
    const { sheet } = run(control('Жрец домена жизни (холмовой дварф, прислужник)'));
    const numbers = [
      sheet.armorClass,
      sheet.hitPoints.max,
      sheet.initiative,
      sheet.passivePerception,
      ...Object.values(sheet.skills).map((s) => s.total),
      ...Object.values(sheet.savingThrows).map((s) => s.total),
      ...sheet.attacks.map((a) => a.attackBonus),
    ];
    for (const breakdown of numbers) {
      expect(
        breakdown.parts.reduce((sum, p) => sum + p.value, 0),
        breakdown.label,
      ).toBe(breakdown.total);
    }
  });
  it('ссылки на каталог с ревизиями — для проверки при записи (часть В)', () => {
    const { sheet } = run(TIEFLING_WIZARD);
    const ids = sheet.references.map((r) => r.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'race:tiefling',
        'class:wizard',
        'background:sage',
        'spell:fire-bolt',
        'item:dagger',
      ]),
    );
    expect(sheet.references.every((r) => r.revision > 0)).toBe(true);
  });
  it('выборы листа: что ещё не выбрано — видно', () => {
    const build = makeBuild({ ...TIEFLING_WIZARD, classChoices: {} });
    const result = computeCharacter(build, catalog);
    const open = result.sheet.choices.filter((c) => c.answered.length === 0).map((c) => c.id);
    expect(open).toEqual(
      expect.arrayContaining([
        'class:wizard#skills.0',
        'class:wizard#cantrips',
        'class:wizard#spellbook',
      ]),
    );
    expect(result.canFinalize).toBe(false);
  });
});
