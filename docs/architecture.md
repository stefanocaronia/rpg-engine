# Architecture

rpg-engine is a set of commands over a campaign folder of markdown and YAML files, served as a command line (`rpg`) and as an MCP server (`rpg mcp`), with a dashboard for the player. This page maps how the parts work together; [structure.md](structure.md) says where they are, the code the rest. [AGENTS.md](../AGENTS.md) holds the development rules.

Comments and tests cite rule codes such as `INH-4`: `grep -r "INH-4" src test` finds a rule's code and tests.

## 1. A command

A command is defined once with `defineCommand` ([core/registry.ts](../src/core/registry.ts)): `name`, a `description` written for an AI, a zod `input`, flags (`readOnly`, `alwaysLoad`, `needsPlayer`, `slow`, `positionals`), `run(input, context)` and `format(result)`.

- **One list:** [commands/index.ts](../src/commands/index.ts); the CLI ([cli/command-line.ts](../src/cli/command-line.ts)) and the MCP server ([server/mcp/](../src/server/mcp/)) are generated from it, and the dashboard calls `view` through `/api/view`.
- **Placeholders:** a description names a game's thing as `{{counter}}` ([core/examples.ts](../src/core/examples.ts)); the MCP server fills in the system's names ([commands/shared/examples.ts](../src/commands/shared/examples.ts)), the CLI neutral ones.
- **Context** ([core/context.ts](../src/core/context.ts)): everything from outside, injected: folder, randomness, time, ids, system folders. Tests use `testContext()` from [test/support.ts](../test/support.ts).
- **Store** ([core/store.ts](../src/core/store.ts)): a call reads each file once, keeps it deep-frozen, writes through it. The MCP server keeps a `SessionStore` ([core/session-store.ts](../src/core/session-store.ts)) across calls and tells the master what changed outside ([commands/shared/campaign/outside.ts](../src/commands/shared/campaign/outside.ts)).
- **Log:** a command that changes the game appends `public` or `hidden` lines to `log.jsonl` ([core/log.ts](../src/core/log.ts)).
- **Chats and book:** hosts' chats go into `sessions/` as text ([chats/](../src/chats/)) at each turn's end; `book` writes chapters of prose over closed scenes ([commands/shared/campaign/book.ts](../src/commands/shared/campaign/book.ts)). Both leave out what a load undid.
- **Output:** an AI reads it. Errors say what went wrong and what to call next; a refused write says "Nothing changed". Everything is checked before the first write.

## 2. Data on disk

### A campaign

```
campaign.yaml   settings
state.yaml      the present: mode, date, open scene, journey, the master's mood
log.jsonl       one JSON line per change
world/          the pages, one folder per type
rules/ images/  house rules and pictures (optional)
decks/ cards.yaml   kinds of deck, where each card is
.saves/         saves, one zip each
.imports/       documents being made adventures
.trials/        trials of the adventure
inbox/          files the player attached, for the master
layers/<system>/   the campaign's changes to the system's pages
extensions/<name>/state.yaml   a package's own state
.dashboard-port the dashboard's port
exports/ sessions/ book/   adventures, chats, the story as a book (not saved)
.player/        the player's notes
AGENTS.md, CLAUDE.md, .mcp.json, .claude/, .codex/, .agents/, opencode.json, .opencode/   host files
```

- `init` creates it ([campaign/create-campaign.ts](../src/campaign/create-campaign.ts)); on an existing campaign it only refreshes the host files ([campaign/host-files/](../src/campaign/host-files/)), as the MCP server does as it starts.
- A campaign is the nearest folder upwards with a `campaign.yaml`.
- **The router:** outside a campaign, `rpg mcp` is a router for Antigravity ([server/route/](../src/server/route/)): one child server per campaign, a call sent to a campaign's child only when `rpg --approve` noted its conversation there.

### Pages

A page is a markdown file under `world/` ([pages/world/](../src/pages/world/)): its name is the file name, its type the first folder, its fields the YAML frontmatter. The format is Obsidian's: `[[links]]`, headings make sections, `> [!secret] Name` blocks. Standard fields ([pages/standard-fields.ts](../src/pages/standard-fields.ts)) have fixed meanings; others are free or declared by the system. Commands write with `writePage` ([pages/write-page.ts](../src/pages/write-page.ts)).

### An adventure

A folder or `.zip` with `adventure.yaml` and only `world/`, `images/`, `rules/`, `decks/` and `layers/<system>/world/` ([adventures/](../src/adventures/)).

- `package install` copies it all or nothing, logged, so a save undoes it; `package export` writes the starting world ([commands/shared/books/adventures.ts](../src/commands/shared/books/adventures.ts)).
- `import` makes a document an adventure, with the player's yes: the engine reads it ([documents/](../src/documents/)), keeps pieces in `.imports/` ([importer/](../src/importer/)), and a fenced helper outside the chat sets the world ([commands/shared/imports/run.ts](../src/commands/shared/imports/run.ts)).
- `init --kind writing` makes a campaign that only writes one, with a co-author, its document (`view --adventure`) and gaps ([commands/shared/campaign/writing.ts](../src/commands/shared/campaign/writing.ts), [gaps.ts](../src/commands/shared/campaign/gaps.ts)).
- Its author edits pages by hand ([by-hand.ts](../src/commands/write/by-hand.ts)).
- `trial` plays a part against a simulated player, in a copy with the adventure installed ([commands/trial/](../src/commands/trial/), [server/trial/](../src/server/trial/)).

### A game system

A folder with `system.yaml`, `world/`, `rules/`, `images/`, `LICENSE.md` and `versions/<name>/`, named by the campaign's `system`; its `ruleset` setting picks a version. See [game-systems.md](game-systems.md).

- The engine ships `systems/free/` alone; any other is an npm package in the player's data folder, with its own repository. The MCP server installs one of ours a campaign lacks ([commands/package/install.ts](../src/commands/package/install.ts)).
- [systems/read.ts](../src/systems/read.ts) validates it into a frozen `GameSystem`; [systems/code.ts](../src/systems/code.ts) loads its code into the `Context`.

### A package's code

- **One contract** for extensions and systems: [core/packages/api.ts](../src/core/packages/api.ts), exported by [index.ts](../src/index.ts). `PackageEntry` gives `PackageCode`: commands, what happens as time passes, widget hooks, hooks after the engine's writes, the system's first ([commands/shared/packages/hooks.ts](../src/commands/shared/packages/hooks.ts)).
- **Declarations** of `extension.yaml` and `system.yaml` alike: [core/packages/declarations.ts](../src/core/packages/declarations.ts); [page.ts](../src/page.ts) passes the page side to page code.
- **Packages that stop the game:** a system or extension the campaign names that cannot be used as it is refuses every
  command of group `game` but those marked `openWhileStopped`, read fresh at each call
  ([commands/shared/packages/stops.ts](../src/commands/shared/packages/stops.ts)); `status` and the page's `/api/view` list them.
- **The API number** (`rpg-engine.api` in `package.json`) goes up with every addition an older engine would refuse or misread, a new key too; not for one it ignores unharmed. The engine reads a range.

## 3. Mechanisms

| Mechanism | What it does | Where |
|---|---|---|
| World | Campaign and system pages in a frozen `World`; system pages read-only, with version, translation and the campaign's layer merged over them; only `write` with `layer` writes a layer | [pages/world/](../src/pages/world/), [pages/layers.ts](../src/pages/layers.ts) |
| Inheritance | A character derives from its `creature`, an item from its `item`; a page keeps only its differences | [pages/inheritance.ts](../src/pages/inheritance.ts) |
| Containers | A page never records where it is: its container lists it; `locate` climbs the chain; `inventory`, `contains` and `equipped` list only pages that exist | [pages/containers.ts](../src/pages/containers.ts), [pages/things.ts](../src/pages/things.ts) |
| Stacks | Goods counted where held, `[[Torch]] 7` | [pages/stacks/](../src/pages/stacks/) |
| Links | Links in fields and text, backlinks, `rename` that follows them | [pages/markdown.ts](../src/pages/markdown.ts) |
| Secrets | Only characters know, in `knows`; `reveal` adds | [commands/reveal.ts](../src/commands/reveal.ts) |
| Counters and money | `current/max` within limits; coins with change | [counters/](../src/counters/), [money/](../src/money/) |
| Effects | Lines in `effects` over a page's fields, ending at a date, turn, scene or rest | [effects/](../src/effects/) |
| Formulas and sheet | Computed fields and limits; the character sheet as data, the same in chat and dashboard | [core/formula/](../src/core/formula/), [commands/shared/sheet/](../src/commands/shared/sheet/) |
| Progression | Levels, features, uses a rest refills, experience | [progression/](../src/progression/) |
| Cards | Decks as items, their cards moved: [decks.md](decks.md) | [cards/](../src/cards/), [commands/cards/](../src/commands/cards/) |
| Rolls and asking | Dice, hidden rolls with proofs, tables, the oracle; questions with buttons | [dice/](../src/dice/), [commands/roll/](../src/commands/roll/), [commands/ask/](../src/commands/ask/) |
| Scenes | The open scene in `state.yaml`: who, turns, hostility | [scene/](../src/scene/) |
| Saves | A zip at play's start and scenes' end; load as allowed | [saves/](../src/saves/) |
| Git | Where the campaign asks: commits at start, save, load and scene end, pull with rebase, push; keeps no credentials; a conflict pushes nothing | [git/](../src/git/) |
| Pictures | A page's `image`, by the chat, Codex, `agy`, ElevenLabs or the master's own tool (`pictures-by`), else one the player picks | [images/](../src/images/), [helpers/](../src/helpers/) |
| Inbox | The player's files in `inbox/`, listed and read by `inbox` | [commands/inbox.ts](../src/commands/inbox.ts) |
| Themes, avatars | Data packages a system may name: the page's look as CSS, the master's as an SVG sent as a tree | [themes/](../src/themes/), [avatars/](../src/avatars/) |
| Moods, diaries | Moods from a closed list; a character's thoughts kept in the log, never on their page | [core/mood.ts](../src/core/mood.ts), [commands/thoughts.ts](../src/commands/thoughts.ts) |
| The player's view | What the player sees: no secret, nor unrevealed sections of non-party characters; `as`, another character's; authors see all | [commands/view/](../src/commands/view/) |
| Time and events | The game date and calendar; `advance` stops at the first event due (by date, clock or condition) and ends effects | [time/](../src/time/), [triggers/](../src/triggers/) |
| Environment | A place's `environment` holds for everything inside it | [pages/environment.ts](../src/pages/environment.ts) |
| Travel | Roads as places with `stops`, positions to the metre, maps | [map/](../src/map/), [grid/](../src/grid/) |
| Towns | A region with a `fabric` is a town, its quarters regions in it. The engine places what is written there, `on` a way, `near` a place; journeys go by its gates. With `real`, streets and places come from OpenStreetMap, into `osm/`; the geocoder, unless chosen, from the site's `place-server.json` | [map/](../src/map/), [map/real/](../src/map/real/), [commands/shared/places/](../src/commands/shared/places/), [commands/write/spot/](../src/commands/write/spot/), [commands/travel/in-town.ts](../src/commands/travel/in-town.ts) |
| Rules and library | House rules, the system's chapters, the player's books (indexed in their data folder, never written into a campaign), precedents | [rules/](../src/rules/), [library/](../src/library/) |
| Problems and checks | What `validate` lists, mostly blocking nothing; contradictions in party and scene told to the master | [commands/shared/campaign/problems.ts](../src/commands/shared/campaign/problems.ts), [commands/shared/campaign/checks.ts](../src/commands/shared/campaign/checks.ts) |
| Instructions | `core.md` at every chat, then parts per mode and situation, with the system's and extensions'; a character speaks for themselves at the table (below); out of it, the character agent may call only `view` with `as` | [instructions/](../instructions/), [commands/shared/campaign/parts.ts](../src/commands/shared/campaign/parts.ts) |
| Extensions | The packages `campaign.yaml` lists: parts, calendar, additions to the system, commands, widgets, words | [extensions/](../src/extensions/), [packages/](../src/packages/), [commands/package/](../src/commands/package/) |
| Languages and translation | Hand-made translations as packages; the rest translated outside the chat by a helper without tools | [languages/](../src/languages/), [commands/translate.ts](../src/commands/translate.ts) |
| Consent | The player's yes, and the folder picker, in a window of the operating system | [confirm/](../src/confirm/) |
| Last choices | The player's last setup choices, suggested to a new campaign | [campaign/last-choices.ts](../src/campaign/last-choices.ts) |

**The character agent's fence**, for a chat without the table's own: the server refuses its calls but `view` ([server/subagent.ts](../src/server/subagent.ts)), and a hook the host's tools ([server/approver.ts](../src/server/approver.ts)); Codex's must be trusted.

### The dashboard

The MCP server serves it on `127.0.0.1` as the chat starts ([server/dashboard/index.ts](../src/server/dashboard/index.ts)); the page is [dashboard/app.tsx](../src/dashboard/app.tsx).

- **Port:** the campaign's own, kept in `.dashboard-port` ([server/dashboard/ports.ts](../src/server/dashboard/ports.ts)); another chat, or the table, takes the page over at the same port.
- **API:** `/api/view`, the player's few actions, `/events` when files change (no data: the page reads `view` again), `/api/widgets`, pictures by name only.
- **The doorbell:** what the player's character does reaches the master at the head of its next call ([server/player-acts.ts](../src/server/player-acts.ts), [server/bell/](../src/server/bell/)), rung by `rpg --listen`, a host's Stop hook or [plugins/opencode.js](../plugins/opencode.js).
- **The engine's update:** `/api/engine` gives versions and how the engine was installed; a POST, with the player's yes, installs npm's latest ([server/dashboard/engine.ts](../src/server/dashboard/engine.ts)).
- **Words:** `t()` from [dashboard/i18n/](../src/dashboard/i18n/). A refusal travels as `code` and `values` beside the engine's words ([core/refusal.ts](../src/core/refusal.ts)), the table's too. Help's guide is [dashboard/guide/](../src/dashboard/guide/).
- **The world map:** one map that zooms; a town opens into quarters and ways, its blocks drawn by the page
  ([dashboard/world/town/](../src/dashboard/world/town/)).
- **Print:** `/print` lays an adventure being written, from `view print`, as a book ([dashboard/print/](../src/dashboard/print/)).
- **No game:** a game's cards and panels are its packages' widgets and page modules, mounted where the page keeps a place ([dashboard/packages/page-code.tsx](../src/dashboard/packages/page-code.tsx)).
- **Preferences** are the player's on every device, in `page-prefs.json` in their data folder, never in a campaign ([server/dashboard/prefs.ts](../src/server/dashboard/prefs.ts)).
- **The phone:** a second door on the home network ([server/dashboard/phone/](../src/server/dashboard/phone/)), opened only from the computer's page; a device pairs once by QR code. Plain HTTP, home network alone.

### The table

`rpg table` ([server/table/](../src/server/table/)) serves the campaign's page, and can hold a chat of its own with the master.

- **Where:** a local socket (a named pipe on Windows) and a token, in the player's data folder (`tables/`, readable by them alone).
- **Seating:** a campaign's `rpg mcp` knocks with the token; one chat at a time sits, served by the table, so one engine writes the campaign.
- **Ending:** a few seconds after its last page went, or once a loaded package's code changed on disk; `rpg table --stop` asks it.
- **Its own chat:** in the host's own program: Claude Code by its protocol, Codex by `codex app-server`, OpenCode and Antigravity by the Agent Client Protocol. Each message is a JSON line of `sessions/table-chats/`.
- **Hosts:** each with its account, install state and models ([helpers/access.ts](../src/helpers/access.ts)).
- **The characters:** one who matters speaks for themselves, in a chat of their own beside the master's: same app and model, no
  campaign's folder, no tool ([server/table/chat/voices/](../src/server/table/chat/voices/)). The master calls `voice`
  ([commands/voice/](../src/commands/voice/)); the character gets their own view and, word for word, what was said while they were in the scene, but what the
  master marks `unheard`. Their words go to the page; what they keep, to the master alone. The chat, once closed, opens again
  from the campaign. As a scene ends, who spoke writes their diary.
- **The master's tools:** rpg commands, web search and page reading; tools that touch the computer are taken away where the host allows, and one run anyway stops the turn.
- **Marks:** `[roll <id>]`, `[clock <page>]` and `[turns]` in the master's words become data once the message is complete ([server/table/marks.ts](../src/server/table/marks.ts)).
- **Fight turns:** `scene next` passes only a turn the master told; the page shows each turn in its time, as the page stood then: the table keeps the player's view as each passes (`sight`).
- **Context:** each driver tells the tokens in the master's context (a `context` event); the page reads them as `chat.memory` against 200,000, where Claude
  Code and Codex summarize the chat by themselves (`compactAt`). `{ renew: true }` gives the master a last turn the page never shows, to write what is open
  into the campaign (`chat.renewing`), then opens a new chat in the same host and model.
  After Claude Code summarizes, its `SessionStart` hook `rpg --scenes` ([server/scenes.ts](../src/server/scenes.ts)) gives the master back
  the last scenes word for word, from the table's chat file or host's transcript.
- **Log:** `tables/<key>.log` ([server/table/log.ts](../src/server/table/log.ts)), never a word of the chat.

### The launcher

`rpg launcher` ([server/launcher/](../src/server/launcher/)) lists, creates and opens this computer's campaigns.

- **Where:** `127.0.0.1`, a free port of 5750–5759, else any, behind the dashboard's gate ([server/page/](../src/server/page/)); address and token in the data folder's `launcher.json`. It ends after its last page.
- **Creating:** games in `~/RPG Engine`, adventures in its `Adventures`; with its system, extensions and adventure, whole or nothing ([make.ts](../src/server/launcher/make.ts)).
- **The list:** campaigns it remembers, in both folders or with a table's place; with the system's colours and the character's portrait. One it cannot read stays, with why.
- **Opening:** it starts the campaign's table apart and opens its page in an app window ([desktop/window/](../src/desktop/window/)); another engine's table is never ended.
- **Its folder:** opens in the file manager or VS Code ([desktop/folder.ts](../src/desktop/folder.ts)).
- **`rpg open`:** what the icon runs: a splash or window, then the launcher found or started ([desktop/](../src/desktop/)).
- **AI apps:** installs and signs in Claude Code, Codex and OpenCode ([helpers/access.ts](../src/helpers/access.ts)), updates every host ([helpers/updates.ts](../src/helpers/updates.ts)); on Windows the desktop apps' programs too ([helpers/desktop.ts](../src/helpers/desktop.ts)). An unread status is never signed out.
- **Separate:** the table and the dashboard never import the launcher; the CLI gives `rpg table` the way to it.

## 4. Tests

- `npm test` runs vitest on `test/`; `npm run test:downstream` runs our packages' tests against this engine.
- Commands are tested by `runCommandLine(args, testContext(folder))`; `*-laws.test.ts` check rules with fast-check on random worlds.
- Tests play [test/systems/fake](../test/systems/fake/), never published, and `free`; `madeSystem` in [test/support.ts](../test/support.ts) makes a system that lacks something.
- [test/system-packages.test.ts](../test/system-packages.test.ts) checks every installed system with the kit's `systemChecks`, which a system's repository runs on itself.

## 5. How to add things

**A command.** Create `src/commands/<name>.ts`, or the file in its topic's folder, with `defineCommand`. In `run`: `requireCampaign`, `campaignWorld`, read with `effectiveFields`, check everything, write through the modules, log. Return a result; `format` tells the AI what happened and what next. Add it to [commands/index.ts](../src/commands/index.ts), test it through `runCommandLine`, run `npm run docs`.

**A field kind.** Add it to `fieldKinds` in [core/field-kind.ts](../src/core/field-kind.ts), give it a meaning where kinds are read (`declaredKind` in [pages/system-pages.ts](../src/pages/system-pages.ts) and its callers), and its check to `fits` in [testing/system-checks.ts](../src/testing/system-checks.ts).

**A key of `system.yaml`.** Add it to `systemSchema` in [systems/schema.ts](../src/systems/schema.ts) and to `readSystem` in [systems/read.ts](../src/systems/read.ts), use it from a command helper, check it in [testing/system-checks.ts](../src/testing/system-checks.ts) when a value can be wrong, have the fake system use it, describe it in [game-systems.md](game-systems.md).

**A page of a system.** Add `world/<type>/<Name>.md` in the system's own repository; the kit's `systemChecks`, in its tests, checks its name, fields and links. Only open-licensed content, with its attribution.
