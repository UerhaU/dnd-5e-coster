import { scalingValueAt, spellRulesSchema, subclassRulesSchema } from '@koster/shared';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { Collector, GrantSource } from '../collect/collector.ts';
import type { CharacterBuild } from '../model/build.ts';
import type { CatalogEntry } from '../model/catalog.ts';
import type {
  AbilityKey,
  Breakdown,
  BreakdownPart,
  CharacterSheet,
  SheetSpell,
  SpellcastingSource,
} from '../model/sheet.ts';
import { keyId } from '../model/targets.ts';
import { aggregateNumber, type ConditionState, type GrantIndex } from './aggregate.ts';
import { modifierPart } from './proficiency.ts';

// Заклинания (раздел 15): источники магии, Сл и атака, число заговоров и заклинаний,
// ячейки, выборы заклинаний и урон заговоров из `rules.scaling` (Р82).

export interface CastingGrant {
  maxLevel: number;
  ability: AbilityKey;
  progression: 'full' | 'half' | 'artificer' | 'third' | 'pact';
  kind: 'known' | 'prepared';
  classId: string;
  classLevel: number;
}

interface SpellGrantValue {
  sourceKey: string;
  mode: SheetSpell['mode'];
  ability?: AbilityKey;
}

export interface SpellPlan {
  key: string;
  casting: CastingGrant;
  source: GrantSource;
  buildLevel: number;
  maxLevel: number;
  options: (levels: number[]) => string[];
}

function countOf(index: GrantIndex, target: string, state: ConditionState): number | null {
  return aggregateNumber(index.of(target), target, state)?.total ?? null;
}

/** Заклинания списка класса заданных уровней, с учётом источников и опций TCE (Р74). */
function classListSpells(
  catalog: CatalogAccess,
  build: CharacterBuild,
  classId: string,
  extra: string[],
  levels: number[],
): string[] {
  const result: string[] = [];
  for (const entry of catalog.snapshot.entries.values()) {
    const spell = entry.spell;
    if (!spell || !levels.includes(spell.level) || !catalog.sourceEnabled(entry)) continue;
    const inList =
      spell.classes.includes(classId as never) ||
      (build.optionalRules && spell.optionalClasses.includes(classId as never)) ||
      extra.includes(entry.id);
    if (inList) result.push(entry.id);
  }
  return result.sort();
}

/** Расширенный список подкласса (колдун: уровень заклинания) — до доступного уровня. */
function expandedList(catalog: CatalogAccess, subclass: CatalogEntry | null): string[] {
  if (!subclass) return [];
  const rules = subclassRulesSchema.safeParse(subclass.rules);
  if (!rules.success) return [];
  return rules.data.spellLists
    .filter((list) => list.levelKind === 'spell')
    .flatMap((list) => list.rows.flatMap((row) => row.spellIds));
}

export function planSpells(
  out: Collector,
  catalog: CatalogAccess,
  build: CharacterBuild,
  index: GrantIndex,
  state: ConditionState,
  subclassOf: (classId: string) => CatalogEntry | null,
  buildLevelOf: (classId: string) => number,
): SpellPlan[] {
  const plans: SpellPlan[] = [];

  for (const [target, grants] of index.withPrefix('spellcasting.')) {
    const grant = grants[0];
    if (!grant) continue;
    const key = target.slice('spellcasting.'.length);
    const casting = grant.value as CastingGrant;
    const maxLevel = casting.maxLevel;
    const source: GrantSource = {
      entityId: grant.sourceEntityId,
      type: grant.sourceType,
      title: grant.sourceTitle,
      url: grant.sourceUrl ?? null,
      level: 1,
    };
    const extra = expandedList(catalog, subclassOf(casting.classId));
    const buildLevel = buildLevelOf(key);
    const options = (levels: number[]) =>
      classListSpells(catalog, build, casting.classId, extra, levels);
    const cantrips = countOf(index, `spells.cantrips.${key}`, state);
    // Паладин и следопыт на 1-м уровне: ни заговоров, ни ячеек — источника магии ещё нет.
    if (!cantrips && maxLevel === 0) continue;
    plans.push({ key, casting, source, buildLevel, maxLevel, options });

    const levels = Array.from({ length: maxLevel }, (_, i) => i + 1);
    if (cantrips) {
      out.choose(
        source,
        spellChoice(`${key}#cantrips`, 'Заговоры', cantrips, key, 'choiceKnown', [0], options([0])),
        buildLevel,
      );
    }
    const known = countOf(index, `spells.known.${key}`, state);
    if (known && levels.length > 0) {
      out.choose(
        source,
        spellChoice(
          `${key}#known`,
          'Известные заклинания',
          known,
          key,
          'choiceKnown',
          levels,
          options(levels),
        ),
        buildLevel,
      );
    }
    const book = countOf(index, `spells.spellbook.${key}`, state);
    if (book && levels.length > 0) {
      out.choose(
        source,
        spellChoice(
          `${key}#spellbook`,
          'Книга заклинаний',
          book,
          key,
          'spellbook',
          levels,
          options(levels),
        ),
        buildLevel,
      );
    }
  }
  return plans;
}

function spellChoice(
  id: string,
  label: string,
  count: number,
  sourceKey: string,
  mode: 'choiceKnown' | 'spellbook' | 'prepared',
  levels: number[],
  options: string[],
  upTo = false,
) {
  return {
    id,
    label,
    kind: 'spell' as const,
    count,
    options,
    ...(upTo ? { upTo } : {}),
    spell: { sourceKey, mode, levels, classLists: [] },
  };
}

/** Число подготовленных: модификатор + уровень класса (половина — паладин, изобретатель), минимум 1. */
export function preparedLimit(
  plan: SpellPlan,
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
): Breakdown | null {
  if (plan.casting.kind !== 'prepared') return null;
  const divisor = plan.casting.progression === 'full' ? 1 : 2;
  const levelPart = Math.floor(plan.casting.classLevel / divisor);
  const parts: BreakdownPart[] = [
    modifierPart(plan.casting.ability, abilities),
    {
      label:
        divisor === 1
          ? `Уровень класса ${plan.casting.classLevel}`
          : `Половина уровня класса ${plan.casting.classLevel}`,
      value: levelPart,
    },
  ];
  const result = aggregateNumber(
    index.of(`spells.prepared.${plan.key}`),
    'Подготовленные заклинания',
    state,
    parts,
  );
  if (!result) return null;
  if (result.total < 1) {
    result.parts.push({ label: 'Минимум 1', value: 1 - result.total });
    result.total = 1;
  }
  return result;
}

export function declarePrepared(
  out: Collector,
  plan: SpellPlan,
  limit: Breakdown | null,
  answers: Map<string, string[]>,
  alwaysPrepared: Set<string>,
): void {
  if (!limit || plan.maxLevel === 0) return;
  const levels = Array.from({ length: plan.maxLevel }, (_, i) => i + 1);
  const book = answers.get(`${plan.key}#spellbook`);
  const pool = (book ?? plan.options(levels)).filter((id) => !alwaysPrepared.has(id));
  out.choose(
    plan.source,
    spellChoice(
      `${plan.key}#prepared`,
      'Подготовленные заклинания',
      limit.total,
      plan.key,
      'prepared',
      levels,
      pool,
      true,
    ),
    plan.buildLevel,
  );
}

export function computeSpellcasting(
  plans: SpellPlan[],
  index: GrantIndex,
  state: ConditionState,
  abilities: CharacterSheet['abilities'],
  pb: number,
  innate: Map<string, { ability: AbilityKey | null; title: string; type: GrantSource['type'] }>,
): SpellcastingSource[] {
  const sources: SpellcastingSource[] = [];
  const dcAndAttack = (ability: AbilityKey | null) => {
    if (!ability) return { saveDc: null, attackBonus: null };
    const mod = modifierPart(ability, abilities);
    const pbPart = { label: 'Бонус мастерства', value: pb };
    return {
      saveDc: aggregateNumber(index.of('spell_dc'), 'Сл спасброска', state, [
        { label: 'Основа', value: 8 },
        pbPart,
        mod,
      ]),
      attackBonus: aggregateNumber(index.of('attack.spell'), 'Бонус атаки заклинанием', state, [
        pbPart,
        mod,
      ]),
    };
  };
  for (const plan of plans) {
    const book = countOf(index, `spells.spellbook.${plan.key}`, state);
    sources.push({
      key: plan.key,
      sourceType: plan.source.type === 'subclass' ? 'subclass' : 'class',
      title: plan.source.title,
      ability: plan.casting.ability,
      kind: book ? 'spellbook' : plan.casting.kind,
      slotPool: plan.casting.progression === 'pact' ? 'pact' : 'standard',
      ...dcAndAttack(plan.casting.ability),
      cantrips: countOf(index, `spells.cantrips.${plan.key}`, state),
      known: countOf(index, `spells.known.${plan.key}`, state),
      spellbook: book,
      prepared: preparedLimit(plan, index, state, abilities),
    });
  }
  for (const [key, info] of innate) {
    if (sources.some((s) => s.key === key)) continue;
    sources.push({
      key,
      sourceType:
        info.type === 'subrace' || info.type === 'race'
          ? 'race'
          : info.type === 'feat'
            ? 'feat'
            : 'item',
      title: info.title,
      ability: info.ability,
      kind: 'innate',
      slotPool: 'none',
      ...dcAndAttack(info.ability),
      cantrips: null,
      known: null,
      spellbook: null,
      prepared: null,
    });
  }
  return sources;
}

/** Список заклинаний листа: выданные особенностями и выбранные игроком. */
export function collectSheetSpells(
  catalog: CatalogAccess,
  index: GrantIndex,
  answers: Map<string, string[]>,
  plans: SpellPlan[],
  level: number,
): {
  spells: SheetSpell[];
  innate: Map<string, { ability: AbilityKey | null; title: string; type: GrantSource['type'] }>;
} {
  const spells: SheetSpell[] = [];
  const innate = new Map<
    string,
    { ability: AbilityKey | null; title: string; type: GrantSource['type'] }
  >();
  const add = (spellId: string, sourceKey: string, mode: SheetSpell['mode']) => {
    if (spells.some((s) => s.spellId === spellId && s.sourceKey === sourceKey && s.mode === mode))
      return;
    const entry = catalog.get(spellId);
    if (entry) catalog.use(entry, `spells.${spellId}`);
    spells.push({
      spellId,
      name: entry?.nameRu ?? spellId,
      level: entry?.spell?.level ?? 0,
      sourceKey,
      mode,
      damage: entry ? spellDamage(entry, level) : [],
    });
  };
  for (const [target, grants] of index.withPrefix('spell.')) {
    for (const grant of grants) {
      const value = grant.value as SpellGrantValue;
      add(keyId(target.slice('spell.'.length)), value.sourceKey, value.mode);
      if (!plans.some((p) => p.key === value.sourceKey)) {
        innate.set(value.sourceKey, {
          ability: value.ability ?? null,
          title: grant.sourceTitle,
          type: grant.sourceType,
        });
      }
    }
  }
  for (const plan of plans) {
    for (const [suffix, mode] of [
      ['cantrips', 'choiceKnown'],
      ['known', 'choiceKnown'],
      ['spellbook', 'spellbook'],
      ['prepared', 'prepared'],
    ] as const) {
      for (const spellId of answers.get(`${plan.key}#${suffix}`) ?? [])
        add(spellId, plan.key, mode);
    }
  }
  return { spells, innate };
}

/** Урон заклинания на уровне персонажа (заговоры) или при ячейке базового уровня. */
function spellDamage(entry: CatalogEntry, level: number): SheetSpell['damage'] {
  const rules = spellRulesSchema.safeParse(entry.rules);
  if (!rules.success || !rules.data.scaling) return [];
  return rules.data.scaling.entries
    .filter((scaling) => scaling.what === 'damage')
    .map((scaling) => {
      const value =
        scaling.source === 'character_level' ? scalingValueAt(scaling, level) : scaling.base;
      return {
        dice: value.dice ?? '',
        type: scaling.damageType ?? null,
        label: scaling.label ?? scaling.variant ?? 'Урон',
      };
    })
    .filter((damage) => damage.dice !== '');
}

/** При создании героя сразу высокого уровня проверяем, что книгу можно было заполнить
 * последовательно. Купленные и скопированные в кампании заклинания сюда не входят. */
export function checkSpellLearning(
  out: Collector,
  catalog: CatalogAccess,
  plans: SpellPlan[],
  answers: Map<string, string[]>,
) {
  for (const { key, casting, maxLevel } of plans) {
    if (key === 'class:wizard') {
      const book = answers.get(key + '#spellbook') ?? [];
      for (let tier = 2; tier <= maxLevel; tier++) {
        const available = 2 * (casting.classLevel - 2 * tier + 2);
        const picked = book.filter((id) => (catalog.get(id)?.spell?.level ?? 0) >= tier);
        if (picked.length > available)
          out.issue(
            'spellbook_progression',
            'error',
            `В книгу можно добавить не более ${available} заклинаний от ${tier}-го круга и выше. Выбрано ${picked.length}`,
            { path: `choices.${key}#spellbook` },
          );
      }
    }
    if (key === 'class:bard') {
      const seen = new Set(answers.get(key + '#known'));
      for (const [id, spells] of answers) {
        if (!id.startsWith('class:bard#magical-secrets')) continue;
        for (const spell of spells) {
          if (seen.has(spell))
            out.issue('secret_duplicate', 'error', 'Тайны магии должны давать новые заклинания', {
              path: `choices.${id}`,
            });
          seen.add(spell);
        }
      }
    }
    if (casting.progression !== 'third') continue;
    const trickster = key === 'subclass:rogue-arcane-trickster';
    const cantrips = answers.get(key + '#cantrips') ?? [];
    if (trickster && cantrips.length && !cantrips.includes('spell:mage-hand'))
      out.issue('mage_hand_required', 'error', 'Мистическому ловкачу нужна «Волшебная рука»', {
        path: `choices.${key}#cantrips`,
      });
    const schools = trickster ? ['illusion', 'enchantment'] : ['abjuration', 'evocation'];
    const unrestricted = [3, 8, 14, 20].filter((n) => n <= casting.classLevel).length;
    const other = (answers.get(key + '#known') ?? []).filter(
      (id) => !schools.includes(catalog.get(id)?.spell?.school ?? ''),
    );
    const label = trickster ? 'Иллюзия и Очарование' : 'Ограждение и Воплощение';
    if (other.length > unrestricted)
      out.issue(
        'spell_school',
        'error',
        `Основные школы — ${label}. Из других школ можно выбрать ${unrestricted}, выбрано ${other.length}`,
        { path: `choices.${key}#known` },
      );
  }
}
