/** Два файла базы (Р21): каталог из релиза и данные пользователя в `data/`. */
export const DATABASE_FILES = {
  catalog: 'catalog.db',
  user: 'user.db',
} as const;

export * as catalogSchema from './catalog/schema.ts';
export { createCatalog, catalogMigrationsFolder } from './catalog/create.ts';
export {
  openCatalogReadOnly,
  openCatalogWritable,
  readCatalogInfo,
  type CatalogConnection,
  type CatalogDb,
} from './catalog/open.ts';
export { normalizeSearchText } from './catalog/search-text.ts';
export { toFtsQuery } from './catalog/search-query.ts';
export { listCategories, readEntity, type EntityRecord } from './catalog/entity-queries.ts';
export { itemFacets, listItems } from './catalog/item-queries.ts';
export { listRaces, raceFacets } from './catalog/race-queries.ts';
export { listReference, referenceFacets } from './catalog/reference-queries.ts';
export { searchCatalog } from './catalog/search-queries.ts';
export { levelLabel, listSpells, spellFacets } from './catalog/spell-queries.ts';
export * as userSchema from './user/schema.ts';
export type { CharacterRow, NewCharacterRow, PortraitRow } from './user/schema.ts';
export {
  openUserDb,
  userMigrationsFolder,
  type OpenUserDbOptions,
  type OpenedUserDb,
  type UserDb,
  type UserDbConnection,
} from './user/open.ts';
export {
  deleteCharacterRow,
  deletePortraitRow,
  insertCharacterRow,
  listCharacterRows,
  portraitTimes,
  readCharacterRow,
  readPortraitRow,
  updateCharacterRow,
  upsertPortraitRow,
  type CharacterStatus,
} from './user/characters.ts';
