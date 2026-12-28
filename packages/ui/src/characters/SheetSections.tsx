import type { CharacterSheet, Sourced } from '@koster/rules';
import type { ReactNode } from 'react';
import { treasureLabel } from './TreasureDialog';
import { BreakdownValue } from './BreakdownValue';
import {
  ABILITY_ORDER,
  CASTING_KIND_TEXT,
  LOCATION_TEXT,
  SPEED_NAMES,
  SPELL_MODE_TEXT,
  abilityName,
  conditionName,
  creatureTypeName,
  damageTypeName,
  nameOf,
  signed,
  sizeName,
  skillName,
  sortedSkills,
} from './sheet-format';

// Разделы листа только для чтения (этап 4.1). Каждое число — с разбором.

type Names = Record<string, string>;

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sheet-section" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Stat({
  label,
  children,
  testId,
}: {
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div className="stat" data-testid={testId}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">{children}</div>
    </div>
  );
}

export function AbilitiesSection({ sheet }: { sheet: CharacterSheet }) {
  return (
    <Section title="Характеристики">
      <div className="stat-grid">
        {ABILITY_ORDER.map((key) => {
          const ability = sheet.abilities[key];
          return (
            <Stat key={key} label={abilityName(key)} testId={`ability-${key}`}>
              <BreakdownValue value={ability.score} testId={`ability-${key}-score`} />
              <span className="stat__modifier">{signed(ability.modifier)}</span>
            </Stat>
          );
        })}
      </div>
      {sheet.pointBuy && (
        <p className="muted">
          Закуп: потрачено {sheet.pointBuy.spent} из {sheet.pointBuy.budget}, осталось{' '}
          {sheet.pointBuy.remaining}
        </p>
      )}
    </Section>
  );
}

export function CombatSection({ sheet }: { sheet: CharacterSheet }) {
  return (
    <Section title="Бой">
      <div className="stat-grid">
        <Stat label="Класс Доспеха" testId="armor-class">
          <BreakdownValue value={sheet.armorClass} testId="armor-class-value" />
        </Stat>
        <Stat label="Хиты" testId="hit-points">
          <BreakdownValue value={sheet.hitPoints.max} testId="hit-points-value" />
        </Stat>
        <Stat label="Инициатива">
          <BreakdownValue value={sheet.initiative} format="modifier" testId="initiative-value" />
        </Stat>
        <Stat label="Бонус мастерства">
          <BreakdownValue value={sheet.proficiencyBonus} format="modifier" />
        </Stat>
        <Stat label="Пассивное Восприятие">
          <BreakdownValue value={sheet.passivePerception} testId="passive-perception-value" />
        </Stat>
        <Stat label="Кости хитов">
          {sheet.hitDice.map((d) => `${d.total}к${d.die}`).join(', ') || '—'}
        </Stat>
        {Object.entries(sheet.speed).map(([kind, value]) =>
          value ? (
            <Stat key={kind} label={`Скорость: ${SPEED_NAMES[kind] ?? kind}`}>
              <BreakdownValue value={value} testId={`speed-${kind}`} />
              <span className="muted"> фт.</span>
            </Stat>
          ) : null,
        )}
        {Object.entries(sheet.senses).map(([kind, value]) => (
          <Stat key={kind} label={value.label}>
            <BreakdownValue value={value} />
            <span className="muted"> фт.</span>
          </Stat>
        ))}
      </div>
      <p className="muted">
        Размер: {sizeName(sheet.size)}; вид: {creatureTypeName(sheet.creatureType)}
      </p>
    </Section>
  );
}

export function SavesAndSkillsSection({ sheet }: { sheet: CharacterSheet }) {
  return (
    <Section title="Спасброски и навыки">
      <div className="two-columns">
        <table className="sheet-table" aria-label="Спасброски">
          <tbody>
            {ABILITY_ORDER.map((key) => (
              <tr key={key}>
                <td>{sheet.savingThrows[key].proficient ? '●' : '○'}</td>
                <td>{abilityName(key)}</td>
                <td>
                  <BreakdownValue
                    value={sheet.savingThrows[key].total}
                    format="modifier"
                    testId={`save-${key}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="sheet-table" aria-label="Навыки">
          <tbody>
            {sortedSkills(sheet.skills).map(([code, skill]) => (
              <tr key={code}>
                <td title={`множитель владения ${skill.multiplier}`}>
                  {skill.multiplier >= 2 ? '◆' : skill.multiplier > 0 ? '●' : '○'}
                </td>
                <td>
                  {skillName(code)} <span className="muted">({abilityName(skill.ability)})</span>
                </td>
                <td>
                  <BreakdownValue value={skill.total} format="modifier" testId={`skill-${code}`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function SourcedList({ items, names }: { items: Sourced<string>[]; names: Names }) {
  if (items.length === 0) return <>—</>;
  return (
    <>
      {items.map((item, index) => (
        <span key={item.value} title={item.sources.map((s) => nameOf(names, s)).join(', ')}>
          {index > 0 && ', '}
          {item.value}
        </span>
      ))}
    </>
  );
}

function codes(items: Sourced<string>[], label: (code: string) => string): Sourced<string>[] {
  return items.map((item) => ({ ...item, value: label(item.value) }));
}

export function ProficienciesSection({ sheet, names }: { sheet: CharacterSheet; names: Names }) {
  const p = sheet.proficiencies;
  const defenses: [string, Sourced<string>[]][] = [
    ['Сопротивление', codes(sheet.resistances, damageTypeName)],
    ['Иммунитет', codes(sheet.immunities, damageTypeName)],
    ['Уязвимость', codes(sheet.vulnerabilities, damageTypeName)],
    ['Иммунитет к состояниям', codes(sheet.conditionImmunities, conditionName)],
  ];
  return (
    <Section title="Владения и защита">
      <dl className="facts" data-testid="proficiencies">
        <dt>Доспехи</dt>
        <dd>
          <SourcedList items={p.armor} names={names} />
        </dd>
        <dt>Оружие</dt>
        <dd>
          <SourcedList items={p.weapons} names={names} />
        </dd>
        <dt>Инструменты</dt>
        <dd>
          <SourcedList
            items={p.tools.map((t) => ({
              ...t,
              value: t.multiplier >= 2 ? `${t.value} (компетентность)` : t.value,
            }))}
            names={names}
          />
        </dd>
        <dt>Транспорт</dt>
        <dd>
          <SourcedList items={p.vehicles} names={names} />
        </dd>
        <dt>Языки</dt>
        <dd>
          <SourcedList items={p.languages} names={names} />
        </dd>
        {defenses
          .filter(([, items]) => items.length > 0)
          .map(([label, items]) => (
            <FactRow key={label} label={label}>
              <SourcedList items={items} names={names} />
            </FactRow>
          ))}
      </dl>
    </Section>
  );
}

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function FeaturesSection({ sheet, names }: { sheet: CharacterSheet; names: Names }) {
  const resources = Object.entries(sheet.resources);
  return (
    <Section title="Умения и особенности">
      <ul className="plain-list" data-testid="features">
        {sheet.features.map((f) => (
          <li key={`${f.sourceId}-${f.key}`}>
            {f.name} <span className="muted">— {nameOf(names, f.sourceId)}</span>
          </li>
        ))}
      </ul>
      {resources.length > 0 && (
        <dl className="facts">
          {resources.map(([code, r]) => (
            <FactRow key={code} label={code}>
              {r.value}
            </FactRow>
          ))}
        </dl>
      )}
    </Section>
  );
}

export function AttacksSection({ sheet }: { sheet: CharacterSheet }) {
  if (sheet.attacks.length === 0) return null;
  return (
    <Section title="Атаки">
      <table className="sheet-table" aria-label="Атаки">
        <thead>
          <tr>
            <th>Оружие</th>
            <th>Атака</th>
            <th>Урон</th>
          </tr>
        </thead>
        <tbody>
          {sheet.attacks.map((a) => (
            <tr key={a.stackId} data-testid={`attack-${a.itemId}`}>
              <td>
                {a.name}
                {a.offHand && (
                  <span className="muted">
                    {a.isPrimary ? ' (в обеих руках)' : ' (вторая рука)'}
                  </span>
                )}
                {a.isPrimary && !a.offHand && (
                  <span className="muted"> {a.usingTwoHands ? '(двумя руками)' : '(в руке)'}</span>
                )}
                {a.range && (
                  <div className="muted">
                    Дистанция {a.range.normalFt}/{a.range.longFt} фт.
                  </div>
                )}
                {a.ammunition && (
                  <div>
                    {a.ammunition.name} × {a.ammunition.quantity}
                  </div>
                )}
                {a.notes.map((n) => (
                  <div key={n} className="muted">
                    {n}
                  </div>
                ))}
              </td>
              <td>
                <BreakdownValue value={a.attackBonus} format="modifier" />
              </td>
              <td>
                {a.damage
                  ? `${a.damage.text} ${a.damage.type ? damageTypeName(a.damage.type).toLowerCase() : ''}`
                  : '—'}
                {a.damage && (
                  <div className="muted">
                    От {a.damage.min} до {a.damage.max}
                  </div>
                )}
                {a.bonusDamage && <div>Бонусная атака · {a.bonusDamage.text}</div>}
                {a.versatile && (
                  <div className="muted">
                    {a.usingTwoHands ? 'одной рукой' : 'двумя руками'} · {a.versatile.text}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

export function SpellsSection({ sheet }: { sheet: CharacterSheet }) {
  if (sheet.spellcasting.length === 0 && sheet.spells.length === 0) return null;
  const slots = sheet.spellSlots
    .map((count, index) => (count > 0 ? `${index + 1} ур. — ${count}` : null))
    .filter((x) => x !== null);
  return (
    <Section title="Заклинания">
      <div className="stat-grid">
        {sheet.spellcasting.map((s) => (
          <div key={s.key} className="stat" data-testid={`casting-${s.key}`}>
            <div className="stat__label">
              {s.title}: {CASTING_KIND_TEXT[s.kind] ?? s.kind}
              {s.ability && `, ${abilityName(s.ability)}`}
            </div>
            <div className="casting-values">
              {s.saveDc && (
                <span>
                  Сл <BreakdownValue value={s.saveDc} />
                </span>
              )}
              {s.attackBonus && (
                <span>
                  атака <BreakdownValue value={s.attackBonus} format="modifier" />
                </span>
              )}
              {s.prepared && (
                <span>
                  подготовить <BreakdownValue value={s.prepared} />
                </span>
              )}
              {s.cantrips !== null && <span>заговоров {s.cantrips}</span>}
              {s.known !== null && <span>известных {s.known}</span>}
              {s.spellbook !== null && <span>в книге {s.spellbook}</span>}
            </div>
          </div>
        ))}
      </div>
      <p>
        Ячейки: {slots.length > 0 ? slots.join(', ') : 'нет'}
        {sheet.pactSlots &&
          `; Магия договора — ${sheet.pactSlots.count} яч. ${sheet.pactSlots.level} ур.`}
      </p>
      <ul className="plain-list" aria-label="Список заклинаний">
        {sheet.spells.map((spell) => (
          <li key={`${spell.sourceKey}-${spell.spellId}`}>
            {spell.name}{' '}
            <span className="muted">
              ({spell.level === 0 ? 'заговор' : `${spell.level} ур.`},{' '}
              {SPELL_MODE_TEXT[spell.mode] ?? spell.mode})
            </span>
            {spell.damage.map((d) => (
              <span key={d.label} className="muted">
                {' '}
                — {d.label}: {d.dice}
                {d.type && ` ${damageTypeName(d.type).toLowerCase()}`}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function EquipmentSection({ sheet }: { sheet: CharacterSheet }) {
  const c = sheet.coins;
  const coins = [
    ['пм', c.pp],
    ['зм', c.gp],
    ['эм', c.ep],
    ['см', c.sp],
    ['мм', c.cp],
  ]
    .filter(([, n]) => Number(n) > 0)
    .map(([label, n]) => `${n} ${label}`);
  return (
    <Section title="Снаряжение">
      <ul className="plain-list" data-testid="inventory">
        {sheet.inventory.map((item) => (
          <li key={item.stackId}>
            {item.pinned && <strong>Под рукой · </strong>}
            {item.name}
            {item.treasure && <span className="muted"> · {treasureLabel(item.treasure)}</span>}
            {item.quantity > 1 && ` × ${item.quantity}`}{' '}
            <span className="muted">
              (
              {item.containerId
                ? `внутри · ${sheet.inventory.find((t) => t.stackId === item.containerId)?.name}`
                : (LOCATION_TEXT[item.location] ?? item.location)}{' '}
              · {item.source})
            </span>
          </li>
        ))}
      </ul>
      <dl className="facts">
        <dt>Деньги</dt>
        <dd>{coins.length > 0 ? coins.join(', ') : 'нет'}</dd>
        <dt>Вес, фунтов</dt>
        <dd>
          <BreakdownValue value={sheet.weight.total} testId="weight-total" /> из{' '}
          <BreakdownValue value={sheet.weight.capacity} />
          {sheet.weight.unknownWeightItems > 0 && (
            <span className="muted">
              {' '}
              (вес неизвестен у {sheet.weight.unknownWeightItems} вещей)
            </span>
          )}
        </dd>
      </dl>
    </Section>
  );
}

export function ReviewSection({ sheet, names }: { sheet: CharacterSheet; names: Names }) {
  if (sheet.review.length === 0) return null;
  return (
    <Section title="Механика без данных">
      <p className="muted">
        Эти особенности движок не применил: их механика ещё не записана данными (Р77).
      </p>
      <ul className="plain-list" data-testid="review">
        {sheet.review.map((r, index) => (
          <li key={`${r.sourceId}-${r.text}-${index}`}>
            {nameOf(names, r.sourceId)}: {r.text} <span className="muted">— {r.reason}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
