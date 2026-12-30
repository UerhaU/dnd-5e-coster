import { sql } from 'drizzle-orm';
import { blob, check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Схема user.db (раздел 5.3): данные пользователя. Меняется только миграциями
// (drizzle/user), перед миграцией делается бэкап (раздел 5.6).
// Этап 4.1 — библиотека персонажей; остальные таблицы раздела 5.3 добавят их этапы.

/**
 * Персонаж или черновик. Хранится только сборка `character-build/v1` (Р85): ввод игрока
 * и ссылки «ID + ревизия» на каталог; лист всегда пересчитывается движком.
 * Имя, уровень, раса, класс, предыстория — копия из сборки для списка (без расчёта).
 */
export const characters = sqliteTable(
  'characters',
  {
    /** UUID. */
    id: text('id').primaryKey(),
    status: text('status', { enum: ['draft', 'final'] }).notNull(),
    /** `schemaVersion` сборки: `character-build/v1`. */
    buildVersion: text('build_version').notNull(),
    buildJson: text('build_json').notNull(),
    name: text('name').notNull(),
    level: integer('level').notNull(),
    raceId: text('race_id'),
    subraceId: text('subrace_id'),
    classId: text('class_id'),
    backgroundId: text('background_id'),
    /** Версия каталога при последней записи (`catalog_info.catalog_version`). */
    catalogVersion: text('catalog_version'),
    /** Время — ISO 8601 UTC. */
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    finalizedAt: text('finalized_at'),
    /**
     * Описание персонажа (`character-details/v1`): возраст, рост, вес, внешность, черты, идеалы,
     * привязанности, слабости, история. Движку не нужно, поэтому не в сборке (Г3, предварительно).
     */
    detailsJson: text('details_json').notNull().default('{}'),
  },
  (t) => [
    check('characters_status_check', sql`${t.status} in ('draft', 'final')`),
    index('characters_updated_idx').on(t.updatedAt),
  ],
);

export type CharacterRow = typeof characters.$inferSelect;
export type NewCharacterRow = typeof characters.$inferInsert;

/**
 * Простой портрет (Р38): итоговый PNG 128×128 с обводкой 5 px внутри. Один на персонажа;
 * удаляется вместе с ним. Исходник и раскладку снаряжения добавит редактор (этап 4.4).
 */
export const portraits = sqliteTable(
  'portraits',
  {
    characterId: text('character_id')
      .primaryKey()
      .references(() => characters.id, { onDelete: 'cascade' }),
    png: blob('png', { mode: 'buffer' }).notNull(),
    /** Цвет обводки (Р86): `#263751` или `#8C3528`. */
    border: text('border').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [check('portraits_border_check', sql`${t.border} in ('#263751', '#8C3528')`)],
);

export type PortraitRow = typeof portraits.$inferSelect;

/** Последние шаги локальной тренировки. Ревизия растёт и при отмене. */
export const battleSteps = sqliteTable('battle_steps', {
  revision: integer('revision').primaryKey(),
  requestId: text('request_id').notNull().unique(),
  command: text('command').notNull(),
  state: text('state').notNull(),
  undo: integer('undo'),
});
