import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteCharacterRow,
  insertCharacterRow,
  listCharacterRows,
  portraitTimes,
  readCharacterRow,
  readPortraitRow,
  updateCharacterRow,
  upsertPortraitRow,
} from './characters.ts';
import { openUserDb, userMigrationsFolder } from './open.ts';
import type { NewCharacterRow } from './schema.ts';

let folder: string;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'koster-user-'));
});
afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

const row = (id: string, updatedAt: string): NewCharacterRow => ({
  id,
  status: 'draft',
  buildVersion: 'character-build/v1',
  buildJson: '{}',
  name: `Персонаж ${id}`,
  level: 1,
  raceId: null,
  subraceId: null,
  classId: null,
  backgroundId: null,
  catalogVersion: '18',
  createdAt: updatedAt,
  updatedAt,
  finalizedAt: null,
});

describe('user.db', () => {
  it('новый файл: миграции применяются, бэкапа нет; повторное открытие — без миграций', () => {
    const file = path.join(folder, 'user.db');
    const backupDir = path.join(folder, 'backups');
    const first = openUserDb(file, { backupDir });
    expect(first.applied).toBeGreaterThan(0);
    expect(first.backupFile).toBeNull();
    first.connection.close();

    const second = openUserDb(file, { backupDir });
    expect(second.applied).toBe(0);
    expect(second.backupFile).toBeNull();
    second.connection.close();
    expect(fs.existsSync(backupDir)).toBe(false);
  });

  it('база с данными и новая миграция: сначала бэкап VACUUM INTO, потом миграция', () => {
    const file = path.join(folder, 'user.db');
    const backupDir = path.join(folder, 'backups');
    const opened = openUserDb(file, { backupDir });
    insertCharacterRow(opened.connection, row('a', '2026-11-07T10:00:00.000Z'));
    opened.connection.close();

    // Папка миграций с ещё одной миграцией после имеющихся.
    const migrations = path.join(folder, 'migrations');
    fs.cpSync(userMigrationsFolder(), migrations, { recursive: true });
    const journalFile = path.join(migrations, 'meta', '_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as {
      entries: { idx: number; when: number; tag: string; breakpoints: boolean; version: string }[];
    };
    const last = journal.entries.at(-1);
    if (!last) throw new Error('нет миграций');
    journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_test' });
    fs.writeFileSync(journalFile, JSON.stringify(journal));
    fs.writeFileSync(
      path.join(migrations, '9999_test.sql'),
      'ALTER TABLE `characters` ADD `note` text;',
    );

    const migrated = openUserDb(file, {
      backupDir,
      migrationsFolder: migrations,
      now: () => new Date('2026-11-07T12:30:45.123Z'),
    });
    expect(migrated.applied).toBe(1);
    expect(migrated.backupFile).toBe(
      path.join(backupDir, 'user-20261107T123045Z-before-migration.db'),
    );
    const columns = migrated.connection.sqlite.pragma('table_info(characters)') as {
      name: string;
    }[];
    expect(columns.map((c) => c.name)).toContain('note');
    migrated.connection.close();

    // В бэкапе — состояние до миграции, с данными.
    const backup = openUserDb(migrated.backupFile ?? '', { backupDir });
    expect(readCharacterRow(backup.connection, 'a')?.name).toBe('Персонаж a');
    backup.connection.close();
  });

  it('characters: запись, страница списка (новые первыми), изменение, удаление', () => {
    const { connection } = openUserDb(path.join(folder, 'user.db'), {
      backupDir: path.join(folder, 'backups'),
    });
    insertCharacterRow(connection, row('a', '2026-11-07T10:00:00.000Z'));
    insertCharacterRow(connection, row('b', '2026-11-07T11:00:00.000Z'));
    insertCharacterRow(connection, row('c', '2026-11-07T09:00:00.000Z'));

    const page1 = listCharacterRows(connection, 1, 2);
    expect(page1.total).toBe(3);
    expect(page1.rows.map((r) => r.id)).toEqual(['b', 'a']);
    expect(listCharacterRows(connection, 2, 2).rows.map((r) => r.id)).toEqual(['c']);

    updateCharacterRow(connection, 'c', { status: 'final', updatedAt: '2026-11-07T12:00:00.000Z' });
    expect(readCharacterRow(connection, 'c')?.status).toBe('final');
    expect(listCharacterRows(connection, 1, 1).rows[0]?.id).toBe('c');

    expect(() =>
      connection.sqlite.prepare("update characters set status = 'deleted' where id = 'a'").run(),
    ).toThrow(/CHECK/);

    deleteCharacterRow(connection, 'a');
    expect(readCharacterRow(connection, 'a')).toBeNull();
    connection.close();
  });

  it('портреты: запись, замена, CHECK цвета, удаление вместе с персонажем', () => {
    const { connection } = openUserDb(path.join(folder, 'user.db'), {
      backupDir: path.join(folder, 'backups'),
    });
    insertCharacterRow(connection, row('a', '2026-11-07T10:00:00.000Z'));
    expect(readCharacterRow(connection, 'a')?.detailsJson).toBe('{}');
    const png = Buffer.from([1, 2, 3]);
    upsertPortraitRow(connection, { characterId: 'a', png, border: '#263751', updatedAt: 't1' });
    upsertPortraitRow(connection, {
      characterId: 'a',
      png: Buffer.from([4]),
      border: '#8C3528',
      updatedAt: 't2',
    });
    const stored = readPortraitRow(connection, 'a');
    expect(stored?.border).toBe('#8C3528');
    expect([...(stored?.png ?? [])]).toEqual([4]);
    expect(portraitTimes(connection, ['a', 'b'])).toEqual(new Map([['a', 't2']]));
    expect(() =>
      upsertPortraitRow(connection, { characterId: 'a', png, border: '#000000', updatedAt: 't' }),
    ).toThrow(/CHECK/);
    deleteCharacterRow(connection, 'a');
    expect(readPortraitRow(connection, 'a')).toBeNull();
    connection.close();
  });
});
