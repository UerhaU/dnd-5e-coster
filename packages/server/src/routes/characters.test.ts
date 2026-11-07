import type { CatalogConnection, UserDbConnection } from '@koster/db';
import type { EngineResult } from '@koster/rules';
import {
  apiErrorSchema,
  characterComputedSchema,
  characterListResponseSchema,
  characterResponseSchema,
} from '@koster/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from '../app';
import { buildCatalogSnapshot } from '../characters/snapshot';
import { openTestCatalog } from '../test/test-catalog';
import { openTestUserDb, rangerBuild } from '../test/test-character';

// API персонажей (раздел 7) на временных базах: тестовый каталог data/fixtures и новая user.db.

let catalog: CatalogConnection;
let disposeCatalog: () => void;
let userDb: UserDbConnection;
let disposeUser: () => void;
let server: FastifyInstance;
let clock: number;
let ids: number;

beforeAll(() => {
  ({ catalog, dispose: disposeCatalog } = openTestCatalog());
});
afterAll(() => disposeCatalog());

beforeEach(() => {
  ({ userDb, dispose: disposeUser } = openTestUserDb());
  clock = Date.parse('2026-11-07T10:00:00.000Z');
  ids = 0;
  server = createServer({
    appVersion: 'test',
    sqliteVersion: 'test',
    allowedOrigins: ['app://koster'],
    catalog,
    userDb,
    now: () => new Date((clock += 60_000)),
    newId: () => `char-${++ids}`,
  });
});
afterEach(async () => {
  await server.close();
  disposeUser();
});

const result = (body: { result: unknown }) => body.result as EngineResult;

async function create(build: unknown = rangerBuild()) {
  const response = await server.inject({ method: 'POST', url: '/api/characters', body: { build } });
  return { response, body: characterResponseSchema.parse(response.json()) };
}

function errorOf(response: { json(): unknown }) {
  return apiErrorSchema.parse(response.json()).error;
}

describe('снимок каталога', () => {
  it('содержит весь каталог, механику особенностей и официальные книги', () => {
    // Механика особенностей — в `rules.effects` объектов каталога (часть Б).
    const snapshot = buildCatalogSnapshot(catalog);
    const count = catalog.sqlite.prepare('select count(*) as n from content_entities').get() as {
      n: number;
    };
    expect(snapshot.entries.size).toBe(count.n);
    expect(snapshot.effects).toEqual([]);
    const hasEffects = [...snapshot.entries.values()].some(
      (e) => (e.rules as { effects?: unknown } | null)?.effects !== undefined,
    );
    expect(hasEffects).toBe(true);
    expect(snapshot.entries.get('spell:fire-bolt')?.spell?.school).toBe('evocation');
    expect(snapshot.entries.get('language:elvish')?.language).toEqual({ secret: false });
    expect(snapshot.officialSourceIds).toContain('ph14');
    expect(snapshot.entries.get('skill:athletics')?.skill).toEqual({ ability: 'str' });
    expect(snapshot.entries.get('race:high-elf')?.race?.variantOf).toBe('race:elf');
    const ranger = snapshot.entries.get('class:ranger');
    expect(ranger?.features?.some((f) => f.key === 'favored-enemy')).toBe(true);
  });
});

describe('POST /api/characters', () => {
  it('создаёт черновик и возвращает лист, посчитанный движком', async () => {
    const { response, body } = await create();

    expect(response.statusCode).toBe(201);
    expect(body.character).toMatchObject({
      id: 'char-1',
      status: 'draft',
      name: 'Арания',
      level: 1,
      raceName: 'Эльф',
      subraceName: 'Высший эльф',
      className: 'Следопыт',
      backgroundName: 'Народный герой',
      createdAt: '2026-11-07T10:01:00.000Z',
      finalizedAt: null,
    });
    expect(body.manualMode).toBe(false);
    const { sheet, canFinalize } = result(body);
    expect(canFinalize).toBe(true);
    expect(sheet.hitPoints.max.total).toBe(12);
    expect(sheet.armorClass.total).toBe(16);
    // Разбор: части складываются в итог.
    const ac = sheet.armorClass;
    expect(ac.parts.reduce((sum, p) => sum + p.value, 0)).toBe(ac.total);
  });

  it('черновик сохраняется и с ошибками сборки', async () => {
    const build = rangerBuild();
    build.name = '';
    for (const level of build.levels) level.choices = {};
    const { response, body } = await create(build);

    expect(response.statusCode).toBe(201);
    const issues = result(body).issues.map((i) => i.code);
    expect(issues).toContain('name_required');
    expect(issues).toContain('choice_incomplete');
    expect(result(body).canFinalize).toBe(false);
  });

  it('сборка не по схеме — 400 со списком полей', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters',
      body: { build: { schemaVersion: 'character-build/v0' } },
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe('bad_request');
  });

  it('ссылка на ревизию, которой нет в каталоге, при записи — 400', async () => {
    const build = rangerBuild();
    build.race = { id: 'race:elf', revision: 99 };
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters',
      body: { build },
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response)).toMatchObject({
      code: 'bad_request',
      details: { missingRefs: [{ id: 'race:elf', revision: 99 }] },
    });
  });
});

describe('GET /api/characters', () => {
  it('список: новые изменения первыми, страницы', async () => {
    await create();
    const second = rangerBuild();
    second.name = 'Второй';
    await create(second);

    const response = await server.inject({ method: 'GET', url: '/api/characters?pageSize=1' });
    const body = characterListResponseSchema.parse(response.json());
    expect(body.total).toBe(2);
    expect(body.items.map((c) => c.name)).toEqual(['Второй']);

    const bad = await server.inject({ method: 'GET', url: '/api/characters?sort=name' });
    expect(bad.statusCode).toBe(400);
  });
});

describe('GET /api/characters/:id', () => {
  it('открывает сохранённого персонажа', async () => {
    await create();
    const response = await server.inject({ method: 'GET', url: '/api/characters/char-1' });
    const body = characterResponseSchema.parse(response.json());
    expect(body.character.build).toEqual(rangerBuild());
    expect(result(body).sheet.name).toBe('Арания');
  });

  it('нет такого — 404', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/characters/nope' });
    expect(response.statusCode).toBe(404);
    expect(errorOf(response).code).toBe('not_found');
  });

  it('ссылка на ревизию, которой нет в новом каталоге, — ручной режим с предупреждением', async () => {
    await create();
    // Как будто программа обновилась, а в каталоге нет ревизии из сборки.
    const stored = rangerBuild();
    stored.background = { id: 'background:folk-hero', revision: 7 };
    userDb.sqlite
      .prepare('update characters set build_json = ? where id = ?')
      .run(JSON.stringify(stored), 'char-1');

    const response = await server.inject({ method: 'GET', url: '/api/characters/char-1' });
    const body = characterResponseSchema.parse(response.json());
    expect(response.statusCode).toBe(200);
    expect(body.manualMode).toBe(true);
    expect(body.missingRefs).toEqual([{ id: 'background:folk-hero', revision: 7 }]);
    const manual = result(body).issues.find((i) => i.code === 'manual_mode');
    expect(manual?.severity).toBe('warning');
    expect(result(body).canFinalize).toBe(false);
    // Лист всё равно посчитан — по текущим ревизиям.
    expect(result(body).sheet.hitPoints.max.total).toBe(12);

    const finalize = await server.inject({
      method: 'POST',
      url: '/api/characters/char-1/finalize',
    });
    expect(finalize.statusCode).toBe(409);
  });
});

describe('PATCH /api/characters/:id', () => {
  it('заменяет сборку и пересчитывает лист', async () => {
    await create();
    const build = rangerBuild();
    build.name = 'Арания Лунная';
    build.abilities.base = { ...build.abilities.base, con: 12, wis: 15, str: 10 };
    build.abilities.base.con = 13;
    const response = await server.inject({
      method: 'PATCH',
      url: '/api/characters/char-1',
      body: { build },
    });
    const body = characterResponseSchema.parse(response.json());
    expect(response.statusCode).toBe(200);
    expect(body.character.name).toBe('Арания Лунная');
    expect(body.character.updatedAt).toBe('2026-11-07T10:02:00.000Z');
    expect(body.character.createdAt).toBe('2026-11-07T10:01:00.000Z');
    // Тел 13 (+1): хиты 10 + 1.
    expect(result(body).sheet.hitPoints.max.total).toBe(11);
  });

  it('готового персонажа нельзя сохранить с ошибками — 409', async () => {
    await create();
    await server.inject({ method: 'POST', url: '/api/characters/char-1/finalize' });
    const build = rangerBuild();
    build.name = '';
    const response = await server.inject({
      method: 'PATCH',
      url: '/api/characters/char-1',
      body: { build },
    });
    expect(response.statusCode).toBe(409);
    expect(errorOf(response).code).toBe('conflict');
  });
});

describe('POST /api/characters/:id/preview', () => {
  it('считает присланную сборку без сохранения', async () => {
    await create();
    const build = rangerBuild();
    build.name = 'Только посмотреть';
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters/char-1/preview',
      body: { build },
    });
    const body = characterComputedSchema.parse(response.json());
    expect(result(body).sheet.name).toBe('Только посмотреть');

    const stored = await server.inject({ method: 'GET', url: '/api/characters/char-1' });
    expect(characterResponseSchema.parse(stored.json()).character.name).toBe('Арания');
  });

  it('без тела — расчёт сохранённой сборки', async () => {
    await create();
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters/char-1/preview',
    });
    expect(response.statusCode).toBe(200);
    expect(result(characterComputedSchema.parse(response.json())).sheet.name).toBe('Арания');
  });
});

describe('POST /api/characters/:id/finalize', () => {
  it('без ошибок — статус final', async () => {
    await create();
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters/char-1/finalize',
    });
    const body = characterResponseSchema.parse(response.json());
    expect(response.statusCode).toBe(200);
    expect(body.character.status).toBe('final');
    expect(body.character.finalizedAt).toBe('2026-11-07T10:02:00.000Z');
  });

  it('с ошибками — 409 и список ошибок, статус не меняется', async () => {
    const build = rangerBuild();
    for (const level of build.levels) level.choices = {};
    await create(build);
    const response = await server.inject({
      method: 'POST',
      url: '/api/characters/char-1/finalize',
    });
    expect(response.statusCode).toBe(409);
    const error = errorOf(response);
    expect(error.code).toBe('conflict');
    expect((error.details as { issues: { code: string }[] }).issues.length).toBeGreaterThan(0);

    const stored = await server.inject({ method: 'GET', url: '/api/characters/char-1' });
    expect(characterResponseSchema.parse(stored.json()).character.status).toBe('draft');
  });
});

describe('DELETE /api/characters/:id', () => {
  it('удаляет черновик; готового — нельзя', async () => {
    await create();
    await create();
    await server.inject({ method: 'POST', url: '/api/characters/char-2/finalize' });

    const draft = await server.inject({ method: 'DELETE', url: '/api/characters/char-1' });
    expect(draft.json()).toEqual({ deleted: true });
    const gone = await server.inject({ method: 'GET', url: '/api/characters/char-1' });
    expect(gone.statusCode).toBe(404);

    const final = await server.inject({ method: 'DELETE', url: '/api/characters/char-2' });
    expect(final.statusCode).toBe(409);
  });
});

describe('без баз', () => {
  it('без user.db — 503 user_db_unavailable; без каталога — 503 catalog_unavailable', async () => {
    const noUser = createServer({
      appVersion: 'test',
      sqliteVersion: 'test',
      allowedOrigins: [],
      catalog,
    });
    const a = await noUser.inject({ method: 'GET', url: '/api/characters' });
    expect(a.statusCode).toBe(503);
    expect(errorOf(a).code).toBe('user_db_unavailable');
    await noUser.close();

    const noCatalog = createServer({
      appVersion: 'test',
      sqliteVersion: 'test',
      allowedOrigins: [],
      catalog: null,
      userDb,
    });
    const b = await noCatalog.inject({ method: 'GET', url: '/api/characters' });
    expect(errorOf(b).code).toBe('catalog_unavailable');
    await noCatalog.close();
  });
});

describe('CORS для записи', () => {
  it('OPTIONS от окна программы разрешает POST, PATCH, DELETE с JSON', async () => {
    const response = await server.inject({
      method: 'OPTIONS',
      url: '/api/characters/char-1',
      headers: {
        origin: 'app://koster',
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('app://koster');
    expect(response.headers['access-control-allow-methods']).toContain('PATCH');
    expect(response.headers['access-control-allow-headers']).toBe('Content-Type');
  });

  it('чужому источнику — без разрешений', async () => {
    const response = await server.inject({
      method: 'OPTIONS',
      url: '/api/characters',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-methods']).toBeUndefined();
  });
});
