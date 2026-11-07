import type { ChoiceDef, EffectSpec, FeatureEffects } from './model/choice.ts';

// Механика особенностей 1-го уровня данными (`feature-effects/v1`) — ПРЕДВАРИТЕЛЬНО,
// образец словаря для части Б: 13 классов 1-го уровня, расы и черты контрольных
// персонажей. Часть Б переносит это в каталог (где хранить — её решение) и дописывает
// остальные уровни, подклассы и все 105 черт. Здесь — только данные, без кода.

const V = 'feature-effects/v1' as const;

const fx = (
  entityId: string,
  feature: string,
  grants: EffectSpec[],
  choices: ChoiceDef[] = [],
): FeatureEffects => ({ schemaVersion: V, entityId, feature, grants, choices });

const text = (entityId: string, feature: string, textReason: string): FeatureEffects => ({
  schemaVersion: V,
  entityId,
  feature,
  grants: [],
  choices: [],
  textReason,
});

const MONK_WEAPONS = {
  categories: ['simple'],
  ranges: ['melee'],
  itemIds: ['item:shortsword'],
  excludeProperties: ['two_handed', 'heavy'],
};

const DRAGONS: [string, string, string][] = [
  ['black', 'Чёрный', 'acid'],
  ['blue', 'Синий', 'lightning'],
  ['brass', 'Латунный', 'fire'],
  ['bronze', 'Бронзовый', 'lightning'],
  ['copper', 'Медный', 'acid'],
  ['gold', 'Золотой', 'fire'],
  ['green', 'Зелёный', 'poison'],
  ['red', 'Красный', 'fire'],
  ['silver', 'Серебряный', 'cold'],
  ['white', 'Белый', 'cold'],
];

const dragonChoice = (
  id: string,
  label: string,
  grant: (damage: string) => EffectSpec[],
): ChoiceDef => ({
  id,
  label,
  kind: 'option',
  count: 1,
  options: DRAGONS.map(([code]) => code),
  optionGrants: Object.fromEntries(
    DRAGONS.map(([code, name, damage]) => [
      code,
      { label: name, grants: grant(damage), choices: [] },
    ]),
  ),
});

const opt = (label: string, grants: EffectSpec[]) => ({ label, grants, choices: [] });

export const SEED_EFFECTS: readonly FeatureEffects[] = [
  // Расы.
  fx('race:tiefling', 'Дьявольское наследие', [
    {
      target: 'spell.spell-thaumaturgy',
      operation: 'grant',
      value: { sourceKey: 'race:tiefling', mode: 'atWill', ability: 'cha' },
    },
    {
      target: 'spell.spell-hellish-rebuke',
      operation: 'grant',
      value: { sourceKey: 'race:tiefling', mode: 'oncePerRest', ability: 'cha' },
      unlockLevel: 3,
    },
    {
      target: 'spell.spell-darkness',
      operation: 'grant',
      value: { sourceKey: 'race:tiefling', mode: 'oncePerRest', ability: 'cha' },
      unlockLevel: 5,
    },
  ]),
  fx('race:hill-dwarf', 'Дварфийская выдержка', [
    { target: 'hp.per_level', operation: 'add', value: 1 },
  ]),
  text(
    'race:dwarf',
    'Знание камня',
    'Ситуативно: удвоенный бонус мастерства к Истории о каменной кладке',
  ),
  fx(
    'race:variant-human',
    'Черта',
    [],
    [{ id: 'feat', label: 'Черта', kind: 'feat', count: 1, options: null }],
  ),
  fx(
    'race:custom-lineage',
    'Черта',
    [],
    [{ id: 'feat', label: 'Черта', kind: 'feat', count: 1, options: null }],
  ),
  fx(
    'race:high-elf',
    'Заговор',
    [],
    [
      {
        id: 'cantrip',
        label: 'Заговор волшебника',
        kind: 'spell',
        count: 1,
        options: ['spells:class:wizard:0'],
        spell: {
          sourceKey: 'race:high-elf',
          mode: 'atWill',
          levels: [0],
          classLists: ['class:wizard'],
          ability: 'int',
        },
      },
    ],
  ),
  text('race:elf', 'Наследие фей', 'Ситуативно: преимущество против очарования, магия не усыпляет'),
  text('race:elf', 'Транс', 'Повествовательное: отдых 4 часа'),
  text(
    'race:half-elf',
    'Наследие фей',
    'Ситуативно: преимущество против очарования, магия не усыпляет',
  ),
  text(
    'race:half-orc',
    'Непоколебимая стойкость',
    'Действие в бою: раз в длинный отдых остаться с 1 хитом',
  ),
  text(
    'race:half-orc',
    'Свирепые атаки',
    'Действие в бою: лишняя кость урона при критическом попадании',
  ),
  text('race:halfling', 'Везучий', 'Действие в бою: переброс 1 на к20'),
  text('race:halfling', 'Храбрый', 'Ситуативно: преимущество против испуга'),
  text(
    'race:halfling',
    'Проворство полуросликов',
    'Действие в бою: перемещение сквозь крупных существ',
  ),
  text(
    'race:lightfoot-halfling',
    'Естественная скрытность',
    'Ситуативно: прятаться за существом крупнее',
  ),
  text('race:wood-elf', 'Маскировка в дикой местности', 'Ситуативно: прятаться в природной среде'),
  text(
    'race:gnome',
    'Гномья хитрость',
    'Ситуативно: преимущество на спасброски Инт, Мдр, Хар против магии',
  ),
  text(
    'race:rock-gnome',
    'Ремесленные знания',
    'Ситуативно: удвоенный бонус мастерства к Истории о магических предметах',
  ),
  text('race:rock-gnome', 'Заводная игрушка', 'Повествовательное'),
  text('race:rock-gnome', 'Зажигалка', 'Повествовательное'),
  text('race:rock-gnome', 'Музыкальная шкатулка', 'Повествовательное'),
  fx(
    'race:dragonborn',
    'Наследие драконов',
    [],
    [
      dragonChoice('ancestry', 'Драконий предок', (damage) => [
        { target: `resistance.${damage}`, operation: 'grant', value: true },
      ]),
    ],
  ),
  text('race:dragonborn', 'Оружие дыхания', 'Действие в бою: урон по области, тип — от предка'),
  text('race:dragonborn', 'Сопротивление урону', 'Записано в «Наследии драконов»: тип от предка'),

  // Классы, 1-й уровень.
  fx('class:barbarian', 'unarmored-defense', [
    {
      target: 'ac.formula',
      operation: 'formula',
      value: { base: 10, abilities: ['dex', 'con'], shield: true },
    },
  ]),
  text(
    'class:barbarian',
    'rage',
    'Действие в бою; число и урон ярости — столбцы таблицы (resource.rages, resource.rage_damage)',
  ),
  text(
    'class:bard',
    'bardic-inspiration',
    'Действие в бою: кость вдохновения, число использований — модификатор Харизмы',
  ),
  text('class:artificer', 'magical-tinkering', 'Повествовательное'),
  text('class:druid', 'druidic', 'Тайный язык друидов: объекта-языка в каталоге нет'),
  fx(
    'class:fighter',
    'fighting-style',
    [],
    [
      {
        id: 'style',
        label: 'Боевой стиль',
        kind: 'option',
        count: 1,
        options: ['archery', 'defense', 'dueling', 'great_weapon', 'protection', 'two_weapon'],
        optionGrants: {
          archery: opt('Стрельба', [
            { target: 'attack.ranged_weapon', operation: 'add', value: 2 },
          ]),
          defense: opt('Оборона', [
            {
              target: 'ac.bonus',
              operation: 'add',
              value: 1,
              conditions: [{ kind: 'armor', state: 'any' }],
            },
          ]),
          dueling: opt('Дуэлянт', [
            {
              target: 'damage.melee_weapon',
              operation: 'add',
              value: 2,
              conditions: [{ kind: 'text', text: 'оружие в одной руке, в другой нет оружия' }],
            },
          ]),
          great_weapon: opt('Сражение большим оружием', []),
          protection: opt('Защита', []),
          two_weapon: opt('Сражение двумя оружиями', []),
        },
      },
    ],
  ),
  text('class:fighter', 'second-wind', 'Действие в бою: 1к10 + уровень хитов раз в отдых'),
  fx('class:monk', 'unarmored-defense', [
    {
      target: 'ac.formula',
      operation: 'formula',
      value: { base: 10, abilities: ['dex', 'wis'], shield: false },
    },
  ]),
  fx('class:monk', 'martial-arts', [
    { target: 'weapon_ability', operation: 'grant', value: { ability: 'dex', when: MONK_WEAPONS } },
    {
      target: 'weapon_damage_die',
      operation: 'max',
      value: { dice: 'resource:martial_arts', when: MONK_WEAPONS },
    },
  ]),
  text(
    'class:paladin',
    'divine-sense',
    'Действие в бою: 1 + модификатор Харизмы раз в длинный отдых',
  ),
  fx('class:paladin', 'lay-on-hands', [
    { target: 'resource.lay_on_hands', operation: 'setBase', value: 5 },
  ]),
  fx(
    'class:ranger',
    'favored-enemy',
    [],
    [{ id: 'language', label: 'Язык избранного врага', kind: 'language', count: 1, options: null }],
  ),
  text('class:ranger', 'natural-explorer', 'Ситуативно: избранная местность'),
  fx(
    'class:rogue',
    'expertise',
    [],
    [
      {
        id: 'skills',
        label: 'Компетентность',
        kind: 'expertise',
        count: 2,
        options: ['proficient:skill', 'item:thieves-tools'],
      },
    ],
  ),
  text(
    'class:rogue',
    'sneak-attack',
    'Действие в бою; кость — столбец таблицы (resource.sneak_attack)',
  ),
  text('class:rogue', 'thieves-cant', 'Тайный язык: объекта-языка в каталоге нет'),
  fx('class:wizard', 'spellcasting', [
    { target: 'spells.spellbook.class:wizard', operation: 'setBase', value: 6 },
  ]),
  text('class:wizard', 'arcane-recovery', 'Действие на отдыхе'),

  // Подклассы 1-го уровня (ключей у особенностей подклассов нет — названия).
  fx('subclass:cleric-life', 'БОНУСНОЕ ВЛАДЕНИЕ', [
    { target: 'armor.heavy', operation: 'proficiency', value: 1 },
  ]),
  text('subclass:cleric-life', 'ПОБОРНИК ЖИЗНИ', 'Ситуативно: +2 + уровень заклинания к лечению'),
  fx(
    'subclass:sorcerer-draconic',
    'ДРАКОНИЙ ПРЕДОК',
    [{ target: 'language.draconic', operation: 'grant', value: true }],
    [dragonChoice('ancestry', 'Драконий предок', () => [])],
  ),
  fx('subclass:sorcerer-draconic', 'ДРАКОНЬЯ УСТОЙЧИВОСТЬ', [
    { target: 'hp.per_level', operation: 'add', value: 1 },
    {
      target: 'ac.formula',
      operation: 'formula',
      value: { base: 13, abilities: ['dex'], shield: true },
    },
  ]),
  text(
    'subclass:warlock-fiend',
    'РАСШИРЕННЫЙ СПИСОК ЗАКЛИНАНИЙ',
    'Список — в subclass-rules (spellLists), движок добавляет его к выбору',
  ),
  text(
    'subclass:warlock-fiend',
    'БЛАГОСЛОВЕНИЕ ТЕМНЕЙШЕГО',
    'Действие в бою: временные хиты при убийстве',
  ),

  // Черты.
  fx('feat:alert', '*', [{ target: 'initiative', operation: 'add', value: 5 }]),
  fx('feat:tough', '*', [{ target: 'hp.per_level', operation: 'add', value: 2 }]),
];
