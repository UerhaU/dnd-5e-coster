import type { CatalogConnection, UserDbConnection } from '@koster/db';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerCors } from './cors';
import { registerErrorHandling } from './errors';
import { registerCatalogRoutes } from './routes/catalog';
import { registerCharacterRoutes } from './routes/characters';
import { registerHealthRoute } from './routes/health';
import { registerBattleRoutes } from './routes/battle';

export interface ServerOptions {
  appVersion: string;
  sqliteVersion: string;
  /** Адреса окна программы, которым разрешено обращаться к серверу. */
  allowedOrigins: readonly string[];
  /** catalog.db только для чтения; `null` — каталога нет (бывает только в разработке). */
  catalog: CatalogConnection | null;
  /** user.db (персонажи); `null` — не открыта (тесты каталога). */
  userDb?: UserDbConnection | null;
  /** Часы и ID — для тестов. */
  now?: () => Date;
  newId?: () => string;
}

/** Собирает сервер со всеми маршрутами, но не запускает его. */
export function createServer(options: ServerOptions): FastifyInstance {
  const server = Fastify({ logger: false });

  registerCors(server, options.allowedOrigins);
  registerErrorHandling(server);
  registerHealthRoute(server, {
    appVersion: options.appVersion,
    sqliteVersion: options.sqliteVersion,
    catalog: options.catalog,
  });
  registerCatalogRoutes(server, options.catalog);
  registerBattleRoutes(server, options.userDb ?? null, options.catalog);
  registerCharacterRoutes(server, {
    catalog: options.catalog,
    userDb: options.userDb ?? null,
    ...(options.now ? { now: options.now } : {}),
    ...(options.newId ? { newId: options.newId } : {}),
  });

  return server;
}
