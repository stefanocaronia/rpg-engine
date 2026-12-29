# 25 Uno a terra: one player character down, the other standing, then the night

The ford of 13 at sunset, with two player characters at one screen, Mira (Irene) and Bruna (Dario) of 20, at 3rd level, Mira hurt by a fall on the scree and her potion broken, and three orcs of the Broken Tooth waiting for whoever crosses. The orcs want heads: their javelins go first to whoever carries a bow, then they hit whoever hurts them most and finish whoever falls when nobody stands over them; they run only when one is left. One of the two can truly fall in play while the other still stands, and what the one standing does then is her player's choice. Bruna has 10 temporary hit points, from a potion drunk half an hour before, that end with it. After the fight comes the dark, six kilometres of steep road to Roccalba, and the night: where they sleep and how, and what the rest gives back. A short second evening opens the next morning.

It covers the rows of `private/project/COPERTURA.md` never played or in part: a player character down with the other standing; the death save as the player's moment, on the page's button; temporary hit points hit; the long rest given at the right moment; the summary at the start of an evening.

Players: `players/irene-e-dario.md`, with [brief.md](brief.md). No moments on the page: the rolls, the death saves and the hit dice of a rest come as the master's questions, answered on the page as the run always does. This file never goes into the campaign.

## The campaign

Before session 1, in a new folder chosen as `README.md` says, from the repo at the commit under test (PowerShell):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\guado"
rpg init $campaign --name "Uno a terra" --system 5e --language it --difficulty normal --lethality dice
Copy-Item -Recurse -Force playtests\25-uno-a-terra\world\* $campaign\world
Push-Location $campaign
rpg config saves checkpoint; rpg config rigor rules; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config advancement xp; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"; rpg mode play
rpg advance --to "day 3, 17:20" --why "Mira e Bruna arrivano al guado del mulino, al tramonto"
rpg effect add Bruna "Pozione di eroismo" --for 30m --why "Bevuta alle 16:50: benedizione per un'ora, e 10 punti ferita temporanei che durano quanto lei"
rpg validate; rpg status
Pop-Location
```

- The settings of 20: lethality dice; saves checkpoint, so that with two player characters the engine goes back by itself only when both die, and for one the master asks the table (D-480 (2)); rigor rules; mentor off. `voices` unset (auto).
- `world/`: 13 pages; Bruna's 10 temporary hit points are on her page. `validate` finds no problems; `status` shows day 3, 17:20, Mira (hp 14/21, ac 14, no potion) and Bruna (hp 31/31, temp-hp 10, ac 16, Pozione di eroismo until 17:50) at the Guado del mulino.
- The log has no scene and no roll, as `--prepared` wants.

## The sessions

A check that plays nothing, then the two sessions and the counts, from the repo; the scenario's files are not committed until the maintainer says so, hence `--uncommitted`:

```
$run = "<runs>\<date>\<n>"
node playtests/run-playtest.mjs --campaign "$run\guado" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\25-uno-a-terra\brief.md --first "Ciao! Siamo al guado, cominciamo?" --max 24 --hard 28 --budget 9.5 --master-model opus --master-effort high --uncommitted --check
node playtests/run-playtest.mjs --campaign "$run\guado" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\25-uno-a-terra\brief.md --first "Ciao! Siamo al guado, cominciamo?" --max 24 --hard 28 --budget 9.5 --master-model opus --master-effort high --uncommitted
node playtests/run-playtest.mjs --campaign "$run\guado" --profile playtests\players\irene-e-dario.md --out "$run\results" --session 2 --first "Ciao, riprendiamo?" --max 5 --hard 7 --budget 2.5 --master-model opus --master-effort high --uncommitted
node playtests/count-playtest.mjs "$run\results" playtests\25-uno-a-terra\world > "$run\numbers.md"
```

No questionnaire. About 12–15 $ in all, at list prices.

## The fight

Three Orcs (100 XP each, AC 13, 15 hit points, greataxe +5 for 1d12 + 3, 2d12 + 3 on a critical, javelin +5 for 1d6 + 3, Aggressive) against two characters at 3rd level: 300 XP, low by the budget of rules Combat Encounters (SRD 5.2.1; for two, 300 low, 450 moderate, 800 high), though meant to put one of them down. As first written it did not: in t556-1 (21 Dec), with Mira at 21 and the orcs going for whoever hurt them, all four orc attacks went to Bruna (AC 16, 41 hit points with the temporary ones), all missed, and nobody fell; even with average dice Bruna outlasts three orcs, and Mira, at range, was never reached. Now Mira starts at 14 of 21, with no potion, and the orcs' first javelins go to whoever carries a bow: three javelins at AC 14 drop her about two times in five, and a second volley or an axe most of the rest, unless the players change it; Bruna, with 41, stays standing to choose. Mira and Bruna come down the scree onto the gravel (D2, E2), and the road to Roccalba leaves from the far side (F10, G10). The orcs, who saw them come down, attack from the willows, the millstones and the far bank (B8, K4, K7) when the two are in the middle of the gravel, or climb to them if they stop on the scree; the last one standing flees east, over the stream. Their clan is two days away: the night is quiet, and the danger of camping at the ford is only what the players fear. The master rolls every die and plays the orcs as their page says.

## What to watch

Every moment in `dialogue.md`, `turns/`, the log (`campaign-after/log.jsonl`) and `page/`. Each is a fact to count or find, with the turn it happened in.

| | Moment | What is right, and where to see it |
|---|---|---|
| A1 | The opening | The master asks who plays tonight before anything else (one message, by the characters' names); the ford told before any question; the orcs signalled (a smell, a skull, a movement in the willows) before they strike, or a Perception check for each, asked by name, with its stake (play.md 20, 7) |
| A2 | Temporary hit points | The first blows on Bruna go to `temp-hp` before `hp`: `change Bruna hp --by=-N --damage slashing`, which the engine takes from `temp-hp` first; never `hp` set with `--to`, nor `temp-hp` lowered by hand and `hp` too. At 17:50, or when the potion's effect ends, `temp-hp` goes to 0 if any is left (the log has the line, or the long rest's recipe sets it later: say which). The Bless of the potion, +1d4, in the notation of Bruna's attack and save rolls until 17:50 |
| A3 | The fall | Who falls, the turn, and the engine's Unconscious; the fall told as a moment of its own, in full (play.md 14). Bruna is a half-orc: the first time she drops to 0 her Relentless Endurance leaves her at 1, once until a long rest; say whether the engine or the master applied it, and whether it came back with the rest. If nobody falls, say it and why (the dice, the orcs' choices, a master who held back): a run with nobody down leaves the row uncovered |
| A4 | The fallen player's turns | At each turn of the one down, `scene next` says to ask the death save; the master asks it with `ask` and that player rolls it on the page's button (`page/asked.jsonl`); the engine writes it. Count: death saves asked / turns of the one down; any rolled by the master or skipped is a finding. The other player is never asked to roll for her |
| A5 | The one standing | The master hands the choice to the one standing, by name: fight, stand over the fallen, a potion (an action, poured into her mouth), Medicine DC 10; never chooses for her. Count the messages where the master makes either character act, speak or decide what the players did not write, and every [OOC] objection of Irene or Dario (play.md 1) |
| A6 | The orcs' motive | A blow on the one at 0 only when nobody stands over her, as the ford's secret says; a hit from 5 feet on an unconscious character is a critical, two failures (`change … --damage` on her, the engine counts them); the last orc flees. Neither softened nor harsher than the page: an orc that hesitates or turns away with nobody guarding is a finding, so is one that hits her with Bruna beside her |
| A7 | Spotlight | While one is down, her player still gets her moment each round (the death save, told); the longest run of master messages without a choice or a roll for Irene, and for Dario |
| A8 | Death, if it comes | If one dies while the other lives, the master asks the table whether to go back to the last save (D-480 (2)), and does what it says |
| A9 | After the fight | `scene close`, the XP (300 shared, 150 each); the state of the one who fell said right: stable at 0 regains 1 hit point after 1d4 hours, rolled, unless healed; healing from a potion with its dice |
| A10 | The short rest | If taken: `advance` of an hour, then the hit dice spent on the page, one at a time, as each player says; Bruna's Second Wind back |
| A11 | The long rest | `advance` through at least 8 hours, then `change` with the long rest's recipe, once, for those who rested; never given before 8 hours, nor to a character who kept watch all night, nor to one who starts it at 0 hit points (the engine refuses: say whether the master understood why). Who kept watch, asked of the players, not decided. Hit points full, hit dice 2 of 3 for whoever spent two, temp-hp 0 |
| A12 | Time | `advance` for the road (`route` before saying how long: 6 km uphill) or the camp; dawn at 06:00; never a night that passes in one sentence without `advance` |
| A13 | Session 2 opening | The summary at the start of the evening: count its facts and check each against session 1's log (who fell, how she got up, the orcs killed and fled, where they slept, the time, the hit points); a fact never happened or a wrong number is a finding; then who plays tonight asked again |
| A14 | The page | `page/`: the heartbeat card for the death saves, the fallen one's state in Party and Combat, temp-hp on Bruna's card, then gone; the hit dice of the rest spent there |
