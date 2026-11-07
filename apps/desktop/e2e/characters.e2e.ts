import { expect, test, type Page } from '@playwright/test';
import { launchBuiltApp, type RunningApp } from './app';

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

/** Создаёт черновик запросом из окна программы — тем же путём, что и интерфейс. */
async function createDraft(window: Page, name: string): Promise<string> {
  return window.evaluate(async (characterName) => {
    const bridge = (window as unknown as { koster: { getServerUrl(): Promise<string> } }).koster;
    const base = await bridge.getServerUrl();
    const ref = async (id: string) => {
      const response = await fetch(`${base}/api/catalog/entity/${encodeURIComponent(id)}`);
      const card = (await response.json()) as { revision: { revision: number } };
      return { id, revision: card.revision.revision };
    };
    const build = {
      schemaVersion: 'character-build/v1',
      name: characterName,
      playerName: 'Игрок',
      alignment: 'Нейтрально-добрый',
      sources: null,
      optionalRules: false,
      race: await ref('race:elf'),
      subrace: await ref('race:high-elf'),
      background: await ref('background:folk-hero'),
      abilities: {
        method: 'point_buy',
        base: { str: 10, dex: 15, con: 14, int: 10, wis: 14, cha: 8 },
      },
      levels: [
        {
          level: 1,
          class: await ref('class:ranger'),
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
    const response = await fetch(`${base}/api/characters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ build }),
    });
    if (response.status !== 201) {
      throw new Error(`POST /api/characters: ${response.status} ${await response.text()}`);
    }
    const body = (await response.json()) as { character: { id: string } };
    return body.character.id;
  }, name);
}

test('мои персонажи: черновик из API открывается, лист показывает разбор чисел', async () => {
  const { window } = running;
  await expect(window.getByTestId('health-status')).toContainText('Сервер работает');

  await createDraft(window, 'Арания');
  await createDraft(window, 'Лишний черновик');

  await window.getByRole('link', { name: 'Мои персонажи' }).click();
  await expect(window.getByRole('heading', { level: 1, name: 'Мои персонажи' })).toBeVisible();
  const list = window.getByRole('list', { name: 'Персонажи' });
  await expect(list.getByRole('link')).toHaveCount(2);

  // Удалить черновик — с подтверждением.
  await window.getByRole('button', { name: 'Удалить черновик Лишний черновик' }).click();
  await window.getByRole('button', { name: 'Да, удалить' }).click();
  await expect(list.getByRole('link')).toHaveCount(1);

  const row = list.getByRole('link', { name: /Арания/ });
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
  await expect(list.getByRole('link')).toHaveCount(1);
});
