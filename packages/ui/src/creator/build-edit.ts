import type { CatalogRef, CharacterBuild, CharacterSheet } from '@koster/rules';

// Правка сборки конструктором (часть Г2). Только ввод игрока: числа листа не считаются
// здесь, их возвращает движок (`/preview`). Функции чистые: старую сборку не меняют.

export type SheetChoice = CharacterSheet['choices'][number];

export const BUILD_SCHEMA_VERSION = 'character-build/v1';

/** Пустой черновик: закуп 27 очков с базой 8 у всех характеристик (раздел 10.1). */
export function emptyBuild(): CharacterBuild {
  return {
    schemaVersion: BUILD_SCHEMA_VERSION,
    name: '',
    playerName: '',
    alignment: null,
    sources: null,
    optionalRules: false,
    race: null,
    subrace: null,
    background: null,
    abilities: {
      method: 'point_buy',
      base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
    },
    levels: [],
    choices: {},
    equipment: {
      mode: 'standard',
      goldGp: null,
      equipped: { armor: 'auto', shield: 'auto', mainHand: 'auto' },
    },
  };
}

/** Чьи выборы хранятся в строке 1-го уровня (Р36): класса и подкласса. */
function levelOwners(build: CharacterBuild): string[] {
  const row = build.levels[0];
  if (!row) return [];
  return [row.class.id, ...(row.subclass ? [row.subclass.id] : [])];
}

const ownedBy = (id: string, owners: readonly string[]) =>
  owners.some((owner) => id.startsWith(`${owner}#`));

/** Ответ на выбор: из строки уровня или из общих выборов (как читает движок). */
export function answerOf(build: CharacterBuild, choiceId: string): string[] {
  return build.levels[0]?.choices[choiceId] ?? build.choices[choiceId] ?? [];
}

/** Записать ответ: выборы класса и подкласса — в строку уровня, остальные — в общие. */
export function setAnswer(
  build: CharacterBuild,
  choiceId: string,
  values: string[],
): CharacterBuild {
  const row = build.levels[0];
  if (row && ownedBy(choiceId, levelOwners(build))) {
    return {
      ...build,
      levels: [
        { ...row, choices: { ...row.choices, [choiceId]: values } },
        ...build.levels.slice(1),
      ],
    };
  }
  return { ...build, choices: { ...build.choices, [choiceId]: values } };
}

/**
 * Ключи выборов, которые принадлежат источникам `owners`, и всё, что из них выросло:
 * черта, выбранная расой, объявляет свои выборы (`feat:…#…`).
 */
function keysOwnedBy(answers: Record<string, string[]>, owners: readonly string[]): string[] {
  const all = new Set(owners);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [key, values] of Object.entries(answers)) {
      if (!ownedBy(key, [...all])) continue;
      for (const value of values) {
        if (value.startsWith('feat:') && !all.has(value)) {
          all.add(value);
          grew = true;
        }
      }
    }
  }
  return Object.keys(answers).filter((key) => ownedBy(key, [...all]));
}

function withoutKeys(answers: Record<string, string[]>, keys: readonly string[]) {
  return Object.fromEntries(Object.entries(answers).filter(([key]) => !keys.includes(key)));
}

/** Сделанные выборы листа, которые пропадут вместе с источниками `owners`. */
export function answeredOf(
  choices: readonly SheetChoice[],
  build: CharacterBuild,
  owners: readonly string[],
): SheetChoice[] {
  const keys = new Set([
    ...keysOwnedBy(build.choices, owners),
    ...keysOwnedBy(build.levels[0]?.choices ?? {}, owners),
  ]);
  return choices.filter((choice) => keys.has(choice.id) && choice.answered.length > 0);
}

/** Сменить расу: разновидность и выборы прежней расы сбрасываются (раздел 21.7). */
export function setRace(build: CharacterBuild, race: CatalogRef | null): CharacterBuild {
  const owners = [build.race?.id, build.subrace?.id].filter((id): id is string => Boolean(id));
  return {
    ...build,
    race,
    subrace: null,
    choices: withoutKeys(build.choices, keysOwnedBy(build.choices, owners)),
  };
}

export function setSubrace(build: CharacterBuild, subrace: CatalogRef | null): CharacterBuild {
  const owners = build.subrace ? [build.subrace.id] : [];
  return {
    ...build,
    subrace,
    choices: withoutKeys(build.choices, keysOwnedBy(build.choices, owners)),
  };
}

export function setBackground(
  build: CharacterBuild,
  background: CatalogRef | null,
): CharacterBuild {
  const owners = build.background ? [build.background.id] : [];
  return {
    ...build,
    background,
    choices: withoutKeys(build.choices, keysOwnedBy(build.choices, owners)),
  };
}

/**
 * Сменить класс: строка 1-го уровня создаётся заново — подкласс, навыки класса,
 * заклинания и снаряжение класса сбрасываются; старые выдачи не остаются (21.7).
 */
export function setClass(build: CharacterBuild, cls: CatalogRef | null): CharacterBuild {
  const owners = levelOwners(build);
  const choices = withoutKeys(build.choices, keysOwnedBy(build.choices, owners));
  if (!cls) return { ...build, levels: [], choices };
  return {
    ...build,
    choices,
    levels: [{ level: 1, class: cls, subclass: null, hitPoints: { method: 'max' }, choices: {} }],
  };
}

export function setSubclass(build: CharacterBuild, subclass: CatalogRef | null): CharacterBuild {
  const row = build.levels[0];
  if (!row) return build;
  const owners = row.subclass ? [row.subclass.id] : [];
  return {
    ...build,
    levels: [
      { ...row, subclass, choices: withoutKeys(row.choices, keysOwnedBy(row.choices, owners)) },
      ...build.levels.slice(1),
    ],
  };
}

/** Что сбросит смена класса: подкласс и сделанные выборы класса. */
export function classResetList(
  build: CharacterBuild,
  choices: readonly SheetChoice[],
  names: Record<string, string>,
): string[] {
  const row = build.levels[0];
  if (!row) return [];
  const items = answeredOf(choices, build, levelOwners(build)).map((choice) => choice.label);
  if (row.subclass) items.unshift(`Подкласс: ${names[row.subclass.id] ?? row.subclass.id}`);
  return items;
}

/** Что сбросит смена расы: разновидность и выборы расы. */
export function raceResetList(
  build: CharacterBuild,
  choices: readonly SheetChoice[],
  names: Record<string, string>,
): string[] {
  const owners = [build.race?.id, build.subrace?.id].filter((id): id is string => Boolean(id));
  const items = answeredOf(choices, build, owners).map((choice) => choice.label);
  if (build.subrace) items.unshift(`Разновидность: ${names[build.subrace.id] ?? build.subrace.id}`);
  return items;
}

export function backgroundResetList(
  build: CharacterBuild,
  choices: readonly SheetChoice[],
): string[] {
  const owners = build.background ? [build.background.id] : [];
  return answeredOf(choices, build, owners).map((choice) => choice.label);
}
