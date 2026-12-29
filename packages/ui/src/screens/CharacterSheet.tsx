import type { CharacterDetails } from '@koster/shared';
import { useQuery } from '@tanstack/react-query';
import { HeroTabs } from '../characters/HeroTabs';
import { useParams, useSearchParams } from 'react-router';
import { useApi } from '../api/api-context';
import {
  AbilitiesSection,
  AttacksSection,
  CombatSection,
  EquipmentSection,
  FeaturesSection,
  ProficienciesSection,
  ReviewSection,
  SavesAndSkillsSection,
  SpellsSection,
} from '../characters/SheetSections';
import { engineResult, sortedIssues, STATUS_TEXT, summaryLine } from '../characters/sheet-format';
import { Badge, Skeleton } from '../components/Feedback';
import { Portrait } from '../components/Portrait';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';

// Лист персонажа. Изменения экипировки и повышение уровня подтверждаются отдельно.
// У готовых героев общая навигация по листу, снаряжению и заклинаниям.
// Числа считает сервер тем же движком правил; каждое число раскрывается в разбор.

export function CharacterSheet() {
  const [params] = useSearchParams();
  const spells = params.has('spells');
  const api = useApi();
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['character', id],
    queryFn: () => api.character(id),
    staleTime: 0,
  });

  const toolbar = (title?: string) => (
    <Toolbar
      back={{ to: '/characters', label: 'Мои персонажи' }}
      path={title ? ['Лист персонажа', title] : ['Лист персонажа']}
    />
  );

  if (query.isError) {
    return (
      <Screen toolbar={toolbar()}>
        <main className="page">
          <QueryError error={query.error} />
        </main>
      </Screen>
    );
  }
  if (!query.data) {
    return (
      <Screen toolbar={toolbar()}>
        <main className="page">
          <Skeleton lines={6} label="Загрузка листа" />
        </main>
      </Screen>
    );
  }

  const { character, names, manualMode } = query.data;
  const { sheet, issues: allIssues, canFinalize } = engineResult(query.data);
  const issues = allIssues.filter(
    (i) => i.code !== 'portrait_missing' || character.status !== 'final',
  );
  const errors = issues.filter((i) => i.severity === 'error').length;
  const name = character.name || 'Без имени';

  return (
    <Screen
      className="sheet-screen"
      toolbar={
        character.status === 'final' && !manualMode ? (
          <HeroTabs id={id} active={spells ? 'spells' : 'sheet'} level={character.level} />
        ) : (
          toolbar(name)
        )
      }
    >
      <div className="sheet-layout">
        <aside className="sheet-aside" aria-label="Характеристики и навыки">
          <header
            className={
              'sheet-identity' +
              (character.details.artwork === 'ranger' && !character.portraitUpdatedAt
                ? ' arania'
                : '')
            }
          >
            <Portrait
              characterId={character.id}
              updatedAt={character.portraitUpdatedAt}
              size="large"
            />
            <div>
              <h1>{name}</h1>
              <p className="muted" data-testid="sheet-summary">
                {summaryLine(character)}
                {sheet.alignment && `; ${sheet.alignment}`}
                {sheet.playerName && `; игрок: ${sheet.playerName}`}
              </p>
              <Badge
                tone={character.status === 'final' ? 'success' : 'warning'}
                testId="sheet-status"
              >
                {STATUS_TEXT[character.status]}
              </Badge>
            </div>
          </header>
          <AbilitiesSection sheet={sheet} />
          <SavesAndSkillsSection sheet={sheet} />
        </aside>

        <main className="sheet-main" key={String(spells)}>
          {spells ? (
            <>
              {!sheet.spells.length && !sheet.spellcasting.length && (
                <h2>У персонажа пока нет заклинаний</h2>
              )}
              <SpellsSection sheet={sheet} />
            </>
          ) : (
            <>
              {manualMode && (
                <p className="error-block" role="alert" data-testid="manual-mode">
                  Ручной режим: в каталоге нет ревизий, на которые ссылается персонаж. Числа
                  посчитаны по текущим ревизиям — проверьте их.
                </p>
              )}

              {(issues.length > 0 || character.status === 'draft') && (
                <section
                  className={canFinalize ? 'sheet-check' : 'sheet-check sheet-check--errors'}
                  aria-label="Проверка сборки"
                >
                  <h2>Проверка сборки</h2>
                  <p data-testid="sheet-validity">
                    {character.status === 'final'
                      ? errors
                        ? `Ошибок: ${errors}`
                        : 'Персонаж готов: ошибок нет.'
                      : canFinalize
                        ? 'Ошибок нет: персонажа можно сделать готовым.'
                        : `Ошибок: ${errors}. Персонаж остаётся черновиком.`}
                  </p>
                  {issues.length > 0 && (
                    <ul className="issue-list" data-testid="issues">
                      {sortedIssues(issues).map((issue, index) => (
                        <li
                          key={`${issue.code}-${issue.path ?? ''}-${index}`}
                          className={issue.severity === 'error' ? 'issue issue--error' : 'issue'}
                        >
                          <b>{issue.severity === 'error' ? 'Ошибка' : 'Предупреждение'}:</b>{' '}
                          {issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              <CombatSection sheet={sheet} />
              <AttacksSection sheet={sheet} />
              <SpellsSection sheet={sheet} />
              <ProficienciesSection sheet={sheet} names={names} />
              <FeaturesSection sheet={sheet} names={names} />
              <EquipmentSection sheet={sheet} />
              <ReviewSection sheet={sheet} names={names} />
              <DetailsSection details={character.details} />
            </>
          )}
        </main>
      </div>
    </Screen>
  );
}

const DETAIL_LABELS = [
  ['Возраст', 'age'],
  ['Рост', 'height'],
  ['Вес', 'weight'],
  ['Внешность', 'appearance'],
  ['Черты характера', 'traits'],
  ['Идеалы', 'ideals'],
  ['Привязанности', 'bonds'],
  ['Слабости', 'flaws'],
  ['История', 'backstory'],
] as const;

/** Описание персонажа (часть Г3): только заполненные поля. */
function DetailsSection({ details }: { details: CharacterDetails }) {
  const filled = DETAIL_LABELS.filter(([, key]) => details[key].trim() !== '');
  if (filled.length === 0) return null;
  return (
    <section
      className="sheet-section sheet-details"
      aria-label="Описание"
      data-testid="sheet-details"
    >
      <h2>Описание</h2>
      <dl>
        {filled.map(([label, key]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{details[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
