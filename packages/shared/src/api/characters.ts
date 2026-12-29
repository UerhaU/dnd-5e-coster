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

const text = (max: number) => z.string().max(max).default('');

/**
 * Описание персонажа (`character-details/v1`, часть Г3): повествовательные поля, которые
 * движку не нужны. Хранится в строке `characters` рядом со сборкой (предварительно).
 */
export const characterDetailsSchema = z.strictObject({
  schemaVersion: z.literal('character-details/v1').default('character-details/v1'),
  age: text(40),
  height: text(40),
  weight: text(40),
  artwork: z.enum(['forest', 'ranger']).optional(),
  appearance: text(4000),
  traits: text(4000),
  ideals: text(4000),
  bonds: text(4000),
  flaws: text(4000),
  backstory: text(20000),
});
export type CharacterDetails = z.infer<typeof characterDetailsSchema>;
export const emptyCharacterDetails = (): CharacterDetails => characterDetailsSchema.parse({});

/**
 * Тело `POST /api/characters` и `PATCH /api/characters/:id`: сборка целиком; описание —
 * если передано (иначе прежнее).
 */
export const characterWriteBodySchema = z.strictObject({
  expectedUpdatedAt: z.string().optional(),
  build: z.unknown(),
  details: characterDetailsSchema.optional(),
});

/** Тело `POST /api/characters/:id/preview`: без сборки — расчёт сохранённой. */
export const characterPreviewBodySchema = z
  .strictObject({ build: z.unknown().optional() })
  .optional();

/** Цвета обводки портрета (Р38, Р86): основной и второй. */
export const PORTRAIT_BORDERS = ['#263751', '#8C3528'] as const;
export type PortraitBorder = (typeof PORTRAIT_BORDERS)[number];
/** Размер портрета, обводка внутри и место персонажа (Р38). */
export const PORTRAIT_SIZE = 128;
export const PORTRAIT_FRAME = 5;

/** Тело `PUT /api/characters/:id/portrait`: итоговый PNG 128×128 в base64. */
export const portraitWriteBodySchema = z.strictObject({
  png: z.base64().max(400_000),
  border: z.enum(PORTRAIT_BORDERS),
});
export const portraitResponseSchema = z.object({
  png: z.string(),
  border: z.enum(PORTRAIT_BORDERS),
  updatedAt: z.string(),
});
export type PortraitResponse = z.infer<typeof portraitResponseSchema>;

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
  classLevels: z.array(z.object({ name: z.string(), level: z.number().int() })).optional(),
  backgroundName: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  finalizedAt: z.string().nullable(),
  /** Время изменения портрета; `null` — портрета нет (пиктограмма). */
  portraitUpdatedAt: z.string().nullable(),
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
    details: characterDetailsSchema,
  }),
});
export type CharacterResponse = z.infer<typeof characterResponseSchema>;

export const characterDeleteResponseSchema = z.object({ deleted: z.literal(true) });

/**
 * Вариант выбора для конструктора (часть Г2): шаблоны выбора движка (`any:skill`,
 * `category:martial`, `spells:class:wizard:0`) сервер раскрывает в список. Недоступный
 * вариант виден с причиной (`disabledReason`): «Уже дано предысторией».
 */
export const choiceOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
  /** Пояснение мелким текстом: уровень и школа заклинания, состав варианта снаряжения. */
  hint: z.string().optional(),
  disabledReason: z.string().optional(),
});
export type ChoiceOption = z.infer<typeof choiceOptionSchema>;

/** Ответ `POST /api/characters/:id/preview`: расчёт и варианты всех выборов листа. */
export const characterPreviewResponseSchema = characterComputedSchema.extend({
  /** `id` выбора (`sheet.choices[].id`) → варианты. */
  choiceOptions: z.record(z.string(), z.array(choiceOptionSchema)),
});
export type CharacterPreviewResponse = z.infer<typeof characterPreviewResponseSchema>;

const creatorRef = z.object({
  id: z.string(),
  revision: z.number().int(),
  name: z.string(),
  /** Коды книг (`ph14`). */
  sourceIds: z.array(z.string()),
});

/**
 * `GET /api/creator/catalog`: расы, классы, подклассы и предыстории для конструктора —
 * ссылки «ID + ревизия» и названия; только редакция 2014, не снятые, из официальных книг
 * (Р84). Числа листа сюда не входят — их считает движок (`/preview`).
 */
export const creatorCatalogResponseSchema = z.object({
  races: z.array(creatorRef.extend({ variants: z.array(creatorRef) })),
  classes: z.array(
    creatorRef.extend({
      hitDie: z.number().int(),
      /** На каком уровне выбирается подкласс и как он называется у класса. */
      subclassLevel: z.number().int(),
      subclassLabel: z.string(),
    }),
  ),
  subclasses: z.array(creatorRef.extend({ classId: z.string() })),
  backgrounds: z.array(creatorRef),
  supplies: z.array(
    creatorRef.extend({
      kind: z.string(),
      costCp: z.number().nullable(),
      quantity: z.number(),
      weightLb: z.number().nullable(),
      optionalRule: z.boolean(),
    }),
  ),
});
export type CreatorCatalogResponse = z.infer<typeof creatorCatalogResponseSchema>;
