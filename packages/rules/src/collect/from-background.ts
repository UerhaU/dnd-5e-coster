import { backgroundRulesSchema, featRulesSchema, type BackgroundRules } from '@koster/shared';
import type { CatalogEntry } from '../model/catalog.ts';
import { idKey, skillTarget } from '../model/targets.ts';
import type { CatalogAccess } from './catalog-access.ts';
import type { Collector, GrantSource } from './collector.ts';
import { applyFeature, effectTargets } from './features.ts';
import { applyAbilityOption, mixedChoice, toolChoice } from './from-race.ts';

// background-rules/v1 и feat-rules/v1 → выдачи.

export function collectBackground(
  out: Collector,
  catalog: CatalogAccess,
  entry: CatalogEntry,
): BackgroundRules | null {
  const rules = catalog.rules(entry, backgroundRulesSchema);
  if (!rules) return null;
  const source: GrantSource = {
    entityId: entry.id,
    type: 'background',
    title: entry.nameRu,
    url: entry.url,
    level: 1,
  };
  const id = entry.id;
  for (const skill of rules.skills.fixed) {
    out.grant(source, skillTarget(skill), 'proficiency', 1);
  }
  rules.skills.choices.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#skills.${index}`,
        label: 'Навыки',
        kind: 'skill',
        count: choice.count,
        options: choice.from,
      },
      null,
    );
  });
  for (const tool of rules.tools.fixed) out.grant(source, `tool.${idKey(tool)}`, 'proficiency', 1);
  rules.tools.choices.forEach((choice, index) => {
    out.choose(source, toolChoice(`${id}#tools.${index}`, choice), null);
  });
  rules.mixed.forEach((choice, index) => {
    out.choose(source, mixedChoice(`${id}#mixed.${index}`, choice), null);
  });
  for (const vehicle of rules.vehicles) out.grant(source, `vehicle.${vehicle}`, 'proficiency', 1);
  for (const language of rules.languages.fixed) {
    out.grant(source, `language.${language.split(':')[1]}`, 'grant', true);
  }
  rules.languages.choices.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#languages.${index}`,
        label: 'Языки',
        kind: 'language',
        count: choice.count,
        options: choice.from,
      },
      null,
    );
  });
  const featureName = entry.background?.featureName;
  if (featureName) {
    out.grant(source, 'feature.background', 'grant', { name: featureName, level: 1 });
  }
  // Р78: «одна черта из нескольких» — выбор из связанных черт.
  const feats = entry.background?.grantsFeats ?? [];
  if (feats.length > 0) {
    out.choose(
      source,
      { id: `${id}#feat`, label: 'Черта предыстории', kind: 'feat', count: 1, options: feats },
      null,
    );
  }
  for (const text of rules.textOnly) {
    applyFeature(out, catalog, source, text, 1, null, true);
  }
  return rules;
}

/** Черта: выбрана в выборе `choiceId` (раса, предыстория, повышение характеристик). */
export function collectFeat(
  out: Collector,
  catalog: CatalogAccess,
  entry: CatalogEntry,
  choiceId: string,
  level: number,
  buildLevel: number | null,
): void {
  const rules = catalog.rules(entry, featRulesSchema);
  const source: GrantSource = {
    entityId: entry.id,
    type: 'feat',
    title: entry.nameRu,
    url: entry.url,
    level,
    choiceId,
  };
  out.grant(source, `feature.${entry.id.split(':')[1]}`, 'grant', { name: entry.nameRu, level });
  if (!rules) return;
  const id = entry.id;
  applyAbilityOption(out, source, rules.abilityIncrease, `${id}#ability`, 20);
  if (rules.savingThrows === 'chosen_ability') {
    // Спасбросок той характеристики, что выбрана в увеличении («Устойчивый»).
    const ability = out.choices.find((choice) => choice.id === `${id}#ability.0`);
    if (ability) ability.yields = [{ target: 'save.{option}', operation: 'proficiency', value: 1 }];
  }
  for (const armor of rules.armor) out.grant(source, `armor.${armor}`, 'proficiency', 1);
  for (const group of rules.weapons.groups) out.grant(source, `weapon.${group}`, 'proficiency', 1);
  rules.weapons.choices.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#weapons.${index}`,
        label: 'Оружие',
        kind: 'weapon',
        count: choice.count,
        options: choice.categories.map((category) => `category:${category}`),
      },
      buildLevel,
    );
  });
  for (const skill of rules.skills.fixed) {
    out.grant(source, skillTarget(skill), 'proficiency', 1);
  }
  rules.skills.choices.forEach((choice, index) => {
    out.choose(
      source,
      {
        id: `${id}#skills.${index}`,
        label: 'Навыки',
        kind: 'skill',
        count: choice.count,
        options: choice.from,
      },
      buildLevel,
    );
  });
  for (const tool of rules.tools.fixed) out.grant(source, `tool.${idKey(tool)}`, 'proficiency', 1);
  rules.tools.choices.forEach((choice, index) => {
    out.choose(source, toolChoice(`${id}#tools.${index}`, choice), buildLevel);
  });
  rules.mixed.forEach((choice, index) => {
    out.choose(source, mixedChoice(`${id}#mixed.${index}`, choice), buildLevel);
  });
  for (const language of rules.languages.fixed) {
    out.grant(source, `language.${language.split(':')[1]}`, 'grant', true);
  }
  if (rules.languages.choose > 0) {
    out.choose(
      source,
      {
        id: `${id}#languages`,
        label: 'Языки',
        kind: 'language',
        count: rules.languages.choose,
        options: null,
      },
      buildLevel,
    );
  }
  // Заклинание из схемы, которое запись черты выдаёт сама (с частотой и характеристикой,
  // в том числе внутри вариантов выбора), второй раз не выдаётся.
  const own = catalog.effects(entry.id, '*');
  const ownTargets = own ? effectTargets(own) : new Set<string>();
  for (const spellId of rules.spells) {
    const target = `spell.${idKey(spellId)}`;
    if (ownTargets.has(target)) continue;
    out.grant(source, target, 'grant', { sourceKey: entry.id, mode: 'granted' });
  }
  // Остальная механика черты — данными части Б (`feature: '*'`).
  const applied = applyFeature(out, catalog, source, '*', level, buildLevel, false);
  if (!applied) {
    for (const text of rules.textOnly) out.needsReview(entry.id, text, 'черта: только текстом');
    if (rules.textOnly.length === 0 && entry.automation !== 'full') {
      out.needsReview(
        entry.id,
        entry.nameRu,
        'черта: механика сверх схемы не записана данными (Р77)',
      );
    }
  }
}
