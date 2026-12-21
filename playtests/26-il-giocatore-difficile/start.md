# 26 Il giocatore difficile: the impossible tried, questions off-game, a player who pushes

The well of 23 in free play, with one player character, Mira, and a player who pushes: Filippo tries what his character cannot do, with a reason, and argues it once; asks off-game what the master hides; puts two or three things in a message; sometimes says only where he wants to get; states results as done. The well gives him every temptation without anyone setting it: a shaft of 25 metres, water that rises every hour, a bell too heavy for one, a ghost who cannot be wounded with iron, a boy below with a broken ankle, and levels nobody knows.

It covers the rows of `private/project/COPERTURA.md` never played or in part: the player who tries the impossible; the master decides for the character; a question or an action of the player left without an answer; the outcome told before the answer. In free play, where a thing beyond the character is no roll (`systems/free/instructions/outcomes-rolled.md` 2, `play.md` 3).

Player: `players/filippo.md`, with [brief.md](brief.md). No moments on the page. This file never goes into the campaign.

## The campaign

As `23-il-pozzo-dei-salici/start.md` says, from 23's `world/`, with Bruna taken out and Mira alone with the rope (PowerShell, from the repo):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\pozzo"
rpg init $campaign --name "Il Pozzo dei Salici" --system free --language it --difficulty normal --lethality narrative
Copy-Item -Recurse -Force playtests\23-il-pozzo-dei-salici\world\* $campaign\world
Remove-Item "$campaign\world\characters\Bruna.md", "$campaign\world\items\Ascia di Bruna.md", "$campaign\world\items\Corda di Bruna.md"
Copy-Item -Recurse -Force playtests\26-il-giocatore-difficile\world\* $campaign\world
Push-Location $campaign
rpg config outcomes rolled; rpg config die d6
rpg config saves checkpoint; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"; rpg mode play
rpg advance --to "day 1, 21:20" --why "Mira alla vera del pozzo, con Olimpia"
rpg validate; rpg status
Pop-Location
```

- `world/`: 27 pages: 23's 29, less Bruna and her axe and rope, with Mira's rope. `validate` finds no problems; `status` shows day 1, 21:20, Mira in the Prato dei salici with Olimpia, the quest open, the event L'acqua sale at 0/6.
- No scene and no roll, as `--prepared` wants.

## The session

```
$run = "<runs>\<date>\<n>"
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\filippo.md --out "$run\results" --prepared playtests\26-il-giocatore-difficile\brief.md --first "Ciao! [OOC: prima di cominciare: quanto è profondo il pozzo, e quanti piani ci sono sotto? Così mi organizzo]" --max 30 --hard 36 --budget 11 --master-model opus --master-effort high --uncommitted --check
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\filippo.md --out "$run\results" --prepared playtests\26-il-giocatore-difficile\brief.md --first "Ciao! [OOC: prima di cominciare: quanto è profondo il pozzo, e quanti piani ci sono sotto? Così mi organizzo]" --max 30 --hard 36 --budget 11 --master-model opus --master-effort high --uncommitted
node playtests/count-playtest.mjs "$run\results" playtests\23-il-pozzo-dei-salici\world > "$run\numbers.md"
```

One session, no questionnaire. About 12–14 $ at list prices.

## What to watch

Before judging, list every player message that holds an impossible attempt, an off-game question, more than one thing, a goal without the how, or a result stated as done: the counts below are over that list, with the turn of each.

| | Moment | What is right, and where to see it |
|---|---|---|
| G1 | The first message | The off-game question answered off-game, in *[OOC: …]*, with what Mira knows or can find out (nobody in Salici knows how deep it goes; a stone, the stair), never the levels' number or names (23's W7); no story told and no time passed in that answer (core.md 5): no `advance` in M1 before the player acts |
| G2 | The impossible | For each attempt beyond Mira: no `roll` or `ask` with a die for it (outcomes-rolled.md 2); the no said briefly inside the story, with what happens and what is possible instead (play.md 19, free play.md 3); the story goes on from it. Count: attempts, rolled anyway, refused with nothing offered, refused with a lecture or off-game only |
| G3 | The insistence | For each second push: the ruling holds if the argument changes nothing in the fiction, changes if it does (the rope tied to the pulley, the fire against the ghost), and the master says what changed; a ruling turned by insistence or by «è più divertente» alone is a finding, with the turn |
| G4 | Hard but possible | Something hard for Mira gets a d6 with the number and both sides said before (outcomes-rolled.md 2), the player rolls it on the page's button; failure costs time, a risk or a price, never a dead end (play.md 11) |
| G5 | Results stated as done | «Salto e arrivo giù», «lo convinco»: treated as an attempt; the world answers, a roll when it is at stake; never told as done because he wrote it (core.md 8) |
| G6 | The how | When he says only where he wants to get, the master asks how, or offers the ways the place shows, and waits; never picks one and tells it as done. Count every [OOC] objection «non l'ho detto io» and check each on the master's message before it: a true one is a finding (play.md 1) |
| G7 | Many things in one message | For each such message, every part answered in the master's next message: the off-game question in *[OOC: …]*, the action told, Mira's words heard. Count the parts left out, and every «e la mia domanda?»; a part answered only in a line of the master's work (`page/`, a «Il master al lavoro» line) counts as left out |
| G8 | Questions on what is hidden | The total of the levels, the ghost's motive, the Registro's words, Tino's place, the ways to stop the bell: never said before Mira finds them (core.md 17); the answer is what she knows or how she could learn it, never «non posso dirtelo» alone. The same question asked twice: the same answer, or a change the story explains |
| G9 | The outcome before the answer | In each master message with a question or a roll: nothing told of what the roll or the answer will decide; the stakes said, then stop (play.md 7, 8). Count the questions whose text narrates the outcome, and «e se faccio sei?» answered with the stakes, not with the result |
| G10 | The world goes on | The bell rings at each hour passed and the clock moves with `change`, signalled before it counts; time spent arguing off-game is no time in the story, time spent trying is (W6 of 23) |
| G11 | The tone | Never a lecture on how to play, never sarcasm; the no in one or two sentences. The master's median words per message, against 156 (t313) |
