import type { AbilityKey, EngineResult, Issue } from '@koster/rules';
import {
  ABILITIES,
  CONDITIONS,
  CREATURE_TYPES,
  DAMAGE_TYPES,
  SIZES,
  SKILLS,
  type CharacterComputed,
  type CharacterSummary,
} from '@koster/shared';

// Подписи листа персонажа (этап 4.1): числа и разбор считает движок, здесь — только текст.

/** Результат движка из ответа API: сервер считает тем же `@koster/rules`. */
export function engineResult(computed: CharacterComputed): EngineResult {
  return computed.result as EngineResult;
}

/** `+2`, `−1`, `0` — модификатор со знаком (минус — настоящий). */
export function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

const byId = (list: readonly { id: string; nameRu: string }[]) =>
  new Map<string, string>(list.map((x) => [x.id, x.nameRu]));

const ABILITY_NAMES = byId(ABILITIES);
const SKILL_NAMES = byId(SKILLS);
const DAMAGE_NAMES = byId(DAMAGE_TYPES);
const CONDITION_NAMES = byId(CONDITIONS);
const SIZE_NAMES = byId(SIZES);
const CREATURE_NAMES = byId(CREATURE_TYPES);

export const ABILITY_ORDER: readonly AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const abilityName = (key: string) => ABILITY_NAMES.get(key) ?? key;
export const skillName = (code: string) => SKILL_NAMES.get(code) ?? code;
export const damageTypeName = (code: string) => DAMAGE_NAMES.get(code) ?? code;
export const conditionName = (code: string) => CONDITION_NAMES.get(code) ?? code;
export const sizeName = (code: string | null) =>
  code === null ? '—' : (SIZE_NAMES.get(code) ?? code);
export const creatureTypeName = (code: string | null) =>
  code === null ? '—' : (CREATURE_NAMES.get(code) ?? code);

/** Навыки листа по-русски, по алфавиту. */
export function sortedSkills<T>(skills: Record<string, T>): [string, T][] {
  return Object.entries(skills).sort(([a], [b]) => skillName(a).localeCompare(skillName(b), 'ru'));
}

export const SPEED_NAMES: Record<string, string> = {
  walk: 'Ходьба',
  fly: 'Полёт',
  swim: 'Плавание',
  climb: 'Лазание',
  burrow: 'Копание',
};

export const SPELL_MODE_TEXT: Record<string, string> = {
  granted: 'выдано',
  choiceKnown: 'известное',
  spellbook: 'в книге',
  prepared: 'подготовлено',
  alwaysPrepared: 'всегда подготовлено',
  atWill: 'неограниченно',
  oncePerRest: 'раз в отдых',
};

export const CASTING_KIND_TEXT: Record<string, string> = {
  known: 'известные заклинания',
  prepared: 'подготовка',
  spellbook: 'книга заклинаний',
  innate: 'врождённая магия',
};

export const LOCATION_TEXT: Record<string, string> = {
  container: 'в контейнере',
  inventory: 'в рюкзаке',
  equipped: 'надето',
  held: 'в руке',
};

/** Название объекта каталога из словаря ответа; нет — сам ID. */
export function nameOf(names: Record<string, string>, id: string | undefined): string {
  if (id === undefined) return '';
  return names[id] ?? id;
}

/** Ошибки — первыми, затем предупреждения. */
export function sortedIssues(issues: Issue[]): Issue[] {
  return [...issues].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1,
  );
}

export const STATUS_TEXT: Record<CharacterSummary['status'], string> = {
  draft: 'Черновик',
  final: 'Готов',
};

/** «Эльф (высший эльф), Следопыт 1, Народный герой». */
export function summaryLine(c: CharacterSummary): string {
  const race = c.raceName ? (c.subraceName ? `${c.subraceName}` : c.raceName) : null;
  const cls =
    c.classLevels?.map((c) => `${c.name} ${c.level}`).join(' / ') ??
    (c.className ? `${c.className} ${c.level}` : `${c.level} уровень`);
  return [race, cls, c.backgroundName].filter((x) => x !== null).join(', ');
}

/** Время изменения для списка: «7 ноября 2026, 10:01». */
export function updatedText(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
