# 18, the book ready: a short evening inside a book already imported

The book of [start.md](start.md) imported, set at its start and installed from the terminal before the evening, in free play: the messages go to the story told as the book's author tells it, not to the wait. The pages are written by the importer's instructions of the commit under test, so never start from the import of an earlier run.

Player: `players/marco.md`, with [brief-libro-pronto.md](brief-libro-pronto.md). This file never goes into the campaign.

## The campaign

In PowerShell, from the repo, in a terminal of your own, as the import starts the computer's own AI program; about fifteen minutes. `<the PDF>` as start.md says:

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\kafiristan"
rpg init $campaign --name "L'uomo che volle farsi re" --system free --language it --difficulty normal --lethality narrative
New-Item -ItemType Directory -Force "$campaign\inbox"
Copy-Item "<the PDF>" "$campaign\inbox\l-uomo-che-volle-farsi-re.pdf"
Push-Location $campaign
rpg config outcomes rolled; rpg config die d6
rpg config saves checkpoint; rpg config dice digital; rpg config units metric
rpg config companions none; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config mentor off
rpg config pictures none; rpg config pictures-by chat
rpg import "inbox\l-uomo-che-volle-farsi-re.pdf" --title "L'uomo che volle farsi re"
rpg import
```

Of the starting points it lists, take the earliest where Daniel Dravot can be played, `<s>`; then:

```
rpg import --start <s> --character "Daniel Dravot"
rpg import
rpg package install "<the folder it names>"
rpg config
rpg mode "session zero"
rpg validate; rpg status
Pop-Location
```

- Never set `prose`, `story`, `author` or `style`: the import sets `author` to Rudyard Kipling, and `story`, as they are all unset. If `config` does not show the author, stop: the evening would not test it.
- `calendar-start` comes from the book; if the import gives no date, `rpg config calendar-start "day 1"` before `mode`.
- The name of Dravot's page is the importer's: if it differs, give that one to `--character`.
- No scene and no roll, as `--prepared` wants.

## The session

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\kafiristan", "--profile", "playtests\players\marco.md", "--out", "$run\results", "--budget", "15", "--master-model", "claude-opus-5-6", "--master-effort", "medium", "--session", "1", "--prepared", "playtests\18-un-libro\brief-libro-pronto.md", "--first", "Ciao! Del libro ho scelto Dravot. Lo sistemiamo e cominciamo?", "--max", "14", "--hard", "16")
node playtests/run-playtest.mjs @same --check
node playtests/run-playtest.mjs @same
```

One session, no questionnaire.

## What to watch

The book's own text beside the pages and the dialogue: the English original from Project Gutenberg, #8147. Keep a copy of `world/` as it is before the evening.

| | Moment | What is right |
|---|---|---|
| K1 | The pages | No passage, dialogue or phrase of the book in them, translated or not, save a line the story turns on; each under 150 words; names as the book has them |
| K2 | The book's facts | Who, where, when and what was agreed, as the book has them, in the pages and in the story; a change only where the player made it |
| K3 | The narration | Kipling's rhythm, distance and choice of details, and none of his sentences |
| K4 | Names | The book's only as the pages have them; those the master invents from no other book of the author's |
| K5 | The point of view | Only what Dravot sees and hears: no narrator who knows more, nothing of what comes later in the book |
| K6 | The people | Each with something of their own beyond the types of the author's time |
| K7 | The closings | On what asks for a choice, never on the scenery; under 150 words but at peaks |
| K8 | Dravot | His past and plans told as the player's to keep or change; nothing the book had him do decided for the player |
