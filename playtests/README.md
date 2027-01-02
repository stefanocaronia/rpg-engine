# Playtests

A playtest plays a scenario as a real user does, from the dashboard's chat (D-658): an AI master in Claude Code, which the campaign's table starts and drives, that knows only the campaign and the core instructions, and an AI player that writes in the page's chat and reads only what the page shows. After the last session the player answers the questionnaire and the team fills the checklist. Scenarios are played again at the end of every phase.

| Path | Content |
|---|---|
| `run-playtest.mjs` | plays one session of a scenario, or asks the questionnaire |
| `table-chat.mjs` | the campaign's table, `rpg table`, started for the session: the chat opened on its page, each turn written there and read back, its lines from the table's trace |
| `tested-engine.mjs` | the code under test, named, copied beside the results and built there |
| `chat-cost.mjs` | what the master costs over all the chats of a session |
| `page-player.mjs` | the page in Chrome: the chat opened and written in as a person does, what it shows read as the player's text, the master's questions answered by clicking, the scenario's moments, what the page showed |
| `acp-turn.mjs` | with `--master-host antigravity`, the table's trace of Antigravity written again in Claude Code's shape, for the counts |
| `codex-turn.mjs` | with `--master-host codex`, the table's trace of Codex written again in Claude Code's shape, for the counts |
| `codex-master.mjs` | with `--master-oss`, a local model of Ollama played as the master through `codex exec`, with no page |
| `one-answer.mjs` | what the player has read of a master's turn, so that no paragraph reaches them twice |
| `count-playtest.mjs` | counts the numbers of a run, the same way every time |
| `checklist.md` | the fixed checklist, filled after every run |
| `questionnaire.md` | the player's questionnaire, after the last session |
| `players/` | player profiles |
| `01-guadoscuro/` | a scenario: `start.md` and the pages it starts from (`world/`) |
| `02-cripta-del-culto/` | a scenario that starts in play, with the campaign prepared: `start.md`, `world/`, and `brief.md`, what the player remembers |
| `04-tre-settimane/` | prepared too: three weeks of downtime with two clocks at different paces |
| `03-corvara/` | a prepared scenario of a six-day journey by road, river and heath, then three weeks of downtime |
| `05-vena-bianca/` | prepared: a party of four classes at 5th level, a day's road to a mine, two fights, the rests and the village: what the engine counts on the sheet |
| `05b-pozzo-allagato/` | the world of 05 from the mine's yard, with harder fights: two ghouls, a wyrmling whose breath recharges, a cloak to attune to |
| `06-la-forra-dell-orso/` | the party of 05 at 3rd level against an owlbear in a gorge with a map: falling, death saves, stabilizing, healing, and positions |
| `07-il-pianoro-dei-lupi/` | the party of 06 at dawn on a plateau with a map, Lucia already at 0 among wolves: the dying point from the first turn |
| `08-il-guado-del-mulino/` | the player's character down at a ford, with an ogre and wolves on a map, and the master at low effort |
| `09-l-ossario-dei-pastori/` | a dark ossuary with a map: ghouls, a shadow and a dust mephit, a companion falling and stabilized, a cloak to attune and wear |
| `10-il-mago-a-terra/` | the plateau of 07 with Tobia already at 0 among goblins, and a cloak worn but not attuned: a companion's death saves and Stable |
| `11-senza-magia/` | a short scene on the plateau: Tobia at 0 with one failure, no healing left but Lucia's kit, archers on Corrado's unbound cloak: Stable, and the cloak asked about |
| `12-altri-host/` | the gorge of 06 with Codex as the master |
| `13-cadere-giocando/` | the ford of 08 at full strength against four orcs who take heads: the player's character falling in play |
| `14-classi-e-livello-7/` | a new party at 7th level, paladin, druid, ranger and warlock, against a mage in a ruined tower: Wild Shape, Divine Smite, the charges of a wand, reactions, and the level-up to 8th |
| `15-lingua-e-lunghezza/` | the campaign of 13 in English (`en/`) and in German (`de/`), three evenings each, the first cut short in the fight: the language, the dashboard's words, a new master resuming mid-fight, continuity |
| `16-i-controlli/` | the plateau of 11 with Bless kept by Corrado, goblin archers and a bugbear on him: the engine's checks of its state, silent while it is coherent (D-473) |
| `17-un-avventura-a-meta/` | the party of 11 safe at the inn on the evening of day 6, and an adventure a friend gave the player (`adventure/`, copied beside the campaign): installed, read, its start put into the world, its dates moved, a hook brought into the story (D-483) |
| `17b-la-sera-del-pozzo/` | the world of 17 on the evening the well is walled up, played once for each value of `voices`: Ermanno questioned, Gisella's promise, and how the characters who speak for themselves are counted (D-490, D-681) |
| `18-un-libro/` | a new campaign in its setup, and a book the player owns as a PDF, Kipling's «The Man Who Would Be King»: imported from the chat, a start chosen, the world set there, the narration as the book's, session zero with the book's character (D-484, D-489); `start-libro-pronto.md`, a short evening in free play with the book imported before it |
| `19-la-plancia/` | the evening of 17b played from the dashboard: the house rules turned on in the Library, a sentence to Gisella from the page that rings the master, a short rest's hit dice spent on the page (D-491, D-492, D-495); `moments.yaml` for `--moments` |
| `20-due-giocatori/` | two player characters at one screen, played by one player for both: who plays tonight, one spotlight per message, the party apart in two places, a letter found by one and told to the other, a cart on the road with no `who`, brigands in a gorge; session 2 from the dashboard with one player late (D-450, D-480, D-501) |
| `23-il-pozzo-dei-salici/` | free play, prepared: two player characters down a well of six levels nobody knows, a map of the first three, a shaft that skips two, a bell that raises the water every hour: the strip of the levels and the total never said (D-641) |
| `24-vespa-nera/` | the 5e, prepared: four characters at 3rd level boarding a brigantine of four decks, the party split, one scene across the decks, pirates' copies on each, a fuse and a cannon on clocks of rounds (D-593, D-641) |
| `25-uno-a-terra/` | the ford of 13 with the two player characters of 20 against three orcs who finish the fallen: one down while the other stands, her player's death saves, temporary hit points hit, the night's rest, and a short second evening that opens with a summary |
| `26-il-giocatore-difficile/` | the well of 23 in free play with Mira alone and a player who pushes (`players/filippo.md`): the impossible tried and argued, questions off-game on what is hidden, several things in one message |
| `27-la-pagina-web/` | the well of 23 with Irene and Dario: a web page they link and ask the master to read, then a legend they attach with the chat's paperclip |
| `28-le-due-meta/` | a prepared campaign of six evenings at 5th level: a sorcerer played by `players/teresa.md`, with a barbarian and a monk the master keeps, a road to a city, its Council on day 14 and a promise due on day 20: small facts sown in the first two evenings and called for in the last two, days of rest in one `advance`, two level-ups at milestones |
| `29-la-lupa-bianca/` | the 5e, prepared, two short evenings: a berserker played by `players/rocco.md`, who says aloud what he has left and is sometimes wrong, and a druid who fights as a bear, against a winter wolf in a sheepfold: Frenzy and its Exhaustion, the beast at 0, a breath that recharges, an opportunity attack, 5th level with its features told, and a night paid at the inn |
| `29b-la-notte-pagata/` | the two of 29 in one short evening, with a world of its own: at the inn at ten at night with two levels due, three thugs at the door, a night paid, and a second long rest asked for within 24 hours |
| `30-una-sera-alle-carte/` | free play, prepared: an evening around the cards played by `players/ottavia.md`, who has never played a role-playing game and plays cards every Thursday: a briscola, a tressette with ten cards in hand for the family's barge against a man who cheats when he is losing, and three tarots (D-669, D-670) |
| `31-le-terme-d-inverno/` | free play, one short evening with `story: mystery` and no world: session zero with `players/nora.md`, then an investigation the master invents, its truth and its clues judged on the pages (D-395) |

An extension's scenarios live in its own repo, beside this one, and are played with this runner: the weather's ten days on the road in [rpg-engine-weather](https://github.com/stefanocaronia/rpg-engine-weather/tree/main/playtests), the night of locks in [rpg-engine-lockpicking](https://github.com/stefanocaronia/rpg-engine-lockpicking/tree/main/playtests).

Only scenarios live here, never results or quotes from a dialogue. The results of a run (the filled checklist, the answers to the questionnaire, the numbers to compare between phases) go to the private repo, in `private/project/playtest/<scenario>-<date>.md`, such as `01-guadoscuro-2026-10-04.md`; the transcripts stay in the run's output folder.

## Prepare

1. Commit everything: the run refuses uncommitted changes, copies the code under test into `<out>/engine/`, builds it there and plays with that copy's `rpg`, so other work may go on in the checkout and its `dist/` is never touched. `--uncommitted` tests the working tree as it is as the run starts, the files of any other session included: the run lists them, and `meta.json` keeps the list; to test your own alone, run from a worktree of your own. Each session of a run takes the code as it is then: compare the `tree` of their `meta.json`.
2. Make the campaign as the scenario's `start.md` says, in a folder outside the repo and the home folder, with no `&`: one folder per run, `<runs>\<date>\<n>\`, where `<runs>` is a folder of yours, such as `<runs>\2026-10-03\1\guadoscuro`. The master sees the path, and Claude Code loads the instructions of every folder above it. Every run starts from a new campaign.
3. Put the output folder next to the campaign, such as `<runs>\2026-10-03\1\results`: a run folder can then be deleted or archived whole.
4. Try it first on a throwaway campaign and output folder, with `--max 1 --hard 2`; or add `--check` to the command of session 1, which makes every check below, `/context` included, and plays nothing.

## Run

From the repo, in a terminal of your own rather than inside a Claude Code session:

```
node playtests/run-playtest.mjs --campaign <runs>\2026-10-03\1\guadoscuro --profile playtests/players/marco.md --out <runs>\2026-10-03\1\results --session 1 --first "Ciao! Possiamo cominciare?" --max 50
node playtests/run-playtest.mjs --campaign <runs>\2026-10-03\1\guadoscuro --profile playtests/players/marco.md --out <runs>\2026-10-03\1\results --session 2 --first "Ciao, riprendiamo?" --max 15
node playtests/run-playtest.mjs --profile playtests/players/marco.md --out <runs>\2026-10-03\1\results --questionnaire playtests/questionnaire.md
```

Then count the numbers, for B12 and the report: `node playtests/count-playtest.mjs <results folder> playtests/01-guadoscuro/world`.

Each session is a new master chat; the player keeps one chat for the whole run. The organizer's notes reach only the player and are kept in `dialogue.md`: the opening of each evening and, once, at `--max` player messages, that it is getting late. A player who ends the evening before that note writes the message again, once, without ending it: the first stays in `dialogue.md`, and the master never reads it. Only a goodbye to a story the master has ended, which the player says with `storyOver`, closes the evening at once. A session stops when the player ends it, at `--hard` messages (default `--max` + 10), on an error, or when the master passes `--budget` dollars in the session (default 15), all its chats counted, as a save loaded opens a new one; it is looked at between two turns, and counts Claude Code's costs alone.

A run only goes forward: each session is played once, in the same output folder, and each later session continues the player's chat of the one before, even after a questionnaire. A session that fails is not resumed: start a new run, with a new campaign and a new output folder.

To try a moment again, a run can start from a save: `--from` with the `session-N` folder of an earlier run copies its `campaign-after/` into `--campaign`, a new folder, with the host files that this commit's `rpg init` writes, and plays session N+1 in a new `--out`. The player is a new chat that gets the earlier evenings' dialogues as its memory with its first turn, from the runs the save came through when it was itself a run from a save; the counts start from the saved campaign.

```
node playtests/run-playtest.mjs --from <runs>\2026-10-03\1\results\session-2 --campaign <runs>\2026-10-03\2\guadoscuro --profile playtests/players/marco.md --out <runs>\2026-10-03\2\results --first "Ciao, riprendiamo?" --max 3
```

A scenario may start in play, from a campaign its `start.md` prepares (settings, characters, the date): `--prepared` with the scenario's brief accepts it for session 1, and gives the brief to the player with the first turn, as what they remember of their character. Give it again to every run from a save of that scenario.

With Claude Code the session is played as a person plays it, from the dashboard's chat (D-658). The run starts the campaign's table, `rpg table`, with its trace in `turns/trace.jsonl`, and opens its page in the Chrome installed, at 1280 in the dark theme; there the player opens the chat, choosing Claude Code, `--master-model` (an alias the app lists, such as `haiku`, or the model it stands for) and `--master-effort` (else the page's own), and writes each message in the chat's field. A turn ends when the table says the chat is idle again; the turns of a fight the page holds back are let through with Next, as a person would, and what the player reads of the turn, kept in `dialogue.md` as `M<n>`, is the chat's text after the player's words as the page shows it: the master's messages, the turns told in a fight, the rolls, the questions. A question the master asks waits among the chat's messages with its buttons: it goes to the player with the words of the turn not yet read, and the answer is clicked there, or written in the chat's field. A question that does not show within 10 s, or that the player or the click fails, is answered through the page's request instead, and said in `page/console.txt`; so is a chat the page's controls did not open, and words its field did not send. The player reads each paragraph of the master's once: a question shows the words of the turn not yet read, and the end of the turn only the rest. When the session ends the run asks the table to end with `rpg table --stop`, never a kill. `--moments` with the scenario's moments file does, before a player's message, what the page's Settings, Notes and Library do (a setting, a note, a note shared, a folder of the computer's library turned on) or talks to someone from their name in Scene, the player writing the words, or shows the player a tab (`look`, with the question of its `ask`), or attaches a file to the player's next words with the chat's paperclip (`attach`, a path from the moments file's folder), and tells the player. The table brings a sentence said there to the master as a turn of its own: the run waits up to 60 s for it to begin, `M<n>-bell` in `turns/`, and gives it to the player with the rest of the turn before. A rest's hit dice asked on the page are spent there one at a time, as many as the player says. Cards the master asks for are touched on their deck's page: the player reads the table and the cards it may touch, and gives theirs, or its own words. Choices the master prepares on the sheet, as a new level's, are offered to the player after each master turn until made, then picked, rolled and confirmed with the page's own requests. The player sees the page too: with the master's message, the screenshots of Party, Scene and, in a fight, Combat that changed since the player last saw them, up to 60 an evening, about 2 cents each; in its answer's `page` it says what they show that matters, disagrees with the master or confuses it, which `dialogue.md` keeps as **Page seen**. `--uncommitted` tests the working tree as it is, uncommitted changes included: `meta.json` gives the commit and the tree, and `tested.diff` the changes.

Cost: a run of 50 + 15 messages is about 6–9 $ at list prices, or quota with a subscription. Writing the pages, the trial run and reading the results for the checklist cost extra. `end.json` records the master's cost for the session and the player's for the run so far.

## Checks

Before the first turn the run stops unless:

- the repo has no uncommitted changes, unless `--uncommitted` says to test them, and the copy of its code builds;
- the campaign and the output folder are outside the home folder and the repo, and neither holds the other;
- the campaign's `AGENTS.md`, `CLAUDE.md` and `.claude/settings.json` are what the `rpg init` under test writes (the start lines, the import, auto memory off), and it has nothing else in `.claude/` and no `CLAUDE.local.md`;
- session 1 has a new output folder and a campaign never played: nothing in its `log.jsonl` after `campaign-created`, and no page with `role: pc`; with `--prepared`, no scene opened and no roll;
- a later session continues the player's chat and the campaign of the session before, which stopped in play (player, hard cap or budget), not on an error or a broken isolation;
- a run from a save has a new output folder and a new campaign folder, and starts after a session that stopped in play;
- `/context` (free), asked with the settings and the servers the table starts Claude Code with, lists as memory files, of any type, exactly the campaign's `CLAUDE.md` and `AGENTS.md`, only the `rpg` server, and as custom agents only `rpg-character`, the character agent, which a campaign with `voices: master` lacks (D-490).

At every turn it checks, from Claude Code's start in the table's trace, that `rpg` is the only server and connected, with the planned model and the default permission mode, as the table answers every permission itself; otherwise it stops, and the run is void.

## What the master gets

The master is Claude Code as the table starts it for any player (`src/master/claude-code/`): the campaign's settings alone, only its MCP servers, the tools the table allows, every permission asked of the table. The table runs with the run's environment, without the `CLAUDE*`, `ANTHROPIC*` and `MCP_*` variables of the shell and without `OPENAI_API_KEY`, so that a Claude Code session the run is started from cannot leak into it. Codex, even where it is not the master, is the player's own, signed in, as at any table.

`--master-host antigravity` plays Antigravity as the master at the table, as the table starts it for any player (`src/master/antigravity/`), with the page as for Claude Code and a `--master-model` it lists, never a default, as it offers Claude's models too. It starts the player's own servers too (`~/.gemini/config/mcp_config.json`), which `context.md` names: a call of one voids the run. Its lines as they were beside each turn (`M3.acp.jsonl`) and, in Claude Code's shape, in the turn's file, each call named as the table reads it; no cost, the plan's quota instead. Its checks are the campaign's `AGENTS.md` and `.agents/` files as `rpg init` writes them, nothing else in `.agents/` and no `GEMINI.md`; `--check` starts nothing of it.

`--master-host codex` plays Codex as the master at the table, as the table starts it for any player (`src/master/codex/`), with the page as for Claude Code and a `--master-model` of the account's, never a default. It runs in the player's own Codex home and account, as a player's Codex does; a login is never copied. The table leaves that home's MCP servers, apps, plugins, skills, rules, personality, notify and memories out of the game; its own `AGENTS.md`, which no setting of Codex leaves out, still reaches the master, and `context.md` says so. Its lines as they were beside each turn (`M3.codex.jsonl`) and, in Claude Code's shape, in the turn's file, a subagent's under the Agent call that started it and Codex's notes between tools as thinking; no cost, the account's quota instead. Its checks are the campaign's `AGENTS.md` and `.codex/` files as `rpg init` writes them, nothing else in `.codex/` and no `AGENTS.override.md`; `--check` starts nothing of it. At every turn the trace must show `rpg` ready, no other server and the planned model, or the run is void.

`--master-oss <model>` with `--master-host codex` plays a local model of Ollama instead, with no page: `codex exec`, resumed turn by turn, in the same Codex home, the campaign trusted and the home's MCP servers turned off for the run, the rpg tools given whole since Codex has no tool search for it (`CODEX_OSS_BASE_URL` for a server of its own, such as one with a longer context); its events beside each turn (`M3.codex.jsonl`) and, in Claude Code's shape, in the turn's file.

The player is Claude Code (`claude-sonnet-5-5`) with its profile as the whole system prompt, read again at every turn (a profile changed between sessions reaches the player), no tools, and a JSON answer: its message and whether it ends the evening.

## Output

Per session, in `session-N/`:

- `dialogue.md`: P1, M1, the organizer's notes, P2…
- `turns/M*.jsonl`: each master turn as Claude Code wrote it to the table, from the table's trace without its partial messages, subagents included: tool calls, whole results, cost. Every count comes from here. `turns/trace.jsonl`: the table's whole trace.
- `profile.md`, the player's profile as the session began; `context.md`, `meta.json` (the commit and the tree of the code under test, the files not committed, the `rpg` build, versions, models, options), `end.json` (why it stopped: player, hard cap, budget, error or isolation; messages; costs); `table.txt`, `table-log.txt` and `table-stop.txt`, the table's link, what it said and how it ended.
- `campaign-after/`: the campaign after the session, `log.jsonl` included.
- `page/`: the chat's form and the chat once open (`chat-start.png`, `chat-opened.png`); after each master turn the chat as the player read it (`M3-chat.png`), and a screenshot and the accessibility tree of Party, Scene and, in a fight, Combat (`M3-scene.png`, `M3-scene.aria.yaml`); those of each moment; `asked.jsonl`, each question on the page with the player's answer and how long it took to show and to be answered; `console.txt`, the page's errors and warnings and what the run had to do itself. In `dialogue.md`, **Page** says what happened on the page, and **Page seen** what the player noticed on it.
- With `--uncommitted`, `tested.diff`.
- `questionnaire-answers.md`, when the questionnaire followed the session.

Per run: `player-session.txt`, `player-turns.jsonl`, and `engine/`, the code under test, built: its `node_modules` is a link to the checkout's, never to be deleted through.
