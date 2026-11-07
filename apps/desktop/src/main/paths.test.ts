import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DataFolderError,
  prepareDataFolders,
  resolveCatalogFile,
  resolvePortablePaths,
  resolveUserMigrationsFolder,
  userDbFiles,
} from './paths';

describe('resolvePortablePaths', () => {
  it('в собранной программе кладёт data/ рядом с exe', () => {
    const paths = resolvePortablePaths({
      isPackaged: true,
      exePath: 'D:\\тест Костёр\\Koster\\Koster.exe',
      appPath: 'D:\\тест Костёр\\Koster\\resources\\app.asar',
    });

    expect(paths.data).toBe(path.join('D:\\тест Костёр\\Koster', 'data'));
    expect(paths.logs).toBe(path.join('D:\\тест Костёр\\Koster', 'data', 'logs'));
  });

  it('в разработке кладёт data/ в storage/dev-data/', () => {
    const paths = resolvePortablePaths({
      isPackaged: false,
      exePath: 'D:\\repo\\node_modules\\electron\\dist\\electron.exe',
      appPath: 'D:\\repo\\apps\\desktop',
    });

    expect(paths.data).toBe(path.resolve('D:\\repo', 'storage', 'dev-data'));
  });

  it('все служебные папки Electron лежат внутри data/', () => {
    const paths = resolvePortablePaths({
      isPackaged: true,
      exePath: 'C:\\Koster\\Koster.exe',
      appPath: 'C:\\Koster\\resources\\app.asar',
    });

    for (const folder of [paths.logs, paths.electron, paths.crashDumps]) {
      expect(path.relative(paths.data, folder).startsWith('..')).toBe(false);
    }
  });
});

describe('resolveCatalogFile', () => {
  it('в собранной программе берёт catalog.db из resources/', () => {
    const file = resolveCatalogFile({
      isPackaged: true,
      exePath: 'D:\\тест Костёр\\Koster\\Koster.exe',
      appPath: 'D:\\тест Костёр\\Koster\\resources\\app.asar',
    });

    expect(file).toBe(path.join('D:\\тест Костёр\\Koster', 'resources', 'catalog.db'));
  });

  it('в разработке берёт catalog.db из apps/desktop/resources/', () => {
    const file = resolveCatalogFile({
      isPackaged: false,
      exePath: 'D:\\repo\\node_modules\\electron\\dist\\electron.exe',
      appPath: 'D:\\repo\\apps\\desktop',
    });

    expect(file).toBe(path.join('D:\\repo\\apps\\desktop', 'resources', 'catalog.db'));
  });
});

describe('prepareDataFolders', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'koster папка '));
  });
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('создаёт data/ и data/logs/ и ничего больше', () => {
    const paths = resolvePortablePaths({
      isPackaged: true,
      exePath: path.join(root, 'Koster.exe'),
      appPath: path.join(root, 'resources', 'app.asar'),
    });

    prepareDataFolders(paths);

    expect(fs.readdirSync(root)).toEqual(['data']);
    expect(fs.readdirSync(paths.data)).toEqual(['logs']);
  });

  it('сообщает понятную ошибку, если папку создать нельзя', () => {
    // Файл на месте data/ — так же, как папка без прав на запись, не даёт создать data/.
    fs.writeFileSync(path.join(root, 'data'), '');
    const paths = resolvePortablePaths({
      isPackaged: true,
      exePath: path.join(root, 'Koster.exe'),
      appPath: path.join(root, 'resources', 'app.asar'),
    });

    expect(() => prepareDataFolders(paths)).toThrow(DataFolderError);
    expect(() => prepareDataFolders(paths)).toThrow(/не может сохранять данные/);
  });
});

describe('user.db', () => {
  it('в собранной программе миграции — в resources/migrations/user, база — в data/', () => {
    const input = {
      isPackaged: true,
      exePath: 'D:\\Koster\\Koster.exe',
      appPath: 'D:\\Koster\\resources\\app.asar',
    };
    expect(resolveUserMigrationsFolder(input)).toBe(
      path.join('D:\\Koster', 'resources', 'migrations', 'user'),
    );
    const files = userDbFiles(resolvePortablePaths(input));
    expect(files.file).toBe(path.join('D:\\Koster', 'data', 'user.db'));
    expect(files.backupDir).toBe(path.join('D:\\Koster', 'data', 'backups'));
  });

  it('в разработке миграции — из packages/db/drizzle/user', () => {
    const folder = resolveUserMigrationsFolder({
      isPackaged: false,
      exePath: 'D:\\repo\\electron.exe',
      appPath: 'D:\\repo\\apps\\desktop',
    });
    expect(folder).toBe(path.resolve('D:\\repo', 'packages', 'db', 'drizzle', 'user'));
  });
});
