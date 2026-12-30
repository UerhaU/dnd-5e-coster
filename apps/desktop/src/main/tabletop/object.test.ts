import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { sparringPartner, tableRequestSchema } from '@koster/shared';
import { run } from '../../../../../packages/rules/src/fixtures/helpers';
import { TIEFLING_WIZARD } from '../../../../../packages/rules/src/fixtures/characters';
import { fromSheet, roster } from '@koster/rules';
import { savedObject } from './object';
import mock from './mock.lua?raw';

const request = { sample: true, images: true, heroes: [], enemies: [sparringPartner] };
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = createRequire(import.meta.url)(
  'fengari',
);
function literal(value: unknown): string {
  if (Array.isArray(value)) return '{' + value.map(literal).join(',') + '}';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .map(([k, v]) => '[' + JSON.stringify(k) + ']=' + literal(v))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
function exercise(check: string) {
  const obj = savedObject(roster(request, [])).ObjectStates[0];
  if (!obj) throw new Error('Empty export');
  const state = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(state);
  const source = [
    obj.LuaScript,
    mock,
    'local saved=' + literal(JSON.parse(obj.LuaScriptState)),
    'JSON={decode=function() return copy(saved) end,encode=function(t) saved=copy(t); return "state" end}',
    'math.random=function(l,h) return math.min(10,h) end; onLoad("state")',
    check,
  ].join('\n');
  if (lauxlib.luaL_dostring(state, to_luastring(source)) !== lua.LUA_OK)
    throw new Error(to_jsstring(lua.lua_tostring(state, -1)));
}
describe('Tabletop Simulator', () => {
  it('экспортирует обе руки при двух одинаковых клинках в одной стопке', () => {
    const sheet = run(TIEFLING_WIZARD).sheet;
    const weapon = sheet.attacks[0];
    if (!weapon?.damage) throw new Error('В образце нет оружия');
    sheet.attacks = [
      { ...weapon, isPrimary: true, offHand: true, bonusDamage: { ...weapon.damage, bonus: 0 } },
    ];
    const two = fromSheet(sheet).actions.slice(0, 2);
    expect(two.map((a) => [a.name, a.offhand, a.bonus])).toEqual([
      [weapon.name, false, weapon.damage.bonus],
      [weapon.name + ' · II', true, 0],
    ]);
  });
  it('экспортирует боевые числа без черновиков, биографии и неподготовленной книги', () => {
    const sheet = run(TIEFLING_WIZARD).sheet;
    const hero = fromSheet(sheet);
    expect(hero.slots[0]).toBe(2);
    expect(hero.actions.filter((a) => a.kind === 'missile')).toHaveLength(1);
    expect(hero.actions.find((a) => a.icon === 'fire')?.hit).toBe(5);
    expect(hero.actions.filter((a) => a.level === 1)).toHaveLength(4);
    expect(hero).not.toHaveProperty('playerName');
    expect(tableRequestSchema.safeParse({ ...request, sample: false }).success).toBe(false);
    expect(tableRequestSchema.safeParse({ ...request, heroes: ['a', 'a'] }).success).toBe(false);
    expect(
      tableRequestSchema.safeParse({ ...request, enemies: [{ ...sparringPartner, hp: 0 }] })
        .success,
    ).toBe(false);
  });
  it('сохраняет интерфейс стола, назначает управление, отказывает чужому игроку', () =>
    exercise(`
    assert(#roots==4 and #library==8)
    click("bind",guest); assert(not S.units[1].guid)
    click("owner"); click("bind"); click("bind"); assert(not S.units[2].guid)
    selected=objects.u2; click("bind"); click("start")
    click("go",{color="Blue"}); assert(S.strikes==0)
    click("go",guest); assert(S.strikes==1 and S.units[2].hp==8)
    click("go",guest); assert(S.units[2].hp==8)
    click("undo",guest); assert(S.units[2].hp==8)
    click("undo"); assert(S.units[2].hp==14)
    restore("White");assert(#roots==4 and #library==8)
    onDestroy(); assert(#roots==1 and roots[1].attributes.id=="workshop" and #library==1)
 `));
  it('проверяет спасбросок вместо КД, ручной урон и сброс ресурсов', () =>
    exercise(`
    bind(); click("right"); assert(shown.percent==50)
    click("go");assert(S.units[2].hp==6 and S.used)
    host.showInputDialog=function(_,_,cb)cb("-3")end
    menu[2]("White");assert(S.units[2].hp==3)
    click("undo");assert(S.units[2].hp==6)
    host.showConfirmDialog=function(_,cb)cb()end
    menu[1]("White");assert(not S.order and S.units[2].hp==14)
    click("start");click("right");S.units[2].dex=15;update();assert(shown.percent==0)
    selected=objects.u1;kosterClick(host,"-2",prefix.."target");assert(S.target==1)
  `));
  it('учитывает 1, 20, помеху, преимущество, укрытие и перемещение', () =>
    exercise(`
    assert(odds(50,5,0)==95 and odds(-20,25,0)==5)
    bind(); assert(shown.d==5 and shown.percent==60)
    click("mode"); assert(shown.percent==84); click("mode"); assert(shown.percent==36)
    click("mode"); click("cover"); assert(shown.percent==50)
    click("cover"); click("cover"); click("act2");assert(shown.percent==42.25)
    objects.u2=token("u2",6,3);click("go");assert(not S.used and shown.percent==65)
    click("act1");click("go"); assert(S.strikes==0)
    objects.u2=nil;click("act2");click("go"); assert(not S.used)
 `));
  it('меняет раунд, сохраняет ячейки, лечит и завершает бой', () =>
    exercise(`
    bind();click("pass");click("go");click("pass")
    assert(actor().hp==8 and S.round==2)
    click("act4");click("go");assert(actor().hp==16 and actor().slots[1]==3)
    onLoad(onSave());assert(S.round==2 and actor().slots[1]==3)
    click("act3");click("go");assert(actor().slots[1]==3)
    click("pass");click("pass");click("act3");click("slot");click("go")
    assert(actor().slots[2]==1 and S.units[2].hp==0 and finished())
    click("pass");assert(not S.order)
 `));
  it('считает крит, вторую руку, расход стрел и защиту цели', () =>
    exercise(`
    bind();local u=actor();local v=S.units[2]
    u.actions[2]=copy(u.actions[1]);u.actions[2].offhand=true
    click("act2");click("go");assert(v.hp==14)
    click("act1");math.random=function(l,h) return h end
    click("go");assert(v.hp==4)
    click("act2");v.resist={"piercing"};click("go");assert(S.bonus and v.hp==0)
    click("undo");u=actor();v=S.units[2];u.actions[2].ammo="arrows";u.ammo={arrows=1}
    v.immune={"piercing"};click("go");assert(v.hp==4 and u.ammo.arrows==0)
 `));
});
