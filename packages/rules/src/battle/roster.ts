import { parseDice } from '../compute/dice.ts';
import type { CharacterSheet, SheetSpell } from '../model/sheet.ts';
import type { TableRequest } from '@koster/shared';

// Никогда не включаем в сценарий текст из листа как код, разметку или ссылки.
function label(value: string) {
  return (
    Array.from(value.replace(/[<>[\]{}&|\s]+/gu, ' ').trim())
      .slice(0, 32)
      .join('') || 'Без имени'
  );
}
export interface BattleAction {
  name: string;
  icon: string;
  kind: 'attack' | 'heal' | 'missile' | 'manual' | 'save' | 'shield';
  save?: 'dex' | 'con';
  dc?: number;
  hit: number;
  count: number;
  sides: number;
  bonus: number;
  range: number;
  long?: number;
  type: string;
  ammo?: string;
  offhand?: boolean;
  level?: number;
  once?: boolean;
  free?: boolean;
  upcast?: boolean;
  effect?: 'slow' | 'guide' | 'faith';
  bonusSpell?: boolean;
  spent?: boolean;
  loading?: boolean;
}
type Action = BattleAction;
export interface Combatant {
  name: string;
  hp: number;
  max: number;
  ac: number;
  initiative: number;
  dex: number;
  con: number;
  attacks: number;
  actions: BattleAction[];
  enemy?: boolean;
  slots?: number[];
  pact?: { count: number; level: number } | undefined;
  ammo?: Record<string, number>;
  resist?: string[];
  immune?: string[];
  weak?: string[];
}
function spellAction(s: SheetSpell, sheet: CharacterSheet, local: boolean): Action {
  const source = sheet.spellcasting.find((c) => c.key === s.sourceKey);
  const mod = source?.ability ? sheet.abilities[source.ability].modifier : 0;
  const base: Action = {
    name: label(s.name),
    icon: 'spells',
    kind: 'manual',
    level: s.level,
    hit: source?.attackBonus?.total ?? 0,
    count: 0,
    sides: 0,
    bonus: 0,
    range: 0,
    type: '',
    once: s.mode === 'oncePerRest',
    free: s.level === 0 || s.mode === 'atWill' || s.mode === 'oncePerRest',
  };
  if (local) {
    if (s.spellId === 'spell:shield') return { ...base, kind: 'shield', icon: 'shield' };
    if (s.spellId === 'spell:healing-word' && source?.ability)
      return {
        ...base,
        kind: 'heal',
        icon: 'heart',
        range: 60,
        count: 1,
        sides: 4,
        bonus: mod,
        upcast: true,
        bonusSpell: true,
      };
    if (s.spellId === 'spell:shield-of-faith')
      return {
        ...base,
        kind: 'heal',
        icon: 'shield',
        range: 60,
        effect: 'faith',
        bonusSpell: true,
      };
    if (s.spellId === 'spell:guiding-bolt' && source?.attackBonus)
      return {
        ...base,
        kind: 'attack',
        icon: 'radiant',
        range: 120,
        count: 4,
        sides: 6,
        type: 'radiant',
        effect: 'guide',
        upcast: true,
      };
    if (s.spellId === 'spell:ray-of-frost' && source?.attackBonus)
      return {
        ...base,
        kind: 'attack',
        icon: 'cold',
        range: 60,
        count: 1 + [5, 11, 17].filter((n) => sheet.level >= n).length,
        sides: 8,
        type: 'cold',
        effect: 'slow',
      };
  }
  if (s.spellId === 'spell:magic-missile')
    return {
      ...base,
      kind: 'missile',
      icon: 'force',
      range: 120,
      count: 1,
      sides: 4,
      bonus: 1,
      type: 'force',
    };
  if (s.spellId === 'spell:cure-wounds' && source?.ability)
    return {
      ...base,
      kind: 'heal',
      icon: 'heart',
      range: 5,
      count: 1,
      sides: 8,
      bonus: mod,
      upcast: true,
    };
  const cantripDice = 1 + [5, 11, 17].filter((n) => sheet.level >= n).length;
  if (
    (s.spellId === 'spell:sacred-flame' || s.spellId === 'spell:poison-spray') &&
    source?.saveDc
  ) {
    const flame = s.spellId === 'spell:sacred-flame';
    return {
      ...base,
      kind: 'save',
      icon: flame ? 'fire' : 'spells',
      count: cantripDice,
      sides: flame ? 8 : 12,
      range: flame ? 60 : 10,
      type: flame ? 'radiant' : 'poison',
      save: flame ? 'dex' : 'con',
      dc: source.saveDc.total,
    };
  }
  if (s.spellId === 'spell:fire-bolt' && source?.attackBonus)
    return {
      ...base,
      kind: 'attack',
      icon: 'fire',
      range: 120,
      count: cantripDice,
      sides: 10,
      type: 'fire',
    };
  if (s.spellId === 'spell:inflict-wounds' && source?.attackBonus)
    return {
      ...base,
      kind: 'attack',
      icon: 'necrotic',
      range: 5,
      count: 3,
      sides: 10,
      type: 'necrotic',
      upcast: true,
    };
  return base;
}

export function fromSheet(s: CharacterSheet, local = false) {
  const actions: Action[] = [];
  const ammo: Record<string, number> = {};
  // Два одинаковых клинка могут лежать в одной стопке и давать одну запись Attack.
  const hands = [s.attacks.find((a) => a.isPrimary), s.attacks.find((a) => a.offHand)];
  for (const [index, a] of hands.entries()) {
    if (!a) continue;
    const offhand = index === 1;
    const damage = offhand ? a.bonusDamage : a.damage;
    if (!damage) continue;
    const roll = parseDice(damage.dice);
    if (!roll) continue;
    const melee = s.inventory.find((i) => i.stackId === a.stackId)?.melee;
    const ranged = !melee && a.range;
    const reach = /:(?:whip|glaive|halberd|pike|lance)$/.test(a.itemId) ? 10 : 5;
    const action: Action = {
      name: label(a.name) + (offhand ? ' · II' : ''),
      kind: 'attack',
      icon: ranged ? 'bow' : 'sword',
      hit: a.attackBonus.total,
      count: roll.count,
      sides: roll.sides,
      bonus: damage.bonus + roll.flat,
      type: damage.type ?? '',
      range: ranged ? ranged.normalFt : reach,
      long: ranged ? ranged.longFt : 0,
      offhand,
    };
    if (a.ammunition) {
      if (local && a.itemId.includes('crossbow')) action.loading = true;
      action.ammo = label(a.ammunition.name);
      ammo[action.ammo] = a.ammunition.quantity;
    }
    actions.push(action);
  }
  if (!actions.some((a) => !a.offhand))
    actions.unshift({
      name: 'Без оружия',
      icon: 'sword',
      kind: 'attack',
      hit: s.proficiencyBonus.total + s.abilities.str.modifier,
      count: 0,
      sides: 0,
      bonus: 1 + s.abilities.str.modifier,
      range: 5,
      type: 'bludgeoning',
    });
  const seen = new Set<string>();
  for (const spell of s.spells) {
    const key = spell.sourceKey + '/' + spell.spellId;
    if (spell.mode === 'spellbook' || seen.has(key)) continue;
    seen.add(key);
    actions.push(spellAction(spell, s, local));
  }
  const attacks = Math.max(
    1,
    ...s.classes.map(({ classId, level }) => {
      if (classId === 'class:fighter')
        return level >= 20 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
      return ['class:barbarian', 'class:paladin', 'class:monk', 'class:ranger'].includes(classId) &&
        level >= 5
        ? 2
        : 1;
    }),
  );
  return {
    name: label(s.name),
    hp: s.hitPoints.current,
    max: s.hitPoints.max.total,
    ac: s.armorClass.total,
    initiative: s.initiative.total,
    dex: s.savingThrows.dex.total.total,
    con: s.savingThrows.con.total.total,
    actions,
    attacks,
    slots: s.spellSlots,
    pact: s.pactSlots ?? undefined,
    ammo,
    resist: s.resistances.map((x) => x.value),
    immune: s.immunities.map((x) => x.value),
    weak: s.vulnerabilities.map((x) => x.value),
  };
}
export function roster(request: TableRequest, sheets: CharacterSheet[], local = false) {
  const units: Combatant[] = sheets.map((s) => fromSheet(s, local));
  if (request.sample)
    units.push({
      name: 'Лира',
      hp: 16,
      max: 16,
      ac: 13,
      initiative: 2,
      dex: 2,
      con: 4,
      attacks: 1,
      slots: [4, 2],
      actions: [
        {
          name: 'Кинжал',
          kind: 'attack',
          icon: 'sword',
          hit: 4,
          count: 1,
          sides: 4,
          bonus: 2,
          range: 5,
          type: 'piercing',
        },
        {
          name: 'Огненный снаряд',
          kind: 'attack',
          icon: 'fire',
          level: 0,
          free: true,
          hit: 5,
          count: 1,
          sides: 10,
          bonus: 0,
          range: 120,
          type: 'fire',
        },
        {
          name: 'Волшебная стрела',
          hit: 0,
          kind: 'missile',
          icon: 'force',
          level: 1,
          count: 1,
          sides: 4,
          bonus: 1,
          range: 120,
          type: 'force',
        },
        {
          name: 'Лечение ран',
          hit: 0,
          kind: 'heal',
          icon: 'heart',
          level: 1,
          count: 1,
          sides: 8,
          bonus: 3,
          range: 5,
          type: '',
          upcast: true,
        },
        {
          name: 'Священное пламя',
          icon: 'fire',
          kind: 'save',
          level: 0,
          free: true,
          save: 'dex',
          dc: 13,
          hit: 0,
          count: 1,
          sides: 8,
          bonus: 0,
          range: 60,
          type: 'radiant',
        },
      ] satisfies Action[],
    });
  for (const e of request.enemies)
    units.push({
      enemy: true,
      name: label(e.name),
      max: e.hp,
      hp: e.hp,
      ac: e.ac,
      initiative: e.initiative,
      dex: e.dex,
      con: e.con,
      attacks: 1,
      actions: [
        {
          name: 'Удар',
          icon: 'sword',
          kind: 'attack',
          hit: e.hit,
          count: e.dice,
          sides: e.sides,
          bonus: e.bonus,
          range: 5,
          type: 'slashing',
        },
      ],
    });
  return { version: 1, units, images: request.images };
}
