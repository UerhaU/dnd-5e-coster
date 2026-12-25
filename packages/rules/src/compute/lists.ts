import type { CastingGrant } from './spells.ts';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { Collector, GrantSource } from '../collect/collector.ts';
import type { CharacterSheet, Sourced } from '../model/sheet.ts';
import { idKey, keyId, skillIdOf, skillTarget } from '../model/targets.ts';
import { aggregateNumber, sourcesOf, type ConditionState, type GrantIndex } from './aggregate.ts';
import { bestMultiplier } from './proficiency.ts';

// Списки листа (раздел 16): владения, языки, особенности, ресурсы, сопротивления.

const ARMOR_NAMES: Record<string, string> = {
  light: 'Лёгкие доспехи',
  medium: 'Средние доспехи',
  heavy: 'Тяжёлые доспехи',
  shield: 'Щиты',
};
const WEAPON_GROUPS: Record<string, string> = {
  simple: 'Простое оружие',
  martial: 'Воинское оружие',
  improvised: 'Импровизированное оружие',
  firearms: 'Огнестрельное оружие',
};
const VEHICLES: Record<string, string> = { land: 'Наземный транспорт', water: 'Водный транспорт' };

function sourced(
  index: GrantIndex,
  prefix: string,
  name: (key: string) => string,
): Sourced<string>[] {
  return index
    .withPrefix(prefix)
    .map(([target, grants]) => ({
      value: name(target.slice(prefix.length)),
      sources: sourcesOf(grants),
    }))
    .sort((a, b) => a.value.localeCompare(b.value, 'ru'));
}

export function listProficiencies(
  index: GrantIndex,
  catalog: CatalogAccess,
): CharacterSheet['proficiencies'] {
  const entryName = (id: string) => catalog.get(id)?.nameRu ?? id;
  return {
    armor: sourced(index, 'armor.', (key) => ARMOR_NAMES[key] ?? key),
    weapons: sourced(index, 'weapon.', (key) => WEAPON_GROUPS[key] ?? entryName(keyId(key))),
    // `tool.all` — компетентность во всех инструментах, которыми есть владение.
    tools: index
      .withPrefix('tool.')
      .filter(([target]) => target !== 'tool.all')
      .map(([target, grants]) => {
        const own = bestMultiplier(grants).multiplier;
        const all = own >= 1 ? index.of('tool.all') : [];
        return {
          value: entryName(keyId(target.slice('tool.'.length))),
          sources: sourcesOf([...grants, ...all]),
          multiplier: bestMultiplier([...grants, ...all]).multiplier,
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'ru')),
    vehicles: sourced(index, 'vehicle.', (key) => VEHICLES[key] ?? key),
    languages: sourced(index, 'language.', (key) => entryName(`language:${key}`)),
  };
}

export function listTraits(
  index: GrantIndex,
): Pick<CharacterSheet, 'resistances' | 'immunities' | 'vulnerabilities' | 'conditionImmunities'> {
  const codes = (prefix: string) => sourced(index, prefix, (key) => key);
  return {
    resistances: codes('resistance.'),
    immunities: codes('immunity.'),
    vulnerabilities: codes('vulnerability.'),
    conditionImmunities: codes('condition_immunity.'),
  };
}

export function listFeatures(index: GrantIndex): CharacterSheet['features'] {
  return index.withPrefix('feature.').flatMap(([target, grants]) =>
    grants.map((grant) => {
      const value = grant.value as { name: string; level: number };
      return {
        key: target.slice('feature.'.length),
        name: value.name,
        sourceId: grant.sourceEntityId,
        level: value.level,
      };
    }),
  );
}

export function listResources(index: GrantIndex): CharacterSheet['resources'] {
  const result: CharacterSheet['resources'] = {};
  for (const [target, grants] of index.withPrefix('resource.')) {
    const grant = grants.at(-1);
    if (!grant) continue;
    result[target.slice('resource.'.length)] = {
      value: grant.value as number | string,
      sources: sourcesOf(grants),
    };
  }
  return result;
}

// Общие ячейки мультикласса, PHB 2014. Магия договора хранится отдельно.
const MULTICLASS_SLOTS = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
export function spellSlots(
  index: GrantIndex,
  state: ConditionState,
): Pick<CharacterSheet, 'spellSlots' | 'pactSlots'> {
  const casters = index
    .withPrefix('spellcasting.')
    .flatMap(([, grants]) => grants.map((g) => g.value as CastingGrant))
    .filter((c) => c.progression !== 'pact' && c.maxLevel > 0);
  const sum = (kind: CastingGrant['progression']) =>
    casters.reduce((n, c) => n + (c.progression === kind ? c.classLevel : 0), 0);
  const effective =
    sum('full') +
    Math.floor(sum('half') / 2) +
    Math.floor(sum('third') / 3) +
    Math.ceil(sum('artificer') / 2);
  const combined = casters.length > 1 ? MULTICLASS_SLOTS[effective - 1] : undefined;
  const slots = Array.from({ length: 9 }, (_, i) =>
    combined
      ? (combined[i] ?? 0)
      : (aggregateNumber(index.of(`spell_slots.${i + 1}`), '', state)?.total ?? 0),
  );
  const pact = index.of('pact_slots').at(-1)?.value as { count: number; level: number } | undefined;
  return { spellSlots: slots, pactSlots: pact ?? null };
}

/**
 * Одно и то же владение навыком или инструментом из двух источников: игрок выбирает
 * другое того же вида (PHB, раздел 9 документа движка). Выбор `dup#skill.history`.
 */
export function declareDuplicateReplacements(
  out: Collector,
  index: GrantIndex,
  fallback: GrantSource | null,
): void {
  for (const prefix of ['skill.', 'tool.'] as const) {
    const all = index.withPrefix(prefix).filter(([target]) => target !== 'skill.all');
    const proficient = all
      .filter(([, grants]) => bestMultiplier(grants).multiplier >= 1)
      .map(([target]) => target);
    for (const [target, grants] of all) {
      const sources = grants.filter((g) => g.operation === 'proficiency' && Number(g.value) >= 1);
      if (sources.length < 2) continue;
      const last = sources.at(-1);
      if (!last) continue;
      const source: GrantSource =
        fallback && !last
          ? fallback
          : {
              entityId: last.sourceEntityId,
              type: last.sourceType,
              title: last.sourceTitle,
              url: last.sourceUrl ?? null,
              level: 1,
            };
      const isSkill = prefix === 'skill.';
      out.choose(
        source,
        {
          id: `dup#${target}`,
          label: `Замена повторного владения: ${target}`,
          kind: isSkill ? 'skill' : 'tool',
          count: sources.length - 1,
          options: null,
          except: proficient.map((t) => (isSkill ? skillIdOf(t.slice(6)) : keyId(t.slice(5)))),
        },
        null,
      );
    }
  }
}

/** Компетентность — только для того, чем уже есть владение (`proficient:*`). */
export function checkExpertise(
  out: Collector,
  index: GrantIndex,
  answers: Map<string, string[]>,
): void {
  const trained = new Set<string>();
  for (const choice of out.choices) {
    if (choice.kind !== 'expertise') continue;
    for (const value of answers.get(choice.id) ?? []) {
      const target = value.startsWith('skill:') ? skillTarget(value) : `tool.${idKey(value)}`;
      if (trained.has(target))
        out.issue(
          'expertise_duplicate',
          'error',
          'Компетентность уже выбрана. Выберите другое владение',
          { path: `choices.${choice.id}` },
        );
      trained.add(target);
      const proficient = index
        .of(target)
        .some((grant) => grant.operation === 'proficiency' && Number(grant.value) >= 1);
      if (!proficient) {
        out.issue(
          'expertise_without_proficiency',
          'error',
          `${choice.label}: нет владения «${value}»`,
          {
            path: `choices.${choice.id}`,
          },
        );
      }
    }
  }
}
