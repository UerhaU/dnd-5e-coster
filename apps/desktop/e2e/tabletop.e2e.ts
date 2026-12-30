import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchBuiltApp } from './app';
import { createDraft } from './characters-api';

test('жетон Tabletop Simulator с героем и противниками сохраняется без перезаписи', async () => {
  const { window, app, folder, close } = await launchBuiltApp();
  try {
    await expect(window.getByTestId('health-status')).toContainText('Сервер работает');
    const id = await createDraft(window, 'Арания');
    await createDraft(window, 'Черновик');
    const status = await window.evaluate(async (id) => {
      const bridge = (window as unknown as { koster: { getServerUrl(): Promise<string> } }).koster;
      return (
        await fetch((await bridge.getServerUrl()) + '/api/characters/' + id + '/finalize', {
          method: 'POST',
        })
      ).status;
    }, id);
    expect(status).toBe(200);
    const file = path.join(folder, 'Koster.json');
    await app.evaluate(({ dialog }, dest) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: dest });
    }, file);
    await window.getByRole('link', { name: 'Локальный бой' }).click();
    await window.getByText('Как устроена тренировка').click();
    await window.getByRole('link', { name: /экспериментальный экспорт/ }).click();
    await window.getByRole('checkbox', { name: /Лира/ }).uncheck();
    const save = window.getByRole('button', { name: 'Сохранить жетон' });
    await expect(save).toBeDisabled();
    await window.getByRole('checkbox', { name: /Арания/ }).check();
    await expect(window.getByRole('checkbox', { name: /Черновик/ })).toHaveCount(0);
    await window.getByRole('button', { name: 'Добавить противника' }).click();
    await window.getByLabel('Имя противника 2').fill('Часовой');
    await save.click();
    await expect(window.getByRole('status')).toContainText('Жетон сохранён');
    const raw = fs.readFileSync(file, 'utf8');
    const obj = JSON.parse(raw).ObjectStates[0];
    expect(obj.LuaScript).toContain('function kosterClick');
    expect(obj.LuaScript).not.toContain('Арания');
    expect(JSON.parse(obj.LuaScriptState).units).toMatchObject([
      { name: 'Арания', max: 12, ac: 16 },
      { name: 'Налётчик' },
      { name: 'Часовой' },
    ]);
    await window.getByLabel('Имя противника 2').fill('Другой');
    await save.click();
    await expect(window.getByRole('alert')).toContainText('Не удалось сохранить');
    expect(fs.readFileSync(file, 'utf8')).toBe(raw);
  } finally {
    await close();
  }
});
