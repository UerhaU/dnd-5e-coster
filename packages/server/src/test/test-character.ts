import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openUserDb, type UserDbConnection } from '@koster/db';
import type { CharacterBuild } from '@koster/rules';

// Помощники тестов API персонажей: временная user.db и сборка, которая проходит
// на тестовом каталоге (data/fixtures). Следопыт — высший эльф, народный герой:
// контрольный персонаж движка, инструмент и навык заменены на те, что есть в тестовом
// каталоге. Ожидаемое: хиты 12, КД 16 (чешуйчатый доспех 14 + Лов не больше 2).

export function openTestUserDb(): { userDb: UserDbConnection; dispose: () => void } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'koster-user-api-'));
  const { connection } = openUserDb(path.join(folder, 'user.db'), {
    backupDir: path.join(folder, 'backups'),
  });
  return {
    userDb: connection,
    dispose: () => {
      connection.close();
      fs.rmSync(folder, { recursive: true, force: true });
    },
  };
}

export const RANGER_BUILD: CharacterBuild = {
  schemaVersion: 'character-build/v1',
  name: 'Арания',
  playerName: 'Игрок',
  alignment: 'Нейтрально-добрый',
  sources: null,
  optionalRules: false,
  race: { id: 'race:elf', revision: 1 },
  subrace: { id: 'race:high-elf', revision: 1 },
  background: { id: 'background:folk-hero', revision: 1 },
  abilities: {
    method: 'point_buy',
    base: { str: 10, dex: 15, con: 14, int: 10, wis: 14, cha: 8 },
  },
  levels: [
    {
      level: 1,
      class: { id: 'class:ranger', revision: 1 },
      subclass: null,
      hitPoints: { method: 'max' },
      choices: {
        'class:ranger#skills.0': ['skill:athletics', 'skill:insight', 'skill:nature'],
        'class:ranger#favored-enemy.language': ['language:goblin'],
        'class:ranger#equipment.0': ['0'],
        'class:ranger#equipment.1': ['0'],
        'class:ranger#equipment.2': ['1'],
      },
    },
  ],
  choices: {
    'race:high-elf#languages': ['language:draconic'],
    'race:high-elf#Заговор.cantrip': ['spell:fire-bolt'],
    'background:folk-hero#tools.0': ['item:cobblers-tools'],
  },
  equipment: {
    mode: 'standard',
    goldGp: null,
    equipped: { armor: 'auto', shield: 'auto', mainHand: 'auto' },
  },
};

/** Копия сборки, которую можно менять в тесте. */
export function rangerBuild(): CharacterBuild {
  return structuredClone(RANGER_BUILD);
}
