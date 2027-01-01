# Game systems

A game system is the data of one game: fields, sheet, formulas, pages and rules text; each campaign plays one. Examples come from the [5e](https://github.com/stefanocaronia/rpg-engine-5e) and from [systems/free](../systems/free/), the engine's own. [src/systems/read.ts](../src/systems/read.ts) reads a `system.yaml` against [schema.ts](../src/systems/schema.ts).

## 1. The folder

```text
systems/<name>/
  system.yaml           what the system declares (section 2)
  LICENSE.md            license and attribution
  world/                pages (section 4)
  rules/*.md            rules, one chapter a file
  images/               pictures its pages link in `image`
  decks/                see decks.md
  instructions/*.md     additions to the master's instructions (section 4)
  words/<code>.yaml     words in other languages (section 4)
  translations/<code>/  its pages and rules in another language (section 4)
  versions/<name>/      a version of its rules (section 2)
  package.json          npm name, version, API, code (section 6)
  build/, test/         not shipped
```

- `package install 5e` installs from npm, `package install ./my-system` from a folder; `package new "<title>" --kind system` makes a TypeScript package with passing tests.
- A campaign names its system in `campaign.yaml` (`system: 5e`).
- An unknown key, an unreadable formula, or a key naming a missing or wrong-kind field, group, condition, table or occasion refuses the system.
- The schema is part of the package API: a new key comes with a new API number, declared by a system using it. A folder without `package.json` is data alone.

## 2. system.yaml

Only `title` and `language` are required. Field names ignore case.

| Key | Does |
|---|---|
| `title` | the system's name |
| `language` | the language its pages are named in, as `en` |
| `attribution` | the credit its source requires; the dashboard shows it |

### Theme

`theme: https://github.com/<owner>/<repo>` names the system's default theme of the dashboard, a theme's GitHub repository: a theme is a
package of its own, never a folder of the system ([the theme guide](guides/theme.md)).

- Installing the system installs its theme too, unless a theme from that repository is here; a theme that cannot be installed never stops
  the system's, and the result says why.
- A campaign starts in the system's default theme when it is installed, else in Lantern, the page's own look; the player picks another in Settings.
- `avatar: https://github.com/<owner>/<repo>` names the system's default avatar of the game master the same way: installed with it, never
  stopping its install; else the robot.

### fields

`fields: {hp: counter, str: number, str-mod: modifier}`. An undeclared field written as a number or `current/max` counts as a counter.

| Kind | Meaning |
|---|---|
| `counter` | `12` or `current/max`, changed with `change` |
| `number` | a number, never counted |
| `at-least` | raised by pages of `bonus-lists`, never lowered |
| `modifier` | shown with its sign |
| `bonus` | effects add it up; missing reads 0 |
| `factor` | effects multiply it (`2`, `1/2`); missing reads 1 |
| `length`, `weight` | worked out, shown in the game's unit and in metric for a metric player |
| `duration` | minutes, shown as `1h 30m` |
| `text` | text, or `true`/`false` |
| `list` | a list |
| `rolls` | dice kept for later |

### Measures, money and travel

| Key | Does |
|---|---|
| `coins` | `gp 100, pp 1000 rare, sp 10, cp 1`: each coin's value in the smallest; `rare` never given as change |
| `coin-metals` | `{gp: gold}`, as the dashboard draws coins |
| `round` | `6 seconds` |
| `dawn` | `"06:00"`; passing it, the output lists counters to restore |
| `imperial` | `{mile, foot, pound}` in metric, for imperial campaigns |
| `length-unit` | the unit of computed lengths, as `ft` |
| `load` | `{field, limit, coins, weightless, bundle, stages}`: carried weight against a limit; formulas read `load` and `load-limit` |
| `travel` | `{paces, pace, hours, rule, beyond, terrain, vehicles, kinds}`: paces per hour, day length, terrain factors, vehicles and kinds of route |
| `grid` | `{square, diagonal, difficult, speed, walking, size, footprints, leaving}`: how a place's map counts movement |
| `square-kinds` | things of its own on a place's map, or the engine's redrawn (below) |

### square-kinds

```yaml
square-kinds:
  gallows: {like: pillar, size: {width: 2 m, length: 2 m}, draw: [{d: "M4 4h32v32h-32Z", material: dark-wood}]}
  table: {draw: [{d: "M2 2h36v36h-36Z", material: wood}]}
```

- Only things, named in English, lowercase with hyphens, at most 30 a package; never ground or a structure (`wall`, `road`, water, doors),
  which the map draws by their neighbours ([looks.ts](../src/map/looks.ts) has both lists).
- `like`: one of the engine's things; how it stands on the squares, and its drawing where `draw` fails.
  An engine thing's own name takes only `draw`, which replaces its drawing.
- `draw`: up to 40 strokes, each an SVG path `d` in a box of 20 units a metre of `size`, front at the top (40×40 without one),
  and a `material`: `wood`, `dark-wood`, `stone`, `metal`, `cloth`, `glass`, `paint`, `leaf`, `water`, `fire`, `paper`, `ink`, `line`, unfilled, or
  `bodywork`, a car's paint, one of four from one to the next. Never a colour.
- A package's page code may draw a kind over its strokes ([`squares`](extensions.md#code-in-the-dashboards-page)).
- `size`: `{width, length}`, 0.1 to 30 m a side; counted in squares of `grid.square`, 1.5 m without; touching ones are drawn one by one.
- A kind is only a look: `blocks` and `difficult` stay in the legend's line. Extensions and the campaign add theirs over these (section 5);
  an adventure brings its own into `campaign.yaml` ([guide](guides/adventure.md)).
  A kind whose package is gone is drawn neutral, and `write` says so.

### settings, engine-settings, versions

```yaml
settings:
  outcomes:
    about: how what happens is decided
    rolled: {means: "for the master", player: "for the player", asks: [die], suggested: true}
engine-settings: {rigor: [smooth]}
```

- `settings`: what the setup asks. Values have `means`, optional `player`, `without`, `asks`, `suggested`, `default` and `engine-settings`.
  A `default` value, or `text: 60`, the player's own words, is never asked.
- `engine-settings`: values offered of an engine setting such as `rigor`; one alone is enforced, never asked.
- `versions`: picked with `ruleset`; the first, the oldest, is the default. Each has `versions/<name>/` in the system's shape, with a `system.yaml` of only the keys it changes; maps merge by name, lists and values replace, a same-named page, chapter or word replaces.

### The sheet

```yaml
sheet:
  Abilities: [str (str-mod), dex (dex-mod), proficiency]
status-line: [level, hp, temp-hp?]
```

| Key | Does |
|---|---|
| `sheet` | groups of fields in order; `field?` only when it applies, `field (beside)` beside it, `inventory` lists what is carried |
| `sheet-notes` | what `write` says of a group when a character joins |
| `sheet-icons` | a group's icon, an SVG path on a 24 grid |
| `token-icons` | `{field, icons}`: a token's mark by a field's value |
| `sheet-headline` | the line under a name, as `"Level {level} {classes}"` |
| `value-icons` | `{field: {value: path}}`: a text field's icons, before its value and its things |
| `sheet-cards` | `{rail, order, at-hand, pages}`: where groups go; `pages`, the system's page a card links to |
| `sheet-actions` | list fields to verbs (`attack`, `use`, `equip`, `unequip` or the system's) the player acts with |
| `sheet-verbs` | the system's verbs: `{label, title, says, says-on, says-at, says-self}` |
| `sheet-dice` | the free roll's dice by field, as `1d20` or `2d20kh1` |
| `sheet-odds` | `{better, worse, when}`: dice of better and worse free rolls; a cause on an `item-formulas` field holds row by row, on the item first |
| `sheet-knowledge` | fields whose checks recall knowledge |
| `status-line` | the line in `status`; `?` hides a field at zero |
| `values`, `sheet-values` | closed lists in the system's language; `sheet-values` on pages with a sheet |
| `marks` | lists marking the numbers reading them (`stealth +7 ●●`) |
| `roll-names` | a roll's names, by language |
| `oracle` | `{yes: low or high}`: where the oracle's d100 says yes |

### Play

| Key | Does |
|---|---|
| `rewards` | `{xp: {from, overcome}}`: what overcome creatures give, proposed at `scene close` |
| `thresholds` | `{hp 0: Rule}`: a counter's rule at a value or formula |
| `recipes` | rests: `set`, `regain`, `carried` (items, by their page), `lower`, `spend`, `needs`, `once-per`, `lasts`, `ends`, `rules` |
| `upkeep` | `{daily, short, grace, worsens, water, lifestyle, rules}`: food, lodging, under rigor `rules`/`simulation` |
| `expenses` | `{name: {costs, every, rules}}`: paid each day or month |
| `burning` | `{Torch: {lasts, spends}}`: what an effect burns |
| `bonds` | `{attuned: {most, needs, while, rules}}`: lists a character binds items in |
| `at-most` | the most a sheet field holds, number or formula |
| `capacity` | `{contains: {most, each}}`: what a list (`equipped` too) holds, and the field each takes; an item's `contains: []`: no measure |
| `turn-uses` | per-turn uses `scene use` counts: `most`, `any-turn`, `needs`, `within`, `resets`, `note`, `note-when`; `shown` shows a use with `within` or `needs` in the turn |
| `damage` | `{counter, halves, ignores, doubles, rules}`: resistance lists `change` reads |
| `conditions`, `condition-icons` | effects that show their rule; SVG icons for effects |
| `keeping` | `{counter, conditions, rules}`: what breaks what someone keeps alive, as concentration |
| `combat` | `{track, in-words, in-words-for, in-words-below, inactive}`: the counter Combat follows and how it is said |
| `down` | `{at: hp 0}`: when one is down; `forms: carry`: an effect giving its maximum is a form, ended at 0; `forms: {takes, best}`: a creature's fields |
| `immune` | the list whose conditions `effect add` refuses |
| `checks` | `[{when, needs, say}]`: what cannot be true together, reported, never changed |

An effect named with the system's word in the campaign's language counts as its English name.

### Numbers

```yaml
tables: {proficiency-by-level: {1: 2, 5: 3, 9: 4}}
computed: {level: sum(classes), proficiency: table(proficiency-by-level, level)}
counters: {temp-hp: {shields: hp}, hit-dice-d10: {max: "sum(classes, hit-die = d10)", refill: long rest}}
```

| Key | Does |
|---|---|
| `tables` | a number key reads the highest row not above it; a name key reads its row |
| `computed` | a formula, or a list whose first with a value wins, or `{needs: body, formula}`; never written by hand |
| `counters` | `{min, max, refill, shields, look, figure, boosts}`; `refill`: occasions recipes `end`, or `{occasion: formula}`; `look`: `marks`, `bar` |
| | `figure`: one of its `figures`, in its `item-columns` cell (`CounterFigureData`, place `sheet`) |
| | `boosts`: dice, as `1d20`, whose rolls take its points on `ask`'s card |
| `progression` | `{list, level, features, skip, parts, experience}`: items as `[[Barbarian]] 3` read their page's level table |
| `item-formulas` | fields each listed item's page gives a formula for, as `"1d8 + str-mod slashing"` |
| `item-columns` | fields of each item's page its sheet row shows |
| `entry-formulas` | formulas for entries without pages, as `languages: int + languages` |
| `always-in` | pages every sheet has in a list |
| `bonus-lists` | lists whose pages add `bonus` fields and raise `at-least` fields |
| `page-lists` | lists whose entries are pages, each with its type, as `classes: topic`, or `section`, as `[[Fighter#Archery]]` |
| `deep-lists` | `item` page lists the formulas read through their items' `contains`, as an implant's options |
| `icons`, `widgets`, `figures` | as in an [`extension.yaml`](extensions.md#2-extensionyaml) |

## 3. Formulas

| Form | Gives |
|---|---|
| numbers, fields, `+ - * /`, `( )` | arithmetic |
| `floor`, `ceil`, `min`, `max` | as usual |
| `best(a, b, …)` | the highest with a value |
| `table(name, key)` | the table's row |
| `has(list, Name)` | 1 if the list holds Name, else 0 |
| `count(list)`, `count(list, field = value)` | how many items |
| `item(list, Name)` | the number after Name |
| `sum(list)`, `sum(list, field = value)`, `sum(list, field)` | the total of the items' numbers, or of their field |
| `highest(list, field)`, `lowest(list, field)` | extremes of a field on the items' pages |
| `dice(1d6, field)` | in an item formula, the largest die |

- Names are ASCII letters, digits, single hyphens: `level - 1`, not `level-1`.
- A list item is a name with an optional number: `"[[Fighter]] 3"`.
- Formulas also read `effects`, `rigor`, `load` and `load-limit`.
- A missing field, division by zero or missing row gives no value; the page's own is read.
- Lists read by `has`, `count` and `item`, `bonus` and `factor` fields and `rigor` are never missing.
- A list read as pages (`count` or `sum` with a condition, `highest`, `lowest`, `item-formulas`, `item-columns`, `bonus-lists`,
  `progression`) is declared in `page-lists`, or the system is refused. `has` and `item` read the entry's name, a section's for `[[Page#Section]]`.
- A deep list reads each entry, then the entries its page holds in `contains`, at any depth, each container opened
  once, for every formula and `bonus-lists`; the page keeps the list as written.
  It counts pieces: an entry with no number is one, a stack of n is n, for `count`, `sum`, `item` and each `bonus`;
  `item-formulas` and `item-columns` keep a row per entry. One that is no `item` page list refuses the system.
- Who writes a deep list holds its things, as an `inventory`: one place each, out by `move`, in by `write --add`.
- An entry of a page list names a page of its type that exists, or a section; a bare name in a `section` list is one of its holder's.
  `write` links words that name one, by its translated name too, and refuses the rest, as `validate` reports them.
- A computed field has no value on a page with no fields, or the system is refused; `needs` names the fields
  a page must have when its formula reads none, as an armor penalty of who has a `body`.
- A page is read in layers: bases, page, effects, then the system's computations.

## 4. Pages, rules, words and instructions

- **Pages**: `world/<folder>/<Name>.md`, the folder giving the type: `characters`, `places`, `factions`, `quests`, `items`, `events`, `topics`, `creatures`. Names are unique; quote signed numbers and links. A system's pages hold no secrets. An item is a kind, counted in stacks, unless it has a counter. An item with `opens`, a pack, lists its contents as stacks (`["[[Torch]] 10"]`): `write` puts them in a list in its place.
- **Rules**: `rules/*.md`, each chapter opening with a heading; sections are headings, bold titles and table captions. Titles hold no `›`, `>` or `/`.
- **Words**: `words/<code>.yaml` with `groups`, `fields`, `words`, `names` (full names of short fields) and `headline`.
- **Translations**: `translations/<code>/world/...` (frontmatter only `name` and `aliases`, other names) and `translations/<code>/rules/...`,
  by English file name, sections in English order; read in its place, while the sheet is worked out from English.
  Commands, `find` and what `write` adds find a page by its whole translated `name` or `aliases` too; links and bases only by the English one.
- **Instructions**: `instructions/<part>.md` adds to a core part, or replaces it with `replace: true`. Parts: `setup`, `session-zero`, `session`, `play`, `combat` or any scene type, `new-day`, `quest-ends`, `level-up`, `adventure`, `dashboard-guide`, `mentor-hints`, `mentor-tutorial`, `import`, `writing` (the co-author's), and `<setting>-<value>`, which follows `play` while that value plays.

## 5. What a campaign adds

- A campaign's pages work as a system's; a campaign page cannot take a system page's name.
- A layer changes a system page for the whole campaign: `write Goblin, layer, set hp=12/12` writes `layers/<system>/world/creatures/Goblin.md` with only what differs; `reset` removes it.
- `campaign.yaml` adds `fields`, `tables`, `computed`, `counters`, `recipes`, `status-line`, `travel`, `values`, `condition-icons` and `square-kinds` with `config`. Same names replace, but recipes and `travel` merge, and `values` and `status-line` join.

```text
config counters "bulwark-dice: {max: 'has(subclasses, Shield Oath) * 4', refill: short rest}"
```

An extension adds the same keys but `status-line` and `travel`: see [extensions.md](extensions.md#2-extensionyaml).

## 6. Code

Where data is not enough, a system brings code, with the contract of an extension, `PackageEntry` ([extensions.md](extensions.md#3-code)): `commands`, `timePassed`, widget hooks and a page module. Its `package.json` declares it:

```json
{ "name": "@rpgengine/system-5e", "version": "0.16.2", "type": "module", "main": "dist/index.js", "rpg-engine": { "kind": "system", "api": 9, "page": "dist/page.js" } }
```

| Hook | Runs |
|---|---|
| `counterChanged` | after a counter is written |
| `turnStarted` | as a turn starts |
| `rolled` | after a roll that is not hidden |
| `effectAdded` | after an effect is added |
| `asking` | before `ask` shows its buttons; may change how the roll is asked |

- Hooks return lines for the output; the system's run before the extensions'.
- Commands are named as the system or start with its name and a hyphen: `5e-spells`.
- The page module may give `groups`: components that draw a sheet group's card.
- Code reaches the game only through `game`: never `Math.random`, `Date`, `process`, `globalThis`, `import()` or Node's modules.
- Code loads once at start; a failing hook becomes a line for the master and the command's change stands.

## 7. Checks

The test kit's `systemChecks(folder)` checks a system's pages, names, fields, rules, dice, coins, pictures and decks, and returns its `attribution`. A system keeps its own tests on the kit ([extensions.md](extensions.md#6-tests)).
