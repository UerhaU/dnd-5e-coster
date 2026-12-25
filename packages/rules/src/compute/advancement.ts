import { featRulesSchema } from '@koster/shared';
import type { Collector } from '../collect/collector.ts';
import type { CatalogAccess } from '../collect/catalog-access.ts';
import type { CharacterBuild } from '../model/build.ts';
import { computeAbilities, ABILITY_NAMES, ABILITY_KEYS } from './abilities.ts';
import { GrantIndex } from './aggregate.ts';
import type { CastingGrant } from './spells.ts';

const unarmored = { armor: 'none', shield: false } as const;

/** Проверяем решения в момент их принятия. Черта не может сама дать себе требуемое владение. */
export function checkAdvancement(
  out: Collector,
  build: CharacterBuild,
  catalog: CatalogAccess,
  answers: Map<string, string[]>,
) {
  const taken = new Set<string>();
  const ordered = [...out.choices].sort((a, b) => (a.buildLevel ?? 1) - (b.buildLevel ?? 1));
  for (const choice of ordered) {
    const path = `choices.${choice.id}`;
    const values = answers.get(choice.id) ?? [];
    const level = choice.buildLevel ?? 1;
    if (choice.kind === 'ability' && choice.max && choice.id.includes('#asi-')) {
      const before = computeAbilities(build, new GrantIndex(out.grants, level - 1), unarmored);
      for (const key of ABILITY_KEYS) {
        const points = values.filter((v) => v === key).length * (choice.amount ?? 1);
        if (points && before[key].score.total + points > choice.max)
          out.issue(
            'ability_increase_limit',
            'error',
            `${ABILITY_NAMES[key]} не может превысить ${choice.max} при повышении. Распределите очки заново`,
            { path },
          );
      }
    }
    if (choice.kind !== 'feat') continue;
    for (const id of values) {
      const feat = catalog.get(id);
      if (!feat) continue;
      if (taken.has(id))
        out.issue('feat_duplicate', 'error', `Черта «${feat.nameRu}» уже выбрана`, { path });
      const rules = featRulesSchema.safeParse(feat.rules);
      if (!rules.success) continue;
      const index = new GrantIndex(
        out.grants.filter((g) => g.sourceEntityId !== id),
        level,
      );
      const abilities = computeAbilities(build, index, unarmored);
      const casting = index
        .withPrefix('spellcasting.')
        .flatMap(([, grants]) => grants.map((g) => g.value as CastingGrant))
        .filter((c) => c.maxLevel > 0);
      for (const group of rules.data.prerequisites) {
        const tests = group.map((req) => {
          switch (req.kind) {
            case 'ability':
              return abilities[req.ability].score.total >= req.min;
            case 'race':
              return req.id === build.race?.id || req.id === build.subrace?.id;
            case 'level':
              return level >= req.min;
            case 'class':
              return build.levels.slice(0, level).some((r) => r.class.id === req.id);
            case 'background':
              return build.background?.id === req.id;
            case 'size':
              return index.of('size').at(-1)?.value === req.size;
            case 'armor':
              return index.of(`armor.${req.armor}`).length > 0;
            case 'weapon':
              return (
                index.of('weapon.martial').length > 0 ||
                index
                  .withPrefix('weapon.item-')
                  .some(([key]) =>
                    catalog
                      .get(key.slice(7).replace('-', ':'))
                      ?.item?.category?.startsWith('martial'),
                  )
              );
            case 'spellcasting':
              return casting.length > 0 || index.withPrefix('spell.').length > 0;
            case 'class_feature':
              return casting.some(
                (c) => (c.progression === 'pact') === (req.feature === 'pact_magic'),
              );
            case 'feat':
              return taken.has(req.id) ? (req.option ? null : true) : false;
            case 'text':
            case 'campaign':
              return null;
          }
        });
        if (tests.includes(true)) continue;
        const needs = group
          .map((req) => {
            switch (req.kind) {
              case 'ability':
                return `${ABILITY_NAMES[req.ability]} ${req.min}`;
              case 'race':
              case 'class':
              case 'background':
                return catalog.get(req.id)?.nameRu ?? req.id;
              case 'feat':
                return [catalog.get(req.id)?.nameRu ?? req.id, req.option]
                  .filter(Boolean)
                  .join(' — ');
              case 'level':
                return `уровень ${req.min}`;
              case 'armor':
                return (
                  'владение доспехами (' +
                  { light: 'лёгкие', medium: 'средние', heavy: 'тяжёлые' }[req.armor] +
                  ')'
                );
              case 'weapon':
                return 'владение воинским оружием';
              case 'size':
                return 'подходящий размер';
              case 'spellcasting':
                return 'умение накладывать заклинания';
              case 'class_feature':
                return req.feature === 'pact_magic' ? 'магия договора' : 'использование заклинаний';
              case 'campaign':
                return req.setting;
              case 'text':
                return req.text;
            }
          })
          .join(' или ');
        const manual = tests.includes(null);
        out.issue(
          'feat_requirement',
          manual ? 'warning' : 'error',
          `«${feat.nameRu}». ${manual ? 'Проверьте условие' : 'Требуется'} — ${needs}`,
          { path },
        );
      }
      taken.add(id);
    }
  }
}
