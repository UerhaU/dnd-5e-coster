import {
  sparringPartner,
  tableRequestSchema,
  type TableRequest,
  type TableExport,
} from '@koster/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createContext, useContext, useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api/api-context';
import { summaryLine } from '../characters/sheet-format';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { Screen, Toolbar } from '../components/Screen';
import './tabletop.css';

export const TableContext = createContext<TableExport | null>(null);
type Enemy = TableRequest['enemies'][number];
const fields = [
  ['hp', 'ОЗ', 1, 9999],
  ['ac', 'КД', 1, 40],
  ['initiative', 'Инициатива', -10, 30],
  ['hit', 'К атаке', -10, 30],
  ['dice', 'Кости', 1, 20],
  ['bonus', 'К урону', -10, 99],
  ['dex', 'Спасбросок Ловкости', -10, 30],
  ['con', 'Спасбросок Телосложения', -10, 30],
] as const;

export function Tabletop() {
  return <FightSetup />;
}
export function FightSetup({
  local,
}: {
  local?: {
    start: (party: TableRequest) => void;
    busy: boolean;
    resume?: () => void;
    error: string;
  };
}) {
  const api = useApi();
  const save = useContext(TableContext);
  const query = useQuery({
    queryKey: ['table-roster'],
    staleTime: 0,
    queryFn: async () => {
      const first = await api.characters({ pageSize: 100 });
      const items = [...first.items];
      for (let page = 2; page <= Math.ceil(first.total / 100); page++)
        items.push(...(await api.characters({ page, pageSize: 100 })).items);
      return items.filter((h) => h.status === 'final');
    },
  });
  const [plan, set] = useState<TableRequest>({
    heroes: [],
    sample: true,
    enemies: [sparringPartner],
    images: true,
  });
  const write = useMutation({
    mutationFn: async (request: TableRequest) => {
      if (!save) throw new Error('Экспорт недоступен');
      return save(request);
    },
  });
  const patch = (data: Partial<TableRequest>) => {
    write.reset();
    set({ ...plan, ...data });
  };
  const update = (i: number, data: Partial<Enemy>) =>
    patch({ enemies: plan.enemies.map((e, j) => (i === j ? { ...e, ...data } : e)) });
  const count = plan.heroes.length + Number(plan.sample);
  return (
    <Screen
      toolbar={
        <Toolbar
          back={{ to: '/', label: 'Главное меню' }}
          path={[local ? 'Локальный бой' : 'Tabletop Simulator']}
        />
      }
    >
      <main className="table-kit">
        <header>
          <span>КОСТЁР / 5e 2014</span>
          <h1>Подготовка боя</h1>
          <p>
            {local
              ? 'Тренировка на этом компьютере. Броски и ходы сохраняются автоматически.'
              : 'Один жетон для всего стола. Карту и фигурки выбираете в Tabletop Simulator.'}
          </p>
        </header>
        <div className="table-grid">
          <div>
            <section>
              <h2>
                Группа <small>{count} / 6</small>
              </h2>
              <label className="party-member">
                <input
                  type="checkbox"
                  checked={plan.sample}
                  onChange={() => patch({ sample: !plan.sample })}
                />
                <Icon name="spells" />
                <span>
                  Лира <small>Учебная чародейка · кинжал, огонь, волшебные стрелы и лечение</small>
                </span>
              </label>
              {query.isError && <p role="alert">Не удалось загрузить список героев.</p>}
              {query.data?.map((h) => (
                <label key={h.id} className="party-member">
                  <input
                    type="checkbox"
                    checked={plan.heroes.includes(h.id)}
                    onChange={(e) =>
                      patch({
                        heroes: e.target.checked
                          ? [...plan.heroes, h.id]
                          : plan.heroes.filter((id) => id !== h.id),
                      })
                    }
                  />
                  <Icon name="person" />
                  <span>
                    {h.name}
                    <small>{summaryLine(h)}</small>
                  </span>
                </label>
              ))}
              <p>
                Для своих героев заранее выберите оружие в <Link to="/characters">инвентаре</Link>.
                Берём сохранённое снаряжение и подготовленные или известные заклинания.
              </p>
            </section>
            <section>
              <h2>
                Противники <small>{plan.enemies.length} / 6</small>
              </h2>
              {plan.enemies.map((e, i) => (
                <div className="foe" key={i}>
                  <div>
                    <input
                      aria-label={'Имя противника ' + (i + 1)}
                      value={e.name}
                      maxLength={32}
                      onChange={(ev) => update(i, { name: ev.target.value })}
                    />
                    {plan.enemies.length > 1 && (
                      <Button
                        onClick={() => patch({ enemies: plan.enemies.filter((_, j) => i !== j) })}
                      >
                        Убрать
                      </Button>
                    )}
                  </div>
                  <div>
                    {fields.slice(0, 6).map(([key, title, min, max]) => (
                      <label key={key}>
                        {title}
                        <input
                          type="number"
                          min={min}
                          max={max}
                          value={Number.isNaN(e[key]) ? '' : e[key]}
                          onChange={(ev) => update(i, { [key]: ev.target.valueAsNumber })}
                        />
                      </label>
                    ))}
                    <label>
                      Грани
                      <select
                        value={e.sides}
                        onChange={(ev) =>
                          update(i, { sides: Number(ev.target.value) as Enemy['sides'] })
                        }
                      >
                        {[4, 6, 8, 10, 12].map((s) => (
                          <option key={s} value={s}>
                            к{s}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <small>
                    Ближний бой · 5 футов · рубящий урон {e.dice || 0}к{e.sides}{' '}
                    {(e.bonus || 0) >= 0 ? '+' : ''}
                    {e.bonus || 0}
                  </small>
                  <details>
                    <summary>Спасброски против заклинаний</summary>
                    {fields.slice(6).map(([key, title, min, max]) => (
                      <label key={key}>
                        {title}
                        <input
                          type="number"
                          min={min}
                          max={max}
                          value={Number.isNaN(e[key]) ? '' : e[key]}
                          onChange={(ev) => update(i, { [key]: ev.target.valueAsNumber })}
                        />
                      </label>
                    ))}
                  </details>
                </div>
              ))}
              <Button
                disabled={plan.enemies.length >= 6}
                onClick={() =>
                  patch({
                    enemies: [
                      ...plan.enemies,
                      { ...sparringPartner, name: 'Налётчик ' + (plan.enemies.length + 1) },
                    ],
                  })
                }
              >
                Добавить противника
              </Button>
            </section>
          </div>
          {local ? (
            <aside>
              <h2>Лесная поляна</h2>
              <p>
                Управляйте обеими сторонами. Сначала бросьте инициативу, затем подтвердите порядок
                ходов. При равных результатах можно выбрать, кто начнёт.
              </p>
              <p>
                Для первого боя оставьте Лиру и налётчика. Экипировка и ресурсы в исходном листе
                останутся без изменений.
              </p>
              <p>
                Выбрано героев · {count} Противников · {plan.enemies.length}
              </p>
              {local.resume && <p>Новый бой заменит текущее сохранение после подтверждения.</p>}
              <Button
                style={{ marginTop: 18 }}
                variant="primary"
                loading={local.busy}
                disabledReason={
                  !tableRequestSchema.safeParse(plan).success
                    ? count < 1 || count > 6
                      ? 'Выберите от одного до шести героев'
                      : 'Проверьте характеристики и имена противников'
                    : undefined
                }
                onClick={() => local.start({ ...plan, images: false })}
              >
                Бросить инициативу
              </Button>
              {local.resume && (
                <Button onClick={local.resume} disabled={local.busy}>
                  Вернуться к бою
                </Button>
              )}
              {local.error && <p role="alert">{local.error}</p>}
              <details>
                <summary>Как устроена тренировка</summary>
                <p>
                  Открытое поле, 5 футов в клетке. Без стен и препятствий. Движение, атаки, реакции,
                  предметы в руках и поддержанные заклинания рассчитываются по правилам 2014 года.
                  Недоступные эффекты помечены в бою.
                </p>
                <p>
                  Отдельно сохранён{' '}
                  <Link to="/tabletop">экспериментальный экспорт в Tabletop Simulator</Link>. Для
                  игры здесь он не нужен.
                </p>
              </details>
            </aside>
          ) : (
            <aside>
              <h2>За игровым столом</h2>
              <ol>
                <li>
                  Сохраните жетон в <b>Saved Objects</b>. «Костёр» затем можно закрыть.
                </li>
                <li>
                  Откройте стол в Tabletop Simulator. В меню <b>Objects → Saved Objects</b> найдите
                  Koster и перетащите на стол.
                </li>
                <li>
                  Выделите фигурку для каждого участника, нажимая «Связать». Проверьте размер клетки
                  и бросьте инициативу.
                </li>
              </ol>
              <p>
                Общий доступ к именам и боевым данным получат все за столом. Изменения хранятся в
                сохранении стола, обратно в листы не попадают.
              </p>
              <label className="party-member">
                <input
                  type="checkbox"
                  checked={plan.images}
                  onChange={() => patch({ images: !plan.images })}
                />
                Загрузить значки с GitHub в игре
              </label>
              <Button
                variant="primary"
                loading={write.isPending}
                disabledReason={
                  !tableRequestSchema.safeParse(plan).success
                    ? count < 1 || count > 6
                      ? 'Выберите от одного до шести героев'
                      : 'Проверьте имена и числа противников'
                    : undefined
                }
                onClick={() => write.mutate(plan)}
              >
                Сохранить жетон
              </Button>
              {write.data && (
                <p role="status">
                  Жетон сохранён
                  <br />
                  {write.data}
                </p>
              )}
              {write.isError && (
                <p role="alert">
                  Не удалось сохранить. Проверьте листы героев и выберите новое имя файла в
                  доступной папке.
                </p>
              )}
              <details>
                <summary>Что считается автоматически</summary>
                <p>
                  Атаки оружием, Огненный снаряд, Священное пламя, Ядовитые брызги, Волшебная стрела
                  в одну цель, Нанесение ран и Лечение ран. Для остальных заклинаний можно отметить
                  расход ячейки. Их эффекты и время применения проверяет ведущий. Урон и лечение
                  вручную можно внести через правый щелчок по жетону.
                </p>
                <p>
                  Расстояние считается по квадратной сетке. Стены, высоту, укрытия, реакции и особые
                  свойства существ учитывает ведущий. Участники с нулём ОЗ пропускают ход.
                </p>
              </details>
            </aside>
          )}
        </div>
      </main>
    </Screen>
  );
}
