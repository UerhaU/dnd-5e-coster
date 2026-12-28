import type { InventoryAction, InventoryItem, Treasure } from '@koster/rules';
import { useState } from 'react';
import { Modal } from '../components/Overlays';
import { Checkbox, TextField, TextAreaField, SelectField } from '../components/Fields';
import { Button } from '../components/Button';

const currencies = { gp: 'зм', sp: 'см', cp: 'мм', ep: 'эм', pp: 'пм' };
export function treasureLabel(t: Treasure) {
  return [
    t.estimate === null ? 'Без оценки' : `${t.estimate} ${currencies[t.currency]} за шт.`,
    t.protected ? 'Не продавать' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function TreasureDialog({
  item,
  close,
  apply,
}: {
  item?: InventoryItem;
  close: () => void;
  apply: (action: InventoryAction) => void;
}) {
  const old = item?.treasure;
  const [name, setName] = useState(old?.name ?? '');
  const [source, setSource] = useState(old?.source ?? '');
  const [description, describe] = useState(old?.description ?? '');
  const [currency, denominate] = useState<Treasure['currency']>(old?.currency ?? 'gp');
  const [locked, protect] = useState(old?.protected ?? true);
  const [count, setCount] = useState(String(item?.quantity ?? 1));
  const [weight, weigh] = useState(String(old?.weightLb ?? ''));
  const [price, value] = useState(String(old?.estimate ?? ''));
  const quantity = Number(count);
  const weightLb = weight.trim() ? Number(weight.replace(',', '.')) : null;
  const estimate = price.trim() ? Number(price) : null;
  const reason = !name.trim()
    ? 'Укажите название'
    : !source.trim()
      ? 'Укажите, откуда появилась ценность'
      : !Number.isInteger(quantity) || quantity < 1 || quantity > 10000
        ? 'Допустимо от 1 до 10 000 штук'
        : weightLb !== null && (!Number.isFinite(weightLb) || weightLb < 0 || weightLb > 1000000)
          ? 'Проверьте вес'
          : estimate !== null &&
              (!Number.isInteger(estimate) || estimate < 0 || estimate > 100000000)
            ? 'Оценка должна быть целым числом от 0 до 100 000 000'
            : undefined;
  function submit() {
    if (reason) return;
    const data = {
      name: name.trim(),
      source: source.trim(),
      description: description.trim(),
      weightLb,
      estimate,
      currency,
      protected: locked,
    };
    apply(
      item
        ? { action: 'editTreasure', stack: item.stackId, data }
        : { action: 'treasure', quantity, data },
    );
  }
  return (
    <Modal
      title={item ? 'Изменить ценность' : 'Новая ценность'}
      open
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Отмена</Button>
          <Button variant="primary" disabledReason={reason} onClick={submit}>
            {item ? 'Применить' : 'Добавить'}
          </Button>
        </>
      }
    >
      <div className="gear-dialog">
        <p>
          Памятные вещи, трофеи и находки. Оценка не меняет кошелёк. Неизвестный вес или оценку
          можно оставить пустыми.
        </p>
        <TextField
          label="Название ценности"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <TextField
          label="Откуда получена"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          maxLength={120}
        />
        <div className="gear-pair">
          {!item && (
            <TextField
              label="Количество"
              type="number"
              min={1}
              max={10000}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          )}
          <TextField
            label="Вес одной вещи, фн."
            inputMode="decimal"
            disabledReason={
              item?.containerId ? 'Чтобы исправить вес, выньте вещь из контейнера' : undefined
            }
            value={weight}
            onChange={(e) => weigh(e.target.value)}
          />
          <TextField
            label="Оценка за штуку"
            inputMode="numeric"
            value={price}
            onChange={(e) => value(e.target.value)}
          />
          <SelectField
            label="Монеты"
            value={currency}
            onChange={(e) => denominate(e.target.value as Treasure['currency'])}
          >
            {Object.entries(currencies).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
        <TextAreaField
          label="Описание находки"
          rows={2}
          maxLength={800}
          value={description}
          onChange={(e) => describe(e.target.value)}
        />
        <Checkbox
          label="Важная вещь · не продавать и не выбрасывать"
          checked={locked}
          onChange={(e) => protect(e.target.checked)}
        />
      </div>
    </Modal>
  );
}
