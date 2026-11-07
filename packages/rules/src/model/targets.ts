import type { RuleOperation } from './rule-grant.ts';

// Словарь целей эффектов. Цель — строка `группа.ключ`; для каждой группы — допустимые
// операции и вид `value`. Цель или операция вне словаря — ошибка `unknown_target`:
// движок не угадывает смысл (раздел 19). Подробное описание — отчёт этапа 4.1, часть А.

const ABILITY = '(str|dex|con|int|wis|cha)';
const ID = '[a-z]+:[a-z0-9]+(?:-[a-z0-9]+)*';
const CODE = '[a-z][a-z0-9_]*';

export interface TargetDef {
  /** Шаблон цели. */
  pattern: RegExp;
  operations: readonly RuleOperation[];
  /** Что лежит в `value`: для справки и отчёта. */
  value: string;
  description: string;
}

const t = (
  pattern: string,
  operations: readonly RuleOperation[],
  value: string,
  description: string,
): TargetDef => ({ pattern: new RegExp(`^${pattern}$`), operations, value, description });

export const TARGETS: readonly TargetDef[] = [
  t(
    `ability\\.${ABILITY}`,
    ['setBase', 'add', 'replace', 'max', 'min'],
    'число',
    'Значение характеристики. `min` — предел («при максимуме 20»), `max` — «становится не меньше N»',
  ),
  t(
    `ability_cap\\.${ABILITY}`,
    ['setBase'],
    'число',
    'Предел характеристики выше 20: «Первобытный чемпион» — 24',
  ),
  t(
    `save\\.(${ABILITY.slice(1, -1)}|all)`,
    ['proficiency', 'add'],
    'proficiency: множитель (1); add: число или { ability, min? }',
    'Спасбросок; `{ ability: "cha", min: 1 }` — модификатор характеристики, не меньше min («Аура защиты»)',
  ),
  t(
    `skill\\.(${CODE}|all)`,
    ['proficiency', 'expertise', 'add'],
    'proficiency: множитель; add: число',
    'Навык (`skill.perception`); `skill.all` — все навыки',
  ),
  t(
    `check\\.(${ABILITY.slice(1, -1)}|all)`,
    ['proficiency', 'add'],
    'proficiency: множитель (½); add: число',
    'Проверки характеристики, без владения: «Мастер на все руки», «Выдающийся атлет». Действует на навыки и инициативу (проверка Ловкости), если у них множитель меньше',
  ),
  t(
    `passive\\.${CODE}`,
    ['add'],
    'число',
    'Пассивное значение навыка (`passive.perception`): «Наблюдательный» +5',
  ),
  t(
    'initiative',
    ['add'],
    'число или { ability }',
    'Инициатива: число или модификатор характеристики',
  ),
  t('proficiency_bonus', ['setBase', 'add'], 'число', 'Бонус мастерства (из таблицы класса)'),
  t(
    'speed\\.(walk|fly|swim|climb|burrow)',
    ['setBase', 'replace', 'add', 'max'],
    'футы или "walk" (равна ходьбе)',
    'Скорость по виду: виды не складываются между собой',
  ),
  t(
    'ac\\.formula',
    ['formula', 'setBase'],
    '{ base, abilities[], dexMax?, shield: bool }',
    'Альтернативная базовая формула КД без доспеха: выбирается одна, лучшая',
  ),
  t(
    'ac\\.bonus',
    ['add'],
    'число',
    'Прибавка к КД (с условиями: боевой стиль «Оборона» — в доспехе)',
  ),
  t(
    'ac\\.armor_dex_max',
    ['max'],
    'число',
    'Предел Ловкости в доспехе не меньше N: «Мастер средних доспехов» — +3 (условие: средний доспех)',
  ),
  t('hp\\.max', ['add'], 'число', 'Постоянная прибавка к максимуму хитов'),
  t(
    'hp\\.per_level',
    ['add'],
    'число',
    'Прибавка к хитам за каждый уровень персонажа: «Дварфийская выдержка», «Крепкий»',
  ),
  t(
    'hit_dice\\.d(4|6|8|10|12)',
    ['add'],
    'число костей',
    'Кости хитов: отдельный пул на каждую кость',
  ),
  t(
    `sense\\.(darkvision|blindsight|tremorsense|truesight)`,
    ['setBase', 'replace', 'max', 'add'],
    'футы',
    'Чувства: из двух источников берётся большее (`max`); «+30 к тёмному зрению» — `add`',
  ),
  t(`resistance\\.${CODE}`, ['grant'], 'true', 'Сопротивление урону'),
  t(`immunity\\.${CODE}`, ['grant'], 'true', 'Иммунитет к урону'),
  t(`vulnerability\\.${CODE}`, ['grant'], 'true', 'Уязвимость к урону'),
  t(`condition_immunity\\.${CODE}`, ['grant'], 'true', 'Иммунитет к состоянию'),
  t('size', ['setBase', 'replace'], 'код размера', 'Размер'),
  t('creature_type', ['setBase', 'replace'], 'код вида существа', 'Вид существа'),
  t(
    'carry\\.size_steps',
    ['add'],
    'число категорий',
    'Грузоподъёмность как у существа на N категорий больше: «Мощное телосложение»',
  ),
  t(`language\\.${ID.replace('[a-z]+:', '')}`, ['grant'], 'true', 'Язык (`language.elvish`)'),
  t('armor\\.(light|medium|heavy|shield)', ['proficiency'], '1', 'Владение доспехами и щитами'),
  t(
    `weapon\\.(simple|martial|improvised|firearms|${ID.replace('[a-z]+:', 'item-')})`,
    ['proficiency'],
    '1',
    'Владение оружием: категория, группа или вид (`weapon.item-longsword`)',
  ),
  t(
    `tool\\.(all|${ID.replace('[a-z]+:', 'item-')})`,
    ['proficiency', 'expertise'],
    'множитель',
    'Владение инструментом (`tool.item-thieves-tools`); `tool.all` + expertise — компетентность во всех инструментах, которыми есть владение',
  ),
  t('vehicle\\.(land|water)', ['proficiency'], '1', 'Владение транспортом'),
  t(
    'attack\\.(weapon|melee_weapon|ranged_weapon|spell)',
    ['add'],
    'число',
    'Бонус атаки: «Стрельба» +2 — `attack.ranged_weapon`',
  ),
  t(
    'damage\\.(weapon|melee_weapon|ranged_weapon)',
    ['add'],
    'число',
    'Постоянная прибавка к урону оружием; ситуативная — с условием `text`',
  ),
  t(
    'weapon_ability',
    ['grant'],
    '{ ability, when: WeaponFilter }',
    'Оружие может атаковать другой характеристикой: «Боевые искусства» — Ловкость',
  ),
  t(
    'weapon_damage_die',
    ['max'],
    '{ dice, when: WeaponFilter }',
    'Кость урона не меньше этой: кость боевых искусств монаха',
  ),
  t('spell_dc', ['add'], 'число', 'Прибавка к Сл заклинаний всех источников'),
  t(
    `spellcasting\\.${ID}`,
    ['grant'],
    'SpellcastingGrant',
    'Источник магии (класс, раса, черта): характеристика, вид, ячейки',
  ),
  t(
    `spells\\.(cantrips|known|spellbook)\\.${ID}`,
    ['setBase', 'add'],
    'число',
    'Сколько заговоров / известных / записанных в книгу',
  ),
  t(
    `spells\\.prepared\\.${ID}`,
    ['formula', 'add'],
    '{ ability, levelDivisor, min }',
    'Сколько можно подготовить: модификатор + уровень класса / делитель, не меньше min',
  ),
  t('spell_slots\\.[1-9]', ['setBase', 'add'], 'число', 'Ячейки заклинаний по уровню'),
  t('pact_slots', ['setBase'], '{ count, level }', 'Ячейки Магии договора'),
  t(
    `spell\\.${ID.replace('[a-z]+:', 'spell-')}`,
    ['grant'],
    'SpellGrant',
    'Выданное заклинание (`spell.spell-thaumaturgy`)',
  ),
  t(
    `feature\\.${CODE.replace('_', '_-')}`,
    ['grant'],
    '{ name, level }',
    'Особенность в списке «Умения и особенности»',
  ),
  t(
    `resource\\.${CODE}`,
    ['setBase', 'add'],
    'число или кость',
    'Ресурс или столбец таблицы класса: ярость, кость боевых искусств',
  ),
  t(
    'needs_rule_review',
    ['grant'],
    '{ text, reason }',
    'Механика не записана данными: движок не угадывает, показывает для проверки',
  ),
];

export function findTarget(target: string): TargetDef | undefined {
  return TARGETS.find((def) => def.pattern.test(target));
}

/** Цель и операция есть в словаре. */
export function isKnownEffect(target: string, operation: RuleOperation): boolean {
  if (operation === 'choice') {
    return target.startsWith('choice.');
  }
  return findTarget(target)?.operations.includes(operation) ?? false;
}

/** Цель навыка по ID каталога: `skill:sleight-of-hand` → `skill.sleight_of_hand` (коды SKILLS). */
export function skillTarget(skillId: string): string {
  return `skill.${skillId.slice(skillId.indexOf(':') + 1).replace(/-/g, '_')}`;
}

/** ID навыка каталога по коду: `sleight_of_hand` → `skill:sleight-of-hand`. */
export function skillIdOf(code: string): string {
  return `skill:${code.replace(/_/g, '-')}`;
}

/** `item:thieves-tools` → `item-thieves-tools` для цели `tool.…`/`weapon.…`/`spell.…`. */
export function idKey(entityId: string): string {
  return entityId.replace(':', '-');
}

/** Обратное к `idKey`: `item-thieves-tools` → `item:thieves-tools`. */
export function keyId(key: string): string {
  return key.replace('-', ':');
}
