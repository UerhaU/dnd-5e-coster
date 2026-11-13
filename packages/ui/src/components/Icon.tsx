import { ICON_PATHS, type IconName } from '../icons/icon-paths';

export type { IconName } from '../icons/icon-paths';

/**
 * Иконка Game-icons.net (Р86): силуэт цветом текста (`currentColor`).
 * Без `label` иконка декоративная и скрыта от экранного диктора.
 */
export function Icon({
  name,
  label,
  size = 'medium',
  className,
}: {
  name: IconName;
  label?: string | undefined;
  size?: 'small' | 'medium' | 'large';
  className?: string;
}) {
  const classes = ['icon', `icon--${size}`, className].filter(Boolean).join(' ');
  return (
    <svg
      className={classes}
      viewBox="0 0 512 512"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path fill="currentColor" d={ICON_PATHS[name]} />
    </svg>
  );
}
