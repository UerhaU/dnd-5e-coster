import type { Page } from '@playwright/test';

// Черновик персонажа через API — тем же путём, что и интерфейс (конструктора ещё нет).
// Следопыт — высший эльф, народный герой: все объекты есть и в полном, и в тестовом
// каталоге (data/fixtures). Ревизии берутся из каталога: в полном они могут быть новее.

/** Создаёт черновик запросом из окна программы — тем же путём, что и интерфейс. */
export async function createDraft(window: Page, name: string): Promise<string> {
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
