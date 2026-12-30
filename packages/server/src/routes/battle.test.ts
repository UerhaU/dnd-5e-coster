import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { sparringPartner, type BattleCommand } from '@koster/shared';
import { createServer } from '../app';
import { openTestUserDb } from '../test/test-character';
it('бой хранится в user.db, повторы безопасны, конфликт и отмена не перебрасывают инициативу', async () => {
  const { userDb, dispose } = openTestUserDb();
  const open = () =>
    createServer({
      appVersion: 'test',
      sqliteVersion: 'test',
      allowedOrigins: [],
      catalog: null,
      userDb,
    });
  let server = open();
  const post = (revision: number, command: BattleCommand, requestId = randomUUID()) =>
    server.inject({
      method: 'POST',
      url: '/api/battle',
      payload: { revision, requestId, command },
    });
  const get = async () => (await server.inject({ method: 'GET', url: '/api/battle' })).json();
  try {
    expect((await get()).revision).toBe(0);
    const id = randomUUID();
    const create: BattleCommand = {
      type: 'create',
      party: { sample: true, images: false, heroes: [], enemies: [sparringPartner] },
    };
    const first = (await post(0, create, id)).json();
    expect(first.revision).toBe(1);
    expect((await post(0, create, id)).json()).toEqual(first);
    expect((await post(0, { type: 'pass' }, id)).statusCode).toBe(409);
    expect((await post(1, { type: 'order', order: [0, 0] })).statusCode).toBe(409);
    const b = (await post(1, { type: 'order', order: first.state.order })).json();
    expect(b.revision).toBe(2);
    const replies = await Promise.all([post(2, { type: 'pass' }), post(2, { type: 'pass' })]);
    expect(replies.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await get()).revision).toBe(3);
    const undo = await post(3, { type: 'undo' });
    expect(undo.json().state).toEqual(b.state);
    await server.close();
    server = open();
    expect(await get()).toEqual(undo.json());
    expect((await post(4, { type: 'undo' })).statusCode).toBe(409);
    expect(
      (await post(4, { ...create, party: { ...create.party, heroes: ['bad'] } })).statusCode,
    ).toBe(409);
    expect((await get()).revision).toBe(4);
  } finally {
    await server.close();
    dispose();
  }
});
