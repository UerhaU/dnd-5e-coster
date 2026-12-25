import type { CharacterBuild, EngineResult, Equipped, InventoryItem } from '@koster/rules';
import type { CharacterResponse } from '@koster/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { SearchField, SelectField } from '../components/Fields';
import { Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { Portrait } from '../components/Portrait';
import { engineResult, signed } from '../characters/sheet-format';
import { StepIssues } from '../creator/StepViews';
import { AttacksSection } from '../characters/SheetSections';

export function Loadout() {
  const { id = '' } = useParams();
  const api = useApi();
  const query = useQuery({
    queryKey: ['character', id],
    queryFn: () => api.character(id),
    staleTime: 0,
  });
  return (
    <Screen
      toolbar={
        <Toolbar
          back={{ to: `/characters/${id}`, label: 'Лист персонажа' }}
          path={[query.data?.character.name ?? '', 'Снаряжение']}
        />
      }
    >
      {query.error ? (
        <QueryError error={query.error} />
      ) : !query.data ? (
        <Skeleton lines={7} label="Загрузка инвентаря" />
      ) : query.data.character.status !== 'final' || query.data.manualMode ? (
        <p className="page">Снаряжение доступно после завершения персонажа.</p>
      ) : (
        <Gear key={id} loaded={query.data} />
      )}
    </Screen>
  );
}

function Gear({ loaded }: { loaded: CharacterResponse }) {
  const { id, name, portraitUpdatedAt } = loaded.character;
  const original = loaded.character.build as CharacterBuild;
  const start = engineResult(loaded).sheet;
  const api = useApi();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [equipped, set] = useState(original.equipment.equipped);
  const [search, filter] = useState('');
  const build = { ...original, equipment: { ...original.equipment, equipped } };
  const preview = useQuery({
    queryKey: ['loadout', id, build],
    queryFn: () => api.previewCharacter(id, build),
    gcTime: 30000,
  });
  const submit = useMutation({
    mutationFn: () => api.updateCharacter(id, build),
    onSuccess: (response) => {
      client.setQueryData(['character', id], response);
      void client.invalidateQueries({ queryKey: ['characters'] });
      void navigate(`/characters/${id}`, { replace: true });
    },
  });
  const result = preview.data?.result as EngineResult | undefined;
  const sheet = result?.sheet ?? start;
  const options = (slot: InventoryItem['slotType']) => [
    ...new Map(
      start.inventory.filter((i) => i.slotType === slot && i.itemId).map((i) => [i.itemId, i]),
    ).values(),
  ];
  const shields = options('shield');
  const held = sheet.inventory.find((i) => i.isPrimaryAttack);
  const shield = sheet.inventory.find((i) => i.equipmentSlot === 'shield');
  const main = sheet.attacks.find((a) => a.isPrimary);
  const change = (patch: Partial<Equipped>) => {
    submit.reset();
    set({ ...equipped, ...patch });
  };
  const weapon = (itemId: string | null) => {
    const item = options('main_hand').find((i) => i.itemId === itemId);
    change({
      mainHand: itemId,
      twoHands: false,
      ...(item?.grip === 'two' ? { shield: false } : {}),
    });
  };
  const contents = sheet.inventory.filter((i) =>
    i.name.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru')),
  );
  return (
    <main className="page gear">
      <section className="gear__slots">
        <div className="gear__hero">
          <Portrait characterId={id} updatedAt={portraitUpdatedAt} size="large" />
          <div>
            <span className="eyebrow">Экипировка</span>
            <h1>{name}</h1>
            <p data-testid="gear-ac">Класс доспеха · {sheet.armorClass.total}</p>
            <p>
              Вес · {sheet.weight.total.total} из {sheet.weight.capacity.total} фн.
            </p>
          </div>
        </div>
        <div className="progression">
          <div className="gear__slot">
            <Icon name="armor" size="large" />
            <SelectField
              label="Доспех"
              value={equipped.armor ?? ''}
              onChange={(event) => change({ armor: event.target.value || null })}
            >
              <option value="auto">
                Авто ·{' '}
                {sheet.inventory.find(
                  (i) => i.equipmentSlot === 'armor' && equipped.armor === 'auto',
                )?.name ?? 'лучший вариант'}
              </option>
              <option value="">Без доспеха</option>
              {options('armor').map((i) => (
                <option key={i.itemId} value={i.itemId ?? ''}>
                  {i.name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="gear__slot">
            <Icon name="sword" size="large" />
            <SelectField
              label="Основная рука"
              value={equipped.mainHand ?? ''}
              onChange={(event) => weapon(event.target.value || null)}
            >
              <option value="auto">Авто · первое подходящее</option>
              <option value="">Свободна</option>
              {options('main_hand').map((i) => (
                <option key={i.itemId} value={i.itemId ?? ''}>
                  {i.name}
                  {i.grip === 'two' ? ' · двуручное' : ''}
                </option>
              ))}
            </SelectField>
          </div>
          {held?.grip === 'versatile' && (
            <SelectField
              label="Хват"
              value={equipped.twoHands ? 'two' : 'one'}
              onChange={(event) => {
                const twoHands = event.target.value === 'two';
                change({ mainHand: held.itemId, twoHands, ...(twoHands ? { shield: false } : {}) });
              }}
            >
              <option value="one">Одной рукой</option>
              <option value="two">Двумя руками · снять щит</option>
            </SelectField>
          )}
          <div className="gear__slot">
            <Icon name="shield" size="large" />
            <SelectField
              label="Щит"
              value={String(equipped.shield)}
              onChange={(event) => {
                const v = event.target.value;
                change({
                  shield: v === 'auto' ? 'auto' : v === 'true',
                  ...(v !== 'false'
                    ? { twoHands: false, ...(held?.grip === 'two' ? { mainHand: null } : {}) }
                    : {}),
                });
              }}
            >
              <option value="auto">Авто · по владению</option>
              <option value="false">Без щита</option>
              {shields.length > 0 && <option value="true">Надеть щит</option>}
            </SelectField>
          </div>
          <p className="caption">
            {shield
              ? 'Щит надет.'
              : held?.usingTwoHands
                ? 'Обе руки заняты. Чтобы взять щит, освободите руку.'
                : 'Щит не используется.'}
          </p>
        </div>
        <p aria-live="polite">
          {main
            ? `${main.name} · атака ${signed(main.attackBonus.total)} · урон ${main.damage?.text ?? '—'}`
            : 'В руке нет оружия'}
        </p>
        {preview.error && <QueryError error={preview.error} />}
        <StepIssues
          issues={
            result?.issues.filter(
              (i) => i.severity === 'error' || i.path?.startsWith('equipment'),
            ) ?? []
          }
        />
        <div className="gear__actions">
          <Button
            variant="primary"
            loading={submit.isPending}
            disabled={!result?.canFinalize}
            onClick={() => submit.mutate()}
            error={submit.error?.message}
          >
            Сохранить экипировку
          </Button>
          <Button
            variant="quiet"
            onClick={() =>
              change({ armor: 'auto', shield: 'auto', mainHand: 'auto', twoHands: false })
            }
          >
            Автоподбор
          </Button>
        </div>
        <p className="caption">Возврат к листу без сохранения отменяет изменения.</p>
      </section>
      <section className="gear__pack">
        <span className="eyebrow">Снаряжение персонажа</span>
        <h2>Инвентарь</h2>
        <SearchField
          label="Найти предмет"
          value={search}
          onChange={filter}
          placeholder="Название предмета…"
        />
        <ul className="gear__items">
          {contents.map((i, n) => (
            <li key={n}>
              <Icon
                name={
                  i.slotType === 'armor'
                    ? 'armor'
                    : i.slotType === 'main_hand'
                      ? 'sword'
                      : i.slotType === 'shield'
                        ? 'shield'
                        : 'backpack'
                }
              />
              <div>
                <strong>
                  {i.name}
                  {i.quantity > 1 ? ` × ${i.quantity}` : ''}
                </strong>
                <div className="caption">{i.source}</div>
              </div>
              <span>
                {i.location === 'held' ? 'В руке' : i.location === 'equipped' ? 'Надето' : ''}
              </span>
              <span>
                {i.weightLb === null ? '—' : `${Number((i.weightLb * i.quantity).toFixed(2))} фн.`}
              </span>
            </li>
          ))}
        </ul>
        {!contents.length && <p>Предметов не найдено</p>}
        <AttacksSection sheet={sheet} />
      </section>
    </main>
  );
}
