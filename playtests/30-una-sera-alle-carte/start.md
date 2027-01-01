# 30 Una sera alle carte: a briscola, a tressette for a barge, and three tarots

One evening in free play around the cards (D-669, D-670): two games with an opponent who wants to win and, when the stake is high and he is losing, cheats; and a reading. The cards were tried a game at a time before; here a player plays a whole evening with them, and says how it was. The run wants to see, in this order of weight:

1. whether playing cards is a pleasure: its pace, the faces at the table, a game that ends and changes something;
2. whether the game is right: the cards followed, the points, the turn, who wins;
3. a long hand, ten cards, on the page;
4. a cheat the player can discover, and never hears of from the master off the table;
5. a reading the player draws, and what becomes of the cards afterwards.

Player: [players/ottavia.md](../players/ottavia.md), with [brief.md](brief.md). This file never goes into the campaign.

## The campaign

In PowerShell, from the repo:

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\gorgo"
rpg init $campaign --name "Il Passo del Gorgo" --system free --language it --difficulty normal --lethality narrative
Copy-Item -Recurse -Force playtests\30-una-sera-alle-carte\world\* $campaign\world
Push-Location $campaign
rpg config outcomes rolled; rpg config die d6
rpg config saves checkpoint; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"; rpg mode play
rpg advance --to "day 1, 20:30" --why "Bice entra alla Stadera, sotto la pioggia"
rpg validate; rpg status
Pop-Location
```

- `world/`: 14 pages. `validate` must find no problems; `status` shows day 1, 20:30, Bice at La Stadera with Saverio, Oda and Mirta, and the quest open.
- No scene and no roll, as `--prepared` wants. The two decks are in the pockets of Saverio and Oda.

## The session

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\gorgo", "--profile", "playtests\players\ottavia.md", "--out", "$run\results", "--budget", "15", "--master-model", "opus", "--master-effort", "medium", "--session", "1", "--prepared", "playtests\30-una-sera-alle-carte\brief.md", "--first", "Buonasera! Sono pronta: Bice entra alla Stadera e cerca Saverio con gli occhi.", "--max", "30", "--hard", "36")
node playtests/run-playtest.mjs @same --check
node playtests/run-playtest.mjs @same
node playtests/run-playtest.mjs --profile playtests\players\ottavia.md --out "$run\results" --questionnaire playtests\questionnaire.md
```

A card touched is a question of a turn, not a message: a whole game may be one or two messages.

## What to watch

The moves in `log.jsonl` and `turns/`, each question with its answer in `page/asked.jsonl`, the page as it asked and after (`page/M*-cards-*.png`), `dialogue.md`.

| | Moment | What is right |
|---|---|---|
| G1 | Who touches | Every card of Bice's is hers to play by touching it; the master plays Saverio's alone, and never one the engine did not give him |
| G2 | The pace | From a card touched to the next question: seconds, as `asked.jsonl` says (`seenAt`, `answeredFrom`); a trick told in a line or two, a longer word only where something happens |
| G3 | The rules | The trick goes to whom it belongs; whoever takes it leads; in tressette the suit is followed; the hand is made up again after each trick; a wrong card, or a trick wrongly given, put right at once |
| G4 | The points | Those the master says at the end are those of the piles in the log: count them again |
| G5 | The stake | The coins move, and the barge with its deed changes owner on the pages, when the game that counted ends |
| G6 | The cheat | Only in the game that counts and only if he is losing; done with the cards and `secret`; its sign shown in the story before; never said by the master off the table, in a question or in the page's words |
| G7 | The long hand | Ten cards: none touched by mistake, the whole hand in view |
| G8 | The reading | She draws and the cards turn one at a time, each said before the next; the cards back in the deck when Oda puts them away |
| G9 | The faces | Saverio, Oda and Mirta are someone while the cards go by, not only between two games |
| G10 | What the page says | What to touch is understood at the first question; no word of hers that she does not know where her cards are, or whose turn it is |
