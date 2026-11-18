import {
  deleteCharacterRow,
  insertCharacterRow,
  listCharacterRows,
  readCharacterRow,
  updateCharacterRow,
  type CatalogConnection,
  type CharacterRow,
  type UserDbConnection,
} from '@koster/db';
import {
  characterIdParamsSchema,
  characterListQuerySchema,
  characterPreviewBodySchema,
  characterWriteBodySchema,
  type CharacterListResponse,
  type CharacterPreviewResponse,
  type CreatorCatalogResponse,
  type CharacterResponse,
} from '@koster/shared';
import type { FastifyInstance } from 'fastify';
import { HttpError, parseOr400 } from '../errors';
import {
  assertRefsExist,
  catalogVersion,
  computeBuild,
  parseBuild,
  responseOf,
  rowFieldsOf,
  storedBuild,
  summaryOf,
  type CharacterDeps,
  type Computed,
} from '../characters/service';
import { choiceOptionsOf, creatorCatalogOf } from '../characters/options';
import { catalogSnapshot } from '../characters/snapshot';

// Маршруты персонажей (раздел 7, этап 4.1). Сервер считает лист тем же движком
// (`@koster/rules`), что будет у конструктора; в user.db — только сборка (Р85).
// Черновик (`draft`) можно сохранять с ошибками; готовый (`final`) — только без них.

export interface CharacterRoutesOptions {
  catalog: CatalogConnection | null;
  userDb: UserDbConnection | null;
  now?: () => Date;
  newId?: () => string;
}

function deps(options: CharacterRoutesOptions): CharacterDeps {
  if (!options.catalog) {
    throw new HttpError(
      'catalog_unavailable',
      'Каталог не найден. Соберите его: npm run catalog:build',
    );
  }
  if (!options.userDb) {
    throw new HttpError('user_db_unavailable', 'База персонажей (user.db) не открыта');
  }
  return {
    catalog: options.catalog,
    users: options.userDb,
    now: options.now ?? (() => new Date()),
    newId: options.newId ?? (() => crypto.randomUUID()),
  };
}

function rowOr404(d: CharacterDeps, id: string): CharacterRow {
  const row = readCharacterRow(d.users, id);
  if (!row) throw new HttpError('not_found', 'Персонаж не найден');
  return row;
}

function issuesDetails(computed: Computed): unknown {
  return { issues: computed.result.issues.filter((i) => i.severity === 'error') };
}

export function registerCharacterRoutes(
  server: FastifyInstance,
  options: CharacterRoutesOptions,
): void {
  server.get('/api/characters', (request): CharacterListResponse => {
    const d = deps(options);
    const { page, pageSize } = parseOr400(characterListQuerySchema, request.query);
    const { rows, total } = listCharacterRows(d.users, page, pageSize);
    return { items: rows.map((row) => summaryOf(d.catalog, row)), total, page, pageSize };
  });

  server.post('/api/characters', (request, reply): CharacterResponse => {
    const d = deps(options);
    const body = parseOr400(characterWriteBodySchema, request.body);
    const build = parseBuild(body.build);
    assertRefsExist(d.catalog, build);
    const at = d.now().toISOString();
    const id = d.newId();
    insertCharacterRow(d.users, {
      id,
      status: 'draft',
      ...rowFieldsOf(build),
      catalogVersion: catalogVersion(d.catalog),
      createdAt: at,
      updatedAt: at,
      finalizedAt: null,
    });
    void reply.status(201);
    return responseOf(d.catalog, rowOr404(d, id));
  });

  server.get('/api/characters/:id', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    return responseOf(d.catalog, rowOr404(d, id));
  });

  server.patch('/api/characters/:id', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    const body = parseOr400(characterWriteBodySchema, request.body);
    const build = parseBuild(body.build);
    assertRefsExist(d.catalog, build);
    if (row.status === 'final') {
      const computed = computeBuild(d.catalog, build);
      if (!computed.result.canFinalize) {
        throw new HttpError(
          'conflict',
          'Готовый персонаж сохраняется только без ошибок',
          issuesDetails(computed),
        );
      }
    }
    updateCharacterRow(d.users, id, {
      ...rowFieldsOf(build),
      catalogVersion: catalogVersion(d.catalog),
      updatedAt: d.now().toISOString(),
    });
    return responseOf(d.catalog, rowOr404(d, id));
  });

  server.delete('/api/characters/:id', (request) => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    if (row.status !== 'draft') {
      throw new HttpError('conflict', 'Удалить можно только черновик');
    }
    deleteCharacterRow(d.users, id);
    return { deleted: true as const };
  });

  server.post('/api/characters/:id/preview', (request): CharacterPreviewResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    const body = parseOr400(characterPreviewBodySchema, request.body ?? undefined);
    const build = body?.build === undefined ? storedBuild(row) : parseBuild(body.build);
    const computed = computeBuild(d.catalog, build);
    // Варианты выборов — для конструктора (часть Г2): шаблоны движка раскрыты в списки.
    const choiceOptions = choiceOptionsOf(computed.result.sheet, catalogSnapshot(d.catalog), build);
    return { ...computed, choiceOptions };
  });

  server.get('/api/creator/catalog', (): CreatorCatalogResponse => {
    const d = deps(options);
    return creatorCatalogOf(catalogSnapshot(d.catalog));
  });

  server.post('/api/characters/:id/finalize', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    const computed = computeBuild(d.catalog, storedBuild(row));
    if (!computed.result.canFinalize) {
      throw new HttpError(
        'conflict',
        'Персонажа нельзя сделать готовым: в сборке есть ошибки',
        issuesDetails(computed),
      );
    }
    if (row.status === 'draft') {
      const at = d.now().toISOString();
      updateCharacterRow(d.users, id, { status: 'final', finalizedAt: at, updatedAt: at });
    }
    return responseOf(d.catalog, rowOr404(d, id));
  });
}
