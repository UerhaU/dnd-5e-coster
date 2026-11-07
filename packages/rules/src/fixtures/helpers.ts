import type { CatalogEntry, CatalogSnapshot } from '../model/catalog.ts';
import type { FeatureEffects } from '../model/choice.ts';
import {
  CHARACTER_BUILD_SCHEMA_VERSION,
  characterBuildSchema,
  type CharacterBuild,
  type ChoiceAnswers,
} from '../model/build.ts';
import type { EngineResult } from '../model/sheet.ts';
import { computeCharacter } from '../engine.ts';
import sample from './catalog-sample.json' with { type: 'json' };

// Помощники тестов: образец каталога (scripts/export-rules-fixture.mjs, каталог v18)
// и сборка персонажа 1-го уровня с понятными значениями по умолчанию.

const entries = new Map<string, CatalogEntry>(
  (sample.entries as unknown as CatalogEntry[]).map((entry) => [entry.id, entry]),
);

export const catalog: CatalogSnapshot = { entries, effects: [] };

/** Механика особенностей объекта из образца каталога (`rules.effects`). */
export function effectsOf(entityId: string): FeatureEffects[] {
  const entry = entries.get(entityId);
  // У заклинаний `rules.effects` — свои эффекты (spell-rules/v1), не механика особенностей.
  if (!entry || entry.category === 'spell' || entry.category === 'item') return [];
  return (entry.rules as { effects?: FeatureEffects[] } | null)?.effects ?? [];
}

/** Снимок, где у объектов нет записанной механики (`rules.effects` убраны). */
export function withoutEffects(ids: readonly string[]): CatalogSnapshot {
  const copy = new Map(entries);
  for (const id of ids) {
    const entry = copy.get(id);
    if (!entry) continue;
    const rules = { ...(entry.rules as Record<string, unknown>) };
    delete rules['effects'];
    copy.set(id, { ...entry, rules });
  }
  return { entries: copy, effects: [] };
}

export function ref(id: string): { id: string; revision: number } {
  const entry = entries.get(id);
  if (!entry) throw new Error(`Нет в образце каталога: ${id}`);
  return { id, revision: entry.revision };
}

export interface BuildInput {
  race: string;
  subrace?: string;
  background: string;
  class: string;
  subclass?: string;
  base: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>;
  method?: CharacterBuild['abilities']['method'];
  /** Выборы вне уровня (раса, предыстория). */
  choices?: ChoiceAnswers;
  /** Выборы 1-го уровня (класс). */
  classChoices?: ChoiceAnswers;
  equipment?: Partial<CharacterBuild['equipment']>;
  name?: string;
}

export function makeBuild(input: BuildInput): CharacterBuild {
  const build: CharacterBuild = {
    schemaVersion: CHARACTER_BUILD_SCHEMA_VERSION,
    name: input.name ?? 'Тест',
    playerName: 'Игрок',
    alignment: 'Нейтральный',
    sources: null,
    optionalRules: false,
    race: ref(input.race),
    subrace: input.subrace ? ref(input.subrace) : null,
    background: ref(input.background),
    abilities: {
      method: input.method ?? 'point_buy',
      base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8, ...input.base },
    },
    levels: [
      {
        level: 1,
        class: ref(input.class),
        subclass: input.subclass ? ref(input.subclass) : null,
        hitPoints: { method: 'max' },
        choices: input.classChoices ?? {},
      },
    ],
    choices: input.choices ?? {},
    equipment: {
      mode: 'standard',
      goldGp: null,
      equipped: { armor: 'auto', shield: 'auto', mainHand: 'auto' },
      ...input.equipment,
    },
  };
  return characterBuildSchema.parse(build);
}

export function run(input: BuildInput): EngineResult {
  return computeCharacter(makeBuild(input), catalog);
}

export function errors(result: EngineResult): string[] {
  return result.issues
    .filter((issue) => issue.severity === 'error')
    .map((issue) => `${issue.code}: ${issue.message}`);
}
