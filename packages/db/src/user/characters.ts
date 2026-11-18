import { count, desc, eq, inArray } from 'drizzle-orm';
import type { UserDbConnection } from './open.ts';
import {
  characters,
  portraits,
  type CharacterRow,
  type NewCharacterRow,
  type PortraitRow,
} from './schema.ts';

// Запросы к таблице `characters`. Сборку проверяет и считает сервер (движок правил);
// здесь — только чтение и запись строк.

export type CharacterStatus = CharacterRow['status'];

/** Страница списка: новые изменения — первыми. */
export function listCharacterRows(
  connection: UserDbConnection,
  page: number,
  pageSize: number,
): { rows: CharacterRow[]; total: number } {
  const rows = connection.db
    .select()
    .from(characters)
    .orderBy(desc(characters.updatedAt), characters.id)
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all();
  const total = connection.db.select({ n: count() }).from(characters).get()?.n ?? 0;
  return { rows, total };
}

export function readCharacterRow(connection: UserDbConnection, id: string): CharacterRow | null {
  return connection.db.select().from(characters).where(eq(characters.id, id)).get() ?? null;
}

export function insertCharacterRow(connection: UserDbConnection, row: NewCharacterRow): void {
  connection.db.insert(characters).values(row).run();
}

export function updateCharacterRow(
  connection: UserDbConnection,
  id: string,
  values: Partial<Omit<NewCharacterRow, 'id' | 'createdAt'>>,
): void {
  connection.db.update(characters).set(values).where(eq(characters.id, id)).run();
}

export function deleteCharacterRow(connection: UserDbConnection, id: string): void {
  connection.db.delete(characters).where(eq(characters.id, id)).run();
}

/** Портрет персонажа (Р38) или `null`. */
export function readPortraitRow(
  connection: UserDbConnection,
  characterId: string,
): PortraitRow | null {
  return (
    connection.db.select().from(portraits).where(eq(portraits.characterId, characterId)).get() ??
    null
  );
}

/** Записать или заменить портрет. */
export function upsertPortraitRow(connection: UserDbConnection, row: PortraitRow): void {
  connection.db
    .insert(portraits)
    .values(row)
    .onConflictDoUpdate({
      target: portraits.characterId,
      set: { png: row.png, border: row.border, updatedAt: row.updatedAt },
    })
    .run();
}

export function deletePortraitRow(connection: UserDbConnection, characterId: string): void {
  connection.db.delete(portraits).where(eq(portraits.characterId, characterId)).run();
}

/** Время изменения портретов по персонажам — для списка (без самих картинок). */
export function portraitTimes(
  connection: UserDbConnection,
  characterIds: string[],
): Map<string, string> {
  if (characterIds.length === 0) return new Map();
  const rows = connection.db
    .select({ id: portraits.characterId, at: portraits.updatedAt })
    .from(portraits)
    .where(inArray(portraits.characterId, characterIds))
    .all();
  return new Map(rows.map((r) => [r.id, r.at]));
}
