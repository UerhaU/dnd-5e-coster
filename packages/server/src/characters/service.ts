import {
  portraitTimes,
  readCatalogInfo,
  type CatalogConnection,
  type CharacterRow,
  type UserDbConnection,
} from '@koster/db';
import {
  characterBuildSchema,
  computeCharacter,
  type CatalogRef,
  type CharacterBuild,
  type EngineResult,
} from '@koster/rules';
import {
  characterDetailsSchema,
  emptyCharacterDetails,
  type CharacterComputed,
  type CharacterDetails,
  type CharacterResponse,
  type CharacterSummary,
} from '@koster/shared';
import { z } from 'zod';
import { HttpError } from '../errors';
import { catalogSnapshot, revisionExists } from './snapshot';

// Логика API персонажей: проверка сборки, ссылок на каталог и расчёт тем же движком,
// что и в интерфейсе (раздел 7). В базе — только сборка (Р85), лист пересчитывается.

/** Ответ расчёта с типом результата движка. */
export type Computed = Omit<CharacterComputed, 'result'> & { result: EngineResult };

export interface CharacterDeps {
  catalog: CatalogConnection;
  users: UserDbConnection;
  now: () => Date;
  newId: () => string;
}

/** Сборка из тела запроса: схема `character-build/v1`, иначе 400 со списком полей. */
export function parseBuild(raw: unknown): CharacterBuild {
  const result = characterBuildSchema.safeParse(raw);
  if (!result.success) {
    throw new HttpError('bad_request', 'Сборка персонажа не прошла схему', {
      build: z.flattenError(result.error),
    });
  }
  return result.data;
}

/** Ссылки «ID + ревизия», которые хранит сборка. */
export function buildRefs(build: CharacterBuild): CatalogRef[] {
  const refs: (CatalogRef | null)[] = [build.race, build.subrace, build.background];
  for (const level of build.levels) refs.push(level.class, level.subclass);
  for (const a of build.equipment.inventoryActions ?? []) if (a.action === 'buy') refs.push(a.ref);
  return refs.filter((r): r is CatalogRef => r !== null);
}

function missingRefs(catalog: CatalogConnection, build: CharacterBuild): CatalogRef[] {
  return buildRefs(build).filter((ref) => !revisionExists(catalog, ref.id, ref.revision));
}

const versions = new WeakMap<CatalogConnection, string | null>();

function catalogVersion(catalog: CatalogConnection): string | null {
  if (!versions.has(catalog)) {
    versions.set(catalog, readCatalogInfo(catalog)['catalog_version'] ?? null);
  }
  return versions.get(catalog) ?? null;
}

/**
 * Расчёт листа. Ссылка на ревизию, которой нет в каталоге, — ручной режим
 * (раздел 5.3): лист по текущим ревизиям, предупреждение, финализировать нельзя.
 */
export function computeBuild(
  catalog: CatalogConnection,
  build: CharacterBuild,
  extra: { hasPortrait: boolean } | null = null,
): Computed {
  const snapshot = catalogSnapshot(catalog);
  const result: EngineResult = computeCharacter(build, snapshot);
  if (extra) result.issues.push(...portraitIssues(extra.hasPortrait));
  const missing = missingRefs(catalog, build);
  if (missing.length > 0) {
    result.issues.push({
      code: 'manual_mode',
      severity: 'warning',
      message:
        'Ручной режим: в каталоге нет ревизий ' +
        missing.map((r) => `${r.id} (ревизия ${r.revision})`).join(', ') +
        '. Лист посчитан по текущим ревизиям — проверьте числа вручную',
    });
    result.canFinalize = false;
  }
  return {
    result,
    manualMode: missing.length > 0,
    missingRefs: missing,
    names: Object.fromEntries(
      result.sheet.references.flatMap((r) => {
        const entry = snapshot.entries.get(r.id);
        return entry ? [[r.id, entry.nameRu]] : [];
      }),
    ),
    catalogVersion: catalogVersion(catalog),
  };
}

/**
 * Предупреждения вне движка (часть Г3): портрет необязателен (Р38), без него — пиктограмма.
 * `path` — шаг «Портрет и описание» конструктора.
 */
export function portraitIssues(hasPortrait: boolean): EngineResult['issues'] {
  return hasPortrait
    ? []
    : [
        {
          code: 'portrait_missing',
          severity: 'warning',
          message:
            'Портрет не загружен — в списке и листе будет пиктограмма. Можно оставить на потом',
          path: 'portrait',
        },
      ];
}

/** Описание из строки; повреждённое или пустое — пустые поля. */
export function storedDetails(row: CharacterRow): CharacterDetails {
  try {
    const parsed = characterDetailsSchema.safeParse(JSON.parse(row.detailsJson));
    return parsed.success ? parsed.data : emptyCharacterDetails();
  } catch {
    return emptyCharacterDetails();
  }
}

/** Запись: каждая ссылка сборки должна существовать в каталоге (раздел 5.3). */
export function assertRefsExist(catalog: CatalogConnection, build: CharacterBuild): void {
  const missing = missingRefs(catalog, build);
  if (missing.length > 0) {
    throw new HttpError(
      'bad_request',
      'В каталоге нет ревизий: ' + missing.map((r) => `${r.id} (${r.revision})`).join(', '),
      { missingRefs: missing },
    );
  }
}

/** Поля строки, которые копируются из сборки для списка. */
export function rowFieldsOf(build: CharacterBuild) {
  return {
    buildVersion: build.schemaVersion,
    buildJson: JSON.stringify(build),
    name: build.name,
    level: Math.max(1, build.levels.length),
    raceId: build.race?.id ?? null,
    subraceId: build.subrace?.id ?? null,
    classId: build.levels[0]?.class.id ?? null,
    backgroundId: build.background?.id ?? null,
  };
}

/** Сохранённая сборка; повреждённая — 500 с понятным текстом. */
export function storedBuild(row: CharacterRow): CharacterBuild {
  const result = characterBuildSchema.safeParse(JSON.parse(row.buildJson));
  if (!result.success) {
    throw new HttpError('internal', `Сборка персонажа ${row.id} повреждена или из новой версии`);
  }
  return result.data;
}

export function summaryOf(
  catalog: CatalogConnection,
  row: CharacterRow,
  portraitUpdatedAt: string | null,
): CharacterSummary {
  const { entries } = catalogSnapshot(catalog);
  const counts = new Map<string, number>();
  if (row.level > 1)
    for (const level of storedBuild(row).levels)
      counts.set(level.class.id, (counts.get(level.class.id) ?? 0) + 1);
  const name = (id: string | null) => (id === null ? null : (entries.get(id)?.nameRu ?? id));
  return {
    id: row.id,
    status: row.status,
    name: row.name,
    level: row.level,
    raceName: name(row.raceId),
    subraceName: name(row.subraceId),
    className: name(row.classId),
    ...(counts.size > 1
      ? { classLevels: [...counts].map(([id, level]) => ({ name: name(id) ?? id, level })) }
      : {}),
    backgroundName: name(row.backgroundId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finalizedAt: row.finalizedAt,
    portraitUpdatedAt,
  };
}

/** Время изменения портрета персонажа или `null`. */
export function portraitTimeOf(users: UserDbConnection, id: string): string | null {
  return portraitTimes(users, [id]).get(id) ?? null;
}

export function responseOf(
  catalog: CatalogConnection,
  users: UserDbConnection,
  row: CharacterRow,
): CharacterResponse {
  const build = storedBuild(row);
  const portraitAt = portraitTimeOf(users, row.id);
  return {
    character: {
      ...summaryOf(catalog, row, portraitAt),
      build,
      catalogVersion: row.catalogVersion,
      details: storedDetails(row),
    },
    ...computeBuild(catalog, build, { hasPortrait: portraitAt !== null }),
  };
}

export { catalogVersion };
