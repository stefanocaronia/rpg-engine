# Extensions

An npm package adding what a game system lacks: rules, instructions, a calendar, code. Ours: [rpg-engine-weather](https://github.com/stefanocaronia/rpg-engine-weather), [rpg-engine-lockpicking](https://github.com/stefanocaronia/rpg-engine-lockpicking).

- Read by [src/extensions/](../src/extensions/); run through [code/](../src/commands/shared/packages/code/) and [widgets.ts](../src/commands/shared/packages/widgets.ts).
- Extensions and game systems share one code contract, [core/packages/api.ts](../src/core/packages/api.ts).

## 1. The package

```text
rpg-engine-<name>/
  package.json       name, version, main, the "rpg-engine" field, the keyword rpg-engine-package
  extension.yaml     what it is (section 2)
  instructions/*.md  its parts of the master's instructions
  words/<code>.yaml  its words in other languages (section 4)
  images/            its widgets' pictures
  decks/             see decks.md
  src/, dist/        its TypeScript code, built to dist/
  test/              not shipped
```

| `"rpg-engine"` key | Meaning |
|---|---|
| `kind` | `"extension"` |
| `api` | the package API it is made for |
| `system` | the game system it needs |
| `page` | its page module (section 3) |

- `bugs`, or a GitHub `repository`, gives "Report a problem".
- The name without scope prefixes its commands: `@rpgengine/weather` gives `weather`, `weather-set`.
- `api` covers the code contract and what the yaml may declare; it rises with each addition an older engine would misread. Name the lowest with what you use ([declarations.ts](../src/core/packages/declarations.ts) lists them).
- The engine reads extensions from API 1, systems from 5, up to its own.

## 2. extension.yaml

```yaml
title: the weather by the climate score, by Stefano Caronia
about: the sky changes each dawn by a roll
language: en
attribution: Weather by the climate score, by Stefano Caronia, under CC BY 4.0.
needs: {system: 5e}
calendar:
  months:
    - {name: Thaw, days: 90, season: spring}
```

| Key | Meaning |
|---|---|
| `title`, `about`, `language` | required; the master reads `about` |
| `attribution` | licence line |
| `needs` | `{system}` it is made for |
| `calendar` | months replacing the core's; the campaign's own wins |
| `fields`, `tables`, `computed`, `counters`, `recipes`, `values`, `condition-icons`, `square-kinds` | additions to the system, as in [`campaign.yaml`](game-systems.md#5-what-a-campaign-adds) |
| `settings` | its choices in Settings, as a [system's](game-systems.md#settings-engine-settings-versions), named after it, each with a `default` or a `text` |
| `icons` | SVG paths on 24×24, stroked in the dashboard's colour; at most 40 |
| `widgets` | at most 16 (below) |
| `figures` | `{width, height, mirror?}` of each page-code figure; at most 8 |


- Layers: the system, the extensions in `campaign.yaml`'s order, the campaign; the nearest wins.
- `fields`, `tables`, `computed`, `counters`, `condition-icons`, `square-kinds` replace a same-named entry below; a recipe adds to the one below; `values` adds names to lists.
- Naming a core field (`role`, `status`, `contains`), or additions the system cannot read, stop the game (below).
  `validate` reports both.
- A package `campaign.yaml` names that the engine cannot use stops the game: missing, made for another API,
  not read, its code refused, made for another system or with a taken name. The game's commands are refused
  (`packages-incompatible`) until it is fixed; `status`, `instructions`, `validate`, `chats` and the campaign's commands
  run ([stops.ts](../src/commands/shared/packages/stops.ts)).

### Widgets

```yaml
icons:
  rain: "M7 14.5h10a3.5 3.5 0 0 0 .4-6.98A5.5 5.5 0 0 0 6.6 6.5a4 4 0 0 0 .4 8Z"
widgets:
  now: {title: Weather, icon: rain, place: top}
  today: {title: Today's weather, icon: rain, place: page, page: scene, order: 0}
```

A widget has `title` (40 characters), `icon` (from `icons`), `place`, `page` (with `place: page`), `where` (with `place: top`) and `order` (lowest first). Its hook of the same name draws it.

| `place` | Where |
|---|---|
| `top` | a chip in the top row; `where: top` puts it beside the campaign's name; hidden on a phone |
| `side` | a card in the table's column |
| `page` | a card at the end of `scene`, `sheet`, `world` or `journal`; `order` below 0 puts it before the scene's map or the sheet's groups, on a phone a `chip` or `says` row |
| `person` | on each party member |
| `card` | only in a question's card its code asks |

- `campaign.yaml` moves or hides one (Settings writes it): `widgets: {weather.today: side}`, with `top`, `side`, `person`, a page, `off` or `{place, page, order}`.
- A `person` widget can only be `off`; a `card` widget cannot move.

## 3. Code

`main`'s default export takes the kit and returns the package's code, every part optional. A game system's code has the [same contract](game-systems.md#6-code); the types come from rpg-engine.

```ts
import type { PackageEntry } from "rpg-engine";

const weather: PackageEntry = ({ z }) => ({
    commands: [{ name: "weather", description: "…", input: z.object({}), readOnly: true, run: (input, game) => "…" }],
    timePassed: ({ from, to }, game) => ["Weather this morning: …"],
});
export default weather;
```

| Part | Signature | When |
|---|---|---|
| `commands` | `{name, description, input, run(input, game), readOnly?, positionals?, player?, needsPlayer?}[]` | on the command line and MCP; `input` in the kit's zod; `run` returns the master's text |
| `timePassed` | `({from, to}, game) => string[]` | after `advance`/`travel`, once per call, and at game start |
| `widgets` | `{[name]: (game, asked?: {key?, who?}) => Widget \| undefined}` | as the dashboard reads the game |
| `counterChanged` | `({page, field, before, after, max, lost}, game) => string[]` | after `change` or a rest wrote a counter |
| `turnStarted` | `({who}, game) => string[]` | as a turn starts |
| `rolled` | `({who, notation, total, faces, dice, text, id, check?, why?, target?, asked?}, game) => string[]` | after a logged, not hidden, roll |
| `effectAdded` | `({page, effect}, game) => string[]` | after an effect is added |
| `asking` | `({who, checks, notations, recipe, target}, game) => Asking \| undefined` | words a core `ask`; the first answer wins |

- Command descriptions are at most 150 words. `player: true` lets page code run it; `needsPlayer: true` (it calls `game.ask`) tells MCP hosts it waits for the player.
- Hooks after writes run the system's first, then extensions in order; synchronous, at most five lines and 600 characters per package. A failure is a line; the change stands.
- `rolled`: `target` has `met`, `natural`; `asked: {check}` only for the asker.
- `asking`: `target.screened` if hidden from the player; also names a `roll` without `check`.
- An extension may not share its campaign's system's name.

### The game

`game` is all the code reaches; widgets and `asking` get only the reading part.

| Member | What it does |
|---|---|
| `now()`, `calendarDay(day)`, `units()` | game moment, calendar date, `metric`/`imperial` |
| `setting(name)`, `sameName(a, b)` | a campaign setting; names compared as the engine does |
| `party()` | `{places, environment, members: {name, pc}[], earth?}`, `earth` a real city's `{name, lat, lon}` |
| `page(name)` | by name or alias, a copy in the scene, else a system page by name: `name`, `pc`, `party`, `value(field)`, `counter(field)`, `has(effect)`, `carries(thing)`, `formula(text)`, `text()`: its public words; `inside()`: what holds it, nearest first; `holds()`: `{name, count?}[]` it holds; `known()`: whether the player knows it, a copy by its creature |
| `scene()` | `{id, title, opened, round?, turn?, with, order?, hostile?}`: who is in it, takes turns, attacks, by name |
| `state.read()`, `state.write(v)` | its state, `extensions/<name>/state.yaml` |
| `log(text, visibility?)` | a `public` or `hidden` log line |
| `roll(notation, by?)` | unlogged; with `{who, why, check?, values?, says?, tones?}` logged for `who`, `values` being physical dice. Gives `{notation, total, faces, dice, text, id?, hidden?}` |
| `ask(asked)` | asks the player for a roll (below) |
| `set(page, values, why)` | writes fields as `write --set`; throws what it refuses |
| `create({name, type, fields?, text?, in?}, why)` | a new page, as `write` does; its name |
| `change(page, field, {by \| to \| spend}, why)` | as `change`, for counters the rules watch; hooks run only from a command |
| `addEffect`, `endEffect` `(page, name, why)` | add an endless effect, end one |

- It writes no other file. After the call stops (as while `ask` waits), writes and rolls with `who` throw.
- Code runs in the chat server: a loop that never yields stops it.

`ask({who?, question, check, notation, target?, roll?, decline?, rule?, says?, tones?, card?})`:

- `target` as the core's (`">= 15, natural 1 fails"`); `roll`, `decline` are button words, text or `{label, note}`; `decline: false` forces the roll; `rule` is a line under the buttons.
- `says(faces)` replaces the total (`4 pins, no 1`); `tones(faces)` marks each die `good` or `bad`.
- `card: {widget, key}` asks in that widget, one `key` per attempt, shown before and after the dice, until it shows otherwise: write the state first.
- Gives `{rolled: {id, total, faces, text, met?, natural?}}`, `{declined: true}`, `{said}`, or `{inWords, physical}` where no buttons show.

### Widget hooks

```ts
widgets: {
    now: (game) => ({ icon: "rain", chip: { text: "{range}", values: { range: { from: 10, to: 15, unit: "°C" } } }, says: "scattered rain" }),
},
```

- Reads only; all hooks share two seconds, and a late one is skipped until it answers. `asked` is `{key, who}` in a question's card, `{who}` in `person` or when page code names it.
- The player sees what it returns: no secrets. Checked and cut at about 12,000 characters; `/api/widgets` says why one shows nothing.
- Words are translated as whole texts; numbers go in values: `{text: "From {low} to {high}", values: {low: 10, high: 15}}`. A value is a number, text, `{number, unit}` or `{from, to, unit}`.

| Widget key | Meaning |
|---|---|
| `icon`, `chip`, `says` | chip icon, text, tooltip |
| `note`, `parts` | card head note; card body |
| `tint` | `low`, `ally`, `gold`, `muted`: a question card's frame |
| `dead` | in `person`, drawn as dead |
| `data`, `body` | for page code |
| `map` | `{marks?: {square, label, line?, tone?}[], areas?: {around, reach, label, screened?}[]}` on the scene's map |

| Part | Shape |
|---|---|
| `lead` | `{lead, icon?, value?, tone?, figure?, backdrop?}`; `backdrop`: figure behind the whole card |
| `figure` | `{figure, says?}`: a figure alone, card-wide; `says` for a screen reader |
| `who` | `{who, does?}` |
| `text`, `facts`, `credit` | `{text}`, `{facts: [...]}`, `{credit, href}` |
| `values`, `rows` | `{values: {label, value}[]}`, `{rows: {label, value?, note?}[]}` |
| `track` | `{track: {label, value, max, look?, held?, marked?, coming?, stage?, tone?, figure?, field?}}` |
| `table`, `image` | `{table: {head, rows}}`, `{image, alt}` from `images/` |

- `track`: pips to ten, else a bar; `look` `pips` (to twenty), `bar` or `steps`; `field` names the counter. In a question card, `stage` places it and `held`, `marked`, `coming` light pips.
- `person`: read per member. A chip given only while down says their state; others are small cards of boxes.
- `map`: a mark rings a square (`D4`); an area, the `squares` within `reach` metres, walls aside; `screened`, round walls. Off the map is dropped.

### Code in the dashboard's page

A package may draw in the page with its code, in the dashboard's style.

- `page` names an ES module inside the package, served at `/pkg/<package>/<version>~<print>/` and listed at `/api/modules`. It imports `preact` and `rpg-engine/page` from the page.
- A widget's `data` (short JSON) reaches only the page. A card or page naming a widget as `widget` gets its `data` for the character shown; such a card shows only with their data.
- An error shows in its card, saying whose; a failing group or square falls back to the dashboard's.

| Default export | What it gives |
|---|---|
| `figures` | components drawing a `track` or `lead` with `figure`, or a `figure` part, declared in the yaml |
| `bodies` | components drawing a roll card's inside, named by `body` |
| `style` | a style sheet over the dashboard's layers, not its focus ring and tooltips; reading the tokens of [tokens.css](../src/dashboard/style/tokens.css) without a second default, but for one declared `initial` |
| `cards` | `{page, title, icon, order, widget?, rail?}` cards at a page's end; on the sheet, `order` below 0: first, `rail: true`: in its rail; `item`: a thing's page, `who` the thing |
| `pages` | `{title, icon, nav?}` pages at `#/pkg/<package>/<name>/<who?>`; `nav: "tab"` for a tab |
| `groups` | system only: components for its `sheet` groups, as `{Stats: StatsDial}` |
| `squares` | by `square-kinds` name, SVG on its box in the map's, no shadow root, `style` or `<style>`; the nearest package's, never below the winning entry |

| Prop | For | Meaning |
|---|---|---|
| `data`, `before` | figure, body | the data now and before |
| `name`, `part`, `place`, `size` | figure | the part it draws, where, its room |
| `who`, `choose(who)` | page | its address's `<who?>` |
| `words`, `number`, `field`, `fieldName` | all | the page's words and numbers, a field's short and full name |
| `language`, `dir`, `theme`, `reducedMotion` | all | page context |
| `freeRoll(field, who?)` | all | an unlogged roll of a sheet number |
| `run(command, input)` | all | runs a `player: true` command (`POST /api/run`) |
| `image(file)` | all | an `images/` file's address |
| `buttons`, `answer(button)`, `sent`, `ended` | body | the question's buttons and state |
| `prompt`, `rule`, `parts`, `target`, `rolled`, `rest` | body | the question, its target, the last roll, a rest's dice |
| `name`, `title`, `who`, `gender`, `values`, `items`, `value(field)`, `roll(field, item?)`, `act(item)`, `asked(field)`, `explain()` | group | its fields, things, gender, any field, rolls, verbs |
| `kind`, `box`, `squares`, `tone`, `material(name)` | square | its squares, a car's paint 0–3, a material's classes |

- A screened target is `{screened: true}`, then `{met, natural?, screened: true}`.
- Parts: `Button`, `Icon`, `Dice`, `Track` and the rest, `statusIcons`, and `<Counter value={…} />`, a sheet value drawn as the sheet does; `as="bar"`/`"marks"` and `label` override.

## 4. Words

`words/<code>.yaml` gives its words in a language; `pt` serves `pt-BR`.

```yaml
title: la météo selon le score de climat
words: {Weather: Météo, "From {low} to {high}": "De {low} à {high}"}
fields: {lockpicking-rerolls: Relances de crochetage}
```

- Keys: `title`, `about`, `fields` (its added fields' names), `words` (its code's texts).
- A missing word stays as written; the first letter's case does not matter. A broken file is ignored and `validate` names it.

## 5. Installing

The `package` command; `--json` returns data.

| Action | What it does |
|---|---|
| `list` | packages on this computer and in the campaign |
| `available` | what npm has for this API, and updates |
| `install <name>` | installs or updates without its scripts; adds it to `campaign.yaml` |
| `remove <name>` | takes it out of the campaign |
| `uninstall <name>` | takes it off the computer |
| `new "<title>" --kind extension` | a skeleton with example, tests and CI; `--kind system` too |

- A bare name is ours, under `@rpgengine/`. Others need their scope or `npm:name`. Packages shows whose: RPG Engine, community or local.
- It installs the newest version this engine reads; offline, from npm's cache.
- `status` tells the master of updates, at most daily; it never updates.
- Community and local packages install and run only after the player's yes in the host's form or an OS window, valid for that version and files; another version or a changed file asks again.
- The same command installs every kind, told by the file at its top: a game system (`system.yaml`), a language (`language.yaml`, from npm too), an adventure (`adventure.yaml`), a theme (`theme.yaml`).
- **Data packages** (adventures, themes, languages) come from a GitHub link, a `.zip` or a folder. A GitHub repository carries the topic `rpg-engine-adventure`, `rpg-engine-theme` or `rpg-engine-language`; its link reads the default branch, or the branch or tag after `/tree/`.
- A theme or a language is unpacked once for every campaign on the computer, and updated only from the repository it came from. Its `engine` in the yaml, quoted (`engine: "0.22"`), is the lowest RPG Engine that reads it.
- A theme's `preview`, `package new` and `--link`: the [theme guide](guides/theme.md).
- The dashboard's Packages page installs by a link, an npm name, a folder or a file, and lists what npm and GitHub's topics offer.

## 6. Tests

A package tests itself with `rpg-engine/testing`, part of the package API.

```ts
import { testCampaign } from "rpg-engine/testing";

const campaign = await testCampaign({ system: "5e", extensions: [fileURLToPath(new URL("..", import.meta.url))] });
campaign.dice(3, 2, 6);
expect(await campaign.ok("advance", "--to", "day 1, 18:00")).toContain("Weather:");
await campaign.close();
```

| Function | What it does |
|---|---|
| `testCampaign({system, systems?, extensions, language?, play?, settings?})` | a temporary campaign, set up unless `play: false`; systems from `systems`, `node_modules`, then `free` |
| `run(...args)`, `ok(...args)` | a command's `{output, exitCode}`; one that must succeed |
| `dice(...faces)` | next faces, 4 until given, a throw once they run out; time is a fixed day |
| `ask({question, options?, who?, square?, recipe?, toss?, target?})` | the core's `ask`, answered via `context` |
| `descriptions()` | the core's tools as a host reads them |
| `log()`, `read(path)` | log lines; a campaign file |
| `widgets(name?)` | widgets as shown, each with its `problem` |
| `dashboard()` | the dashboard on a local port: `player`, `get`, `post` |
| `folder`, `context` | its folder; a `page`, a fake player whose `choose` answers, a `signal` |
| `close()` | removes the campaign |
| `systemChecks(folder)` | a system's `name`, `pages`, `chapters`, `attribution`, and problem lists, empty when it passes |

- Build `dist/` before testing. A 5e extension lists `@rpgengine/system-5e` in devDependencies.
- `npm run test:downstream` runs our packages' tests against this engine.
