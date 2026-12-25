import type { ChoiceDef, EffectSpec } from '../model/choice.ts';
import type { RuleCondition, RuleGrant, RuleOperation, SourceType } from '../model/rule-grant.ts';
import type { Issue, ReviewItem } from '../model/sheet.ts';
import { isKnownEffect } from '../model/targets.ts';

// Сборщик выдач одного расчёта. Источники кладут сюда выдачи, выборы, ошибки и
// пункты проверки; порядок вызовов детерминирован, поэтому и `id` выдач стабильны.

export interface GrantSource {
  entityId: string;
  type: SourceType;
  title: string;
  url: string | null;
  /** Уровень получения по умолчанию. */
  level: number;
  /** Ключ выбора, для которого источник — результат выбора. */
  choiceId?: string;
  /** Уровень персонажа, на котором получен каждый уровень класса. */
  classLevels?: number[];
}

export interface DeclaredChoice extends ChoiceDef {
  sourceId: string;
  source: GrantSource;
  /** Выбор уровня персонажа (ответ — в `levels[i].choices`); `null` — общий. */
  buildLevel: number | null;
}

export interface GrantOptions {
  conditions?: RuleCondition[] | undefined;
  stackingGroup?: string | undefined;
  unlockLevel?: number | undefined;
}

export class Collector {
  readonly grants: RuleGrant[] = [];
  readonly choices: DeclaredChoice[] = [];
  readonly issues: Issue[] = [];
  readonly review: ReviewItem[] = [];
  readonly references = new Map<string, number>();
  private counter = 0;

  grant(
    source: GrantSource,
    target: string,
    operation: RuleOperation,
    value: unknown,
    options: GrantOptions = {},
  ): void {
    if (!isKnownEffect(target, operation)) {
      this.issue(
        'unknown_target',
        'error',
        `Цель «${target}» с операцией «${operation}» вне словаря эффектов`,
        {
          sourceId: source.entityId,
        },
      );
      return;
    }
    const at = options.unlockLevel ?? source.level;
    const unlockLevel = source.classLevels ? source.classLevels[at - 1] : at;
    if (unlockLevel === undefined) return;
    this.counter += 1;
    const grant: RuleGrant = {
      id: `${source.entityId}#${this.counter}`,
      sourceEntityId: source.entityId,
      sourceType: source.type,
      sourceTitle: source.title,
      sourceUrl: source.url,
      edition: '5e_2014',
      unlockLevel,
      target,
      operation,
      value,
    };
    if (options.conditions && options.conditions.length > 0) grant.conditions = options.conditions;
    if (options.stackingGroup) grant.stackingGroup = options.stackingGroup;
    if (source.choiceId) grant.choiceId = source.choiceId;
    this.grants.push(grant);
  }

  effect(source: GrantSource, spec: EffectSpec, fallbackLevel: number): void {
    this.grant(source, spec.target, spec.operation, spec.value, {
      conditions: spec.conditions,
      stackingGroup: spec.stackingGroup,
      unlockLevel: spec.unlockLevel ?? fallbackLevel,
    });
  }

  choose(source: GrantSource, def: ChoiceDef, buildLevel: number | null): void {
    this.choices.push({ ...def, sourceId: source.entityId, source, buildLevel });
  }

  issue(
    code: string,
    severity: Issue['severity'],
    message: string,
    extra: { path?: string; sourceId?: string } = {},
  ): void {
    this.issues.push({ code, severity, message, ...extra });
  }

  needsReview(sourceId: string, text: string, reason: string): void {
    this.review.push({ sourceId, text, reason });
  }

  reference(id: string, revision: number): void {
    this.references.set(id, revision);
  }
}
