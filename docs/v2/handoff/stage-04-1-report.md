# Отчёт: этап 4.1 — Персонаж 1-го уровня

Дата: 2026-11-07. Бриф: `stage-04-1-brief.md`. Ветка: `stage-04-1-character`. Пулл-реквест: не создан.

Статус: **промежуточный** — часть А (движок правил) готова; части Б и В впереди, часть Г — после Д1.

## Часть А — движок правил

Коммиты: `aa7ff72` (движок), `bae8731` (тесты), затем компетентность и подписи чувств и этот отчёт.

### Готово, когда (часть А брифа)

- [x] Все сценарии раздела 21 (21.1–21.7) и 13 контрольных персонажей 1-го уровня — тестами, сходятся с расчётом вручную.
- [x] Каждое число листа возвращает разбор (`Breakdown`): тест проверяет, что части складываются в итог.
- [x] Неизвестная механика видна: цель вне словаря — ошибка `unknown_target`; особенность без данных — пункт `review` (`needs_rule_review`) и предупреждение `rule_review`.
- [x] `npm run check` зелёный: 38 файлов, 370 тестов (из них движок — 3 файла, 64 теста).

### Сделано

Пакет `packages/rules` (зависит только от `@koster/shared` и `zod`; без базы, сети, React и времени):

| Файл | Что |
| --- | --- |
| `model/rule-grant.ts` | `RuleGrant` (раздел 5) — Zod; операции раздела 19; условия |
| `model/choice.ts` | `ChoiceDef` — обязательные выборы; `EffectSpec` и `FeatureEffects` (`feature-effects/v1`) — механика данными для части Б |
| `model/targets.ts` | **словарь целей** (см. ниже) и проверка `isKnownEffect` |
| `model/build.ts` | `CharacterBuild` (`character-build/v1`) — вход и то, что хранит `user.db` |
| `model/catalog.ts` | `CatalogEntry`, `CatalogSnapshot` — каталог на входе |
| `model/sheet.ts` | `CharacterSheet`, `Breakdown`, `Issue`, `EngineResult` — выход |
| `collect/*` | перевод `race-`, `class-`, `subclass-`, `background-`, `feat-rules/v1` в выдачи и выборы; механика особенностей поверх |
| `resolve/*` | проверка ответов на выборы и превращение их в выдачи |
| `compute/*` | характеристики и закуп, навыки, хиты, КД, скорости, снаряжение, атаки, заклинания, списки |
| `validate.ts` | проверки раздела 20, которые не сделали шаги расчёта |
| `engine.ts` | `computeCharacter(build, snapshot) → { sheet, issues, canFinalize }` |
| `seed-effects.ts` | **предварительно**: механика особенностей 1-го уровня 13 классов, рас и двух черт контрольных персонажей — образец для части Б |
| `fixtures/catalog-sample.json` | образец каталога v18 (819 объектов, только механика и названия) |
| `scripts/export-rules-fixture.mjs` | выгрузка образца из `catalog.db`; это же — образец отображения строк базы в `CatalogEntry` для части В |

Порядок расчёта (`engine.ts`), всё с нуля при каждом вызове:

1. Источники: раса + разновидность, предыстория, классы по строкам `levels`, подкласс. Каждый кладёт выдачи и объявляет выборы.
2. Выборы разрешаются по кругу, пока список растёт (черта даёт свои выборы, вариант особенности — свои). Затем выбор предметов в выбранных вариантах снаряжения.
3. Заклинания: число заговоров, известных и книги — из выдач; подготовленные — после характеристик (`модификатор + уровень класса`, половина — у `half`/`artificer`, минимум 1).
4. Повторные владения навыком или инструментом — выбор замены `dup#…` (PHB, раздел 9 документа движка).
5. Инвентарь, что надето, потом все числа с учётом надетого (условия `armor`/`shield`).
6. Валидация, список ссылок `references` (ID + ревизия всех использованных объектов).

### Словарь эффектов

Это контракт для частей Б и В. Механика объекта — набор выдач `RuleGrant`; данные пишутся как `EffectSpec` (без источника — его ставит движок).

#### Выдача (`RuleGrant`, `model/rule-grant.ts`)

| Поле | Смысл |
| --- | --- |
| `id` | стабильный: `<объект>#<номер>`; одинаковый вход — одинаковые `id` |
| `sourceEntityId`, `sourceType`, `sourceTitle`, `sourceUrl` | откуда: `race`, `subrace`, `class`, `subclass`, `background`, `feat`, `item`, `spell`, `feature`, `base`, `override` |
| `edition` | всегда `5e_2014` |
| `unlockLevel` | с какого уровня действует; выше уровня персонажа — не применяется («Тьма» тифлинга с 5-го) |
| `target` | цель из словаря ниже |
| `operation` | операция раздела 19 |
| `value` | значение: число, код, объект (см. «Значение» в таблице целей) |
| `conditions` | условия: `{kind:'armor', state:'none'\|'any'\|'light'\|'medium'\|'heavy'}`, `{kind:'shield', equipped}`, `{kind:'text', text}` — ситуативное: в итог не входит, показывается примечанием `notes` |
| `stackingGroup` | выдачи одной группы на одну цель не складываются — берётся наибольшая |
| `choiceId` | выдача появилась из выбора игрока |

#### Операции (раздел 19)

| Операция | Как сводится |
| --- | --- |
| `setBase` | база; из нескольких — наибольшая |
| `replace` | заменяет базу (последняя побеждает) |
| `max` | «не меньше N»: тёмное зрение из двух источников — большее |
| `add` | прибавка; складываются, кроме общей `stackingGroup` |
| `min` | предел сверху: «не больше N» |
| `formula` | формула: альтернативный КД, подготовленные заклинания |
| `proficiency` | владение; `value` — множитель бонуса мастерства (1; ½ — «Мастер на все руки»); из нескольких — наибольший, бонус один раз |
| `expertise` | компетентность: множитель 2 |
| `grant` | выдать: язык, сопротивление, особенность, заклинание |
| `choice` | только внутри движка: выбор объявляется `ChoiceDef`, в данных — массив `choices` |

Порядок свода числа: база → `replace` → `max` → `add` (с группами) → `min`. Нет ни базы, ни частей — значение `null` (неизвестно), а не 0.

#### Цели

`<код>` — код из справочников `@koster/shared` (`ABILITIES`, `SKILLS`, `DAMAGE_TYPES`, `CONDITIONS`); `<id>` — ID каталога с `:` → `-` (`item:thieves-tools` → `item-thieves-tools`, функции `idKey`/`keyId`); навыки — коды с подчёркиванием (`skill.sleight_of_hand`, функции `skillTarget`/`skillIdOf`: в каталоге ID через дефис).

| Цель | Операции | Значение | Что |
| --- | --- | --- | --- |
| `ability.<str…cha>` | setBase, add, replace, max, min | число | значение характеристики; база закупа добавляется движком |
| `ability_cap.<str…cha>` | setBase | число | предел выше 20 («Первобытный чемпион» — 24); по умолчанию 20 |
| `save.<str…cha>`, `save.all` | proficiency, add | множитель / число | спасброски |
| `skill.<код>`, `skill.all` | proficiency, expertise, add | множитель / число | навыки |
| `check.<str…cha>`, `check.all` | proficiency, add | множитель (½) / число | проверки характеристики без владения; действует на навыки этой характеристики и на инициативу (проверка Ловкости), если у них множитель меньше |
| `passive.<код навыка>` | add | число | пассивное значение («Наблюдательный» +5) |
| `initiative` | add | число или `{ ability }` | инициатива |
| `proficiency_bonus` | setBase, add | число | из таблицы класса |
| `speed.<walk\|fly\|swim\|climb\|burrow>` | setBase, replace, add, max | футы или `"walk"` | виды скорости — отдельно; `"walk"` — равна ходьбе |
| `ac.formula` | formula, setBase | `{ base, abilities[], dexMax?, shield }` | альтернативная формула КД без доспеха; выбирается одна лучшая; `shield: false` — не со щитом (монах) |
| `ac.bonus` | add | число | прибавка к КД (с условием: «Оборона» — `armor: any`) |
| `hp.max` | add | число | постоянная прибавка к максимуму хитов |
| `hp.per_level` | add | число | за каждый уровень персонажа («Дварфийская выдержка», «Крепкий», «Драконья устойчивость») |
| `hit_dice.d<4…12>` | add | число костей | отдельный пул на каждую кость |
| `sense.<darkvision\|blindsight\|tremorsense\|truesight>` | setBase, replace, max, add | футы | чувства; раса даёт `max` |
| `resistance.<код>`, `immunity.<код>`, `vulnerability.<код>` | grant | `true` | урон |
| `condition_immunity.<код>` | grant | `true` | состояния |
| `size`, `creature_type` | setBase, replace | код | размер, вид существа |
| `carry.size_steps` | add | число | грузоподъёмность на N категорий больше («Мощное телосложение») |
| `language.<код>` | grant | `true` | язык (`language.elvish`) |
| `armor.<light\|medium\|heavy\|shield>` | proficiency | 1 | доспехи и щиты |
| `weapon.<simple\|martial\|improvised\|firearms\|item-…>` | proficiency | 1 | оружие: категория, группа или вид |
| `tool.item-…` | proficiency, expertise | множитель | инструменты |
| `vehicle.<land\|water>` | proficiency | 1 | транспорт |
| `attack.<weapon\|melee_weapon\|ranged_weapon\|spell>` | add | число | бонус атаки («Стрельба» +2 — `attack.ranged_weapon`) |
| `damage.<weapon\|melee_weapon\|ranged_weapon>` | add | число | постоянная прибавка к урону; ситуативная — с условием `text` («Дуэлянт») |
| `weapon_ability` | grant | `{ ability, when: WeaponFilter }` | атака другой характеристикой («Боевые искусства» — Ловкость) |
| `weapon_damage_die` | max | `{ dice, when }` | кость урона не меньше этой; `dice: "resource:martial_arts"` — из столбца таблицы класса (растёт сама) |
| `spell_dc` | add | число | прибавка к Сл заклинаний |
| `spellcasting.<id>` | grant | `{ ability, progression, kind, classId, classLevel }` | источник магии класса (ставит движок из `class-rules`) |
| `spells.<cantrips\|known\|spellbook>.<id источника>` | setBase, add | число | число заговоров, известных, записанных в книгу |
| `spells.prepared.<id источника>` | formula, add | число | прибавка к подготовленным (база считается движком) |
| `spell_slots.<1…9>` | setBase, add | число | ячейки |
| `pact_slots` | setBase | `{ count, level }` | ячейки Магии договора |
| `spell.spell-…` | grant | `{ sourceKey, mode, ability? }` | выданное заклинание; `mode`: `granted`, `alwaysPrepared`, `atWill`, `oncePerRest` (15.3); у не-классового `sourceKey` (раса, черта) появляется источник магии `innate` со своей характеристикой |
| `feature.<ключ>` | grant | `{ name, level }` | строка «Умения и особенности» |
| `resource.<код>` | setBase, add | число или кость | ресурс или столбец таблицы класса (`rages`, `martial_arts`, `lay_on_hands`) |
| `needs_rule_review` | grant | `{ text, reason }` | механика не записана данными |

`WeaponFilter`: `{ categories?: ['simple'|'martial'], ranges?: ['melee'|'ranged'], itemIds?: [...], excludeProperties?: [...] }` — `itemIds` подходят всегда, остальное — по категории и без исключённых свойств.

#### Выборы (`ChoiceDef`, `model/choice.ts`)

| Поле | Смысл |
| --- | --- |
| `id` | полный стабильный ключ ответа в сборке (форматы ниже) |
| `kind` | `skill`, `expertise`, `tool`, `weapon`, `language`, `proficiency` (навык или инструмент), `ability` (+`amount`), `ability_option`, `equipment_option`, `equipment_item`, `spell`, `feat`, `option` |
| `count`, `upTo` | сколько выбрать; `upTo` — можно меньше (подготовленные) |
| `options` | шаблоны значений; `null` — «из любых» этого вида |
| `except`, `allowRepeat`, `amount`, `max` | исключения, повторы (два одинаковых оружия), прибавка характеристики, предел |
| `optionGrants` | для `option`: значение → `{ label, grants, choices }` (боевой стиль, драконий предок, размер, вариант увеличения характеристик) |
| `spell` | для `spell`: `{ sourceKey, mode, levels, classLists, ability?, subsetOf? }` |
| `yields` | дополнительные выдачи за каждое значение, `{option}` в цели — код значения («Устойчивый»: `save.{option}`) |
| `equipment` | для `equipment_option`: варианты строки снаряжения |

Шаблоны значений: точный ID; `any:skill`, `any:tool`, `any:language`, `any:feat`, `any:ability`; `group:<категория предмета>`; `category:simple|martial` (оружие); `proficient:skill|tool` (компетентность — проверяется после всех владений); `spells:class:wizard:0` (заклинание списка класса этого уровня).

Форматы `id` выборов (их хранит сборка): `race:human#languages`, `race:variant-human#ability.0`, `race:x#skills.0`, `race:x#tools.0`, `race:x#mixed.0`, `race:x#size`, `race:x#ability.option`; `background:x#skills.0`, `#tools.0`, `#mixed.0`, `#languages.0`, `#feat` (Р78); `class:x#skills.0`, `#tools.0`, `#mixed.0`, `#equipment.<строка>`, `#equipment.<строка>.<вариант>.<часть>`; `class:x#cantrips`, `#known`, `#spellbook`, `#prepared`; особенности — `<объект>#<особенность>.<ключ>` (`class:fighter#fighting-style.style`, `race:variant-human#Черта.feat`); черта — `feat:x#ability.0` и т. п.; замена повтора — `dup#skill.history`, `dup#tool.item-thieves-tools`.

Значения ответов: ID каталога (`skill:history`, `item:lute`, `spell:fire-bolt`, `feat:alert`, `language:elvish`), код характеристики (`str`), номер варианта (`"0"`), ключ варианта (`defense`, `red`).

#### Механика особенностей данными (`feature-effects/v1`)

```ts
{
  schemaVersion: 'feature-effects/v1',
  entityId: 'class:fighter',      // объект каталога
  feature: 'fighting-style',      // ключ особенности класса / название из textOnly расы / '*' — черта целиком
  grants: EffectSpec[],           // { target, operation, value, conditions?, stackingGroup?, unlockLevel? }
  choices: ChoiceDef[],           // id — короткий ключ, движок добавит '<entityId>#<feature>.'
  textReason?: string,            // механики на листе нет: повествовательное, действие в бою
}
```

Где движок ищет запись:

- раса и разновидность — каждая строка `textOnly`; особенность разновидности с тем же названием заменяет расовую;
- класс — каждая особенность (`data.features`, `key`) до уровня класса, кроме опциональных TCE; без записи — `review` (кроме `spellcasting`/`pact-magic` и выбора подкласса — их считает движок);
- подкласс — каждая особенность по `nameRu` (у особенностей подклассов `key: null`, названия заглавными: `БОНУСНОЕ ВЛАДЕНИЕ`);
- предыстория — строки `textOnly`;
- черта — `feature: '*'`; без записи — `review` для `textOnly`, а у черты не `full` и без `textOnly` — «механика сверх схемы не записана данными (Р77)».

Запись с `textReason` и пустыми `grants` закрывает пункт проверки. Сейчас записи — в `seed-effects.ts` (50 записей, предварительно).

#### Вход и выход

- Вход: `CharacterBuild` (схема `characterBuildSchema`) и `CatalogSnapshot { entries: Map<id, CatalogEntry>, effects: FeatureEffects[], officialSourceIds? }`. Снимок должен содержать объекты сборки и варианты выборов (для заклинаний — все заклинания нужных уровней: списки выбора строятся из снимка).
- Выход: `CharacterSheet` (все числа — `Breakdown { label, total, parts[], notes? }`), `issues[]` (`code`, `severity`, `message`, `path`, `sourceId`), `canFinalize` — нет ошибок. В листе есть `choices` (все объявленные выборы с ответами — по ним конструктор строит шаги), `review`, `references`.

Коды ошибок (блокируют): `name_required`, `player_required`, `race_required`, `background_required`, `class_required`, `alignment_required`, `subrace_required`, `subrace_mismatch`, `subclass_required`, `subclass_mismatch`, `point_buy_over`, `point_buy_range`, `standard_array`, `ability_missing`, `choice_incomplete`, `choice_invalid`, `choice_duplicate`, `choice_too_many`, `expertise_without_proficiency`, `gold_range`, `gold_unavailable`, `equip_missing`, `missing_entity`, `edition_mix`, `source_disabled`, `bad_rules`, `unknown_target`, `level_order`, `multiclass_unsupported`. Предупреждения: `point_buy_left`, `revision_mismatch`, `withdrawn`, `armor_not_proficient`, `overloaded`, `weak_casting_ability`, `rule_review`, `choice_incomplete` у `upTo` (подготовлено меньше лимита).

### Как проверено

| Проверка | Команда или сценарий | Результат |
| --- | --- | --- |
| Lint, типы, все тесты | `npm run check` | прошло: 38 файлов, 370 тестов |
| Сценарии 21.1–21.7 | `scenarios.test.ts` | прошло |
| 13 контрольных персонажей | `control-characters.test.ts`: хиты, КД, инициатива, скорость, пассивное Восприятие, спасброски, атаки, Сл, атака заклинанием, заговоры, известные/подготовленные, книга, ячейки — ожидания посчитаны вручную в комментариях `fixtures/characters.ts` | прошло |
| Правила движка | `engine.test.ts`: словарь, `unknown_target`, `needs_rule_review`, повтор владения и замена, компетентность, замена скорости, условный бонус, «Устойчивый», раздел 20, источник, ревизия, редакция, золото, разбор складывается в итог, детерминизм | прошло |

Контрольные персонажи: варвар — полуорк, чужеземец; бард — человек, артист; жрец жизни — холмовой дварф, прислужник; друид — лесной эльф, отшельник; воин — разновидность человека, солдат, «Бдительный»; монах — легконогий полурослик, беспризорник; паладин — драконорождённый, благородный; следопыт — высший эльф, народный герой; плут — полуэльф, преступник; чародей драконьей крови — тифлинг, мудрец; колдун исчадия — полуэльф, шарлатан; волшебник — скальный гном, мудрец; изобретатель — горный дварф, гильдейский ремесленник.

### Не сделано или не проверено

- Невладение надетым доспехом (`armor_not_proficient`) — проверка есть, теста нет: у 13 стартовых наборов нет доспеха без владения — тест появится с инвентарём (4.3) или ручной экипировкой.
- Уровни выше 1-го: модель держит (`levels`, `unlockLevel`, хиты среднее/бросок), но `unlockLevel` класса сравнивается с уровнем персонажа, а не класса; мультикласс — ошибка `multiclass_unsupported`. Это этап 4.2.
- Опциональные особенности TCE (Р74) пропускаются, заклинания `optionalClasses` — только при `optionalRules: true`. Выбор опциональных особенностей — 4.2.
- Урон заговоров — из `rules.scaling` (`what: damage`); связи `scaling` с конкретным эффектом нет (известно с 3.5), атака/спасбросок заклинания не показываются — нужна механика `effects` (Р49).
- Безоружный удар монаха и импровизированное оружие — не атаки листа (нет предмета).
- Наборы снаряжения раскладываются на вещи: у наборов в каталоге нет веса, у вещей есть. Вещи набора без `itemId` — вес неизвестен (`unknownWeightItems`).

### Предлагаемые решения для раздела 2

Главный чат переносит их в техническую документацию только после согласия автора.

- Словарь эффектов и формат `feature-effects/v1` — как в этом отчёте; механика черт и особенностей (Р77) пишется в этом формате — так часть Б и движок говорят на одном языке.
- Персонаж хранится как `CharacterBuild` (`character-build/v1`): только ввод и ссылки «ID + ревизия»; ответы на выборы — по `id` выборов; лист всегда пересчитывается.
- Повтор владения навыком или инструментом из двух источников — блокирующий выбор замены `dup#…` (PHB): так раздел 20 «разрешены дубли владений» проверяется данными.

### Новые открытые вопросы

- **Разновидность заменяет или добавляет увеличение характеристик?** В `race-rules/v1` флага нет. Предварительно: раса с полным увеличением (+3 и больше: человек, тифлинг, драконорождённый) — разновидность заменяет (разновидность человека, тифлинги SCAG) и необязательна; раса с +2 (дварф, эльф, полурослик, гном) — разновидность добавляет и обязательна (`raceIsComplete`, `from-race.ts`). Предлагается флаг в данных (`variantMode`, `variantRequired`) — часть Б или этап каталога.
- **Где хранить `feature-effects/v1`?** Предварительно — `seed-effects.ts` в движке. Предлагается: `data/reviewed/effects/*.json` → сборка кладёт в каталог (новое поле `rules_json` или своя таблица); решает часть Б. Ключи особенностей подклассов — `nameRu` заглавными (у них `key: null`); стоит дать подклассам ключи, как классам (Р80/Р81), до релиза — ключи попадут в данные.
- **Тайные языки** друидов и воров — объектов-языков в каталоге нет; сейчас `textReason`. Нужно ли добавить `language:druidic`, `language:thieves-cant`? — к части Б.
- **Список подготовленных** жреца и друида строится из всего списка класса снимка: части В нужно передавать в снимок все заклинания доступных уровней (или движку — отдельный индекс заклинаний).
- Число подготовленных при `progression: half/artificer` — `floor(уровень / 2)` (PHB, TCE); у паладина 1-го уровня источника магии нет (нет ячеек и заговоров) — так и задумано по 15.4.

### Что важно знать следующему этапу

Части Б:

- Каждая запись — `FeatureEffects`; тест `engine.test.ts` проверяет, что все записи проходят схему и словарь. Для черт добавлять тест на число листа.
- Нужна новая цель — добавить её в `TARGETS` (`model/targets.ts`) с описанием; иначе `unknown_target`.
- Особенности, растущие по уровням: одно правило, значение — из столбца таблицы (`resource:…`) или несколько выдач с `unlockLevel`.
- После переноса `seed-effects.ts` в каталог тест «у 13 контрольных персонажей `review` пуст» должен остаться зелёным.

Части В:

- Вызов: `computeCharacter(build, snapshot)`. Снимок собирать из `catalog.db` так же, как `scripts/export-rules-fixture.mjs` (поля `race`, `features`, `background.grantsFeats`, `item`, `spell.subclassIds`, `skill`); `effects` — из части Б.
- При записи проверять `sheet.references` (все ID и ревизии существуют); `revision_mismatch` от движка — сигнал ручного режима.
- `POST /preview` = `computeCharacter` без записи; `finalize` — только при `canFinalize`.
- Источники: `build.sources = null` → `snapshot.officialSourceIds` (Р84: все официальные книги 2014); не передан — фильтра нет.

Общее:

- Образец каталога для тестов пересобирается: `node scripts/export-rules-fixture.mjs` (+ `npx prettier --write packages/rules/src/fixtures/catalog-sample.json`). Новые объекты — в `ROOT_IDS` скрипта.
- Импорт тестового файла из другого тестового файла запускает его тесты дважды — общие сборки лежат в `fixtures/characters.ts`.

### Отклонения от брифа

- Механика особенностей 1-го уровня (Р77) частично записана уже в части А (`seed-effects.ts`, предварительно) — без неё нельзя было посчитать контрольных персонажей (Защита без доспехов, боевой стиль, компетентность, книга волшебника, наследие тифлинга). Часть Б переносит и дописывает.
- Число подготовленных заклинаний считает движок по общему правилу PHB, а не данные класса (в `class-rules/v1` такого поля нет).

## Часть В — `user.db`, API персонажей, «Мои персонажи»

Коммиты: `71e6467` (user.db), `ebd5282` (API), `e1014fb` (экран и запуск), `c4a6dc7` (e2e), `843310c` (package-lock), затем этот отчёт.

### Готово, когда (часть В брифа)

- [x] Черновик и готовый персонаж сохраняются и открываются; ссылка на несуществующую ревизию — ручной режим с предупреждением (тест API).
- [x] Сервер считает лист тем же движком (`computeCharacter`); каждое число на экране раскрывается в разбор.
- [x] Playwright на полном и тестовом каталоге: по 17 сценариев; новый — «черновик из API → Мои персонажи → лист с разбором».
- [ ] `npm run check` зелёный — **не целиком**: мои файлы проходят lint, prettier, типы и тесты; красное — в незакоммиченной работе части Б (см. «Не сделано»).

### Сделано

| Где | Что |
| --- | --- |
| `packages/db/src/user/schema.ts` | таблица `characters`: `id` (UUID), `status` `draft`/`final` (CHECK), `build_version`, `build_json` (сборка `character-build/v1`), копии для списка (`name`, `level`, `race_id`, `subrace_id`, `class_id`, `background_id`), `catalog_version` при записи, `created_at`, `updated_at`, `finalized_at` |
| `packages/db/drizzle/user/` | миграции Drizzle (`npm run db:generate:user -w @koster/db`, конфиг `drizzle.user.config.ts`) |
| `packages/db/src/user/open.ts` | `openUserDb(file, { backupDir, migrationsFolder })`: считает непримененные миграции; если в базе уже есть таблицы — бэкап `VACUUM INTO data/backups/user-<время>-before-migration.db`, потом миграции. Режим WAL |
| `packages/db/src/user/characters.ts` | запросы к строкам: страница списка (новые изменения первыми), чтение, запись, изменение, удаление |
| `packages/server/src/characters/snapshot.ts` | снимок каталога для движка — **весь каталог** (~1,7 тыс. объектов) с текущими ревизиями; отображение строк — как в `scripts/export-rules-fixture.mjs`, плюс `spell.school` и `language.secret` для части Б; собирается один раз на соединение. `officialSourceIds` — книги с `edition = '5e_2014'` (Р84) |
| `packages/server/src/characters/effects.ts` | `loadFeatureEffects` — единственное место, откуда сервер берёт механику сверх каталога. Часть Б уже перенесла механику в `rules.effects` объектов, движок читает её сам, поэтому здесь пусто |
| `packages/server/src/characters/service.ts` | проверка сборки схемой движка и ссылок «ID + ревизия» по `content_revisions` (текущие и прежние ревизии), расчёт, ручной режим, сводка для списка, словарь названий `names` |
| `packages/server/src/routes/characters.ts` | маршруты (ниже) |
| `packages/server/src/cors.ts` | ответ на `OPTIONS` окну программы: POST с JSON, PATCH и DELETE идут из другого источника (`app://koster` → `http://127.0.0.1`) |
| `packages/shared/src/api/characters.ts`, `client.ts` | контракт и методы клиента: `characters`, `character`, `createCharacter`, `updateCharacter`, `deleteCharacter`, `previewCharacter`, `finalizeCharacter` |
| `packages/ui/src/screens/CharacterList.tsx`, `CharacterSheet.tsx`, `characters/*` | «Мои персонажи»: список (статус, раса, класс, предыстория, время изменения), удаление черновика с подтверждением, лист только для чтения; число — `<details>` с разбором (слагаемые и примечания `notes`) |
| `apps/desktop` | user.db открывается при запуске (`data/user.db`, бэкапы — `data/backups/`); миграции входят в программу (`resources/migrations/user`, `extraResources`); `@koster/rules` — в бандле главного процесса |

API (раздел 7):

| Метод и путь | Что делает |
| --- | --- |
| `GET /api/characters?page=&pageSize=` | список без расчёта: `{ items: CharacterSummary[], total, page, pageSize }` |
| `POST /api/characters` `{ build }` | новый черновик → 201 и полный ответ |
| `GET /api/characters/:id` | `{ character: {…сводка, build, catalogVersion}, result: EngineResult, manualMode, missingRefs, names, catalogVersion }` |
| `PATCH /api/characters/:id` `{ build }` | заменить сборку целиком; готовый — только без ошибок, иначе 409 |
| `DELETE /api/characters/:id` | удалить черновик; готового — 409 |
| `POST /api/characters/:id/preview` `{ build? }` | расчёт без записи: присланной сборки или сохранённой |
| `POST /api/characters/:id/finalize` | при `canFinalize` → `final` и `finalizedAt`; иначе 409 и `details.issues` (ошибки) |

### Решения части В (предварительно)

- **Сборка и результат в контракте `@koster/shared` — `unknown`**: shared не может зависеть от `@koster/rules` (rules зависит от shared). Сервер проверяет сборку `characterBuildSchema` движка; интерфейс берёт типы листа из `@koster/rules` (`ui` теперь зависит от rules — конструктору это всё равно нужно).
- **Запись**: ссылка сборки на ревизию, которой нет в каталоге, — 400 `bad_request` с `details.missingRefs`. **Открытие**: такая ссылка — ручной режим: `manualMode: true`, предупреждение `manual_mode`, лист по текущим ревизиям, `canFinalize = false`. Ревизия есть, но не текущая — только предупреждение движка `revision_mismatch`.
- **Черновик сохраняется с любыми ошибками сборки** (нужны только схема `character-build/v1` и существующие ревизии); готовый — только без ошибок, при каждом `PATCH`.
- **Удалять можно только черновик** (бриф, п. 13). Удаление готового — позже, с отдельным подтверждением.
- **Новые коды ошибок API**: `conflict` (409 — действие невозможно в текущем состоянии) и `user_db_unavailable` (503 — сервер без user.db).
- **Снимок — весь каталог в памяти**, а не выборка: движку нужны все варианты выборов (весь список класса для подготовленных у жреца и друида). Первый запрос к персонажам собирает снимок, дальше — из памяти.
- **Ответ несёт `names`** — названия объектов из `sheet.references`: экран показывает источники владений и особенностей без запросов к каталогу.
- **Бэкап** — только если в базе уже были таблицы; новую пустую базу не копируем.

### Как проверено

| Проверка | Команда или сценарий | Результат |
| --- | --- | --- |
| user.db | `packages/db/src/user/user.test.ts`: новая база, повторное открытие без миграций, бэкап `VACUUM INTO` перед новой миграцией (в бэкапе — данные до неё), CHECK статуса, список и запросы | прошло, 3 теста |
| API | `packages/server/src/routes/characters.test.ts` на тестовом каталоге и временной user.db: снимок, создание, черновик с ошибками, 400 по схеме и по ревизии, список и страницы, открытие, 404, ручной режим, PATCH, 409 у готового, preview с телом и без, finalize, 409 с ошибками, удаление, без баз — 503, CORS | прошло, 19 тестов |
| Подписи листа | `packages/ui/src/characters/sheet-format.test.ts` | прошло, 4 теста |
| Пути | `apps/desktop/src/main/paths.test.ts`: миграции и user.db в программе и в разработке | прошло |
| Playwright, полный каталог | сборка в `D:\programm\koster-release-c\win-unpacked` | прошло: 17 сценариев |
| Playwright, тестовый каталог | копия программы с тестовым `catalog.db` (`win-unpacked-test`) | прошло: 17 сценариев |
| Вёрстка листа | скриншот из собранной программы | числа, разбор КД и хитов, навыки, атаки, снаряжение, «механика без данных» видны |
| Весь проект | `npm run check` по частям | мои файлы чистые; красное — только файлы части Б (ниже) |

### Не сделано или не проверено

- **`npm run check` не зелёный из-за работы части Б в той же папке** (на момент сдачи): lint — `packages/rules/src/feature-effects.test.ts`; prettier — 20 её файлов; типы — `ReferenceCard.tsx` (новый вид языка `secret`); тесты — `parse-reference.test.ts` и число языков в `catalog.test.ts` (тайные языки). После её коммита — повторить.
- Программа для Playwright собрана из рабочей папки с незакоммиченными правками части Б; сценарий от них не зависит (хиты, КД, характеристики, спасбросок, разбор).
- Полный `catalog.db` v18 ещё без `rules.effects` (каталог пересобирает часть Б): у следопыта на экране 5 пунктов «механика без данных» — до пересборки это ожидаемо.
- `PUT /portrait`, `level-up` — этапы 4.4 и 4.2. Список без фильтров и сортировки (только «новые первыми»).
- Ресурсы (`resources`) на листе подписаны кодом (`rages`): у 1-го уровня их почти нет; русские подписи — вместе с конструктором.

### Предлагаемые решения для раздела 2

- Таблица `characters` в user.db — как выше: сборка JSON + копии полей для списка; лист не хранится.
- Ссылка на ревизию: при записи — 400; при открытии — ручной режим (`manualMode`, `manual_mode`, финализировать нельзя).
- Коды ошибок API `conflict` (409) и `user_db_unavailable` (503) — в раздел 7; там же — `DELETE /api/characters/:id`.
- Черновик удаляется без восстановления; готовый персонаж не удаляется до отдельного решения.

### Что важно знать следующему этапу

Части Г (конструктор):

- Живой расчёт — `POST /api/characters/:id/preview` с `{ build }`; сохранить — `PATCH` (сборка целиком); сделать готовым — `finalize` (409 с `details.issues`, если есть ошибки). Шаги конструктора — по `result.sheet.choices`.
- Разбор числа — `packages/ui/src/characters/BreakdownValue.tsx`; подписи — `sheet-format.ts`. Вид временный (Р14): после Д1 меняются только стили.

Части Б и сборке каталога:

- Сервер берёт механику из `rules.effects` объектов каталога через движок; `loadFeatureEffects` (`packages/server/src/characters/effects.ts`) — точка для дополнительного источника.
- Новые поля `CatalogEntry` нужно добавлять и в `snapshot.ts` сервера (как `spell.school`, `language.secret`), и в `scripts/export-rules-fixture.mjs`.

Общее:

- В `data/` программы теперь есть `user.db` (и `-wal`/`-shm`, пока она открыта); сценарий «пишет только в data/» это учитывает.
- Новая миграция user.db: изменить `packages/db/src/user/schema.ts` → `npm run db:generate:user -w @koster/db`; механизм бэкапа покрыт тестом.

### Отклонения от брифа

- Добавлен `DELETE /api/characters/:id` — он нужен экрану («удалить черновик», п. 13), в разделе 7 его не было.
