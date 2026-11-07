import type { ArmorRules } from '@koster/shared';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { Collector } from '../collect/collector.ts';
import type { CharacterBuild } from '../model/build.ts';
import type { CharacterSheet, InventoryItem } from '../model/sheet.ts';
import type { GrantIndex } from './aggregate.ts';
import { computeArmorClass, markEquipped } from './combat.ts';
import { itemRules } from './equipment.ts';

// Что надето и что в руке (13.1): доспех надевается сам, если допустим; щит — если
// есть владение; основное оружие — первое оружие стартового снаряжения.

export interface Equipped {
  armor: { rules: ArmorRules; name: string; itemId: string } | null;
  shield: { bonus: number; name: string; itemId: string } | null;
  armorProficient: boolean;
}

export interface EquipInput {
  build: CharacterBuild;
  catalog: CatalogAccess;
  out: Collector;
  index: GrantIndex;
  inventory: InventoryItem[];
  abilities: CharacterSheet['abilities'];
}

const proficientWith = (index: GrantIndex, kind: string) => index.of(`armor.${kind}`).length > 0;

export function chooseEquipped(input: EquipInput): Equipped {
  const { build, catalog, out, index, inventory, abilities } = input;
  const armors: NonNullable<Equipped['armor']>[] = [];
  let shieldItem: Equipped['shield'] = null;
  for (const item of inventory) {
    const rules = itemRules(catalog, item.itemId);
    if (!rules || !item.itemId) continue;
    if (rules.armor) armors.push({ rules: rules.armor, name: item.name, itemId: item.itemId });
    if (rules.shield && !shieldItem)
      shieldItem = { bonus: rules.shield.armorClassBonus, name: item.name, itemId: item.itemId };
  }
  const choice = build.equipment.equipped;

  let shield: Equipped['shield'] = null;
  if (choice.shield === true) {
    shield = shieldItem;
    if (!shieldItem)
      out.issue('equip_missing', 'error', 'Щита нет в инвентаре', {
        path: 'equipment.equipped.shield',
      });
  } else if (choice.shield === 'auto' && shieldItem && proficientWith(index, 'shield')) {
    shield = shieldItem;
  }

  let armor: Equipped['armor'] = null;
  if (choice.armor === 'auto') {
    // Лучший КД среди доспехов, которыми есть владение, или без доспеха.
    const ac = (candidate: Equipped['armor']) =>
      computeArmorClass({
        index,
        state: { armor: candidate ? candidate.rules.category : 'none', shield: shield !== null },
        abilities,
        armor: candidate,
        shield,
      }).total;
    let best = ac(null);
    for (const candidate of armors) {
      if (!proficientWith(index, candidate.rules.category)) continue;
      const value = ac(candidate);
      if (value > best) {
        best = value;
        armor = candidate;
      }
    }
  } else if (choice.armor !== null) {
    armor = armors.find((candidate) => candidate.itemId === choice.armor) ?? null;
    if (!armor)
      out.issue('equip_missing', 'error', 'Выбранного доспеха нет в инвентаре', {
        path: 'equipment.equipped.armor',
      });
  }
  markEquipped(inventory, armor?.itemId ?? null, 'armor');
  markEquipped(inventory, shield?.itemId ?? null, 'shield');

  // Основное оружие.
  let main: string | null = null;
  if (choice.mainHand === 'auto') {
    main =
      inventory.find(
        (item) => itemRules(catalog, item.itemId)?.weapon && item.location === 'inventory',
      )?.itemId ?? null;
  } else if (choice.mainHand !== null) {
    main = choice.mainHand;
    if (!inventory.some((item) => item.itemId === main)) {
      out.issue('equip_missing', 'error', 'Выбранного оружия нет в инвентаре', {
        path: 'equipment.equipped.mainHand',
      });
      main = null;
    }
  }
  markEquipped(inventory, main, 'main_hand');
  const held = inventory.find((item) => item.itemId === main);
  if (held) held.isPrimaryAttack = true;

  const armorProficient = armor === null || proficientWith(index, armor.rules.category);
  const shieldProficient = shield === null || proficientWith(index, 'shield');
  return { armor, shield, armorProficient: armorProficient && shieldProficient };
}
