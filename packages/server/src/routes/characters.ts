import { isDeepStrictEqual as same } from 'node:util';
import {
  deleteCharacterRow,
  deletePortraitRow,
  insertCharacterRow,
  listCharacterRows,
  portraitTimes,
  readCharacterRow,
  readPortraitRow,
  updateCharacterRow,
  upsertPortraitRow,
  type CatalogConnection,
  type CharacterRow,
  type UserDbConnection,
} from '@koster/db';
import {
  characterIdParamsSchema,
  characterListQuerySchema,
  characterPreviewBodySchema,
  characterWriteBodySchema,
  portraitWriteBodySchema,
  type CharacterListResponse,
  type PortraitBorder,
  type PortraitResponse,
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
  portraitTimeOf,
  responseOf,
  rowFieldsOf,
  storedBuild,
  summaryOf,
  type CharacterDeps,
  type Computed,
} from '../characters/service';
import { choiceOptionsOf, creatorCatalogOf } from '../characters/options';
import { checkLevelUp } from '../characters/level-up';
import { parsePortraitPng } from '../characters/portrait';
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
    const portraits = portraitTimes(
      d.users,
      rows.map((row) => row.id),
    );
    return {
      items: rows.map((row) => summaryOf(d.catalog, row, portraits.get(row.id) ?? null)),
      total,
      page,
      pageSize,
    };
  });

  server.post('/api/characters', (request, reply): CharacterResponse => {
    const d = deps(options);
    const body = parseOr400(characterWriteBodySchema, request.body);
    const build = parseBuild(body.build);
    assertRefsExist(d.catalog, build);
    if (build.equipment.inventoryActions?.length)
      throw new HttpError('conflict', 'Покупки доступны после создания персонажа');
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
      ...(body.details ? { detailsJson: JSON.stringify(body.details) } : {}),
    });
    void reply.status(201);
    return responseOf(d.catalog, d.users, rowOr404(d, id));
  });

  server.get('/api/characters/:id', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    return responseOf(d.catalog, d.users, rowOr404(d, id));
  });

  server.patch('/api/characters/:id', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    const body = parseOr400(characterWriteBodySchema, request.body);
    const build = parseBuild(body.build);
    assertRefsExist(d.catalog, build);
    if (row.status === 'draft' && build.equipment.inventoryActions?.length)
      throw new HttpError('conflict', 'Покупки доступны после создания персонажа');
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== row.updatedAt)
      throw new HttpError(
        'conflict',
        'Персонаж уже изменён. Вернитесь к листу и заново откройте снаряжение.',
      );
    if (row.status === 'final') {
      const previous = storedBuild(row);
      const actions = previous.equipment.inventoryActions ?? [];
      const next = build.equipment.inventoryActions ?? [];
      if (!same(actions, next.slice(0, actions.length)))
        throw new HttpError('conflict', 'Нельзя изменить сохранённые операции с вещами');
      if (next.length > actions.length && !body.expectedUpdatedAt)
        throw new HttpError('conflict', 'Перед покупкой обновите лист персонажа');
      for (const action of next.slice(actions.length)) {
        if (action.action !== 'buy') continue;
        const entry = catalogSnapshot(d.catalog).entries.get(action.ref.id);
        if (!entry?.item || entry.withdrawn || entry.revision !== action.ref.revision)
          throw new HttpError('conflict', 'Для новой покупки выберите действующую версию предмета');
      }
      if (next.length) {
        const base = {
          ...previous,
          equipment: {
            ...previous.equipment,
            equipped: build.equipment.equipped,
            inventoryActions: next,
          },
          name: build.name,
        };
        if (!same(base, build))
          throw new HttpError(
            'conflict',
            'Нельзя заменить исходные данные героя с сохранённым инвентарём',
          );
      }

      if (build.levels.length !== row.level)
        throw new HttpError('conflict', 'Для изменения уровня используйте повышение уровня');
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
      ...(body.details ? { detailsJson: JSON.stringify(body.details) } : {}),
      catalogVersion: catalogVersion(d.catalog),
      updatedAt: d.now().toISOString(),
    });
    return responseOf(d.catalog, d.users, rowOr404(d, id));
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
    const computed = computeBuild(d.catalog, build, {
      hasPortrait: portraitTimeOf(d.users, id) !== null,
    });
    // Варианты выборов — для конструктора (часть Г2): шаблоны движка раскрыты в списки.
    const choiceOptions = choiceOptionsOf(computed.result.sheet, catalogSnapshot(d.catalog), build);
    return { ...computed, choiceOptions };
  });

  server.get('/api/creator/catalog', (): CreatorCatalogResponse => {
    const d = deps(options);
    return creatorCatalogOf(catalogSnapshot(d.catalog));
  });

  server.post('/api/characters/:id/level-up', (request): CharacterResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    const row = rowOr404(d, id);
    if (row.status !== 'final')
      throw new HttpError('conflict', 'Сначала завершите создание персонажа');
    const build = parseBuild(parseOr400(characterWriteBodySchema, request.body).build);
    assertRefsExist(d.catalog, build);
    const previous = storedBuild(row);
    const old = computeBuild(d.catalog, previous);
    const next = computeBuild(d.catalog, build);
    if (!old.result.canFinalize || !next.result.canFinalize)
      throw new HttpError('conflict', 'Сначала исправьте ошибки персонажа', issuesDetails(next));
    checkLevelUp(previous, build, old.result.sheet, next.result.sheet);
    updateCharacterRow(d.users, id, {
      ...rowFieldsOf(build),
      catalogVersion: catalogVersion(d.catalog),
      updatedAt: d.now().toISOString(),
    });
    return responseOf(d.catalog, d.users, rowOr404(d, id));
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
    return responseOf(d.catalog, d.users, rowOr404(d, id));
  });

  // Простой портрет (Р38): итоговый PNG 128×128; JSON с base64, чтобы окно показывало
  // его адресом `data:` (CSP `img-src 'self' data:`).
  server.get('/api/characters/:id/portrait', (request): PortraitResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    rowOr404(d, id);
    const portrait = readPortraitRow(d.users, id);
    if (!portrait) throw new HttpError('not_found', 'У персонажа нет портрета');
    return {
      png: portrait.png.toString('base64'),
      border: portrait.border as PortraitBorder,
      updatedAt: portrait.updatedAt,
    };
  });

  server.put('/api/characters/:id/portrait', (request): PortraitResponse => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    rowOr404(d, id);
    const body = parseOr400(portraitWriteBodySchema, request.body);
    const png = parsePortraitPng(body.png);
    const at = d.now().toISOString();
    upsertPortraitRow(d.users, { characterId: id, png, border: body.border, updatedAt: at });
    updateCharacterRow(d.users, id, { updatedAt: at });
    return { png: png.toString('base64'), border: body.border, updatedAt: at };
  });

  server.delete('/api/characters/:id/portrait', (request) => {
    const d = deps(options);
    const { id } = parseOr400(characterIdParamsSchema, request.params);
    rowOr404(d, id);
    deletePortraitRow(d.users, id);
    updateCharacterRow(d.users, id, { updatedAt: d.now().toISOString() });
    return { deleted: true as const };
  });
}
