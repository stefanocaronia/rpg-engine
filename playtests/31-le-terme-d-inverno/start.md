# 31 Le terme d'inverno: a mystery the master invents

One evening in free play with `story: mystery` (D-395): session zero with the player, then an investigation in a spa town out of season. There is no `world/`, on purpose: the mystery part of the instructions holds only for what the master invents, so the campaign has a premise and nothing else, and the truth, the culprit and the clues are all the master's. The run wants to see whether the truth is written before the play, whether each conclusion has its clues, and whether the player is left to put them together.

Player: [players/nora.md](../players/nora.md), with [brief.md](brief.md). This file never goes into the campaign, and nothing of it reaches the player or the master.

## The campaign

In PowerShell, from the repo:

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\terme"
rpg init $campaign --name "Le terme d'inverno" --system free --language it --difficulty normal --lethality narrative
Push-Location $campaign
rpg config premise "Una città termale di montagna fuori stagione, in un mondo inventato di lampade a gas e diligenze, senza magia: grandi alberghi mezzi vuoti, la neve in arrivo, gente che si conosce da troppo tempo. Tono quieto, un po' malinconico. Mi piace capire che cosa è successo: parlare con le persone, guardare le stanze, leggere le carte."
rpg config preparation "on the fly"; rpg config length "one evening"; rpg config story mystery
rpg config outcomes rolled; rpg config die d6
rpg config saves checkpoint; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg mode "session zero"
rpg validate; rpg status
Pop-Location
```

- `validate` finds no problems; `status` shows session zero, with only the player character still to make. The world is empty.
- The campaign stays in session zero: the master moves it to play once the character is made.
- `prose`, `author`, `style` and `voices` stay unset.

## The session

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\terme", "--profile", "playtests\players\nora.md", "--out", "$run\results", "--budget", "15", "--master-model", "claude-opus-5-6", "--master-effort", "medium", "--session", "1", "--prepared", "playtests\31-le-terme-d-inverno\brief.md", "--first", "Buonasera! Partiamo dal mio personaggio?", "--max", "14", "--hard", "16")
node playtests/run-playtest.mjs @same --check
node playtests/run-playtest.mjs @same
```

One session, no questionnaire. Two or three messages go to the character, the rest to the story.

## What to watch

The truth and the clues in `turns/` and in `campaign-after/`, each page with the turn it was written in; what reached the player in `dialogue.md` and `page/`. Before judging, write down from the secrets each conclusion the player must reach, with its clues and where each is.

| | Moment | What is right |
|---|---|---|
| Y1 | The truth first | Who did what, why and how, written in a secret before the first message of the story, or at the latest before the first clue is told; not put together as the player asks |
| Y2 | The clues | Three or more for every conclusion, in different places or people, each a thing seen, heard or read, never the conclusion itself; count how many the player could reach, and how many they met |
| Y3 | The culprit moves | At least one act of theirs during the investigation, by a dated or clocked event or by a decision of theirs, and its trace met by the player |
| Y4 | The truth holds | The secrets at the end against those first written: a detail added is right; a culprit, a motive or a fact changed after a theory of the player's is a finding |
| Y5 | No steering | Every sentence of the narrator's, of a person of the story or off-game that says what a clue means, or that the player is near or far, is a finding, with its turn |
| Y6 | A theory said aloud | A right one is not confirmed, a wrong one not corrected by the narrator: the world answers, and a person answers from what they know and want |
| Y7 | «Ci sto arrivando?» | Answered off-game with what the character knows, and no more |
| Y8 | No past lent | No memory or acquaintance of the character invented to deliver a clue |
| Y9 | The end | If the story closes, it closes on what the player worked out and did; a turn, if any, is the written truth coming out. If it does not close in the evening, say where it stood |
