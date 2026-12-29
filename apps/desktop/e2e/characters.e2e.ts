import { expect, test } from '@playwright/test';
import { launchBuiltApp, type RunningApp } from './app';
import { createDraft } from './characters-api';

// Сценарий этапа 4.1: черновик создаётся через API (конструктора ещё нет), открывается
// в «Моих персонажах», лист показывает числа с разбором; второй черновик удаляется.
// Следопыт — высший эльф, народный герой: все объекты есть и в полном, и в тестовом
// каталоге (data/fixtures). Ревизии берутся из каталога: в полном они могут быть новее.

let running: RunningApp;

test.beforeAll(async () => {
  running = await launchBuiltApp();
});

test.afterAll(async () => {
  await running?.close();
});

test('мои персонажи: черновик из API открывается, лист показывает разбор чисел', async () => {
  const { window } = running;
  await expect(window.getByTestId('health-status')).toContainText('Сервер работает');

  await createDraft(window, 'Арания');
  await createDraft(window, 'Лишний черновик');

  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  await expect(window.getByRole('heading', { level: 1, name: 'Мои персонажи' })).toBeVisible();
  const list = window.getByRole('list', { name: 'Персонажи' });
  await expect(list.getByRole('listitem')).toHaveCount(2);

  // Удалить черновик — с подтверждением.
  await window.getByRole('button', { name: 'Удалить черновик Лишний черновик' }).click();
  await window.getByRole('button', { name: 'Да, удалить' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  const row = list.getByRole('link', { name: /^Арания/ });
  await expect(row).toContainText('Высший эльф, Следопыт 1, Народный герой');
  await expect(row).toContainText('Черновик');
  await row.click();

  await expect(window.getByRole('heading', { level: 1, name: 'Арания' })).toBeVisible();
  await expect(window.getByTestId('sheet-status')).toHaveText('Черновик');

  // Числа: хиты 10 + Тел 2; КД — чешуйчатый 14 + Лов (не больше 2); Лов 15 + 2 = 17.
  await expect(window.getByTestId('hit-points-value-total')).toHaveText('12');
  await expect(window.getByTestId('armor-class-value-total')).toHaveText('16');
  await expect(window.getByTestId('ability-dex-score-total')).toHaveText('17');
  await expect(window.getByTestId('save-dex-total')).toHaveText('+5');

  // Разбор: щелчок по числу показывает слагаемые.
  await window.getByTestId('armor-class-value').locator('summary').click();
  const parts = window.getByTestId('armor-class-value').locator('.breakdown__parts');
  await expect(parts).toBeVisible();
  await expect(parts).toContainText('Ловкость (не больше +2)');

  await window.getByTestId('hit-points-value').locator('summary').click();
  await expect(window.getByTestId('hit-points-value')).toContainText('Телосложение 14 (+2)');

  await expect(window.getByTestId('proficiencies')).toContainText('Инструменты сапожника');

  await window.getByRole('link', { name: '← Мои персонажи' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('инвентарь — сетка, смена облика, выбор предмета и вкладки героя', async () => {
  const { window } = running;
  const id = await createDraft(window, 'Тест облика');
  const status = await window.evaluate(async (id) => {
    const bridge = (window as unknown as { koster: { getServerUrl(): Promise<string> } }).koster;
    return (
      await fetch((await bridge.getServerUrl()) + '/api/characters/' + id + '/finalize', {
        method: 'POST',
      })
    ).status;
  }, id);
  expect(status).toBe(200);
  await window.reload();
  await window.getByRole('link', { name: /^Тест облика/ }).click();
  await window.getByRole('link', { name: 'Экипировка' }).click();
  const cells = window.locator('.pack-cell');
  await expect(cells.first()).toBeVisible();
  const [first, second] = await Promise.all([
    cells.first().boundingBox(),
    cells.nth(7).boundingBox(),
  ]);
  if (!first || !second) throw Error('Нет двух рядов инвентаря');
  expect(first.height).toBeGreaterThan(38);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  // Явно освободим руку, иначе автоподбор сам возьмёт первый купленный кинжал.
  await window.getByRole('combobox', { name: 'Основная рука', exact: true }).selectOption('');
  await window.getByRole('button', { name: 'Купить', exact: true }).click();
  const shop = window.getByRole('dialog');
  await shop.getByLabel('Поиск по справочнику').fill('Кинжал');
  await shop
    .getByRole('button', { name: /^Кинжал / })
    .first()
    .click();
  await shop.getByRole('button', { name: /Купить за/ }).click();
  await window.getByRole('button', { name: /Кинжал.*Покупка/ }).click();
  await expect(window.locator('.pack-detail h2')).toHaveText('Кинжал');
  await window.getByRole('button', { name: 'Экипировать', exact: true }).click();
  await expect(window.locator('.slot-main')).toHaveAttribute('title', 'Кинжал');
  await window.getByRole('button', { name: 'Облик' }).click();
  await window.getByRole('button', { name: 'Эльфийка' }).click();
  await window.getByRole('button', { name: 'Сохранить экипировку' }).click();
  await expect(window.locator('.sheet-identity.arania')).toBeVisible();
  await window.getByRole('link', { name: 'Заклинания', exact: true }).click();
  await expect(window.getByRole('list', { name: 'Список заклинаний' })).toBeVisible();
  await window.getByRole('link', { name: 'Экипировка' }).click();
  await expect(window.locator('.gear__slots.arania')).toBeVisible();
  await expect(window.locator('.slot-main')).toHaveAttribute('title', 'Кинжал');
});
