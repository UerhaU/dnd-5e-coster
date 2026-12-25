import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { Collector, DeclaredChoice, GrantSource } from '../collect/collector.ts';
import { collectFeat } from '../collect/from-background.ts';
import type { CharacterBuild } from '../model/build.ts';
import { idKey, skillTarget } from '../model/targets.ts';
import { codeOf, isAllowed } from './options.ts';

// Разрешение выборов: ответ игрока проверяется (число, допустимость, повторы) и
// превращается в выдачи. Выборы могут порождать новые (черта, вариант особенности),
// поэтому список обходится до конца, пока растёт.

/** Выборы источника магии класса (`spells.ts`): их ответы читает расчёт заклинаний. */
const PLAN_CHOICE = /#(cantrips|known|spellbook|prepared)$/;

export interface ResolvedChoices {
  answers: Map<string, string[]>;
  /** Сколько выборов уже обработано: следующий вызов продолжит с этого места. */
  cursor: number;
}

export function answersFor(build: CharacterBuild, choice: DeclaredChoice): string[] | undefined {
  if (choice.buildLevel !== null) {
    const level = build.levels.find((row) => row.level === choice.buildLevel);
    const answer = level?.choices[choice.id];
    if (answer) return answer;
    // Старые сборки записывали все выборы класса в его первую строку.
    const first = build.levels.find((row) => row.class.id === level?.class.id);
    if (first?.choices[choice.id]) return first.choices[choice.id];
  }
  return build.choices[choice.id];
}

export function resolveChoices(
  out: Collector,
  catalog: CatalogAccess,
  build: CharacterBuild,
  state: ResolvedChoices,
): void {
  for (; state.cursor < out.choices.length; state.cursor += 1) {
    const choice = out.choices[state.cursor];
    if (!choice) continue;
    const answer = validateChoice(out, catalog, build, choice);
    state.answers.set(choice.id, answer);
    expandChoice(out, catalog, choice, answer);
  }
}

function validateChoice(
  out: Collector,
  catalog: CatalogAccess,
  build: CharacterBuild,
  choice: DeclaredChoice,
): string[] {
  const path = `choices.${choice.id}`;
  const raw = answersFor(build, choice) ?? [];
  if (raw.length === 0) {
    out.issue(
      'choice_incomplete',
      choice.upTo ? 'warning' : 'error',
      `Не сделан выбор: ${choice.label} (${choice.source.title})`,
      {
        path,
        sourceId: choice.sourceId,
      },
    );
    return [];
  }
  const valid: string[] = [];
  for (const value of raw) {
    if (!choice.allowRepeat && valid.includes(value)) {
      out.issue('choice_duplicate', 'error', `${choice.label}: «${value}» выбрано дважды`, {
        path,
      });
      continue;
    }
    if (!isAllowed(value, choice, (id) => catalog.get(id))) {
      out.issue('choice_invalid', 'error', `${choice.label}: «${value}» нельзя выбрать`, { path });
      continue;
    }
    const entry = catalog.get(value);
    if (entry) catalog.use(entry, path);
    valid.push(value);
  }
  if (raw.length > choice.count) {
    out.issue(
      'choice_too_many',
      'error',
      `${choice.label}: выбрано ${raw.length} из ${choice.count}`,
      { path },
    );
  } else if (raw.length < choice.count) {
    out.issue(
      'choice_incomplete',
      choice.upTo ? 'warning' : 'error',
      `${choice.label}: выбрано ${raw.length} из ${choice.count}`,
      { path, sourceId: choice.sourceId },
    );
  }
  return valid.slice(0, choice.count);
}

function expandChoice(
  out: Collector,
  catalog: CatalogAccess,
  choice: DeclaredChoice,
  answer: string[],
): void {
  const source: GrantSource = { ...choice.source, choiceId: choice.id };
  for (const value of answer) {
    switch (choice.kind) {
      case 'skill':
        out.grant(source, skillTarget(value), 'proficiency', 1);
        break;
      case 'expertise':
        if (value.startsWith('skill:')) out.grant(source, skillTarget(value), 'expertise', 2);
        else out.grant(source, `tool.${idKey(value)}`, 'expertise', 2);
        break;
      case 'tool':
        out.grant(source, `tool.${idKey(value)}`, 'proficiency', 1);
        break;
      case 'weapon':
        out.grant(source, `weapon.${idKey(value)}`, 'proficiency', 1);
        break;
      case 'language':
        out.grant(source, `language.${codeOf(value)}`, 'grant', true);
        break;
      case 'proficiency':
        if (value.startsWith('skill:')) out.grant(source, skillTarget(value), 'proficiency', 1);
        else out.grant(source, `tool.${idKey(value)}`, 'proficiency', 1);
        break;
      case 'ability':
        out.grant(source, `ability.${value}`, 'add', choice.amount ?? 1);
        break;
      case 'feat': {
        const entry = catalog.get(value);
        if (entry)
          collectFeat(
            out,
            catalog,
            entry,
            choice.id,
            choice.buildLevel ?? source.level,
            choice.buildLevel,
          );
        break;
      }
      case 'option':
      case 'ability_option': {
        const option = choice.optionGrants?.[value];
        if (!option) break;
        const optionSource = { ...source, title: `${source.title}: ${option.label}` };
        for (const spec of option.grants) out.effect(optionSource, spec, source.level);
        for (const nested of option.choices) out.choose(optionSource, nested, choice.buildLevel);
        break;
      }
      case 'spell':
        // Выбор особенности (заговор высшего эльфа) — выдача; выборы класса читает spells.ts.
        if (choice.spell && !PLAN_CHOICE.test(choice.id)) {
          out.grant(source, `spell.${idKey(value)}`, 'grant', {
            sourceKey: choice.spell.sourceKey,
            mode: choice.spell.mode,
            ...(choice.spell.ability ? { ability: choice.spell.ability } : {}),
          });
        }
        break;
      default:
        // equipment_* — читает ответы сам (equipment.ts).
        break;
    }
    for (const spec of choice.yields ?? []) {
      out.effect(
        source,
        { ...spec, target: spec.target.replace('{option}', codeOf(value)) },
        source.level,
      );
    }
  }
}
