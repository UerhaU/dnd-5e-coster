import type { CatalogEntry } from '../model/catalog.ts';
import type { ChoiceDef, ChoiceKind } from '../model/choice.ts';

// Проверка значения выбора по шаблонам `ChoiceDef.options` (`choice.ts`).

export const ABILITY_CODES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** Шаблон по умолчанию для `options: null` — «из любых» этого вида. */
const ANY_BY_KIND: Partial<Record<ChoiceKind, string[]>> = {
  skill: ['any:skill'],
  expertise: ['proficient:skill', 'proficient:tool'],
  tool: ['any:tool'],
  weapon: ['category:simple', 'category:martial'],
  language: ['any:language'],
  proficiency: ['any:skill', 'any:tool'],
  ability: ['any:ability'],
  feat: ['any:feat'],
};

export function patternsOf(choice: ChoiceDef): string[] {
  return choice.options ?? ANY_BY_KIND[choice.kind] ?? [];
}

export type Lookup = (id: string) => CatalogEntry | undefined;

/**
 * Подходит ли значение под шаблон. `proficient:*` проверяется позже, когда все владения
 * собраны: здесь — только вид значения.
 */
export function matchesPattern(value: string, pattern: string, lookup: Lookup): boolean {
  if (value === pattern) return true;
  const [kind, arg] = splitPattern(pattern);
  const entry = lookup(value);
  switch (kind) {
    case 'any':
      if (arg === 'ability') return (ABILITY_CODES as readonly string[]).includes(value);
      if (arg === 'tool') return entry?.item?.kind === 'tool';
      return entry?.category === arg;
    case 'group':
      return entry?.item?.category === arg;
    case 'category':
      return entry?.item?.kind === 'weapon' && (entry.item.category ?? '').startsWith(`${arg}_`);
    case 'spells': {
      // `spells:class:wizard:0` — заклинание списка класса этого уровня.
      const at = arg.lastIndexOf(':');
      const spell = entry?.spell;
      if (!spell) return false;
      return (
        spell.level === Number(arg.slice(at + 1)) &&
        spell.classes.includes(arg.slice(0, at) as never)
      );
    }
    case 'proficient':
      return arg === 'skill' ? entry?.category === 'skill' : entry?.item?.kind === 'tool';
    default:
      return false;
  }
}

function splitPattern(pattern: string): [string, string] {
  const index = pattern.indexOf(':');
  return [pattern.slice(0, index), pattern.slice(index + 1)];
}

export function isAllowed(value: string, choice: ChoiceDef, lookup: Lookup): boolean {
  if (choice.except?.includes(value)) return false;
  return patternsOf(choice).some((pattern) => matchesPattern(value, pattern, lookup));
}

/** Код значения для подстановки `{option}` и целей: `skill:history` → `history`. */
export function codeOf(value: string): string {
  const index = value.indexOf(':');
  return index < 0 ? value : value.slice(index + 1);
}
