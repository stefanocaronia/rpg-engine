# Structure

Where things are in the repository, what each module depends on, and where new code goes. How the parts work together is in [architecture.md](architecture.md); the development rules are in [AGENTS.md](../AGENTS.md). This page changes in the same commit that adds, moves or removes a folder.

## 1. The repository

| Path | What it holds |
|---|---|
| [src/](../src/) | The engine: core, modules, commands, CLI, MCP server, the dashboard's server and page |
| [systems/](../systems/) | [free](../systems/free/), the one game system the engine ships; the others are packages of their own, as the [5e](https://github.com/stefanocaronia/rpg-engine-5e) |
| [avatars/](../avatars/) | [robot](../avatars/robot/), the engine's own avatar of the game master, read as any avatar is |
| [decks/](../decks/) | The engine's own kinds of deck of cards: [tarot](../decks/tarot/) and [italian](../decks/italian/) |
| [instructions/](../instructions/) | The game master's instructions, installed into each campaign |
| [plugins/](../plugins/) | The engine's plugin for OpenCode, installed into each campaign as `.opencode/plugins/rpg.js`; it runs the doorbell on OpenCode's events |
| [test/](../test/) | The tests, with the fake game system ([systems/fake](../test/systems/fake/)), the test theme ([themes/ledger](../test/themes/ledger/)), the test extensions ([extensions/](../test/extensions/)), the demo campaign and the look at the page ([demo/](../test/demo/)), betasim's flows ([betasim/](../test/betasim/)), the fake hosts and recorded flows of the master's drivers ([master/](../test/master/)), the packages' tests against this engine ([downstream/](../test/downstream/)) and the site's build ([site/](../test/site/)) |
| [playtests/](../playtests/) | Playtest scenarios: player profiles, starting points, checklists |
| [docs/](.) | These docs and the guides to make a package ([guides/](guides/)); `npm run site` and [site.yml](../.github/workflows/site.yml) make the site from them |

## 2. Inside `src/`

| Path | What it holds |
|---|---|
| [src/core/](../src/core/) | Shared utilities every module may use: [registry.ts](../src/core/registry.ts) (commands), [context.ts](../src/core/context.ts), [store.ts](../src/core/store.ts) (files), [log.ts](../src/core/log.ts), [process.ts](../src/core/process.ts) (processes the engine starts), [hosts.ts](../src/core/hosts.ts), [opencode.ts](../src/core/opencode.ts) (the OpenCode servers kept off), [reload.ts](../src/core/reload.ts) (a package's code imported anew); a game system's formulas in [formula/](../src/core/formula/); a package's contract in [packages/api.ts](../src/core/packages/api.ts), what themes and avatars share in [packages/](../src/core/packages/) |
| `src/<module>/` | One job each, behind its `index.ts` (table below) |
| [src/commands/](../src/commands/) | The commands, a file each; a topic with helpers of its own is a folder, such as [view/](../src/commands/view/) or [scene/](../src/commands/scene/); helpers several topics use are in [shared/](../src/commands/shared/), a folder per topic. [shared/places/](../src/commands/shared/places/), the places in play, is reached only through its `index.ts`; its layers import one way: `world/` (the world's map) from none, `real/` (a real city's data) and `grid/` (a place's map) from `world/`, `town/` (a town laid out) from both `world/` and `real/`, as [places-boundaries.test.ts](../test/places-boundaries.test.ts) checks |
| [src/cli/](../src/cli/) | The `rpg` binary ([cli.ts](../src/cli/cli.ts), [command-line.ts](../src/cli/command-line.ts)); `rpg open`, which opens the launcher ([open.ts](../src/cli/open.ts)); `rpg icon` ([icon.ts](../src/cli/icon.ts)); `rpg sign-in` and `rpg sign-out` a service the engine calls itself ([sign-in.ts](../src/cli/sign-in.ts)) |
| [src/server/](../src/server/) | The MCP server ([mcp/](../src/server/mcp/)) and its context ([context.ts](../src/server/context.ts)); the hooks `init` writes: Antigravity's and Codex's approver ([approver.ts](../src/server/approver.ts)), the fence of the engine's own agents ([fence.ts](../src/server/fence.ts)); Claude Code's hook that gives the master the last scenes after a summary ([scenes.ts](../src/server/scenes.ts)); a character subagent limited to `view` ([subagent.ts](../src/server/subagent.ts)); the copies of chats into `sessions/` ([chats.ts](../src/server/chats.ts)) |
| [src/server/bell/](../src/server/bell/) | `rpg --listen`, the doorbell: the Stop hook that waits at its chat's dashboard and wakes the chat when the player acts there ([listener.ts](../src/server/bell/listener.ts)); Antigravity's own handling ([antigravity.ts](../src/server/bell/antigravity.ts)) |
| [src/server/route/](../src/server/route/) | The router of Antigravity's app: `rpg mcp` started outside a campaign keeps a child server per campaign and passes each line to the right one ([router.ts](../src/server/route/router.ts), [front.ts](../src/server/route/front.ts), [notes.ts](../src/server/route/notes.ts)) |
| [src/server/table/](../src/server/table/) | `rpg table`, a campaign's table: a process that serves its page with no chat open and runs the chats' commands one at a time. Main files: [serve.ts](../src/server/table/serve.ts), [door.ts](../src/server/table/door.ts) and [seat.ts](../src/server/table/seat.ts) (who comes in and sits), [pipe.ts](../src/server/table/pipe.ts) (`rpg mcp` piped to it), [place.ts](../src/server/table/place.ts) (where it is found), [chat/](../src/server/table/chat/) (its own chat with the master; in [voices/](../src/server/table/chat/voices/) the characters') |
| [src/server/launcher/](../src/server/launcher/) | `rpg launcher`, the page of this computer's campaigns: lists, makes and opens them by starting their table ([serve.ts](../src/server/launcher/serve.ts), [start.ts](../src/server/launcher/start.ts), [campaigns.ts](../src/server/launcher/campaigns.ts), [make.ts](../src/server/launcher/make.ts), with an adventure to play [adventure.ts](../src/server/launcher/adventure.ts)); as it starts, it copies the chats of the campaigns listed ([chats.ts](../src/server/launcher/chats.ts)). It imports the table and the page's server, never the dashboard's, and loads the commands only to make a campaign, to read the campaigns' faces and to copy their chats |
| [src/server/trial/](../src/server/trial/) | `rpg --trial`, an adventure's trial played apart: the copy's table opened in its process and followed through its page's API ([run.ts](../src/server/trial/run.ts), [table.ts](../src/server/trial/table.ts)); this computer's trials as the context has them ([index.ts](../src/server/trial/index.ts)) |
| [src/server/flow/](../src/server/flow/) | The table's chats as `sessions/table-chats/` keeps them: written by the table, read by it, by the Journal's past chats ([past-chats.ts](../src/server/dashboard/past-chats.ts)) and by the scenes hook; the mark on the words the page sends the master unseen, which a past chat leaves out |
| [src/server/page/](../src/server/page/) | What the dashboard and the launcher serve alike: the gate that lets in only their own page ([gate.ts](../src/server/page/gate.ts)), HTTP helpers ([http.ts](../src/server/page/http.ts)), the page's built files ([files.ts](../src/server/page/files.ts)) |
| [src/server/dashboard/](../src/server/dashboard/) | The dashboard's server: its routes, the page's API by path ([routes.ts](../src/server/dashboard/routes.ts)), what the page writes ([writes/](../src/server/dashboard/writes/)), the player's words to the master ([player.ts](../src/server/dashboard/player.ts)), the ports the doorbell reads ([ports.ts](../src/server/dashboard/ports.ts)), the phone's door on the home network ([phone/](../src/server/dashboard/phone/)) |
| [src/dashboard/](../src/dashboard/) | The dashboard's page and the launcher's (Preact), one app; see section 4 |
| [src/desktop/](../src/desktop/) | The player's desktop: a page in an application window of its own ([browser.ts](../src/desktop/browser.ts)), the window's sizes and placing, and its browser started anew where it hangs ([window/](../src/desktop/window/)), the robot alone on the screen while the launcher opens, on Windows ([splash/](../src/desktop/splash/)), the icon on the desktop and in the menu ([icon/](../src/desktop/icon/)), a campaign's folder in the file manager or VS Code ([folder.ts](../src/desktop/folder.ts)), the launcher's window brought to the front ([front.ts](../src/desktop/front.ts)) |
| [src/index.ts](../src/index.ts), [src/page.ts](../src/page.ts) | What packages import: `rpg-engine`, the types of their code, and `rpg-engine/page`, the page's kit, from [src/dashboard/kit.tsx](../src/dashboard/kit.tsx) |
| [src/testing/](../src/testing/) | `rpg-engine/testing`, the test kit for extensions and game systems, and the checks of a system's folder; see [extensions.md](extensions.md#6-tests) |

| Module | Job |
|---|---|
| `pages` | Page files, frontmatter, sections and secrets, links, inheritance, containers, environment, checks |
| `campaign` | Finding and creating a campaign; `campaign.yaml`; `state.yaml`, with the choices waiting for the player |
| `systems` | The installed game systems and their `system.yaml`; a new system's template |
| `extensions` | The installed extensions, their `extension.yaml` and their words; a new extension's template |
| `packages` | npm for every package, game systems and the engine included: install, update, a `.tgz` read |
| `adventures` | Adventures as packages of content: their manifest, a `.zip` or folder checked whole, the `.zip` an export writes |
| `languages` | Languages as packages: the dashboard's phrases, its Guide and a system's words |
| `themes` | Dashboard themes, packages installed on their own: read, checked, written as CSS; a new theme's template |
| `avatars` | The game master's avatars, packages installed on their own: read and checked, a living drawing held to an allow-list and sent as data ([drawing/](../src/avatars/drawing/)); the robot; a new avatar's template |
| `dice` | Dice notation, digital or physical faces, proofs for hidden rolls, random tables, the yes/no oracle, a target to reach |
| `cards` | Decks of cards: their kinds, read from `decks/`, where each card is in `cards.yaml`, and the moves that take it elsewhere; no rule of any game |
| `counters` | Counters such as `5/12` |
| `money` | Coins and amounts, paying with change |
| `effects` | Effect lines: name, keeper, values, end |
| `scene` | The open scene: participants, numbered copies, turn order |
| `time` | Game dates and durations; the calendar |
| `rules` | Rules as text: sections, word search |
| `triggers` | Event conditions such as `party in [[Ossario]]` |
| `instructions` | Reads `instructions/` from the package |
| `progression` | Tables of levels: rows and features up to a level |
| `images` | Picture formats and finding a picture file |
| `helpers` | The AI hosts' programs as the player's own: found, installed, signed in, stopped; those inside the desktop apps (`desktop.ts`); each host's account and sign-in from a page (`access.ts`), its version and update (`updates.ts`, `update-keeper.ts`); the writers and readers they run for imports, pictures, translations and a trial's player (`opencode.ts`, `antigravity.ts`); services the engine calls itself with the player's sign-in, kept in the OS keychain (`keychain.ts`), as ElevenLabs for pictures (`elevenlabs/`) |
| `documents` | The player's documents as text and pictures: PDF (by OCR where it has no text), Word, OpenDocument, EPUB, HTML, RTF, text |
| `importer` | The import's folder: a document in pieces, how far it is, the adventure the helper writes |
| `trial` | An adventure's trials: where each is kept and how it stands, the one a computer plays at a time, the turns between a copy's master and a simulated player, what each is told, and the report of one that ended |
| `library` | The player's books: their text indexed once in the local data folder, read apart one at a time |
| `confirm` | A yes or no asked in a window of the operating system, and a folder chosen in another |
| `map` | The world map: roads, quickest way, compass, distances, the hexes of its grid; a town's plane geometry: cells, lines, the free points a place can take; a real city's streets from OpenStreetMap ([real/](../src/map/real/)): PMTiles read by ranges, vector tiles, the geocoder's search, the walk along its ways, the shores of its water |
| `grid` | The map of a place: squares, legend, reach, adjacency |
| `saves` | Saves as zips |
| `git` | Git in a folder through the computer's git, never asking: commit, push, remotes, the engine's `.gitignore` block, GitHub's device flow |
| `player-notes` | The player's notes, outside the game |
| `chats` | The chats Claude Code, Codex, Antigravity and OpenCode keep of a campaign, read and written into it as text |
| `master` | A chat with the master in the AI host's own program, driven by its protocol so the table can show it: the events every host shares ([chat.ts](../src/master/chat.ts), [state.ts](../src/master/state.ts), [failures.ts](../src/master/failures.ts), [web.ts](../src/master/web.ts) (the web a refusal leaves open)), a driver per host ([claude-code/](../src/master/claude-code/), [codex/](../src/master/codex/), [opencode/](../src/master/opencode/), [antigravity/](../src/master/antigravity/)), the Agent Client Protocol's client ([acp/](../src/master/acp/)), the registry of hosts ([index.ts](../src/master/index.ts)) |

No module names a game's concepts: hit points or conditions exist only as data in a system.

## 3. Dependencies

A module imports only its own files, `src/core/`, Node and packages: never another module, a command, the CLI or the server, from any of its folders. Commands are the glue. Only the store and the files listed in [test/architecture.test.ts](../test/architecture.test.ts), which read the package or what lies outside the campaign, touch `node:fs`; everything else reads and writes through `files()`. That test enforces both.

## 4. Where new code goes

- **A job of its own** that makes sense for a game very different from D&D: a module, `src/<module>/` with its `index.ts`, and its row above.
- **Work that joins modules**: a command, `src/commands/<name>.ts`, or its topic's folder; a helper several topics use goes in [commands/shared/](../src/commands/shared/), in the folder of its topic.
- **A part of the page**: in [src/dashboard/](../src/dashboard/), in the folder of its area (`game/` what it reads and holds of the game, `shell/` the frame, `parts/` what every section draws with, `play/`, `sheet/`, `journal/`, `settings/`, `world/` (its map in `world/map/`, a town on it in `world/town/`, a real one in `world/town/real/`), `place/`, `decks/`, the decks of cards and their table, `adventure/`, the Adventure section of an author's dashboard, `packages/`, `acts/`, `chat/`, `dice/`, `help/`, `print/`, the adventure as a book, and `launcher/`, the launcher's page, each with an entry of its own); its style in [style/](../src/dashboard/style/), its phrases in [i18n/](../src/dashboard/i18n/), Help's guide in [guide/](../src/dashboard/guide/). The page is one app: its folders need no `index.ts`.
- **A game's concept**: not in `src/`, but data in a game system or an extension, their code only when data is not enough.
- **Folders, not prefixes**: a file name never repeats its folder (`pages/file.ts`, not `pages/page-file.ts`); a module that grows splits into subfolders, each with its `index.ts`.
