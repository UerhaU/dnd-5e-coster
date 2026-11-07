import {
  addDice,
  textBlocksToPlain,
  type DamageTypeId,
  type SpellData,
  type SpellScaling,
  type SpellScalingEntry,
  type TextBlock,
} from '@koster/shared';

// Разбор роста заклинания из текста: «На больших уровнях» и описание заговора.
// Шаблоны — по реальному тексту DnD.su. Что не подошло под шаблон, не угадывается:
// результат `unresolved`, запись делается вручную в data/reviewed/spells/ (этап 3.5).

export type ScalingParseResult =
  | { kind: 'none' }
  | { kind: 'parsed'; scaling: SpellScaling }
  | { kind: 'unresolved'; reason: string };

const unresolved = (reason: string): ScalingParseResult => ({ kind: 'unresolved', reason });

const ORDINALS: Record<string, number> = {
  первого: 1,
  второго: 2,
  третьего: 3,
  четвертого: 4,
  четвёртого: 4,
  пятого: 5,
  шестого: 6,
  седьмого: 7,
  восьмого: 8,
};

function ordinal(word: string): number | null {
  const digits = /^(\d+)(-[а-я]+)?$/.exec(word);
  return digits ? Number(digits[1]) : (ORDINALS[word] ?? null);
}

/** «Ячейку 4-го уровня или выше» — с какого уровня текст обещает рост. */
const HEAD = /ячейк\S*(?: заклинани\S+)? (\d+)(?:-го)? уровня или выше,\s*/;
/** «За каждый уровень ячейки выше третьего», «за каждые два уровня ячейки выше 2-го». */
const STEP =
  /\s*(?:за|для) кажд\S+ (?:(два|две) )?(?:уров\S+|ячейк\S+)(?: ячейки)? выше ([0-9а-яё-]+?)\.?$/;
/** Оговорка про расстояние между целями на рост не влияет. */
const RESTRICTION = /должны (?:находиться|быть) в пределах/;

const DICE = /(\d+к\d+)(\s*\+\s*(?:\d+|[^.,;]{0,40}модификатор[^.,;]*))?/g;

function toDice(text: string): string {
  return text.replaceAll('к', 'd');
}

function diceWithBonus(dice: string, bonus: string | undefined): string {
  if (bonus === undefined) {
    return toDice(dice);
  }
  const flat = /\d+/.exec(bonus);
  return `${toDice(dice)}+${bonus.includes('модификатор') ? 'SC' : (flat?.[0] ?? '')}`;
}

function sentencesOf(blocks: readonly TextBlock[]): string[] {
  return textBlocksToPlain(blocks)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence);
}

/** Кости в предложениях описания о нужном значении. Одна разная — база; иначе не угадываем. */
function singleBase(
  description: readonly TextBlock[],
  context: RegExp,
  refine: RegExp | null,
  skip: RegExp | null = null,
): { base: string } | { reason: string } {
  const found = new Set<string>();
  for (const sentence of sentencesOf(description)) {
    if (!context.test(sentence) || skip?.test(sentence) === true) {
      continue;
    }
    if (refine && !refine.test(sentence)) {
      continue;
    }
    for (const match of sentence.matchAll(DICE)) {
      found.add(diceWithBonus(match[1] ?? '', match[2]));
    }
  }
  const [only] = found;
  if (found.size === 1 && only !== undefined) {
    return { base: only };
  }
  return {
    reason:
      found.size === 0
        ? 'В описании не нашлась база'
        : `В описании несколько возможных баз: ${[...found].join(', ')}`,
  };
}

const DAMAGE_CONTEXT = /урон/i;
const HEALING_CONTEXT = /хит|лечен|исцелен|восстанавл/i;

/** Тип урона: только если у заклинания он один. */
function singleDamageType(data: SpellData): { damageType: DamageTypeId } | object {
  const [only] = data.damageTypes;
  return data.damageTypes.length === 1 && only !== undefined ? { damageType: only } : {};
}

const NUMBER_WORDS: Record<string, number> = {
  одно: 1,
  одного: 1,
  одну: 1,
  один: 1,
  двух: 2,
  двум: 2,
  двое: 2,
  трёх: 3,
  трех: 3,
  четырёх: 4,
  пяти: 5,
  шести: 6,
};

/** Сколько целей без роста: проверенное число или прямая фраза описания. */
function baseTargets(data: SpellData): number | null {
  if (data.targets) {
    return data.targets.maxCount;
  }
  const text = textBlocksToPlain(data.description);
  const creature = '(?:\\S+\\s+){0,3}?(?:существ|гуманоид|зверя|зверей|цел[ьи]|цель)';
  const upTo = new RegExp(`до (двух|трёх|трех|четырёх|пяти|шести) ${creature}`, 'i').exec(text);
  if (upTo?.[1] !== undefined) {
    return NUMBER_WORDS[upTo[1].toLowerCase()] ?? null;
  }
  return new RegExp(`(?:^|[\\s(])(?:одно|одного|одну|одна) ${creature}`, 'i').test(text) ? 1 : null;
}

function parseSlotSentence(data: SpellData, text: string): ScalingParseResult {
  const head = HEAD.exec(text);
  if (!head) {
    return unresolved('Нет начала «ячейку N-го уровня или выше»');
  }
  const body = text.slice(head.index + head[0].length);
  const stepMatch = STEP.exec(body);
  if (!stepMatch) {
    return unresolved('Рост не задан прибавкой за уровень ячейки');
  }
  const step = stepMatch[1] ? 2 : 1;
  const above = ordinal(stepMatch[2] ?? '');
  if (above !== data.level) {
    return unresolved(`В тексте рост выше ${stepMatch[2]}, уровень заклинания ${data.level}`);
  }
  const startLevel = data.level + step;
  if (Number(head[1]) !== startLevel) {
    return unresolved(`Начало роста в тексте (${head[1]}) и по шагу (${startLevel}) не совпадают`);
  }

  const what = body.slice(0, stepMatch.index).replace(/^(?:то|и)\s+/, '');
  const slot = { source: 'slot', startLevel, step } as const;
  const perStep = (entry: Omit<SpellScalingEntry, 'source' | 'growth'>, add: string) => ({
    ...entry,
    source: slot.source,
    growth: { kind: 'per_step' as const, add, startLevel, step },
  });

  const damage =
    /^(?:(первичный) |дополнительный |базовый )*урон(?: (огнём|холодом|кислотой|излучением))? увеличивается на (\d+к\d+)$/.exec(
      what,
    ) ?? /^()(дробящий) урон увеличивается на (\d+к\d+)$/.exec(what);
  if (damage?.[3] !== undefined) {
    // «Первичный урон» растёт, а последующий нет («Ведьмин снаряд»): подпись не теряется.
    const primary = damage[1] ? { label: 'Первичный урон' } : {};
    const qualifier = damage[2];
    const found = singleBase(
      data.description,
      DAMAGE_CONTEXT,
      qualifier ? new RegExp(qualifier.slice(0, 5), 'i') : null,
    );
    if ('reason' in found) {
      return unresolved(found.reason);
    }
    const add = toDice(damage[3]);
    if (addDice(found.base, add) === null) {
      return unresolved(`База ${found.base} и прибавка ${add} не складываются`);
    }
    return parsedEntry(
      perStep(
        { what: 'damage', ...primary, ...singleDamageType(data), base: { dice: found.base } },
        add,
      ),
    );
  }

  const healing =
    /^(?:лечение|исцеление|количество восстанавливаемых хитов) увеличивается на (\d+к\d+)$/.exec(
      what,
    ) ?? /^восстанавливается дополнительно (\d+к\d+) хитов$/.exec(what);
  if (healing?.[1] !== undefined) {
    const found = singleBase(data.description, HEALING_CONTEXT, null, DAMAGE_CONTEXT);
    if ('reason' in found) {
      return unresolved(found.reason);
    }
    return parsedEntry(
      perStep({ what: 'healing', base: { dice: found.base } }, toDice(healing[1])),
    );
  }

  if (
    /(?:сделать целью|воздействовать на|нацелиться на|выбрать).*(?:одн\S+|ещё одно) (?:дополнительн|существо|цель)/.test(
      what,
    ) ||
    /(?:сделать целью|выбрать в качестве цели|выбрать|воздействовать на) (?:дополнительно ещё )?(?:одн\S+) (?:дополнительн\S+ )?(?:существ\S*|цель|Зверя)/.test(
      what,
    )
  ) {
    const base = baseTargets(data);
    if (base === null) {
      return unresolved('В описании не нашлось число целей');
    }
    return parsedEntry(perStep({ what: 'targets', base: { dice: String(base) } }, '1'));
  }

  return unresolved('Значение не подошло под шаблоны');
}

function parsedEntry(entry: SpellScalingEntry): ScalingParseResult {
  return { kind: 'parsed', scaling: { origin: 'parser', entries: [entry] } };
}

/** Текст о росте от ячейки, спрятанный в описании (у страницы нет своего блока). */
const GROWTH_IN_DESCRIPTION = /(?:^|\s)На больших уровнях\s*[:.]\s*(.+)$/;

function slotGrowthText(data: SpellData): string | null {
  const own = textBlocksToPlain(data.higherLevels);
  if (own) {
    return own;
  }
  for (const sentence of textBlocksToPlain(data.description).split('\n')) {
    const match = GROWTH_IN_DESCRIPTION.exec(sentence);
    if (match?.[1] !== undefined) {
      return match[1];
    }
  }
  return null;
}

function parseCantrip(data: SpellData): ScalingParseResult {
  const sentences = sentencesOf(data.description);
  const growthSentences = sentences.filter((s) => CANTRIP_GROWTH.test(s));
  if (growthSentences.length === 0) {
    return { kind: 'none' };
  }
  const [sentence] = growthSentences;
  if (growthSentences.length > 1 || sentence === undefined) {
    return unresolved('Рост заговора описан несколькими фразами');
  }
  const add = /^Урон .*увеличивается на (\d+к\d+)/.exec(sentence)?.[1];
  const rows = [...sentence.matchAll(/(\d+)(?:-го)? уровня \((\d+к\d+)\)/g)].map((match) => ({
    level: Number(match[1]),
    value: { dice: toDice(match[2] ?? '') },
  }));
  if (add === undefined || rows.map((row) => row.level).join() !== '5,11,17') {
    return unresolved('Фраза роста заговора не подошла под шаблон');
  }
  const found = singleBase(data.description, DAMAGE_CONTEXT, null, CANTRIP_GROWTH);
  if ('reason' in found) {
    return unresolved(found.reason);
  }
  if (addDice(found.base, toDice(add)) !== rows[0]?.value.dice) {
    return unresolved(`База ${found.base} и значение на 5 уровне не сходятся`);
  }
  return parsedEntry({
    source: 'character_level',
    what: 'damage',
    ...singleDamageType(data),
    base: { dice: found.base },
    growth: { kind: 'table', rows },
  });
}

/** Признак роста от уровня персонажа в описании заговора. */
export const CANTRIP_GROWTH = /когда вы достигаете|на \d+-м уровне/i;

export function parseSpellScaling(data: SpellData): ScalingParseResult {
  if (data.level === 0) {
    return parseCantrip(data);
  }
  const text = slotGrowthText(data);
  if (text === null) {
    return { kind: 'none' };
  }
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !RESTRICTION.test(sentence));
  const [sentence] = sentences;
  if (sentences.length !== 1 || sentence === undefined) {
    return unresolved('Рост описан несколькими фразами');
  }
  return parseSlotSentence(data, sentence);
}
