import { isDeepStrictEqual as same } from 'node:util';
import type { CharacterBuild, CharacterSheet } from '@koster/rules';
import { HttpError } from '../errors';

// Подтверждение одним запросом. Отмена и предварительный просмотр не меняют user.db.
export function checkLevelUp(
  before: CharacterBuild,
  after: CharacterBuild,
  previous: CharacterSheet,
  next: CharacterSheet,
) {
  const { levels, choices, ...base } = before;
  const { levels: rows, choices: newChoices, ...nextBase } = after;
  const last = rows.at(-1);
  if (
    !last ||
    rows.length !== levels.length + 1 ||
    last.hitPoints.method !== 'average' ||
    !same(base, nextBase)
  ) {
    throw new HttpError(
      'conflict',
      'Можно добавить только один уровень без изменения исходных данных героя',
    );
  }
  for (const [i, row] of levels.entries()) {
    const updated = rows[i];
    if (
      !updated ||
      !same(row.class, updated.class) ||
      !same(row.hitPoints, updated.hitPoints) ||
      (!same(row.subclass, updated.subclass) && (row.subclass || row.class.id !== last.class.id))
    ) {
      throw new HttpError('conflict', 'Нельзя изменить ранее полученный класс, подкласс или хиты');
    }
  }
  const known = new Map(previous.choices.map((c) => [c.id, c]));
  const allowed = new Set(next.choices.map((c) => c.id));
  const checkAnswers = (old: typeof choices, current: typeof choices) => {
    for (const id of new Set([...Object.keys(old), ...Object.keys(current)])) {
      if (same(old[id], current[id])) continue;
      if (!allowed.has(id) || (known.has(id) && !known.get(id)?.spell)) {
        throw new HttpError('conflict', 'Нельзя заменить выбор предыдущего уровня');
      }
    }
  };
  checkAnswers(choices, newChoices);
  rows.forEach((row, i) => checkAnswers(levels[i]?.choices ?? {}, row.choices));
  for (const choice of previous.choices) {
    const current = next.choices.find((c) => c.id === choice.id);
    if (!current || same(current.answered, choice.answered)) continue;
    const spell = choice.spell;
    if (!spell || !['prepared', 'spellbook', 'choiceKnown'].includes(spell.mode))
      throw new HttpError('conflict', 'Проверьте выборы предыдущего уровня');
    if (spell.mode === 'prepared') continue;
    const owner = next.classes.find(
      (c) => c.classId === spell.sourceKey || c.subclassId === spell.sourceKey,
    );
    const canSwap =
      owner?.classId === last.class.id && spell.mode === 'choiceKnown' && !spell.levels.includes(0);
    const removed = choice.answered.filter((v) => !current.answered.includes(v));
    if (removed.length > (canSwap ? 1 : 0))
      throw new HttpError(
        'conflict',
        canSwap
          ? 'При повышении можно заменить одно известное заклинание'
          : 'Сохраните прежние заговоры и записи в книге',
      );
  }
}
