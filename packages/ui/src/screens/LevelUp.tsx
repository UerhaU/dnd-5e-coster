import type { CharacterBuild, EngineResult } from '@koster/rules';
import type { CharacterResponse, CreatorCatalogResponse } from '@koster/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { SelectField } from '../components/Fields';
import { Skeleton } from '../components/Feedback';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { addLevel, answerOf, setAnswer, setSubclass } from '../creator/build-edit';
import { ChoiceField } from '../creator/ChoiceField';
import { StepIssues } from '../creator/StepViews';
import { engineResult } from '../characters/sheet-format';

export function LevelUp() {
  const { id = '' } = useParams();
  const api = useApi();
  const hero = useQuery({
    queryKey: ['character', id],
    queryFn: () => api.character(id),
    staleTime: 0,
  });
  const catalog = useQuery({ queryKey: ['creator-catalog'], queryFn: () => api.creatorCatalog() });
  const error = hero.error ?? catalog.error;
  return (
    <Screen
      toolbar={
        <Toolbar
          back={{ to: `/characters/${id}`, label: 'Лист персонажа' }}
          path={[hero.data?.character.name ?? '', 'Повышение уровня']}
        />
      }
    >
      <main className="page level-up">
        {error ? (
          <QueryError error={error} />
        ) : !hero.data || !catalog.data ? (
          <Skeleton lines={6} label="Загрузка персонажа" />
        ) : hero.data.character.status !== 'final' ||
          hero.data.character.level >= 20 ||
          hero.data.manualMode ? (
          <h1>Повышение уровня недоступно</h1>
        ) : (
          <Promotion key={id} loaded={hero.data} catalog={catalog.data} />
        )}
      </main>
    </Screen>
  );
}
function lastLevel(build: CharacterBuild) {
  const row = build.levels.at(-1);
  if (!row) throw new Error('В готовом персонаже отсутствует первый класс');
  return row;
}
function Promotion({
  loaded,
  catalog,
}: {
  loaded: CharacterResponse;
  catalog: CreatorCatalogResponse;
}) {
  const { id, name } = loaded.character;
  const original = loaded.character.build as CharacterBuild;
  const previous = engineResult(loaded).sheet;
  const api = useApi();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [build, update] = useState(() => addLevel(original, lastLevel(original).class));
  const last = lastLevel(build);
  const cls = catalog.classes.find((c) => c.id === last.class.id);
  const rows = build.levels.filter((row) => row.class.id === last.class.id);
  const subclasses = catalog.subclasses.filter((s) => s.classId === last.class.id);
  const preview = useQuery({
    queryKey: ['level-preview', id, build],
    queryFn: () => api.previewCharacter(id, build),
    gcTime: 30000,
  });
  const result = preview.data?.result as EngineResult | undefined;
  const next = result?.sheet;
  const submit = useMutation({
    mutationFn: () => api.levelUpCharacter(id, build),
    onSuccess: (response) => {
      client.setQueryData(['character', id], response);
      void client.invalidateQueries({ queryKey: ['characters'] });
      void navigate(`/characters/${id}`, { replace: true });
    },
  });
  const changes =
    next?.features.filter(
      (f) => !previous.features.some((old) => old.key === f.key && old.sourceId === f.sourceId),
    ) ?? [];
  const choices =
    next?.choices.filter((c) => {
      const old = previous.choices.find((o) => o.id === c.id);
      return (
        !old ||
        c.count !== old.count ||
        (c.spell &&
          (c.spell.mode === 'prepared' ||
            (c.spell.mode === 'choiceKnown' &&
              !c.spell.levels.includes(0) &&
              [cls?.id, rows[0]?.subclass?.id].includes(c.spell.sourceKey))))
      );
    }) ?? [];
  return (
    <>
      <span className="eyebrow">
        {name} · уровень {previous.level} → {last.level}
      </span>
      <h1>Повышение уровня</h1>
      <p>
        Пока вы не подтвердите повышение, герой останется прежним. Чтобы отменить изменения,
        вернитесь к листу.
      </p>
      <section className="progression">
        <SelectField
          label="Класс нового уровня"
          value={last.class.id}
          onChange={(event) => {
            const selected = catalog.classes.find((c) => c.id === event.target.value);
            if (selected) {
              submit.reset();
              update(addLevel(original, { id: selected.id, revision: selected.revision }));
            }
          }}
        >
          {catalog.classes.map((c) => {
            const level = original.levels.filter((row) => row.class.id === c.id).length;
            return (
              <option key={c.id} value={c.id}>
                {c.name} · {level ? `уровень ${level + 1}` : 'новый класс'}
              </option>
            );
          })}
        </SelectField>
        {cls && rows.length === cls.subclassLevel && (
          <SelectField
            label={cls.subclassLabel}
            value={rows[0]?.subclass?.id ?? ''}
            onChange={(event) => {
              const selected = subclasses.find((s) => s.id === event.target.value);
              update(
                setSubclass(
                  build,
                  selected ? { id: selected.id, revision: selected.revision } : null,
                  cls.id,
                ),
              );
            }}
          >
            <option value="">Выберите подкласс</option>
            {subclasses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>
        )}
      </section>
      {preview.error ? (
        <QueryError error={preview.error} />
      ) : !next ? (
        <Skeleton lines={4} label="Пересчёт листа" />
      ) : (
        <>
          <section className="progression">
            <h2>Что изменится</h2>
            <dl className="facts">
              <dt>Максимум хитов</dt>
              <dd data-testid="promotion-hp">
                {previous.hitPoints.max.total} → {next.hitPoints.max.total}
              </dd>
              <dt>Бонус мастерства</dt>
              <dd>
                +{previous.proficiencyBonus.total} → +{next.proficiencyBonus.total}
              </dd>
              <dt>Кости хитов</dt>
              <dd>{next.hitDice.map((d) => `${d.total}к${d.die}`).join(' + ')}</dd>
              {next.spellSlots.some(Boolean) && (
                <>
                  <dt>Ячейки по кругам</dt>
                  <dd>{next.spellSlots.filter(Boolean).join(' / ')}</dd>
                </>
              )}
              {next.pactSlots && (
                <>
                  <dt>Магия договора</dt>
                  <dd>
                    {next.pactSlots.count} × {next.pactSlots.level} круг
                  </dd>
                </>
              )}
            </dl>
            {!!changes.length && <p>Новые особенности — {changes.map((f) => f.name).join(', ')}</p>}
          </section>
          {choices.map((c) => (
            <section className="choice-block" key={c.id}>
              <span className="eyebrow">{preview.data?.names[c.sourceId] ?? cls?.name}</span>
              <ChoiceField
                choice={c}
                options={preview.data?.choiceOptions[c.id] ?? []}
                value={answerOf(build, c.id)}
                onChange={(values) => {
                  submit.reset();
                  update(setAnswer(build, c.id, values, c.buildLevel));
                }}
              />
            </section>
          ))}
          <StepIssues issues={result?.issues ?? []} />
        </>
      )}
      <Button
        variant="primary"
        loading={submit.isPending}
        disabled={!result?.canFinalize}
        onClick={() => submit.mutate()}
        error={submit.error?.message}
      >
        Подтвердить повышение
      </Button>
    </>
  );
}
