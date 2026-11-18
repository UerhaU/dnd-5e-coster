import type { Issue } from '@koster/rules';
import type { CharacterSummary } from '@koster/shared';
import { describe, expect, it } from 'vitest';
import { nameOf, signed, sortedIssues, sortedSkills, summaryLine } from './sheet-format';

const summary: CharacterSummary = {
  id: 'a',
  status: 'draft',
  name: 'Арания',
  level: 1,
  raceName: 'Эльф',
  subraceName: 'Высший эльф',
  className: 'Следопыт',
  backgroundName: 'Народный герой',
  createdAt: '2026-11-07T10:00:00.000Z',
  updatedAt: '2026-11-07T10:00:00.000Z',
  finalizedAt: null,
  portraitUpdatedAt: null,
};

describe('подписи листа', () => {
  it('модификатор со знаком; минус — настоящий', () => {
    expect([signed(2), signed(0), signed(-1)]).toEqual(['+2', '0', '−1']);
  });

  it('строка списка: разновидность, класс с уровнем, предыстория', () => {
    expect(summaryLine(summary)).toBe('Высший эльф, Следопыт 1, Народный герой');
    expect(
      summaryLine({
        ...summary,
        raceName: null,
        subraceName: null,
        className: null,
        backgroundName: null,
      }),
    ).toBe('1 уровень');
  });

  it('навыки — по-русски по алфавиту; ошибки — раньше предупреждений', () => {
    expect(sortedSkills({ stealth: 1, athletics: 2, arcana: 3 }).map(([c]) => c)).toEqual([
      'athletics',
      'arcana',
      'stealth',
    ]);
    const issues: Issue[] = [
      { code: 'w', severity: 'warning', message: 'w' },
      { code: 'e', severity: 'error', message: 'e' },
    ];
    expect(sortedIssues(issues).map((i) => i.code)).toEqual(['e', 'w']);
  });

  it('название объекта из словаря ответа, иначе ID', () => {
    expect(nameOf({ 'race:elf': 'Эльф' }, 'race:elf')).toBe('Эльф');
    expect(nameOf({}, 'race:elf')).toBe('race:elf');
  });
});
