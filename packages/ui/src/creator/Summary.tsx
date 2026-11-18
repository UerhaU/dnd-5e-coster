import type { Breakdown, CharacterSheet } from '@koster/rules';
import { Icon } from '../components/Icon';
import { Portrait } from '../components/Portrait';
import { Tooltip } from '../components/Overlays';
import {
  ABILITY_ORDER,
  abilityName,
  nameOf,
  signed,
  skillName,
  sortedSkills,
} from '../characters/sheet-format';

// Сводка справа (макет Д1, «Ваш персонаж»): все числа — из движка; у каждого —
// подсказка с разбором (наведение или фокус; T закрепляет, Esc закрывает).

const SHORT: Record<string, string> = {
  str: 'СИЛ',
  dex: 'ЛОВ',
  con: 'ТЕЛ',
  int: 'ИНТ',
  wis: 'МДР',
  cha: 'ХАР',
};

/** Разбор числа для подсказки. */
export function BreakdownTip({ value }: { value: Breakdown }) {
  return (
    <span className="breakdown-tip">
      <b className="breakdown-tip__title">
        {value.label}: {value.total}
      </b>
      {value.parts.length === 0 ? (
        <span className="muted">Нет слагаемых</span>
      ) : (
        <span className="breakdown-tip__parts">
          {value.parts.map((part, index) => (
            <span key={`${part.label}-${index}`}>
              <span>{part.label}</span>
              <b>{index === 0 ? part.value : signed(part.value)}</b>
            </span>
          ))}
        </span>
      )}
      {value.notes?.map((note) => (
        <span key={note} className="muted">
          {note}
        </span>
      ))}
    </span>
  );
}

/** Число с разбором: фокусируемое, подсказка — разбор движка. */
export function NumberTip({
  value,
  text,
  testId,
}: {
  value: Breakdown;
  text?: string;
  testId?: string;
}) {
  return (
    <Tooltip content={<BreakdownTip value={value} />}>
      <button
        type="button"
        className="number-tip"
        data-testid={testId}
        aria-label={`${value.label}: ${text ?? value.total}. Разбор — в подсказке`}
      >
        {text ?? value.total}
      </button>
    </Tooltip>
  );
}

export function Summary({
  characterId,
  portraitUpdatedAt,
  sheet,
  names,
  errors,
}: {
  characterId: string;
  portraitUpdatedAt: string | null;
  sheet: CharacterSheet | null;
  names: Record<string, string>;
  errors: number;
}) {
  const raceId = sheet?.subraceId ?? sheet?.raceId ?? null;
  const cls = sheet?.classes[0];
  const identity = [
    raceId ? nameOf(names, raceId) : null,
    cls ? `${nameOf(names, cls.classId)} ${sheet?.level ?? 1} ур.` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const proficientSkills = sheet
    ? sortedSkills(sheet.skills).filter(([, skill]) => skill.multiplier >= 1)
    : [];

  return (
    <aside className="creator-summary" aria-label="Ваш персонаж" data-testid="creator-summary">
      <span className="eyebrow">Ваш персонаж</span>
      <div className="creator-summary__head">
        <Portrait characterId={characterId} updatedAt={portraitUpdatedAt} />
        <div>
          <h2>{sheet?.name || 'Без имени'}</h2>
          <p className="caption">{identity || 'Раса и класс не выбраны'}</p>
        </div>
      </div>
      {sheet && (
        <>
          <div className="creator-summary__abilities">
            {ABILITY_ORDER.map((key) => (
              <div key={key} className="creator-summary__ability">
                <span className="eyebrow" title={abilityName(key)}>
                  {SHORT[key]}
                </span>
                <NumberTip value={sheet.abilities[key].score} testId={`summary-${key}`} />
                <span className="caption">{signed(sheet.abilities[key].modifier)}</span>
              </div>
            ))}
          </div>
          <dl className="creator-summary__stats">
            <div>
              <dt>Хиты</dt>
              <dd>
                <NumberTip value={sheet.hitPoints.max} testId="summary-hp" />
              </dd>
            </div>
            <div>
              <dt>КД</dt>
              <dd>
                <NumberTip value={sheet.armorClass} testId="summary-ac" />
              </dd>
            </div>
            <div>
              <dt>Инициатива</dt>
              <dd>
                <NumberTip value={sheet.initiative} text={signed(sheet.initiative.total)} />
              </dd>
            </div>
            {sheet.speed.walk && (
              <div>
                <dt>Скорость</dt>
                <dd>
                  <NumberTip value={sheet.speed.walk} text={`${sheet.speed.walk.total} фт.`} />
                </dd>
              </div>
            )}
            <div>
              <dt>Мастерство</dt>
              <dd>
                <NumberTip
                  value={sheet.proficiencyBonus}
                  text={signed(sheet.proficiencyBonus.total)}
                />
              </dd>
            </div>
            <div>
              <dt>Пассивное Восприятие</dt>
              <dd>
                <NumberTip value={sheet.passivePerception} />
              </dd>
            </div>
          </dl>
          <h3>Навыки</h3>
          {proficientSkills.length === 0 ? (
            <p className="caption">Выберите на шаге «Владения и языки».</p>
          ) : (
            <ul className="creator-summary__skills">
              {proficientSkills.map(([code, skill]) => (
                <li key={code}>
                  <span>{skillName(code)}</span>
                  <NumberTip value={skill.total} text={signed(skill.total.total)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="creator-summary__note caption">
        <Icon name="search" size="small" />
        {errors > 0
          ? `Предварительная сводка. Незавершённых выборов и ошибок: ${errors}.`
          : 'Обязательные выборы сделаны.'}
      </p>
      <p className="caption">
        <kbd>T</kbd> закрепить подсказку · <kbd>Esc</kbd> закрыть
      </p>
    </aside>
  );
}
