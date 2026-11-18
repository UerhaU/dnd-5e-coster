import type { CatalogConnection, UserDbConnection } from '@koster/db';
import {
  characterPreviewResponseSchema,
  characterResponseSchema,
  creatorCatalogResponseSchema,
} from '@koster/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from '../app';
import { openTestCatalog } from '../test/test-catalog';
import { openTestUserDb, rangerBuild } from '../test/test-character';

// Конструктор (часть Г2): варианты выборов в `/preview` и списки `/api/creator/catalog`.

let catalog: CatalogConnection;
let disposeCatalog: () => void;
let userDb: UserDbConnection;
let disposeUser: () => void;
let server: FastifyInstance;

beforeAll(() => {
  ({ catalog, dispose: disposeCatalog } = openTestCatalog());
});
afterAll(() => disposeCatalog());
beforeEach(() => {
  ({ userDb, dispose: disposeUser } = openTestUserDb());
  server = createServer({
    appVersion: 'test',
    sqliteVersion: 'test',
    allowedOrigins: ['app://koster'],
    catalog,
    userDb,
  });
});
afterEach(async () => {
  await server.close();
  disposeUser();
});

async function preview(build: unknown) {
  const created = await server.inject({ method: 'POST', url: '/api/characters', body: { build } });
  const { character } = characterResponseSchema.parse(created.json());
  const response = await server.inject({
    method: 'POST',
    url: `/api/characters/${character.id}/preview`,
    body: { build },
  });
  expect(response.statusCode).toBe(200);
  return characterPreviewResponseSchema.parse(response.json());
}

describe('варианты выборов', () => {
  it('навыки класса: дубликат предыстории недоступен с причиной', async () => {
    const build = rangerBuild();
    const row = build.levels[0];
    if (row) row.choices['class:ranger#skills.0'] = [];
    const body = await preview(build);
    const skills = body.choiceOptions['class:ranger#skills.0'] ?? [];
    expect(skills.length).toBeGreaterThan(3);
    const survival = skills.find((o) => o.value === 'skill:survival');
    expect(survival?.disabledReason).toMatch(/Уже дано: Народный герой/);
    const athletics = skills.find((o) => o.value === 'skill:athletics');
    expect(athletics?.disabledReason).toBeUndefined();
  });

  it('выбранное в этом же выборе не помечается дубликатом', async () => {
    const body = await preview(rangerBuild());
    const skills = body.choiceOptions['class:ranger#skills.0'] ?? [];
    expect(skills.find((o) => o.value === 'skill:athletics')?.disabledReason).toBeUndefined();
  });

  it('снаряжение: варианты строки с подписью предметов', async () => {
    const body = await preview(rangerBuild());
    const row = body.choiceOptions['class:ranger#equipment.0'] ?? [];
    expect(row.map((o) => o.value)).toEqual(['0', '1']);
    expect(row[0]?.label.length).toBeGreaterThan(0);
  });

  it('у каждого выбора листа есть список вариантов', async () => {
    const body = await preview(rangerBuild());
    const sheet = body.result as { sheet: { choices: { id: string }[] } };
    for (const choice of sheet.sheet.choices) {
      expect(body.choiceOptions[choice.id], choice.id).toBeDefined();
    }
  });
});

describe('GET /api/creator/catalog', () => {
  it('расы с разновидностями, классы с подклассами, предыстории', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/creator/catalog' });
    expect(response.statusCode).toBe(200);
    const body = creatorCatalogResponseSchema.parse(response.json());
    const elf = body.races.find((r) => r.id === 'race:elf');
    expect(elf?.variants.map((v) => v.id)).toContain('race:high-elf');
    expect(body.races.some((r) => r.id === 'race:high-elf')).toBe(false);
    const ranger = body.classes.find((c) => c.id === 'class:ranger');
    expect(ranger).toMatchObject({ hitDie: 10, subclassLevel: 3 });
    expect(body.backgrounds.some((b) => b.id === 'background:folk-hero')).toBe(true);
    for (const sub of body.subclasses) expect(sub.classId).toMatch(/^class:/);
  });
});
