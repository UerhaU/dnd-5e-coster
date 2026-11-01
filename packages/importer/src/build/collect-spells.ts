import {
  SPELL_RULES_SCHEMA_VERSION,
  spellDataSchema,
  spellRulesSchema,
  textBlocksToPlain,
  type SpellData,
  type SpellRules,
  type SpellScaling,
} from '@koster/shared';
import { z } from 'zod';
import type { SpellCache } from '../dndsu/spell-cache.ts';
import type { ImportIssue } from '../report/issues.ts';
import {
  applyReviewed,
  type ReviewedSpell,
  type ReviewedSpellSet,
} from '../reviewed/reviewed-spells.ts';
import { SpellNormalizer } from '../spells/normalize-spell.ts';
import { PageParseError, parseSpellPage } from '../spells/parse-page.ts';
import { parseSpellScaling, type ScalingParseResult } from '../spells/parse-scaling.ts';
import { compareScalingWithEffects, hasGrowthText } from '../spells/scaling-check.ts';
import type { CatalogEntity } from './catalog-entity.ts';

// Шаги parse → normalize → review → validate для заклинаний.

export interface CollectStats {
  listed: number;
  missingPages: number;
  failed: number;
  skipped: number;
  collected: number;
  reviewedApplied: number;
  rulesVerified: number;
  scaling: ScalingStats;
}

export interface ScalingStats {
  /** Заклинаний с ростом, записанным разбором, вручную и (хотя бы частично) только текстом. */
  parser: number;
  manual: number;
  textOnly: number;
  /** Записей роста по видам, источникам и форме. */
  byWhat: Record<string, number>;
  bySource: Record<string, number>;
  byGrowth: Record<string, number>;
}

function emptyScalingStats(): ScalingStats {
  return { parser: 0, manual: 0, textOnly: 0, byWhat: {}, bySource: {}, byGrowth: {} };
}

function countScaling(stats: ScalingStats, scaling: SpellScaling): void {
  stats[scaling.origin] += 1;
  if (scaling.textOnly) {
    stats.textOnly += 1;
  }
  for (const entry of scaling.entries) {
    stats.byWhat[entry.what] = (stats.byWhat[entry.what] ?? 0) + 1;
    stats.bySource[entry.source] = (stats.bySource[entry.source] ?? 0) + 1;
    stats.byGrowth[entry.growth.kind] = (stats.byGrowth[entry.growth.kind] ?? 0) + 1;
  }
}

/** Рост заклинания: ручная запись важнее разбора; текст о росте без записи — `unresolved`. */
function resolveScaling(data: SpellData, review: ReviewedSpell | undefined): ScalingParseResult {
  if (review?.scaling) {
    return { kind: 'parsed', scaling: { origin: 'manual', ...review.scaling } };
  }
  const parsed = parseSpellScaling(data);
  if (parsed.kind === 'none' && hasGrowthText(data)) {
    return { kind: 'unresolved', reason: 'в тексте есть рост, разбор его не нашёл' };
  }
  return parsed;
}

export function collectSpells(
  cache: SpellCache,
  reviewed: ReviewedSpellSet,
  issues: ImportIssue[],
): { entities: CatalogEntity[]; stats: CollectStats } {
  const normalizer = new SpellNormalizer(cache.list);
  const stats: CollectStats = {
    listed: cache.list.cards.length,
    missingPages: 0,
    failed: 0,
    skipped: 0,
    collected: 0,
    reviewedApplied: 0,
    rulesVerified: 0,
    scaling: emptyScalingStats(),
  };
  const entities = new Map<string, CatalogEntity>();
  const usedReviewed = new Set<string>();

  for (const invalid of reviewed.invalid) {
    issues.push({
      severity: 'error',
      entityId: null,
      dndsuId: null,
      field: 'reviewed',
      message: `data/reviewed/spells/${invalid.file}: ${invalid.message}`,
    });
  }

  const cards = [...cache.list.cards].sort((a, b) => a.siteId - b.siteId);
  for (const card of cards) {
    const fail = (message: string) => {
      stats.failed += 1;
      issues.push({
        severity: 'error',
        entityId: null,
        dndsuId: card.siteId,
        field: 'page',
        message,
      });
    };

    const html = cache.readPage(card.siteId);
    if (html === null) {
      stats.missingPages += 1;
      issues.push({
        severity: 'error',
        entityId: null,
        dndsuId: card.siteId,
        field: 'page',
        message: `Страницы нет в кэше (${card.url}); скачать: npm run catalog:fetch`,
      });
      continue;
    }

    // Ошибка одной страницы не останавливает импорт (раздел 6).
    try {
      const issuesBefore = issues.length;
      const spell = normalizer.normalize(parseSpellPage(html), card, issues);
      if (!spell) {
        const skipped = issues.slice(issuesBefore).some((issue) => issue.severity === 'skip');
        if (skipped) {
          stats.skipped += 1;
        } else {
          stats.failed += 1;
        }
        continue;
      }

      if (entities.has(spell.id)) {
        // Р11: при совпадении английских названий добавляется суффикс источника.
        const suffixed = `${spell.id}-${spell.sources[0]?.id ?? card.siteId}`;
        issues.push({
          severity: 'warning',
          entityId: suffixed,
          dndsuId: card.siteId,
          field: 'id',
          message: `ID ${spell.id} уже занят, использован ${suffixed}`,
        });
        spell.id = suffixed;
      }

      const review = reviewed.byId.get(spell.id);
      const { rules: verified } = applyReviewed(spell, review, issues);
      if (review) {
        usedReviewed.add(spell.id);
        stats.reviewedApplied += 1;
      }

      const valid = spellDataSchema.safeParse(spell.data);
      if (!valid.success) {
        fail(`${spell.id}: данные не прошли схему spell/v1: ${z.prettifyError(valid.error)}`);
        continue;
      }
      if (verified) {
        stats.rulesVerified += 1;
      }

      const scaling = resolveScaling(valid.data, review);
      if (scaling.kind === 'unresolved') {
        issues.push({
          severity: 'error',
          entityId: spell.id,
          dndsuId: card.siteId,
          field: 'scaling',
          message: `Рост не записан: ${scaling.reason}. Нужна запись в data/reviewed/spells/`,
        });
      }
      const growth = scaling.kind === 'parsed' ? scaling.scaling : undefined;
      if (growth) {
        countScaling(stats.scaling, growth);
      }
      // Заклинание с одним только ростом остаётся parsed и display_only (бриф этапа 3.5).
      const rules: SpellRules | null =
        verified || growth
          ? {
              schemaVersion: SPELL_RULES_SCHEMA_VERSION,
              effects: verified?.effects ?? [],
              ...(growth ? { scaling: growth } : {}),
            }
          : null;
      if (rules) {
        const parsedRules = spellRulesSchema.safeParse(rules);
        if (!parsedRules.success) {
          fail(`${spell.id}: rules_json не прошёл схему: ${z.prettifyError(parsedRules.error)}`);
          continue;
        }
        for (const problem of verified ? compareScalingWithEffects(rules, valid.data) : []) {
          issues.push({
            severity: 'error',
            entityId: spell.id,
            dndsuId: card.siteId,
            field: 'scaling',
            message: `Рост расходится с проверенным правилом: ${problem}`,
          });
        }
      }

      entities.set(spell.id, {
        id: spell.id,
        category: 'spell',
        nameRu: spell.nameRu,
        nameEn: spell.nameEn,
        aliases: [],
        edition: spell.edition,
        reviewStatus: verified ? 'rules_verified' : 'parsed',
        automation: verified ? 'assisted' : 'display_only',
        schemaVersion: valid.data.schemaVersion,
        data: valid.data,
        rules,
        sources: spell.sources.map((source) => ({ source, dndsuId: card.siteId, url: card.url })),
        links: [],
        searchBody: [
          textBlocksToPlain(valid.data.description),
          textBlocksToPlain(valid.data.higherLevels),
        ]
          .filter((part) => part)
          .join('\n\n'),
      });
      stats.collected += 1;
    } catch (error) {
      fail(error instanceof PageParseError ? error.message : String(error));
    }
  }

  // Исправление для заклинания, которого нет в этом кэше (например, в тестовом
  // каталоге из data/fixtures/), — не ошибка. Ошибка — когда страница есть, а ID не совпал.
  const listedIds = new Set(cards.map((card) => card.siteId));
  for (const [id, review] of reviewed.byId) {
    if (!usedReviewed.has(id) && listedIds.has(review.dndsuId)) {
      issues.push({
        severity: 'error',
        entityId: id,
        dndsuId: review.dndsuId,
        field: 'reviewed',
        message: 'Исправление не нашло своё заклинание',
      });
    }
  }

  return { entities: [...entities.values()], stats };
}
