import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchBuiltApp, type RunningApp } from './app';
import { createDraft } from './characters-api';

// Тема «Гравюра» (этап 4.1, часть Г1): шрифты Alegreya встроены и грузятся без интернета,
// иконки рисуются, лицензии видны в «О программе». С KOSTER_SNAPSHOT_DIR=<папка> сценарий
// сохраняет снимки экранов в 1366×768 и 1920×1080 для сверки с макетами Д1.

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
] as const;
const SNAPSHOT_DIR = process.env['KOSTER_SNAPSHOT_DIR'];

let running: RunningApp;

test.beforeAll(async () => {
  running = await launchBuiltApp();
});

test.afterAll(async () => {
  await running?.close();
});

async function setSize(width: number, height: number) {
  await running.app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows()[0];
      window?.unmaximize();
      window?.setContentSize(size.width, size.height);
    },
    { width, height },
  );
}

/** Снимки экрана в двух размерах, если задана папка снимков. */
async function snapshot(window: Page, name: string) {
  if (!SNAPSHOT_DIR) return;
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  for (const size of SIZES) {
    await setSize(size.width, size.height);
    await window.waitForTimeout(300);
    await window.screenshot({ path: path.join(SNAPSHOT_DIR, `${name}-${size.width}.png`) });
  }
}

test('шрифты Alegreya встроены и загружены, текст ими набран', async () => {
  const { window } = running;
  await expect(window.getByRole('heading', { name: 'Костёр' })).toBeVisible();
  await expect(window.getByTestId('health-status')).toContainText('Сервер работает');
  // Строкой: в типах сценариев нет DOM (tsconfig.node.json).
  await window.evaluate('document.fonts.ready');
  const loaded = (await window.evaluate(
    "[...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('\"', ''))",
  )) as string[];
  expect(new Set(loaded)).toEqual(new Set(['Alegreya', 'Alegreya Sans']));
  const fonts = (await window.evaluate(
    "[getComputedStyle(document.querySelector('h1')).fontFamily, getComputedStyle(document.body).fontFamily]",
  )) as string[];
  expect(fonts[0]).toMatch(/^"?Alegreya"?,/);
  expect(fonts[1]).toMatch(/^"?Alegreya Sans"?,/);
  // Иконки — встроенные SVG с контуром.
  await expect(window.locator('.main-menu svg.icon path').first()).toHaveAttribute('d', /^M/);
  await snapshot(window, '01-menu');
});

test('справочник, список и карточка — в новом стиле', async () => {
  const { window } = running;
  await window.getByRole('link', { name: 'Справочник' }).click();
  await expect(
    window.getByRole('navigation').getByRole('link', { name: /Заклинания/ }),
  ).toBeVisible();
  await snapshot(window, '02-reference-home');

  await window.getByRole('link', { name: /Заклинания/ }).click();
  await window.getByRole('searchbox', { name: 'Поиск заклинаний' }).fill('огнен');
  await expect(
    window.getByRole('list', { name: 'Результаты поиска' }).getByRole('link').first(),
  ).toBeVisible();
  await snapshot(window, '02-reference-spells');

  await window
    .getByRole('list', { name: 'Результаты поиска' })
    .getByRole('link', { name: /Огненный шар/ })
    .click();
  await expect(window.getByRole('heading', { level: 1, name: 'Огненный шар' })).toBeVisible();
  await snapshot(window, '02-reference-fireball');

  await window.getByRole('searchbox', { name: 'Поиск по всему справочнику' }).fill('щит');
  await expect(window.getByTestId('result-count')).toContainText('Найдено');
  await snapshot(window, '02-reference-search');
});

test('мои персонажи и лист для чтения', async () => {
  const { window } = running;
  await createDraft(window, 'Арания');
  await window.evaluate("location.hash = '#/characters'");
  await expect(window.getByRole('heading', { level: 1, name: 'Мои персонажи' })).toBeVisible();
  await expect(window.getByRole('list', { name: 'Персонажи' }).getByRole('listitem')).toHaveCount(
    1,
  );
  await snapshot(window, '03-characters');

  await window.getByRole('list', { name: 'Персонажи' }).locator('.character-record__link').click();
  await expect(window.getByRole('heading', { level: 1, name: 'Арания' })).toBeVisible();
  await snapshot(window, '04-sheet');
  await window.getByTestId('armor-class-value').locator('summary').click();
  await expect(window.getByTestId('armor-class-value').locator('.breakdown__parts')).toBeVisible();
  await snapshot(window, '04-sheet-breakdown');
});

test('лицензии шрифтов и иконок видны в «О программе»', async () => {
  const { window } = running;
  await window.evaluate("location.hash = '#/'");
  await window.getByRole('link', { name: 'О программе и лицензии' }).click();
  await expect(window.getByRole('heading', { level: 2, name: 'Лицензии' })).toBeVisible();
  await expect(window.getByText('SIL Open Font License 1.1', { exact: false })).toBeVisible();
  await expect(
    window.getByText('Creative Commons Attribution 3.0', { exact: false }),
  ).toBeVisible();
  await window.getByText('Все использованные иконки').click();
  await expect(window.getByTestId('icon-attribution').getByRole('listitem').first()).toBeVisible();
  await window.getByText('Текст лицензии Alegreya Sans').click();
  await expect(window.getByText('SIL OPEN FONT LICENSE Version 1.1').last()).toBeVisible();
  await snapshot(window, '05-about');

  await window.getByRole('link', { name: 'Образцы компонентов и их состояний' }).click();
  await expect(
    window.getByRole('heading', { level: 1, name: 'Компоненты и состояния' }),
  ).toBeVisible();
  await snapshot(window, '06-components');
  await window.getByRole('button', { name: 'Удалить…' }).click();
  await expect(window.getByRole('dialog', { name: 'Удалить образец?' })).toBeVisible();
  await snapshot(window, '06-components-confirm');
  await window.keyboard.press('Escape');
  await expect(window.getByRole('dialog')).toHaveCount(0);
});
