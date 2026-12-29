import {
  copperValue,
  type CharacterSheet,
  type InventoryAction,
  type InventoryItem,
} from '@koster/rules';
import { ITEM_KINDS } from '@koster/shared';
import { useQuery } from '@tanstack/react-query';
import { TreasureDialog, treasureLabel } from './TreasureDialog';
import { useState } from 'react';
import { useApi } from '../api/api-context';
import { costText, weightText } from '../catalog/item-format';
import { Button } from '../components/Button';
import { SearchField, SelectField, TextField } from '../components/Fields';
import { ItemArt } from './ItemArt';
import { Modal } from '../components/Overlays';
import { TextBlocks } from '../components/TextBlocks';
import { abilityName, signed } from './sheet-format';
import { QueryError } from '../components/QueryError';

type Wallet = CharacterSheet['coins'];
function walletLabel(c: Wallet) {
  const labels = { pp: 'пм', gp: 'зм', ep: 'эм', sp: 'см', cp: 'мм' };
  return (
    (Object.keys(labels) as (keyof Wallet)[])
      .filter((key) => c[key])
      .map((key) => `${c[key]} ${labels[key]}`)
      .join(' · ') || '0 мм'
  );
}
interface DialogActions {
  close: () => void;
  apply: (action: InventoryAction) => void;
}
const matches = (name: string, filter: string) =>
  name
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .includes(filter.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е'));
const valid = (n: number, max = 10000) => Number.isInteger(n) && n > 0 && n <= max;

function Purchase({
  sources,
  coins,
  close,
  apply,
  optionalRules,
}: DialogActions & { sources: string[] | null; coins: Wallet; optionalRules: boolean }) {
  const api = useApi();
  const catalog = useQuery({ queryKey: ['creator-catalog'], queryFn: () => api.creatorCatalog() });
  const [query, search] = useState('');
  const [kind, pick] = useState('');
  const [id, select] = useState('');
  const [qty, change] = useState('1');
  const quantity = Number(qty);
  const funds = copperValue(coins);
  const supplies = (catalog.data?.supplies ?? []).filter(
    (i) => !sources || !i.sourceIds.length || i.sourceIds.some((s) => sources.includes(s)),
  );
  const kinds = new Set(supplies.map((item) => item.kind));
  const visible = supplies.filter((i) => (!kind || i.kind === kind) && matches(i.name, query));
  const item = visible.find((i) => i.id === id);
  const price = item?.costCp ?? null;
  const total = price !== null && valid(quantity) ? price * quantity : null;
  const reason = !item
    ? 'Выберите предмет'
    : item.optionalRule && !optionalRules
      ? 'Нужно разрешение мастера'
      : price === null
        ? 'В справочнике нет цены. Покупка недоступна'
        : total === null
          ? 'Введите целое число от 1 до 10 000'
          : total > funds
            ? `Не хватает ${costText(total - funds)}`
            : undefined;
  return (
    <Modal
      title="Купить снаряжение"
      open
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Отмена</Button>
          <Button
            variant="primary"
            disabledReason={reason}
            onClick={() => {
              if (item && price !== null && !reason)
                apply({
                  action: 'buy',
                  ref: { id: item.id, revision: item.revision },
                  priceCp: price,
                  quantity,
                });
            }}
          >
            Купить{total !== null ? ` за ${costText(total)}` : ''}
          </Button>
        </>
      }
    >
      <div className="gear-dialog">
        <p>
          В кошельке · <strong>{walletLabel(coins)}</strong>
        </p>
        <SearchField
          label="Поиск по справочнику"
          value={query}
          onChange={search}
          placeholder="Кинжал, зелье, стрелы…"
        />
        <SelectField label="Вид предмета" value={kind} onChange={(e) => pick(e.target.value)}>
          <option value="">Все виды</option>
          {ITEM_KINDS.filter((k) => kinds.has(k.id)).map((k) => (
            <option key={k.id} value={k.id}>
              {k.nameRu}
            </option>
          ))}
        </SelectField>
        {catalog.error ? (
          <QueryError error={catalog.error} />
        ) : (
          <div className="gear-list" role="group" aria-label="Предметы на продажу">
            {visible.map((i) => (
              <button
                type="button"
                key={i.id}
                aria-pressed={i.id === id}
                onClick={() => {
                  select(i.id);
                  change('1');
                }}
              >
                <span>
                  {i.name}
                  {i.quantity > 1 ? ` × ${i.quantity}` : ''}
                </span>
                <span>{costText(i.costCp)}</span>
              </button>
            ))}
            {!visible.length && <p>{catalog.isPending ? 'Загрузка…' : 'Нет совпадений'}</p>}
          </div>
        )}
        {item && (
          <>
            <TextField
              label={item.quantity > 1 ? 'Количество упаковок' : 'Количество'}
              type="number"
              min={1}
              max={10000}
              value={qty}
              onChange={(e) => change(e.target.value)}
            />
            <p>
              {item.name} · {valid(quantity) ? item.quantity * quantity : '—'} шт. ·{' '}
              {item.weightLb !== null && valid(quantity)
                ? weightText(item.weightLb * quantity)
                : 'вес неизвестен'}
            </p>
            {total !== null && total <= funds && (
              <p className="caption">
                Останется {costText(funds - total)}. При необходимости монеты будут разменяны.
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

type Equip = (item: InventoryItem, slot: 'armor' | 'shield' | 'main_hand' | 'off_hand') => void;
function Description({ id }: { id: string }) {
  const api = useApi();
  const card = useQuery({ queryKey: ['entity', id], queryFn: () => api.entity(id) });
  if (card.error) return <QueryError error={card.error} />;
  if (!card.data) return <p>Загрузка…</p>;
  if (card.data.category !== 'item') return null;
  const data = card.data.data;
  return (
    <div>
      <p>
        {card.data.nameRu} · {data.cost.text ?? 'цена неизвестна'} ·{' '}
        {data.weight.text ?? 'вес неизвестен'}
      </p>
      {data.description.length > 0 ? (
        <TextBlocks blocks={data.description} />
      ) : (
        <p className="caption">В справочнике нет отдельного описания.</p>
      )}
    </div>
  );
}
function EditStack({
  equip,
  attack,
  item,
  inventory,
  close,
  apply,
}: DialogActions & {
  equip: Equip;
  attack: CharacterSheet['attacks'][number] | undefined;
  item: InventoryItem;
  inventory: InventoryItem[];
}) {
  const [name, rename] = useState(item.name);
  const [qty, change] = useState('1');
  const [editing, edit] = useState(false);
  const [confirm, ask] = useState(false);
  const quantity = Number(qty);
  const stack = item.stackId;
  const contents = inventory.filter((t) => t.containerId === stack);
  const containers = inventory.filter((t) => t.storage && !t.containerId && t !== item);
  const [destination, setDestination] = useState(item.containerId ?? '');
  const to = containers.find((t) => t.stackId === destination)?.storage;
  const noRoom =
    to &&
    destination !== item.containerId &&
    Number((to.weightLb + (item.weightLb ?? 0) * item.quantity).toFixed(2)) > to.limitLb;
  const target = inventory.find(
    (t) =>
      t !== item &&
      item.itemId !== null &&
      t.itemId === item.itemId &&
      t.itemRevision === item.itemRevision &&
      t.source === item.source &&
      !t.storage?.count &&
      t.containerId === item.containerId &&
      t.preferredAbility === item.preferredAbility &&
      t.name === item.name &&
      t.weightLb === item.weightLb,
  );
  const locked =
    item.isPrimaryAttack && item.offHandHeld
      ? 2
      : item.location === 'inventory' || item.location === 'container'
        ? 0
        : 1;
  const max = item.quantity - locked;
  const canDiscard = valid(quantity, Math.min(10000, max));
  if (editing) return <TreasureDialog item={item} close={() => edit(false)} apply={apply} />;
  return (
    <Modal
      title={confirm ? 'Выбросить предметы?' : item.name}
      open
      onClose={close}
      actions={
        confirm ? (
          <>
            <Button onClick={() => ask(false)}>Назад</Button>
            <Button variant="danger" onClick={() => apply({ action: 'discard', stack, quantity })}>
              Да, выбросить
            </Button>
          </>
        ) : (
          <Button onClick={close}>Закрыть</Button>
        )
      }
    >
      {confirm ? (
        <p>
          Из инвентаря исчезнет «{item.name}» × {quantity}. Монеты не вернутся. Изменение вступит в
          силу после сохранения экипировки.
        </p>
      ) : (
        <div className="gear-dialog">
          <p>
            {item.originalName ?? item.name} · {item.quantity} шт. · {weightText(item.weightLb)} за
            штуку
          </p>
          {item.treasure && (
            <>
              <p>
                {treasureLabel(item.treasure)} · {item.source}
              </p>
              <p>{item.treasure.description}</p>
              <Button onClick={() => edit(true)}>Изменить ценность</Button>
            </>
          )}
          {attack && (
            <div>
              <strong>
                Атака {signed(attack.attackBonus.total)} · урон {attack.damage?.text ?? '—'}
              </strong>
              {attack.damage && (
                <p>
                  Урон от {attack.damage.min} до {attack.damage.max}
                </p>
              )}
              {attack.abilityOptions.length > 1 && (
                <SelectField
                  label="Характеристика атаки"
                  value={item.preferredAbility ?? ''}
                  onChange={(event) =>
                    apply({
                      action: 'attackAbility',
                      stack,
                      ability: attack.abilityOptions.find((a) => a === event.target.value) ?? null,
                    })
                  }
                >
                  <option value="">Авто · лучший модификатор</option>
                  {attack.abilityOptions.map((a) => (
                    <option key={a} value={a}>
                      {abilityName(a)}
                    </option>
                  ))}
                </SelectField>
              )}
              {attack.attackBonus.parts.map((part, n) => (
                <div className="caption" key={n}>
                  {part.label} {signed(part.value)}
                </div>
              ))}
              {attack.bonusDamage && <p>Бонусная атака · {attack.bonusDamage.text}</p>}
              {attack.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          )}
          <div className="gear__actions">
            {item.slotType === 'main_hand' && (
              <>
                <Button onClick={() => equip(item, 'main_hand')}>
                  {item.isPrimaryAttack ? 'Освободить основную руку' : 'В основную руку'}
                </Button>
                {item.grip !== 'two' && (
                  <Button
                    disabledReason={
                      item.isPrimaryAttack && item.quantity === 1
                        ? 'Нет второго экземпляра'
                        : undefined
                    }
                    onClick={() => equip(item, 'off_hand')}
                  >
                    {item.offHandHeld ? 'Освободить вторую руку' : 'Во вторую руку'}
                  </Button>
                )}
              </>
            )}
            {(item.slotType === 'armor' || item.slotType === 'shield') && (
              <Button onClick={() => equip(item, item.slotType === 'armor' ? 'armor' : 'shield')}>
                {item.location === 'equipped' ? 'Снять' : 'Надеть'}
              </Button>
            )}
            <Button onClick={() => apply({ action: 'pin', stack, pinned: !item.pinned })}>
              {item.pinned ? 'Убрать из быстрого доступа' : 'В быстрый доступ'}
            </Button>
          </div>
          {item.itemId && (
            <details>
              <summary>Описание из справочника</summary>
              <Description id={item.itemId} />
            </details>
          )}
          {item.storage && (
            <div>
              Внутри · {weightText(item.storage.weightLb)} из {weightText(item.storage.limitLb)}
              {item.storage.incomplete ? ' · вес неполный' : ''}
              {contents.length > 0 && (
                <>
                  <ul>
                    {contents.map((c) => (
                      <li key={c.stackId}>
                        {c.name} × {c.quantity}
                      </li>
                    ))}
                  </ul>
                  <p className="caption">Чтобы убрать контейнер, сначала выньте содержимое.</p>
                </>
              )}
            </div>
          )}
          {!locked && !contents.length && containers.length > 0 && (
            <>
              <SelectField
                label="Где хранить"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
              >
                <option value="">Вне контейнера</option>
                {containers.map((c) => (
                  <option key={c.stackId} value={c.stackId}>
                    {c.name} · {c.storage?.weightLb} из {c.storage?.limitLb} фн.
                  </option>
                ))}
              </SelectField>
              {destination && (item.weightLb === null || to?.incomplete) && (
                <p>Вес известен не для всех вещей.</p>
              )}
              <Button
                disabled={destination === (item.containerId ?? '')}
                disabledReason={
                  noRoom ? 'Слишком тяжело. Освободите место или разделите стопку' : undefined
                }
                onClick={() => apply({ action: 'move', stack, container: destination || null })}
              >
                {destination ? 'Положить внутрь' : 'Вынуть'}
              </Button>
            </>
          )}
          {!item.treasure && (
            <>
              <TextField
                label="Название в инвентаре"
                maxLength={80}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
              <Button
                disabled={!name.trim() || name.trim() === item.name}
                onClick={() => apply({ action: 'rename', stack, name: name.trim() })}
              >
                Переименовать
              </Button>
            </>
          )}
          {locked > 0 && (
            <p className="caption">
              В использовании · {locked}. Сначала освободите занятые предметы, чтобы убрать их из
              инвентаря.
            </p>
          )}
          {max > 0 && !contents.length && (
            <>
              <TextField
                label="Сколько предметов"
                type="number"
                min={1}
                max={Math.min(10000, max)}
                value={qty}
                onChange={(e) => change(e.target.value)}
              />
              <div className="gear__actions">
                {item.quantity > 1 && (
                  <Button
                    disabled={!canDiscard || quantity === item.quantity}
                    onClick={() => apply({ action: 'split', stack, quantity })}
                  >
                    Отделить
                  </Button>
                )}
                {target && !locked && (
                  <Button onClick={() => apply({ action: 'merge', stack, into: target.stackId })}>
                    Объединить с {target.quantity} шт.
                  </Button>
                )}
                <Button
                  variant="danger"
                  disabledReason={
                    item.treasure?.protected ? 'Сначала снимите защиту важной вещи' : undefined
                  }
                  disabled={!canDiscard}
                  onClick={() => ask(true)}
                >
                  Выбросить
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

export function Backpack({
  sources,
  equip,
  sheet,
  optionalRules,
  apply,
  busy,
}: {
  equip: Equip;
  sources: string[] | null;
  sheet: CharacterSheet;
  optionalRules: boolean;
  apply: DialogActions['apply'];
  busy: boolean;
}) {
  const [query, search] = useState('');
  const [focus, inspect] = useState('');
  const [opened, open] = useState<string | null>(null);
  const { inventory, coins } = sheet;
  const [treasures, showTreasure] = useState(false);
  const [sort, setSort] = useState('');
  const [where, setWhere] = useState('');
  const bags = inventory.filter((i) => i.storage && !i.containerId);
  const selectedBag = bags.some((i) => i.stackId === where) ? where : '';
  const visible = inventory.filter(
    (item) =>
      (!treasures || item.treasure) &&
      (!selectedBag || item.containerId === selectedBag) &&
      (matches(item.name, query) || matches(item.originalName ?? '', query)),
  );
  if (sort === 'name') visible.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  if (sort === 'weight')
    visible.sort((a, b) => (b.weightLb ?? -1) * b.quantity - (a.weightLb ?? -1) * a.quantity);
  const current =
    visible.find((i) => i.stackId === focus) ??
    visible.find((i) => i.isPrimaryAttack) ??
    visible[0];
  const slot = current?.slotType;
  const attack = sheet.attacks.find((a) => a.stackId === current?.stackId);
  const selected = inventory.find((i) => i.stackId === opened);
  const close = () => open(null);
  const commit = (a: InventoryAction) => {
    if (a.action === 'treasure' || a.action === 'buy') {
      showTreasure(a.action === 'treasure');
      setWhere('');
      search('');
    }
    apply(a);
    close();
  };
  return (
    <>
      <div className="pack-title">
        <h2>Рюкзак</h2>
        <span title={sheet.weight.unknownWeightItems ? 'Вес части вещей неизвестен' : 'Общий вес'}>
          ⚖ {sheet.weight.total.total} / {sheet.weight.capacity.total} фн.
          {sheet.weight.unknownWeightItems ? '*' : ''}
        </span>
        <span data-testid="wallet">
          <ItemArt icon={24} />
          {walletLabel(coins)}
        </span>
      </div>
      <div className="pack-tools">
        <SearchField
          label="Найти предмет"
          value={query}
          onChange={search}
          placeholder="Название предмета…"
        />
        <div className="gear__actions">
          <SelectField label="Сортировка" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="">По получению</option>
            <option value="name">По названию</option>
            <option value="weight">Сначала тяжёлые</option>
          </SelectField>
          {bags.length > 0 && (
            <SelectField
              label="Содержимое"
              value={selectedBag}
              onChange={(e) => setWhere(e.target.value)}
            >
              <option value="">Все вещи</option>
              {bags.map((i) => (
                <option key={i.stackId} value={i.stackId}>
                  {i.name} · {i.storage?.weightLb} из {i.storage?.limitLb} фн.
                </option>
              ))}
            </SelectField>
          )}
        </div>
      </div>
      <div className="pack-grid">
        {visible.map((i) => (
          <button
            type="button"
            className="pack-cell"
            key={i.stackId}
            title={i.name + ' · ' + i.source + ' · Нажмите для выбора, дважды для подробностей'}
            aria-pressed={i === current}
            disabled={busy}
            onClick={() => inspect(i.stackId)}
            onDoubleClick={() => open(i.stackId)}
          >
            <ItemArt item={i} />
            <span className="pack-reader">
              {i.name}
              {i.quantity > 1 ? ' × ' + i.quantity : ''}{' '}
              {i.containerId && 'Внутри · ' + bags.find((b) => b.stackId === i.containerId)?.name}{' '}
              {i.source}
            </span>
            {i.quantity > 1 && <b aria-hidden>{i.quantity}</b>}
            {(i.location === 'held' || i.location === 'equipped') && <small aria-hidden>◆</small>}
          </button>
        ))}
        {Array.from({ length: Math.max(0, 28 - visible.length) }, (_, i) => (
          <span className="pack-cell" key={i} />
        ))}
      </div>
      {current ? (
        <section className="pack-detail">
          <ItemArt item={current} />
          <div>
            <h2>{current.name}</h2>
            <em>
              {current.treasure ? treasureLabel(current.treasure) : current.source} ·{' '}
              {weightText(current.weightLb === null ? null : current.weightLb * current.quantity)}
            </em>
            <p>
              {attack
                ? `Атака ${signed(attack.attackBonus.total)} · Урон ${attack.damage?.text ?? '—'}`
                : current.containerId
                  ? 'Внутри · ' + bags.find((b) => b.stackId === current.containerId)?.name
                  : (current.treasure?.description ??
                    (current.storage
                      ? 'Вместимость · ' + current.storage.limitLb + ' фн.'
                      : 'Количество · ' + current.quantity))}
            </p>
            <div className="gear__actions">
              {slot && (
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() =>
                    equip(
                      current,
                      current.offHandHeld && !current.isPrimaryAttack ? 'off_hand' : slot,
                    )
                  }
                >
                  {current.location === 'inventory'
                    ? 'Экипировать'
                    : current.isPrimaryAttack && current.offHandHeld
                      ? 'Снять с основной руки'
                      : 'Снять'}
                </Button>
              )}
              <Button disabled={busy} onClick={() => open(current.stackId)}>
                Подробнее
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <p>Предметов не найдено</p>
      )}
      <div className="gear__actions">
        <Button disabled={busy} icon="coins" onClick={() => open('shop')}>
          Купить
        </Button>
        <Button disabled={busy} onClick={() => open('treasure')}>
          Добавить ценность
        </Button>
        <Button
          aria-pressed={treasures}
          onClick={() => {
            showTreasure(!treasures);
            setWhere('');
            search('');
          }}
        >
          {treasures ? 'Все вещи' : 'Ценности и сокровища'}
        </Button>
      </div>
      {inventory.some((i) => i.pinned) && (
        <div className="gear__actions" aria-label="Быстрый доступ" role="group">
          Под рукой{' '}
          {inventory
            .filter((i) => i.pinned)
            .map((i) => (
              <Button disabled={busy} key={i.stackId} onClick={() => open(i.stackId)}>
                {i.name} × {i.quantity}
              </Button>
            ))}
        </div>
      )}
      {opened === 'treasure' && <TreasureDialog close={close} apply={commit} />}
      {opened === 'shop' && (
        <Purchase
          sources={sources}
          optionalRules={optionalRules}
          coins={coins}
          close={close}
          apply={commit}
        />
      )}
      {selected && (
        <EditStack
          equip={(item, slot) => {
            equip(item, slot);
            close();
          }}
          attack={sheet.attacks.find((a) => a.stackId === selected.stackId)}
          item={selected}
          inventory={inventory}
          close={close}
          apply={commit}
        />
      )}
    </>
  );
}
