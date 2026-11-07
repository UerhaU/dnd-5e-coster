import type { BuildInput } from './helpers.ts';

// Сборки контрольных персонажей 1-го уровня (бриф 4.1, п. 7) и ожидаемые числа,
// посчитанные вручную в комментариях; закуп у всех — ровно 27 очков.

export interface Expected {
  hp: number;
  ac: number;
  initiative: number;
  speed: number;
  passivePerception: number;
  saves: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>;
  /** ID предмета → [бонус атаки, урон текстом]. */
  attacks: Record<string, [number, string]>;
  casting?: {
    dc: number;
    attack: number;
    cantrips: number;
    known?: number;
    prepared?: number;
    spellbook?: number;
  };
  slots?: number[];
}

export const BARBARIAN: BuildInput = {
  race: 'race:half-orc',
  background: 'background:outlander',
  class: 'class:barbarian',
  // 9 + 7 + 5 + 0 + 4 + 2 = 27; полуорк: Сил +2, Тел +1 → 17, 14, 14, 8, 12, 10.
  base: { str: 15, dex: 14, con: 13, int: 8, wis: 12, cha: 10 },
  choices: {
    'background:outlander#tools.0': ['item:lute'],
    'background:outlander#languages.0': ['language:giant'],
  },
  classChoices: {
    'class:barbarian#skills.0': ['skill:animal-handling', 'skill:perception'],
    'class:barbarian#equipment.0': ['0'],
    'class:barbarian#equipment.1': ['0'],
  },
};

export const BARD: BuildInput = {
  race: 'race:human',
  background: 'background:entertainer',
  class: 'class:bard',
  // 0 + 7 + 5 + 2 + 4 + 9 = 27; человек +1 ко всем → 9, 15, 14, 11, 13, 16.
  base: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
  choices: {
    'race:human#languages': ['language:elvish'],
    'background:entertainer#tools.0': ['item:flute'],
  },
  classChoices: {
    'class:bard#tools.0': ['item:drum', 'item:dulcimer', 'item:horn'],
    'class:bard#skills.0': ['skill:perception', 'skill:persuasion', 'skill:insight'],
    'class:bard#equipment.0': ['0'],
    'class:bard#equipment.1': ['1'],
    'class:bard#equipment.2': ['0'],
    'class:bard#cantrips': ['spell:vicious-mockery', 'spell:minor-illusion'],
    'class:bard#known': [
      'spell:healing-word',
      'spell:dissonant-whispers',
      'spell:faerie-fire',
      'spell:charm-person',
    ],
  },
};

export const CONTROL: Record<string, [BuildInput, Expected]> = {
  'Варвар (полуорк, чужеземец)': [
    BARBARIAN,
    {
      hp: 14, // 12 + Тел 2
      ac: 14, // Защита без доспехов: 10 + Лов 2 + Тел 2
      initiative: 2,
      speed: 30,
      passivePerception: 13, // 10 + Мдр 1 + 2
      saves: { str: 5, con: 4, dex: 2 },
      attacks: {
        'item:greataxe': [5, '1к12 + 3'], // Сил 3 + 2
        'item:handaxe': [5, '1к6 + 3'],
        'item:javelin': [5, '1к6 + 3'],
      },
    },
  ],
  'Бард (человек, артист)': [
    BARD,
    {
      hp: 10, // 8 + 2
      ac: 13, // кожаный 11 + Лов 2
      initiative: 2,
      speed: 30,
      passivePerception: 13,
      saves: { dex: 4, cha: 5 },
      attacks: { 'item:rapier': [4, '1к8 + 2'], 'item:dagger': [4, '1к4 + 2'] },
      casting: { dc: 13, attack: 5, cantrips: 2, known: 4 }, // 8 + 2 + Хар 3
      slots: [2],
    },
  ],
  'Жрец домена жизни (холмовой дварф, прислужник)': [
    {
      race: 'race:dwarf',
      subrace: 'race:hill-dwarf',
      background: 'background:acolyte',
      class: 'class:cleric',
      subclass: 'subclass:cleric-life',
      // 7 + 0 + 7 + 2 + 9 + 2 = 27; дварф Тел +2, холмовой Мдр +1 → 14, 8, 16, 10, 16, 10.
      base: { str: 14, dex: 8, con: 14, int: 10, wis: 15, cha: 10 },
      choices: {
        'race:dwarf#tools.0': ['item:smiths-tools'],
        'background:acolyte#languages.0': ['language:elvish', 'language:celestial'],
      },
      classChoices: {
        'class:cleric#skills.0': ['skill:history', 'skill:medicine'],
        'class:cleric#equipment.0': ['1'],
        'class:cleric#equipment.1': ['2'],
        'class:cleric#equipment.2': ['0'],
        'class:cleric#equipment.3': ['0'],
        'class:cleric#equipment.4.0.1': ['item:amulet'],
        'class:cleric#cantrips': ['spell:sacred-flame', 'spell:guidance', 'spell:light'],
        'class:cleric#prepared': [
          'spell:healing-word',
          'spell:shield-of-faith',
          'spell:guiding-bolt',
          'spell:sanctuary',
        ],
      },
    },
    {
      hp: 12, // 8 + Тел 3 + Дварфийская выдержка 1
      ac: 18, // кольчуга 16 (тяжёлые — домен жизни) + щит 2
      initiative: -1,
      speed: 25,
      passivePerception: 13,
      saves: { wis: 5, cha: 2 },
      attacks: {
        'item:warhammer': [4, '1к8 + 2'], // владение — дварфийская боевая тренировка
        'item:light-crossbow': [1, '1к8 − 1'],
      },
      casting: { dc: 13, attack: 5, cantrips: 3, prepared: 4 }, // Мдр 3 + 1
      slots: [2],
    },
  ],
  'Друид (лесной эльф, отшельник)': [
    {
      race: 'race:elf',
      subrace: 'race:wood-elf',
      background: 'background:hermit',
      class: 'class:druid',
      // 0 + 7 + 7 + 2 + 9 + 2 = 27; эльф Лов +2, лесной Мдр +1 → 8, 16, 14, 10, 16, 10.
      base: { str: 8, dex: 14, con: 14, int: 10, wis: 15, cha: 10 },
      choices: {
        'background:hermit#languages.0': ['language:sylvan'],
        // Набор травника — и у друида, и у отшельника: замена (PHB).
        'dup#tool.item-herbalism-kit': ['item:navigators-tools'],
      },
      classChoices: {
        'class:druid#skills.0': ['skill:nature', 'skill:survival'],
        'class:druid#equipment.0': ['0'],
        'class:druid#equipment.1': ['0'],
        'class:druid#equipment.2.0.2': ['item:sprig-of-mistletoe'],
        'class:druid#cantrips': ['spell:druidcraft', 'spell:produce-flame'],
        'class:druid#prepared': [
          'spell:goodberry',
          'spell:entangle',
          'spell:faerie-fire',
          'spell:thunderwave',
        ],
      },
    },
    {
      hp: 10,
      ac: 16, // кожаный 11 + Лов 3 + щит 2
      initiative: 3,
      speed: 35, // лесной эльф заменяет 30
      passivePerception: 15, // 10 + Мдр 3 + владение (эльф) 2
      saves: { int: 2, wis: 5 },
      attacks: { 'item:scimitar': [5, '1к6 + 3'] },
      casting: { dc: 13, attack: 5, cantrips: 2, prepared: 4 },
      slots: [2],
    },
  ],
  'Воин (разновидность человека, солдат)': [
    {
      race: 'race:human',
      subrace: 'race:variant-human',
      background: 'background:soldier',
      class: 'class:fighter',
      // 9 + 5 + 7 + 0 + 4 + 2 = 27; +1 Сил, +1 Тел → 16, 13, 15, 8, 12, 10.
      base: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
      choices: {
        'race:variant-human#ability.0': ['str', 'con'],
        'race:human#languages': ['language:dwarvish'],
        'race:variant-human#skills.0': ['skill:history'],
        'race:variant-human#Черта.feat': ['feat:alert'],
        'background:soldier#tools.0': ['item:dice-set'],
      },
      classChoices: {
        'class:fighter#skills.0': ['skill:perception', 'skill:survival'],
        'class:fighter#fighting-style.style': ['defense'],
        'class:fighter#equipment.0': ['0'],
        'class:fighter#equipment.1': ['0'],
        'class:fighter#equipment.1.0.0': ['item:longsword'],
        'class:fighter#equipment.2': ['0'],
        'class:fighter#equipment.3': ['0'],
      },
    },
    {
      hp: 12,
      ac: 19, // кольчуга 16 + щит 2 + Оборона 1
      initiative: 6, // Лов 1 + Бдительный 5
      speed: 30,
      passivePerception: 13,
      saves: { str: 5, con: 4 },
      attacks: { 'item:longsword': [5, '1к8 + 3'], 'item:light-crossbow': [3, '1к8 + 1'] },
    },
  ],
  'Монах (легконогий полурослик, беспризорник)': [
    {
      race: 'race:halfling',
      subrace: 'race:lightfoot-halfling',
      background: 'background:urchin',
      class: 'class:monk',
      // 0 + 9 + 7 + 2 + 9 + 0 = 27; Лов +2, Хар +1 → 8, 17, 14, 10, 15, 9.
      base: { str: 8, dex: 15, con: 14, int: 10, wis: 15, cha: 8 },
      classChoices: {
        'class:monk#mixed.0': ['item:flute'],
        'class:monk#skills.0': ['skill:acrobatics', 'skill:insight'],
        'class:monk#equipment.0': ['0'],
        'class:monk#equipment.1': ['1'],
      },
    },
    {
      hp: 10,
      ac: 15, // 10 + Лов 3 + Мдр 2
      initiative: 3,
      speed: 25,
      passivePerception: 12,
      saves: { str: 1, dex: 5 },
      attacks: {
        'item:shortsword': [5, '1к6 + 3'], // оружие монаха: Ловкость
        'item:dart': [5, '1к4 + 3'],
      },
    },
  ],
  'Паладин (драконорождённый, благородный)': [
    {
      race: 'race:dragonborn',
      background: 'background:noble',
      class: 'class:paladin',
      // 9 + 0 + 7 + 0 + 2 + 9 = 27; Сил +2, Хар +1 → 17, 8, 14, 8, 10, 16.
      base: { str: 15, dex: 8, con: 14, int: 8, wis: 10, cha: 15 },
      choices: {
        'race:dragonborn#Наследие драконов.ancestry': ['red'],
        'background:noble#tools.0': ['item:dragonchess-set'],
        'background:noble#languages.0': ['language:elvish'],
      },
      classChoices: {
        'class:paladin#skills.0': ['skill:athletics', 'skill:insight'],
        'class:paladin#equipment.0': ['0'],
        'class:paladin#equipment.0.0.0': ['item:longsword'],
        'class:paladin#equipment.1': ['0'],
        'class:paladin#equipment.2': ['0'],
        'class:paladin#equipment.3.0.1': ['item:emblem'],
      },
    },
    {
      hp: 12,
      ac: 18,
      initiative: -1,
      speed: 30,
      passivePerception: 10,
      saves: { wis: 2, cha: 5 },
      attacks: { 'item:longsword': [5, '1к8 + 3'], 'item:javelin': [5, '1к6 + 3'] },
    },
  ],
  'Следопыт (высший эльф, народный герой)': [
    {
      race: 'race:elf',
      subrace: 'race:high-elf',
      background: 'background:folk-hero',
      class: 'class:ranger',
      // 2 + 9 + 7 + 2 + 7 + 0 = 27; Лов +2, Инт +1 → 10, 17, 14, 11, 14, 8.
      base: { str: 10, dex: 15, con: 14, int: 10, wis: 14, cha: 8 },
      choices: {
        'race:high-elf#languages': ['language:draconic'],
        'race:high-elf#Заговор.cantrip': ['spell:fire-bolt'],
        'background:folk-hero#tools.0': ['item:carpenters-tools'],
      },
      classChoices: {
        'class:ranger#skills.0': ['skill:athletics', 'skill:stealth', 'skill:nature'],
        'class:ranger#favored-enemy.language': ['language:goblin'],
        'class:ranger#equipment.0': ['0'],
        'class:ranger#equipment.1': ['0'],
        'class:ranger#equipment.2': ['1'],
      },
    },
    {
      hp: 12,
      ac: 16, // чешуйчатый 14 + Лов (не больше 2)
      initiative: 3,
      speed: 30,
      passivePerception: 14,
      saves: { str: 2, dex: 5 },
      attacks: { 'item:shortsword': [5, '1к6 + 3'], 'item:longbow': [5, '1к8 + 3'] },
    },
  ],
  'Плут (полуэльф, преступник)': [
    {
      race: 'race:half-elf',
      background: 'background:criminal',
      class: 'class:rogue',
      // 0 + 9 + 7 + 4 + 2 + 5 = 27; Хар +2, Лов +1, Тел +1 → 8, 16, 15, 12, 10, 15.
      base: { str: 8, dex: 15, con: 14, int: 12, wis: 10, cha: 13 },
      choices: {
        'race:half-elf#ability.0': ['dex', 'con'],
        'race:half-elf#skills.0': ['skill:athletics', 'skill:persuasion'],
        'race:half-elf#languages': ['language:halfling'],
        'background:criminal#tools.0': ['item:playing-card-set'],
        'dup#tool.item-thieves-tools': ['item:poisoners-kit'],
      },
      classChoices: {
        'class:rogue#skills.0': [
          'skill:acrobatics',
          'skill:insight',
          'skill:perception',
          'skill:sleight-of-hand',
        ],
        'class:rogue#expertise.skills': ['skill:stealth', 'item:thieves-tools'],
        'class:rogue#equipment.0': ['0'],
        'class:rogue#equipment.1': ['0'],
        'class:rogue#equipment.2': ['0'],
      },
    },
    {
      hp: 10,
      ac: 14,
      initiative: 3,
      speed: 30,
      passivePerception: 12,
      saves: { dex: 5, int: 3 },
      attacks: {
        'item:rapier': [5, '1к8 + 3'],
        'item:shortbow': [5, '1к6 + 3'],
        'item:dagger': [5, '1к4 + 3'],
      },
    },
  ],
  'Чародей драконьей крови (тифлинг, мудрец)': [
    {
      race: 'race:tiefling',
      background: 'background:sage',
      class: 'class:sorcerer',
      subclass: 'subclass:sorcerer-draconic',
      // 0 + 7 + 7 + 2 + 2 + 9 = 27; Инт +1, Хар +2 → 8, 14, 14, 11, 10, 17.
      base: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 15 },
      choices: { 'background:sage#languages.0': ['language:elvish', 'language:dwarvish'] },
      classChoices: {
        'class:sorcerer#skills.0': ['skill:deception', 'skill:persuasion'],
        'subclass:sorcerer-draconic#ДРАКОНИЙ ПРЕДОК.ancestry': ['red'],
        'class:sorcerer#equipment.0': ['0'],
        'class:sorcerer#equipment.1': ['0'],
        'class:sorcerer#equipment.2': ['1'],
        'class:sorcerer#cantrips': [
          'spell:fire-bolt',
          'spell:ray-of-frost',
          'spell:light',
          'spell:mage-hand',
        ],
        'class:sorcerer#known': ['spell:magic-missile', 'spell:shield'],
      },
    },
    {
      hp: 9, // 6 + Тел 2 + Драконья устойчивость 1
      ac: 15, // 13 + Лов 2
      initiative: 2,
      speed: 30,
      passivePerception: 10,
      saves: { con: 4, cha: 5 },
      attacks: { 'item:light-crossbow': [4, '1к8 + 2'], 'item:dagger': [4, '1к4 + 2'] },
      casting: { dc: 13, attack: 5, cantrips: 4, known: 2 },
      slots: [2],
    },
  ],
  'Колдун исчадия (полуэльф, шарлатан)': [
    {
      race: 'race:half-elf',
      background: 'background:charlatan',
      class: 'class:warlock',
      subclass: 'subclass:warlock-fiend',
      // 0 + 7 + 7 + 2 + 2 + 9 = 27; Хар +2, Лов +1, Тел +1 → 8, 15, 15, 10, 10, 17.
      base: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 15 },
      choices: {
        'race:half-elf#ability.0': ['dex', 'con'],
        'race:half-elf#skills.0': ['skill:perception', 'skill:insight'],
        'race:half-elf#languages': ['language:abyssal'],
      },
      classChoices: {
        'class:warlock#skills.0': ['skill:arcana', 'skill:intimidation'],
        'class:warlock#equipment.0': ['0'],
        'class:warlock#equipment.1': ['1'],
        'class:warlock#equipment.1.1.0': ['item:wand'],
        'class:warlock#equipment.2': ['0'],
        'class:warlock#equipment.3.0.1': ['item:quarterstaff'],
        'class:warlock#cantrips': ['spell:eldritch-blast', 'spell:minor-illusion'],
        // Огненные ладони — из расширенного списка исчадия, не из списка колдуна.
        'class:warlock#known': ['spell:hex', 'spell:burning-hands'],
      },
    },
    {
      hp: 10,
      ac: 13,
      initiative: 2,
      speed: 30,
      passivePerception: 12,
      saves: { wis: 2, cha: 5 },
      attacks: {
        'item:light-crossbow': [4, '1к8 + 2'],
        'item:quarterstaff': [1, '1к6 − 1'],
        'item:dagger': [4, '1к4 + 2'],
      },
      casting: { dc: 13, attack: 5, cantrips: 2, known: 2 },
    },
  ],
  'Волшебник (скальный гном, мудрец)': [
    {
      race: 'race:gnome',
      subrace: 'race:rock-gnome',
      background: 'background:sage',
      class: 'class:wizard',
      // 0 + 7 + 7 + 7 + 4 + 2 = 27; гном Инт +2, скальный Тел +1 → 8, 14, 15, 16, 12, 10.
      base: { str: 8, dex: 14, con: 14, int: 14, wis: 12, cha: 10 },
      choices: { 'background:sage#languages.0': ['language:elvish', 'language:dwarvish'] },
      classChoices: {
        'class:wizard#skills.0': ['skill:investigation', 'skill:medicine'],
        'class:wizard#equipment.0': ['1'],
        'class:wizard#equipment.1': ['0'],
        'class:wizard#equipment.2': ['0'],
        'class:wizard#cantrips': ['spell:fire-bolt', 'spell:mage-hand', 'spell:prestidigitation'],
        'class:wizard#spellbook': [
          'spell:magic-missile',
          'spell:shield',
          'spell:mage-armor',
          'spell:sleep',
          'spell:detect-magic',
          'spell:burning-hands',
        ],
        'class:wizard#prepared': [
          'spell:magic-missile',
          'spell:shield',
          'spell:mage-armor',
          'spell:sleep',
        ],
      },
    },
    {
      hp: 8,
      ac: 12,
      initiative: 2,
      speed: 25,
      passivePerception: 11,
      saves: { int: 5, wis: 3 },
      attacks: { 'item:dagger': [4, '1к4 + 2'] },
      casting: { dc: 13, attack: 5, cantrips: 3, prepared: 4, spellbook: 6 },
      slots: [2],
    },
  ],
  'Изобретатель (горный дварф, гильдейский ремесленник)': [
    {
      race: 'race:dwarf',
      subrace: 'race:mountain-dwarf',
      background: 'background:guild-artisan',
      class: 'class:artificer',
      // 7 + 2 + 7 + 9 + 2 + 0 = 27; дварф Тел +2, горный Сил +2 → 16, 10, 16, 15, 10, 8.
      base: { str: 14, dex: 10, con: 14, int: 15, wis: 10, cha: 8 },
      choices: {
        'race:dwarf#tools.0': ['item:smiths-tools'],
        'background:guild-artisan#tools.0': ['item:alchemists-supplies'],
        'background:guild-artisan#languages.0': ['language:elvish'],
      },
      classChoices: {
        'class:artificer#tools.0': ['item:carpenters-tools'],
        'class:artificer#skills.0': ['skill:arcana', 'skill:investigation'],
        'class:artificer#equipment.0.0.0': ['item:handaxe', 'item:mace'],
        'class:artificer#equipment.2': ['1'],
        'class:artificer#cantrips': ['spell:mending', 'spell:fire-bolt'],
        'class:artificer#prepared': ['spell:cure-wounds', 'spell:faerie-fire'],
      },
    },
    {
      hp: 11,
      ac: 14, // чешуйчатый 14 + Лов 0
      initiative: 0,
      speed: 25,
      passivePerception: 10,
      saves: { con: 5, int: 4 },
      attacks: {
        'item:handaxe': [5, '1к6 + 3'],
        'item:mace': [5, '1к6 + 3'],
        'item:light-crossbow': [2, '1к8'],
      },
      casting: { dc: 12, attack: 4, cantrips: 2, prepared: 2 }, // Инт 2 + половина уровня 0
      slots: [2],
    },
  ],
};

/** Тифлинг-волшебник сценариев 21.1, 21.3, 21.5, 21.7. */
export const TIEFLING_WIZARD: BuildInput = {
  race: 'race:tiefling',
  background: 'background:sage',
  class: 'class:wizard',
  // 21.1: база Инт 15 и Хар 15; 9 + 9 + 7 + 2 + 0 + 0 = 27.
  base: { str: 8, dex: 14, con: 10, int: 15, wis: 8, cha: 15 },
  choices: { 'background:sage#languages.0': ['language:elvish', 'language:dwarvish'] },
  classChoices: {
    'class:wizard#skills.0': ['skill:investigation', 'skill:medicine'],
    'class:wizard#equipment.0': ['1'],
    'class:wizard#equipment.1': ['0'],
    'class:wizard#equipment.2': ['0'],
    'class:wizard#cantrips': ['spell:fire-bolt', 'spell:mage-hand', 'spell:light'],
    'class:wizard#spellbook': [
      'spell:magic-missile',
      'spell:shield',
      'spell:mage-armor',
      'spell:sleep',
      'spell:detect-magic',
      'spell:burning-hands',
    ],
    'class:wizard#prepared': [
      'spell:magic-missile',
      'spell:shield',
      'spell:mage-armor',
      'spell:sleep',
    ],
  },
};
