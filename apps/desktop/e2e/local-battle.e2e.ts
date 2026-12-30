import { expect, test } from '@playwright/test';
import { launchBuiltApp } from './app';

test('локальный бой · клетка, концентрация, атака, отмена и повторная загрузка', async () => {
  const { window, close, app } = await launchBuiltApp();
  try {
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w?.unmaximize();
      w?.setContentSize(1366, 768);
    });
    const button = (name: string) => window.getByRole('button', { name, exact: true });
    const spell = (name: RegExp) => window.getByRole('button', { name });
    await window.getByRole('link', { name: 'Локальный бой' }).click();
    await button('Бросить инициативу').click();
    await button('Начать бой').click();
    const actor = window.locator('.acting h2');
    await expect(actor).toBeVisible();
    if ((await actor.innerText()) === 'Налётчик') await button('Конец хода').click();
    await expect(actor).toHaveText('Лира');
    await expect(window.getByTestId('chance')).toHaveText('65%');
    const size = await window.locator('.battle-grid').boundingBox();
    expect(size).not.toBeNull();
    expect(size?.height).toBeLessThan(500);
    expect(size?.height).toBeGreaterThan(300);
    await button('Клетка 9 5').click();
    await expect(window.getByTestId('chance')).toHaveText('42,25%');
    await spell(/Щит веры/).click();
    await button('Применить').click();
    await expect(window.locator('.acting')).toContainText('Концентрация');
    await spell(/Огненный снаряд/).click();
    await button('Атаковать').click();
    await expect(window.locator('.arena-log')).toContainText('к20');
    const log = await window.locator('.arena-log').innerText();
    await window.reload();
    await expect(window.locator('.arena-log')).toContainText('к20');
    expect(await window.locator('.arena-log').innerText()).toBe(log);
    await button('Отменить шаг').click();
    await expect(window.locator('.arena-log')).not.toContainText('к20');
    await expect(window.locator('.acting')).toContainText('Концентрация');
    await button('Новый бой').click();
    await button('Бросить инициативу').click();
    await window.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
    await button('Вернуться к бою').click();
    await expect(actor).toHaveText('Лира');
  } finally {
    await close();
  }
});
