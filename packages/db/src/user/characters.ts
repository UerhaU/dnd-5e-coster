import { count, desc, eq } from 'drizzle-orm';
import type { UserDbConnection } from './open.ts';
import { characters, type CharacterRow, type NewCharacterRow } from './schema.ts';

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
