import { describe, expect, it } from 'vitest';
import { computeCharacter } from './engine.ts';
import { pointBuyCost } from './compute/abilities.ts';
import { catalog, effectsOf, errors, makeBuild, run } from './fixtures/helpers.ts';
import { BARD, TIEFLING_WIZARD } from './fixtures/characters.ts';

// Контрольные сценарии раздела 21 документа движка.

describe('21.1 Тифлинг', () => {
  const { sheet, issues } = run(TIEFLING_WIZARD);

  it('без ошибок', () => expect(issues.filter((i) => i.severity === 'error')).toEqual([]));
  it('Интеллект 16 (+3), Харизма 17 (+3)', () => {
    expect(sheet.abilities.int.score.total).toBe(16);
    expect(sheet.abilities.int.modifier).toBe(3);
    expect(sheet.abilities.cha.score.total).toBe(17);
    expect(sheet.abilities.cha.modifier).toBe(3);
    expect(sheet.abilities.cha.score.parts).toEqual([
      { label: 'База закупа', value: 15 },
      expect.objectContaining({ label: 'Тифлинг', value: 2, sourceId: 'race:tiefling' }),
    ]);
  });
  it('скорость 30, тёмное зрение 60, сопротивление огню, размер Средний', () => {
    expect(sheet.speed.walk?.total).toBe(30);
    expect(sheet.senses.darkvision?.total).toBe(60);
    expect(sheet.resistances.map((r) => r.value)).toEqual(['fire']);
    expect(sheet.size).toBe('medium');
  });
  it('языки: Общий и Инфернальный', () => {
    const fromRace = sheet.proficiencies.languages.filter((l) =>
      l.sources.includes('race:tiefling'),
    );
    expect(fromRace.map((l) => l.value).sort()).toEqual(['Инфернальный', 'Общий']);
  });
  it('Чудотворство через Харизму; Адского возмездия и Тьмы нет', () => {
    const race = sheet.spells.filter((s) => s.sourceKey === 'race:tiefling');
    expect(race.map((s) => [s.spellId, s.mode])).toEqual([['spell:thaumaturgy', 'atWill']]);
    const source = sheet.spellcasting.find((s) => s.key === 'race:tiefling');
    expect(source?.ability).toBe('cha');
    expect(source?.saveDc?.total).toBe(13);
  });
  it('на 3-м уровне механика тифлинга даёт Адское возмездие (выдача по уровню)', () => {
    const grant = effectsOf('race:tiefling').find((e) => e.feature === 'Дьявольское наследие');
    expect(grant?.grants.find((g) => g.target === 'spell.spell-hellish-rebuke')?.unlockLevel).toBe(
      3,
    );
  });
});

describe('21.2 Закуп', () => {
  it('13 → 5, 14 → 7, 15 → 9; 13 → 14 и 14 → 15 — по 2 очка', () => {
    expect(pointBuyCost(13)).toBe(5);
    expect(pointBuyCost(14)).toBe(7);
    expect(pointBuyCost(15)).toBe(9);
    expect((pointBuyCost(14) ?? 0) - (pointBuyCost(13) ?? 0)).toBe(2);
    expect((pointBuyCost(15) ?? 0) - (pointBuyCost(14) ?? 0)).toBe(2);
  });
  it('больше 27 — ошибка, остаток — предупреждение, вне 8–15 — ошибка', () => {
    const over = run({ ...TIEFLING_WIZARD, base: { ...TIEFLING_WIZARD.base, con: 14 } });
    expect(errors(over)).toContain('point_buy_over: Потрачено 32 очков из 27'); // 27 − 2 + 7
    const left = run({ ...TIEFLING_WIZARD, base: { ...TIEFLING_WIZARD.base, dex: 12 } });
    expect(left.sheet.pointBuy).toEqual({ spent: 24, remaining: 3, budget: 27 });
    expect(left.issues.find((i) => i.code === 'point_buy_left')?.severity).toBe('warning');
    expect(left.canFinalize).toBe(true);
    const high = run({ ...TIEFLING_WIZARD, base: { ...TIEFLING_WIZARD.base, int: 16, dex: 8 } });
    expect(errors(high).some((e) => e.startsWith('point_buy_range'))).toBe(true);
  });
});

describe('21.3 Навык и пассивное Восприятие', () => {
  // Мудрость 8 у тифлинга-волшебника; Восприятия нет ни у волшебника, ни у мудреца.
  it('без владения: −1, пассивное 9', () => {
    const { sheet } = run(TIEFLING_WIZARD);
    expect(sheet.skills.perception?.total.total).toBe(-1);
    expect(sheet.passivePerception.total).toBe(9);
  });
  it('с владением: +1, пассивное 11', () => {
    const { sheet } = run({
      ...TIEFLING_WIZARD,
      race: 'race:half-orc',
      base: { str: 8, dex: 14, con: 10, int: 15, wis: 8, cha: 15 },
      background: 'background:outlander',
      choices: {
        'background:outlander#tools.0': ['item:lute'],
        'background:outlander#languages.0': ['language:elvish'],
      },
    });
    // Полуорку восприятие не даётся; проверим на эльфе (Обострённые чувства).
    const elf = run({ ...TIEFLING_WIZARD, race: 'race:elf', subrace: 'race:high-elf' });
    expect(elf.sheet.skills.perception?.total.total).toBe(1);
    expect(elf.sheet.passivePerception.total).toBe(11);
    expect(sheet.passivePerception.total).toBe(9);
  });
});

describe('21.4 Кинжал', () => {
  // Сила 8, Ловкость 12, владение простым оружием: бард, разновидность человека (+1 Тел и Хар).
  const { sheet } = run({
    ...BARD,
    subrace: 'race:variant-human',
    base: { str: 8, dex: 12, con: 14, int: 13, wis: 12, cha: 14 },
    choices: {
      ...BARD.choices,
      'race:variant-human#ability.0': ['con', 'cha'],
      'race:variant-human#skills.0': ['skill:history'],
      'race:variant-human#Черта.feat': ['feat:alert'],
    },
  });
  const dagger = sheet.attacks.find((a) => a.itemId === 'item:dagger');

  it('Ловкость выбрана автоматически, бонус +1 + 2 = +3', () => {
    expect(dagger?.ability).toBe('dex');
    expect(dagger?.abilityOptions.sort()).toEqual(['dex', 'str']);
    expect(dagger?.attackBonus.total).toBe(3);
    expect(dagger?.attackBonus.parts.map((p) => p.value)).toEqual([1, 2]);
  });
  it('урон 1к4 + 1, диапазон 2–5', () => {
    expect(dagger?.damage).toMatchObject({
      dice: '1d4',
      bonus: 1,
      min: 2,
      max: 5,
      text: '1к4 + 1',
    });
  });
});

describe('21.5 Волшебник', () => {
  const { sheet } = run(TIEFLING_WIZARD);
  const wizard = sheet.spellcasting.find((s) => s.key === 'class:wizard');
  it('3 заговора, 6 в книге, 4 подготовленных, 2 ячейки, Сл 13, атака +5', () => {
    expect(wizard?.cantrips).toBe(3);
    expect(wizard?.spellbook).toBe(6);
    expect(wizard?.prepared?.total).toBe(4);
    expect(sheet.spellSlots[0]).toBe(2);
    expect(wizard?.saveDc?.total).toBe(13);
    expect(wizard?.attackBonus?.total).toBe(5);
    expect(wizard?.saveDc?.parts.map((p) => p.value)).toEqual([8, 2, 3]);
  });
  it('урон заговора — из rules.scaling: Огненный снаряд 1к10 на 1-м уровне', () => {
    const bolt = sheet.spells.find((s) => s.spellId === 'spell:fire-bolt');
    expect(bolt?.damage).toEqual([{ dice: '1d10', type: 'fire', label: 'Урон' }]);
  });
  it('подготовить можно только из книги', () => {
    const wrong = run({
      ...TIEFLING_WIZARD,
      classChoices: {
        ...TIEFLING_WIZARD.classChoices,
        'class:wizard#prepared': ['spell:charm-person'],
      },
    });
    expect(errors(wrong).some((e) => e.startsWith('choice_invalid'))).toBe(true);
  });
  it('лишний заговор — ошибка', () => {
    const wrong = run({
      ...TIEFLING_WIZARD,
      classChoices: {
        ...TIEFLING_WIZARD.classChoices,
        'class:wizard#cantrips': [
          'spell:fire-bolt',
          'spell:mage-hand',
          'spell:light',
          'spell:ray-of-frost',
        ],
      },
    });
    expect(errors(wrong).some((e) => e.startsWith('choice_too_many'))).toBe(true);
  });
});

describe('21.6 Экипировка', () => {
  const { sheet } = run(BARD);
  it('кожаный доспех, рапира и кинжал в инвентаре; доспех надет', () => {
    const ids = sheet.inventory.map((i) => i.itemId);
    expect(ids).toEqual(
      expect.arrayContaining(['item:leather-armor', 'item:rapier', 'item:dagger']),
    );
    const armor = sheet.inventory.find((i) => i.itemId === 'item:leather-armor');
    expect(armor).toMatchObject({ location: 'equipped', equipmentSlot: 'armor' });
  });
  it('две атаки; основной — только рапира', () => {
    expect(sheet.attacks.map((a) => [a.itemId, a.isPrimary])).toEqual([
      ['item:rapier', true],
      ['item:dagger', false],
    ]);
  });
  it('КД из надетого доспеха: 11 + Лов 2', () => {
    expect(sheet.armorClass).toMatchObject({ total: 13, formula: 'item:leather-armor' });
  });
  it('набор артиста разложен на вещи, деньги предыстории — в кошельке', () => {
    expect(sheet.inventory.some((i) => i.source.includes('Набор артиста'))).toBe(true);
    expect(sheet.coins.gp).toBe(15);
    expect(sheet.weight.total.total).toBeGreaterThan(0);
  });
});

describe('21.7 Смена выбора', () => {
  it('после смены тифлинга на человека не остаётся ничего тифлинга', () => {
    const before = run(TIEFLING_WIZARD).sheet;
    expect(before.resistances).toHaveLength(1);
    const build = makeBuild({
      ...TIEFLING_WIZARD,
      race: 'race:human',
      choices: { ...TIEFLING_WIZARD.choices, 'race:human#languages': ['language:giant'] },
    });
    const after = computeCharacter(build, catalog).sheet;
    expect(after.resistances).toEqual([]);
    expect(after.senses.darkvision).toBeUndefined();
    expect(after.spells.some((s) => s.sourceKey === 'race:tiefling')).toBe(false);
    expect(after.spellcasting.some((s) => s.key === 'race:tiefling')).toBe(false);
    expect(after.proficiencies.languages.map((l) => l.value)).not.toContain('Инфернальный');
    expect(after.abilities.int.score.total).toBe(16); // 15 + 1 человека, а не + тифлинга
    expect(after.abilities.cha.score.total).toBe(16);
    const all = JSON.stringify(after);
    expect(all).not.toContain('race:tiefling');
  });
  it('ответы прежней расы не применяются к новой', () => {
    const build = makeBuild({
      ...TIEFLING_WIZARD,
      race: 'race:human',
      choices: { ...TIEFLING_WIZARD.choices, 'race:tiefling#languages': ['language:giant'] },
    });
    const result = computeCharacter(build, catalog);
    expect(errors(result)).toContain('choice_incomplete: Не сделан выбор: Языки (Человек)');
    expect(result.sheet.proficiencies.languages.map((l) => l.value)).not.toContain('Великаний');
  });
  it('одинаковый вход — одинаковый результат', () => {
    expect(JSON.stringify(run(TIEFLING_WIZARD))).toBe(JSON.stringify(run(TIEFLING_WIZARD)));
  });
});
