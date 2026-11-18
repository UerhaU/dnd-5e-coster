import type { Issue } from '@koster/rules';
import { describe, expect, it } from 'vitest';
import {
  answerOf,
  classResetList,
  emptyBuild,
  raceResetList,
  setAnswer,
  setClass,
  setRace,
  type SheetChoice,
} from './build-edit';
import { issueStep } from './steps';

const fighter = { id: 'class:fighter', revision: 1 };
const wizard = { id: 'class:wizard', revision: 1 };
const human = { id: 'race:human', revision: 1 };

function choice(id: string, label: string, answered: string[]): SheetChoice {
  return {
    id,
    label,
    kind: 'skill',
    count: 2,
    options: null,
    sourceId: id.split('#')[0] ?? id,
    answered,
  };
}

describe('правка сборки конструктором', () => {
  it('выборы класса — в строке 1-го уровня, остальные — в общих', () => {
    let build = setClass(emptyBuild(), fighter);
    build = setAnswer(build, 'class:fighter#skills.0', ['skill:athletics']);
    build = setAnswer(build, 'race:human#languages', ['language:elvish']);
    expect(build.levels[0]?.choices).toEqual({ 'class:fighter#skills.0': ['skill:athletics'] });
    expect(build.choices).toEqual({ 'race:human#languages': ['language:elvish'] });
    expect(answerOf(build, 'class:fighter#skills.0')).toEqual(['skill:athletics']);
  });

  it('смена класса сбрасывает выборы и подкласс, но не трогает расу (21.7)', () => {
    let build = setClass(emptyBuild(), fighter);
    build = setAnswer(build, 'class:fighter#skills.0', ['skill:athletics']);
    build = setAnswer(build, 'race:human#languages', ['language:elvish']);
    const choices = [
      choice('class:fighter#skills.0', 'Навыки класса', ['skill:athletics']),
      choice('race:human#languages', 'Языки', ['language:elvish']),
    ];
    expect(classResetList(build, choices, {})).toEqual(['Навыки класса']);
    const next = setClass(build, wizard);
    expect(next.levels[0]).toMatchObject({ class: wizard, subclass: null, choices: {} });
    expect(next.choices).toEqual({ 'race:human#languages': ['language:elvish'] });
  });

  it('смена расы сбрасывает её выборы и черту, выбранную расой', () => {
    let build = setRace(emptyBuild(), human);
    build = setAnswer(build, 'race:human#feat', ['feat:skilled']);
    build = setAnswer(build, 'feat:skilled#skills', ['skill:arcana']);
    build = setAnswer(build, 'background:sage#languages', ['language:dwarvish']);
    const choices = [
      choice('race:human#feat', 'Черта', ['feat:skilled']),
      choice('feat:skilled#skills', 'Навыки черты', ['skill:arcana']),
    ];
    expect(raceResetList(build, choices, {})).toEqual(['Черта', 'Навыки черты']);
    const next = setRace(build, { id: 'race:elf', revision: 1 });
    expect(next.choices).toEqual({ 'background:sage#languages': ['language:dwarvish'] });
    expect(next.subrace).toBeNull();
  });

  it('ошибка движка раскладывается по шагу', () => {
    const issue = (path: string): Issue => ({ code: 'x', severity: 'error', message: '', path });
    const choices = [choice('class:fighter#skills.0', 'Навыки', [])];
    expect(issueStep(issue('choices.class:fighter#skills.0'), choices)).toBe('proficiencies');
    expect(issueStep(issue('levels.0.subclass'), choices)).toBe('subclass');
    expect(issueStep(issue('levels'), choices)).toBe('class');
    expect(issueStep(issue('abilities.base'), choices)).toBe('abilities');
    expect(issueStep(issue('что-то'), choices)).toBe('review');
  });
});
