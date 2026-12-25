import { describe, expect, it } from 'vitest';
import { computeCharacter } from './engine.ts';
import { catalog, makeBuild } from './fixtures/helpers.ts';
import { CONTROL } from './fixtures/characters.ts';
import type { Equipped } from './model/build.ts';

function equip(patch: Partial<Equipped>) {
  const input = CONTROL['Воин (разновидность человека, солдат)'];
  if (!input) throw Error('Нет контрольного воина');
  const b = makeBuild(input[0]);
  Object.assign(b.equipment.equipped, patch);
  return computeCharacter(b, catalog);
}
describe('Щит, оружие и хват', () => {
  it('хват двумя руками освобождает место за счёт щита и меняет кость урона', () => {
    const one = equip({ mainHand: 'item:longsword' });
    expect(one.sheet.armorClass.total).toBe(19);
    expect(one.sheet.attacks.find((a) => a.isPrimary)?.damage?.text).toBe('1к8 + 3');
    const two = equip({ mainHand: 'item:longsword', twoHands: true });
    expect(two.canFinalize).toBe(true);
    expect(two.sheet.armorClass.total).toBe(17);
    expect(two.sheet.attacks.find((a) => a.isPrimary)?.damage?.text).toBe('1к10 + 3');
    expect(two.sheet.inventory.filter((i) => i.location === 'held')).toHaveLength(1);
  });
  it('при снятии кольчуги исчезает бонус Обороны', () => {
    const noArmor = equip({ armor: null, shield: false, mainHand: null });
    expect(noArmor.sheet.armorClass.total).toBe(11);
    expect(noArmor.sheet.attacks.some((a) => a.isPrimary)).toBe(false);
    expect(noArmor.sheet.attacks.length).toBeGreaterThan(1);
  });
  it('доспех нельзя использовать как оружие', () => {
    expect(
      equip({ mainHand: 'item:chain-mail' }).issues.some((i) => i.code === 'equip_missing'),
    ).toBe(true);
  });
  it('двуручное оружие или двуручный хват несовместимы со щитом', () => {
    for (const patch of [
      { mainHand: 'item:longsword', twoHands: true },
      { mainHand: 'item:light-crossbow' },
    ]) {
      const result = equip({ ...patch, shield: true });
      expect(result.issues.some((i) => i.code === 'hands_busy')).toBe(true);
      expect(result.canFinalize).toBe(false);
    }
  });
});
