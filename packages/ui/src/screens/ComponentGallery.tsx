import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button';
import {
  Badge,
  EmptyState,
  ErrorBlock,
  ObjectCard,
  Skeleton,
  Tag,
  Toast,
} from '../components/Feedback';
import {
  Checkbox,
  MultiChoice,
  NumberStepper,
  Radio,
  SearchField,
  SelectField,
  Switch,
  TextField,
} from '../components/Fields';
import { ConfirmDialog, Modal, Tooltip } from '../components/Overlays';
import { Screen, Toolbar } from '../components/Screen';
import { Tabs } from '../components/Tabs';

// Образцы базовых компонентов и их состояний — как матрица design/d1/components.html.
// Наведение, нажатие и фокус включены принудительно (`data-state`), остальные —
// настоящими свойствами компонентов. Значения в образцах — подписи, не данные персонажа.

type State = 'normal' | 'hover' | 'pressed' | 'focus' | 'disabled' | 'error' | 'loading';

const STATES: { id: State; label: string }[] = [
  { id: 'normal', label: 'Обычное' },
  { id: 'hover', label: 'Наведение' },
  { id: 'pressed', label: 'Нажатие' },
  { id: 'focus', label: 'Фокус' },
  { id: 'disabled', label: 'Недоступно' },
  { id: 'error', label: 'Ошибка' },
  { id: 'loading', label: 'Загрузка' },
];

const REASON = 'Нет данных источника';
const ERROR = 'Проверьте значение';

function stateProps(state: State) {
  return {
    disabledReason: state === 'disabled' ? REASON : undefined,
    error: state === 'error' ? ERROR : undefined,
    loading: state === 'loading',
    'data-force': ['hover', 'pressed', 'focus'].includes(state) ? state : undefined,
  };
}

const noop = () => undefined;

const ROWS: { title: string; render: (state: State) => ReactNode }[] = [
  {
    title: 'Кнопка / основная',
    render: (s) => (
      <Button variant="primary" {...stateProps(s)}>
        Сохранить
      </Button>
    ),
  },
  {
    title: 'Кнопка / второстепенная',
    render: (s) => <Button {...stateProps(s)}>Сохранить</Button>,
  },
  {
    title: 'Кнопка / опасная',
    render: (s) => (
      <Button variant="danger" {...stateProps(s)}>
        Удалить
      </Button>
    ),
  },
  {
    title: 'Кнопка / иконка',
    render: (s) => (
      <Button icon="book" iconOnly {...stateProps(s)}>
        Открыть справочник
      </Button>
    ),
  },
  {
    title: 'Поле ввода',
    render: (s) => <TextField label="Имя" placeholder="Имя персонажа" {...stateProps(s)} />,
  },
  {
    title: 'Поиск',
    render: (s) => (
      <SearchField
        label="Поиск в образце"
        placeholder="Найти…"
        value=""
        onChange={noop}
        disabled={s === 'disabled' || s === 'loading'}
        aria-invalid={s === 'error' || undefined}
      />
    ),
  },
  {
    title: 'Число ±',
    render: (s) => (
      <NumberStepper
        label="Уровень"
        value={3}
        min={1}
        max={20}
        onChange={noop}
        disabledReason={s === 'disabled' ? REASON : undefined}
        error={s === 'error' ? ERROR : undefined}
      />
    ),
  },
  {
    title: 'Выпадающий список',
    render: (s) => (
      <SelectField label="Школа" {...stateProps(s)}>
        <option>Воплощение</option>
        <option>Ограждение</option>
      </SelectField>
    ),
  },
  {
    title: 'Флажок',
    render: (s) => <Checkbox label="Концентрация" defaultChecked {...stateProps(s)} />,
  },
  {
    title: 'Переключатель',
    render: (s) => <Switch label="Подсказки" defaultChecked {...stateProps(s)} />,
  },
  {
    title: 'Радиокнопки',
    render: (s) => (
      <div>
        <Radio name={`radio-${s}`} label="Кольчуга" defaultChecked {...stateProps(s)} />
        <Radio name={`radio-${s}`} label="Кожаный" {...stateProps(s)} />
      </div>
    ),
  },
  { title: 'Вкладки', render: () => <TabsSample /> },
  {
    title: 'Карточка объекта',
    render: () => <ObjectCard icon="spells" title="Щит" meta="Shield · 1 ур. · Ограждение" />,
  },
  {
    title: 'Бейджи',
    render: () => (
      <span className="gallery__badges">
        <Badge>SRD 5.1</Badge>
        <Badge tone="success">Готов</Badge>
        <Badge tone="warning">Черновик</Badge>
        <Badge tone="error">Ошибка</Badge>
      </span>
    ),
  },
  {
    title: 'Тег фильтра',
    render: (s) => (
      <Tag onRemove={noop} disabledReason={s === 'disabled' ? REASON : undefined}>
        Ритуал
      </Tag>
    ),
  },
];

function TabsSample() {
  const [active, setActive] = useState('sheet');
  return (
    <Tabs
      label="Образец вкладок"
      active={active}
      onChange={setActive}
      items={[
        { id: 'sheet', label: 'Лист' },
        { id: 'items', label: 'Вещи' },
        { id: 'later', label: 'Кампания', disabledReason: 'Появится позже' },
      ]}
    >
      <span className="muted">Вкладка «{active === 'sheet' ? 'Лист' : 'Вещи'}»</span>
    </Tabs>
  );
}

function Demos() {
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [toast, setToast] = useState(false);
  const [skills, setSkills] = useState<string[]>(['athletics', 'perception']);

  return (
    <div className="gallery__demos">
      <section>
        <h3>Подсказка и закреплённая подсказка</h3>
        <Tooltip content="Подсказка объясняет число: из чего оно сложилось. Наведите или перейдите клавишей Tab.">
          <Button>Наведите или Tab</Button>
        </Tooltip>
      </section>
      <section>
        <h3>Окно, опасное подтверждение, уведомление</h3>
        <span className="gallery__badges">
          <Button onClick={() => setModal(true)}>Открыть окно</Button>
          <Button variant="danger" onClick={() => setConfirm(true)}>
            Удалить…
          </Button>
          <Button onClick={() => setToast(true)}>Показать уведомление</Button>
        </span>
      </section>
      <section>
        <h3>Выбор N из списка</h3>
        <MultiChoice
          legend="Навыки"
          limit={2}
          selected={skills}
          onChange={setSkills}
          options={[
            { value: 'athletics', label: 'Атлетика' },
            { value: 'perception', label: 'Восприятие' },
            { value: 'history', label: 'История' },
            { value: 'survival', label: 'Выживание', disabledReason: 'Уже есть от предыстории' },
          ]}
        />
      </section>
      <section>
        <h3>Пустое состояние</h3>
        <EmptyState icon="person" title="Пока пусто">
          Здесь появятся ваши персонажи.
        </EmptyState>
      </section>
      <section>
        <h3>Блок ошибки</h3>
        <ErrorBlock title="Файл не прочитан" onRetry={noop}>
          Повторите попытку или выберите другой файл.
        </ErrorBlock>
      </section>
      <section>
        <h3>Скелетон</h3>
        <Skeleton />
      </section>

      <Modal
        title="Модальное окно"
        open={modal}
        onClose={() => setModal(false)}
        actions={<Button onClick={() => setModal(false)}>Готово</Button>}
      >
        <p>Esc или «×» закрывает окно. Фокус остаётся внутри окна.</p>
      </Modal>
      <ConfirmDialog
        title="Удалить образец?"
        open={confirm}
        confirmLabel="Да, удалить"
        onConfirm={() => setConfirm(false)}
        onCancel={() => setConfirm(false)}
      >
        <p>Перечисляется, что пропадёт. Это нельзя отменить.</p>
      </ConfirmDialog>
      {toast && <Toast onClose={() => setToast(false)}>Сохранено ✓</Toast>}
    </div>
  );
}

export function ComponentGallery() {
  return (
    <Screen
      className="gallery-screen"
      toolbar={
        <Toolbar back={{ to: '/about', label: 'О программе' }} path={['Образцы компонентов']} />
      }
    >
      <main className="page page--wide">
        <span className="eyebrow">Костёр / Гравюра / дизайн-система</span>
        <h1>Компоненты и состояния</h1>
        <p className="muted">
          Состояния различаются цветом, знаком и пояснением. Фокус виден при Tab. Наведение, нажатие
          и фокус в матрице показаны принудительно.
        </p>
        <div className="gallery" role="table" aria-label="Состояния компонентов">
          <div className="gallery__row" role="row">
            <span className="gallery__head" role="columnheader">
              Компонент
            </span>
            {STATES.map((state) => (
              <span key={state.id} className="gallery__head" role="columnheader">
                {state.label}
              </span>
            ))}
          </div>
          {ROWS.map((row) => (
            <div key={row.title} className="gallery__row" role="row">
              <span className="gallery__name" role="rowheader">
                {row.title}
              </span>
              {STATES.map((state) => (
                <div
                  key={state.id}
                  className="gallery__cell"
                  role="cell"
                  data-state={state.id}
                  inert={state.id !== 'normal'}
                >
                  {row.render(state.id)}
                </div>
              ))}
            </div>
          ))}
        </div>
        <Demos />
      </main>
    </Screen>
  );
}
