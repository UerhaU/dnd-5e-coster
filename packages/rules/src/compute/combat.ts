import type { ArmorRules } from '@koster/shared';
import type { RuleGrant } from '../model/rule-grant.ts';
import type { Breakdown, BreakdownPart, CharacterSheet, InventoryItem } from '../model/sheet.ts';
import { ABILITY_NAMES } from './abilities.ts';
import {
  aggregateNumber,
  checkConditions,
  type ConditionState,
  type GrantIndex,
} from './aggregate.ts';
import { modifierPart } from './proficiency.ts';

// Боевые показатели (раздел 12): хиты, кости хитов, инициатива, скорости, КД, чувства.

export interface ClassLevelInfo {
  classId: string;
  title: string;
  hitDie: number;
  firstLevelHp: number;
  averageHp: number;
  hitPoints: { method: 'max' | 'average' | 'roll'; roll?: number };
}

export function computeHitPoints(
  levels: ClassLevelInfo[],
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
): Breakdown {
  const con = abilities.con.modifier;
  const parts: BreakdownPart[] = [];
  levels.forEach((level, i) => {
    let value: number;
    let label: string;
    if (i === 0) {
      value = level.firstLevelHp;
      label = `${level.title}, 1-й уровень: максимум к${level.hitDie}`;
    } else if (level.hitPoints.method === 'roll' && level.hitPoints.roll !== undefined) {
      value = level.hitPoints.roll;
      label = `${level.title}, уровень ${i + 1}: бросок к${level.hitDie}`;
    } else {
      value = level.averageHp;
      label = `${level.title}, уровень ${i + 1}: среднее к${level.hitDie}`;
    }
    parts.push({ label, value, sourceId: level.classId });
    if (value + con < 1) {
      parts.push({ label: `Минимум 1 хит на уровне ${i + 1}`, value: 1 - value - con });
    }
  });
  if (levels.length > 0) {
    parts.push({
      label: `Телосложение ${abilities.con.score.total} (${con >= 0 ? '+' : '−'}${Math.abs(con)}) × ${levels.length}`,
      value: con * levels.length,
    });
  }
  for (const grant of index.of('hp.per_level')) {
    if (typeof grant.value !== 'number') continue;
    parts.push({
      label: `${grant.sourceTitle} (${grant.value} × ${levels.length})`,
      value: grant.value * levels.length,
      sourceId: grant.sourceEntityId,
      grantId: grant.id,
    });
  }
  const result = aggregateNumber(index.of('hp.max'), 'Максимум хитов', state, parts) ?? {
    label: 'Максимум хитов',
    total: 0,
    parts,
  };
  // Минимум 1 хит за уровень (PHB) — при большом штрафе Телосложения.
  if (result.total < levels.length) result.total = levels.length;
  return result;
}

export function computeHitDice(index: GrantIndex): CharacterSheet['hitDice'] {
  return index
    .withPrefix('hit_dice.d')
    .map(([target, grants]) => ({
      die: Number(target.slice('hit_dice.d'.length)),
      total: grants.reduce((sum, g) => sum + (typeof g.value === 'number' ? g.value : 0), 0),
      spent: 0,
    }))
    .sort((a, b) => b.die - a.die);
}

export function computeInitiative(
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
): Breakdown {
  const parts: BreakdownPart[] = [modifierPart('dex', abilities)];
  // Проверка Ловкости без владения: «Мастер на все руки» (check.dex / check.all, ½).
  const half = [...index.of('check.dex'), ...index.of('check.all')].filter(
    (g) => g.operation === 'proficiency',
  );
  const best = half.reduce<RuleGrant | null>(
    (acc, g) => (!acc || Number(g.value) > Number(acc.value) ? g : acc),
    null,
  );
  if (best)
    parts.push({
      label: best.sourceTitle,
      value: Math.floor(Number(best.value) * pb),
      sourceId: best.sourceEntityId,
      grantId: best.id,
    });
  const adds = [
    ...index.of('initiative'),
    ...index.of('check.dex'),
    ...index.of('check.all'),
  ].filter((g) => g.operation === 'add');
  const resolved = adds.map((g) => {
    const value = g.value as { ability?: keyof typeof ABILITY_NAMES } | number;
    if (typeof value === 'object' && value.ability)
      return { ...g, value: abilities[value.ability].modifier };
    return g;
  });
  return (
    aggregateNumber(resolved, 'Инициатива', state, parts) ?? {
      label: 'Инициатива',
      total: 0,
      parts,
    }
  );
}

const SPEED_LABELS = {
  walk: 'ходьба',
  fly: 'полёт',
  swim: 'плавание',
  climb: 'лазание',
  burrow: 'копание',
} as const;

export function computeSpeeds(
  index: GrantIndex,
  state: ConditionState,
  armor: { rules: ArmorRules; name: string } | null,
  strength: number,
): CharacterSheet['speed'] {
  const walk = aggregateNumber(index.of('speed.walk'), 'Скорость: ходьба', state);
  if (walk && armor?.rules.strengthRequired && strength < armor.rules.strengthRequired) {
    walk.parts.push({
      label: `${armor.name}: Сила ниже ${armor.rules.strengthRequired}`,
      value: -10,
    });
    walk.total -= 10;
  }
  const result = { walk } as CharacterSheet['speed'];
  for (const kind of ['fly', 'swim', 'climb', 'burrow'] as const) {
    const grants = index
      .of(`speed.${kind}`)
      .map((g) => (g.value === 'walk' ? { ...g, value: walk?.total ?? 0 } : g));
    result[kind] = aggregateNumber(grants, `Скорость: ${SPEED_LABELS[kind]}`, state);
  }
  return result;
}

export interface AcFormula {
  base: number;
  abilities: (keyof typeof ABILITY_NAMES)[];
  dexMax?: number | null;
  /** Можно ли со щитом (Защита без доспехов монаха — нельзя). */
  shield: boolean;
}

export interface AcInput {
  index: GrantIndex;
  state: ConditionState;
  abilities: CharacterSheet['abilities'];
  armor: { rules: ArmorRules; name: string; itemId: string } | null;
  shield: { bonus: number; name: string; itemId: string } | null;
}

/** КД: одна лучшая базовая формула + щит + совместимые прибавки (12.6). */
export function computeArmorClass(input: AcInput): CharacterSheet['armorClass'] {
  const { index, state, abilities, armor, shield } = input;
  const dex = abilities.dex.modifier;
  const candidates: {
    id: string;
    total: number;
    parts: BreakdownPart[];
    shieldAllowed: boolean;
  }[] = [];
  if (armor) {
    const ac = armor.rules.armorClass;
    // Предел Ловкости выше доспешного: «Мастер средних доспехов» — +3 (`ac.armor_dex_max`).
    const raised = index
      .of('ac.armor_dex_max')
      .filter((grant) => checkConditions(grant.conditions, state) === 'yes')
      .reduce<RuleGrant | null>(
        (best, grant) => (best && Number(best.value) >= Number(grant.value) ? best : grant),
        null,
      );
    const dexMax =
      ac.dexMax !== null && raised && Number(raised.value) > ac.dexMax
        ? Number(raised.value)
        : ac.dexMax;
    const dexPart = ac.addDex ? (dexMax !== null ? Math.min(dex, dexMax) : dex) : 0;
    const parts: BreakdownPart[] = [{ label: armor.name, value: ac.base, sourceId: armor.itemId }];
    if (ac.addDex)
      parts.push({
        label: `Ловкость${dexMax !== null ? ` (не больше +${dexMax})` : ''}`,
        value: dexPart,
        ...(dexMax !== ac.dexMax && raised ? { sourceId: raised.sourceEntityId } : {}),
      });
    candidates.push({ id: armor.itemId, total: ac.base + dexPart, parts, shieldAllowed: true });
  } else {
    candidates.push({
      id: 'unarmored',
      total: 10 + dex,
      parts: [{ label: 'Без доспеха', value: 10 }, modifierPart('dex', abilities)],
      shieldAllowed: true,
    });
    for (const grant of index.of('ac.formula')) {
      if (checkConditions(grant.conditions, state) !== 'yes') continue;
      const formula = grant.value as AcFormula;
      if (shield && !formula.shield) continue;
      const parts: BreakdownPart[] = [
        {
          label: grant.sourceTitle,
          value: formula.base,
          sourceId: grant.sourceEntityId,
          grantId: grant.id,
        },
      ];
      let total = formula.base;
      for (const ability of formula.abilities) {
        let mod = abilities[ability].modifier;
        if (ability === 'dex' && formula.dexMax != null) mod = Math.min(mod, formula.dexMax);
        parts.push({ ...modifierPart(ability, abilities), value: mod });
        total += mod;
      }
      candidates.push({ id: grant.sourceEntityId, total, parts, shieldAllowed: formula.shield });
    }
  }
  const best = candidates.reduce((a, b) => (b.total > a.total ? b : a));
  const parts = [...best.parts];
  if (shield && best.shieldAllowed)
    parts.push({ label: shield.name, value: shield.bonus, sourceId: shield.itemId });
  const total = aggregateNumber(index.of('ac.bonus'), 'Класс Доспеха', state, parts) ?? {
    label: 'Класс Доспеха',
    total: 10,
    parts,
  };
  return { ...total, formula: best.id };
}

const SENSE_LABELS: Record<string, string> = {
  'sense.darkvision': 'Тёмное зрение',
  'sense.blindsight': 'Слепое зрение',
  'sense.tremorsense': 'Чувство вибрации',
  'sense.truesight': 'Истинное зрение',
};

export function computeSenses(index: GrantIndex, state: ConditionState): CharacterSheet['senses'] {
  const result: CharacterSheet['senses'] = {};
  for (const [target, grants] of index.withPrefix('sense.')) {
    const value = aggregateNumber(grants, SENSE_LABELS[target] ?? target, state);
    if (value) result[target.slice('sense.'.length)] = value;
  }
  return result;
}

export function equippedArmorState(armor: ArmorRules | null, shield: boolean): ConditionState {
  return { armor: armor ? armor.category : 'none', shield };
}

export function markEquipped(
  inventory: InventoryItem[],
  itemId: string | null,
  slot: InventoryItem['equipmentSlot'],
): void {
  if (!itemId) return;
  const item = inventory.find(
    (entry) =>
      (entry.stackId === itemId || entry.itemId === itemId) && entry.location === 'inventory',
  );
  if (!item) return;
  item.location = slot === 'main_hand' || slot === 'off_hand' ? 'held' : 'equipped';
  if (slot) item.equipmentSlot = slot;
}
