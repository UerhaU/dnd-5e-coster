import { defineConfig } from 'drizzle-kit';

// Миграции схемы user.db (раздел 5.6): хранятся в git, применяются при запуске программы.
// Новая миграция: `npm run db:generate:user -w @koster/db`.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/user/schema.ts',
  out: './drizzle/user',
});
