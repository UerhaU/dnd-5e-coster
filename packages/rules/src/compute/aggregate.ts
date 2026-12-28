import type { RuleCondition, RuleGrant } from '../model/rule-grant.ts';
import type { Breakdown, BreakdownPart } from '../model/sheet.ts';

// Общий свод выдач одной цели по правилам раздела 19: база → замены → «не меньше» →
// прибавки (группа суммирования — наибольшая) → предел. Каждый шаг — часть разбора.

export interface ConditionState {
  armor: 'none' | 'light' | 'medium' | 'heavy';
  shield: boolean;
  dualMelee?: boolean;
  dueling?: boolean;
  twoWeaponStyle?: boolean;
}

export type ConditionResult = 'yes' | 'no' | 'situational';

export function checkConditions(
  conditions: readonly RuleCondition[] | undefined,
  state: ConditionState,
): ConditionResult {
  let result: ConditionResult = 'yes';
  for (const condition of conditions ?? []) {
    switch (condition.kind) {
      case 'armor': {
        const ok =
          condition.state === 'any' ? state.armor !== 'none' : state.armor === condition.state;
        if (!ok) return 'no';
        break;
      }
      case 'shield':
        if (state.shield !== condition.equipped) return 'no';
        break;
      case 'text':
        if (
          condition.text === 'по оружию ближнего боя в каждой руке' &&
          state.dualMelee !== undefined
        ) {
          if (!state.dualMelee) return 'no';
          break;
        }
        if (
          condition.text === 'оружие в одной руке, в другой нет оружия' &&
          state.dueling !== undefined
        ) {
          if (!state.dueling) return 'no';
          break;
        }
        result = 'situational';
        break;
    }
  }
  return result;
}

export class GrantIndex {
  private readonly byTarget = new Map<string, RuleGrant[]>();
  /** Уровень персонажа: выдачи с `unlockLevel` выше не действуют. */
  readonly level: number;

  constructor(grants: readonly RuleGrant[], level: number) {
    this.level = level;
    for (const grant of grants) {
      if (grant.unlockLevel > level) continue;
      const list = this.byTarget.get(grant.target) ?? [];
      list.push(grant);
      this.byTarget.set(grant.target, list);
    }
  }

  of(target: string): RuleGrant[] {
    return this.byTarget.get(target) ?? [];
  }

  /** Цели с префиксом: `resistance.` → все сопротивления. */
  withPrefix(prefix: string): [string, RuleGrant[]][] {
    return [...this.byTarget.entries()].filter(([target]) => target.startsWith(prefix));
  }
}

const part = (grant: RuleGrant, value: number, label?: string): BreakdownPart => ({
  label: label ?? grant.sourceTitle,
  value,
  sourceId: grant.sourceEntityId,
  grantId: grant.id,
});

/**
 * Числовая цель. `initial` — части, посчитанные вызывающим (модификатор характеристики).
 * Возвращает `null`, если ни базы, ни частей нет (значение неизвестно, а не 0).
 */
export function aggregateNumber(
  grants: readonly RuleGrant[],
  label: string,
  state: ConditionState,
  initial: BreakdownPart[] = [],
): Breakdown | null {
  const active: RuleGrant[] = [];
  const notes: string[] = [];
  for (const grant of grants) {
    const check = checkConditions(grant.conditions, state);
    if (check === 'yes') active.push(grant);
    if (check === 'situational' && typeof grant.value === 'number') {
      const text = grant.conditions?.find((c) => c.kind === 'text');
      notes.push(
        `${signed(grant.value)} — ${grant.sourceTitle}${text && text.kind === 'text' ? `: ${text.text}` : ''}`,
      );
    }
  }
  const numeric = (grant: RuleGrant) => typeof grant.value === 'number';
  const ofOp = (op: RuleGrant['operation']) =>
    active.filter((g) => g.operation === op && numeric(g));

  const parts: BreakdownPart[] = [...initial];
  let total = initial.reduce((sum, p) => sum + p.value, 0);
  let known = initial.length > 0;

  const bases = ofOp('setBase');
  const replaces = ofOp('replace');
  const baseGrant = replaces.at(-1) ?? maxBy(bases);
  if (baseGrant) {
    total += baseGrant.value as number;
    parts.push(part(baseGrant, baseGrant.value as number));
    known = true;
  }
  for (const grant of ofOp('max')) {
    const value = grant.value as number;
    if (!known || value > total) {
      if (known)
        parts.push(part(grant, value - total, `${grant.sourceTitle} (не меньше ${value})`));
      else parts.push(part(grant, value));
      total = value;
      known = true;
    }
  }
  const groups = new Map<string, RuleGrant>();
  for (const grant of ofOp('add')) {
    if (grant.stackingGroup) {
      const prev = groups.get(grant.stackingGroup);
      if (!prev || (grant.value as number) > (prev.value as number))
        groups.set(grant.stackingGroup, grant);
      continue;
    }
    total += grant.value as number;
    parts.push(part(grant, grant.value as number));
    known = true;
  }
  for (const grant of groups.values()) {
    total += grant.value as number;
    parts.push(part(grant, grant.value as number));
    known = true;
  }
  for (const grant of ofOp('min')) {
    const value = grant.value as number;
    if (total > value) {
      parts.push(part(grant, value - total, `${grant.sourceTitle} (не больше ${value})`));
      total = value;
    }
  }
  if (!known) return null;
  const breakdown: Breakdown = { label, total, parts };
  if (notes.length > 0) breakdown.notes = notes;
  return breakdown;
}

function maxBy(grants: RuleGrant[]): RuleGrant | undefined {
  let best: RuleGrant | undefined;
  for (const grant of grants) {
    if (!best || (grant.value as number) > (best.value as number)) best = grant;
  }
  return best;
}

export function signed(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

/** Модификатор характеристики (раздел 10.2). */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Источники выдач цели — для владений и языков. */
export function sourcesOf(grants: readonly RuleGrant[]): string[] {
  return [...new Set(grants.map((grant) => grant.sourceEntityId))];
}
