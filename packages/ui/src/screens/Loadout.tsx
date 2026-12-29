import type {
  CharacterBuild,
  EngineResult,
  InventoryAction,
  Equipped,
  InventoryItem,
} from '@koster/rules';
import type { CharacterResponse } from '@koster/shared';
import { costText } from '../catalog/item-format';
import { ItemArt } from '../characters/ItemArt';
import { HeroTabs } from '../characters/HeroTabs';
import { Backpack } from '../characters/Backpack';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, useRef } from 'react';
import { Modal, ConfirmDialog } from '../components/Overlays';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { SelectField } from '../components/Fields';
import { Skeleton } from '../components/Feedback';

import { QueryError } from '../components/QueryError';
import { Screen, Toolbar } from '../components/Screen';
import { Portrait } from '../components/Portrait';
import { engineResult, signed, summaryLine } from '../characters/sheet-format';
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
      className="gear-screen"
      toolbar={
        query.data?.character.status === 'final' && !query.data.manualMode ? (
          <HeroTabs id={id} active="gear" level={query.data.character.level} />
        ) : (
          <Toolbar
            back={{ to: `/characters/${id}`, label: 'Лист персонажа' }}
            path={[query.data?.character.name ?? '', 'Снаряжение']}
          />
        )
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
  const [original] = useState(loaded.character.build as CharacterBuild);
  const [version] = useState(loaded.character.updatedAt);
  const start = engineResult(loaded).sheet;
  const api = useApi();
  const client = useQueryClient();
  const navigate = useNavigate();
  type Equipment = CharacterBuild['equipment'];
  type Artwork = 'forest' | 'ranger';
  const [gallery, setGallery] = useState(false);
  const [history, record] = useState<{ equipment: Equipment; artwork: Artwork }[]>([]);
  const artwork = history.at(-1)?.artwork ?? loaded.character.details.artwork ?? 'forest';
  const saved = useRef(false);
  const blocker = useBlocker(() => history.length > 0 && !saved.current);
  const equipment = history.at(-1)?.equipment ?? original.equipment;
  const { equipped } = equipment;
  const committed = original.equipment.inventoryActions?.length ?? 0;
  const purchases = (equipment.inventoryActions ?? []).flatMap((a, index) =>
    a.action === 'buy' ? [{ ...a, index, total: a.quantity * a.priceCp }] : [],
  );
  const pendingCost = purchases.reduce((sum, p) => sum + (p.index >= committed ? p.total : 0), 0);

  const build = { ...original, equipment };
  const preview = useQuery({
    queryKey: ['loadout', id, build],
    queryFn: () => api.previewCharacter(id, build),
    placeholderData: keepPreviousData,
    gcTime: 30000,
  });
  const submit = useMutation({
    mutationFn: () =>
      api.updateCharacter(
        id,
        build,
        artwork === (loaded.character.details.artwork ?? 'forest')
          ? undefined
          : { ...loaded.character.details, artwork },
        version,
      ),
    onSuccess: (response) => {
      saved.current = true;
      client.setQueryData(['character', id], response);
      void client.invalidateQueries({ queryKey: ['characters'] });
      void navigate(`/characters/${id}`, { replace: true });
    },
  });
  const result = preview.data?.result as EngineResult | undefined;
  const sheet = result?.sheet ?? start;
  const busy = preview.isPlaceholderData || submit.isPending || !!preview.error;
  const options = (slot: InventoryItem['slotType']) =>
    sheet.inventory.filter((i) => i.slotType === slot && i.itemId);
  const selected = (key: string | null | undefined) =>
    key ? (sheet.inventory.find((i) => i.itemId === key && !i.containerId)?.stackId ?? key) : '';
  const label = (item: InventoryItem) => {
    const copies = sheet.inventory.filter(
      (i) => i.name === item.name && i.slotType === item.slotType,
    );
    return (
      item.name +
      (copies.length > 1 ? ` · №${copies.indexOf(item) + 1} · ${item.source}` : '') +
      (item.quantity > 1 ? ` × ${item.quantity}` : '')
    );
  };
  const shields = options('shield');
  const held = sheet.inventory.find((i) => i.isPrimaryAttack);
  const shield = sheet.inventory.find((i) => i.equipmentSlot === 'shield');
  const main = sheet.attacks.find((a) => a.isPrimary);
  const push = (next: Equipment, scene: Artwork = artwork) => {
    submit.reset();
    record((h) => [...h, { equipment: next, artwork: scene }]);
  };
  const change = (patch: Partial<Equipped>) =>
    push({ ...equipment, equipped: { ...equipped, ...patch } });
  const apply = (action: InventoryAction) => {
    let next = equipped;
    if (
      action.action === 'merge' ||
      (action.action === 'move' && action.container !== null) ||
      (action.action === 'discard' &&
        sheet.inventory.find((i) => i.stackId === action.stack)?.quantity === action.quantity)
    ) {
      const alt = equipped.alternate;
      if (alt) {
        const replace = (key: string | null | undefined) =>
          selected(key) === action.stack ? (action.action === 'merge' ? action.into : null) : key;
        const mainHand = replace(alt.mainHand) ?? null;
        const shieldStack = replace(alt.shieldStack);

        next = {
          ...equipped,
          alternate: {
            ...alt,
            shieldStack,
            shield: alt.shieldStack && !shieldStack ? false : alt.shield,
            mainHand,
            offHand: replace(alt.offHand),
            twoHands: !!mainHand && alt.twoHands,
          },
        };
      }
    }
    const alt = next.alternate;
    if (
      alt &&
      (action.action === 'split' || action.action === 'discard') &&
      selected(alt.mainHand) === action.stack &&
      selected(alt.offHand) === action.stack &&
      sheet.inventory.find((i) => i.stackId === action.stack)?.quantity === action.quantity + 1
    ) {
      next = {
        ...next,
        alternate: {
          ...alt,
          offHand:
            action.action === 'split' ? `split:${equipment.inventoryActions?.length ?? 0}` : null,
        },
      };
    }
    push({
      ...equipment,
      equipped: next,
      inventoryActions: [...(equipment.inventoryActions ?? []), action],
    });
  };
  const weapon = (mainHand: string | null) => {
    const item = options('main_hand').find((i) => i.stackId === mainHand);
    change({
      mainHand,
      twoHands: false,
      ...(item?.grip === 'two'
        ? { shield: false, offHand: null }
        : item && item.quantity === 1 && selected(equipped.offHand) === mainHand
          ? { offHand: null }
          : {}),
    });
  };
  const secondHand = (offHand: string | null) =>
    change({
      offHand,
      ...(offHand
        ? { shield: false, twoHands: false, ...(held?.grip === 'two' ? { mainHand: null } : {}) }
        : {}),
    });
  const setShield = (value: string) =>
    change({
      shield: value === 'auto' ? 'auto' : value !== 'false',
      shieldStack: value === 'auto' || value === 'false' ? null : value,
      ...(value !== 'false'
        ? { offHand: null, twoHands: false, ...(held?.grip === 'two' ? { mainHand: null } : {}) }
        : {}),
    });
  const equip = (item: InventoryItem, slot: 'armor' | 'shield' | 'main_hand' | 'off_hand') => {
    const key = item.stackId;
    if (slot === 'armor') change({ armor: item.location === 'equipped' ? null : key });
    if (slot === 'shield') setShield(item.location === 'equipped' ? 'false' : key);
    if (slot === 'main_hand') weapon(item.isPrimaryAttack ? null : key);
    if (slot === 'off_hand') secondHand(item.offHandHeld ? null : key);
  };
  const active = equipped.activeSet ?? 'melee';
  const swap = (activeSet: 'melee' | 'ranged') => {
    if (active === activeSet) return;
    const { mainHand, offHand, twoHands, shield, shieldStack } = equipped;
    const first = options('main_hand').find((i) => i.melee === (activeSet === 'melee'));
    const hands = equipped.alternate ?? { mainHand: first?.stackId ?? null, shield: false };
    push({
      ...equipment,
      equipped: {
        armor: equipped.armor,
        activeSet,
        ...hands,
        alternate: { mainHand, offHand, twoHands, shield, shieldStack },
      },
    });
  };
  return (
    <main className="gear">
      {blocker.state === 'blocked' && (
        <ConfirmDialog
          open
          title="Выйти без сохранения?"
          confirmLabel="Да, отменить изменения"
          pending={submit.isPending}
          onCancel={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        >
          Несохранённые покупки и изменения экипировки будут отменены. Баланс и вещи останутся
          такими, как при последнем сохранении.
        </ConfirmDialog>
      )}
      <section
        className={'gear__slots' + (artwork === 'ranger' && !portraitUpdatedAt ? ' arania' : '')}
      >
        <header className="gear-name">
          {!portraitUpdatedAt && (
            <Button
              className="art-picker"
              disabled={busy}
              variant="quiet"
              onClick={() => setGallery(true)}
            >
              Облик
            </Button>
          )}
          {gallery && (
            <Modal title="Облик персонажа" open onClose={() => setGallery(false)}>
              <div className="art-options">
                {(['forest', 'ranger'] as const).map((s) => (
                  <button
                    type="button"
                    className={s}
                    key={s}
                    aria-pressed={s === artwork}
                    onClick={() => {
                      if (s !== artwork) push(equipment, s);
                      setGallery(false);
                    }}
                  >
                    <span>{s === 'forest' ? 'Лесной лагерь' : 'Эльфийка'}</span>
                  </button>
                ))}
              </div>
              <p>Выбор применится после сохранения экипировки.</p>
            </Modal>
          )}
          <h1>{name}</h1>
          <p>{summaryLine(loaded.character)}</p>
        </header>
        {portraitUpdatedAt && (
          <Portrait characterId={id} updatedAt={portraitUpdatedAt} size="large" />
        )}
        <div className="gear-stats">
          <span>
            Хиты {sheet.hitPoints.current}/{sheet.hitPoints.max.total}
          </span>
          <span data-testid="gear-ac">КД {sheet.armorClass.total}</span>
          <span>Скорость {sheet.speed.walk?.total ?? 0} фт.</span>
        </div>
        <div className="gear-switch">
          {(['melee', 'ranged'] as const).map((s) => (
            <Button
              key={s}
              disabled={busy}
              aria-pressed={active === s}
              variant={active === s ? 'primary' : 'quiet'}
              onClick={() => swap(s)}
            >
              {s === 'melee' ? 'Ближний бой' : 'Дальний бой'}
            </Button>
          ))}
        </div>
        <div className="doll">
          <div
            className="gear__slot slot-armor"
            title={sheet.inventory.find((i) => i.equipmentSlot === 'armor')?.name ?? 'Доспех'}
          >
            <ItemArt
              item={sheet.inventory.find((i) => i.equipmentSlot === 'armor')}
              icon={sheet.inventory.some((i) => i.equipmentSlot === 'armor') ? undefined : 7}
            />
            <SelectField
              disabled={busy}
              label="Доспех"
              value={selected(equipped.armor)}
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
                <option key={i.stackId} value={i.stackId}>
                  {label(i)}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="gear__slot slot-main" title={held?.name ?? 'Выбрать оружие'}>
            <ItemArt item={held} icon={held ? undefined : 6} />
            <SelectField
              disabled={busy}
              label="Основная рука"
              value={selected(equipped.mainHand)}
              onChange={(event) => weapon(event.target.value || null)}
            >
              <option value="auto">
                Авто ·{' '}
                {equipped.mainHand === 'auto' ? (held?.name ?? 'свободна') : 'первое подходящее'}
              </option>
              <option value="">Свободна</option>
              {options('main_hand').map((i) => (
                <option key={i.stackId} value={i.stackId}>
                  {label(i)}
                  {i.grip === 'two' ? ' · двуручное' : ''}
                </option>
              ))}
            </SelectField>
          </div>
          {held?.grip === 'versatile' && (
            <SelectField
              disabled={busy}
              className="grip"
              label="Хват"
              value={equipped.twoHands ? 'two' : 'one'}
              onChange={(event) => {
                const twoHands = event.target.value === 'two';
                change({
                  mainHand: held.stackId,
                  twoHands,
                  ...(twoHands ? { shield: false, offHand: null } : {}),
                });
              }}
            >
              <option value="one">Одной рукой</option>
              <option value="two">Двумя руками · снять щит</option>
            </SelectField>
          )}
          <div
            className="gear__slot slot-other"
            title={sheet.inventory.find((i) => i.offHandHeld)?.name ?? 'Выбрать оружие'}
          >
            <ItemArt
              item={sheet.inventory.find((i) => i.offHandHeld)}
              icon={sheet.inventory.find((i) => i.offHandHeld) ? undefined : 6}
            />
            <SelectField
              disabled={busy}
              label="Вторая рука"
              value={selected(equipped.offHand)}
              onChange={(event) => secondHand(event.target.value || null)}
            >
              <option value="">Без второго оружия</option>
              {options('main_hand')
                .filter((i) => i.grip !== 'two')
                .map((i) => (
                  <option
                    key={i.stackId}
                    value={i.stackId}
                    disabled={held === i && i.quantity === 1}
                  >
                    {label(i)}
                  </option>
                ))}
            </SelectField>
          </div>
          <div className="gear__slot slot-shield" title={shield?.name ?? 'Щит'}>
            <ItemArt item={shield} icon={18} />
            <SelectField
              disabled={busy}
              label="Щит"
              value={
                equipped.shield === true
                  ? (equipped.shieldStack ?? shield?.stackId ?? 'true')
                  : String(equipped.shield)
              }
              onChange={(event) => setShield(event.target.value)}
            >
              <option value="auto">Авто · по владению</option>
              <option value="false">Без щита</option>
              {shields.map((i) => (
                <option key={i.stackId} value={i.stackId}>
                  {label(i)}
                </option>
              ))}
            </SelectField>
          </div>
        </div>
        <p className="gear-main" aria-live="polite">
          {main
            ? `${main.name} · атака ${signed(main.attackBonus.total)} · урон ${main.damage?.text ?? '—'}`
            : 'В руке нет оружия'}
        </p>
        {purchases.length > 0 && (
          <details className="gear-receipts">
            <summary>
              Покупки · {purchases.length}
              {pendingCost > 0 ? ' · к оплате ' + costText(pendingCost) : ''}
            </summary>
            <ul>
              {purchases
                .slice()
                .reverse()
                .map((p) => (
                  <li key={p.index}>
                    {(preview.data?.names ?? loaded.names)[p.ref.id] ?? 'Предмет'} · {p.quantity} ×{' '}
                    {costText(p.priceCp)} = {costText(p.total)}{' '}
                    {p.index >= committed ? ' · не сохранено' : ''}
                  </li>
                ))}
            </ul>
          </details>
        )}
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
            disabled={busy || !result?.canFinalize}
            onClick={() => submit.mutate()}
            error={submit.error?.message}
          >
            Сохранить экипировку
          </Button>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() =>
              change({
                offHand: null,
                armor: 'auto',
                shield: 'auto',
                shieldStack: null,
                mainHand: 'auto',
                twoHands: false,
              })
            }
          >
            Автоподбор
          </Button>
        </div>
        {history.length > 0 && (
          <div className="gear__actions">
            <Button
              disabled={submit.isPending}
              onClick={() => {
                submit.reset();
                record((h) => h.slice(0, -1));
              }}
            >
              Отменить действие
            </Button>
            <span>Есть несохранённые изменения</span>
          </div>
        )}
      </section>
      <section className="gear__pack">
        <Backpack
          equip={equip}
          sheet={sheet}
          sources={build.sources}
          optionalRules={build.optionalRules}
          apply={apply}
          busy={busy}
        />
        <AttacksSection sheet={sheet} />
      </section>
    </main>
  );
}
