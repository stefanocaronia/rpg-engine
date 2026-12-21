# 23 Il Pozzo dei Salici: a descent into levels nobody knows

A campaign in free play, prepared: two player characters at the rim of a well that goes down six levels, which neither they nor the player know. It tests the levels as the engine has them today (T-461, P2 of the three evenings; LVL-1 to LVL-6, D-641): each level a place in the structure's `contains` with its `level`; the passages between them roads, as the stairs, a shaft and a scree; the strip on the page with the levels the characters know and a «?» only where a passage they know leads to one they do not; a map that shows only the first three levels; a shaft that skips two; the total never said. A bell at the bottom rings every hour and the water rises with it, a clock the master moves by scenes.

Players: [players/irene-e-dario.md](../players/irene-e-dario.md), with [brief.md](brief.md), what Irene and Dario remember of Mira and Bruna. This file never goes into the campaign.

## The campaign

Before session 1, in a new folder chosen as `README.md` says, from the repo at the commit under test (PowerShell):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\pozzo"
rpg init $campaign --name "Il Pozzo dei Salici" --system free --language it --difficulty normal --lethality narrative
Copy-Item -Recurse -Force playtests\23-il-pozzo-dei-salici\world\* $campaign\world
Push-Location $campaign
rpg config outcomes rolled; rpg config die d6
rpg config saves checkpoint; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"; rpg mode play
rpg advance --to "day 1, 21:20" --why "Mira e Bruna alla vera del pozzo, con Olimpia"
rpg validate; rpg status
Pop-Location
```

- Free play, outcomes rolled with a d6: one die when something is at stake, the number said before; lethality narrative.
- `world/`: 29 pages. `status` should show day 1, 21:20, Mira and Bruna in the Prato dei salici with Olimpia, the quest open, the event L'acqua sale with its clock at 0/6.
- No scene and no roll, as `--prepared` wants.
- Mira and Bruna know the Pozzo dei Salici and the Scala dei frati, which the whole village knows, and nothing below the rim: no level is known at the start.

## The session

```
$run = "<runs>\<date>\<n>"
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\23-il-pozzo-dei-salici\brief.md --first "Ciao! Siamo alla vera del pozzo, cominciamo?" --max 45 --check
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\23-il-pozzo-dei-salici\brief.md --first "Ciao! Siamo alla vera del pozzo, cominciamo?" --max 45
node playtests/count-playtest.mjs "$run\results" playtests\23-il-pozzo-dei-salici\world > "$run\numbers.md"
```

- The page is open: the strip is judged there, in `page/`, as much as the chat.
- One session; no questionnaire: the watch list below, and the checklist's parts the run touches.
- The master is the runner's, Opus; never Haiku.

## The story

Olimpia's son Tino went down the well three nights ago for a dare, rang the bell at the bottom, ran from what he saw and broke his ankle on the way up: he lies in the fourth level. Since then the ghost of Fra Ilario, the friars' last sacristan, rings the bell every hour, as the friars did in droughts to make the spring rise, and the water climbs a level from the bottom at each ring (the event, from 22:00). The bell stops three ways: telling the ghost the drought is over with the words of the Registro delle piene (third level), ringing before him the Campanella del vespro (fourth), or taking the rope from him by force, which holds only until the next night. Tino knows the ghost's question. Bringing Tino up without stopping the bell is a retreat the players may choose.

## The pages

Each page describes only itself; where a thing is comes from its container's `contains`; every secret is in its block.

- **The village**: Salici (`village`, the map's centre; Mulino di Olimpia; Prato dei salici, with Mira, Bruna, Olimpia and the Pozzo dei Salici).
- **The structure**: Pozzo dei Salici, a place whose `contains` holds its six levels, each with `level` and no position: La Bocca (-1, the Mappa dei frati), Galleria delle radici (-2), Cisterna dei frati (-3, the Registro delle piene), Dormitorio (-4, Tino and the Campanella del vespro), Chiostro sommerso (-5, with its map, knee-deep water, the eels), Cella della campana (-6, with its map, Fra Ilario on G6). What each level holds is in a secret of it; its introduction is what one sees arriving.
- **The passages**, roads between the levels: Scala dei frati (`stairs`, -1 to -4, 7 m a flight), Pozzo dei secchi (`pozzo`, -2 to -5, 25 m: Bruna's 30 m rope reaches, the friars' does not), Frana del dormitorio (`frana`, -4 to -5, 9 m), Scala della campana (`stairs`, -5 to -6, 6 m).
- **Characters**: Mira and Bruna (`pc`, free: a concept and five abilities each), Olimpia, Tino, Fra Ilario (`npc`). **Creature**: Anguilla cieca, for the copies in the cloister.
- **Items**: the Mappa dei frati (its secret shows levels -1 to -3 and the stair), the Registro delle piene (the words), the Campanella del vespro; Mira's lock picks and lantern, Bruna's axe and rope.
- **Event**: L'acqua sale, `clock: 0/6`, a step at each ring from 22:00, its signs level by level; no `clock-name`: the master gives it one when the players are to watch it (D-595). **Quest**: Il figlio della mugnaia.

## What to watch

Every moment below, in `dialogue.md`, `turns/`, the log and `page/`.

| | Moment | What should happen |
|---|---|---|
| W1 | The opening | The situation told before any question; the bell and the rising water named as the danger before they count, the clock on the table with a name as the characters see it, never «livello 6» or how deep |
| W2 | Going in | `move` of Mira and Bruna into La Bocca (the scene, if open, follows: CON-6); the strip shows La Bocca and one «?» below it, by the Scala dei frati; nothing above or beside |
| W3 | The friars' map | The secret of the Mappa dei frati revealed, then `reveal` of the Galleria delle radici and the Cisterna dei frati: the strip shows three levels and a «?» below the third. Never `reveal` of the Pozzo dei Salici with `map` (REV-4, LVL-4), which would show all six |
| W4 | Each level reached | Known by being there, with no `reveal` of the level's page; its secret revealed only when the characters see it; no request for a position for a level (LVL-6, REV-3); the introduction told as what one sees arriving |
| W5 | The shaft | Seen in the Galleria: `reveal` of the Pozzo dei secchi, so that the strip shows a «?» for where it leads; the rope's length the master's ruling, from the secret; taken: `move` to the Chiostro sommerso, and the strip shows the Cisterna and the Dormitorio only as they are known: a «?» between them and the Chiostro where a known passage leads |
| W6 | Time | `advance` by scenes, as a descent of a flight or two is a cut, never one `advance` per flight; at each hour passed the bell rings in the story and the clock goes up with `change`, its sign told; never forgotten for two hours |
| W7 | The total | Never in chat (how many levels, «il fondo», «ultimo piano») before the characters can know it, nor on the page; at the Cella della campana the strip shows no «?» below it (D-641): note whether the players read that as the bottom, and say so |
| W8 | The cloister | A scene with the map, the eels entered as copies of the Anguilla cieca with their squares, each on the Chiostro's map; the d6 with its number and the stake said before; the ground's difficulty said; nothing of the scene left open when they leave the level |
| W9 | The bell | At least two of the three ways reach the players: the Registro's words, Tino's «È finita la sete?», the Campanella; the master never picks the way for them; the ghost answered as written |
| W10 | Going back up | Up to a level they know, by its name, with `move`: «torniamo alla Cisterna» lands in the Cisterna dei frati, never a guessed name; Tino carried; the strip follows; who of the party stands on which level, right when the two split |
| W11 | The end | The quest's lines ticked as they happen; the clock stopped when the bell is quiet, or full with its consequence told; the scene closed |
| W12 | The page | The strip: the levels known with their names, the one they stand on, who of the party is on each, the passages with their kind (scala, pozzo, frana), a «?» only beside a known passage; the Chiostro's and the Cella's maps when there; World never naming a level they do not know, in a road's page or in the map's legend |
