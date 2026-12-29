import type { InventoryItem } from '@koster/rules';
const kinds = [
  'dagger',
  'longbow|shortbow',
  'arrows|bolts',
  'rope',
  'potion|flask|vial',
  'book',
  'sword|rapier|scimitar',
  'scale-mail|leather|breastplate|plate',
  'backpack',
  'bedroll',
  'mess-kit|tankard|столов',
  'tinderbox',
  'torch',
  'rations?|bread|паёк|рацион',
  'waterskin',
  'quiver',
  'птица',
  'tools|supplies|hammer|инструмент',
  'shield',
  'axe|halberd',
  'crossbow',
  'shovel',
  'iron-pot',
  'clothes|costume|robes',
  'pouch|sack|bag',
  'staff|wand',
  'lute|viol',
  'scroll|parchment',
  'lantern',
  'boots',
  'chain|ring-mail',
  'spear|javelin|pike',
  'mace|club',
  'ring|amulet',
  'campfire',
  'chest',
].map((s) => new RegExp(s, 'i'));
export function ItemArt({
  item,
  icon,
}: {
  item?: InventoryItem | undefined;
  icon?: number | undefined;
}) {
  const n = icon ?? kinds.findIndex((re) => re.test(item?.itemId ?? item?.name ?? ''));
  if (n < 0) return <span className="unknown-item">{item?.name}</span>;
  return (
    <span
      aria-hidden
      className={
        icon !== undefined && item === undefined && [6, 7, 18].includes(icon)
          ? 'art-tile vacant'
          : 'art-tile'
      }
      style={{ backgroundPosition: `${(n % 6) * 20}% ${Math.floor(n / 6) * 20}%` }}
    />
  );
}
