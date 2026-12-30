import type { z } from 'zod';
import { battleResponseSchema, type BattleRequest, type BattleResponse } from './battle.ts';
import { healthResponseSchema, type HealthResponse } from '../health.ts';
import {
  catalogSearchResponseSchema,
  categoriesResponseSchema,
  entityResponseSchema,
  itemFacetsResponseSchema,
  itemListResponseSchema,
  raceFacetsResponseSchema,
  raceListResponseSchema,
  referenceFacetsResponseSchema,
  referenceListResponseSchema,
  spellFacetsResponseSchema,
  spellListResponseSchema,
  type CatalogSearchParams,
  type CatalogSearchResponse,
  type CategoriesResponse,
  type EntityResponse,
  type ItemFacetsResponse,
  type ItemListParams,
  type ItemListResponse,
  type RaceFacetsResponse,
  type RaceListParams,
  type RaceListResponse,
  type ReferenceFacetsResponse,
  type ReferenceListCategory,
  type ReferenceListParams,
  type ReferenceListResponse,
  type SpellFacetsResponse,
  type SpellListParams,
  type SpellListResponse,
} from './catalog.ts';
import {
  characterDeleteResponseSchema,
  characterListResponseSchema,
  characterPreviewResponseSchema,
  characterResponseSchema,
  creatorCatalogResponseSchema,
  portraitResponseSchema,
  type CharacterDetails,
  type CharacterPreviewResponse,
  type PortraitBorder,
  type PortraitResponse,
  type CreatorCatalogResponse,
  type CharacterListParams,
  type CharacterListResponse,
  type CharacterResponse,
} from './characters.ts';
import { apiErrorSchema, type ApiErrorCode } from './errors.ts';

// Общий клиент API (раздел 8.4): интерфейс обращается к серверу только через него.
// Каждый ответ проверяется той же схемой, что и на сервере.

// Без свойств в параметрах конструктора: Node запускает .ts без tsx (Р48).
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | 'network';

  constructor(status: number, code: ApiErrorCode | 'network', message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiClient {
  battle(): Promise<BattleResponse>;
  play(request: BattleRequest): Promise<BattleResponse>;
  health(): Promise<HealthResponse>;
  categories(): Promise<CategoriesResponse>;
  spells(params: SpellListParams): Promise<SpellListResponse>;
  spellFacets(): Promise<SpellFacetsResponse>;
  items(params: ItemListParams): Promise<ItemListResponse>;
  itemFacets(): Promise<ItemFacetsResponse>;
  races(params: RaceListParams): Promise<RaceListResponse>;
  raceFacets(): Promise<RaceFacetsResponse>;
  /** Навыки, языки, состояния, предыстории, черты — один вид списка. */
  reference(
    category: ReferenceListCategory,
    params: ReferenceListParams,
  ): Promise<ReferenceListResponse>;
  referenceFacets(category: ReferenceListCategory): Promise<ReferenceFacetsResponse>;
  /** Поиск по всему каталогу (Р54). */
  search(params: CatalogSearchParams): Promise<CatalogSearchResponse>;
  /** Карточка объекта любой категории. */
  entity(id: string, revision?: number): Promise<EntityResponse>;
  /** «Мои персонажи» (этап 4.1). */
  characters(params: CharacterListParams): Promise<CharacterListResponse>;
  character(id: string): Promise<CharacterResponse>;
  /** Новый черновик; `build` — сборка `character-build/v1`. */
  createCharacter(build: unknown): Promise<CharacterResponse>;
  /** Сборка целиком; `details` — описание (без него — прежнее). */
  updateCharacter(
    id: string,
    build: unknown,
    details?: CharacterDetails,
    expectedUpdatedAt?: string,
  ): Promise<CharacterResponse>;
  deleteCharacter(id: string): Promise<void>;
  /** Расчёт листа без сохранения: без `build` — сохранённой сборки. */
  previewCharacter(id: string, build?: unknown): Promise<CharacterPreviewResponse>;
  levelUpCharacter(id: string, build: unknown): Promise<CharacterResponse>;
  finalizeCharacter(id: string): Promise<CharacterResponse>;
  /** Портрет (Р38): `null` — портрета нет. */
  portrait(id: string): Promise<PortraitResponse | null>;
  /** Записать итоговый PNG 128×128 (base64). */
  savePortrait(id: string, png: string, border: PortraitBorder): Promise<PortraitResponse>;
  deletePortrait(id: string): Promise<void>;
  /** Расы, классы, подклассы и предыстории для конструктора (часть Г2). */
  creatorCatalog(): Promise<CreatorCatalogResponse>;
}

/** Строка запроса без пустых значений: `{ q: '', level: 3 }` → `?level=3`. */
export function toQueryString(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function createApiClient(
  getBaseUrl: () => Promise<string>,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): ApiClient {
  async function send<T extends z.ZodType>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    schema: T,
    body?: unknown,
  ): Promise<z.infer<T>> {
    const baseUrl = await getBaseUrl();
    let response: Response;
    try {
      const url = `${baseUrl}${path}`;
      response =
        method === 'GET'
          ? await fetchImpl(url)
          : await fetchImpl(
              url,
              body === undefined
                ? { method }
                : {
                    method,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                  },
            );
    } catch (error) {
      throw new ApiError(0, 'network', `Сервер не отвечает: ${String(error)}`);
    }
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(data);
      throw parsed.success
        ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message)
        : new ApiError(response.status, 'internal', `Сервер ответил кодом ${response.status}`);
    }
    return schema.parse(data);
  }

  const get = <T extends z.ZodType>(path: string, schema: T) => send('GET', path, schema);
  const characterPath = (id: string) => `/api/characters/${encodeURIComponent(id)}`;

  return {
    health: () => get('/api/health', healthResponseSchema),
    battle: () => get('/api/battle', battleResponseSchema),
    play: (request) => send('POST', '/api/battle', battleResponseSchema, request),
    categories: () => get('/api/catalog/categories', categoriesResponseSchema),
    spells: (params) => get(`/api/catalog/spell${toQueryString(params)}`, spellListResponseSchema),
    spellFacets: () => get('/api/catalog/spell/facets', spellFacetsResponseSchema),
    items: (params) => get(`/api/catalog/item${toQueryString(params)}`, itemListResponseSchema),
    itemFacets: () => get('/api/catalog/item/facets', itemFacetsResponseSchema),
    races: (params) => get(`/api/catalog/race${toQueryString(params)}`, raceListResponseSchema),
    raceFacets: () => get('/api/catalog/race/facets', raceFacetsResponseSchema),
    reference: (category, params) =>
      get(`/api/catalog/${category}${toQueryString(params)}`, referenceListResponseSchema),
    referenceFacets: (category) =>
      get(`/api/catalog/${category}/facets`, referenceFacetsResponseSchema),
    search: (params) =>
      get(`/api/catalog/search${toQueryString(params)}`, catalogSearchResponseSchema),
    entity: (id, revision) =>
      get(
        revision === undefined
          ? `/api/catalog/entity/${encodeURIComponent(id)}`
          : `/api/catalog/entity/${encodeURIComponent(id)}/revisions/${revision}`,
        entityResponseSchema,
      ),
    characters: (params) =>
      get(`/api/characters${toQueryString(params)}`, characterListResponseSchema),
    character: (id) => get(characterPath(id), characterResponseSchema),
    createCharacter: (build) => send('POST', '/api/characters', characterResponseSchema, { build }),
    updateCharacter: (id, build, details, expectedUpdatedAt) =>
      send('PATCH', characterPath(id), characterResponseSchema, {
        build,
        details,
        expectedUpdatedAt,
      }),
    deleteCharacter: async (id) => {
      await send('DELETE', characterPath(id), characterDeleteResponseSchema);
    },
    previewCharacter: (id, build) =>
      send(
        'POST',
        `${characterPath(id)}/preview`,
        characterPreviewResponseSchema,
        build === undefined ? undefined : { build },
      ),
    levelUpCharacter: (id, build) =>
      send('POST', `${characterPath(id)}/level-up`, characterResponseSchema, { build }),
    finalizeCharacter: (id) =>
      send('POST', `${characterPath(id)}/finalize`, characterResponseSchema),
    portrait: async (id) => {
      try {
        return await get(`${characterPath(id)}/portrait`, portraitResponseSchema);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    savePortrait: (id, png, border) =>
      send('PUT', `${characterPath(id)}/portrait`, portraitResponseSchema, { png, border }),
    deletePortrait: async (id) => {
      await send('DELETE', `${characterPath(id)}/portrait`, characterDeleteResponseSchema);
    },
    creatorCatalog: () => get('/api/creator/catalog', creatorCatalogResponseSchema),
  };
}
