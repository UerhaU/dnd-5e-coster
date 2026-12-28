import {
  matchesPattern,
  patternsOf,
  type CatalogEntry,
  type CatalogSnapshot,
  type CharacterBuild,
  type CharacterSheet,
} from '@koster/rules';
import {
  MAGIC_SCHOOLS,
  classRulesSchema,
  type ChoiceOption,
  type CreatorCatalogResponse,
} from '@koster/shared';

// Варианты выборов для конструктора (часть Г2). Движок объявляет выбор шаблонами
// (`any:language`, `category:martial`, `spells:class:wizard:0`); здесь они раскрываются
// в список по снимку каталога тем же `matchesPattern`, что проверяет ответ. Числа не
// считаются: причина недоступности — из листа движка (владение уже есть).

type SheetChoice = CharacterSheet['choices'][number];

const ABILITY_LABELS: Record<string, string> = {
  str: 'Сила',
  dex: 'Ловкость',
  con: 'Телосложение',
  int: 'Интеллект',
  wis: 'Мудрость',
  cha: 'Харизма',
};

/** Объект можно предлагать: редакция 2014, не снят, источник включён. */
function offered(entry: CatalogEntry, enabled: ReadonlySet<string> | null): boolean {
  if (entry.edition !== '5e_2014' || entry.withdrawn) return false;
  if (enabled === null || entry.sourceIds.length === 0) return true;
  return entry.sourceIds.some((id) => enabled.has(id));
}

export function enabledSources(
  build: CharacterBuild | null,
  snapshot: CatalogSnapshot,
): ReadonlySet<string> | null {
  const ids = build?.sources ?? snapshot.officialSourceIds;
  return ids ? new Set(ids) : null;
}

/** Шаблон — точный ID объекта (`skill:history`), а не группа (`any:skill`). */
function isExactId(pattern: string, snapshot: CatalogSnapshot): boolean {
  return snapshot.entries.has(pattern);
}

function spellHint(entry: CatalogEntry): string | undefined {
  if (!entry.spell) return undefined;
  const tier = entry.spell.level === 0 ? 'Заговор' : `${entry.spell.level}-й круг`;
  const school = MAGIC_SCHOOLS.find((s) => s.id === entry.spell?.school);
  return school ? `${tier} · ${school.nameRu}` : tier;
}

/** Значения из каталога по шаблонам выбора, по алфавиту. */
function catalogValues(
  choice: SheetChoice,
  snapshot: CatalogSnapshot,
  enabled: ReadonlySet<string> | null,
): CatalogEntry[] {
  const lookup = (id: string) => snapshot.entries.get(id);
  const patterns = patternsOf(choice);
  const found = new Map<string, CatalogEntry>();
  const groups: string[] = [];
  for (const pattern of patterns) {
    if (isExactId(pattern, snapshot)) {
      const entry = lookup(pattern);
      if (entry) found.set(entry.id, entry);
    } else {
      groups.push(pattern);
    }
  }
  if (groups.length > 0) {
    for (const entry of snapshot.entries.values()) {
      if (groups.some((pattern) => matchesPattern(entry.id, pattern, lookup))) {
        found.set(entry.id, entry);
      }
    }
  }
  return [...found.values()]
    .filter((entry) => offered(entry, enabled) && !(choice.except ?? []).includes(entry.id))
    .sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));
}

/**
 * Причина недоступности: владение уже есть из другого источника, а не из этого выбора
 * («Дубликат от предыстории заменяется другим выбором», раздел 11.3).
 */
function ownedReason(
  choice: SheetChoice,
  entry: CatalogEntry,
  sheet: CharacterSheet,
  names: (id: string) => string,
): string | undefined {
  if (choice.answered.includes(entry.id)) return undefined;
  const kind = choice.kind;
  if (entry.category === 'skill' && (kind === 'skill' || kind === 'proficiency')) {
    const skill = sheet.skills[entry.id.slice('skill:'.length)];
    if (!skill || skill.multiplier < 1) return undefined;
    const part = skill.total.parts.find((p) => p.label.startsWith('Владение'));
    return part?.sourceId
      ? `Уже дано: ${names(part.sourceId)}. Выберите другой навык.`
      : 'Владение уже есть. Выберите другой навык.';
  }
  const pools: Partial<Record<string, { value: string; sources: string[] }[]>> = {
    language: sheet.proficiencies.languages,
    tool: sheet.proficiencies.tools,
    proficiency: sheet.proficiencies.tools,
  };
  const pool = pools[kind];
  const held = pool?.find((p) => p.value === entry.nameRu);
  if (!held) return undefined;
  const from = held.sources.map(names).join(', ');
  return kind === 'language' ? `Язык уже известен: ${from}.` : `Владение уже есть: ${from}.`;
}

/** Варианты одного выбора листа. */
export function optionsOf(
  choice: SheetChoice,
  sheet: CharacterSheet,
  snapshot: CatalogSnapshot,
  enabled: ReadonlySet<string> | null,
): ChoiceOption[] {
  const names = (id: string) => snapshot.entries.get(id)?.nameRu ?? id;
  switch (choice.kind) {
    case 'option':
    case 'ability_option':
      return Object.entries(choice.optionGrants ?? {})
        .filter(([key]) => (choice.options ?? [key]).includes(key))
        .map(([key, option]) => ({ value: key, label: option.label }));
    case 'equipment_option':
      return (choice.equipment ?? []).map((option, index) => ({
        value: String(index),
        label: option.parts.map((part) => part.text).join(', '),
      }));
    case 'ability':
      return patternsOf(choice)
        .flatMap((pattern) =>
          pattern === 'any:ability' ? Object.keys(ABILITY_LABELS) : [pattern.replace(/^.*:/, '')],
        )
        .filter((code) => ABILITY_LABELS[code] && !(choice.except ?? []).includes(code))
        .map((code) => ({ value: code, label: ABILITY_LABELS[code] ?? code }));
    default:
      return catalogValues(choice, snapshot, enabled)
        .filter((entry) => choice.kind !== 'expertise' || expertiseAllowed(entry, sheet))
        .map((entry) => {
          const option: ChoiceOption = { value: entry.id, label: entry.nameRu };
          const hint = spellHint(entry);
          if (hint) option.hint = hint;
          const reason = ownedReason(choice, entry, sheet, names);
          if (reason) option.disabledReason = reason;
          return option;
        });
  }
}

/** Компетентность — только в том, чем уже есть владение (`proficient:*`). */
function expertiseAllowed(entry: CatalogEntry, sheet: CharacterSheet): boolean {
  if (entry.category === 'skill') {
    return (sheet.skills[entry.id.slice('skill:'.length)]?.multiplier ?? 0) >= 1;
  }
  return sheet.proficiencies.tools.some((tool) => tool.value === entry.nameRu);
}

export function choiceOptionsOf(
  sheet: CharacterSheet,
  snapshot: CatalogSnapshot,
  build: CharacterBuild,
): Record<string, ChoiceOption[]> {
  const enabled = enabledSources(build, snapshot);
  return Object.fromEntries(
    sheet.choices.map((choice) => [choice.id, optionsOf(choice, sheet, snapshot, enabled)]),
  );
}

/** Списки шагов «Раса», «Класс», «Подкласс», «Предыстория». */
export function creatorCatalogOf(snapshot: CatalogSnapshot): CreatorCatalogResponse {
  const enabled = enabledSources(null, snapshot);
  const all = [...snapshot.entries.values()]
    .filter((entry) => offered(entry, enabled))
    .sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));
  const ref = (entry: CatalogEntry) => ({
    id: entry.id,
    revision: entry.revision,
    name: entry.nameRu,
    sourceIds: entry.sourceIds,
  });
  const races = all.filter((e) => e.category === 'race');
  return {
    races: races
      .filter((race) => race.race?.kind !== 'variant' && !race.race?.variantOf)
      .map((race) => ({
        ...ref(race),
        variants: races.filter((v) => v.race?.variantOf === race.id).map(ref),
      })),
    classes: all.flatMap((entry) => {
      if (entry.category !== 'class') return [];
      const rules = classRulesSchema.safeParse(entry.rules);
      if (!rules.success) return [];
      return [
        {
          ...ref(entry),
          hitDie: rules.data.hitDie,
          subclassLevel: rules.data.subclass.level,
          subclassLabel: rules.data.subclass.nameRu,
        },
      ];
    }),
    subclasses: all.flatMap((entry) => {
      const of = (entry.rules as { subclassOf?: unknown } | null)?.subclassOf;
      return entry.category === 'subclass' && typeof of === 'string'
        ? [{ ...ref(entry), classId: of }]
        : [];
    }),
    supplies: all.flatMap((e) =>
      e.item
        ? [
            {
              ...ref(e),
              kind: e.item.kind,
              costCp: e.item.costCp,
              quantity: e.item.quantity,
              weightLb: e.item.weightLb,
              optionalRule: e.item.optionalRule,
            },
          ]
        : [],
    ),
    backgrounds: all.filter((e) => e.category === 'background').map(ref),
  };
}
