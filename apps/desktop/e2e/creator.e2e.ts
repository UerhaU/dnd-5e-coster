import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchBuiltApp, type RunningApp } from './app';
import { stripesPng } from './png';

// Данные — те, что есть и в полном, и в тестовом каталоге (data/fixtures, CI): горный
// дварф, воин, варвар, народный герой. Волшебника в тестовом каталоге нет — его сценарий
// там пропускается с причиной.
// Конструктор персонажа (этап 4.1, часть Г2): воин проходит все 13 шагов, черновик
// сохраняется в user.db и открывается в «Моих персонажах»; волшебник выбирает заговоры
// и заклинания; смена класса сбрасывает выборы с подтверждением; все шаги — с клавиатуры.
// Часть Г3: портрет и описание, экран проверки, «Завершить» → лист и статус «Готов»;
// черновик с ошибкой завершить нельзя, переход к шагу ошибки работает.
// С KOSTER_SNAPSHOT_DIR=<папка> сохраняет снимки шагов 1366×768 и 1920×1080.

const SNAPSHOT_DIR = process.env['KOSTER_SNAPSHOT_DIR'];
const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

let running: RunningApp;

test.beforeAll(async () => {
  running = await launchBuiltApp();
  if (process.env['KOSTER_E2E_LOG']) {
    running.window.on('response', (r) => {
      if (r.request().method() === 'PATCH' || r.status() >= 400)
        console.log('API', r.request().method(), r.status(), r.url());
    });
  }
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

async function snapshot(window: Page, name: string) {
  if (!SNAPSHOT_DIR) return;
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  for (const size of SIZES) {
    await setSize(size.width, size.height);
    await window.waitForTimeout(300);
    await window.screenshot({ path: path.join(SNAPSHOT_DIR, `${name}-${size.width}.png`) });
  }
}

/** Новый черновик из «Моих персонажей». */
async function startCreator(window: Page) {
  await window.evaluate(() => {
    (globalThis as unknown as { location: { hash: string } }).location.hash = '#/characters';
  });
  await window.getByRole('button', { name: '+ Создать персонажа' }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Основное');
}

/** Дождаться расчёта движка после правки. */
async function settled(window: Page) {
  await expect(window.locator('.creator-main[aria-busy]')).toHaveCount(0);
}

async function next(window: Page, heading: string) {
  await window.getByRole('button', { name: 'Дальше →' }).click();
  await expect(window.getByTestId('step-heading')).toHaveText(heading);
}

async function pick(window: Page, listTestId: string, name: string) {
  await window.getByTestId(listTestId).getByRole('radio', { name, exact: true }).check();
  await settled(window);
}

/** Первые `count` доступных флажков выбора. */
async function checkFirst(window: Page, choiceId: string, count: number) {
  const boxes = window.locator(
    `[data-choice="${choiceId}"] input[type=checkbox]:not(:disabled):not(:checked)`,
  );
  for (let i = 0; i < count; i += 1) {
    await boxes.first().check();
    await settled(window);
  }
}

/**
 * Остальные выборы шага — первым доступным вариантом: в полном и тестовом каталоге
 * (data/fixtures) у рас и предысторий разные списки; проверяется путь, а не варианты.
 */
async function answerRest(window: Page) {
  for (let pass = 0; pass < 3; pass += 1) {
    const blocks = window.locator('.creator-main [data-choice]');
    const count = await blocks.count();
    for (let i = 0; i < count; i += 1) {
      const block = blocks.nth(i);
      for (const select of await block.locator('select').all()) {
        if ((await select.inputValue()) === '') {
          await select.selectOption({ index: 1 });
          await settled(window);
        }
      }
      const radios = block.locator('input[type=radio]');
      const checked = block.locator('input[type=radio]:checked');
      if ((await radios.count()) > 0 && (await checked.count()) === 0) {
        await block.locator('input[type=radio]:not(:disabled)').first().check();
        await settled(window);
      }
    }
  }
}

async function setAbilities(window: Page, values: Record<string, number>) {
  for (const [label, value] of Object.entries(values)) {
    await window.getByRole('spinbutton', { name: `${label}: закуп` }).fill(String(value));
    await settled(window);
  }
}

test('воин: все 13 шагов с портретом, черновик в «Моих персонажах», «Завершить» → готов', async () => {
  const { window } = running;
  await expect(window.getByTestId('health-status')).toContainText('Сервер работает');
  await startCreator(window);
  await snapshot(window, 'creator-step-01-empty');

  await window.getByLabel('Имя персонажа').fill('Рэль');
  await window.getByLabel('Имя игрока').fill('Антон');
  await settled(window);
  await expect(window.getByTestId('creator-summary')).toContainText('Рэль');
  await snapshot(window, 'creator-step-01');

  await next(window, 'Выберите расу');
  await pick(window, 'race-list', 'Дварф');
  // Телосложение 8 + дварф 2 = 10; разновидность — горный дварф (Сила +2).
  await expect(window.getByTestId('summary-con')).toHaveText('10');
  await window.getByLabel('Разновидность').selectOption('race:mountain-dwarf');
  await settled(window);
  await expect(window.getByTestId('summary-str')).toHaveText('10');
  await snapshot(window, 'creator-step-02');

  await next(window, 'Выберите класс');
  await pick(window, 'class-list', 'Воин');
  // Хиты воина: 10 + Тел 10 (+0).
  await expect(window.getByTestId('class-hp')).toHaveText('10');
  await snapshot(window, 'creator-step-03');

  await next(window, 'Подкласс');
  await expect(window.getByTestId('subclass-locked')).toContainText('Откроется на 3-м уровне');
  await snapshot(window, 'creator-step-04');

  await next(window, 'Выберите предысторию');
  await pick(window, 'background-list', 'Народный герой');
  await snapshot(window, 'creator-step-05');

  await next(window, 'Мировоззрение');
  await window.getByRole('radio', { name: 'Законно-добрый' }).check();
  await settled(window);
  await snapshot(window, 'creator-step-06');

  await next(window, 'Характеристики');
  await setAbilities(window, {
    Сила: 15,
    Ловкость: 13,
    Телосложение: 14,
    Интеллект: 8,
    Мудрость: 12,
    Харизма: 10,
  });
  await expect(window.getByTestId('point-counter')).toHaveText('Осталось 0 из 27 очков');
  // Сила 15 + горный дварф 2 = 17; хиты воина 10 + Тел (14 + 2 → +3) = 13.
  await expect(window.getByTestId('summary-str')).toHaveText('17');
  await expect(window.getByTestId('summary-hp')).toHaveText('13');
  // Подсказка с разбором: фокус, T закрепляет, Esc закрывает.
  await window.getByTestId('summary-hp').focus();
  await window.keyboard.press('t');
  await expect(window.locator('.tooltip.is-pinned [role=tooltip]')).toContainText('Телосложение');
  await snapshot(window, 'creator-step-07-tooltip');
  await window.keyboard.press('Escape');
  await expect(window.locator('.tooltip.is-pinned')).toHaveCount(0);
  await snapshot(window, 'creator-step-07');

  await next(window, 'Владения и языки');
  const skills = window.locator('[data-choice="class:fighter#skills.0"]');
  // Навыки народного героя (Уход за животными, Выживание) недоступны с причиной.
  await expect(skills.getByText('Уже дано: Народный герой').first()).toBeVisible();
  await skills.getByRole('checkbox', { name: 'Восприятие', exact: true }).check();
  await settled(window);
  await skills.getByRole('checkbox', { name: 'Атлетика', exact: true }).check();
  await settled(window);
  await expect(skills).toContainText('Выбрано 2 из 2');
  await answerRest(window);
  await snapshot(window, 'creator-step-08');

  await next(window, 'Особенности с выбором');
  await window.getByRole('radio', { name: 'Оборона', exact: true }).check();
  await settled(window);
  await answerRest(window);
  await snapshot(window, 'creator-step-09');

  await next(window, 'Стартовое снаряжение');
  // Первые варианты строк: кольчуга; воинское оружие (на выбор) и щит; …
  await answerRest(window);
  // Кольчуга 16 + щит 2 + «Оборона» 1 = 19.
  await expect(window.getByTestId('summary-ac')).toHaveText('19');
  await snapshot(window, 'creator-step-10');

  await next(window, 'Заклинания');
  await expect(window.getByTestId('no-spells')).toContainText('Заклинания не требуются');
  await snapshot(window, 'creator-step-11');

  await next(window, 'Портрет и описание');
  const picker = window.getByTestId('portrait-picker');
  await expect(picker.locator('.portrait-placeholder')).toBeVisible();
  // Картинка 300×200 → вписана в 118×118 ближайшим соседом, обводка 5 px → PNG 128×128.
  await window.getByTestId('portrait-file').setInputFiles({
    name: 'rael.png',
    mimeType: 'image/png',
    buffer: stripesPng(300, 200),
  });
  const image = picker.getByTestId('portrait-image');
  await expect(image).toBeVisible();
  expect(
    await image.evaluate((img) => (img as unknown as { naturalWidth: number }).naturalWidth),
  ).toBe(128);
  // Второй цвет обводки (#8C3528): угловой пиксель портрета перекрашен.
  await picker.getByRole('radio', { name: 'Киноварь' }).check();
  await expect(picker.getByText('Портрет сохраняется…')).toHaveCount(0);
  await expect
    .poll(() =>
      image.evaluate((img) => {
        const doc = (globalThis as unknown as { document: { createElement(t: string): unknown } })
          .document;
        const canvas = doc.createElement('canvas') as {
          width: number;
          height: number;
          getContext(t: string): {
            drawImage(i: unknown, x: number, y: number): void;
            getImageData(x: number, y: number, w: number, h: number): { data: number[] };
          };
        };
        canvas.width = 128;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0);
        return [...context.getImageData(0, 0, 1, 1).data].join();
      }),
    )
    .toBe('140,53,40,255');
  await expect(window.getByTestId('creator-summary').getByTestId('portrait-image')).toBeVisible();
  await window.getByLabel('Внешность').fill('Коренастый, рыжая борода в косах');
  await window.getByLabel('Идеалы').fill('Слово крепче камня');
  await window.getByLabel('История').fill('Кузнец из горной заставы.');
  await expect(window.getByTestId('save-state')).toHaveText('Черновик сохранён');
  await snapshot(window, 'creator-step-12');

  await next(window, 'Проверка персонажа');
  await expect(window.getByTestId('review-verdict')).toContainText('Персонаж готов');
  await expect(window.getByTestId('review').getByText('Ошибок: 0')).toBeVisible();
  await expect(window.getByTestId('review-group-portrait')).toHaveCount(0);
  await expect(window.getByTestId('finalize')).toBeEnabled();
  await snapshot(window, 'creator-step-13');
  await expect(window.getByTestId('save-state')).toHaveText('Черновик сохранён');

  // Черновик — в user.db: открывается в «Моих персонажах» и продолжает редактироваться.
  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  const list = window.getByRole('list', { name: 'Персонажи' });
  const row = list.getByRole('link', { name: /^Рэль/ });
  await expect(row).toContainText('Горный дварф, Воин 1, Народный герой');
  await expect(row).toContainText('Черновик');
  await snapshot(window, 'creator-characters');
  await window.getByRole('link', { name: 'Продолжить черновик Рэль' }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Основное');
  await expect(window.getByLabel('Имя персонажа')).toHaveValue('Рэль');
  await expect(window.getByTestId('summary-ac')).toHaveText('19');
  await expect(window.getByLabel('Имя персонажа')).toHaveValue('Рэль');

  // «Завершить» на последнем шаге → лист готового персонажа с портретом и описанием.
  await window.getByRole('button', { name: /Шаг 13: Проверка/ }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Проверка персонажа');
  await expect(window.getByRole('button', { name: 'Дальше →' })).toHaveCount(0);
  await window.getByTestId('finalize').click();
  await expect(window.getByRole('heading', { level: 1, name: 'Рэль' })).toBeVisible();
  await expect(window.getByTestId('sheet-status')).toHaveText('Готов');
  await expect(window.getByTestId('armor-class-value-total')).toHaveText('19');
  await expect(window.getByTestId('portrait-image')).toBeVisible();
  await expect(window.getByTestId('sheet-details')).toContainText('Слово крепче камня');
  await snapshot(window, 'sheet-final');
  await window.getByRole('link', { name: 'Экипировка' }).click();
  await expect(window.getByTestId('gear-ac')).toContainText('19');
  await window.getByRole('combobox', { name: 'Щит', exact: true }).selectOption('false');
  await expect(window.getByTestId('gear-ac')).toContainText('17');
  await snapshot(window, 'gear');
  const wallet = window.getByTestId('wallet');
  const before = await wallet.innerText();
  await window.getByRole('button', { name: 'Купить', exact: true }).click();
  const shop = window.getByRole('dialog');
  await shop.getByLabel('Поиск по справочнику').fill('Кинжал');
  await shop
    .getByRole('button', { name: /^Кинжал / })
    .first()
    .click();
  await shop.getByLabel('Количество', { exact: true }).fill('2');
  await snapshot(window, 'shop');
  await shop.getByRole('button', { name: /Купить за/ }).click();
  expect(before).toContain('10 зм');
  await expect(wallet).toContainText('6 зм');
  await expect(window.getByText('Покупки · 1 · к оплате 4 зм')).toBeVisible();
  const after = await wallet.innerText();
  const primary = window.getByRole('combobox', { name: 'Основная рука', exact: true });
  const second = window.getByRole('combobox', { name: 'Вторая рука', exact: true });
  await primary.selectOption('purchase:0:0');
  await second.selectOption('purchase:0:0');
  await expect(window.getByText(/Бонусная атака ·/)).toBeVisible();
  await snapshot(window, 'dual');
  await window.getByRole('button', { name: 'Дальний бой' }).click();
  await expect(second).toHaveValue('');
  await window.getByRole('button', { name: 'Ближний бой' }).click();
  await expect(second).toHaveValue('purchase:0:0');
  await window.getByRole('button', { name: 'Сохранить экипировку' }).click();
  await expect(window.getByTestId('armor-class-value-total')).toHaveText('17');
  await window.getByRole('link', { name: 'Экипировка' }).click();
  await expect(wallet).toHaveText(after);
  await window.getByText('Покупки · 1', { exact: true }).click();
  await expect(window.getByText(/Кинжал · 2 × 2 зм = 4 зм/)).toBeVisible();
  await expect(second).toHaveValue('purchase:0:0');
  await window.getByRole('button', { name: 'Автоподбор' }).click();
  const knives = window.getByRole('button', { name: /Кинжал × 2.*Покупка/ });
  const showItem = async (button: typeof knives) => {
    await button.click();
    await window.getByRole('button', { name: 'Подробнее', exact: true }).click();
  };
  await showItem(knives);
  await shop.getByText('Описание из справочника').click();
  await expect(shop.getByText(/Кинжал · 2 зм/)).toBeVisible();
  await shop.getByRole('button', { name: 'Отделить' }).click();
  const single = window.getByRole('button', { name: /Кинжал.*Покупка/ });
  await expect(single).toHaveCount(2);
  await showItem(single.last());
  await shop.getByLabel('Название в инвентаре').fill('Лунное жало');
  await shop.getByRole('button', { name: 'Переименовать' }).click();
  const moon = window.getByRole('button', { name: /Лунное жало.*Покупка/ });
  await showItem(moon);
  await shop.getByLabel('Где хранить').selectOption({ index: 1 });
  await shop.getByRole('button', { name: 'Положить внутрь' }).click();
  await expect(moon).toContainText('Внутри');
  await showItem(moon);
  await shop.getByRole('button', { name: 'В быстрый доступ' }).click();
  const quick = window
    .getByRole('group', { name: 'Быстрый доступ' })
    .getByRole('button', { name: /Лунное жало/ });
  await quick.click();
  await shop.getByRole('button', { name: 'Выбросить', exact: true }).click();
  await shop.getByRole('button', { name: 'Да, выбросить' }).click();
  await expect(quick).toHaveCount(0);
  await window.getByRole('button', { name: 'Отменить действие' }).click();
  await expect(quick).toBeVisible();
  await snapshot(window, 'backpack');
  await window.getByRole('button', { name: 'Добавить ценность' }).click();
  await shop.getByLabel('Название ценности').fill('Лунная печать');
  await shop.getByLabel('Откуда получена').fill('Хранитель');
  await shop.getByLabel('Вес одной вещи').fill('0,5');
  await shop.getByLabel('Оценка за штуку').fill('100');
  await snapshot(window, 'treasure');
  await shop.getByRole('button', { name: 'Добавить', exact: true }).click();
  await showItem(window.getByRole('button', { name: /Лунная печать.*Хранитель/ }));
  await expect(shop.getByRole('button', { name: 'Выбросить', exact: true })).toBeDisabled();
  await shop.getByRole('button', { name: 'Закрыть', exact: true }).last().click();
  await expect(wallet).toHaveText(after);
  await window.getByRole('link', { name: /Лист персонажа/ }).click();
  await expect(shop.getByText('Выйти без сохранения?')).toBeVisible();
  await shop.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(quick).toBeVisible();
  await expect(window.getByTestId('gear-ac')).toContainText('19');
  await window.getByRole('button', { name: 'Сохранить экипировку' }).click();
  await expect(window.getByTestId('armor-class-value-total')).toHaveText('19');

  // Проект повышения не пишет в user.db до подтверждения.
  await window.getByRole('link', { name: 'Повысить уровень' }).click();
  await expect(window.getByTestId('promotion-hp')).toHaveText('13 → 22');
  await snapshot(window, 'level-up');
  await window.getByRole('link', { name: /Лист персонажа/ }).click();
  await expect(window.getByTestId('sheet-summary')).toContainText('Воин 1');
  await window.getByRole('link', { name: 'Повысить уровень' }).click();
  await window.getByRole('button', { name: 'Подтвердить повышение' }).click();
  await expect(window.getByTestId('sheet-summary')).toContainText('Воин 2');
  await expect(window.getByTestId('inventory')).toContainText('Лунное жало');
  await expect(window.getByTestId('inventory')).toContainText('Лунная печать');
  await expect(window.getByTestId('portrait-image')).toBeVisible();
  await expect(window.getByTestId('sheet-details')).toContainText('Слово крепче камня');
  await window.getByRole('link', { name: 'Повысить уровень' }).click();
  await expect(window.getByTestId('promotion-hp')).toHaveText('22 → 31');
  const promote = window.getByRole('button', { name: 'Подтвердить повышение' });
  await expect(promote).toBeDisabled();
  const champion = window.locator('option[value="subclass:fighter-champion"]');
  const full = (await window.locator('option[value="class:wizard"]').count()) > 0;
  if (full) {
    await expect(champion).toHaveCount(1);
    await window
      .getByRole('combobox')
      .filter({ has: champion })
      .selectOption('subclass:fighter-champion');
    await promote.click({ timeout: 5000 });
    await expect(window.getByTestId('sheet-summary')).toContainText('Воин 3');
    await window.getByRole('link', { name: 'Повысить уровень' }).click();
    await window.getByRole('radio', { name: 'Увеличение характеристик' }).check({ timeout: 5000 });
    const abilities = window.locator('[data-choice="class:fighter#asi-4.abilities"] select');
    await abilities.nth(0).selectOption('str', { timeout: 5000 });
    await abilities.nth(1).selectOption('str', { timeout: 5000 });
    await promote.click({ timeout: 5000 });
    await expect(window.getByTestId('sheet-summary')).toContainText('Воин 4');
    await window.getByRole('link', { name: 'Повысить уровень' }).click();
  }
  await window.getByLabel('Класс нового уровня').selectOption('class:barbarian');
  await expect(window.getByTestId('promotion-hp')).toHaveText(full ? '40 → 50' : '22 → 32');
  await promote.click({ timeout: 5000 });
  await expect(window.getByTestId('sheet-summary')).toContainText(/Воин [24] \/ Варвар 1/);

  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  const finalRow = list.getByRole('link', { name: /^Рэль/ });
  await expect(finalRow).toContainText('Готов');
  await expect(finalRow.getByTestId('portrait-image')).toBeVisible();
  await expect(window.getByRole('link', { name: 'Продолжить черновик Рэль' })).toHaveCount(0);
  await snapshot(window, 'characters-final');
});

test('черновик с ошибкой: «Завершить» недоступно, переход к шагу ошибки', async () => {
  const { window } = running;
  await startCreator(window);
  await window.getByLabel('Имя персонажа').fill('Незавершённый');
  await settled(window);
  await window.getByRole('button', { name: /Шаг 13: Проверка/ }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Проверка персонажа');
  await settled(window);
  await expect(window.getByTestId('review-verdict')).toContainText('Нельзя завершить');
  const finalize = window.getByTestId('finalize');
  await expect(finalize).toBeDisabled();
  await expect(window.getByText(/Сначала исправьте ошибки: \d+/)).toBeVisible();
  // Портрет необязателен — предупреждение, а не ошибка.
  await expect(window.getByTestId('review-group-portrait')).toHaveClass(/is-warning/);
  await expect(window.getByTestId('review-group-race')).toHaveClass(/is-error/);
  await snapshot(window, 'creator-step-13-errors');
  await window
    .getByTestId('review-group-race')
    .getByRole('button', { name: 'К шагу «Раса» →' })
    .click();
  await expect(window.getByTestId('step-heading')).toHaveText('Выберите расу');
});

test('смена класса сбрасывает выборы с подтверждением', async () => {
  const { window } = running;
  await startCreator(window);
  await window.getByLabel('Имя персонажа').fill('Мирра');
  await next(window, 'Выберите расу');
  await pick(window, 'race-list', 'Дварф');
  await next(window, 'Выберите класс');
  await pick(window, 'class-list', 'Воин');
  await window.getByRole('button', { name: /Шаг 8: Владения и языки/ }).click();
  await checkFirst(window, 'class:fighter#skills.0', 2);

  // Смена класса: подтверждение со списком сбрасываемых выборов; «Отмена» оставляет воина.
  await window.getByRole('button', { name: /Шаг 3: Класс/ }).click();
  const list = window.getByTestId('class-list');
  await list.getByRole('radio', { name: 'Варвар' }).click();
  await expect(window.getByTestId('reset-list')).toContainText('Навыки класса');
  await snapshot(window, 'creator-class-change');
  await window.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(list.getByRole('radio', { name: 'Воин' })).toBeChecked();
  await list.getByRole('radio', { name: 'Варвар' }).click();
  await window.getByRole('button', { name: 'Да, сменить класс' }).click();
  await settled(window);
  await expect(list.getByRole('radio', { name: 'Варвар' })).toBeChecked();

  await window.getByRole('button', { name: /Шаг 8: Владения и языки/ }).click();
  await expect(window.locator('[data-choice="class:fighter#skills.0"]')).toHaveCount(0);
  await expect(window.locator('[data-choice="class:barbarian#skills.0"]')).toContainText(
    'Выбрано 0 из 2',
  );
});

test('волшебник выбирает заговоры и заклинания', async () => {
  const { window } = running;
  await startCreator(window);
  await window.getByLabel('Имя персонажа').fill('Ирвин');
  await next(window, 'Выберите расу');
  await pick(window, 'race-list', 'Дварф');
  await next(window, 'Выберите класс');
  const wizard = window.getByTestId('class-list').getByRole('radio', { name: 'Волшебник' });
  test.skip(
    (await wizard.count()) === 0,
    'В тестовом каталоге (data/fixtures) нет волшебника: сценарий — на полном каталоге',
  );
  await wizard.check();
  await settled(window);

  await window.getByRole('button', { name: /Шаг 7: Характеристики/ }).click();
  await setAbilities(window, { Интеллект: 15, Телосложение: 14, Ловкость: 14 });

  await window.getByRole('button', { name: /Шаг 11: Заклинания/ }).click();
  // Сл = 8 + мастерство 2 + Инт 15 (+2) = 12.
  await expect(window.getByTestId('dc-class:wizard')).toHaveText('12');
  await checkFirst(window, 'class:wizard#cantrips', 3);
  await expect(window.locator('[data-choice="class:wizard#cantrips"]')).toContainText(
    'Выбрано 3 из 3',
  );
  await checkFirst(window, 'class:wizard#spellbook', 6);
  await expect(window.locator('[data-choice="class:wizard#spellbook"]')).toContainText(
    'Выбрано 6 из 6',
  );
  // Подготовленные — только из книги: Инт +2 + уровень 1 = 3.
  const prepared = window.locator('[data-choice="class:wizard#prepared"]');
  await expect(prepared.locator('input[type=checkbox]')).toHaveCount(6);
  await checkFirst(window, 'class:wizard#prepared', 3);
  await expect(prepared).toContainText('Выбрано 3 из 3');
  await expect(window.getByRole('list', { name: 'Что исправить на этом шаге' })).toHaveCount(0);
  await snapshot(window, 'creator-wizard-spells');
  // Проверка: на шаге «Заклинания» ошибок не осталось.
  await window.getByRole('button', { name: /Шаг 13: Проверка/ }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Проверка персонажа');
  await settled(window);
  await expect(window.getByTestId('review')).toBeVisible();
  await expect(window.getByTestId('review-group-spells')).toHaveCount(0);
});

test('клавиатура: все шаги проходятся без мыши, фокус виден', async () => {
  const { window } = running;
  await startCreator(window);
  await expect(window.getByTestId('step-heading')).toBeFocused();
  await window.keyboard.type('');
  for (let step = 2; step <= 13; step += 1) {
    // Tab до «Дальше» и Enter.
    let found = false;
    for (let i = 0; i < 120 && !found; i += 1) {
      await window.keyboard.press('Tab');
      found = (await window.locator(':focus').textContent())?.trim() === 'Дальше →';
    }
    expect(found, `шаг ${step - 1}: «Дальше» достижима клавишей Tab`).toBe(true);
    // Видимый фокус: у элемента в фокусе есть контур (3 px ультрамарин, Решения Д1).
    const outline = await window.locator(':focus').evaluate(
      (element) =>
        (
          globalThis as unknown as {
            getComputedStyle(e: unknown): { outlineStyle: string };
          }
        ).getComputedStyle(element).outlineStyle,
    );
    expect(outline).not.toBe('none');
    await window.keyboard.press('Enter');
    await expect(window.getByTestId('step-heading')).toHaveText(new RegExp('.+'));
    await expect(window.locator('.step.is-active')).toContainText(String(step).padStart(2, '0'));
  }
  await expect(window.getByTestId('step-heading')).toHaveText('Проверка персонажа');
});

test('черновик хранит порядок классов, позволяет убрать уровень и ограничен 20 уровнями', async () => {
  const { window } = running;
  await startCreator(window);
  await window.getByLabel('Имя персонажа').fill('Ларс');
  const classes = window.getByRole('button', { name: /Шаг 3: Класс/ });
  await classes.click();
  await pick(window, 'class-list', 'Воин');
  const add = window.getByRole('button', { name: 'Добавить уровень', exact: true });
  const remove = window.getByRole('button', { name: 'Убрать последний уровень' });
  await add.click();
  await window
    .getByRole('combobox', { name: 'Класс следующего уровня' })
    .selectOption('class:barbarian');
  await add.click();
  await expect(window.getByTestId('creator-summary')).toContainText('Воин 2 ур. / Варвар 1 ур.');
  await expect(window.getByTestId('save-state')).toHaveText('Черновик сохранён');
  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  await window.getByRole('link', { name: 'Продолжить черновик Ларс' }).click();
  await classes.click();
  await expect(window.getByTestId('creator-summary')).toContainText('Воин 2 ур. / Варвар 1 ур.');
  await remove.click();
  await expect(window.getByTestId('creator-summary')).toContainText('Воин 2 ур.');
  for (let n = 3; n <= 20; n++) await add.click();
  await expect(window.getByTestId('creator-summary')).toContainText('Воин 20 ур.');
  await expect(add).toHaveCount(0);
  await remove.click();
  await expect(window.getByTestId('creator-summary')).toContainText('Воин 19 ур.');
  await expect(window.getByTestId('save-state')).toHaveText('Черновик сохранён');
});
