import type { Collector } from './collect/collector.ts';
import type { CharacterBuild } from './model/build.ts';
import type { CharacterSheet } from './model/sheet.ts';

// Проверки перед созданием (раздел 20), которые не сделали шаги расчёта: поля сборки,
// невладение доспехом, перегруз, неоптимальная характеристика, механика на проверке.
// Закуп, выборы, источники, редакции и снаряжение проверяются там, где считаются.

export interface ValidationFacts {
  hasRace: boolean;
  hasBackground: boolean;
  classCount: number;
  armorProficient: boolean;
}

export function validateBuild(
  out: Collector,
  build: CharacterBuild,
  sheet: CharacterSheet,
  facts: ValidationFacts,
): void {
  const required = (ok: boolean, code: string, message: string, path: string) => {
    if (!ok) out.issue(code, 'error', message, { path });
  };
  required(build.name.trim() !== '', 'name_required', 'Введите имя персонажа', 'name');
  required(build.playerName.trim() !== '', 'player_required', 'Введите имя игрока', 'playerName');
  required(build.race !== null && facts.hasRace, 'race_required', 'Выберите расу', 'race');
  required(
    build.background !== null && facts.hasBackground,
    'background_required',
    'Выберите предысторию',
    'background',
  );
  required(
    build.levels.length > 0 && facts.classCount > 0,
    'class_required',
    'Выберите класс',
    'levels',
  );
  required(
    build.alignment !== null && build.alignment.trim() !== '',
    'alignment_required',
    'Выберите мировоззрение',
    'alignment',
  );

  if (!facts.armorProficient) {
    out.issue(
      'armor_not_proficient',
      'warning',
      'Нет владения надетым доспехом или щитом: помеха на проверки, спасброски и атаки Силы и Ловкости, нельзя накладывать заклинания',
      { path: 'equipment.equipped' },
    );
  }
  if (sheet.weight.total.total > sheet.weight.capacity.total) {
    out.issue(
      'overloaded',
      'warning',
      `Перегруз: ${sheet.weight.total.total} из ${sheet.weight.capacity.total} фунтов`,
      { path: 'equipment' },
    );
  }
  for (const source of sheet.spellcasting) {
    if (
      source.kind !== 'innate' &&
      source.ability &&
      sheet.abilities[source.ability].modifier <= 0
    ) {
      out.issue(
        'weak_casting_ability',
        'warning',
        `${source.title}: модификатор базовой характеристики заклинаний ${sheet.abilities[source.ability].modifier}`,
        { path: 'abilities.base' },
      );
    }
  }
  if (sheet.review.length > 0) {
    out.issue(
      'rule_review',
      'warning',
      `Механика не записана данными (needs_rule_review): ${sheet.review.length}`,
      {},
    );
  }
}
