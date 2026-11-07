// Кости урона: разбор `1d8`, `2d6+1`, диапазон (14.4) и запись по-русски (`1к8 + 1`).

export interface Dice {
  count: number;
  sides: number;
  flat: number;
}

export function parseDice(formula: string): Dice | null {
  const match = /^(?:(\d+)d(\d+))?(?:\+?(\d+))?$/.exec(formula);
  if (!match || (match[1] === undefined && match[3] === undefined)) return null;
  return {
    count: Number(match[1] ?? 0),
    sides: Number(match[2] ?? 0),
    flat: Number(match[3] ?? 0),
  };
}

export function diceRange(dice: Dice, bonus: number): { min: number; max: number } {
  return {
    min: Math.max(0, dice.count + dice.flat + bonus),
    max: Math.max(0, dice.count * dice.sides + dice.flat + bonus),
  };
}

/** Среднее значение кости — для сравнения: «кость не меньше». */
export function diceAverage(dice: Dice): number {
  return (dice.count * (dice.sides + 1)) / 2 + dice.flat;
}

export function formatDice(dice: Dice, bonus = 0): string {
  const flat = dice.flat + bonus;
  const roll = dice.count > 0 ? `${dice.count}к${dice.sides}` : '';
  if (!roll) return String(flat);
  if (flat === 0) return roll;
  return flat > 0 ? `${roll} + ${flat}` : `${roll} − ${Math.abs(flat)}`;
}
