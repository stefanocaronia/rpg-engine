# Game systems

A game system is the data of one game: its fields, its character sheet, its formulas, its pages and its rules text. The engine knows no game; each campaign plays one system. Examples come from the [5e](https://github.com/stefanocaronia/rpg-engine-5e), a package of its own, from [test/systems/fake](../test/systems/fake/), the fake system the engine's tests play, and from [systems/free](../systems/free/), free play with a sheet of words and no numbers, the one system the engine brings. The code is in [src/systems/](../src/systems/): [read.ts](../src/systems/read.ts) reads a `system.yaml` against [schema.ts](../src/systems/schema.ts).

## 1. The folder

```text
systems/<name>/
  system.yaml        what the system declares (section 2)
  LICENSE.md         its license and attribution
  world/             its pages, in the folders a campaign uses (section 4)
  rules/*.md         its rules, one chapter a file
  images/            the pictures its pages link in `image`
  instructions/*.md  what it adds to the master's instructions (section 4)
  words/<code>.yaml  its words in other languages (section 4)
  translations/<code>/  its pages' text and rules in another language (section 4)
  versions/<name>/   a version of its rules, in the same shape, over the rest (versions, in section 2)
  theme/             its theme of the dashboard: theme.yaml, fonts, pictures and icons (theme, in section 2)
  package.json       when it is a package: its npm name, version, the API it is made for, its code (section 6)
  build/, test/      scripts and tests, not shipped
```

The engine brings `free` alone, in its `systems/` folder; any other is installed as a package with `package install`: ours by its name alone, `package install 5e`, from npm, or from a folder of this computer, `package install ./my-system`, whose `package.json` needs no more than `{"name": "my-system", "version": "1.0.0", "rpg-engine": {"kind": "system", "api": 7}}`. `package new "<title>" --kind system` makes a new one's folder, an npm package in TypeScript named `system-<name>`, with a small sheet, a chapter of rules, a command of its code and tests that pass as made. A campaign names it in `campaign.yaml` (`system: 5e`); one of ours that this computer lacks, the MCP server installs as it starts in the campaign, and says so at its first call, while `validate` and `status` give the way when it cannot. A `system.yaml` with an unknown key, a formula that does not read, or a key that names a field, group, condition, table or occasion the system lacks, or one of the wrong kind, is refused, with the key at fault. A running MCP server keeps the code of the systems it started with; one installed while it runs has its code loaded then.

The schema of `system.yaml` is part of the package API (section 6), which goes up with every addition an older engine would refuse or misread: a new key comes with a new API number, and a system that uses it says that number, so that an older engine asks to be updated instead of refusing an unknown key. A folder without a `package.json` is data alone: it is read as made for the engine that reads it, and brings no code.

## 2. system.yaml

Only `title` and `language` are required. Field names ignore case.

### title, language, attribution

```yaml
title: the fifth edition from the SRD 5.1, the 2014 rules
language: en
attribution: This work includes material taken from the System Reference Document 5.1 ...
```

`language` is the language its pages are named in. `attribution` is what its source asks to be credited with; the dashboard shows it.

### theme

The folder of its theme of the dashboard, `theme: theme`: data alone, which the engine checks and turns into the dashboard's CSS, custom properties and nothing else, while the player keeps the game's style on in Settings; and, if it wants, a style sheet of its own that the page adds over its rules. The dashboard's style guide says what each value changes ([dashboard-style.md](dashboard-style.md#the-games-style)).

```yaml
# theme/theme.yaml
name: Crypt
fonts:
  - {family: Grenze Gotisch, file: fonts/GrenzeGotisch.woff2, weight: 100 900, license: fonts/OFL.txt}
  - {family: Alegreya, file: fonts/Alegreya.woff2, weight: 400 900, license: fonts/OFL.txt}
text-font: Alegreya           # also title-font, story-font: one of fonts
title-font: Grenze Gotisch
story-size: 1.1               # the story's letters in the chat, the scene's line and the book, as a share of the page's own: 0.85 to 1.4
number-font: text             # the big numbers in the text's face or the titles'
corners: 3                    # a card's corner in px, 0 to 16; the rest of the page's corners follow
titles: {case: as-written, spacing: 0.01}   # or capitals, small-capitals; spacing in em, -0.02 to 0.15
cards:
  inner-line: solid           # none, solid, dashed, dotted
  ornament: images/thorn.svg  # an SVG drawn in currentColor, in the cards' edge colour
  corner: notch               # round, cut, notch, scoop, as large as corners
  texture: {picture: images/grain.svg, fit: tile}  # an SVG in currentColor alone, drawn in card-grain, at most 30% over the card
buttons: {shape: square}      # rounded, square, pill, cut: buttons of words, segmented choices, the master's question
tabs: {shape: square}         # underline, rounded, square, pill, cut: the tab chosen, on a tint of the accent
bars: {shape: slanted}        # rounded, square, slanted: every bar of a counter, a track, the experience, a package's
pips: {shape: slanted}        # round, square, slanted: the marks of what is counted, pips and steps
shadows: sharp                # soft, sharp, none, glow
papers: {documents: "#efe2c2", maps: "#ecdfc0"}  # the same in both modes; the page writes dark ink on them
portraits: {shape: round, frame: double}         # round, rounded, square, cut; none, thin, thick, double
style: style.css              # a style sheet of its own, added over the page's rules, unchecked
icons: {party: icons/party.svg, scene: icons/scene.svg}  # party, scene, combat, journal, world, saves, help, settings, about, packages, menu
light:
  paper: "#ebe0cc"            # required: paper, panel, rule, ink, muted, accent, gold, on-gold, ally, low
  panel: "#f7efe1"            # optional, else derived: panel-2, float, gold-ink, warn, on-low; action, on-action, dice, on-dice, else gold's
  # ...
  card-edge: "#b39478"        # and title-glow, bar-edge: a colour or none
  page-texture: {picture: images/vellum.svg, fit: tile}   # and bar-texture; tile or cover
  head-picture: {picture: images/arcade.svg, fit: cover}  # beside the campaign's name, under no words; not on a phone
  card-grain: "#b4a288"       # the texture's colour, else card-edge
  shadow: "#3b2a1c"           # the shadows' colour, else the page's (the accent for glow)
  portrait-frame: "#b08a3a"   # the frame's colour, else gold; never like low, a foe's ring
  maps: {paper: "#e4d6b5", ink: "#3b2a1c", floor: "#efe3c6", things: "#b08a5a", water: "#9fbfd6", land: "#e4d6b5", roads: "#3b2a1c"}  # the maps' own colours; paper and ink required, the rest worked out
dark:
  # the same keys, the dark page's colours
variants:                     # optional: variants of its colours, which the player chooses in Settings
  - name: Bone                # a name alone: the theme as written above
  - name: Ember
    light: {accent: "#8a3b12", gold: "#8a3b12"}
    dark: {accent: "#ff9b6a", gold: "#ff9b6a", title-glow: none}
```

Both modes are required. Every file is one of the theme's folder, written from it, never an address of the web: faces as woff2, woff, ttf or otf, each naming in `license` the file of its license, .txt or .md, in the folder; pictures as svg, png, webp or jpg; icons as SVGs of paths alone on a grid of 24; the cards' texture as an SVG that paints in currentColor alone, with no style, picture, filter or animation; each file at most 1000 KB, its name written with the capitals it has on the disk; the dashboard serves them itself. The engine measures the contrast of the pairs of colours the page sets one on the other, text 4.5:1 (the danger's button, `on-low` on `low`, too; the main action's words on its button, `on-action` on `action`, and the numbers on the player's dice, `on-dice` on `dice`, when a mode gives either apart from `gold`) and the focus ring 3:1 on the page, and that friends and foes do not look alike; with the hooks that change a ground, the words of a card on its texture where it is thickest, the chosen tab's accent on its tint, the documents' and the maps' inks, marks and names on their paper, and a portrait's frame apart from `low`.

`maps`, in a mode, gives the maps their own colours on that page, the map of a place and the world's: without it they are drawn in the page's own paper and ink, light in both modes, on the paper `papers.maps` gives if any. `paper` is the sheet, round the floor of a place, and `ink` the lines, the walls, the grid, the names and the letters and numbers at the edges: both are required, and every other colour of a map is worked out of the two, so that a dark paper with light lines is a whole dark map. The others are optional: `floor`, where one walks, else a little off the paper; `things`, what stands on the map, tables, crates, doors, roofs, each in a tone of it, else between ink and floor; `water`, on both maps, a river in a darker tone of it, else a blue into the floor; `land`, the world's land, on which each biome keeps a breath of its own hue, else the paper; `roads`, the world's roads and paths, else the ink. What marks a foe, a danger, a choice and the party's trail takes the mode's `low`, `warn`, `gold` and `accent` where they show on the map, else the page's own. The engine measures the ink on the paper, the floor and the land, 4.5:1, the softer ink of the regions' names on the land, the mark of a thing on it and a river on the land, 3:1, in each mode and each variant, and says which of `maps.ink`, `maps.things` or `maps.water` to change. They are colours of a mode: a variant may give any of them over the mode's, and where the mode gives its maps none, a variant's `maps` holds `paper` and `ink`. On a dark map, light lines on a dark paper, the edge of the player's move is drawn in the accent, the walls' hatching is quieter, and the fog and the biomes take less of the ink and of their hues. The shapes of a map, its hatching, its strokes and its letters, stay the page's.

`page-ink`, `bar-ink`, `head-ink` and `head-ink-2`, optional colours of a mode, draw the mode's pictures in its own colours: the page's texture, the top's and the head's picture, when they are SVGs, have what they draw in `currentColor` in that ink, and the head's picture what it draws in `var(--ink-2)`, as `stroke="var(--ink-2)"`, in its second; without an ink a picture is as its file is. An ink with no such picture in its mode, or with a picture that is no SVG, is refused. They are colours of a mode, so a variant changes them, and the pictures with them.

`bars` and `pips` give the shape of every counter the page draws, on the sheet and its head, the party's strip, the turns, the experience and the counts of packages: a bar or a track with rounded ends, the page's own, square ones, or slanted, the whole bar a parallelogram with its fill and the notches of its thresholds, which keep their places; the marks of what is counted as circles, the page's own, squares, or slanted. A slanted bar leans 25 degrees, a slanted mark 12, taller than wide. The slant turns the other way on a page that reads right to left. `bar`, an optional colour of a mode, is the colour of the counters on the sheet, its head, its groups, the cards and the counts of packages, their bars and their marks: without it a bar is `ally` and a mark `accent`, as before. Where a bar says whose side one is on, the order of the turns and the party's strip, it stays `ally`, and a counter that is low stays in `low`; the engine measures `bar` on the cards, 3:1. The marks of what goes against, as failed saves, keep a shape of their own: round and upright where the others are square or slanted, as they are square among circles. A shape is the theme's, not a variant's: a variant changes colours alone.

`variants` gives variants of the theme's colours, each the theme with some colours of its own: a `name`, which the player reads and which must be its own, and, under `light` and `dark`, the colours it gives anew for that mode, both optional. A variant gives only the keys of a mode that are a colour: the ten required ones, `panel-2`, `float`, `gold-ink`, `warn`, `on-low`, `action`, `on-action`, `dice`, `on-dice`, `title-glow` and `bar-edge` (a colour or none), `card-edge`, `card-grain`, `shadow`, `portrait-frame`, `bar`, the inks of its pictures (`page-ink`, `bar-ink`, `head-ink`, `head-ink-2`) and the colours of `maps`; never a picture (`page-texture`, `bar-texture`, `head-picture`), a face, a shape, a paper or any key of the top, which refuse the whole theme as any unknown key does. What a variant leaves out is the mode's, and what the mode leaves out is derived again from the variant's colours, as `gold-ink` from its `gold`. A variant with its name alone is the theme as written. The first of the list is the one shown until the player chooses, under the theme in Settings, where the choice appears when more than one variant passes; it is kept in that browser, for that theme. Each variant passes the same checks of contrast as the two modes: one that does not is not offered, the theme and its other variants stay, and `validate`, `systemChecks`, `package install` and `package list` say what to change, each line beginning `variants.<name>:`. Without `variants` a theme is as it was.

`style` names a CSS file of the folder: the page adds it after its own rules and the theme's values, in a layer of its own, `theme-style`, so that it wins over them but never over the focus ring and the tooltips. Its `url()` name pictures of the theme's folder, written from the sheet, or an element of the page, as `url(#glow)`; it never uses `@import`, nor a face (faces go in `fonts`, with their license). The engine checks those, not what its rules do; the check helps its author, while what keeps the sheet from reaching the web or a `data:` picture is the page's content security policy. A theme that passes its checks is legible without its style sheet; the sheet goes with the theme always, with no switch of its own, and Settings alone never show it, so that the player can always change the theme from there. A theme that fails a check is not used: the dashboard keeps its own look, `status` counts it among the campaign's problems, and `validate` and `systemChecks` say what to change, with the nearest colour that reads and leaves the rest reading, or, when there is none, which colour under it to change.

A theme is also a package of its own, for any game system, `free` included: a GitHub repository with the topic `rpg-engine-theme`, a `.zip` or a folder, with `theme.yaml` at its top and, if wanted, its `version`. Its `engine`, quoted, as `engine: "0.22"`, is the lowest rpg-engine that reads it: an older one refuses to install it, saying to update RPG Engine, and its catalog offers no update to it. `package install` takes its link, file or folder; its .zip may unpack to 50 MB; it keeps only `theme.yaml`, the files that names, the pictures its style sheet names and a licence at its top, at most 20 MB, checks it as above, and installs it for every campaign on this computer, in place of one with the same name. The player chooses it in Settings; `package uninstall` takes it away by its name, or by `theme:<id>` when an npm package has the same name. Its author makes one with `package new "<name>"`, a `theme.yaml` that shows every key in a comment, and sees it on the dashboard of any campaign while editing it, linked with `package install <folder> --link`. A language comes the same way, with the topic `rpg-engine-language` and `language.yaml` at its top, its `version` there too (extensions.md, section 5).

### fields

```yaml
fields: {hp: counter, str: number, str-mod: modifier, bonus-saves: bonus, speed: text, languages: list, portent: rolls}
```

| Kind | Meaning |
|---|---|
| `counter` | `12` or `current/max`, changed with `change` |
| `number` | a number, never counted |
| `at-least` | a number the pages of `bonus-lists` raise to at least theirs, never lowering it; an effect sets it |
| `modifier` | a number shown with its sign |
| `bonus` | a number effects add up; missing reads 0 |
| `factor` | a number effects multiply, written as `2`, `0.5`, `1/2` or `½`; missing reads 1 |
| `length` | a length worked out, shown in `length-unit` and in metres for a metric player |
| `weight` | a weight worked out, shown in the unit of `load`'s weights and in kilograms for a metric player |
| `duration` | minutes worked out, shown as durations are written: `3m`, `1h 30m`, `30s` under a minute |
| `text` | text, or `true`/`false` |
| `list` | a list |
| `rolls` | dice kept for later, as a diviner's Portent |

A field not declared is free; written as a number or `current/max`, it counts as a counter.

### coins, round, dawn, imperial, load, length-unit

```yaml
coins: gp 100, pp 1000 rare, ep 50 rare, sp 10, cp 1
coin-metals: {pp: platinum, gp: gold, ep: electrum, sp: silver, cp: copper}
round: 6 seconds
dawn: "06:00"
imperial: {mile: 1.5 km, foot: 0.3 m, pound: 0.5 kg}
load: {field: weight, limit: ["str * 15 * table(carry-by-size, size)", str * 15], coins: 50, weightless: extradimensional, bundle: bundle}
length-unit: ft
```

Each coin's value in the smallest; `rare` coins are never given as change. `coin-metals` says what each coin is made of, as the dashboard draws it. `dawn` is the hour dawn comes at: when an advance or a journey goes through it, the output names the counters below their maximum of what the living party carries, wherever each one is, for the master to bring back as their text says, and who of the party had no recipe with `once-per` and `lasts` in that time and would gain something from it; the engine gives nothing by itself. Since API 9. Every measure is written in metric; `imperial` says what the game's mile and foot are, for campaigns in imperial units, and its pound, to show a load in kilograms. `load` sums what a character carries: each page's weight in `field`, a stack of a kind sold by the bundle by its pieces, how many the field `bundle` names holds, what items hold, unless an item has the field `weightless` names set to true, and the coins, `coins` to a unit of weight; the sheet shows it against `limit`, a formula or formulas in order, and `status` says when a character goes over it under the rigor `rules` or `simulation`, or a custom one's item load at either; formulas read them as `load` and `load-limit`. `stages` lists what a load makes a character, the heaviest last, each with `when`, the formula that says so above 0, as `[{name: Encumbered, when: "has(rigor, simulation) * ceil(load - 5 * str)"}]`: the dashboard shows the heaviest reached, in the system's words. `length-unit` is the unit of the lengths the formulas work out, as the speeds.

### travel

```yaml
travel:
  paces: {fast: 6 km, normal: 4.5 km, slow: 3 km}
  pace: normal
  hours: 8
  rule: Travel Pace
  beyond: Forced March
  terrain: {difficult: 1/2}
  vehicles: {category: drawn vehicle}
  kinds:
    road: {}
    river: {vehicle: {category: waterborne vehicle}, speed: speed, hours: 24, current: 4.5 km}
```

Paces per hour, the hours of a day's travel and the rule past them, what terrain does to a pace, the vehicles and the kinds of road. A vehicle is an item with a field at a value `vehicles` names, one or a list, or the `vehicle` of a kind, which is travelled only in such an item, at its `speed`. Travellers in a vehicle go with it, and what it holds too; one in any other item is refused, and a game that declares no vehicles has none.

### grid

```yaml
grid: {square: 1.5 m, diagonal: 1, difficult: 2, speed: speed, walking: walking, size: size, footprints: {Large: 2, Huge: 3}, leaving: Opportunity Attacks}
```

How the map of a place counts: a square's size, a diagonal's cost, difficult ground (optional, for games without it), the fields of speed and size, and the rule for leaving someone's side. `walking` names the computed speed a move counts with, in the unit of `speed`; where it has no value, the written `speed`.

### settings

```yaml
settings:
  advancement:
    about: how your character levels up
    xp: {means: "experience points", player: "your character levels up with experience points"}
    milestones: {means: "...", player: "...", without: [xp]}
```

What the setup asks for this system. `means` is for the master, `player` for the dashboard; `without` lists fields a value leaves out.

```yaml
settings:
  outcomes:
    about: how what happens is decided
    told: {means: "...", player: "...", engine-settings: {lethality: [narrative, epic]}}
    rolled: {means: "...", player: "...", asks: [die], suggested: true}
  die:
    about: the one die of your rolls
    d6: {means: "...", player: "...", suggested: true}
    d20: {means: "...", player: "..."}
engine-settings:
  rigor: [smooth]
```

`engine-settings`, for the system or for one of its values, gives the values the game offers of an engine's setting with closed values, such as `lethality` or `rigor`: those the system and the values played share hold. One value alone is no choice: never asked nor shown to the player, refused by `config`, read so whatever `campaign.yaml` writes. With more, only those are offered, and one written that the game does not offer is asked again. `asks` names settings of the system that hold only with that value: asked, listed and taken only then. `suggested` is the value the setup suggests, one per setting at most. A setting whose values offer or ask goes first in the setup.

### versions

```yaml
versions:
  about: which rules you play
  srd-5.1: {means: "the SRD 5.1, the 2014 rules", player: "the 2014 rules"}
  srd-5.2.1: {means: "the SRD 5.2.1, the 2024 rules", player: "the 2024 rules"}
```

The versions of its rules, written as a setting: a campaign plays one with the setting `ruleset`, asked in the setup before the system's other settings, and changed only by the player's choice, from the next read on, the pages already written staying as they are. One version alone is no choice and no setting. Without `ruleset`, or with a name the system lacks, the first listed is played: list the oldest first, so that campaigns made before a new version stay on theirs. Each version has its folder, `versions/<name>/`, in the shape of the system's: a `system.yaml` with its `title` and only the keys it changes, and its `world/`, `rules/`, `words/`, `instructions/` and `images/`. The engine reads the common part, then the version over it, then what extensions and the campaign add (section 5). In the version's `system.yaml` a map is merged by its names at every depth, the version's winning, and a list or a value takes the place of the common one; a page, a chapter of `rules/` (by its file), a word or a part of the instructions with the name of a common one takes its place.

The 5e has one version for now, `srd-5.1`, whose folder holds only its title: everything else is common, and when a second version comes, what differs moves into the folder of the first, so that a campaign of today reads the same before and after.

### The sheet

```yaml
sheet:
  Character: [creature?, classes, level, xp, inspiration?]
  Abilities: [str (str-mod), dex (dex-mod), proficiency]
sheet-notes: {Personality: "..."}
sheet-icons: {Abilities: "M4.5 13.5h3v6h-3Z ..."}
sheet-headline: "Level {level} {classes}"
sheet-cards: {rail: [Abilities], order: [Skills, Combat], at-hand: [ac, hp, Attacks]}
sheet-actions: {spells: [cast], inventory: [use, equip]}
sheet-verbs: {cast: {label: Cast, title: "Cast {item}", says: "I cast {item}."}}
sheet-dice: {1d20: [str-mod, dex-mod, athletics, initiative, attack]}
token-icons: {field: classes, icons: {Cleric: "M12 4v16 M7 9h10"}}
status-line: [level, hp, temp-hp?, ac]
values: {save-proficiencies: [str, dex, con, int, wis, cha]}
marks: [save-proficiencies, skill-proficiencies, expertise]
```

- `sheet`: groups of fields in order. `field?` is written only when it applies; `field (beside)` shows a field beside it. The player character keeps a sheet, and so does a companion with a `level` or no `creature`. A group with `inventory` shows what the character carries, a row for each stack or item, what a container holds below it and what is equipped marked, after the group's other fields, such as `money`.
- `sheet-notes`: what `write` says of a group when a character joins the party.
- `sheet-icons`, `token-icons`: SVG path data on a 24 grid, for a group's card and for a token's mark by class.
- `sheet-headline`: the line under a name on the dashboard; a part between commas whose fields are all empty is left out.
- `sheet-cards`: where the dashboard puts the groups.
- `sheet-actions`: the fields whose items the player acts with on the dashboard, each with its verbs, the engine's (`attack`, `use`, `equip`, `unequip`) or the system's own, the first the one a click says. The page makes it the player's own sentence to the master, who rules it; it checks nothing. Without it, the sheet only shows.
- `sheet-verbs`: the system's own verbs, each with its `label`, its `title` with `{item}` and the sentence it `says`; `says-on` (`{target}`), `says-at` (`{square}`) and `says-self` together let the player choose on whom. In the system's language; its `words` translate them.
- `sheet-dice`: the dice of the dashboard's free roll for each number, with what they do past rolling, as `2d20kh1` or `1d10!oio`, exploding and imploding once. `sheet-odds`: the dice of a better and a worse free roll, and `when`, fields with the formulas that make them `better` or `worse` above 0; both cancel out, and `why`, a word of the system the dashboard shows beside the roll, as `{better: 2d20kh1, worse: 2d20kl1, when: [{fields: [stealth], worse: "count(equipped, stealth-disadvantage = true)", why: Armor}]}`.
- `sheet-knowledge`: the fields whose checks recall what a character knows, as `[arcana, history, medicine, nature, religion]`. When `roll` or `ask` rolls one for the player character, the output tells the master to say what it reveals as knowledge, never as an episode of the character's past the player has not told.
- `status-line`: the character's line in `status`; `?` hides a field at zero. `roll` reminds the master of a `?` field not at zero that may change the roll, unless it is a pool (a counter with a `max`, a `refill` or `shields`) or the roll read it, in its notation or through a computed field it names.
- `values`: the names a closed list or text takes, such as the skills or the alignments, written in the system's language and shown in the campaign's. `sheet-values`: the same, only on a page that keeps the sheet, as the languages, while a creature's stat block keeps its own words. `marks`: lists that mark the numbers reading them (`stealth +7 ●●`).

### roll-names

```yaml
roll-names: {2d20kh1: {en: with advantage, it: con vantaggio}}
```

What the game calls a roll, written on the dashboard's buttons.

### oracle

```yaml
oracle: {yes: high}
```

Where the d100 of `roll --oracle` says yes: `low`, up to the odds, as when the system says nothing; `high`, above 100 less the odds, as in Ironsworn, where likely says yes from 26. The player's own d100 is read the same way. Since API 8.

### rewards, thresholds, recipes

```yaml
rewards: {xp: {from: xp-value, overcome: hp 0}}
thresholds: {hp 0: Dropping to 0 Hit Points, exhaustion: Exhaustion}
recipes:
  long rest: {set: {hp: max, slots-*: max}, regain: {hit-dice-*: "max(1, floor(level / 2))"}, ends: [long rest, short rest], rules: [Long Rest]}
```

- `rewards`: what the creatures overcome in a scene give the party, which `scene close` proposes.
- `thresholds`: the rule a counter touches at a value, at what a formula gives on the page (`hp seriously-wounded: Seriously Wounded`), or at every change. On the bar of the counter `combat` follows, the dashboard marks each threshold, its rule in the tooltip.
- `recipes`: what a rest does: counters `set`, partly `regain`ed or `lower`ed by an amount or a formula, never below 0 (`lower: {exhaustion: 1}`), dice one may `spend`, each rolled with what it `adds` and the total given to a counter (`spend: {hit-dice-*: {gives: hp, adds: con-mod}}`, used as `change Bruna hit-dice-d8 --spend 2 --recipe "short rest"`, with `--values 6,1` for physical dice, or by the player one die at a time on the dashboard, through `ask` with the recipe), the counter it `needs` above 0 to give anything (`needs: hp`), how often it gives anything (`once-per: 24h`, counted from the last time it gave a page something, applied once the hours it `lasts` have passed), the occasions it `ends`, the rules it leaves to the master.

### upkeep, expenses, burning

```yaml
upkeep:
  daily: Rations
  short: days-without-food
  grace: 3 + con-mod
  worsens: exhaustion
  water: "a gallon each"
  lifestyle: {field: lifestyle, costs: {Poor: 2 sp, Modest: 1 gp}, rules: Lifestyle Expenses}
  rules: Food and Water
expenses: {housing: {costs: {Cargo Container: 1000 ed}, every: month, rules: Housing}}
burning: {Torch: {lasts: 1h}, Lamp: {lasts: 6h, spends: Oil}}
```

Under the rigor rules or simulation (under a custom one, its item food), each midnight `advance` passes, a party member with a sheet outside a settlement (a place of kind city, town, village or inn, or one inside it) spends a piece of `daily`; without one it counts a day in `short`, and past the days `grace` gives raises `worsens` by one; `water` is said, never counted. In a settlement, a member pays from `money` a day of the `lifestyle` it keeps, at its `costs`; without one, or without the coins, the line says what to do. `expenses` are paid apart from the food, under the same rigor (rules or simulation; under a custom one, its item food) and never under smooth, each by the field of the sheet it is named after: `every: day`, the default, in a settlement at each midnight; `every: month`, anywhere, at the first midnight of each month of the campaign's calendar, for what the field names then, every month passed; without the coins, nothing is paid and the line names its `rules`. An effect named after something in `burning` spends one of it, or of what it `spends`, from what the holder carries, and lasts as long as it burns.

### bonds

```yaml
bonds:
  attuned: {most: 3, needs: attunement, while: equipped, rules: Attunement}
```

The lists a character binds items in: `write` refuses more than `most`, and an item whose field `needs`, its own, its base's or a linked item's, asks for nothing; binding one says how many, what it asks (`by a paladin`) and the rules to read. With `while`, a bound item gives its bonuses only while in that list too, as a ring worn, and binding one not there says so. On the sheet the list shows how many it holds of `most`, and each thing carried that is in it is marked.

### at-most

```yaml
at-most: {str: 20 + bonus-str-max, prepared: max-prepared}
```

The most a field of a sheet holds, a number or a formula on the page: `write` refuses a number written above it, or a list longer, before writing (all of them when a page begins to keep a sheet); `validate` reports one written by hand. What an item or an effect raises is worked out, never checked.

### turn-uses

```yaml
turn-uses:
  action: {}
  reaction: {any-turn: true}
  attack: {within: action, most: 1 + extra-attacks}
  sneak attack: {needs: "has(features, Sneak Attack)", any-turn: true, resets: each turn}
```

What one may do in a turn, which `scene use` counts once the scene has an order of turns (a use's name takes no word `by` or `for`): each use at most `most` times (1 when left out; a formula on who uses it, unlimited when it gives nothing), in one's own turn unless `any-turn`, for who `needs` gives more than 0; a use `within` another takes that one first and counts inside it. Uses come back at the start of one's own turn, or at every turn with `resets: each turn`. A use may carry a `note` its line says each time, only for whom `note-when` gives more than 0. The master names what gives one more with `by`; when it names a counter of the sheet, as `action-surge` for Action Surge, the engine spends one, and refuses at 0. The dashboard shows a party member who acts the uses that stand alone.

### damage

```yaml
damage: {counter: hp, halves: damage-resistances, ignores: damage-immunities, doubles: damage-vulnerabilities, rules: Damage Resistance and Vulnerability}
```

`change` with `damage` and a negative `by` reads the lists of who takes it, what it writes with what the pages of `bonus-lists` and its effects add: a type in `ignores` takes nothing, in `halves` half rounded down, then in `doubles` twice that; the counter that shields `counter`, as temporary hit points, loses first. An item that names the type with a condition, as "slashing from nonmagical attacks", or names no type, as "damage from spells", waits for the master to say `slashing (applies)` or `slashing (does not apply)`.

### conditions, keeping, combat, down

```yaml
conditions: [Blinded, Charmed, Poisoned, Prone]
condition-icons: {Prone: "M4 18h16M7 14l5-4 5 4"}
keeping: {counter: hp, conditions: [Incapacitated, Unconscious], rules: Concentration}
combat:
  track: hp
  in-words: [unhurt, hurt, bloodied, down]
  in-words-for:
    - {when: "has(category, construct)", in-words: [intact, dented, cracked, broken], down-icon: "M5 5l14 14M19 5L5 19"}
  inactive: [Incapacitated, Stunned, Unconscious]
down: {at: hp 0}
immune: condition-immunities
checks:
  - {when: Stable, needs: hp <= 0, say: "{page} is Stable with {hp}: effect end {page} Stable."}
```

- `conditions`: effects with these names show their rule; `condition-icons` draws them, and any other effect by its name, as a spell's: on the tokens, in the turns and in the effect's chip. Here and in `keeping`, `combat`, `immune` and `checks`, an effect named with the system's word in the campaign's language, from `words`, counts as its English name, and is the same effect: `Prono` is `Prone`.
- `keeping`: what can break what someone keeps alive, as concentration; the output names the rule, the engine ends nothing.
- `combat`: the counter the dashboard's Combat follows; `in-words`, the words a foe's is heard in, the first at full, the last at 0, those between at equal shares, translated by the system's `words`, which also say how the party's own stands on their bar below full; `in-words-for`, other words for those whom a formula picks, the first whose `when` gives more than 0 on their page, as a construct or a program, a foe or one of the party alike, with `down-icon`, the drawing of their down mark, which the view gives with the last word as `downMark` when they are down (a copy reads its creature's fields, never its `tags`, which nothing inherits); who cannot act.
- `down`: when one of the party is down, `at` a counter's value or under it, which Combat and the tokens read. What being down does, and how the dashboard draws it, are the system's code and widgets (see [Code](#6-code)): the 5e's death saves are its widget in place `person`, a panel under the name, and the card of its widget in place `card` a death save is asked in. Without them the dashboard says down and leaves the counters in the line of values.
- `immune`: the list of a page whose conditions `effect add` refuses.
- `checks`: what cannot be true together, which the engine tells the master at `scene next` and `advance`, once in a chat while it lasts, and in `status` and `validate` every time; it never changes anything. `when` and `needs` are an effect's name, which counts only without an end or a keeper, or a formula against another, as `threat + spot <= awareness` or `has(roles, Solo) = 1`, read on the page's effective values, its effects and the computed fields included; `say` fills `{page}` and each `{field}` from the same values. Where a formula has no value, as a computed field for one without the role it reads, the check stays silent: so a check holds only for whom it is meant. An atom that does not read, or names a field neither declared nor computed, keeps the system from loading. A check that needs more is the system's code. The engine checks two things itself, from the data above: who keeps an effect alive while a condition of `keeping` is on them, and one of the party at the value of `down`, not marked dead, with no condition of `combat.inactive`. It checks the party, alive or dead, and the characters of the open scene, never copies.

### tables, computed, counters

```yaml
tables: {proficiency-by-level: {1: 2, 5: 3, 9: 4, 13: 5, 17: 6}}
computed:
  str-mod: floor((str - 10) / 2)
  level: sum(classes)
  proficiency: table(proficiency-by-level, level)
counters:
  hp: {max: "hp-base + level * (con-mod + hp-per-level)"}
  hit-dice-d10: {max: "sum(classes, hit-die = d10)", refill: long rest}
  temp-hp: {shields: hp}
```

- `tables`: a number key reads the highest row not above it; a name key reads its row.
- `computed`: a field worked out by a formula, or by the first of several that has a value. Never written by hand.
- `counters`: `min` and `max` by formula. `refill` names the occasions that bring a use back in full, or gives each what it brings back, `{long rest: max, short rest: "4 * has(features, Sorcerous Restoration)"}`; an occasion that no recipe `ends` refuses the system. `shields`: the counter this one protects. `look: marks` says a counter is counted, drawn on the sheet, its head, the party's line and a package's count of it as marks, one for each, up to twenty, and `look: bar` that it is measured, a bar however short: without it, marks up to ten and a bar past them. A use, one with a `refill` or that a recipe brings back, is full on who keeps the sheet without being written. Any other counter of the sheet or of `status-line`, a `?` one too, whose `max` reads other fields and gives more than zero, is the master's to write, as what is left of it over that maximum: until then the sheet does not show it, `change` refuses it saying how to write it, and `validate` lists it.
- A counter on every sheet, as `stress` from 0 to 6: declare it in `fields` as a counter, give it its limits here, `stress: {max: "6"}`, and name it in a group of `sheet`. A character that joins the party without it is told to the master, who writes it, `stress: 0/6`; the engine does not write it on its own.

### progression

```yaml
progression:
  list: classes
  level: level
  features: Features
  skip: [Proficiency Bonus, 1st, 2nd, 3rd]
  parts: {list: subclasses, field: class, lists: [prepared]}
  experience: {field: xp, table: xp-by-level, rules: Beyond 1st Level}
```

Items of `list` such as `[[Barbarian]] 3` read the row of their page's level table: its columns become fields (but those in `skip`), its `features` column the features gained. `parts` are pages that add features by their class's level, as subclasses. Features written by hand on the character, as a feat gives one, join those gained: the sheet shows them all, and formulas read them all. `experience` gives the points each level needs. `level` names the field of a level written on a page: a companion with it, or with items of `list`, keeps the sheet.

### item-formulas, item-columns, entry-formulas, always-in

```yaml
item-formulas:
  classes: [spell-save-dc, max-prepared]
  equipped: [armor-class, attack, damage-roll]
item-columns: {equipped: [magazine, rate-of-fire]}
entry-formulas: {languages: int + languages}
always-in: {equipped: [Unarmed Strike]}
```

- `item-formulas`: fields whose formula each item's page gives, worked out on the character once per item: a weapon's `attack: "str-mod + proficiency + bonus"`. A formula of an item may begin with dice and end with words: `"1d8 + str-mod slashing"`, or `dice(1d6, martial-arts)` for the largest of several. A field that has a free roll of its own rolls from the item's row too, with the item's number.
- `item-columns`: for a list of `item-formulas`, fields of each item's own page that its row of the sheet shows after what it gives, as read on the item, a counter as its value and most: a weapon's rounds, `magazine: 8/12`, and its rate of fire beside its attack. An item that has none leaves the cell empty; one that gives no formula of the list has no row. Spent with `change` on the item's page.
- `entry-formulas`: for a list of entries without pages, as `languages: [Common 2, Elvish 4]`, the formula each entry gives, where the list's name reads as the entry's number: the sheet shows each entry with its value, what it comes from and its free roll, with the dice `sheet-dice` gives the list.
- `always-in`: pages every character with a sheet has in a list without writing them.
- `bonus-lists`: lists whose pages give their `bonus` fields to who lists them, added up as effects are, as `bonus-lists: [attuned, feats]` with a Ring of Protection's `bonus-ac: 1`, and raise their `at-least` fields, as Gauntlets of Ogre Power's `str: 19`.

## 3. Formulas

| Form | Gives |
|---|---|
| numbers, fields, `+ - * /`, `( )` | arithmetic |
| `floor`, `ceil`, `min`, `max` | as usual |
| `best(a, b, …)` | the highest of those that have a value |
| `table(name, key)` | the table's row |
| `has(list, Name)` | 1 if the list holds Name, else 0 |
| `count(list)`, `count(list, field = value)` | how many items |
| `item(list, Name)` | the number after Name |
| `sum(list)`, `sum(list, field = value)` | the total of the numbers after the items |
| `highest(list, field)`, `lowest(list, field)` | the highest or lowest number of the field on the items' pages; none when no page gives it |

- Names are ASCII letters, digits and single hyphens: `level-1` is a field; write `level - 1`.
- A list item is a name with an optional number: `"[[Fighter]] 3"`, `Perception +3`.
- A field reads as a number when it is one, a counter, `+2`, or a measure such as `25 ft` (a number and a word of up to three letters), even with a note in brackets after it, as `40 ft (hover)`.
- Besides the fields, a formula reads `effects` as the names of the page's effects, one written in the campaign's language by its English name from `words` (`has(effects, Grappled)` finds `Afferrato`), `rigor` as the campaign's (under a custom rigor, the level of its item load), and `load` and `load-limit` (see `load`).
- A formula has no value when a field it reads is missing, when it divides by zero or reads a table without that row; then the page's own value is read. `has`, `count` and `item` read a missing list as empty; `sum` has no value.
- A page is read in layers: its bases (`creature`, `item`), the page, its effects, then what the system works out.

## 4. Pages, rules, words and instructions

**Pages.** `world/<folder>/<Name>.md`, the folder giving the type: `characters`, `places`, `factions`, `quests`, `items`, `events`, `topics`, `creatures`. Names are unique, with straight apostrophes. Fields are those declared plus the standard ones; quote signed numbers (`"+2"`) and links (`"[[Dwarf]]"`); no final period in text. The introduction is the text before the first heading; each heading is a section, found as `[[Page#Section]]`. A system's pages hold no secrets and derive only from pages of the same system; `aliases` give other names. An item is a kind, unless its page has a counter, such as `uses: 10/10` or `charges: 7/7`, or the system gives it to every sheet (`always-in`): a container counts it in a stack, `"[[Torch]] 7"`, in the units the system sells it in, or in pieces where the page declares `bundle: number`, as `bundle: 20` for arrows, whose cost and weight are the bundle's. An item with a counter is one thing, which a campaign's item derived from it holds.

**Rules.** `rules/*.md`, each chapter opening with a heading. Sections are headings, bold paragraph titles and table captions. A campaign's house rules come first. Titles hold no `›`, `>` or `/`.

**Words.** `words/<code>.yaml` gives the system's words in a language, for the dashboard:

```yaml
groups: {Abilities: Caratteristiche}
fields: {str: FOR, ac: CA}
words: {Cleric: Chierico, long rest: riposo lungo}
names: {str: Forza}
headline: "{classes} di livello {level}"
```

`names` gives the full name of a short field, as a roll says it ("Forza"). A word of three letters in a field's name shows in capitals only when `names` has it (`str` → STR, while `age` stays a word); one of two letters that is a field, or two consonants, always does (AC, HP).

**Translations.** `translations/<code>/` holds the system's text in a language, in the shape of its folder: `world/<folder>/<Name>.md`, by the English page's file name, with only `name` in its frontmatter, the page's name in that language, and the page's text; and `rules/<chapter>.md`, a chapter in that language by its English file's name. In a campaign that plays in that language, the master and the dashboard read that text and that chapter in place of the English ones, a page's name there beside its own, and the rules are searched by the system's words in it too, so `rules grappled` finds Afferrato; a chapter translated section by section, as many at the same levels, is found by its English titles too, as the system's outputs name them. `find` names a page in the language beside its own. The engine still works out the sheet from the English page, its fields and its sections (a class's features, a race's traits), and finds and links it by its English name; what a page inherits from a base reads in the language when every section of the base reaches it, as a companion's from its creature. A version's folder can have its own `translations/`. In a language the system does not translate, the dashboard has the player's Codex or Claude Code translate the pages the player reads, in the background, into the player's data folder (`systems/<name>/translations/<code>/`, in the same shape, a version's pages in its `versions/<version>/`, each with the print of the English text it comes from, and made again when that text changes); the master reads them too.

**Instructions.** `instructions/<part>.md` adds to the core's part of that name, or replaces it with `replace: true`. Parts: `setup`, `session-zero`, `play`, `combat` and any scene type, `new-day`, `quest-ends`, `session` (how a session opens in play), `adventure` (how to build one, when none is open or planned), `dashboard-guide` (how the player uses the dashboard, which `instructions` gives when they ask), `mentor-hints`, `mentor-tutorial`, `level-up`, and `import`, what the importer's helper reads, such as how the system's creatures stand in for the people of a book. A part named after a setting of the system and a value, such as `outcomes-rolled`, follows `play` while the campaign plays that value, and comes with the player's change of it; in it `{die}`, or any setting of the system in braces, reads as its value.

## 5. What a campaign adds

A campaign's pages work as a system's: a class in `world/topics/` counts in `sum(classes)`, a creature with `creature: "[[Elf]]"` is a new race, an item with `item: "[[Longsword]]"` a named sword. A campaign page cannot take a system page's name.

A campaign changes a system page itself, for all of it, with a layer: `write Goblin, layer, set hp=12/12` writes `layers/<system>/world/creatures/Goblin.md`, at the page's own path, with only the fields and sections that differ; the world reads the page with the layer over it, still the system's, and what derives from it follows. A section of the layer gives its text to the page's section of that name, whatever its level, or is added, inside the section the layer writes it under when the page has that one; the system's sections are never taken away. `unset`, or an empty text, gives back the system's; a layer left empty goes, and `reset` takes the whole layer off at once. The player's view lists the pages changed (`layers`): one the player may read with each field as the campaign has it and as the system gave it, its lengths and its weight in the story's units as on the sheet, any other, as a creature the character does not know, by its name alone; the player takes a layer off any of them from the dashboard, while no scene is open. A layer changes neither the name, the type, the fields no page inherits, nor gives a kind uses; `validate` names a layer over no page, as after a change of version. An adventure exported carries the layers as they are now, in `layers/<system>/world/` of its `.zip`, and needs the system; installed in another campaign they go to the same paths, but over a page that campaign has its own layer on, and they go again with the adventure while no one changed them.

`campaign.yaml` adds to `fields`, `tables`, `computed`, `counters`, `recipes`, `status-line`, `travel`, `values` and `condition-icons`, with `config`; an entry with a system's name replaces it, but a recipe adds to the system's, field by field, `travel` changes its paces, terrain, vehicles and kinds by name, and the names in `values` join the system's list, as a language of the campaign's world:

```text
config counters "bulwark-dice: {max: 'has(subclasses, Shield Oath) * 4', refill: short rest}"
```

An extension adds the same keys but `status-line` and `travel`, in its `extension.yaml`, under the campaign's: see [extensions.md](extensions.md#2-extensionyaml).

## 6. Code

Where data is not enough, a system brings code, as the 5e does for its dying point, its death saves and its hit dice on the dashboard. Its `package.json` says so, as an extension's does, with the API it is made for:

```json
{ "name": "@rpgengine/system-5e", "version": "1.0.0", "type": "module", "main": "dist/index.js", "rpg-engine": { "kind": "system", "api": 7, "page": "dist/page.js" } }
```

A system's code has the contract of an extension's, `PackageEntry`, described in [extensions.md](extensions.md#3-code): its `commands`, `timePassed`, the hooks of its `widgets`, and its page module. `system.yaml` declares `icons`, `widgets` and `figures` with the keys and limits of an `extension.yaml`. The engine calls the hooks after its own writes for the system first, then for the extensions, each optional, each giving lines for the command's output:

```ts
import type { PackageEntry } from "rpg-engine";

const system: PackageEntry = ({ z }) => ({
    commands: [{ name: "5e-spells", description: "…", input: z.object({}), readOnly: true, player: true, run: (input, game) => "…" }],
    counterChanged: (change, game) => [],   // after change or a rest's dice wrote a counter of a page
    turnStarted: ({ who }, game) => [],     // as someone's turn starts in a scene
    rolled: (roll, game) => [],             // after a roll for someone, never a hidden one
    effectAdded: ({ page, effect }, game) => [],
    asking: ({ who, checks, notations, recipe, target }, game) => undefined, // how the core's ask asks this roll, or a rest's dice; it only reads
});
export default system;
```

- A system's commands are named as the system, or start with its name and a hyphen, as the campaign plays it: `5e`, `5e-spells`.
- `asking` gives, before the core's `ask` shows its buttons, what an extension gives `game.ask`: the roll's button, `decline: false` for a forced roll, a `rule`, and `card: {widget, key}`, one of the package's widgets to ask in, its hook given the key and whose roll it is; `undefined` asks as always. With `target`, what the roll must reach as the master gave it, its `field` when the number is one of who rolls, `screened` when the player may not see the number: nothing the package gives the page then names it. With `recipe`, it is asked for the dice of a rest, which the page then spends in that card, its page module's body drawing them. The system is asked first. A package's own `game.ask` is not given to it.
- Its page module may give `groups`, by the name of a group of `sheet`, the component that draws the inside of that group's card, as the stats drawn as a dial: it gets the group's values as the dashboard has them, what is beside each, their free rolls, the master's check one answers and how each is made ([extensions.md](extensions.md#code-in-the-dashboards-page)). The dashboard keeps the card, and draws its own group while the module comes, where it gives none or once it breaks.
- The engine loads the code once, as the command line, the MCP server or the dashboard starts: a system changed since needs the server started again. A system made for an API the engine does not read brings no code, and says why.
- In the hooks, `game` is a package's (see extensions.md): `set` writes as `write --set`, `change` changes a counter as the `change` command, the way for hit points and any counter the rules watch, and calls no hook from inside one; `addEffect` and `endEffect`. A roll for anyone outside the party is hidden while the campaign's `master-rolls` setting keeps it behind the screen. Each write has its line in the log, public or hidden as the engine shows that page; a write calls no hook. Its state is kept in `extensions/<name>/state.yaml`, as an extension's.
- A hook that fails, or code that cannot load, is a line for the master, with what to do: the command's change stands.
- The code reaches the game only through `game`: never `Math.random`, `Date`, `process`, `globalThis`, `import()` nor Node's modules, which this repository's lint refuses in the fake system's code.

## 7. Checks

The test kit's `systemChecks(folder)` checks a system's folder as the engine's tests check free and the fake: its pages read and pass `validate`, names are unique, signed numbers are quoted, every base a page names is a page, every field is declared and fits its kind, the rules its thresholds, recipes and conditions name are in its chapters, each under a chapter heading, its dice and coins read, the pictures its pages link are there and none is left unlinked, and its theme, if it names one, passes the theme's checks (`theme`). It gives back the system's `attribution`, which the tests `package new` writes require. A system keeps its own tests in its repository, on the kit (see extensions.md, section 6), with these checks among them.
