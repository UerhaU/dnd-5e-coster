import { openArticleCache } from '../dndsu/article-cache.ts';
import { openSpellCache } from '../dndsu/spell-cache.ts';
import type { ImportIssue } from '../report/issues.ts';
import { loadReviewedItems } from '../reviewed/reviewed-items.ts';
import { loadReviewedRaces } from '../reviewed/reviewed-races.ts';
import { loadReviewedSpells } from '../reviewed/reviewed-spells.ts';
import { loadReviewedEffects } from '../reviewed/reviewed-effects.ts';
import { DEFAULT_PATHS } from '../paths.ts';
import { attachEffects, type EffectsStats } from './attach-effects.ts';
import {
  collectReference,
  loadReferenceNames,
  loadRemovedIds,
  type ReferenceCollectStats,
} from '../character/collect-reference.ts';
import {
  backgroundLookup,
  loadEquipmentPhrases,
  collectBackgrounds,
  type BackgroundCollectStats,
} from '../character/collect-backgrounds.ts';
import { openCharacterCache } from '../character/character-cache.ts';
import {
  classLookup,
  collectClasses,
  loadSubclassNames,
  subclassSpellListNames,
  type ClassCollectStats,
} from '../character/collect-classes.ts';
import {
  collectFeats,
  featLookup,
  linkBackgroundFeats,
  type FeatCollectStats,
} from '../character/collect-feats.ts';
import { collectItems, type ItemCollectStats } from './collect-items.ts';
import { collectRaces, type RaceCollectStats } from './collect-races.ts';
import { collectSpells, type CollectStats } from './collect-spells.ts';
import { linkSpellClasses, type SpellClassLinkStats } from './link-spell-classes.ts';
import { linkSpellMaterials, type MaterialLinkStats } from './link-spell-materials.ts';
import { readLedger, writeLedger } from './ledger.ts';
import { writeCatalog, type WriteStats } from './write-catalog.ts';

/** Версия импортёра: пишется в каждую новую ревизию. На ревизии не влияет. */
export const IMPORTER_VERSION = 'catalog-importer/2';

export interface BuildOptions {
  /** Кэш заклинаний DnD.su: index.json и pages/. */
  cacheDir: string;
  reviewedDir: string;
  /** Кэш статей «Инвентарь» (снаряжение); `null` — каталог без снаряжения. */
  itemCacheDir: string | null;
  reviewedItemsDir: string;
  /** Кэш страниц рас; `null` — каталог без рас. */
  raceCacheDir: string | null;
  reviewedRacesDir: string;
  /** Кэш страниц этапа 3 (reference/, backgrounds/, feats/); `null` — без них. */
  characterCacheDir: string | null;
  reviewedCharacterDir: string;
  /** Механика данными (Р77); по умолчанию — data/reviewed/effects. */
  reviewedEffectsDir?: string;
  outFile: string;
  /** Прошлая сборка; `null` — с нуля, без переноса ревизий. */
  previousFile: string | null;
  /**
   * Папка журнала ревизий в git (Р51): читается перед сборкой и перезаписывается
   * после. `null` — журнал не трогать (тестовый каталог).
   */
  ledgerDir: string | null;
  /** `full` — кэш сайта; `fixtures` — тестовые страницы. Пишется в catalog_info. */
  sourceKind: 'full' | 'fixtures';
  now: Date;
}

export interface BuildResult {
  collect: CollectStats;
  items: ItemCollectStats | null;
  races: RaceCollectStats | null;
  reference: ReferenceCollectStats | null;
  backgrounds: BackgroundCollectStats | null;
  feats: FeatCollectStats | null;
  classes: ClassCollectStats | null;
  /** Механика черт и особенностей данными (без классов и черт в сборке — `null`). */
  effects: EffectsStats | null;
  /** Связи материальных компонентов (без снаряжения в сборке — `null`). */
  materials: MaterialLinkStats | null;
  /** Связи заклинаний с классами и подклассами (без классов в сборке — `null`). */
  spellClasses: SpellClassLinkStats | null;
  write: WriteStats;
  issues: ImportIssue[];
}

/** Полная цепочка раздела 6: кэш → … → catalog.db. Заклинания, снаряжение, расы. */
export function buildCatalog(options: BuildOptions): BuildResult {
  const issues: ImportIssue[] = [];
  const cache = openSpellCache(options.cacheDir);
  const reviewed = loadReviewedSpells(options.reviewedDir);
  const spells = collectSpells(cache, reviewed, issues);
  const reviewedItems = loadReviewedItems(options.reviewedItemsDir);
  const items = options.itemCacheDir
    ? collectItems(openArticleCache(options.itemCacheDir), reviewedItems, issues, {
        knownSources: spells.entities.flatMap((entity) =>
          entity.sources.map(({ source }) => source),
        ),
        reportUnusedReviewed: options.sourceKind === 'full',
      })
    : null;
  const materials = items
    ? linkSpellMaterials(
        spells.entities.filter(
          (entity): entity is Extract<typeof entity, { category: 'spell' }> =>
            entity.category === 'spell',
        ),
        items.entities.filter(
          (entity): entity is Extract<typeof entity, { category: 'item' }> =>
            entity.category === 'item',
        ),
        reviewedItems,
        issues,
        { full: options.sourceKind === 'full' },
      )
    : null;
  const knownSources = [...spells.entities, ...(items?.entities ?? [])].flatMap((entity) =>
    entity.sources.map(({ source }) => source),
  );
  const races = options.raceCacheDir
    ? collectRaces(
        openArticleCache(options.raceCacheDir),
        loadReviewedRaces(options.reviewedRacesDir),
        issues,
        {
          knownSources,
          reportUnusedReviewed: options.sourceKind === 'full',
        },
      )
    : null;
  const characterCache = options.characterCacheDir
    ? openCharacterCache(options.characterCacheDir)
    : null;
  const reference = characterCache
    ? collectReference(
        characterCache.reference,
        loadReferenceNames(options.reviewedCharacterDir),
        issues,
        { knownSources },
      )
    : null;
  const backgrounds =
    characterCache && reference
      ? collectBackgrounds(
          characterCache.backgrounds,
          backgroundLookup(
            [...(items?.entities ?? []), ...reference.entities],
            loadEquipmentPhrases(options.reviewedCharacterDir),
          ),
          loadReferenceNames(options.reviewedCharacterDir).backgrounds,
          issues,
          { knownSources },
        )
      : null;
  const feats =
    characterCache && backgrounds
      ? collectFeats(
          characterCache.feats,
          featLookup([...spells.entities, ...(races?.entities ?? []), ...backgrounds.entities]),
          loadReferenceNames(options.reviewedCharacterDir).feats,
          issues,
          { knownSources },
        )
      : null;
  const subclassNames = characterCache ? loadSubclassNames(options.reviewedCharacterDir) : null;
  const classes =
    characterCache && subclassNames
      ? collectClasses(
          characterCache.classes,
          classLookup([...spells.entities, ...(items?.entities ?? [])]),
          subclassNames,
          issues,
          { knownSources, reportUnusedNames: options.sourceKind === 'full' },
        )
      : null;
  const spellClasses =
    classes && subclassNames
      ? linkSpellClasses(
          spells.entities.filter(
            (entity): entity is Extract<typeof entity, { category: 'spell' }> =>
              entity.category === 'spell',
          ),
          new Set(
            classes.entities.filter((entity) => entity.category === 'class').map(({ id }) => id),
          ),
          classes.entities.filter(
            (entity): entity is Extract<typeof entity, { category: 'subclass' }> =>
              entity.category === 'subclass',
          ),
          subclassSpellListNames(subclassNames),
          issues,
          { full: options.sourceKind === 'full' },
        )
      : null;
  if (backgrounds && feats) {
    linkBackgroundFeats(backgrounds.entities, backgrounds.featPages, feats.entities);
  }
  const entities = [
    ...spells.entities,
    ...(items?.entities ?? []),
    ...(materials?.components ?? []),
    ...(races?.entities ?? []),
    ...(reference?.entities ?? []),
    ...(backgrounds?.entities ?? []),
    ...(feats?.entities ?? []),
    ...(classes?.entities ?? []),
  ];
  const effects =
    feats || classes
      ? attachEffects(
          entities,
          loadReviewedEffects(options.reviewedEffectsDir ?? DEFAULT_PATHS.reviewedEffects),
          issues,
          { full: options.sourceKind === 'full' },
        )
      : null;
  const ledger = options.ledgerDir ? readLedger(options.ledgerDir) : null;

  const written = writeCatalog(
    {
      entities,
      outFile: options.outFile,
      previousFile: options.previousFile,
      ledger,
      importerVersion: IMPORTER_VERSION,
      builtAt: options.now.toISOString(),
      sourceInfo: {
        source_site: new URL(cache.list.cards[0]?.url ?? 'https://5e14.dnd.su').origin,
        source_checked_on: cache.list.checkedOn,
        source_kind: options.sourceKind,
      },
      removedIds: loadRemovedIds(options.reviewedCharacterDir),
    },
    issues,
  );
  if (options.ledgerDir) {
    writeLedger(options.ledgerDir, written.ledger);
  }
  return {
    collect: spells.stats,
    items: items?.stats ?? null,
    races: races?.stats ?? null,
    reference: reference?.stats ?? null,
    backgrounds: backgrounds?.stats ?? null,
    feats: feats?.stats ?? null,
    classes: classes?.stats ?? null,
    effects,
    materials: materials?.stats ?? null,
    spellClasses,
    write: written.stats,
    issues,
  };
}
