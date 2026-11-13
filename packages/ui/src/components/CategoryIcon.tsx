import type { Category } from '@koster/shared';
import { Icon, type IconName } from './Icon';

// Знак категории справочника — иконка Game-icons.net (Р86).
export const CATEGORY_ICONS: Record<Category, IconName> = {
  spell: 'spells',
  item: 'equipment',
  race: 'races',
  skill: 'skills',
  language: 'languages',
  condition: 'conditions',
  background: 'backgrounds',
  feat: 'feats',
  class: 'classes',
  subclass: 'shield',
};

const TITLES: Record<Category, string> = {
  spell: 'Заклинание',
  item: 'Предмет',
  race: 'Раса',
  skill: 'Навык',
  language: 'Язык',
  condition: 'Состояние',
  background: 'Предыстория',
  feat: 'Черта',
  class: 'Класс',
  subclass: 'Подкласс',
};

export function CategoryIcon({ category, large = false }: { category: Category; large?: boolean }) {
  return (
    <span
      className={large ? 'category-icon category-icon--large' : 'category-icon'}
      title={TITLES[category]}
      aria-hidden="true"
    >
      <Icon name={CATEGORY_ICONS[category]} size={large ? 'large' : 'medium'} />
    </span>
  );
}
