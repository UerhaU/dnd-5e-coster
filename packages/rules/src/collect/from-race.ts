import { raceRulesSchema, type RaceRules } from '@koster/shared';
import type { CatalogEntry } from '../model/catalog.ts';
import type { ChoiceDef } from '../model/choice.ts';
import { idKey } from '../model/targets.ts';
import type { CatalogAccess } from './catalog-access.ts';
import type { Collector, GrantSource } from './collector.ts';
import { applyFeature } from './features.ts';

// race-rules/v1 → выдачи. Раса и разновидность складываются по правилу схемы:
// увеличения, владения, языки, сопротивления — сумма; размер, вид существа, скорости
// и тёмное зрение разновидности заменяют расовые; особенность разновидности с тем же
// названием, что у расы, заменяет расовую (race/v1).

const SPEEDS = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;

function sourceOf(entry: CatalogEntry, type: 'race' | 'subrace'): GrantSource {
  return { entityId: entry.id, type, title: entry.nameRu, url: entry.url, level: 1 };
}

/** Сумма увеличений характеристик варианта: «+2 и +1» → 3. */
function abilityTotal(rules: RaceRules): number {
  const option = rules.abilityScores?.[0];
  if (!option) return 0;
  const fixed = option.fixed.reduce((sum, item) => sum + item.amount, 0);
  const chosen = option.choices.reduce((sum, item) => sum + item.amount * item.count, 0);
  return fixed + chosen;
}

/**
 * Разновидность заменяет увеличение характеристик расы или добавляет к нему?
 * Данных об этом в race-rules/v1 нет (вопрос части Б). Предварительно: раса с полным
 * увеличением (+3 и больше: человек, тифлинг, драконорождённый) — разновидность
 * заменяет (разновидность человека, тифлинги SCAG); раса с +2 (дварф, эльф,
 * полурослик, гном) — разновидность добавляет свои +1 и обязательна.
 */
export function raceIsComplete(rules: RaceRules): boolean {
  return abilityTotal(rules) >= 3;
}

export function collectRace(
  out: Collector,
  catalog: CatalogAccess,
  race: CatalogEntry,
  subrace: CatalogEntry | null,
): void {
  const raceRules = catalog.rules(race, raceRulesSchema);
  const subRules = subrace ? catalog.rules(subrace, raceRulesSchema) : null;
  if (!raceRules) return;
  const raceSource = sourceOf(race, 'race');
  const subSource = subrace ? sourceOf(subrace, 'subrace') : null;

  // Увеличение характеристик.
  const replaceAbilities =
    subRules !== null && (subRules.abilityScores?.length ?? 0) > 0 && raceIsComplete(raceRules);
  if (!replaceAbilities) abilityScores(out, raceSource, raceRules);
  if (subSource && subRules) abilityScores(out, subSource, subRules);

  // Заменяемые поля: размер, вид, скорости, тёмное зрение.
  const pick = <T>(
    sub: T | null | undefined,
    base: T | null | undefined,
  ): [T | null, GrantSource] =>
    sub !== null && sub !== undefined && subSource ? [sub, subSource] : [base ?? null, raceSource];

  const [size, sizeSource] = pick(subRules?.size, raceRules.size);
  if (size && size.length === 1 && size[0]) {
    out.grant(sizeSource, 'size', 'setBase', size[0]);
  } else if (size && size.length > 1) {
    out.choose(sizeSource, sizeChoice(sizeSource.entityId, size), null);
  }
  const [creatureType, typeSource] = pick(subRules?.creatureType, raceRules.creatureType);
  out.grant(typeSource, 'creature_type', 'setBase', creatureType ?? 'humanoid');

  for (const kind of SPEEDS) {
    const [speed, speedSource] = pick(subRules?.speed[kind], raceRules.speed[kind]);
    if (speed !== null) out.grant(speedSource, `speed.${kind}`, 'setBase', speed);
  }
  const [darkvision, dvSource] = pick(subRules?.darkvisionFt, raceRules.darkvisionFt);
  if (darkvision !== null) out.grant(dvSource, 'sense.darkvision', 'max', darkvision);

  // Суммируемые поля.
  proficiencies(out, raceSource, raceRules);
  if (subSource && subRules) proficiencies(out, subSource, subRules);

  // Особенности только текстом: механика — из данных части Б (feature-effects/v1).
  const subFeatures = new Set(subrace?.race?.features ?? []);
  for (const feature of raceRules.textOnly) {
    if (subFeatures.has(feature)) continue;
    applyFeature(out, catalog, raceSource, feature, 1, null, true);
  }
  if (subSource && subRules) {
    for (const feature of subRules.textOnly) {
      applyFeature(out, catalog, subSource, feature, 1, null, true);
    }
  }
}

function sizeChoice(entityId: string, sizes: string[]): ChoiceDef {
  return {
    id: `${entityId}#size`,
    label: 'Размер',
    kind: 'option',
    count: 1,
    options: sizes,
    optionGrants: Object.fromEntries(
      sizes.map((size) => [
        size,
        {
          label: size,
          grants: [{ target: 'size', operation: 'setBase', value: size }],
          choices: [],
        },
      ]),
    ),
  };
}

function abilityScores(out: Collector, source: GrantSource, rules: RaceRules): void {
  const options = rules.abilityScores;
  if (options === null) {
    out.needsReview(source.entityId, 'Увеличение характеристик', 'не разобрано из текста');
    return;
  }
  if (options.length === 1 && options[0]) {
    applyAbilityOption(out, source, options[0], `${source.entityId}#ability`);
    return;
  }
  if (options.length > 1) {
    out.choose(
      source,
      {
        id: `${source.entityId}#ability.option`,
        label: 'Вариант увеличения характеристик',
        kind: 'option',
        count: 1,
        options: options.map((_, index) => String(index)),
        optionGrants: Object.fromEntries(
          options.map((option, index) => [
            String(index),
            {
              label: `Вариант ${index + 1}`,
              grants: option.fixed.map((item) => ({
                target: `ability.${item.ability}`,
                operation: 'add' as const,
                value: item.amount,
              })),
              choices: option.choices.map((choice, c) =>
                abilityChoiceDef(`${source.entityId}#ability.${index}.${c}`, choice),
              ),
            },
          ]),
        ),
      },
      null,
    );
  }
}

type AbilityOption = NonNullable<RaceRules['abilityScores']>[number];

export function applyAbilityOption(
  out: Collector,
  source: GrantSource,
  option: AbilityOption,
  idPrefix: string,
  max?: number,
): void {
  for (const item of option.fixed) {
    out.grant(source, `ability.${item.ability}`, 'add', item.amount);
  }
  option.choices.forEach((choice, index) => {
    out.choose(source, abilityChoiceDef(`${idPrefix}.${index}`, choice, max), null);
  });
}

export function abilityChoiceDef(
  id: string,
  choice: AbilityOption['choices'][number],
  max?: number,
): ChoiceDef {
  return {
    id,
    label: `+${choice.amount} к характеристике`,
    kind: 'ability',
    count: choice.count,
    options: choice.from ?? null,
    ...(choice.except.length > 0 ? { except: choice.except } : {}),
    amount: choice.amount,
    ...(max !== undefined ? { max } : {}),
  };
}

function proficiencies(out: Collector, source: GrantSource, rules: RaceRules): void {
  const id = source.entityId;
  for (const skill of rules.skills.fixed) {
    out.grant(source, `skill.${skill}`, 'proficiency', 1);
  }
  rules.skills.choices.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#skills.${index}`,
        label: 'Навыки',
        kind: 'skill',
        count: choice.count,
        options: choice.from ? choice.from.map((code) => `skill:${code}`) : null,
      },
      null,
    );
  });
  for (const weapon of rules.weapons) {
    out.grant(source, `weapon.${idKey(weapon)}`, 'proficiency', 1);
  }
  for (const armor of rules.armor) {
    out.grant(source, `armor.${armor}`, 'proficiency', 1);
  }
  for (const tool of rules.tools.fixed) {
    out.grant(source, `tool.${idKey(tool)}`, 'proficiency', 1);
  }
  rules.tools.choices.forEach((choice, index) => {
    out.choose(source, toolChoice(`${id}#tools.${index}`, choice), null);
  });
  (rules.proficiencyChoices ?? []).forEach((choice, index) => {
    out.choose(source, mixedChoice(`${id}#mixed.${index}`, choice), null);
  });
  for (const language of rules.languages.fixed) {
    out.grant(source, `language.${language}`, 'grant', true);
  }
  if (rules.languages.choose > 0) {
    out.choose(
      source,
      {
        id: `${id}#languages`,
        label: 'Языки',
        kind: 'language',
        count: rules.languages.choose,
        options: null,
      },
      null,
    );
  }
  for (const damage of rules.resistances) {
    out.grant(source, `resistance.${damage}`, 'grant', true);
  }
}

/** Выбор инструмента: из списка, из группы или из любых. */
export function toolChoice(
  id: string,
  choice: { count: number; from: string[] | null; group: string | null },
): ChoiceDef {
  const options = choice.from ?? (choice.group ? [`group:${choice.group}`] : null);
  return { id, label: 'Инструменты', kind: 'tool', count: choice.count, options };
}

/** Смешанный выбор «навык или инструмент» (`choices.ts` каталога). */
export function mixedChoice(
  id: string,
  choice: {
    count: number;
    from: ({ kind: 'skill' | 'tool'; id: string | null } | { kind: 'tool_group'; group: string })[];
  },
): ChoiceDef {
  const options = choice.from.map((option) => {
    if (option.kind === 'tool_group') return `group:${option.group}`;
    return option.id ?? `any:${option.kind}`;
  });
  return { id, label: 'Владения', kind: 'proficiency', count: choice.count, options };
}
