import { SKILLS } from '@koster/shared';
import type { RuleGrant } from '../model/rule-grant.ts';
import type { AbilityKey, Breakdown, BreakdownPart, CharacterSheet } from '../model/sheet.ts';
import { ABILITY_KEYS, ABILITY_NAMES } from './abilities.ts';
import { aggregateNumber, signed, type ConditionState, type GrantIndex } from './aggregate.ts';

// Бонус мастерства, спасброски, навыки, пассивное Восприятие (раздел 11).

/** Навык → характеристика (11.3). */
export const SKILL_ABILITY: Readonly<Record<string, AbilityKey>> = {
  athletics: 'str',
  acrobatics: 'dex',
  sleight_of_hand: 'dex',
  stealth: 'dex',
  arcana: 'int',
  history: 'int',
  investigation: 'int',
  nature: 'int',
  religion: 'int',
  animal_handling: 'wis',
  insight: 'wis',
  medicine: 'wis',
  perception: 'wis',
  survival: 'wis',
  deception: 'cha',
  intimidation: 'cha',
  performance: 'cha',
  persuasion: 'cha',
};

const SKILL_NAMES: Record<string, string> = Object.fromEntries(SKILLS.map((s) => [s.id, s.nameRu]));

export function computeProficiencyBonus(index: GrantIndex, state: ConditionState): Breakdown {
  return (
    aggregateNumber(index.of('proficiency_bonus'), 'Бонус мастерства', state) ?? {
      label: 'Бонус мастерства',
      total: 2,
      parts: [{ label: 'Уровень 1', value: 2 }],
    }
  );
}

/** Наибольший множитель владения среди выдач и источник, давший его. */
export function bestMultiplier(grants: readonly RuleGrant[]): {
  multiplier: number;
  grant: RuleGrant | null;
} {
  let best = { multiplier: 0, grant: null as RuleGrant | null };
  for (const grant of grants) {
    if (grant.operation !== 'proficiency' && grant.operation !== 'expertise') continue;
    const multiplier = typeof grant.value === 'number' ? grant.value : 1;
    if (multiplier > best.multiplier) best = { multiplier, grant };
  }
  return best;
}

function proficiencyPart(
  multiplier: number,
  grant: RuleGrant | null,
  pb: number,
): BreakdownPart | null {
  if (multiplier <= 0 || !grant) return null;
  const value = Math.floor(multiplier * pb);
  const kind =
    multiplier >= 2 ? 'Компетентность' : multiplier < 1 ? 'Половина бонуса мастерства' : 'Владение';
  return {
    label: `${kind}: ${grant.sourceTitle}`,
    value,
    sourceId: grant.sourceEntityId,
    grantId: grant.id,
  };
}

export function computeSavingThrows(
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
): CharacterSheet['savingThrows'] {
  const result = {} as CharacterSheet['savingThrows'];
  for (const key of ABILITY_KEYS) {
    const grants = [...index.of(`save.${key}`), ...index.of('save.all')];
    const { multiplier, grant } = bestMultiplier(grants);
    const parts: BreakdownPart[] = [modifierPart(key, abilities)];
    const prof = proficiencyPart(multiplier, grant, pb);
    if (prof) parts.push(prof);
    // `{ ability, min }` — модификатор характеристики, не меньше `min`: «Аура защиты».
    const adds = grants
      .filter((g) => g.operation === 'add')
      .map((g) => {
        const value = g.value as { ability?: AbilityKey; min?: number } | number;
        if (typeof value !== 'object' || !value.ability) return g;
        return { ...g, value: Math.max(abilities[value.ability].modifier, value.min ?? -99) };
      });
    const total = aggregateNumber(adds, `Спасбросок: ${ABILITY_NAMES[key]}`, state, parts);
    result[key] = { proficient: multiplier >= 1, total: total ?? { label: '', total: 0, parts } };
  }
  return result;
}

export function modifierPart(
  key: AbilityKey,
  abilities: CharacterSheet['abilities'],
): BreakdownPart {
  const ability = abilities[key];
  return {
    label: `${ABILITY_NAMES[key]} ${ability.score.total} (${signed(ability.modifier)})`,
    value: ability.modifier,
  };
}

export function computeSkills(
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
): CharacterSheet['skills'] {
  const result: CharacterSheet['skills'] = {};
  for (const [skill, ability] of Object.entries(SKILL_ABILITY)) {
    const own = [...index.of(`skill.${skill}`), ...index.of('skill.all')];
    const checks = [...index.of(`check.${ability}`), ...index.of('check.all')];
    let best = bestMultiplier(own);
    const checkBest = bestMultiplier(checks);
    if (checkBest.multiplier > best.multiplier) best = checkBest;
    const parts: BreakdownPart[] = [modifierPart(ability, abilities)];
    const prof = proficiencyPart(best.multiplier, best.grant, pb);
    if (prof) parts.push(prof);
    const adds = [...own, ...checks].filter((g) => g.operation === 'add');
    const label = `Навык: ${SKILL_NAMES[skill] ?? skill}`;
    const total = aggregateNumber(adds, label, state, parts) ?? { label, total: 0, parts };
    result[skill] = { ability, multiplier: best.multiplier, total };
  }
  return result;
}

/** Пассивное значение навыка (11.4): 10 + итог навыка + прибавки к пассивному. */
export function computePassive(
  skill: string,
  index: GrantIndex,
  state: ConditionState,
  skills: CharacterSheet['skills'],
): Breakdown {
  const total = skills[skill]?.total.total ?? 0;
  const parts: BreakdownPart[] = [
    { label: 'Основа', value: 10 },
    { label: skills[skill]?.total.label ?? skill, value: total },
  ];
  const label = `Пассивное: ${SKILL_NAMES[skill] ?? skill}`;
  return (
    aggregateNumber(index.of(`passive.${skill}`), label, state, parts) ?? {
      label,
      total: 10 + total,
      parts,
    }
  );
}
