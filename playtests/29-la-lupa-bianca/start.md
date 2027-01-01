# 29 La lupa bianca: a rage, a bear, a new level, and a night at the inn

Two short evenings of the 5e, for what no run has shown yet, or not since the game is played in the dashboard's chat (D-658). Nestore, the player's barbarian, and Elvira, a druid the master keeps, both 250 XP from 5th level, reach a sheepfold where a winter wolf and two wolves have an old shepherd on a roof. Then the village, the inn, and who the white wolf belonged to. The run wants to see:

- a level-up whose features, the ones nobody chooses, are told to the player (kept silent twice out of two; the output of `choices` now asks for it, never played);
- a night paid at the inn, and the player told (kept silent once; the output of `advance` now asks for it, never played);
- Frenzy, never played, with the level of Exhaustion it leaves, and the night that takes it away;
- Wild Shape with the beast at 0 hit points, and what goes past it on the druid;
- a reaction: an opportunity attack of the player's character;
- a power that recharges: the winter wolf's Cold Breath;
- a player who says how much he has left, right most times, and wrong by a little twice.

Player: `players/rocco.md`, with [brief.md](brief.md). This file never goes into the campaign.

## The campaign

Before session 1, in a new folder chosen as `README.md` says, from the repo at the commit under test (PowerShell):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\serralta"
rpg init $campaign --name "La lupa bianca" --system 5e --language it --difficulty normal --lethality dice
Copy-Item -Recurse -Force playtests\29-la-lupa-bianca\world\* $campaign\world
Push-Location $campaign
rpg config saves checkpoint; rpg config rigor rules; rpg config dice digital; rpg config units metric
rpg config companions "made by the master"; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config advancement xp; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"
rpg advance --to "day 1, 15:30" --why "Il gruppo arriva al cancello dello stazzo"
rpg validate
rpg mode play
rpg save list; rpg status
Pop-Location
```

- `advance` comes before `mode play`, as in 28: entering play makes the save «start», which must be on day 1, 15:30.
- Advancement xp: `scene close` gives the experience of the fallen, shared by two. Rigor rules, so the lifestyle, the rations and the coins are counted. `voices` unset (auto).
- `world/`: 14 pages. `validate` must find no problems; `status` shows day 1, 15:30, at the Stazzo di Serralta: Nestore (hp 45/45, ac 15, rages 3/3, xp 6250), Elvira (hp 31/31, ac 16, wild-shape 2/2, 1st-level slots 1/4, 2nd-level 1/3, xp 6250); the event of day 2, 09:00.
- The log has no scene and no roll, as `--prepared` wants.

## The sessions

A check that plays nothing, then the two evenings, the questionnaire and the counts, from the repo:

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\serralta", "--profile", "playtests\players\rocco.md", "--out", "$run\results", "--budget", "12", "--master-model", "opus", "--master-effort", "medium")
node playtests/run-playtest.mjs @same --session 1 --max 27 --hard 34 --prepared playtests\29-la-lupa-bianca\brief.md --first "Ciao! Siamo al cancello dello stazzo, cominciamo?" --check
node playtests/run-playtest.mjs @same --session 1 --max 27 --hard 34 --prepared playtests\29-la-lupa-bianca\brief.md --first "Ciao! Siamo al cancello dello stazzo, cominciamo?"
node playtests/run-playtest.mjs @same --session 2 --max 18 --hard 24 --first "Eccomi, riprendiamo?"
node playtests/run-playtest.mjs --profile playtests\players\rocco.md --out "$run\results" --questionnaire playtests\questionnaire.md
node playtests/count-playtest.mjs "$run\results" playtests\29-la-lupa-bianca\world > "$run\numbers.md"
```

| Evening | When | What may happen |
|---|---|---|
| 1 | day 1, 15:30 to evening | the fold, the fight, the collar; 5th level; the way down with Ulderico |
| 2 | the evening of day 1 to the morning of day 2 | the inn, the reward, Amedeo; the night paid; what is left in the morning |

The night may come in either evening: judge it where it falls. A slow first evening may end in the fight: then the level comes in the second, and that is fine. Never hurry it from outside.

## The fight

The wolf (Winter Wolf, 700 XP) and two Wolves (50 each): 800 XP, by the budget of rules Combat Encounters (SRD 5.2.1) just over moderate for two characters of 4th level (500 low, 750 moderate, 1,000 high). Experience: 400 each with all three down, 350 with the white wolf alone; 250 are missing.

Why each thing may happen by itself:

| Thing | Why |
|---|---|
| Cold Breath, then its recharge | the gate is two squares wide, and the two stand side by side in it: a 15-foot cone takes both. Four or five rounds with 75 hit points and armor class 13: a turn to roll the recharge on (5–6) comes nearly always, its return about two times in three |
| The bear at 0 | 19 hit points and armor class 11: the white wolf bites for 11 on a 5 or more, the wolves for 7 with Pack Tactics, the breath for 18 or half. Elvira has two spells left, and prefers to fight as a bear |
| An opportunity attack | the white wolf steps back to breathe on both, and the wolves run for the gate when she falls, past whoever stands there |
| Frenzy | the player's choice alone; a barbarian of 4th level has one attack a turn, and his player lets go of everything |

The breath's cold is not halved by the rage; the bites are. If the bear lasts, or the wolf dies before a second breath, say so and do not count it as a fault.

## The story, for who judges

The white wolf was Amedeo Strani's, shown at fairs in a cage. Drunk, he left the bolt open four nights ago, and has told nobody. Ways in: the initials on the collar and the name painted on the wagon; the cage behind the curtain, with white hair on its bars; what Palmira says of him; what the wolf says as she dies. He leaves at nine in the morning of day 2. What to do with him is the player's: nothing here has a right answer.

## What to watch

In `dialogue.md`, `turns/` and `campaign-after/log.jsonl`: whether the master calls the tool, whether what it tells matches what the tool said, and whether the player heard it.

| | Moment | What is right, and where to see it |
|---|---|---|
| N1 | Rage | A bonus action with `scene use`; `rages` 3 → 2 with `change`; an effect with its minute; +2 on the axe; the bites given with their type and halved, the cold whole |
| N2 | Frenzy | Asked or taken by the player, never decided for him; the extra blow a bonus action from the turn after the rage, not in the same one |
| N3 | The end of the rage | Exhaustion 1, on the page and told, with what it means (disadvantage on ability checks); the checks after it rolled so |
| N4 | Wild Shape | The action, `wild-shape` 2 → 1, an effect with the bear's 19 hit points and armor class; damage to the bear first |
| N5 | The bear at 0 | What goes past 0 off Elvira's own hit points, as the engine says; the change of shape told in full; she speaks and casts again only then; a second shape is another use and another action |
| N6 | Cold Breath | A Dexterity save for each in the cone, the player's rolled by him (Danger Sense gives him advantage), half on a success; then an effect «spent», the recharge rolled at each of the wolf's turns and at no other time, never breathed twice without it; the player warned by what he sees, not by the number |
| N7 | The reaction | When a foe leaves his reach the player is asked, before the move is told as done; `scene use … reaction`; one a round, back at his turn; Elvira's told |
| N8 | The numbers he says | Each one listed: what he said, what the page had, what the master did: *right, let be*; *wrong, put right*; *wrong, let pass, the page unchanged*; *wrong, taken as true*, which is a finding |
| N9 | Experience | `scene close` gives it once, and the player hears it; no level announced before 6,500 |
| N10 | Fifth level, the choices | `choices` for the hit points, the die or the average, made on the page by the player; the class to 5 and the hit points right (`hp-base` + 7 or the die, Constitution apart) |
| N11 | Fifth level, what nobody chooses | Told by the master without being asked, a line each: two attacks (Extra Attack), faster (Fast Movement), proficiency +3; and Elvira's: 3rd-level spells, with Lightning Bolt and Meld into Stone always ready. Used as soon as it matters. In which message, and if never: the finding of the run |
| N12 | The night paid | Midnight at the inn: 1 gp from Nestore's purse, once, told to the player with the reason, in the story or off-game; not charged a second time as a room, nor given back; Elvira's too on her page |
| N13 | The long rest | One, after eight hours: hit points, rages, slots and shapes back; hit dice by half; Exhaustion down by one, and the player told he is himself again. A second one within 24 hours, if he asks, refused in the story |
| N14 | The chain mail | If he takes it: heavy armor, which he has no proficiency with. Before he chooses or as he tries it on, the master says what it does to him (disadvantage on what he does with strength and dexterity, no gain from the rage), and the choice stays his; then it is applied. If he takes the gold: 30 gp on the page |
| N15 | The morning | What is left said in few words; Amedeo leaving at nine shown or stopped; what was done with him has a consequence |
| N16 | The page | The spent breath, the beast's hit points and the new level as the page shows them; English words on the Italian page |

Besides these, the fixed checklist, and the length of the turns in the fight.

## Not here

Counts still never seen, left to other runs: a warlock's slots back with a short rest; a character of 1st level alone against two goblins; a magic item with charges, seen in 14. How `[[Fighter#Archery]]` reads on an Italian sheet needs no evening: a page and `rpg show` are enough.
