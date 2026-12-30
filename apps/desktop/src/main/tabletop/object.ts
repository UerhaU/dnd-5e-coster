import { randomBytes } from 'node:crypto';
import { createApiClient, tableRequestSchema } from '@koster/shared';
import type { EngineResult } from '@koster/rules';
import combat from './combat.lua?raw';
import panel from './panel.lua?raw';
import controller from './controller.lua?raw';
import { roster } from '@koster/rules';

const base =
  'https://raw.githubusercontent.com/UerhaU/dnd-5e-coster/codex/level-up/design/tabletop/';
export function savedObject(data: ReturnType<typeof roster>) {
  return {
    SaveName: '',
    VersionNumber: '',
    Date: '',
    GameType: '',
    GameComplexity: '',
    Tags: [],
    Gravity: 0.5,
    PlayArea: 0.5,
    Note: '',
    TabStates: {},
    GameMode: '',
    Table: '',
    Sky: '',
    LuaScript: '',
    LuaScriptState: '',
    XmlUI: '',
    ObjectStates: [
      {
        GUID: randomBytes(3).toString('hex'),
        Name: 'BlockSquare',
        Transform: {
          posX: 0,
          posY: 2,
          posZ: 0,
          rotX: 0,
          rotY: 180,
          rotZ: 0,
          scaleX: 1.55,
          scaleY: 0.25,
          scaleZ: 1.55,
        },
        Nickname: 'Костёр · 5e / 2014',
        Description:
          'Выделите фигурку и нажмите «Связать» на панели. ПКМ по жетону возвращает панель.\nЗначки Lorc и Delapouite, game-icons.net, CC BY 3.0, цвет и размер изменены. https://creativecommons.org/licenses/by/3.0/',
        ColorDiffuse: { r: 0.65, g: 0.31, b: 0.1 },
        Locked: false,
        Grid: false,
        Snap: false,
        Tooltip: true,
        Hands: false,
        LuaScript: ['local iconBase="' + base + '"', combat, panel, controller].join('\n'),
        LuaScriptState: JSON.stringify(data),
        XmlUI: '',
      },
    ],
  };
}
export async function buildTable(serverUrl: string, input: unknown) {
  const request = tableRequestSchema.parse(input);
  const api = createApiClient(async () => serverUrl);
  const sheets = await Promise.all(
    request.heroes.map(async (id) => {
      const data = await api.character(id);
      const result = data.result as EngineResult;
      if (data.manualMode || data.character.status !== 'final' || !result.canFinalize)
        throw new Error('Проверьте готовность персонажа и его источники');
      return result.sheet;
    }),
  );
  return JSON.stringify(savedObject(roster(request, sheets)), null, 2);
}
