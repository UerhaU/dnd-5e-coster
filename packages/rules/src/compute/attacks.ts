import type { WeaponRules } from '@koster/shared';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { RuleGrant } from '../model/rule-grant.ts';
import type {
  AbilityKey,
  Attack,
  BreakdownPart,
  CharacterSheet,
  DamagePart,
  InventoryItem,
} from '../model/sheet.ts';
import { idKey } from '../model/targets.ts';
import {
  aggregateNumber,
  checkConditions,
  type ConditionState,
  type GrantIndex,
} from './aggregate.ts';
import { diceAverage, diceRange, formatDice, parseDice } from './dice.ts';
import { itemRules } from './equipment.ts';
import { modifierPart } from './proficiency.ts';

// Атаки оружием (раздел 14): характеристика, бонус атаки, урон и его диапазон.

/** Фильтр оружия для `weapon_ability` и `weapon_damage_die` (боевые искусства монаха). */
export interface WeaponFilter {
  categories?: ('simple' | 'martial')[];
  ranges?: ('melee' | 'ranged')[];
  itemIds?: string[];
  /** Оружие без этих свойств: монашеское — без `two_handed` и `heavy`. */
  excludeProperties?: string[];
}

export function weaponMatches(
  filter: WeaponFilter | undefined,
  itemId: string,
  weapon: WeaponRules,
): boolean {
  if (!filter) return true;
  const ids = filter.itemIds ?? [];
  const byId = ids.includes(itemId);
  const byCategory = filter.categories
    ? filter.categories.includes(weapon.category)
    : ids.length === 0;
  if (!byId && !byCategory) return false;
  if (filter.ranges && !filter.ranges.includes(weapon.range)) return false;
  if (!byId && filter.excludeProperties?.some((p) => weapon.properties.some((own) => own.id === p)))
    return false;
  return true;
}

export function isWeaponProficient(
  index: GrantIndex,
  itemId: string,
  weapon: WeaponRules,
): RuleGrant | null {
  return index.of(`weapon.${idKey(itemId)}`)[0] ?? index.of(`weapon.${weapon.category}`)[0] ?? null;
}

export function computeAttacks(
  inventory: InventoryItem[],
  catalog: CatalogAccess,
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
): Attack[] {
  const attacks: Attack[] = [];
  const primary = inventory.find((item) => item.isPrimaryAttack);
  const secondary = inventory.find((item) => item.offHandHeld);
  for (const item of inventory) {
    if (!item.itemId) continue;
    const weapon = itemRules(catalog, item.itemId, item.itemRevision)?.weapon;
    if (!weapon) continue;
    const attack = weaponAttack(
      item,
      item.itemId,
      weapon,
      index,
      {
        ...state,
        dueling:
          item.melee === true &&
          item.grip !== 'two' &&
          ((item === primary && !secondary) || (item === secondary && !primary)),
      },
      abilities,
      pb,
    );
    if (weapon.ammunitionItemId) {
      const ammo = inventory.filter((i) => i.itemId === weapon.ammunitionItemId);
      attack.ammunition = {
        name: catalog.get(weapon.ammunitionItemId)?.nameRu ?? 'Боеприпасы',
        quantity: ammo.reduce((sum, i) => sum + i.quantity, 0),
      };
      if (!attack.ammunition.quantity) attack.notes.push('Для выстрела нужны боеприпасы');
    }
    if (item.containerId) attack.notes.push('Перед атакой достаньте оружие из контейнера');
    if (item === secondary) {
      attack.offHand = true;
      if (
        state.dualMelee &&
        ((primary?.light && item.light) || index.of('feature.dual-wielder').length) &&
        attack.damage
      ) {
        const mod = abilities[attack.ability].modifier;
        const bonus = attack.damage.bonus - (state.twoWeaponStyle ? 0 : Math.max(0, mod));
        attack.bonusDamage = damagePart(attack.damage.dice, bonus, attack.damage.type);
      }
    }
    attacks.push(attack);
  }
  return attacks;
}

function weaponAttack(
  item: InventoryItem,
  itemId: string,
  weapon: WeaponRules,
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
): Attack {
  const has = (id: string) => weapon.properties.some((p) => p.id === id);
  const options = new Set<AbilityKey>([weapon.range === 'ranged' ? 'dex' : 'str']);
  if (has('finesse')) {
    options.add('str');
    options.add('dex');
  }
  for (const grant of index.of('weapon_ability')) {
    const value = grant.value as { ability: AbilityKey; when?: WeaponFilter };
    if (
      checkConditions(grant.conditions, state) === 'yes' &&
      weaponMatches(value.when, itemId, weapon)
    )
      options.add(value.ability);
  }
  const abilityOptions = [...options];
  const ability =
    item.preferredAbility && options.has(item.preferredAbility)
      ? item.preferredAbility
      : abilityOptions.reduce((best, key) =>
          abilities[key].modifier > abilities[best].modifier ? key : best,
        );
  const mod = abilities[ability].modifier;

  const proficiency = isWeaponProficient(index, itemId, weapon);
  const parts: BreakdownPart[] = [modifierPart(ability, abilities)];
  if (proficiency)
    parts.push({
      label: `Владение: ${proficiency.sourceTitle}`,
      value: pb,
      sourceId: proficiency.sourceEntityId,
      grantId: proficiency.id,
    });
  const rangeTarget = weapon.range === 'melee' ? 'melee_weapon' : 'ranged_weapon';
  const attackBonus = aggregateNumber(
    [...index.of('attack.weapon'), ...index.of(`attack.${rangeTarget}`)],
    `Бонус атаки: ${item.name}`,
    state,
    parts,
  ) ?? { label: `Бонус атаки: ${item.name}`, total: 0, parts };

  const damageBonus = aggregateNumber(
    [...index.of('damage.weapon'), ...index.of(`damage.${rangeTarget}`)],
    'Урон',
    state,
    [{ label: 'mod', value: mod }],
  );
  const bonus = damageBonus?.total ?? mod;
  let dice = weapon.damage?.dice ?? null;
  for (const grant of index.of('weapon_damage_die')) {
    const value = grant.value as { dice: string; when?: WeaponFilter };
    if (!weaponMatches(value.when, itemId, weapon)) continue;
    // `resource:martial_arts` — кость из столбца таблицы класса (растёт с уровнем).
    const formula = value.dice.startsWith('resource:')
      ? String(index.of(`resource.${value.dice.slice('resource:'.length)}`).at(-1)?.value ?? '')
      : value.dice;
    const alt = parseDice(formula);
    const own = dice ? parseDice(dice) : null;
    if (alt && (!own || diceAverage(alt) > diceAverage(own))) dice = formula;
  }
  const damage = dice ? damagePart(dice, bonus, weapon.damage?.type ?? null) : null;
  const versatileDice = weapon.properties.find((p) => p.id === 'versatile')?.dice ?? null;
  const twoHandBonus =
    versatileDice && state.dueling
      ? (aggregateNumber(
          [...index.of('damage.weapon'), ...index.of(`damage.${rangeTarget}`)],
          'Урон',
          { ...state, dueling: false },
          [{ label: 'mod', value: mod }],
        )?.total ?? mod)
      : bonus;
  const versatile = versatileDice
    ? damagePart(versatileDice, twoHandBonus, weapon.damage?.type ?? null)
    : null;
  const range = weapon.properties.find((p) => p.range)?.range ?? null;
  const notes = [...(damageBonus?.notes ?? []), ...(attackBonus.notes ?? [])];
  if (!proficiency) notes.push('Нет владения: бонус мастерства не добавляется');
  return {
    itemId,
    stackId: item.stackId,
    name: item.name,
    ability,
    abilityOptions,
    proficient: proficiency !== null,
    attackBonus,
    damage: item.usingTwoHands && versatile ? versatile : damage,
    versatile: item.usingTwoHands && versatile ? damage : versatile,
    usingTwoHands: Boolean(item.usingTwoHands),
    range,
    isPrimary: item.isPrimaryAttack,
    notes,
  };
}

export function damagePart(formula: string, bonus: number, type: string | null): DamagePart | null {
  const dice = parseDice(formula);
  if (!dice) return null;
  const { min, max } = diceRange(dice, bonus);
  return { dice: formula, bonus, type, min, max, text: formatDice(dice, bonus) };
}
