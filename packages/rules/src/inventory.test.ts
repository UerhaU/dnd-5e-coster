import { describe, it, expect } from 'vitest';
import { computeCharacter, copperValue, type InventoryAction, type Equipped } from './index.ts';
import { catalog, makeBuild, ref } from './fixtures/helpers.ts';
import { BARD, CONTROL } from './fixtures/characters.ts';

function withActions(actions: InventoryAction[], equipped: Partial<Equipped> = {}) {
  const b = makeBuild(BARD);
  b.equipment.inventoryActions = actions;
  Object.assign(b.equipment.equipped, equipped);
  return computeCharacter(b, catalog);
}
const buy = (id: string, priceCp: number, quantity = 1): InventoryAction => ({
  action: 'buy',
  ref: ref('item:' + id),
  priceCp,
  quantity,
});
const stack = 'purchase:0:0';
describe('Инвентарь личного героя', () => {
  it('покупка стрел, разделение, объединение, выбрасывание и переименование', () => {
    const base = withActions([]).sheet;
    const actions: InventoryAction[] = [
      buy('arrows', 100, 2),
      { action: 'split', stack, quantity: 8 },
    ];
    const split = withActions(actions);
    expect(split.canFinalize).toBe(true);
    expect(
      split.sheet.inventory.filter((i) => i.itemId === 'item:arrows').map((i) => i.quantity),
    ).toEqual([32, 8]);
    actions.push(
      { action: 'merge', stack: 'split:1', into: stack },
      { action: 'discard', stack, quantity: 3 },
      { action: 'rename', stack, name: 'Стрелы Эрхи' },
    );
    const next = withActions(actions);
    expect(next.canFinalize).toBe(true);
    expect(next.sheet.inventory.find((i) => i.stackId === stack)).toMatchObject({
      name: 'Стрелы Эрхи',
      quantity: 37,
      weightLb: 0.05,
    });
    expect(copperValue(next.sheet.coins)).toBe(copperValue(base.coins) - 200);
    expect(next.sheet.weight.total.total - base.weight.total.total).toBeCloseTo(1.81);
    expect(withActions(actions)).toEqual(next);
  });
  it('покупка набора раскрывает его содержимое', () => {
    const result = withActions([buy('explorers-pack', 1000)]);
    expect(result.canFinalize).toBe(true);
    expect(
      result.sheet.inventory.some(
        (i) => i.source.startsWith('Покупка:') && i.itemId === 'item:backpack',
      ),
    ).toBe(true);
  });
  it('денег не хватает, подменена цена или количества не сходятся — сохранение запрещено', () => {
    for (const a of [
      buy('dagger', 200, 100),
      buy('dagger', 1),
      { action: 'discard' as const, stack: 'bad', quantity: 1 },
    ]) {
      const result = withActions([a]);
      expect(result.issues.some((i) => i.code === 'inventory_action')).toBe(true);
      expect(result.sheet.coins).toEqual(withActions([]).sheet.coins);
    }
    expect(
      withActions([buy('dagger', 200), { action: 'split', stack, quantity: 1 }]).canFinalize,
    ).toBe(false);
  });
  it('для двух рук нужны два кинжала, бонусная атака без положительного модификатора', () => {
    const hands = { mainHand: stack, offHand: stack };
    expect(
      withActions([buy('dagger', 200)], hands).issues.some((i) => i.code === 'equip_quantity'),
    ).toBe(true);
    const two = withActions([buy('dagger', 200, 2)], hands);
    expect(two.canFinalize).toBe(true);
    const knife = two.sheet.attacks.find((a) => a.isPrimary);
    expect(knife?.damage?.text).toBe('1к4 + 2');
    expect(knife?.bonusDamage?.text).toBe('1к4');
  });
  it('стиль боя двумя оружиями разрешает прибавить модификатор к бонусной атаке', () => {
    const input = CONTROL['Воин (разновидность человека, солдат)']?.[0];
    if (!input) throw Error();
    const b = makeBuild({
      ...input,
      classChoices: { ...input.classChoices, 'class:fighter#fighting-style.style': ['two_weapon'] },
    });
    b.equipment.inventoryActions = [buy('dagger', 200, 2)];
    b.equipment.equipped = { armor: 'auto', shield: false, mainHand: stack, offHand: stack };
    const result = computeCharacter(b, catalog);
    expect(result.canFinalize).toBe(true);
    expect(result.sheet.attacks.find((a) => a.offHand)?.bonusDamage?.text).toBe('1к4 + 3');
  });
});

it('вещи в контейнере сохраняют вес, вынимаются и не исчезают при удалении сумки', () => {
  const pack = withActions([buy('explorers-pack', 1000)]).sheet.inventory.find(
    (i) => i.itemId === 'item:backpack',
  );
  if (!pack) throw Error('Нет рюкзака');
  const actions: InventoryAction[] = [buy('explorers-pack', 1000), buy('dagger', 200)];
  const knife = 'purchase:1:0';
  const before = withActions(actions);
  actions.push(
    { action: 'move', stack: knife, container: pack.stackId },
    { action: 'pin', stack: knife, pinned: true },
  );
  const packed = withActions(actions);
  expect(packed.canFinalize).toBe(true);
  expect(packed.sheet.weight.total.total).toBe(before.sheet.weight.total.total);
  expect(packed.sheet.inventory.find((i) => i.stackId === pack.stackId)?.storage).toMatchObject({
    weightLb: 1,
    limitLb: 30,
    count: 1,
  });
  expect(packed.sheet.inventory.find((i) => i.stackId === knife)?.pinned).toBe(true);
  expect(withActions(actions, { mainHand: knife }).canFinalize).toBe(false);
  const discard: InventoryAction = { action: 'discard', stack: pack.stackId, quantity: 1 };
  expect(withActions([...actions, discard]).canFinalize).toBe(false);
  expect(
    withActions([...actions, { action: 'move', stack: knife, container: null }, discard], {
      mainHand: knife,
    }).canFinalize,
  ).toBe(true);
});
it('ограничение веса и защита от циклической упаковки', () => {
  const actions: InventoryAction[] = [
    buy('backpack', 200),
    buy('backpack', 200),
    buy('arrows', 100, 2),
  ];
  expect(withActions([...actions, { action: 'move', stack, container: stack }]).canFinalize).toBe(
    false,
  );
  const move: InventoryAction = { action: 'move', stack: 'purchase:1:0', container: stack };
  expect(withActions([buy('backpack', 200), buy('hempen-rope', 100, 3), move]).canFinalize).toBe(
    true,
  );
  expect(withActions([buy('backpack', 200), buy('hempen-rope', 100, 4), move]).canFinalize).toBe(
    false,
  );
  const inside: InventoryAction = { action: 'move', stack: 'purchase:1:0', container: stack };
  expect(withActions([...actions, inside]).canFinalize).toBe(true);
  expect(
    withActions([...actions, inside, { action: 'move', stack, container: 'purchase:1:0' }])
      .canFinalize,
  ).toBe(false);
});

it('кинжал позволяет выбрать Силу или Ловкость. Отрицательный модификатор второй атаки остаётся', () => {
  const actions: InventoryAction[] = [
    buy('dagger', 200, 2),
    { action: 'attackAbility', stack, ability: 'str' },
  ];
  const b = makeBuild(BARD);
  b.abilities.base.str = 8;
  b.equipment.inventoryActions = actions;
  b.equipment.equipped = { armor: 'auto', shield: false, mainHand: stack, offHand: stack };
  const chosen = computeCharacter(b, catalog).sheet.attacks.find((a) => a.isPrimary);
  expect(chosen?.ability).toBe('str');
  expect(chosen?.bonusDamage).toMatchObject({ bonus: -1, min: 0, max: 3 });
  actions.push({ action: 'attackAbility', stack, ability: 'cha' });
  expect(computeCharacter(b, catalog).sheet.attacks.find((a) => a.isPrimary)?.ability).toBe('dex');
});
it('черта «Использование двух оружий» разрешает пару с длинным мечом и даёт КД только с двумя оружиями', () => {
  const input = CONTROL['Воин (разновидность человека, солдат)']?.[0];
  if (!input) throw Error();
  const b = makeBuild({
    ...input,
    choices: { ...input.choices, 'race:variant-human#Черта.feat': ['feat:dual-wielder'] },
  });
  b.equipment.inventoryActions = [buy('dagger', 200)];
  b.equipment.equipped = { armor: 'auto', shield: false, mainHand: 'item:longsword' };
  const one = computeCharacter(b, catalog);
  b.equipment.equipped.offHand = stack;
  const two = computeCharacter(b, catalog);
  expect(two.sheet.armorClass.total).toBe(one.sheet.armorClass.total + 1);
  expect(two.sheet.attacks.find((a) => a.offHand)?.bonusDamage?.text).toBe('1к4');
});

it('после обновления цены купленный кинжал сохраняет старую цену и вес, разные ревизии не сливаются', () => {
  const original = catalog.entries.get('item:dagger');
  if (!original?.item) throw Error('Кинжал отсутствует');
  const changed = {
    ...original,
    revision: original.revision + 1,
    item: { ...original.item, costCp: 300, weightLb: 2 },
  };
  const entries = new Map(catalog.entries);
  entries.set(changed.id, changed);
  const newer = {
    ...catalog,
    entries,
    itemHistory: new Map([[`${original.id}@${original.revision}`, original]]),
  };
  const b = makeBuild(BARD);
  b.equipment.inventoryActions = [
    buy('dagger', 200),
    {
      action: 'buy',
      ref: { id: changed.id, revision: changed.revision },
      priceCp: 300,
      quantity: 1,
    },
  ];
  const after = computeCharacter(b, newer);
  expect(after.canFinalize).toBe(true);
  expect(copperValue(after.sheet.coins)).toBe(copperValue(withActions([]).sheet.coins) - 500);
  expect(
    after.sheet.inventory.filter((i) => i.source === 'Покупка').map((i) => i.weightLb),
  ).toEqual([1, 2]);
  b.equipment.inventoryActions.push({ action: 'merge', stack, into: 'purchase:1:0' });
  expect(computeCharacter(b, newer).canFinalize).toBe(false);
});

it('оценка трофея не пополняет кошелёк, защищённые вещи нельзя выбросить', () => {
  const data = {
    name: 'Медальон',
    weightLb: 0.25,
    estimate: 100,
    currency: 'gp' as const,
    protected: true,
    source: 'Стражник',
    description: 'Семейный герб',
  };
  const add: InventoryAction = { action: 'treasure', data, quantity: 2 };
  const before = withActions([]).sheet;
  const next = withActions([add]);
  expect(next.sheet.coins).toEqual(before.coins);
  expect(next.sheet.weight.total.total - before.weight.total.total).toBeCloseTo(0.5);
  const stack = 'treasure:0';
  const discard: InventoryAction = { action: 'discard', stack, quantity: 2 };
  expect(withActions([add, discard]).canFinalize).toBe(false);
  const edit: InventoryAction = {
    action: 'editTreasure',
    stack,
    data: { ...data, protected: false },
  };
  expect(withActions([add, edit, discard]).sheet.inventory).toEqual(before.inventory);
  expect(withActions([buy('dagger', 200), { ...edit, stack: 'purchase:0:0' }]).canFinalize).toBe(
    false,
  );
});

it('покупка с разменом выдаёт точную сдачу и не меняет остальное золото', () => {
  const before = withActions([]).sheet.coins;
  const purchase = withActions([buy('waterskin', 20)]);
  expect(purchase.canFinalize).toBe(true);
  expect(purchase.sheet.coins).toEqual({ gp: before.gp - 1, ep: 1, sp: 3, cp: 0, pp: 0 });
  expect(copperValue(purchase.sheet.coins)).toBe(copperValue(before) - 20);
});
it('среди 500 находок меняется только выбранная запись', () => {
  const actions: InventoryAction[] = Array.from({ length: 500 }, (_, index) => ({
    action: 'treasure',
    quantity: 1,
    data: {
      name: 'Камень ' + index,
      weightLb: 0.1,
      source: 'Тайник',
      currency: 'gp',
      protected: false,
      estimate: null,
      description: '',
    },
  }));
  const before = withActions([]).sheet;
  const next = withActions([...actions, { action: 'discard', stack: 'treasure:257', quantity: 1 }]);
  expect(next.sheet.inventory.length).toBe(before.inventory.length + 499);
  expect(next.sheet.inventory.find((i) => i.stackId === 'treasure:257')).toBeUndefined();
  expect(next.sheet.inventory.find((i) => i.stackId === 'treasure:258')?.name).toBe('Камень 258');
  expect(next.sheet.weight.total.total - before.weight.total.total).toBeCloseTo(49.9);
});
