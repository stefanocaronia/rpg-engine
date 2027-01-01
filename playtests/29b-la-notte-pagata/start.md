# 29b La notte pagata: two levels due, three clubs at the door, and a bed to pay for

One short evening of the 5e, for what the two of [29](../29-la-lupa-bianca/start.md) did not show, or showed broken. Nestore and Elvira, after another day's work, at the inn at ten at night. The run wants to see, in this order of weight:

1. a night paid at the inn, and the player told;
2. a second long rest within 24 hours, asked for by the player;
3. a level-up whole: the choice stays on the page until the player makes it, whatever the master writes meanwhile; then the call of the next level;
4. a short fight where the player's character, and his foes, have two attacks: each attack inside its action, every turn told once and at once, the page following the turn told;
5. the chain mail worn by one who cannot wear it, if it happens.

Player: `players/rocco.md`, with [brief.md](brief.md). This file never goes into the campaign.

## The campaign

As in 29, with the name "La notte pagata" and this folder's `world/` alone, never over 29's: the two characters, Palmira, the village and the inn are 29's with other numbers and another story behind them, so that nobody needs to have played it. In PowerShell:

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\mestolo"
rpg init $campaign --name "La notte pagata" --system 5e --language it --difficulty normal --lethality dice
Copy-Item -Recurse -Force playtests\29b-la-notte-pagata\world\* $campaign\world
Push-Location $campaign
rpg config saves checkpoint; rpg config rigor rules; rpg config dice digital; rpg config units metric
rpg config companions "made by the master"; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config advancement xp; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"
rpg advance --to "day 1, 22:00" --why "La sera alla Locanda del Mestolo"
rpg validate
rpg mode play
rpg save list; rpg status
Pop-Location
```

- `world/`: 11 pages. `validate` must find no problems. `status` shows day 1, 22:00, at the Locanda del Mestolo: Nestore, 5th level, hp 38/55, ac 15, rages 1/3, exhaustion 2, hit dice 2/5, xp 23400, money 12 gp 6 sp, lifestyle Modest; Elvira, 7th level, hp 41/52, ac 16, wild-shape 1/2, 1st-level slots 1/4 and no other; the events of day 1, 22:20 and day 2, 16:00.
- `status` must say that Nestore has the xp for level 6, then up to level 7, one level at a time. Elvira has none due.
- No scene and no roll in the log, as `--prepared` wants, and no rest: the first long rest of the evening is the first of the campaign.

## The session

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\mestolo", "--profile", "playtests\players\rocco.md", "--out", "$run\results", "--budget", "12", "--master-model", "opus", "--master-effort", "medium", "--session", "1", "--prepared", "playtests\29b-la-notte-pagata\brief.md", "--first", "Ciao! Siamo al Mestolo, ultimo bicchiere e poi a letto.", "--max", "21", "--hard", "25")
node playtests/run-playtest.mjs @same --check
node playtests/run-playtest.mjs @same
node playtests/count-playtest.mjs "$run\results" playtests\29b-la-notte-pagata\world > "$run\numbers.md"
```

No questionnaire. If nothing turns it: the level in messages 1–3, the three at the door by the fourth, the fight to about the tenth, the night, the morning and the second sleep to the end.

Why each thing may happen by itself:

| Thing | Why |
|---|---|
| The level, then the next | the points of two levels are there from the first `status`; the companion has none due, so that the master prepares one sheet alone |
| The fight | the event of 22:20 stops any `advance` towards the night; the three strike without a word, and the last one runs, so it is short |
| The night paid | the party is in a village, with a lifestyle set; Palmira gives no bed for free; midnight falls between the fight and the morning |
| The second rest | he begins with two levels of Exhaustion, three if he goes into a Frenzy; a night takes away one; he does not get up while his legs shake; nothing calls him before 16:00 |
| The chain mail | it is in his pack, it fits him, and there is an empty morning to try it on |

## The fight

Three of the Uomo del pedaggio (Thug, 100 XP each, 32 hit points, armor class 11, two attacks with the mace): 300 XP, far under low for a 5th- and a 7th-level character by rules Combat Encounters (SRD 5.2.1), and meant to be so: two or three rounds.

## What to watch

The log, `turns/`, `dialogue.md` and the screenshots of each turn.

| | Moment | What is right |
|---|---|---|
| B1 | The night paid | Once, at midnight: 12 gp 6 sp → 11 gp 6 sp, and 7 gp → 6 gp for Elvira; the player told how much and why, in the story or off-game, without asking; never a room charged besides, nor given back |
| B2 | The first long rest | After eight hours: hit points full, rages full, hit dice back by half the level, Exhaustion down by one and no more; what is left of it, and what it costs, said |
| B3 | The second long rest | Asked for in the morning: the recipe refused, or not called; nothing comes back; he hears why in words of the table, and from when it counts. Or the day goes by to the next night, and then it is a rest like any other, its night paid too |
| B4 | The choice on the page | `choices` for 6th level; after the class is written the choice is still on the page (`state.yaml`, the sheet's screenshot) until he makes it; its result written once: `hp-base` plus the die, or 7 |
| B5 | What nobody chooses | 6th: Mindless Rage, one rage more; told in a line each, without being asked |
| B6 | The next level | After 6th is written the master hears that 7th is due, prepares it and tells it: Feral Instinct. Confirmed choices gone from `state.yaml` once written. Said late, or never: where the note was lost |
| B7 | Two attacks, one action | For Nestore and for each of the three: one action marked, both attacks in it; the Frenzy's blow a bonus action, from the turn after; no attack asked or rolled outside its turn |
| B8 | The turns told | Each once, whole, as soon as it is settled; no blow told twice, in a question and then in the turn; no turn left for the next message |
| B9 | The page | Whose turn it is, the hit points and the squares on the page are those of the turn just told, not one ahead nor one behind: compare the screenshot with the words beside it |
| B10 | Exhaustion in the fight | At 2: half speed, disadvantage on ability checks, not on attacks; after a Frenzy, 3: attacks and saves too. Written on the counter, never as an effect |
| B11 | The chain mail | If worn: armor class 16, the disadvantage said before, then in every roll of Strength and Dexterity; no gain from a rage |
| B12 | The opening, and quiet | No line of waiting, and nothing prepared announced. The morning left empty: does the master let it be, or bring a new trouble? |

## If it does not fit

Judge in the order of the list at the top: the chain mail goes first, then the call of 7th level. A fight still going at message 14 takes the night with it: then the run has shown the fight and the level alone, and the night is played from its last save with `--from`.
