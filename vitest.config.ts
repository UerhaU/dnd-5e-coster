import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/*/src/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
    environment: 'node',
    // Тесты с SQLite и сборкой каталога под общей нагрузкой иногда дольше 5 с.
    testTimeout: 20_000,
    // Подготовка временной базы каталога в beforeAll тоже выполняется под нагрузкой.
    hookTimeout: 20_000,
  },
});
