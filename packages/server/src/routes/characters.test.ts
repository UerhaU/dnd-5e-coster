import type { CatalogConnection, UserDbConnection } from '@koster/db';
import type { EngineResult } from '@koster/rules';
import {
  apiErrorSchema,
  characterComputedSchema,
  characterListResponseSchema,
  characterResponseSchema,
  emptyCharacterDetails,
  portraitResponseSchema,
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
    expect(response.headers['access-control-allow-methods']).toContain('PUT');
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

/** Заголовок PNG нужного размера: сервер проверяет подпись и IHDR. */
function pngHeader(width: number, height: number): string {
  const png = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12, 'latin1');
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  return png.toString('base64');
}

describe('портрет и описание (часть Г3)', () => {
  it('описание пишется через POST и PATCH, без него — прежнее', async () => {
    const details = { ...emptyCharacterDetails(), appearance: 'Высокая, в зелёном плаще' };
    const created = await server.inject({
      method: 'POST',
      url: '/api/characters',
      body: { build: rangerBuild(), details },
    });
    const id = characterResponseSchema.parse(created.json()).character.id;
    expect(characterResponseSchema.parse(created.json()).character.details.appearance).toBe(
      'Высокая, в зелёном плаще',
    );
    await server.inject({
      method: 'PATCH',
      url: `/api/characters/${id}`,
      body: { build: rangerBuild() },
    });
    const kept = await server.inject({ method: 'GET', url: `/api/characters/${id}` });
    expect(characterResponseSchema.parse(kept.json()).character.details.appearance).toBe(
      'Высокая, в зелёном плаще',
    );
    const patched = await server.inject({
      method: 'PATCH',
      url: `/api/characters/${id}`,
      body: { build: rangerBuild(), details: { ...details, backstory: 'Выросла в лесу' } },
    });
    expect(characterResponseSchema.parse(patched.json()).character.details).toMatchObject({
      appearance: 'Высокая, в зелёном плаще',
      backstory: 'Выросла в лесу',
    });
    const tooLong = await server.inject({
      method: 'PATCH',
      url: `/api/characters/${id}`,
      body: { build: rangerBuild(), details: { ...details, age: 'x'.repeat(41) } },
    });
    expect(tooLong.statusCode).toBe(400);
  });

  it('без портрета — предупреждение, не ошибка; с портретом — предупреждения нет', async () => {
    const { body } = await create();
    const id = body.character.id;
    expect(body.character.portraitUpdatedAt).toBeNull();
    const warning = result(body).issues.find((i) => i.code === 'portrait_missing');
    expect(warning).toMatchObject({ severity: 'warning', path: 'portrait' });
    expect(result(body).canFinalize).toBe(true);
    expect(
      (await server.inject({ method: 'GET', url: `/api/characters/${id}/portrait` })).statusCode,
    ).toBe(404);

    const put = await server.inject({
      method: 'PUT',
      url: `/api/characters/${id}/portrait`,
      body: { png: pngHeader(128, 128), border: '#8C3528' },
    });
    expect(put.statusCode).toBe(200);
    const saved = portraitResponseSchema.parse(put.json());
    expect(saved.border).toBe('#8C3528');

    const got = portraitResponseSchema.parse(
      (await server.inject({ method: 'GET', url: `/api/characters/${id}/portrait` })).json(),
    );
    expect(got.png).toBe(pngHeader(128, 128));
    const opened = characterResponseSchema.parse(
      (await server.inject({ method: 'GET', url: `/api/characters/${id}` })).json(),
    );
    expect(opened.character.portraitUpdatedAt).toBe(saved.updatedAt);
    expect(result(opened).issues.some((i) => i.code === 'portrait_missing')).toBe(false);
    const preview = await server.inject({ method: 'POST', url: `/api/characters/${id}/preview` });
    expect(
      result(characterComputedSchema.parse(preview.json())).issues.some(
        (i) => i.code === 'portrait_missing',
      ),
    ).toBe(false);
    const list = characterListResponseSchema.parse(
      (await server.inject({ method: 'GET', url: '/api/characters' })).json(),
    );
    expect(list.items[0]?.portraitUpdatedAt).toBe(saved.updatedAt);

    const removed = await server.inject({
      method: 'DELETE',
      url: `/api/characters/${id}/portrait`,
    });
    expect(removed.statusCode).toBe(200);
    expect(
      (await server.inject({ method: 'GET', url: `/api/characters/${id}/portrait` })).statusCode,
    ).toBe(404);
  });

  it('портрет не PNG, не 128×128 или чужого цвета — 400; у несуществующего — 404', async () => {
    const { body } = await create();
    const url = `/api/characters/${body.character.id}/portrait`;
    const put = (png: string, border = '#263751') =>
      server.inject({ method: 'PUT', url, body: { png, border } });
    expect((await put(Buffer.from('not a png at all, really').toString('base64'))).statusCode).toBe(
      400,
    );
    const wrongSize = await put(pngHeader(64, 64));
    expect(wrongSize.statusCode).toBe(400);
    expect(errorOf(wrongSize).message).toContain('64×64');
    expect((await put(pngHeader(128, 128), '#000000')).statusCode).toBe(400);
    const missing = await server.inject({
      method: 'PUT',
      url: '/api/characters/nope/portrait',
      body: { png: pngHeader(128, 128), border: '#263751' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('портрет удаляется вместе с черновиком', async () => {
    const { body } = await create();
    const id = body.character.id;
    await server.inject({
      method: 'PUT',
      url: `/api/characters/${id}/portrait`,
      body: { png: pngHeader(128, 128), border: '#263751' },
    });
    await server.inject({ method: 'DELETE', url: `/api/characters/${id}` });
    const count = userDb.sqlite.prepare('select count(*) as n from portraits').get() as {
      n: number;
    };
    expect(count.n).toBe(0);
  });
});

describe('POST /api/characters/:id/level-up', () => {
  it('черновик, неготовое повышение и повторное подтверждение не портят героя', async () => {
    await create();
    const url = '/api/characters/char-1';
    const build = rangerBuild();
    const raise = () => server.inject({ method: 'POST', url: url + '/level-up', body: { build } });
    expect((await raise()).statusCode).toBe(409);
    expect((await server.inject({ method: 'POST', url: url + '/finalize' })).statusCode).toBe(200);
    expect((await raise()).statusCode).toBe(409);
    build.levels.push({
      level: 2,
      class: { id: 'class:barbarian', revision: 1 },
      subclass: null,
      hitPoints: { method: 'average' },
      choices: {},
    });
    expect((await raise()).statusCode).toBe(409);
    const stored = await server.inject({ method: 'GET', url });
    expect(characterResponseSchema.parse(stored.json()).character.build).toEqual(rangerBuild());
  });
  it('при повышении нельзя менять базовые характеристики и перескакивать уровни', async () => {
    const build = rangerBuild();
    build.abilities.method = 'manual';
    build.abilities.base.str = 13;
    await create(build);
    const url = '/api/characters/char-1';
    const raise = () => server.inject({ method: 'POST', url: url + '/level-up', body: { build } });
    expect((await server.inject({ method: 'POST', url: url + '/finalize' })).statusCode).toBe(200);
    build.levels.push({
      level: 2,
      class: { id: 'class:barbarian', revision: 1 },
      subclass: null,
      hitPoints: { method: 'average' },
      choices: {},
    });
    build.abilities.base.str = 18;
    expect((await raise()).statusCode).toBe(409);
    build.abilities.base.str = 13;
    expect((await server.inject({ method: 'PATCH', url, body: { build } })).statusCode).toBe(409);
    const raised = await raise();
    expect(raised.statusCode, raised.body.slice(0, 400)).toBe(200);
    expect((await raise()).statusCode).toBe(409);
    const saved = characterResponseSchema.parse(
      (await server.inject({ method: 'GET', url })).json(),
    );
    expect(saved.character).toMatchObject({ status: 'final', level: 2, build });
    expect(result(saved).sheet.hitPoints.max.total).toBe(21);
  });
});

it('сохранённая покупка не теряется при устаревшем запросе или откате истории', async () => {
  await create();
  const url = '/api/characters/char-1';
  const finalize = await server.inject({ method: 'POST', url: url + '/finalize' });
  const expectedUpdatedAt = characterResponseSchema.parse(finalize.json()).character.updatedAt;
  const build = rangerBuild();
  build.equipment.inventoryActions = [
    { action: 'buy', ref: { id: 'item:dagger', revision: 1 }, quantity: 2, priceCp: 200 },
  ];
  const save = () => server.inject({ method: 'PATCH', url, body: { build, expectedUpdatedAt } });
  const purchase = await save();
  expect(purchase.statusCode, purchase.body.slice(0, 300)).toBe(200);
  const saved = characterResponseSchema.parse(purchase.json());
  expect(result(saved).sheet.inventory.find((i) => i.stackId === 'purchase:0:0')?.quantity).toBe(2);
  expect((await save()).statusCode).toBe(409);
  const rollback = await server.inject({
    method: 'PATCH',
    url,
    body: { build: rangerBuild(), expectedUpdatedAt: saved.character.updatedAt },
  });
  expect(rollback.statusCode).toBe(409);
  expect(
    characterResponseSchema.parse((await server.inject({ method: 'GET', url })).json()).character
      .build,
  ).toEqual(build);
});

it('покупка с подменённой ценой не сохраняется ни через черновик, ни через готовый лист', async () => {
  const build = rangerBuild();
  build.equipment.inventoryActions = [
    { action: 'buy', ref: { id: 'item:dagger', revision: 1 }, quantity: 1, priceCp: 1 },
  ];
  const url = '/api/characters/char-1';
  expect(
    (await server.inject({ method: 'POST', url: '/api/characters', body: { build } })).statusCode,
  ).toBe(409);
  await create();
  expect((await server.inject({ method: 'PATCH', url, body: { build } })).statusCode).toBe(409);
  const final = await server.inject({ method: 'POST', url: url + '/finalize' });
  const expectedUpdatedAt = characterResponseSchema.parse(final.json()).character.updatedAt;
  expect(
    (await server.inject({ method: 'PATCH', url, body: { build, expectedUpdatedAt } })).statusCode,
  ).toBe(409);
  expect(
    characterResponseSchema.parse((await server.inject({ method: 'GET', url })).json()).character
      .build,
  ).toEqual(rangerBuild());
});
