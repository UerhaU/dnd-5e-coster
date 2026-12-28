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
  armor: { stackId: string; rules: ArmorRules; name: string; itemId: string } | null;
  shield: { stackId: string; bonus: number; name: string; itemId: string } | null;
  armorProficient: boolean;
  dualMelee: boolean;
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
    if (item.containerId) continue;
    const rules = itemRules(catalog, item.itemId, item.itemRevision);
    if (!rules || !item.itemId) continue;
    if (rules.armor) item.slotType = 'armor';
    if (rules.shield) item.slotType = 'shield';
    if (rules.weapon) {
      item.slotType = 'main_hand';
      const has = (id: string) => rules.weapon?.properties.some((p) => p.id === id);
      item.light = Boolean(has('light'));
      item.melee = rules.weapon.range === 'melee';
      item.grip = has('two_handed') ? 'two' : has('versatile') ? 'versatile' : 'one';
    }
    if (rules.armor)
      armors.push({
        stackId: item.stackId,
        rules: rules.armor,
        name: item.name,
        itemId: item.itemId,
      });
    if (
      rules.shield &&
      !shieldItem &&
      (!build.equipment.equipped.shieldStack ||
        build.equipment.equipped.shield !== true ||
        item.stackId === build.equipment.equipped.shieldStack)
    )
      shieldItem = {
        stackId: item.stackId,
        bonus: rules.shield.armorClassBonus,
        name: item.name,
        itemId: item.itemId,
      };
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

  // При явном выборе оружия автоматический щит уступает ему руку.
  const selected = inventory.find(
    (item) =>
      (item.stackId === choice.mainHand || item.itemId === choice.mainHand) &&
      item.slotType === 'main_hand',
  );
  if (choice.shield === 'auto' && (selected?.grip === 'two' || choice.twoHands || choice.offHand))
    shield = null;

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
    armor =
      armors.find(
        (candidate) => candidate.stackId === choice.armor || candidate.itemId === choice.armor,
      ) ?? null;
    if (!armor)
      out.issue('equip_missing', 'error', 'Выбранного доспеха нет в инвентаре', {
        path: 'equipment.equipped.armor',
      });
  }
  markEquipped(inventory, armor?.stackId ?? null, 'armor');
  markEquipped(inventory, shield?.stackId ?? null, 'shield');

  // Основное оружие.
  let main: string | null = null;
  if (choice.mainHand === 'auto') {
    main =
      inventory.find(
        (item) =>
          item.slotType === 'main_hand' &&
          (!(shield || choice.offHand) || item.grip !== 'two') &&
          (item.quantity > 1 ||
            (item.stackId !== choice.offHand && item.itemId !== choice.offHand)),
      )?.stackId ?? null;
  } else if (choice.mainHand !== null) {
    main = selected?.stackId ?? null;
    if (!selected) {
      out.issue('equip_missing', 'error', 'Выбранного оружия нет в инвентаре', {
        path: 'equipment.equipped.mainHand',
      });
      main = null;
    }
  }
  markEquipped(inventory, main, 'main_hand');
  const held = inventory.find((item) => item.stackId === main);
  if (held && main) {
    held.isPrimaryAttack = true;
    held.usingTwoHands =
      held.grip === 'two' || (held.grip === 'versatile' && Boolean(choice.twoHands));
    if (held.usingTwoHands && shield)
      out.issue('hands_busy', 'error', 'Для двуручного хвата снимите щит', {
        path: 'equipment.equipped.shield',
      });
  }
  if (choice.twoHands && (!main || held?.grip !== 'versatile'))
    out.issue('invalid_grip', 'error', 'Сменить хват можно только у универсального оружия', {
      path: 'equipment.equipped.mainHand',
    });

  let dualMelee = false;
  if (choice.offHand) {
    const other = inventory.find(
      (item) =>
        item.slotType === 'main_hand' &&
        (item.stackId === choice.offHand || item.itemId === choice.offHand),
    );
    const path = 'equipment.equipped.offHand';
    if (!other)
      out.issue('equip_missing', 'error', 'Оружия для второй руки нет в инвентаре', { path });
    else if (shield || held?.usingTwoHands || other.grip === 'two')
      out.issue('hands_busy', 'error', 'Вторая рука несовместима со щитом или двуручным хватом', {
        path,
      });
    else if (held === other && other.quantity < 2)
      out.issue('equip_quantity', 'error', 'Для двух рук нужны два экземпляра оружия', { path });
    else {
      markEquipped(inventory, other.stackId, 'off_hand');
      other.offHandHeld = true;
      dualMelee = Boolean(held?.melee && other.melee);
      if (
        held &&
        (!dualMelee || (!(held?.light && other.light) && !index.of('feature.dual-wielder').length))
      ) {
        out.issue(
          'off_hand_no_bonus',
          'warning',
          'Можно держать оба предмета, но для бонусной атаки нужны два лёгких оружия ближнего боя или подходящая черта',
          { path },
        );
      }
    }
  }
  const armorProficient = armor === null || proficientWith(index, armor.rules.category);
  const shieldProficient = shield === null || proficientWith(index, 'shield');
  return { armor, shield, dualMelee, armorProficient: armorProficient && shieldProficient };
}
