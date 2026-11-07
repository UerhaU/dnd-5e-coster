import { describe, expect, it } from 'vitest';
import type { EngineResult } from './model/sheet.ts';
import { errors, run } from './fixtures/helpers.ts';
import { CONTROL, type Expected } from './fixtures/characters.ts';

// Контрольный персонаж 1-го уровня на каждый из 13 классов (бриф 4.1, п. 7):
// сборки и расчёт вручную — fixtures/characters.ts.

function check(result: EngineResult, expected: Expected): void {
  expect(errors(result)).toEqual([]);
  const sheet = result.sheet;
  expect(sheet.hitPoints.max.total).toBe(expected.hp);
  expect(sheet.armorClass.total).toBe(expected.ac);
  expect(sheet.initiative.total).toBe(expected.initiative);
  expect(sheet.speed.walk?.total).toBe(expected.speed);
  expect(sheet.passivePerception.total).toBe(expected.passivePerception);
  for (const [ability, value] of Object.entries(expected.saves)) {
    expect(sheet.savingThrows[ability as 'str'].total.total, `спасбросок ${ability}`).toBe(value);
  }
  const attacks = Object.fromEntries(
    sheet.attacks.map((attack) => [attack.itemId, [attack.attackBonus.total, attack.damage?.text]]),
  );
  expect(attacks).toEqual(expected.attacks);
  if (expected.casting) {
    const casting = sheet.spellcasting.find((source) => source.kind !== 'innate');
    expect(casting?.saveDc?.total).toBe(expected.casting.dc);
    expect(casting?.attackBonus?.total).toBe(expected.casting.attack);
    expect(casting?.cantrips).toBe(expected.casting.cantrips);
    if (expected.casting.known !== undefined) expect(casting?.known).toBe(expected.casting.known);
    if (expected.casting.prepared !== undefined) {
      expect(casting?.prepared?.total).toBe(expected.casting.prepared);
    }
    if (expected.casting.spellbook !== undefined) {
      expect(casting?.spellbook).toBe(expected.casting.spellbook);
    }
  } else {
    expect(sheet.spellcasting.filter((source) => source.kind !== 'innate')).toEqual([]);
  }
  expect(sheet.spellSlots).toEqual([
    ...(expected.slots ?? []),
    ...Array(9 - (expected.slots ?? []).length).fill(0),
  ]);
  expect(result.canFinalize).toBe(true);
}

describe('контрольные персонажи 1-го уровня', () => {
  for (const [name, [input, expected]] of Object.entries(CONTROL)) {
    it(name, () => check(run(input), expected));
  }

  it('13 классов', () => {
    const classes = new Set(Object.values(CONTROL).map(([input]) => input.class));
    expect(classes.size).toBe(13);
  });
});
