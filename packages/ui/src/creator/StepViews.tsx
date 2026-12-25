import {
  POINT_BUY_COST,
  type CatalogRef,
  type CharacterBuild,
  type CharacterSheet,
  type Issue,
} from '@koster/rules';
import type {
  CharacterDetails,
  CharacterPreviewResponse,
  CreatorCatalogResponse,
} from '@koster/shared';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '../components/Button';
import { Badge, EmptyState } from '../components/Feedback';
import {
  NumberStepper,
  Radio,
  SearchField,
  SelectField,
  TextAreaField,
  TextField,
} from '../components/Fields';
import { Icon } from '../components/Icon';
import {
  ABILITY_ORDER,
  CASTING_KIND_TEXT,
  LOCATION_TEXT,
  abilityName,
  nameOf,
  signed,
  sizeName,
} from '../characters/sheet-format';
import {
  addLevel,
  undoLevel,
  setSubclass,
  answerOf,
  setAnswer,
  type SheetChoice,
} from './build-edit';
import { ChoiceField } from './ChoiceField';
import { ALIGNMENTS, STEPS, choiceStep, issueStep, type StepKey } from './steps';
import { NumberTip } from './Summary';
import { PortraitPicker } from './PortraitPicker';

// Содержимое 13 шагов (макет 04-creator.html). Числа — только из ответа движка;
// здесь — ввод игрока и показ листа.

export interface StepContext {
  build: CharacterBuild;
  update: (change: (build: CharacterBuild) => CharacterBuild) => void;
  preview: CharacterPreviewResponse | undefined;
  catalog: CreatorCatalogResponse;
  sheet: CharacterSheet | null;
  issues: readonly Issue[];
  names: Record<string, string>;
  changeRace: (race: CatalogRef | null) => void;
  changeSubrace: (subrace: CatalogRef | null) => void;
  changeClass: (cls: CatalogRef | null) => void;
  changeBackground: (background: CatalogRef | null) => void;
  goTo: (step: StepKey) => void;
  characterId: string;
  /** Описание персонажа (часть Г3): сохраняется вместе со сборкой. */
  details: CharacterDetails;
  updateDetails: (change: Partial<CharacterDetails>) => void;
  /** Время изменения портрета; `null` — портрета нет. */
  portraitUpdatedAt: string | null;
  portraitChanged: (updatedAt: string | null) => Promise<void>;
}

const refOf = (item: { id: string; revision: number }): CatalogRef => ({
  id: item.id,
  revision: item.revision,
});

/** Сообщения движка для поля: ошибки по `path`. */
function messagesFor(issues: readonly Issue[], path: string): string | undefined {
  const found = issues.filter((issue) => issue.path === path && issue.severity === 'error');
  return found.length > 0 ? found.map((issue) => issue.message).join('. ') : undefined;
}

/** Ошибки и предупреждения шага — списком над полями. */
export function StepIssues({ issues }: { issues: readonly Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="step-issues" aria-label="Что исправить на этом шаге">
      {issues.map((issue, index) => (
        <li key={`${issue.code}-${index}`} className={`is-${issue.severity}`}>
          <span aria-hidden="true">{issue.severity === 'error' ? '!' : '?'}</span>
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

/** Выборы движка, относящиеся к шагу. */
function StepChoices({ ctx, step }: { ctx: StepContext; step: StepKey }) {
  const choices = (ctx.sheet?.choices ?? []).filter((choice) => choiceStep(choice) === step);
  if (choices.length === 0) return null;
  return (
    <div className="step-choices">
      {choices.map((choice) => (
        <ChoiceBlock key={choice.id} ctx={ctx} choice={choice} />
      ))}
    </div>
  );
}

function ChoiceBlock({ ctx, choice }: { ctx: StepContext; choice: SheetChoice }) {
  const options = ctx.preview?.choiceOptions[choice.id] ?? [];
  const source = ctx.names[choice.sourceId] ?? choice.sourceId;
  return (
    <section className="choice-block">
      <span className="eyebrow">
        {source}
        {choice.buildLevel && choice.buildLevel > 1 ? ` · уровень ${choice.buildLevel}` : ''}
      </span>
      <ChoiceField
        choice={choice}
        options={options}
        value={answerOf(ctx.build, choice.id)}
        error={messagesFor(ctx.issues, `choices.${choice.id}`)}
        onChange={(values) =>
          ctx.update((build) => setAnswer(build, choice.id, values, choice.buildLevel))
        }
      />
    </section>
  );
}

/**
 * Список объектов каталога с поиском: переключатели (стрелки — по списку), справа —
 * подробности выбранного.
 */
function PickList<T extends { id: string; revision: number; name: string; sourceIds: string[] }>({
  legend,
  items,
  selected,
  onPick,
  detail,
  testId,
}: {
  legend: string;
  items: readonly T[];
  selected: string | null;
  onPick: (item: T) => void;
  detail: ReactNode;
  testId: string;
}) {
  const [query, setQuery] = useState('');
  const name = useId();
  const needle = query.trim().toLocaleLowerCase('ru');
  // Одинаковые названия из разных книг (хобгоблин VGM, MPMM, RLW) — с кодом книги.
  const labelOf = (item: T) =>
    items.some((other) => other.name === item.name && other.id !== item.id)
      ? `${item.name} (${item.sourceIds.join(', ').toUpperCase()})`
      : item.name;
  const visible = items.filter(
    (item) =>
      needle === '' || item.name.toLocaleLowerCase('ru').includes(needle) || item.id === selected,
  );
  return (
    <div className="pick-layout">
      <fieldset className="pick-list" data-testid={testId}>
        <legend>
          {legend} <span className="caption">{items.length} вариантов</span>
        </legend>
        {items.length > 12 && (
          <SearchField
            label={`Поиск: ${legend}`}
            placeholder="Название…"
            value={query}
            onChange={setQuery}
          />
        )}
        <div className="pick-list__items">
          {visible.map((item) => (
            <label key={item.id} className={item.id === selected ? 'pick is-selected' : 'pick'}>
              <input
                type="radio"
                name={name}
                checked={item.id === selected}
                onChange={() => onPick(item)}
              />
              <span>{labelOf(item)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pick-detail">{detail}</div>
    </div>
  );
}

function FeatureList({ ctx, sourceIds }: { ctx: StepContext; sourceIds: string[] }) {
  const features = (ctx.sheet?.features ?? []).filter((f) => sourceIds.includes(f.sourceId));
  if (features.length === 0) return null;
  return (
    <>
      <h3>Полученные особенности</h3>
      <ul className="plain-list">
        {features.map((feature) => (
          <li key={`${feature.sourceId}-${feature.key}`}>{feature.name}</li>
        ))}
      </ul>
    </>
  );
}

function BasicsStep({ ctx }: { ctx: StepContext }) {
  return (
    <div className="form-grid">
      <TextField
        label="Имя персонажа"
        maxLength={80}
        value={ctx.build.name}
        error={messagesFor(ctx.issues, 'name')}
        onChange={(event) => {
          const name = event.target.value;
          ctx.update((build) => ({ ...build, name }));
        }}
      />
      <TextField
        label="Имя игрока"
        maxLength={80}
        value={ctx.build.playerName}
        error={messagesFor(ctx.issues, 'playerName')}
        onChange={(event) => {
          const playerName = event.target.value;
          ctx.update((build) => ({ ...build, playerName }));
        }}
      />
      <p className="caption form-grid__wide">
        Источники — все официальные книги D&D 5e 2014. На шаге «Класс» можно добавить до 20 уровней
        и совмещать классы.
      </p>
    </div>
  );
}

function RaceStep({ ctx }: { ctx: StepContext }) {
  const race = ctx.catalog.races.find((r) => r.id === ctx.build.race?.id) ?? null;
  const sheet = ctx.sheet;
  return (
    <PickList
      legend="Расы"
      testId="race-list"
      items={ctx.catalog.races}
      selected={race?.id ?? null}
      onPick={(item) => ctx.changeRace(refOf(item))}
      detail={
        race ? (
          <>
            <h2>{race.name}</h2>
            <p className="caption">Книги: {race.sourceIds.join(', ') || '—'}</p>
            {race.variants.length > 0 && (
              <SelectField
                label="Разновидность"
                value={ctx.build.subrace?.id ?? ''}
                error={messagesFor(ctx.issues, 'subrace')}
                onChange={(event) => {
                  const variant = race.variants.find((v) => v.id === event.target.value);
                  ctx.changeSubrace(variant ? refOf(variant) : null);
                }}
              >
                <option value="">— без разновидности —</option>
                {race.variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.name}
                  </option>
                ))}
              </SelectField>
            )}
            {sheet && (
              <dl className="facts">
                <dt>Размер</dt>
                <dd>{sizeName(sheet.size)}</dd>
                {sheet.speed.walk && (
                  <>
                    <dt>Скорость</dt>
                    <dd>
                      <NumberTip value={sheet.speed.walk} text={`${sheet.speed.walk.total} фт.`} />
                    </dd>
                  </>
                )}
                {Object.entries(sheet.senses).map(([key, sense]) => (
                  <span key={key} className="facts__row">
                    <dt>{sense.label}</dt>
                    <dd>
                      <NumberTip value={sense} text={`${sense.total} фт.`} />
                    </dd>
                  </span>
                ))}
              </dl>
            )}
            <FeatureList
              ctx={ctx}
              sourceIds={[race.id, ...(ctx.build.subrace ? [ctx.build.subrace.id] : [])]}
            />
            <p className="caption">
              Выборы расы — языки, навыки, увеличение характеристик — на своих шагах.
            </p>
          </>
        ) : (
          <EmptyState icon="races" title="Раса не выбрана">
            Выберите расу в списке слева. Разновидность выбирается здесь же.
          </EmptyState>
        )
      }
    />
  );
}

function Progression({ ctx }: { ctx: StepContext }) {
  const { levels } = ctx.build;
  const last = levels.at(-1);
  const [picked, pick] = useState('');
  if (!last) return null;
  const find = (id: string) => ctx.catalog.classes.find((c) => c.id === id);
  const cls = find(picked || last.class.id);
  const counts = [...new Set(levels.map((row) => row.class.id))];
  return (
    <section className="progression">
      <h3>Уровень персонажа · {levels.length} из 20</h3>
      <p>
        {counts
          .map((id) => `${find(id)?.name} ${levels.filter((row) => row.class.id === id).length}`)
          .join(' / ')}
      </p>
      {levels.length < 20 && (
        <>
          <SelectField
            label="Класс следующего уровня"
            value={cls?.id ?? ''}
            onChange={(event) => pick(event.target.value)}
          >
            {ctx.catalog.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {counts.includes(c.id) ? '' : ' · новый класс'}
              </option>
            ))}
          </SelectField>
          {cls && (
            <Button onClick={() => ctx.update((b) => addLevel(b, refOf(cls)))}>
              Добавить уровень
            </Button>
          )}
        </>
      )}
      {levels.length > 1 && (
        <>
          <Button
            variant="quiet"
            onClick={() => ctx.update((b) => undoLevel(b, find(last.class.id)?.subclassLevel ?? 1))}
          >
            Убрать последний уровень
          </Button>
          <details>
            <summary>Порядок уровней</summary>
            <ol>
              {levels.map((row) => (
                <li key={row.level}>{find(row.class.id)?.name}</li>
              ))}
            </ol>
          </details>
        </>
      )}
      <p className="caption">
        После первого уровня хиты прибавляются по среднему значению кости класса с учётом
        Телосложения.
      </p>
    </section>
  );
}

function ClassStep({ ctx }: { ctx: StepContext }) {
  const row = ctx.build.levels[0];
  const cls = ctx.catalog.classes.find((c) => c.id === row?.class.id) ?? null;
  const sheet = ctx.sheet;
  return (
    <PickList
      legend="Классы"
      testId="class-list"
      items={ctx.catalog.classes}
      selected={cls?.id ?? null}
      onPick={(item) => ctx.changeClass(refOf(item))}
      detail={
        cls ? (
          <>
            <h2>{cls.name}</h2>
            <p className="caption">Книги: {cls.sourceIds.join(', ') || '—'}</p>
            <dl className="facts">
              <dt>Кость хитов</dt>
              <dd>к{cls.hitDie}</dd>
              {sheet && (
                <>
                  <dt>Максимум хитов</dt>
                  <dd>
                    <NumberTip value={sheet.hitPoints.max} testId="class-hp" />
                  </dd>
                  <dt>Спасброски</dt>
                  <dd>
                    {ABILITY_ORDER.filter((key) => sheet.savingThrows[key].proficient)
                      .map(abilityName)
                      .join(', ') || '—'}
                  </dd>
                </>
              )}
            </dl>
            <Progression key={cls.id} ctx={ctx} />
            {cls.subclassLevel > ctx.build.levels.filter((l) => l.class.id === cls.id).length && (
              <p className="lock-note">
                <Icon name="lock" size="small" /> {cls.subclassLabel} — на {cls.subclassLevel}-м
                уровне.
              </p>
            )}
            <FeatureList ctx={ctx} sourceIds={[cls.id]} />
          </>
        ) : (
          <EmptyState icon="classes" title="Класс не выбран">
            Класс определяет хиты, владения и особенности.
          </EmptyState>
        )
      }
    />
  );
}

function SubclassStep({ ctx }: { ctx: StepContext }) {
  const ids = [...new Set(ctx.build.levels.map((row) => row.class.id))];
  if (!ids.length) return <ClassSubclass ctx={ctx} classId="" />;
  return (
    <>
      {ids.map((id) => (
        <section key={id}>
          {ids.length > 1 && <h3>{ctx.catalog.classes.find((c) => c.id === id)?.name}</h3>}
          <ClassSubclass ctx={ctx} classId={id} />
        </section>
      ))}
    </>
  );
}
function ClassSubclass({ ctx, classId }: { ctx: StepContext; classId: string }) {
  const rows = ctx.build.levels.filter((r) => r.class.id === classId);
  const row = rows[0];
  const cls = ctx.catalog.classes.find((c) => c.id === row?.class.id) ?? null;
  if (!cls) {
    return (
      <EmptyState icon="lock" title="Сначала выберите класс">
        Подкласс зависит от класса.
        <span className="block-action">
          <Button onClick={() => ctx.goTo('class')}>Открыть шаг «Класс»</Button>
        </span>
      </EmptyState>
    );
  }
  if (cls.subclassLevel > rows.length) {
    return (
      <EmptyState
        icon="lock"
        title={`Откроется на ${cls.subclassLevel}-м уровне`}
        testId="subclass-locked"
      >
        {cls.name}: {cls.subclassLabel.toLocaleLowerCase('ru')} выбирается на {cls.subclassLevel}-м
        уровне. Сейчас этот выбор не нужен.
      </EmptyState>
    );
  }
  const subclasses = ctx.catalog.subclasses.filter((s) => s.classId === cls.id);
  const selected = subclasses.find((s) => s.id === row?.subclass?.id) ?? null;
  return (
    <>
      <StepIssueField
        message={messagesFor(ctx.issues, `levels.${(row?.level ?? 1) - 1}.subclass`)}
      />
      <PickList
        legend={cls.subclassLabel}
        testId="subclass-list"
        items={subclasses}
        selected={selected?.id ?? null}
        onPick={(item) => ctx.update((b) => setSubclass(b, refOf(item), cls.id))}
        detail={
          selected ? (
            <>
              <h2>{selected.name}</h2>
              <p className="caption">Книги: {selected.sourceIds.join(', ') || '—'}</p>
              <FeatureList ctx={ctx} sourceIds={[selected.id]} />
            </>
          ) : (
            <EmptyState icon="classes" title={`${cls.subclassLabel}: не выбран`}>
              {cls.name} выбирает подкласс на уровне {cls.subclassLevel}.
            </EmptyState>
          )
        }
      />
    </>
  );
}

function StepIssueField({ message }: { message: string | undefined }) {
  if (!message) return null;
  return <p className="control__note control__note--error">! {message}</p>;
}

function BackgroundStep({ ctx }: { ctx: StepContext }) {
  const background = ctx.catalog.backgrounds.find((b) => b.id === ctx.build.background?.id) ?? null;
  const sheet = ctx.sheet;
  const skills = sheet
    ? Object.entries(sheet.skills)
        .filter(([, skill]) => skill.total.parts.some((part) => part.sourceId === background?.id))
        .map(([, skill]) => skill.total.label.replace(/^Навык: /, ''))
    : [];
  return (
    <PickList
      legend="Предыстории"
      testId="background-list"
      items={ctx.catalog.backgrounds}
      selected={background?.id ?? null}
      onPick={(item) => ctx.changeBackground(refOf(item))}
      detail={
        background ? (
          <>
            <h2>{background.name}</h2>
            <p className="caption">Книги: {background.sourceIds.join(', ') || '—'}</p>
            {skills.length > 0 && (
              <p>
                Навыки: <b>{skills.join(', ')}</b>
              </p>
            )}
            <FeatureList ctx={ctx} sourceIds={[background.id]} />
            <p className="caption">Инструменты и языки на выбор — на шаге «Владения и языки».</p>
          </>
        ) : (
          <EmptyState icon="backgrounds" title="Предыстория не выбрана">
            Предыстория даёт навыки, инструменты, языки и снаряжение.
          </EmptyState>
        )
      }
    />
  );
}

function AlignmentStep({ ctx }: { ctx: StepContext }) {
  const name = useId();
  return (
    <fieldset className="choice-field">
      <legend>Любое из девяти мировоззрений (раздел 6: рекомендации расы не ограничивают)</legend>
      <div className="choice-field__grid choice-field__grid--3">
        {ALIGNMENTS.map((alignment) => (
          <Radio
            key={alignment}
            name={name}
            label={alignment}
            checked={ctx.build.alignment === alignment}
            onChange={() => ctx.update((build) => ({ ...build, alignment }))}
          />
        ))}
      </div>
    </fieldset>
  );
}

function AbilitiesStep({ ctx }: { ctx: StepContext }) {
  const sheet = ctx.sheet;
  const pointBuy = sheet?.pointBuy ?? null;
  const over = pointBuy !== null && pointBuy.remaining < 0;
  return (
    <>
      <p>Закуп 27 очков. Базовые значения от 8 до 15. Расовые бонусы добавляются после закупа.</p>
      <table className="point-buy">
        <thead>
          <tr>
            <th scope="col">Характеристика</th>
            <th scope="col">Закуп</th>
            <th scope="col">Стоимость</th>
            <th scope="col">Бонусы</th>
            <th scope="col">Итог</th>
            <th scope="col">Мод.</th>
          </tr>
        </thead>
        <tbody>
          {ABILITY_ORDER.map((key) => {
            const base = ctx.build.abilities.base[key] ?? 8;
            const ability = sheet?.abilities[key];
            return (
              <tr key={key} data-ability={key}>
                <th scope="row">{abilityName(key)}</th>
                <td>
                  <NumberStepper
                    label={`${abilityName(key)}: закуп`}
                    value={base}
                    min={8}
                    max={15}
                    error={messagesFor(ctx.issues, `abilities.base.${key}`)}
                    onChange={(value) =>
                      ctx.update((build) => ({
                        ...build,
                        abilities: {
                          ...build.abilities,
                          base: { ...build.abilities.base, [key]: value },
                        },
                      }))
                    }
                  />
                </td>
                <td className="num">{POINT_BUY_COST[base] ?? '—'}</td>
                <td className="caption">
                  {ability?.score.parts
                    .slice(1)
                    .map((part) => `${signed(part.value)} ${part.label}`)
                    .join(', ') || '—'}
                </td>
                <td className="num">
                  {ability ? <NumberTip value={ability.score} testId={`ability-${key}`} /> : '—'}
                </td>
                <td className="num">{ability ? signed(ability.modifier) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pointBuy && (
        <p
          className={over ? 'point-counter is-error' : 'point-counter'}
          aria-live="polite"
          data-testid="point-counter"
        >
          {over && <span aria-hidden="true">! </span>}
          Осталось {pointBuy.remaining} из {pointBuy.budget} очков
        </p>
      )}
      <StepChoices ctx={ctx} step="abilities" />
    </>
  );
}

function ProficienciesStep({ ctx }: { ctx: StepContext }) {
  const sheet = ctx.sheet;
  const given = sheet
    ? [
        ...sheet.proficiencies.languages.map((p) => p.value),
        ...sheet.proficiencies.tools.map((p) => p.value),
        ...sheet.proficiencies.vehicles.map((p) => p.value),
      ]
    : [];
  return (
    <>
      {!ctx.build.background && (
        <p className="lock-note">
          <Icon name="lock" size="small" /> Сначала выберите предысторию: она тоже даёт навыки и
          языки, иначе дубликаты не видны.{' '}
          <Button variant="quiet" onClick={() => ctx.goTo('background')}>
            Открыть предысторию
          </Button>
        </p>
      )}
      <StepChoices ctx={ctx} step="proficiencies" />
      {sheet && (
        <div className="given">
          <h3>Дано автоматически</h3>
          <p>
            <b>Доспехи:</b> {sheet.proficiencies.armor.map((p) => p.value).join(', ') || '—'}
            <br />
            <b>Оружие:</b> {sheet.proficiencies.weapons.map((p) => p.value).join(', ') || '—'}
            <br />
            <b>Языки, инструменты, транспорт:</b> {given.join(', ') || '—'}
          </p>
        </div>
      )}
    </>
  );
}

function FeaturesStep({ ctx }: { ctx: StepContext }) {
  const choices = (ctx.sheet?.choices ?? []).filter((c) => choiceStep(c) === 'features');
  const features = ctx.sheet?.features ?? [];
  return (
    <>
      {choices.length === 0 && (
        <p className="muted" data-testid="no-feature-choices">
          У выбранных расы, класса и предыстории нет особенностей с выбором.
        </p>
      )}
      <StepChoices ctx={ctx} step="features" />
      {features.length > 0 && (
        <>
          <h3>Все особенности персонажа</h3>
          <ul className="plain-list plain-list--columns">
            {features.map((feature) => (
              <li key={`${feature.sourceId}-${feature.key}`}>
                {feature.name}{' '}
                <span className="caption">· {nameOf(ctx.names, feature.sourceId)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function EquipmentStep({ ctx }: { ctx: StepContext }) {
  const name = useId();
  const mode = ctx.build.equipment.mode;
  const sheet = ctx.sheet;
  const setMode = (next: 'standard' | 'gold') =>
    ctx.update((build) => ({
      ...build,
      equipment: {
        ...build.equipment,
        mode: next,
        goldGp: next === 'gold' ? (build.equipment.goldGp ?? 0) : null,
      },
    }));
  return (
    <>
      <fieldset className="choice-field">
        <legend>Как получить снаряжение</legend>
        <Radio
          name={name}
          label="Снаряжение класса и предыстории"
          checked={mode === 'standard'}
          onChange={() => setMode('standard')}
        />
        <Radio
          name={name}
          label="Стартовое золото вместо снаряжения"
          hint="Бросок кубиков — за столом; введите выпавшую сумму"
          checked={mode === 'gold'}
          onChange={() => setMode('gold')}
        />
      </fieldset>
      {mode === 'gold' && (
        <label className="field-inline">
          <span>Брошенное золото, зм</span>
          <NumberStepper
            label="Стартовое золото, зм"
            value={ctx.build.equipment.goldGp ?? 0}
            min={0}
            max={999}
            error={
              messagesFor(ctx.issues, 'equipment.goldGp') ??
              messagesFor(ctx.issues, 'equipment.mode')
            }
            onChange={(goldGp) =>
              ctx.update((build) => ({ ...build, equipment: { ...build.equipment, goldGp } }))
            }
          />
        </label>
      )}
      <StepChoices ctx={ctx} step="equipment" />
      {sheet && sheet.inventory.length > 0 && (
        <>
          <h3>Получится</h3>
          <table className="inventory-table">
            <thead>
              <tr>
                <th scope="col">Предмет</th>
                <th scope="col">Кол-во</th>
                <th scope="col">Где</th>
              </tr>
            </thead>
            <tbody>
              {sheet.inventory.map((item, index) => (
                <tr key={`${item.itemId ?? item.name}-${index}`}>
                  <td>{item.name}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="caption">{LOCATION_TEXT[item.location] ?? item.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            КД: <NumberTip value={sheet.armorClass} /> · Деньги: {sheet.coins.gp} зм
            {sheet.coins.sp ? `, ${sheet.coins.sp} см` : ''}
            {sheet.coins.cp ? `, ${sheet.coins.cp} мм` : ''}
          </p>
        </>
      )}
    </>
  );
}

function SpellsStep({ ctx }: { ctx: StepContext }) {
  const sheet = ctx.sheet;
  const choices = (sheet?.choices ?? []).filter((c) => choiceStep(c) === 'spells');
  const sources = sheet?.spellcasting ?? [];
  if (choices.length === 0 && sources.length === 0) {
    const cls = sheet?.classes[0];
    return (
      <EmptyState icon="spells" title="Заклинания не требуются" testId="no-spells">
        {cls
          ? `${nameOf(ctx.names, cls.classId)} на этом уровне не получает заклинаний.`
          : 'Сначала выберите класс и расу: заклинания дают они.'}
        <span className="block-action">
          <Button variant="primary" onClick={() => ctx.goTo('portrait')}>
            Продолжить без заклинаний
          </Button>
        </span>
      </EmptyState>
    );
  }
  return (
    <>
      {sources.map((source) => (
        <div key={source.key} className="casting-card">
          <h3>{source.title}</h3>
          <p className="caption">
            {CASTING_KIND_TEXT[source.kind] ?? source.kind}
            {source.ability ? ` · ${abilityName(source.ability)}` : ''}
          </p>
          <dl className="facts facts--row">
            {source.saveDc && (
              <>
                <dt>Сл спасброска</dt>
                <dd>
                  <NumberTip value={source.saveDc} testId={`dc-${source.key}`} />
                </dd>
              </>
            )}
            {source.attackBonus && (
              <>
                <dt>Атака</dt>
                <dd>
                  <NumberTip value={source.attackBonus} text={signed(source.attackBonus.total)} />
                </dd>
              </>
            )}
            {source.prepared && (
              <>
                <dt>Подготовить</dt>
                <dd>
                  <NumberTip value={source.prepared} />
                </dd>
              </>
            )}
          </dl>
        </div>
      ))}
      {sheet && sheet.spellSlots.some((n) => n > 0) && (
        <p>
          Ячейки:{' '}
          {sheet.spellSlots
            .map((count, index) => (count > 0 ? `${index + 1}-й круг — ${count}` : null))
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      <StepChoices ctx={ctx} step="spells" />
    </>
  );
}

/** Поля описания: подпись, ключ, длина (как в `characterDetailsSchema`). */
const DETAIL_SHORT = [
  ['Возраст', 'age'],
  ['Рост', 'height'],
  ['Вес', 'weight'],
] as const;
const DETAIL_LONG = [
  ['Черты характера', 'traits'],
  ['Идеалы', 'ideals'],
  ['Привязанности', 'bonds'],
  ['Слабости', 'flaws'],
] as const;

function PortraitStep({ ctx }: { ctx: StepContext }) {
  const { details, updateDetails } = ctx;
  return (
    <div className="portrait-step">
      <PortraitPicker
        characterId={ctx.characterId}
        updatedAt={ctx.portraitUpdatedAt}
        onChanged={ctx.portraitChanged}
      />
      <div className="portrait-step__look">
        <TextAreaField
          label="Внешность"
          placeholder="Своими словами"
          maxLength={4000}
          value={details.appearance}
          onChange={(event) => updateDetails({ appearance: event.target.value })}
        />
        <div className="portrait-step__sizes">
          {DETAIL_SHORT.map(([label, key]) => (
            <TextField
              key={key}
              label={label}
              maxLength={40}
              value={details[key]}
              onChange={(event) => updateDetails({ [key]: event.target.value })}
            />
          ))}
        </div>
      </div>
      <div className="portrait-step__traits">
        {DETAIL_LONG.map(([label, key]) => (
          <TextAreaField
            key={key}
            label={label}
            rows={3}
            maxLength={4000}
            value={details[key]}
            onChange={(event) => updateDetails({ [key]: event.target.value })}
          />
        ))}
      </div>
      <TextAreaField
        className="portrait-step__wide"
        label="История"
        placeholder="История вашего персонажа"
        rows={6}
        maxLength={20000}
        value={details.backstory}
        onChange={(event) => updateDetails({ backstory: event.target.value })}
      />
      <p className="caption portrait-step__wide">
        Описание и портрет необязательны и сохраняются вместе с черновиком.
      </p>
    </div>
  );
}

/**
 * Проверка (раздел 20 документа движка): ошибки движка блокируют «Завершить»,
 * предупреждения — нет. Группы — по шагам, у каждой — переход к шагу.
 */
function ReviewStep({ ctx }: { ctx: StepContext }) {
  const issues = ctx.issues;
  const choices = ctx.sheet?.choices ?? [];
  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');
  const groups = STEPS.map((step) => ({
    step,
    items: [...errors, ...warnings].filter((issue) => issueStep(issue, choices) === step.key),
  })).filter((group) => group.items.length > 0);
  const sheet = ctx.sheet;
  const ready = ctx.preview !== undefined && errors.length === 0;
  return (
    <div className="review" data-testid="review">
      <p>Красные строки требуют исправления. Предупреждения можно оставить.</p>
      <div
        className={`review__verdict ${ready ? 'is-ready' : 'is-blocked'}`}
        role="status"
        data-testid="review-verdict"
      >
        <Icon name={ready ? 'check' : 'lock'} />
        <div>
          <strong>
            {ctx.preview === undefined
              ? 'Проверка считается…'
              : ready
                ? 'Персонаж готов'
                : `Нельзя завершить: ошибок — ${errors.length}`}
          </strong>
          <p className="caption">
            {ready
              ? `Нажмите «Завершить» внизу экрана. Предупреждений: ${warnings.length}.`
              : `Исправьте ошибки на шагах ниже. Предупреждений: ${warnings.length}.`}
          </p>
        </div>
        <span className="review__badges">
          <Badge tone={errors.length > 0 ? 'error' : 'success'}>Ошибок: {errors.length}</Badge>{' '}
          <Badge tone="warning">Предупреждений: {warnings.length}</Badge>
        </span>
      </div>
      {sheet && (
        <ul className="review-list review-list--auto">
          <li className="is-ok">
            <span aria-hidden="true">✓</span> Автоматически: общий уровень {sheet.level}, бонус
            мастерства {signed(sheet.proficiencyBonus.total)}.
          </li>
        </ul>
      )}
      {groups.map(({ step, items }) => {
        const blocking = items.some((issue) => issue.severity === 'error');
        return (
          <section
            key={step.key}
            className={`review-group ${blocking ? 'is-error' : 'is-warning'}`}
            aria-label={`Шаг «${step.title}»`}
            data-testid={`review-group-${step.key}`}
          >
            <header className="review-group__head">
              <h3>
                <span aria-hidden="true">{blocking ? '!' : '△'}</span>{' '}
                {step.key === 'review'
                  ? 'Общее'
                  : blocking
                    ? `Не завершён шаг «${step.title}»`
                    : `Шаг «${step.title}»`}
              </h3>
              {step.key !== 'review' && (
                <Button variant="quiet" onClick={() => ctx.goTo(step.key)}>
                  К шагу «{step.title}» →
                </Button>
              )}
            </header>
            <ul className="review-list">
              {items.map((issue, index) => (
                <li key={`${issue.code}-${index}`} className={`is-${issue.severity}`}>
                  <span className="visually-hidden">
                    {issue.severity === 'error' ? 'Ошибка: ' : 'Предупреждение: '}
                  </span>
                  {issue.message}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function StepView({ step, ctx }: { step: StepKey; ctx: StepContext }) {
  switch (step) {
    case 'basics':
      return <BasicsStep ctx={ctx} />;
    case 'race':
      return <RaceStep ctx={ctx} />;
    case 'class':
      return <ClassStep ctx={ctx} />;
    case 'subclass':
      return <SubclassStep ctx={ctx} />;
    case 'background':
      return <BackgroundStep ctx={ctx} />;
    case 'alignment':
      return <AlignmentStep ctx={ctx} />;
    case 'abilities':
      return <AbilitiesStep ctx={ctx} />;
    case 'proficiencies':
      return <ProficienciesStep ctx={ctx} />;
    case 'features':
      return <FeaturesStep ctx={ctx} />;
    case 'equipment':
      return <EquipmentStep ctx={ctx} />;
    case 'spells':
      return <SpellsStep ctx={ctx} />;
    case 'portrait':
      return <PortraitStep ctx={ctx} />;
    case 'review':
      return <ReviewStep ctx={ctx} />;
  }
}
