import type { ChoiceKind, Issue } from '@koster/rules';
import type { SheetChoice } from './build-edit';

// Шаги конструктора: порядок раздела 6 документа движка, названия — макет Д1
// (design/d1/04-creator.html). Ошибки движка раскладываются по шагам по `issue.path`.

export const STEPS = [
  { key: 'basics', title: 'Основное', heading: 'Основное' },
  { key: 'race', title: 'Раса', heading: 'Выберите расу' },
  { key: 'class', title: 'Класс', heading: 'Выберите класс' },
  { key: 'subclass', title: 'Подкласс', heading: 'Подкласс' },
  { key: 'background', title: 'Предыстория', heading: 'Выберите предысторию' },
  { key: 'alignment', title: 'Мировоззрение', heading: 'Мировоззрение' },
  { key: 'abilities', title: 'Характеристики', heading: 'Характеристики' },
  { key: 'proficiencies', title: 'Владения и языки', heading: 'Владения и языки' },
  { key: 'features', title: 'Особенности', heading: 'Особенности с выбором' },
  { key: 'equipment', title: 'Снаряжение', heading: 'Стартовое снаряжение' },
  { key: 'spells', title: 'Заклинания', heading: 'Заклинания' },
  { key: 'portrait', title: 'Портрет и описание', heading: 'Портрет и описание' },
  { key: 'review', title: 'Проверка', heading: 'Проверка персонажа' },
] as const;

export type StepKey = (typeof STEPS)[number]['key'];

export const stepIndex = (key: StepKey) => STEPS.findIndex((step) => step.key === key);

/** На каком шаге показывается выбор этого вида. */
const KIND_STEP: Record<ChoiceKind, StepKey> = {
  ability: 'abilities',
  ability_option: 'abilities',
  skill: 'proficiencies',
  expertise: 'proficiencies',
  tool: 'proficiencies',
  weapon: 'proficiencies',
  language: 'proficiencies',
  proficiency: 'proficiencies',
  option: 'features',
  feat: 'features',
  equipment_option: 'equipment',
  equipment_item: 'equipment',
  spell: 'spells',
};

export function choiceStep(choice: Pick<SheetChoice, 'kind'>): StepKey {
  return KIND_STEP[choice.kind];
}

/** Шаг, где исправляется ошибка движка; неизвестное место — проверка. */
export function issueStep(issue: Issue, choices: readonly SheetChoice[]): StepKey {
  const path = issue.path ?? '';
  if (path.startsWith('choices.')) {
    const id = path.slice('choices.'.length);
    const choice = choices.find((c) => c.id === id);
    return choice ? choiceStep(choice) : 'review';
  }
  if (path === 'name' || path === 'playerName') return 'basics';
  if (path === 'portrait' || path.startsWith('details')) return 'portrait';
  if (path === 'race' || path === 'subrace') return 'race';
  if (path === 'background') return 'background';
  if (path === 'alignment') return 'alignment';
  if (path.startsWith('abilities')) return 'abilities';
  if (path.startsWith('equipment')) return 'equipment';
  if (/^levels\.\d+\.subclass/.test(path)) return 'subclass';
  if (path.startsWith('levels')) return 'class';
  return 'review';
}

/** Ошибки и предупреждения по шагам. */
export function issuesByStep(
  issues: readonly Issue[],
  choices: readonly SheetChoice[],
): Map<StepKey, Issue[]> {
  const map = new Map<StepKey, Issue[]>();
  for (const issue of issues) {
    const step = issueStep(issue, choices);
    map.set(step, [...(map.get(step) ?? []), issue]);
  }
  return map;
}

export const ALIGNMENTS = [
  'Законно-добрый',
  'Нейтрально-добрый',
  'Хаотично-добрый',
  'Законно-нейтральный',
  'Истинно-нейтральный',
  'Хаотично-нейтральный',
  'Законно-злой',
  'Нейтрально-злой',
  'Хаотично-злой',
] as const;
