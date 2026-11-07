import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.ts';

export type UserDb = BetterSQLite3Database<typeof schema>;

export interface UserDbConnection {
  db: UserDb;
  sqlite: Database.Database;
  close(): void;
}

export interface OpenUserDbOptions {
  /** Папка миграций; в программе — `resources/migrations/user`. */
  migrationsFolder?: string;
  /** Куда класть бэкап перед миграцией (`data/backups/`). */
  backupDir: string;
  /** Текущее время — для имени бэкапа (в тестах — фиксированное). */
  now?: () => Date;
}

export interface OpenedUserDb {
  connection: UserDbConnection;
  /** Применённые сейчас миграции. */
  applied: number;
  /** Файл бэкапа, если он делался (только когда в базе уже были данные). */
  backupFile: string | null;
}

/** Папка миграций user.db в пакете (drizzle/user) — для разработки и тестов. */
export function userMigrationsFolder(): string {
  return fileURLToPath(new URL('../../drizzle/user', import.meta.url));
}

const MIGRATIONS_TABLE = '__drizzle_migrations';

/** Сколько миграций из папки ещё не применено к базе. */
function pendingMigrations(sqlite: Database.Database, migrationsFolder: string): number {
  const all = readMigrationFiles({ migrationsFolder });
  const table = sqlite
    .prepare("select name from sqlite_master where type = 'table' and name = ?")
    .get(MIGRATIONS_TABLE);
  if (!table) return all.length;
  const row = sqlite.prepare(`select max(created_at) as last from ${MIGRATIONS_TABLE}`).get() as {
    last: number | null;
  };
  const last = row.last ?? 0;
  return all.filter((m) => m.folderMillis > last).length;
}

/** В базе уже есть таблицы (не новый пустой файл). */
function hasData(sqlite: Database.Database): boolean {
  const row = sqlite
    .prepare("select count(*) as n from sqlite_master where type = 'table'")
    .get() as {
    n: number;
  };
  return row.n > 0;
}

function stamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
}

/**
 * Открывает user.db (создаёт, если нет) и применяет миграции Drizzle (раздел 5.6).
 * Перед миграцией базы с данными делает бэкап `VACUUM INTO` в `backupDir`.
 */
export function openUserDb(file: string, options: OpenUserDbOptions): OpenedUserDb {
  const migrationsFolder = options.migrationsFolder ?? userMigrationsFolder();
  const sqlite = new Database(file);
  try {
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    const pending = pendingMigrations(sqlite, migrationsFolder);
    let backupFile: string | null = null;
    if (pending > 0 && hasData(sqlite)) {
      fs.mkdirSync(options.backupDir, { recursive: true });
      const date = (options.now ?? (() => new Date()))();
      backupFile = path.join(options.backupDir, `user-${stamp(date)}-before-migration.db`);
      sqlite.prepare('vacuum into ?').run(backupFile);
    }
    const db = drizzle(sqlite, { schema });
    if (pending > 0) migrate(db, { migrationsFolder });
    return {
      connection: { db, sqlite, close: () => sqlite.close() },
      applied: pending,
      backupFile,
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
