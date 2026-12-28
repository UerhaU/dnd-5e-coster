import type { ClassRules, BackgroundRules, ItemRules } from '@koster/shared';
import { itemRulesSchema } from '@koster/shared';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { Collector, GrantSource } from '../collect/collector.ts';
import type { CatalogEntry } from '../model/catalog.ts';
import type { CharacterBuild } from '../model/build.ts';
import type { Breakdown, CharacterSheet, InventoryItem } from '../model/sheet.ts';

// Стартовое снаряжение, деньги и вес (раздел 13). Строки снаряжения класса — выборы
// `equipment_option` (вариант а/б) и `equipment_item` (предмет из группы).

/** Группа снаряжения класса → шаблон выбора предмета. */
const GROUP_PATTERNS: Record<string, string[]> = {
  simple_weapon: ['category:simple'],
  martial_weapon: ['category:martial'],
  simple_melee: ['group:simple_melee'],
  martial_melee: ['group:martial_melee'],
};

const equipmentId = (classId: string, row: number) => `${classId}#equipment.${row}`;
const partId = (classId: string, row: number, option: number, part: number) =>
  `${classId}#equipment.${row}.${option}.${part}`;

/** Шаг 1: выбор варианта каждой строки, где вариантов больше одного. */
export function declareEquipmentOptions(
  out: Collector,
  source: GrantSource,
  rules: ClassRules,
  buildLevel: number,
): void {
  rules.equipment.forEach((row, index) => {
    if (row.options.length < 2) return;
    out.choose(
      source,
      {
        id: equipmentId(source.entityId, index),
        label: `Снаряжение: ${row.options.map((o) => o.parts.map((p) => p.text).join(', ')).join(' или ')}`,
        kind: 'equipment_option',
        count: 1,
        options: row.options.map((_, option) => String(option)),
        equipment: row.options,
      },
      buildLevel,
    );
  });
}

/** Выбранный вариант строки (у строки без выбора — единственный). */
function chosenOption(
  rules: ClassRules,
  answers: Map<string, string[]>,
  classId: string,
  row: number,
): number | null {
  const line = rules.equipment[row];
  if (!line) return null;
  if (line.options.length === 1) return 0;
  const answer = answers.get(equipmentId(classId, row))?.[0];
  return answer === undefined ? null : Number(answer);
}

/** Шаг 2: выбор предметов из групп в выбранных вариантах. */
export function declareEquipmentItems(
  out: Collector,
  source: GrantSource,
  rules: ClassRules,
  answers: Map<string, string[]>,
  buildLevel: number,
): void {
  rules.equipment.forEach((line, row) => {
    const option = chosenOption(rules, answers, source.entityId, row);
    if (option === null) return;
    line.options[option]?.parts.forEach((part, index) => {
      if (part.itemId !== null || part.group === null) return;
      out.choose(
        source,
        {
          id: partId(source.entityId, row, option, index),
          label: `Снаряжение: ${part.text}`,
          kind: 'equipment_item',
          count: part.quantity,
          options: GROUP_PATTERNS[part.group] ?? [`group:${part.group}`],
          allowRepeat: true,
        },
        buildLevel,
      );
    });
  });
}

interface Grant {
  itemId: string | null;
  name: string;
  quantity: number;
  source: string;
}

export interface InventoryInput {
  build: CharacterBuild;
  catalog: CatalogAccess;
  out: Collector;
  answers: Map<string, string[]>;
  firstClass: { entry: CatalogEntry; rules: ClassRules } | null;
  background: { entry: CatalogEntry; rules: BackgroundRules } | null;
}

export interface InventoryResult {
  inventory: InventoryItem[];
  coins: CharacterSheet['coins'];
}

export function buildInventory(input: InventoryInput): InventoryResult {
  const { build, catalog, out, answers, firstClass, background } = input;
  const grants: Grant[] = [];
  const coins = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };

  if (build.equipment.mode === 'gold') {
    const gold = firstClass?.rules.startingGold;
    const range = gold ? goldRange(gold.dice, gold.multiplier) : null;
    if (!range) {
      out.issue('gold_unavailable', 'error', 'У класса нет стартового золота', {
        path: 'equipment.mode',
      });
    } else if (
      build.equipment.goldGp === null ||
      build.equipment.goldGp < range[0] ||
      build.equipment.goldGp > range[1]
    ) {
      out.issue('gold_range', 'error', `Стартовое золото — от ${range[0]} до ${range[1]} зм`, {
        path: 'equipment.goldGp',
      });
    } else {
      coins.gp += build.equipment.goldGp;
    }
  } else {
    if (firstClass) {
      const { entry, rules } = firstClass;
      rules.equipment.forEach((line, row) => {
        const option = chosenOption(rules, answers, entry.id, row);
        if (option === null) return;
        line.options[option]?.parts.forEach((part, index) => {
          if (part.itemId !== null) {
            grants.push({
              itemId: part.itemId,
              name: part.text,
              quantity: part.quantity,
              source: entry.nameRu,
            });
            return;
          }
          for (const itemId of answers.get(partId(entry.id, row, option, index)) ?? []) {
            grants.push({ itemId, name: part.text, quantity: 1, source: entry.nameRu });
          }
        });
      });
    }
    if (background) {
      for (const item of background.rules.equipment.items) {
        grants.push({
          itemId: item.itemId,
          name: item.text,
          quantity: item.quantity,
          source: background.entry.nameRu,
        });
      }
      const cp = background.rules.equipment.coinsCp ?? 0;
      coins.gp += Math.floor(cp / 100);
      coins.sp += Math.floor((cp % 100) / 10);
      coins.cp += cp % 10;
    }
  }

  const inventory: InventoryItem[] = [];
  for (const grant of grants) addItem(inventory, grant, catalog);
  applyInventoryActions(input, inventory, coins);
  for (const item of inventory) {
    if (item.containerId) item.location = 'container';
    const limit = item.itemId ? limits.get(item.itemId) : undefined;
    if (limit && item.quantity === 1) item.storage = containerLoad(inventory, item.stackId, limit);
  }
  return { inventory, coins };
}

/** «4d4» × 10 → [40, 160]. */
export function goldRange(dice: string, multiplier: number): [number, number] | null {
  const match = /^(\d+)d(\d+)$/.exec(dice);
  if (!match) return null;
  const count = Number(match[1]);
  const sides = Number(match[2]);
  return [count * multiplier, count * sides * multiplier];
}

function addItem(
  inventory: InventoryItem[],
  grant: Grant,
  catalog: CatalogAccess,
  revision?: number,
): void {
  const entry = grant.itemId ? catalog.item(grant.itemId, revision) : undefined;
  if (entry) catalog.use(entry, `equipment.${entry.id}`);
  // Набор снаряжения раскладывается на содержимое: вес набора не указан, а у вещей есть.
  if (entry?.item && entry.item.contents.length > 0) {
    for (const content of entry.item.contents) {
      addItem(
        inventory,
        {
          itemId: content.itemId,
          name: content.name,
          quantity: content.quantity * grant.quantity,
          source: `${grant.source}: ${entry.nameRu}`,
        },
        catalog,
      );
    }
    return;
  }
  const bundle = entry?.item?.quantity ?? 1;
  const weight = entry?.item?.weightLb ?? null;
  const existing = inventory.find(
    (item) => item.itemId !== null && item.itemId === grant.itemId && item.source === grant.source,
  );
  if (existing) {
    existing.quantity += grant.quantity;
    return;
  }
  inventory.push({
    stackId: `initial:${inventory.length}:${grant.itemId ?? 'other'}`,
    ...(entry ? { itemRevision: entry.revision } : {}),
    itemId: grant.itemId,
    name: entry?.nameRu ?? grant.name,
    quantity: grant.quantity,
    location: 'inventory',
    isPrimaryAttack: false,
    weightLb: weight === null ? null : weight / bundle,
    source: grant.source,
  });
}

export function itemRules(
  catalog: CatalogAccess,
  itemId: string | null,
  revision?: number,
): ItemRules | null {
  if (!itemId) return null;
  const entry = catalog.item(itemId, revision);
  if (!entry || entry.rules === null) return null;
  const parsed = itemRulesSchema.safeParse(entry.rules);
  return parsed.success ? parsed.data : null;
}

const SIZE_STEPS: Record<string, number> = {
  tiny: -1,
  small: 0,
  medium: 0,
  large: 1,
  huge: 2,
  gargantuan: 3,
};

export function computeWeight(
  inventory: InventoryItem[],
  coins: CharacterSheet['coins'],
  strength: number,
  size: string | null,
  extraSteps: number,
): CharacterSheet['weight'] {
  const parts: Breakdown['parts'] = [];
  let total = 0;
  let unknown = 0;
  for (const item of inventory) {
    if (item.weightLb === null) {
      unknown += 1;
      continue;
    }
    const value = round(item.weightLb * item.quantity);
    if (value === 0) continue;
    parts.push({
      label: `${item.name} × ${item.quantity}`,
      value,
      ...(item.itemId ? { sourceId: item.itemId } : {}),
    });
    total += value;
  }
  const coinCount = coins.cp + coins.sp + coins.ep + coins.gp + coins.pp;
  if (coinCount > 0) {
    const value = round(coinCount / 50);
    parts.push({ label: `Монеты: ${coinCount}`, value });
    total += value;
  }
  const steps = (SIZE_STEPS[size ?? 'medium'] ?? 0) + extraSteps;
  const multiplier = steps < 0 ? 0.5 : 2 ** steps;
  const capacity = strength * 15 * multiplier;
  return {
    total: { label: 'Вес снаряжения, фунтов', total: round(total), parts },
    capacity: {
      label: 'Грузоподъёмность, фунтов',
      total: capacity,
      parts: [
        { label: `Сила ${strength} × 15`, value: strength * 15 },
        ...(multiplier !== 1
          ? [{ label: `Множитель размера × ${multiplier}`, value: capacity - strength * 15 }]
          : []),
      ],
    },
    pushDragLift: strength * 30 * multiplier,
    unknownWeightItems: unknown,
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

// Basic Rules 2014, Equipment, Container Capacity. Проверяем вес, объёма вещей в каталоге нет.
const limits = new Map<string, number>([
  ['item:backpack', 30],
  ['item:sack', 30],
  ['item:pouch', 6],
  ['item:basket', 40],
  ['item:chest', 300],
]);
function containerLoad(items: InventoryItem[], id: string, limitLb: number) {
  const contents = items.filter((i) => i.containerId === id);
  return {
    limitLb,
    count: contents.length,
    weightLb: round(contents.reduce((sum, i) => sum + (i.weightLb ?? 0) * i.quantity, 0)),
    incomplete: contents.some((i) => i.weightLb === null),
  };
}

type Wallet = CharacterSheet['coins'];
const coinsByValue = [
  ['pp', 1000],
  ['gp', 100],
  ['ep', 50],
  ['sp', 10],
  ['cp', 1],
] as const;
export function copperValue(coins: Wallet) {
  return coinsByValue.reduce((sum, [key, value]) => sum + coins[key] * value, 0);
}

// Сначала платим без размена. При необходимости меняем одну наименьшую
// оставшуюся крупную монету и возвращаем сдачу. Сохранение само монеты не меняет.
function pay(coins: Wallet, cost: number) {
  let remaining = cost;
  for (const [key, value] of coinsByValue) {
    const count = Math.min(coins[key], Math.floor(remaining / value));
    coins[key] -= count;
    remaining -= count * value;
  }
  if (!remaining) return;
  const larger = [...coinsByValue]
    .reverse()
    .find(([key, value]) => coins[key] > 0 && value > remaining);
  if (!larger) throw new Error('В кошельке недостаточно средств для размена');
  coins[larger[0]]--;
  let change = larger[1] - remaining;
  for (const [key, value] of coinsByValue) {
    coins[key] += Math.floor(change / value);
    change %= value;
  }
}

/** Цены, доступность, количество и вес вычисляем заново по данным каталога.
 * Каждая операция относится к конкретной стопке. Изменения не затрагивают исходную сборку. */
function applyInventoryActions(
  { build, catalog, out }: InventoryInput,
  inventory: InventoryItem[],
  coins: Wallet,
) {
  const actions = build.equipment.inventoryActions ?? [];
  for (const [number, action] of actions.entries()) {
    const path = `equipment.inventoryActions.${number}`;
    const fail = (message: string) => out.issue('inventory_action', 'error', message, { path });
    if (action.action === 'treasure') {
      const { name, weightLb, source } = action.data;
      inventory.push({
        stackId: `treasure:${number}`,
        name,
        weightLb,
        source,
        quantity: action.quantity,
        treasure: action.data,
        itemId: null,
        location: 'inventory',
        isPrimaryAttack: false,
      });
    } else if (action.action === 'buy') {
      const entry = catalog.item(action.ref.id, action.ref.revision);
      if (!entry?.item) return fail('В каталоге нет этой версии купленного предмета');
      const { costCp, optionalRule, quantity } = entry.item;
      if (optionalRule && !build.optionalRules)
        return fail('Нужно разрешение мастера на вариант правил');
      if (costCp === null || costCp !== action.priceCp || entry.revision !== action.ref.revision)
        return fail('Нет подтверждённой цены этой версии предмета');
      const total = costCp * action.quantity;
      if (!Number.isSafeInteger(total) || total > copperValue(coins))
        return fail('В кошельке не хватает монет');
      const bought: InventoryItem[] = [];
      addItem(
        bought,
        {
          itemId: entry.id,
          name: entry.nameRu,
          quantity: quantity * action.quantity,
          source: 'Покупка',
        },
        catalog,
        entry.revision,
      );
      if (!bought.length) return fail('Не удалось получить предмет');
      pay(coins, total);
      bought.forEach((item, i) => inventory.push({ ...item, stackId: `purchase:${number}:${i}` }));
    } else {
      const item = inventory.find((i) => i.stackId === action.stack);
      if (!item) return fail('Стопка больше не существует');
      switch (action.action) {
        case 'editTreasure': {
          if (!item.treasure) return fail('Можно исправить только собственную запись о ценности');
          if (item.containerId && item.weightLb !== action.data.weightLb)
            return fail('Перед исправлением веса выньте ценность из контейнера');
          const { name, source, weightLb } = action.data;
          Object.assign(item, { name, source, weightLb, treasure: action.data });
          break;
        }
        case 'move': {
          if (action.container === null) {
            delete item.containerId;
            break;
          }
          const target = inventory.find((t) => t.stackId === action.container);
          const limit = target?.itemId ? limits.get(target.itemId) : undefined;
          if (
            !target ||
            target === item ||
            target.quantity !== 1 ||
            !limit ||
            target.containerId ||
            inventory.some((t) => t.containerId === item.stackId)
          )
            return fail(
              'Выберите отдельный свободный контейнер. Вложение заполненных контейнеров недоступно',
            );
          const load = containerLoad(
            inventory.filter((i) => i !== item),
            target.stackId,
            limit,
          );
          if (round(load.weightLb + (item.weightLb ?? 0) * item.quantity) > limit)
            return fail('Превышена вместимость контейнера по весу');
          item.containerId = target.stackId;
          break;
        }
        case 'attackAbility':
          if (action.ability) item.preferredAbility = action.ability;
          else delete item.preferredAbility;
          break;
        case 'pin':
          item.pinned = action.pinned;
          break;
        case 'rename':
          if (item.treasure) item.treasure = { ...item.treasure, name: action.name };
          item.originalName ??= item.name;
          item.name = action.name;
          break;
        case 'split':
          if (action.quantity >= item.quantity)
            return fail('После разделения в каждой стопке должна остаться хотя бы одна вещь');
          item.quantity -= action.quantity;
          inventory.push({
            ...item,
            pinned: false,
            stackId: `split:${number}`,
            quantity: action.quantity,
          });
          break;
        case 'merge': {
          const target = inventory.find((i) => i.stackId === action.into);
          if (
            !target ||
            target === item ||
            !item.itemId ||
            target.itemId !== item.itemId ||
            target.itemRevision !== item.itemRevision ||
            target.name !== item.name ||
            target.source !== item.source ||
            target.containerId !== item.containerId ||
            target.preferredAbility !== item.preferredAbility ||
            inventory.some(
              (t) => t.containerId === target.stackId || t.containerId === item.stackId,
            ) ||
            target.weightLb !== item.weightLb
          )
            return fail('Объединять можно только одинаковые вещи одного происхождения');
          if (item.pinned) target.pinned = true;
          target.quantity += item.quantity;
          inventory.splice(inventory.indexOf(item), 1);
          break;
        }
        case 'discard':
          if (item.treasure?.protected)
            return fail('Чтобы выбросить ценность, сначала снимите защиту');
          if (inventory.some((t) => t.containerId === item.stackId))
            return fail('Сначала выньте содержимое контейнера');
          if (action.quantity > item.quantity) return fail('В стопке меньше предметов');
          item.quantity -= action.quantity;
          if (!item.quantity) inventory.splice(inventory.indexOf(item), 1);
      }
    }
  }
}
