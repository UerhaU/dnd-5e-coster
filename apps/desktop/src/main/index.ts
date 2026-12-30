import path from 'node:path';
import { openUserDb } from '@koster/db';
import { createServer, listenLocal } from '@koster/server';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { IPC_GET_SERVER_URL, IPC_TABLETOP } from '../shared/ipc';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { buildTable } from './tabletop/object';
import { openProgramCatalog } from './catalog';
import { createLogger } from './log';
import { originOf } from './origin';
import {
  DataFolderError,
  prepareDataFolders,
  resolveCatalogFile,
  resolvePortablePaths,
  resolveUserMigrationsFolder,
  userDbFiles,
  type PathsInput,
  type PortablePaths,
} from './paths';
import { APP_ORIGIN, registerAppScheme, serveRenderer } from './renderer-protocol';
import { readSqliteVersion } from './sqlite';
import { createWindowOptions, lockDownWebContents } from './window';

function fail(message: string): void {
  dialog.showErrorBox('Костёр не может запуститься', message);
  app.exit(1);
}

/**
 * Пути — самым первым делом, до готовности приложения:
 * иначе Electron создаст свои папки в AppData (раздел 4.2).
 */
function pathsInput(): PathsInput {
  return {
    isPackaged: app.isPackaged,
    exePath: app.getPath('exe'),
    appPath: app.getAppPath(),
  };
}

function setUpPortablePaths(): PortablePaths | null {
  const paths = resolvePortablePaths(pathsInput());

  try {
    prepareDataFolders(paths);
  } catch (error) {
    fail(error instanceof DataFolderError ? error.message : String(error));
    return null;
  }

  app.setPath('userData', paths.electron);
  app.setPath('sessionData', paths.electron);
  app.setPath('crashDumps', paths.crashDumps);
  app.setAppLogsPath(paths.logs);
  return paths;
}

async function start(paths: PortablePaths, log: (message: string) => void): Promise<void> {
  const devRendererUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
  const rendererOrigin = devRendererUrl ? originOf(devRendererUrl) : APP_ORIGIN;

  log(`Запуск ${app.getVersion()}, данные: ${paths.data}`);

  const catalog = openProgramCatalog(resolveCatalogFile(pathsInput()), app.isPackaged, log);

  // user.db: миграции при запуске, перед миграцией — бэкап (раздел 5.6).
  const userFiles = userDbFiles(paths);
  const user = openUserDb(userFiles.file, {
    backupDir: userFiles.backupDir,
    migrationsFolder: resolveUserMigrationsFolder(pathsInput()),
  });
  if (user.backupFile) log(`Бэкап user.db перед миграцией: ${user.backupFile}`);
  log(`user.db: ${userFiles.file}, применено миграций: ${user.applied}`);

  const server = createServer({
    appVersion: app.getVersion(),
    sqliteVersion: readSqliteVersion(),
    allowedOrigins: [rendererOrigin],
    catalog,
    userDb: user.connection,
  });
  const serverUrl = await listenLocal(server);
  log(`Сервер слушает ${serverUrl}`);

  app.on('before-quit', () => {
    void server.close();
    catalog?.close();
    user.connection.close();
  });

  ipcMain.handle(IPC_GET_SERVER_URL, (event) => {
    const senderOrigin = originOf(event.senderFrame?.url ?? 'about:blank');
    if (senderOrigin !== rendererOrigin) {
      throw new Error('Запрос не из окна программы');
    }
    return serverUrl;
  });

  const window = new BrowserWindow(
    createWindowOptions(path.join(__dirname, '../preload/index.js')),
  );
  ipcMain.handle(IPC_TABLETOP, async (event, input: unknown) => {
    if (
      event.senderFrame !== window.webContents.mainFrame ||
      originOf(event.senderFrame.url) !== rendererOrigin
    )
      throw new Error('Запрос не из окна программы');
    const json = await buildTable(serverUrl, input);
    const docs = app.getPath('documents');
    const saved = path.join(docs, 'My Games', 'Tabletop Simulator', 'Saves', 'Saved Objects');
    const folder = existsSync(saved) ? saved : docs;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: 'Новый предмет для Tabletop Simulator',
      defaultPath: path.join(folder, 'Koster-' + stamp + '.json'),
      filters: [{ name: 'Предмет Tabletop Simulator', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    if (path.extname(filePath).toLowerCase() !== '.json') throw new Error('Нужен файл .json');
    await writeFile(filePath, json, { flag: 'wx' });
    return filePath;
  });
  lockDownWebContents(window.webContents, rendererOrigin, (url) => {
    void shell.openExternal(url);
  });
  window.once('ready-to-show', () => window.show());

  if (devRendererUrl) {
    await window.loadURL(devRendererUrl);
  } else {
    serveRenderer(path.join(__dirname, '../renderer'));
    await window.loadURL(`${APP_ORIGIN}/index.html`);
  }
}

const paths = setUpPortablePaths();

if (paths) {
  const log = createLogger(paths.logs);
  registerAppScheme();

  app.on('window-all-closed', () => {
    app.quit();
  });

  app
    .whenReady()
    .then(() => start(paths, log))
    .catch((error: unknown) => {
      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      log(`Ошибка запуска: ${message}`);
      fail(message);
    });
}
