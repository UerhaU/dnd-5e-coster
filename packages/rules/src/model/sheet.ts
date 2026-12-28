import type { ChoiceDef } from './choice.ts';
import type { CatalogRef, Treasure } from './build.ts';

// Выход движка: лист с разбором каждого числа (раздел 22) и список ошибок и
// предупреждений (раздел 20).

export interface BreakdownPart {
  label: string;
  value: number;
  /** Объект каталога, давший часть: `race:tiefling`. */
  sourceId?: string;
  grantId?: string;
}

/** Разбор числа: «Бонус атаки кинжалом = Ловкость 12 (+1) + владение (+2)». */
export interface Breakdown {
  label: string;
  total: number;
  parts: BreakdownPart[];
  /** Ситуативное, не вошедшее в итог: «+2 к урону, если в другой руке нет оружия». */
  notes?: string[];
}

export type Severity = 'error' | 'warning';

export interface Issue {
  code: string;
  severity: Severity;
  message: string;
  /** Где в сборке: `choices.class:wizard#skills.0`, `abilities.base.str`. */
  path?: string;
  sourceId?: string;
}

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export interface Sourced<T> {
  value: T;
  sources: string[];
}

export interface InventoryItem {
  stackId: string;
  treasure?: Treasure;
  itemRevision?: number;
  preferredAbility?: AbilityKey;
  pinned?: boolean;
  containerId?: string;
  storage?: { limitLb: number; weightLb: number; incomplete: boolean; count: number };
  originalName?: string;
  light?: boolean;
  melee?: boolean;
  offHandHeld?: boolean;
  itemId: string | null;
  name: string;
  quantity: number;
  location: 'inventory' | 'equipped' | 'held' | 'container';
  slotType?: 'armor' | 'shield' | 'main_hand';
  grip?: 'one' | 'two' | 'versatile';
  usingTwoHands?: boolean;
  equipmentSlot?: 'armor' | 'shield' | 'main_hand' | 'off_hand';
  isPrimaryAttack: boolean;
  /** Вес одной штуки; `null` — неизвестен. */
  weightLb: number | null;
  /** Откуда выдан: строка снаряжения или предыстория. */
  source: string;
}

export interface DamagePart {
  dice: string;
  bonus: number;
  type: string | null;
  min: number;
  max: number;
  /** Как читать: `1к4 + 1`. */
  text: string;
}

export interface Attack {
  itemId: string;
  name: string;
  ability: AbilityKey;
  /** Характеристики, которыми можно атаковать (фехтовальное — обе). */
  abilityOptions: AbilityKey[];
  proficient: boolean;
  attackBonus: Breakdown;
  damage: DamagePart | null;
  /** Двуручный режим универсального оружия. */
  versatile: DamagePart | null;
  range: { normalFt: number; longFt: number } | null;
  isPrimary: boolean;
  stackId: string;
  ammunition?: { name: string; quantity: number };
  offHand?: boolean;
  bonusDamage?: DamagePart | null;
  usingTwoHands?: boolean;
  notes: string[];
}

export interface SpellcastingSource {
  key: string;
  sourceType: 'race' | 'class' | 'subclass' | 'feat' | 'item';
  title: string;
  ability: AbilityKey | null;
  kind: 'known' | 'prepared' | 'spellbook' | 'innate';
  slotPool: 'standard' | 'pact' | 'none';
  saveDc: Breakdown | null;
  attackBonus: Breakdown | null;
  cantrips: number | null;
  known: number | null;
  spellbook: number | null;
  prepared: Breakdown | null;
}

export interface SheetSpell {
  spellId: string;
  name: string;
  level: number;
  sourceKey: string;
  mode:
    | 'granted'
    | 'choiceKnown'
    | 'spellbook'
    | 'prepared'
    | 'alwaysPrepared'
    | 'atWill'
    | 'oncePerRest';
  /** Урон заговора на текущем уровне — из `rules.scaling` (Р82). */
  damage: { dice: string; type: string | null; label: string }[];
}

export interface ReviewItem {
  sourceId: string;
  text: string;
  reason: string;
}

export interface CharacterSheet {
  name: string;
  playerName: string;
  alignment: string | null;
  level: number;
  raceId: string | null;
  subraceId: string | null;
  backgroundId: string | null;
  classes: { classId: string; subclassId: string | null; level: number }[];
  proficiencyBonus: Breakdown;
  pointBuy: { spent: number; remaining: number; budget: number } | null;
  abilities: Record<AbilityKey, { base: number; score: Breakdown; modifier: number }>;
  savingThrows: Record<AbilityKey, { proficient: boolean; total: Breakdown }>;
  skills: Record<string, { ability: AbilityKey; multiplier: number; total: Breakdown }>;
  passivePerception: Breakdown;
  hitPoints: { max: Breakdown; current: number; temporary: number };
  hitDice: { die: number; total: number; spent: number }[];
  initiative: Breakdown;
  speed: Record<'walk' | 'fly' | 'swim' | 'climb' | 'burrow', Breakdown | null>;
  armorClass: Breakdown & { formula: string };
  size: string | null;
  creatureType: string | null;
  senses: Record<string, Breakdown>;
  resistances: Sourced<string>[];
  immunities: Sourced<string>[];
  vulnerabilities: Sourced<string>[];
  conditionImmunities: Sourced<string>[];
  proficiencies: {
    armor: Sourced<string>[];
    weapons: Sourced<string>[];
    tools: (Sourced<string> & { multiplier: number })[];
    vehicles: Sourced<string>[];
    languages: Sourced<string>[];
  };
  features: { key: string; name: string; sourceId: string; level: number }[];
  resources: Record<string, Sourced<number | string>>;
  inventory: InventoryItem[];
  coins: { cp: number; sp: number; ep: number; gp: number; pp: number };
  weight: {
    total: Breakdown;
    capacity: Breakdown;
    pushDragLift: number;
    unknownWeightItems: number;
  };
  attacks: Attack[];
  spellcasting: SpellcastingSource[];
  spellSlots: number[];
  pactSlots: { count: number; level: number } | null;
  spells: SheetSpell[];
  /** Выборы, которые объявили источники: по ним конструктор строит шаги. */
  choices: (ChoiceDef & { sourceId: string; buildLevel?: number | null; answered: string[] })[];
  /** Механика, которую движок не применил: нужна проверка или запись данными (часть Б). */
  review: ReviewItem[];
  /** Все объекты каталога, на которые опирается расчёт, с ревизиями. */
  references: CatalogRef[];
}

export interface EngineResult {
  sheet: CharacterSheet;
  issues: Issue[];
  /** Блокирующих ошибок нет: персонажа можно финализировать. */
  canFinalize: boolean;
}
