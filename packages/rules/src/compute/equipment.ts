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

function addItem(inventory: InventoryItem[], grant: Grant, catalog: CatalogAccess): void {
  const entry = grant.itemId ? catalog.get(grant.itemId) : undefined;
  if (entry) catalog.use(entry, `equipment.${entry.id}`);
  // Набор снаряжения раскладывается на содержимое: вес набора не указан, а у вещей есть.
  if (entry?.item && entry.item.contents.length > 0) {
    for (let n = 0; n < grant.quantity; n += 1) {
      for (const content of entry.item.contents) {
        addItem(
          inventory,
          {
            itemId: content.itemId,
            name: content.name,
            quantity: content.quantity,
            source: `${grant.source}: ${entry.nameRu}`,
          },
          catalog,
        );
      }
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
    itemId: grant.itemId,
    name: entry?.nameRu ?? grant.name,
    quantity: grant.quantity,
    location: 'inventory',
    isPrimaryAttack: false,
    weightLb: weight === null ? null : weight / bundle,
    source: grant.source,
  });
}

export function itemRules(catalog: CatalogAccess, itemId: string | null): ItemRules | null {
  if (!itemId) return null;
  const entry = catalog.get(itemId);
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
