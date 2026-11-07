import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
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
import { QueryError } from '../components/QueryError';

// Лист персонажа только для чтения (этап 4.1): проверка данных глазами до конструктора.
// Числа считает сервер тем же движком правил; каждое число раскрывается в разбор.

export function CharacterSheet() {
  const api = useApi();
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['character', id],
    queryFn: () => api.character(id),
    staleTime: 0,
  });

  if (query.isError) {
    return (
      <main className="page">
        <Link className="back-link" to="/characters">
          ← Мои персонажи
        </Link>
        <QueryError error={query.error} />
      </main>
    );
  }
  if (!query.data) {
    return (
      <main className="page">
        <p className="muted">Загрузка…</p>
      </main>
    );
  }

  const { character, names, manualMode } = query.data;
  const { sheet, issues, canFinalize } = engineResult(query.data);
  const errors = issues.filter((i) => i.severity === 'error').length;

  return (
    <main className="page sheet">
      <Link className="back-link" to="/characters">
        ← Мои персонажи
      </Link>
      <header className="card-header">
        <div>
          <h1>{character.name || 'Без имени'}</h1>
          <p className="muted" data-testid="sheet-summary">
            {summaryLine(character)}
            {sheet.alignment && `; ${sheet.alignment}`}
            {sheet.playerName && `; игрок: ${sheet.playerName}`}
          </p>
        </div>
        <span
          className={`badge${character.status === 'final' ? ' badge--ok' : ''}`}
          data-testid="sheet-status"
        >
          {STATUS_TEXT[character.status]}
        </span>
      </header>

      {manualMode && (
        <p className="error" role="alert" data-testid="manual-mode">
          Ручной режим: в каталоге нет ревизий, на которые ссылается персонаж. Числа посчитаны по
          текущим ревизиям — проверьте их.
        </p>
      )}

      <section className="sheet-section" aria-label="Проверка сборки">
        <h2>Проверка сборки</h2>
        <p data-testid="sheet-validity">
          {canFinalize
            ? 'Ошибок нет: персонажа можно сделать готовым.'
            : `Ошибок: ${errors}. Персонаж остаётся черновиком.`}
        </p>
        {issues.length > 0 && (
          <ul className="plain-list" data-testid="issues">
            {sortedIssues(issues).map((issue, index) => (
              <li
                key={`${issue.code}-${issue.path ?? ''}-${index}`}
                className={issue.severity === 'error' ? 'error' : 'muted'}
              >
                {issue.severity === 'error' ? 'Ошибка' : 'Предупреждение'}: {issue.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <AbilitiesSection sheet={sheet} />
      <CombatSection sheet={sheet} />
      <SavesAndSkillsSection sheet={sheet} />
      <AttacksSection sheet={sheet} />
      <SpellsSection sheet={sheet} />
      <ProficienciesSection sheet={sheet} names={names} />
      <FeaturesSection sheet={sheet} names={names} />
      <EquipmentSection sheet={sheet} />
      <ReviewSection sheet={sheet} names={names} />
    </main>
  );
}
