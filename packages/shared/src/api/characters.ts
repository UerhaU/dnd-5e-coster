import { z } from 'zod';

// Контракт API персонажей (раздел 7, этап 4.1). Сборку (`character-build/v1`) и
// результат движка (лист, ошибки) описывает и проверяет `@koster/rules`: shared от него
// не зависит, поэтому здесь эти поля — `unknown`, а сервер проверяет сборку схемой движка.

export const CHARACTER_STATUSES = ['draft', 'final'] as const;
export type CharacterStatus = (typeof CHARACTER_STATUSES)[number];

export const characterIdParamsSchema = z.strictObject({ id: z.string().min(1) });

export const characterListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type CharacterListParams = {
  page?: number;
  pageSize?: number;
};

/** Тело `POST /api/characters` и `PATCH /api/characters/:id`: сборка целиком. */
export const characterWriteBodySchema = z.strictObject({ build: z.unknown() });

/** Тело `POST /api/characters/:id/preview`: без сборки — расчёт сохранённой. */
export const characterPreviewBodySchema = z
  .strictObject({ build: z.unknown().optional() })
  .optional();

const ref = z.object({ id: z.string(), revision: z.number().int() });

/** Строка списка «Мои персонажи»: без расчёта, из копии полей сборки. */
export const characterSummarySchema = z.object({
  id: z.string(),
  status: z.enum(CHARACTER_STATUSES),
  name: z.string(),
  level: z.number().int(),
  raceName: z.string().nullable(),
  subraceName: z.string().nullable(),
  className: z.string().nullable(),
  backgroundName: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  finalizedAt: z.string().nullable(),
});
export type CharacterSummary = z.infer<typeof characterSummarySchema>;

export const characterListResponseSchema = z.object({
  items: z.array(characterSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type CharacterListResponse = z.infer<typeof characterListResponseSchema>;

/** Расчёт листа и проверка ссылок на каталог. */
export const characterComputedSchema = z.object({
  /** `EngineResult` движка: `{ sheet, issues, canFinalize }`. */
  result: z.unknown(),
  /**
   * Ручной режим (раздел 5.3): в сборке есть ссылка на ревизию, которой нет в каталоге.
   * Лист считается по текущим ревизиям, предупреждение — в `result.issues`.
   */
  manualMode: z.boolean(),
  missingRefs: z.array(ref),
  /** Русские названия объектов каталога, на которые опирается лист (`sheet.references`). */
  names: z.record(z.string(), z.string()),
  catalogVersion: z.string().nullable(),
});
export type CharacterComputed = z.infer<typeof characterComputedSchema>;

export const characterResponseSchema = characterComputedSchema.extend({
  character: characterSummarySchema.extend({
    /** Сборка `character-build/v1`. */
    build: z.unknown(),
    /** Версия каталога при последней записи. */
    catalogVersion: z.string().nullable(),
  }),
});
export type CharacterResponse = z.infer<typeof characterResponseSchema>;

export const characterDeleteResponseSchema = z.object({ deleted: z.literal(true) });
