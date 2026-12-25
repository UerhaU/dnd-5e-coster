import { describe, it, expect } from 'vitest';
import { computeCharacter } from './engine.ts';
import { BARBARIAN, TIEFLING_WIZARD } from './fixtures/characters.ts';
import { catalog, makeBuild, ref } from './fixtures/helpers.ts';
import type { CharacterBuild } from './model/build.ts';

function gain(b: CharacterBuild, cls: string, choices: Record<string, string[]> = {}) {
  b.levels.push({
    level: b.levels.length + 1,
    class: ref('class:' + cls),
    subclass: null,
    hitPoints: { method: 'average' },
    choices,
  });
  return b;
}
function barbarian(level: number) {
  const b = makeBuild({ ...BARBARIAN, subclass: 'subclass:barbarian-berserker' });
  for (let i = 2; i <= level; i++)
    gain(
      b,
      'barbarian',
      [4, 8, 12, 16, 19].includes(i)
        ? {
            [`class:barbarian#asi-${i}.choice`]: ['asi'],
            [`class:barbarian#asi-${i}.abilities`]: ['int', 'wis'],
          }
        : {},
    );
  return b;
}
describe('Развитие персонажа', () => {
  it.each([
    [3, 32, 2],
    [5, 50, 3],
    [11, 104, 4],
    [20, 225, 6],
  ])('варвар %i-го уровня', (level, hp, pb) => {
    const result = computeCharacter(barbarian(level), catalog);
    expect(result.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(result.sheet.hitPoints.max.total).toBe(hp);
    expect(result.sheet.proficiencyBonus.total).toBe(pb);
    expect(result.sheet.abilities.int.score.total).toBe(
      8 + [4, 8, 12, 16, 19].filter((n) => n <= level).length,
    );
  });
  it('волшебник 3 / бард 2 — общие ячейки, раздельные списки', () => {
    const b = makeBuild({ ...TIEFLING_WIZARD, subclass: 'subclass:wizard-evocation' });
    for (const id of ['bard', 'wizard', 'bard', 'wizard']) gain(b, id);
    const { sheet, issues } = computeCharacter(b, catalog);
    expect(issues.filter((i) => i.code === 'multiclass_requirement')).toEqual([]);
    expect(sheet.spellSlots.slice(0, 4)).toEqual([4, 3, 2, 0]);
    expect(sheet.hitPoints.max.total).toBe(24);
    expect(sheet.proficiencyBonus.total).toBe(3);
    const book = sheet.choices.find((c) => c.id === 'class:wizard#spellbook');
    expect(book?.count).toBe(10);
    expect(book?.spell?.levels).toEqual([1, 2]);
    expect(sheet.choices.find((c) => c.id === 'class:bard#known')?.spell?.levels).toEqual([1]);
    expect(sheet.choices.find((c) => c.id === 'class:bard#skills.0')).toMatchObject({
      count: 1,
      buildLevel: 2,
    });
  });
  it('волшебник / воин получает только владения мультикласса, Ловкости 14 достаточно', () => {
    const b = gain(makeBuild(TIEFLING_WIZARD), 'fighter');
    const { sheet, issues } = computeCharacter(b, catalog);
    expect(issues.filter((i) => i.code === 'multiclass_requirement')).toEqual([]);
    expect(sheet.hitPoints.max.total).toBe(12);
    expect(sheet.savingThrows.str.proficient).toBe(false);
    expect(sheet.savingThrows.int.proficient).toBe(true);
    expect(sheet.proficiencies.armor.map((p) => p.value)).toContain('Средние доспехи');
    expect(sheet.proficiencies.armor.map((p) => p.value)).not.toContain('Тяжёлые доспехи');
    expect(sheet.choices.some((c) => c.id.startsWith('class:fighter#equipment'))).toBe(false);
  });
  it('нельзя выполнить требование задним числом', () => {
    const b = barbarian(3);
    gain(b, 'cleric');
    gain(b, 'barbarian', {
      'class:barbarian#asi-4.choice': ['asi'],
      'class:barbarian#asi-4.abilities': ['wis', 'wis'],
    });
    const result = computeCharacter(b, catalog);
    expect(result.sheet.abilities.wis.score.total).toBe(14);
    expect(result.issues.some((i) => i.code === 'multiclass_requirement')).toBe(true);
  });
  it('бросок сохраняется, минимум хитов проверяется за каждый уровень', () => {
    const b = gain(makeBuild(TIEFLING_WIZARD), 'fighter');
    b.abilities.method = 'manual';
    b.abilities.base.con = 6;
    const row = b.levels[1];
    if (!row) throw Error();
    row.hitPoints = { method: 'roll', roll: 1 };
    expect(computeCharacter(b, catalog).sheet.hitPoints.max.total).toBe(5);
    row.hitPoints.roll = 11;
    expect(computeCharacter(b, catalog).issues.some((i) => i.code === 'level_hp')).toBe(true);
  });
});

describe('Проверки выбора при повышении', () => {
  it('порог 20 и требования к черте применяются до получения бонуса', () => {
    const b = barbarian(8);
    const at4 = b.levels[3],
      at8 = b.levels[7];
    if (!at4 || !at8) throw Error();
    at4.choices['class:barbarian#asi-4.abilities'] = ['str', 'str'];
    at8.choices['class:barbarian#asi-8.abilities'] = ['str', 'str'];
    expect(
      computeCharacter(b, catalog).issues.some((i) => i.code === 'ability_increase_limit'),
    ).toBe(true);
    at8.choices = {
      'class:barbarian#asi-8.choice': ['feat'],
      'class:barbarian#asi-8.feat': ['feat:wood-elf-magic'],
    };
    expect(computeCharacter(b, catalog).issues.some((i) => i.code === 'feat_requirement')).toBe(
      true,
    );
    at8.choices['class:barbarian#asi-8.feat'] = ['feat:tough'];
    const tough = computeCharacter(b, catalog);
    expect(tough.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(tough.sheet.hitPoints.max.total).toBe(93);
  });
  it('за уровень в книгу попадают только два новых заклинания', () => {
    const b = makeBuild({ ...TIEFLING_WIZARD, subclass: 'subclass:wizard-evocation' });
    gain(gain(b, 'wizard'), 'wizard');
    const row = b.levels[0];
    if (!row) throw Error();
    const list = [...catalog.entries.values()]
      .filter((e) => e.spell?.level === 2 && e.spell.classes.includes('class:wizard'))
      .map((e) => e.id);
    expect(list.length).toBeGreaterThanOrEqual(3);
    row.choices['class:wizard#spellbook'] = list.slice(0, 3);
    expect(
      computeCharacter(b, catalog).issues.some((i) => i.code === 'spellbook_progression'),
    ).toBe(true);
  });
  it('магия договора не складывается с обычными ячейками', () => {
    const b = makeBuild(TIEFLING_WIZARD);
    for (let i = 0; i < 17; i++) gain(b, 'warlock');
    const { sheet } = computeCharacter(b, catalog);
    expect(sheet.spellSlots.slice(0, 2)).toEqual([2, 0]);
    expect(sheet.pactSlots).toEqual({ count: 4, level: 5 });
    expect(
      sheet.choices.filter((c) => c.id.includes('mystic-arcanum')).map((c) => c.spell?.levels),
    ).toEqual([[6], [7], [8], [9]]);
  });
  it('бард получает два выбора компетентности и шесть заклинаний тайн магии', () => {
    const b = makeBuild({ ...TIEFLING_WIZARD, class: 'class:bard' });
    for (let i = 1; i < 18; i++) gain(b, 'bard');
    const { sheet } = computeCharacter(b, catalog);
    expect(sheet.choices.filter((c) => c.kind === 'expertise').map((c) => c.buildLevel)).toEqual([
      3, 10,
    ]);
    expect(
      sheet.choices
        .filter((c) => c.id.includes('magical-secrets'))
        .map((c) => c.spell?.levels.at(-1)),
    ).toEqual([5, 7, 9]);
    expect(sheet.choices.find((c) => c.id === 'class:bard#known')?.count).toBe(16);
  });
});
