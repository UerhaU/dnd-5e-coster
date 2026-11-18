import type { CatalogRef, CharacterBuild, CharacterSheet, EngineResult } from '@koster/rules';
import type { CharacterDetails, CharacterResponse, CreatorCatalogResponse } from '@koster/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { ErrorBlock, Skeleton, Toast } from '../components/Feedback';
import { ConfirmDialog } from '../components/Overlays';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { StepProgress, Steps, type StepItem } from '../components/Steps';
import {
  backgroundResetList,
  classResetList,
  raceResetList,
  setBackground,
  setClass,
  setRace,
  setSubclass,
  setSubrace,
} from '../creator/build-edit';
import { StepIssues, StepView, type StepContext } from '../creator/StepViews';
import { STEPS, issuesByStep, stepIndex, type StepKey } from '../creator/steps';
import { Summary } from '../creator/Summary';

// Конструктор персонажа (этап 4.1, часть Г2; макет design/d1/04-creator.html): шаги
// слева, шаг в центре, сводка справа. Черновик — в user.db через API (часть В):
// правка сохраняется сама (PATCH), живой расчёт — `/preview`. Числа — только из движка.

/** Пауза после правки до сохранения черновика, мс. */
const SAVE_DELAY = 500;

export function CharacterCreator() {
  const { id = '' } = useParams();
  const api = useApi();
  const character = useQuery({
    queryKey: ['character', id],
    queryFn: () => api.character(id),
    staleTime: 0,
    gcTime: 0,
  });
  const catalog = useQuery({ queryKey: ['creator-catalog'], queryFn: () => api.creatorCatalog() });

  if (character.isError || catalog.isError) {
    return (
      <Screen toolbar={<Toolbar back={{ to: '/characters', label: 'Мои персонажи' }} />}>
        <QueryError error={(character.error ?? catalog.error) as Error} />
      </Screen>
    );
  }
  if (!character.data || !catalog.data) {
    return (
      <Screen toolbar={<Toolbar back={{ to: '/characters', label: 'Мои персонажи' }} />}>
        <Skeleton lines={8} label="Загрузка черновика" />
      </Screen>
    );
  }
  if (character.data.character.status !== 'draft') {
    return (
      <Screen toolbar={<Toolbar back={{ to: '/characters', label: 'Мои персонажи' }} />}>
        <ErrorBlock title="Персонаж уже готов">
          Конструктор открывает только черновики. Повышение уровня — этап 4.2.
        </ErrorBlock>
      </Screen>
    );
  }
  return <CreatorEditor id={id} loaded={character.data} catalog={catalog.data} />;
}

type Confirm = { title: string; items: string[]; label: string; onConfirm: () => void };

function CreatorEditor({
  id,
  loaded,
  catalog,
}: {
  id: string;
  loaded: CharacterResponse;
  catalog: CreatorCatalogResponse;
}) {
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [build, setBuild] = useState(() => loaded.character.build as CharacterBuild);
  const [details, setDetails] = useState<CharacterDetails>(() => loaded.character.details);
  const [portraitUpdatedAt, setPortraitUpdatedAt] = useState(
    () => loaded.character.portraitUpdatedAt,
  );
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fresh = !build.race && build.levels.length === 0 && !build.background;
  const [visited, setVisited] = useState<ReadonlySet<StepKey>>(
    () => new Set(fresh ? [] : STEPS.slice(0, -1).map((step) => step.key)),
  );

  const current = Math.min(STEPS.length - 1, Math.max(0, Number(params.get('step') ?? 1) - 1));
  const step = STEPS[current] ?? STEPS[0];

  // Живой расчёт: тот же движок на сервере; пока считается — прошлый ответ.
  const buildJson = JSON.stringify(build);
  const preview = useQuery({
    queryKey: ['creator-preview', id, buildJson],
    queryFn: () => api.previewCharacter(id, build),
    placeholderData: keepPreviousData,
    gcTime: 30_000,
  });
  const result = preview.data ? (preview.data.result as EngineResult) : null;
  const sheet: CharacterSheet | null = result?.sheet ?? null;
  const issues = useMemo(() => result?.issues ?? [], [result]);
  const names = preview.data?.names ?? loaded.names;
  const byStep = useMemo(() => issuesByStep(issues, sheet?.choices ?? []), [issues, sheet]);

  // Сохранение черновика (сборка и описание): после паузы в правках — PATCH; при уходе
  // с экрана — сразу, и список «Моих персонажей» обновляется, когда запись дошла.
  type Draft = { build: CharacterBuild; details: CharacterDetails };
  const draftJson = JSON.stringify({ build, details });
  const [savedJson, setSavedJson] = useState(() =>
    JSON.stringify({ build: loaded.character.build, details: loaded.character.details }),
  );
  const latest = useRef({ build, details, draftJson, savedJson });
  useEffect(() => {
    latest.current = { build, details, draftJson, savedJson };
  }, [build, details, draftJson, savedJson]);
  const save = useMutation({
    mutationFn: (next: Draft) => api.updateCharacter(id, next.build, next.details),
    onSuccess: async (_data, next) => {
      setSavedJson(JSON.stringify(next));
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
    },
  });
  const saveNow = save.mutate;
  useEffect(() => {
    if (draftJson === savedJson) return;
    const timer = window.setTimeout(() => saveNow({ build, details }), SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [build, details, draftJson, savedJson, saveNow]);
  useEffect(
    () => () => {
      const { build: last, details: lastDetails, draftJson: lastJson } = latest.current;
      if (lastJson !== latest.current.savedJson) {
        void api
          .updateCharacter(id, last, lastDetails)
          .then(() => queryClient.invalidateQueries({ queryKey: ['characters'] }));
      }
    },
    [api, id, queryClient],
  );
  const saveState =
    save.isError && !save.isPending
      ? 'error'
      : draftJson !== savedJson || save.isPending
        ? 'saving'
        : 'saved';

  // «Завершить» (часть Г3): дописать черновик, если есть несохранённое, затем `/finalize`;
  // дальше — лист персонажа.
  const finalize = useMutation({
    mutationFn: async () => {
      const { build: last, details: lastDetails, draftJson: lastJson } = latest.current;
      if (lastJson !== latest.current.savedJson || save.isPending) {
        await api.updateCharacter(id, last, lastDetails);
        latest.current.savedJson = lastJson;
        setSavedJson(lastJson);
      }
      return api.finalizeCharacter(id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
      await queryClient.invalidateQueries({ queryKey: ['character', id] });
      void navigate(`/characters/${encodeURIComponent(id)}`);
    },
    onError: (error) => setFinalizeError(error.message),
  });

  const heading = useRef<HTMLHeadingElement>(null);
  const goToIndex = useCallback(
    (index: number) => {
      setVisited((prev) => new Set([...prev, STEPS[current]?.key ?? 'basics']));
      setParams({ step: String(index + 1) }, { replace: true });
    },
    [current, setParams],
  );
  useEffect(() => {
    heading.current?.focus();
  }, [current]);

  const closeToast = useCallback(() => setToast(null), []);
  const update = useCallback((change: (build: CharacterBuild) => CharacterBuild) => {
    setBuild((prev) => change(prev));
  }, []);
  const updateDetails = useCallback((change: Partial<CharacterDetails>) => {
    setDetails((prev) => ({ ...prev, ...change }));
  }, []);
  const portraitChanged = useCallback(
    async (updatedAt: string | null) => {
      setPortraitUpdatedAt(updatedAt);
      // Предупреждение «нет портрета» добавляет сервер — пересчитать проверку.
      await queryClient.invalidateQueries({ queryKey: ['creator-preview', id] });
      await queryClient.invalidateQueries({ queryKey: ['characters'] });
    },
    [id, queryClient],
  );

  /** Смена с подтверждением: что пропадёт — списком (Решения Д1). */
  const withConfirm = (title: string, items: string[], label: string, apply: () => void) => {
    if (items.length === 0) apply();
    else setConfirm({ title, items, label, onConfirm: apply });
  };
  const choices = sheet?.choices ?? [];
  const ctx: StepContext = {
    build,
    update,
    preview: preview.data,
    catalog,
    sheet,
    issues,
    names,
    characterId: id,
    details,
    updateDetails,
    portraitUpdatedAt,
    portraitChanged,
    goTo: (key) => goToIndex(stepIndex(key)),
    changeRace: (race: CatalogRef | null) => {
      if (race?.id === build.race?.id) return;
      withConfirm('Сменить расу?', raceResetList(build, choices, names), 'Да, сменить расу', () =>
        update((b) => setRace(b, race)),
      );
    },
    changeSubrace: (subrace) => update((b) => setSubrace(b, subrace)),
    changeClass: (cls) => {
      if (cls?.id === build.levels[0]?.class.id) return;
      withConfirm(
        'Сменить класс?',
        classResetList(build, choices, names),
        'Да, сменить класс',
        () => update((b) => setClass(b, cls)),
      );
    },
    changeSubclass: (subclass) => update((b) => setSubclass(b, subclass)),
    changeBackground: (background) => {
      if (background?.id === build.background?.id) return;
      withConfirm(
        'Сменить предысторию?',
        backgroundResetList(build, choices),
        'Да, сменить предысторию',
        () => update((b) => setBackground(b, background)),
      );
    },
  };

  const items: StepItem[] = STEPS.map((s) => {
    const errors = (byStep.get(s.key) ?? []).filter((issue) => issue.severity === 'error');
    const seen = visited.has(s.key);
    const state =
      s.key === 'review'
        ? 'todo'
        : errors.length > 0
          ? seen
            ? 'error'
            : 'todo'
          : seen
            ? 'done'
            : 'todo';
    return { title: s.title, state };
  });
  const done = items.filter((item) => item.state === 'done').length;
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const isLast = current === STEPS.length - 1;
  const finalizeReason = !result
    ? 'Проверка ещё считается'
    : errorCount > 0
      ? `Сначала исправьте ошибки: ${errorCount}`
      : !result.canFinalize
        ? 'Ручной режим каталога: завершить нельзя'
        : undefined;

  return (
    <Screen
      className="creator-screen"
      toolbar={
        <Toolbar
          back={{ to: '/characters', label: 'Мои персонажи' }}
          path={[build.name.trim() || 'Новый персонаж', 'Черновик']}
          actions={
            <Button
              icon="check"
              loading={save.isPending}
              onClick={() =>
                save.mutate(
                  { build, details },
                  {
                    onSuccess: () => setToast('Черновик сохранён в «Моих персонажах».'),
                  },
                )
              }
            >
              Сохранить черновик
            </Button>
          }
        />
      }
    >
      <div className="creator-layout">
        <aside className="creator-steps">
          <span className="eyebrow">Создание персонажа</span>
          <h2>Персонаж</h2>
          <Steps label="Шаги создания" steps={items} current={current} onSelect={goToIndex} />
          <Button
            variant="quiet"
            className="creator-steps__cancel"
            onClick={() => setDeleting(true)}
          >
            Отмена создания
          </Button>
        </aside>
        <main className="creator-main" aria-busy={preview.isFetching || undefined}>
          <span className="eyebrow">
            Шаг {String(current + 1).padStart(2, '0')} / {STEPS.length}
          </span>
          <h1 ref={heading} tabIndex={-1} data-testid="step-heading">
            {step.heading}
          </h1>
          {preview.isError && <QueryError error={preview.error} />}
          {step.key !== 'review' && <StepIssues issues={byStep.get(step.key) ?? []} />}
          <StepView step={step.key} ctx={ctx} />
        </main>
        <Summary
          characterId={id}
          portraitUpdatedAt={portraitUpdatedAt}
          sheet={sheet}
          names={names}
          errors={errorCount}
        />
      </div>
      <footer className="creator-footer">
        <Button disabled={current === 0} onClick={() => goToIndex(current - 1)}>
          ← Назад
        </Button>
        <StepProgress done={done} total={STEPS.length} />
        <span className="creator-footer__save" role="status" data-testid="save-state">
          {saveState === 'saving'
            ? 'Сохраняется…'
            : saveState === 'error'
              ? 'Не сохранено — повторите'
              : 'Черновик сохранён'}
        </span>
        {isLast ? (
          <Button
            variant="primary"
            icon="check"
            data-testid="finalize"
            loading={finalize.isPending}
            disabledReason={finalizeReason}
            error={finalizeError ?? undefined}
            onClick={() => {
              setFinalizeError(null);
              finalize.mutate();
            }}
          >
            Завершить
          </Button>
        ) : (
          <Button variant="primary" onClick={() => goToIndex(current + 1)}>
            Дальше →
          </Button>
        )}
      </footer>
      <ConfirmDialog
        title={confirm?.title ?? ''}
        open={confirm !== null}
        confirmLabel={confirm?.label ?? ''}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.onConfirm();
          setConfirm(null);
        }}
      >
        <p>Будут сброшены сделанные выборы:</p>
        <ul data-testid="reset-list">
          {confirm?.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </ConfirmDialog>
      <ConfirmDialog
        title="Отменить создание?"
        open={deleting}
        confirmLabel="Да, удалить черновик"
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          latest.current.savedJson = latest.current.draftJson;
          void api.deleteCharacter(id).then(async () => {
            await queryClient.invalidateQueries({ queryKey: ['characters'] });
            void navigate('/characters');
          });
        }}
      >
        <p>Черновик «{build.name.trim() || 'Без имени'}» будет удалён из «Моих персонажей».</p>
      </ConfirmDialog>
      {toast && <Toast onClose={closeToast}>{toast}</Toast>}
    </Screen>
  );
}
