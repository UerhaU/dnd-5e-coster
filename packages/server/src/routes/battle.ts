import { randomInt } from 'node:crypto';
import { readCharacterRow, type CatalogConnection, type UserDbConnection } from '@koster/db';
import { BattleError, playTurn, prepareBattle, type Battle } from '@koster/rules';
import { battleRequestSchema, type BattleResponse, type TableRequest } from '@koster/shared';
import type { FastifyInstance } from 'fastify';
import { computeBuild, storedBuild, storedDetails, portraitTimeOf } from '../characters/service';
import { HttpError, parseOr400 } from '../errors';

interface Step {
  revision: number;
  request_id: string;
  command: string;
  state: string;
  undo: number | null;
}
const roll = (sides: number) => randomInt(1, sides + 1);
function unpack(row: Step): Battle {
  const state = JSON.parse(row.state) as Battle;
  if (state.version !== 1)
    throw new HttpError('conflict', 'Для этого боя нужна другая версия программы');
  return state;
}
function result(row?: Step): BattleResponse {
  return row
    ? { revision: row.revision, state: unpack(row), canUndo: row.undo !== null }
    : { revision: 0, state: null, canUndo: false };
}
function begin(users: UserDbConnection, catalog: CatalogConnection | null, party: TableRequest) {
  const rows = party.heroes.map((id) => {
    const row = readCharacterRow(users, id);
    if (row?.status !== 'final')
      throw new HttpError('conflict', 'В бой можно взять только готового героя');
    return row;
  });
  const sheets = rows.map((row) => {
    if (!catalog) throw new HttpError('catalog_unavailable', 'Нет каталога для расчёта героя');
    const data = computeBuild(catalog, storedBuild(row));
    if (data.manualMode || !data.result.canFinalize)
      throw new HttpError('conflict', 'Проверьте сборку и источники героя ' + row.name);
    return data.result.sheet;
  });
  const state = prepareBattle(party, sheets, roll);
  rows.forEach((row, i) => {
    const u = state.units[i];
    if (u)
      u.portrait = {
        id: row.id,
        time: portraitTimeOf(users, row.id),
        art: storedDetails(row).artwork === 'ranger',
      };
  });
  return state;
}

export function registerBattleRoutes(
  server: FastifyInstance,
  users: UserDbConnection | null,
  catalog: CatalogConnection | null,
) {
  function connection() {
    if (!users) throw new HttpError('user_db_unavailable', 'База данных недоступна');
    return users;
  }
  function current() {
    return connection()
      .sqlite.prepare('SELECT * FROM battle_steps ORDER BY revision DESC LIMIT 1')
      .get() as Step | undefined;
  }
  server.get('/api/battle', () => result(current()));
  server.post('/api/battle', (request) => {
    const data = parseOr400(battleRequestSchema, request.body);
    const user = connection(),
      db = user.sqlite;
    const command = JSON.stringify(data);
    // Один писатель. Первым делом проверяем повторы, потом состояние и только потом бросаем.
    const apply = db.transaction(() => {
      const previous = db
        .prepare('SELECT * FROM battle_steps WHERE request_id=?')
        .get(data.requestId) as Step | undefined;
      if (previous) {
        if (previous.command !== command)
          throw new HttpError('conflict', 'Такой запрос уже выполнен с другими параметрами');
        return result(previous);
      }
      const last = current();
      if (data.revision !== (last?.revision ?? 0))
        throw new HttpError('conflict', 'Бой уже изменился. Обновите состояние.');
      let state: Battle;
      let undo: number | null = null;
      const c = data.command;
      if (c.type === 'create') state = begin(user, catalog, c.party);
      else if (!last) throw new HttpError('conflict', 'Сначала создайте бой');
      else if (c.type === 'undo') {
        const back =
          last.undo === null
            ? undefined
            : (db.prepare('SELECT * FROM battle_steps WHERE revision=?').get(last.undo) as
                Step | undefined);
        if (!back) throw new HttpError('conflict', 'Отмена недоступна');
        state = unpack(back);
      } else {
        state = playTurn(unpack(last), c, roll);
        if (c.type !== 'order') undo = last.revision;
      }
      const revision = data.revision + 1;
      db.prepare(
        'INSERT INTO battle_steps (revision,request_id,command,state,undo) VALUES (?,?,?,?,?)',
      ).run(revision, data.requestId, command, JSON.stringify(state), undo);
      // Память повторных ответов ограничена. Устаревший запрос не пройдёт проверку ревизии.
      db.prepare('DELETE FROM battle_steps WHERE revision<=?').run(revision - 24);
      return { revision, state, canUndo: undo !== null };
    });
    try {
      return apply.immediate();
    } catch (e) {
      if (e instanceof BattleError) throw new HttpError('conflict', e.message);
      throw e;
    }
  });
}
