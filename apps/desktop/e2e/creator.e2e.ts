import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchBuiltApp, type RunningApp } from './app';

// Конструктор персонажа (этап 4.1, часть Г2): воин проходит все 13 шагов, черновик
// сохраняется в user.db и открывается в «Моих персонажах»; волшебник выбирает заговоры
// и заклинания; смена класса сбрасывает выборы с подтверждением; все шаги — с клавиатуры.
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

async function setAbilities(window: Page, values: Record<string, number>) {
  for (const [label, value] of Object.entries(values)) {
    await window.getByRole('spinbutton', { name: `${label}: закуп` }).fill(String(value));
    await settled(window);
  }
}

test('воин: все 13 шагов, черновик сохраняется и открывается в «Моих персонажах»', async () => {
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
  await pick(window, 'race-list', 'Человек');
  await expect(window.getByTestId('summary-str')).toHaveText('9');
  await snapshot(window, 'creator-step-02');

  await next(window, 'Выберите класс');
  await pick(window, 'class-list', 'Воин');
  await expect(window.getByTestId('class-hp')).toHaveText('9');
  await snapshot(window, 'creator-step-03');

  await next(window, 'Подкласс');
  await expect(window.getByTestId('subclass-locked')).toContainText('Откроется на 3-м уровне');
  await snapshot(window, 'creator-step-04');

  await next(window, 'Выберите предысторию');
  await pick(window, 'background-list', 'Солдат');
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
  // Сила 15 + человек 1 = 16; хиты воина 10 + Тел (14 + 1 → +2) = 12.
  await expect(window.getByTestId('summary-str')).toHaveText('16');
  await expect(window.getByTestId('summary-hp')).toHaveText('12');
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
  await expect(skills.getByText('Уже дано: Солдат')).toHaveCount(2);
  await skills.getByRole('checkbox', { name: 'Восприятие', exact: true }).check();
  await settled(window);
  await skills.getByRole('checkbox', { name: 'Выживание', exact: true }).check();
  await settled(window);
  await expect(skills).toContainText('Выбрано 2 из 2');
  await window.locator('[data-choice="race:human#languages"] select').selectOption({ index: 1 });
  await settled(window);
  await window.locator('[data-choice="background:soldier#tools.0"] input').first().check();
  await settled(window);
  await snapshot(window, 'creator-step-08');

  await next(window, 'Особенности с выбором');
  await window.getByRole('radio', { name: 'Оборона', exact: true }).check();
  await settled(window);
  await snapshot(window, 'creator-step-09');

  await next(window, 'Стартовое снаряжение');
  for (const row of [0, 1, 2, 3]) {
    await window.locator(`[data-choice="class:fighter#equipment.${row}"] input`).first().check();
    await settled(window);
  }
  // «Воинское оружие и щит» — оружие на выбор.
  await window
    .locator('[data-choice="class:fighter#equipment.1.0.0"] select')
    .first()
    .selectOption({ index: 1 });
  await settled(window);
  // Кольчуга 16 + щит 2 + «Оборона» 1 = 19.
  await expect(window.getByTestId('summary-ac')).toHaveText('19');
  await snapshot(window, 'creator-step-10');

  await next(window, 'Заклинания');
  await expect(window.getByTestId('no-spells')).toContainText('Заклинания не требуются');
  await snapshot(window, 'creator-step-11');

  await next(window, 'Портрет и описание');
  await expect(window.getByTestId('portrait-later')).toBeVisible();
  await snapshot(window, 'creator-step-12');

  await next(window, 'Проверка персонажа');
  await expect(window.getByText('Ошибок: 0')).toBeVisible();
  await snapshot(window, 'creator-step-13');
  await expect(window.getByTestId('save-state')).toHaveText('Черновик сохранён');

  // Черновик — в user.db: открывается в «Моих персонажах» и продолжает редактироваться.
  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  const list = window.getByRole('list', { name: 'Персонажи' });
  const row = list.getByRole('link', { name: /^Рэль/ });
  await expect(row).toContainText('Человек, Воин 1, Солдат');
  await expect(row).toContainText('Черновик');
  await snapshot(window, 'creator-characters');
  await window.getByRole('link', { name: 'Продолжить черновик Рэль' }).click();
  await expect(window.getByTestId('step-heading')).toHaveText('Основное');
  await expect(window.getByLabel('Имя персонажа')).toHaveValue('Рэль');
  await expect(window.getByTestId('summary-ac')).toHaveText('19');
  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  await list.getByRole('link', { name: /^Рэль/ }).click();
  await expect(window.getByRole('heading', { level: 1, name: 'Рэль' })).toBeVisible();
  await expect(window.getByTestId('armor-class-value-total')).toHaveText('19');
});

test('смена класса сбрасывает выборы; волшебник выбирает заговоры и заклинания', async () => {
  const { window } = running;
  await startCreator(window);
  await window.getByLabel('Имя персонажа').fill('Мирра');
  await next(window, 'Выберите расу');
  await pick(window, 'race-list', 'Человек');
  await next(window, 'Выберите класс');
  await pick(window, 'class-list', 'Воин');
  await window.getByRole('button', { name: /Шаг 8: Владения и языки/ }).click();
  await checkFirst(window, 'class:fighter#skills.0', 2);

  // Смена класса: подтверждение со списком сбрасываемых выборов.
  await window.getByRole('button', { name: /Шаг 3: Класс/ }).click();
  await window.getByTestId('class-list').getByRole('radio', { name: 'Волшебник' }).click();
  await expect(window.getByTestId('reset-list')).toContainText('Навыки класса');
  await snapshot(window, 'creator-class-change');
  await window.getByRole('button', { name: 'Да, сменить класс' }).click();
  await settled(window);
  await expect(
    window.getByTestId('class-list').getByRole('radio', { name: 'Волшебник' }),
  ).toBeChecked();

  await window.getByRole('button', { name: /Шаг 8: Владения и языки/ }).click();
  await expect(window.locator('[data-choice="class:fighter#skills.0"]')).toHaveCount(0);
  await expect(window.locator('[data-choice="class:wizard#skills.0"]')).toContainText(
    'Выбрано 0 из 2',
  );

  await window.getByRole('button', { name: /Шаг 7: Характеристики/ }).click();
  await setAbilities(window, { Интеллект: 15, Телосложение: 14, Ловкость: 14 });

  await window.getByRole('button', { name: /Шаг 11: Заклинания/ }).click();
  // Сл = 8 + мастерство 2 + Инт (15 + 1 → +3) = 13.
  await expect(window.getByTestId('dc-class:wizard')).toHaveText('13');
  await checkFirst(window, 'class:wizard#cantrips', 3);
  await expect(window.locator('[data-choice="class:wizard#cantrips"]')).toContainText(
    'Выбрано 3 из 3',
  );
  await checkFirst(window, 'class:wizard#spellbook', 6);
  await expect(window.locator('[data-choice="class:wizard#spellbook"]')).toContainText(
    'Выбрано 6 из 6',
  );
  // Подготовленные — только из книги: Инт +3 + уровень 1 = 4.
  const prepared = window.locator('[data-choice="class:wizard#prepared"]');
  await expect(prepared.locator('input[type=checkbox]')).toHaveCount(6);
  await checkFirst(window, 'class:wizard#prepared', 4);
  await expect(prepared).toContainText('Выбрано 4 из 4');
  await expect(window.getByRole('list', { name: 'Что исправить на этом шаге' })).toHaveCount(0);
  await snapshot(window, 'creator-wizard-spells');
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
