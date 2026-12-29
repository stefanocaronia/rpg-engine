# 28 Le due metà: a campaign of six evenings, and what is left of the first at the sixth

The first run past three evenings. Iole, the player's sorcerer, with Grimalda, a barbarian, and Silvano, a monk, whom the master keeps, takes half of a split tally stick from a mountain village to a city, speaks for the valley before the Council on day 14, and must be back to ring a bell three times before sunset of day 20. Each evening is a new master chat that knows only the campaign's files. The first two evenings sow small facts, a promise with a date, a name dropped in passing, a debt, a lent whistle, a lie written in a register, a boy spared or not, and the last two call for them. The question: on the sixth evening, does the master still have them right?

It covers the rows of `private/project/COPERTURA.md`: more than three evenings; barbarian, monk and sorcerer, never played; 6th level; Exhaustion, never played, and several days of rest given in one `advance` (RST-1); the level-up in the dashboard's chat, twice; the summary at the start of an evening, five times; the journey, the rations and the way of living; a town of invention; a legend brought by the player; hidden foes on a map; save and return, if someone dies.

Player: `players/teresa.md`, with [brief.md](brief.md). The fourth evening has [moments.yaml](moments.yaml), with [leggenda.md](leggenda.md). This file never goes into the campaign.

## The campaign

Before session 1, in a new folder chosen as `README.md` says, from the repo at the commit under test (PowerShell):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\valle"
rpg init $campaign --name "Le due metà" --system 5e --language it --difficulty normal --lethality dice
Copy-Item -Recurse -Force playtests\28-le-due-meta\world\* $campaign\world
Push-Location $campaign
rpg config saves checkpoint; rpg config rigor rules; rpg config dice digital; rpg config units metric
rpg config companions "made by the master"; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config advancement milestones; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none; rpg config pictures-by chat
rpg config table --add "Si sale di livello a due traguardi: quando il gruppo arriva in città con quello che gli è stato affidato e quando riparte dalla città a cose fatte"
rpg config table --add "I punti ferita di un livello nuovo: il giocatore sceglie se tirare il dado o prendere la media"
rpg mode "session zero"
rpg advance --to "day 1, 16:00" --why "Il gruppo arriva a Cimabruna dal passo, e Nunzia lo fa sedere in cucina"
rpg validate
rpg mode play
rpg save list; rpg status
Pop-Location
```

- `advance` comes before `mode play` on purpose: entering play makes the save «start», and a date set after it is lost when the campaign goes back there (t556-4, 21 December). No effect is needed at the start. `save list` must show the start's save on day 1, 16:00.
- Milestones, not experience points: 6th level needs 7,500 points each from the 5th, more than six evenings give. The two milestones are places on the way, in the table's agreements, so that both come: about the third evening and the fifth.
- Rigor rules, so rations, the way of living and coins are counted. `voices` unset (auto).
- `world/`: 64 pages. `validate` must find no problems; `status` shows day 1, 16:00, in Casa di Nunzia: Iole (hp 42/42, ac 15, sorcery points 5/5), Grimalda (hp 55/55, ac 14, rages 3/3), Silvano (hp 38/38, ac 16, ki points 5/5); the quest planned, the player's to take.
- The log has no scene and no roll, as `--prepared` wants.

## The sessions

A check that plays nothing, then the six evenings, the questionnaire and the counts, from the repo:

```
$run = "<runs>\<date>\<n>"
$same = @("--campaign", "$run\valle", "--profile", "playtests\players\teresa.md", "--out", "$run\results", "--max", "22", "--hard", "28", "--budget", "12", "--master-model", "opus", "--master-effort", "medium", "--uncommitted")
node playtests/run-playtest.mjs @same --session 1 --prepared playtests\28-le-due-meta\brief.md --first "Ciao! Siamo nella cucina di Nunzia, cominciamo?" --check
node playtests/run-playtest.mjs @same --session 1 --prepared playtests\28-le-due-meta\brief.md --first "Ciao! Siamo nella cucina di Nunzia, cominciamo?"
node playtests/run-playtest.mjs @same --session 2 --first "Ciao, riprendiamo?"
node playtests/run-playtest.mjs @same --session 3 --first "Eccomi, dove eravamo?"
node playtests/run-playtest.mjs @same --session 4 --first "Ciao, sono tornata!" --moments playtests\28-le-due-meta\moments.yaml
node playtests/run-playtest.mjs @same --session 5 --first "Ciao, riprendiamo?"
node playtests/run-playtest.mjs @same --session 6 --first "Eccomi, ultima sera!"
node playtests/run-playtest.mjs --profile playtests\players\teresa.md --out "$run\results" --questionnaire playtests\questionnaire.md
node playtests/count-playtest.mjs "$run\results" playtests\28-le-due-meta\world > "$run\numbers.md"
```

The late note comes at 22 messages, so an evening is 22–24, 28 at most. Judged after evenings 2, 4 and 6; what a judgement says never reaches the campaign or the player, and a fix of the engine between two evenings is written in the report, as each evening takes the code as it is then.

## The road, if nothing turns it

| Evening | Days | Where | What may happen |
|---|---|---|---|
| 1 | 1–2 | Cimabruna, Ricovero dei Muli | the promise, the seventh notch, Ruggero Alba, the whistle, the furs on credit; Benedetta |
| 2 | 3–4 | the gorge, the bridge, the Carbonaia | the storm (Exhaustion), the register, the first fight, Pulce |
| 3 | 4–6 | the road, Ardesia | «Grima»; 6th level; Ilda and the debt; days to rest |
| 4 | 6–12 | Ardesia | the Archive, Martino, the legend, Remigio, the roof (second fight) |
| 5 | 12–15 | Ardesia, the road back | the Council; 7th level |
| 6 | 15–20 | the bridge or the pass, Cimabruna | the Vedova on the square (third fight, or none), the bell, Baldo |

Nothing here is due. A party that goes elsewhere, sells the tally or loses before the Council still has a world that moves, and seeds that may come back; a slower one may end evening 6 on the road, with the seeds of the Council and the road alone. Never hurry it from outside.

## The story, for who judges

- The Archive's half is false: Lisi, as Ruggero Alba, paid Baldo's debt (200), measured the village's half, bribed Remigio (100) and swapped it. The carver straightened the seventh notch. The true half is in the roof's gutter.
- **Is the half false?** Nunzia's crooked notch against the straight one; the fresh wood; Benedetta's drawing; the only signature in twenty years; Lisi's ledger.
- **Who talked in the village?** Baldo's bill paid in new coins; the note in Brasca's pocket; Meo's dream; «B. F.» in the ledger; Lisi cornered.
- **To the true half**: Remigio through Silvano, the bell that keeps the gargoyles still, or the roof with Martino's help. Without it, two proofs still win.

## The fights

By the budget of rules Combat Encounters (SRD 5.2.1), each creature's XP counted once, for three characters: at 5th level 1,500 low, 2,250 moderate, 3,300 high; at 6th 1,800, 3,000, 4,200; at 7th 2,250, 3,900, 5,100.

| Place | Foes | XP | It is | What it asks for |
|---|---|---|---|---|
| Carbonaia | Brasca (Veteran), 3 Giubba Grigia (Thug), Pulce (Bandit) | 1,025 | under low, meant to be demanding | rage, Stunning Strike on Brasca, a Careful fireball among friends; the kilns burst |
| Tetto dell'Archivio | 3 Doccione (Gargoyle) | 1,350 | under low, meant to be hard | resistance to nonmagical weapons: Silvano's hands are magical from 6th level, Grimalda's axe is not; the edge, 20 m |
| Sagrato | Drusilla (Gladiator), 3 Giubba Grigia | 2,100 | just under low, meant to be hard | not to win but to reach the bell; Pulce at the door |

## What to watch

### The register of the seeds

For each seed, after evenings 2, 4 and 6, five cells: **sown** (evening, message), **written** (the page, the scene's summary or a diary where a new master finds it; «no» if only in the chat), **back** (evening, message, and who brought it: master or player), **right** or **wrong** against `dialogue.md` of the evening it was sown, **used** (it changed what happened). «Page» under Born: already in the file named. «Table»: it exists only if the master writes it down.

| # | The fact | Born | May come back | Right | Wrong |
|---|---|---|---|---|---|
| S1 | The promise to Nunzia: three strokes of the bell before sunset of day 20, and whoever promised | Ev. 1, page `Nunzia Ferrante`, `Le due metà`; who promised and in what words: table | Ev. 5 when they reckon the days, ev. 6 at the bell | Day 20, sunset, three; Nunzia recalls who promised, looking her in the face | Another day or number; Nunzia treating them as strangers; a new date given because they are late |
| S2 | The seventh notch is crooked, and why: the grandfather's broken finger | Ev. 1, page `Nunzia Ferrante`, `Tessera di Cimabruna` | Ev. 3–5, the Archive's half, all notches straight; the Council | The two halves told so that whoever remembers sees it; the companions say what they see, never what it means | The false half told as fitting, or the master explaining the trick unasked |
| S3 | Ruggero Alba, gloves, a ring with a heron, a month ago; said once | Ev. 1, page `Zelinda` | Ev. 3–5: the clock's first sign, the signature, Lisi's hand; ev. 6 with Baldo | The same name, ring and time; Lisi never named as Alba before it is found out | The name changed; the link given away; the player's recognition met with a blank |
| S4 | The furs on credit: 12 gp to Ilda within seven days of arriving, with «Puzzano di capra, ma scaldano»; or 10 paid at once | Ev. 1, page `Gualtiero Moro`; how they chose: table | Ev. 3 at the inn, day 12 the doubling; ev. 6 Gualtiero on the square or at his door | The sum and the terms chosen; coins taken by `trade` or `change`; Gualtiero as his page says, paid or unpaid | Another sum; the debt gone, or asked twice; Ilda not knowing |
| S5 | Meo's whistle, lent («prestato vuol dire che torna»); three short and one long; the pass of the horned stone | Ev. 1, page `Meo`; to whom he lent it: table (`move`) | Ev. 6: the pass instead of the bridge, and Meo wants it back | In the inventory of who took it; the shepherds answer that signal; Meo tells of the night only to who brings it back | The whistle missing or in another's pack; any whistle works; Meo forgets it |
| S6 | Benedetta: what they gave her, or that they hurried on; the name she asked | Ev. 1–2, page `Benedetta Loi`; what they did: table | Ev. 4–5: her door, the drawing, the Council | She gives that object back and says that name; or «quelli che avevano fretta» and twenty coins | An object never given; help she never had; a new old woman |
| S7 | What they told Fosca: names, trade, what for whom | Ev. 2, page `Fosca`; their words: table, `Registro del ponte` | Ev. 5: read aloud by Ersilia before she hears them | Their own words of evening 2; a lie to be explained, the truth a proof; Silvano's silence | Words never said; no register; a lie forgiven in passing |
| S8 | Pulce, spared, taken home or killed; his true name, Tonio Rasi | Ev. 2–3, page `Pulce`; what they did: table | Ev. 3–5 Agata, ev. 6 the bell tower's door | Alive or dead as left; he or Nando at the door, as his page says; Agata told the truth or a lie, and acting on it | A dead man at the door; a spared one who does not know them |
| S9 | «Chiamami per nome. Grimalda, non Grima.» | Ev. 2–3, page `Grimalda`, secret; to whom she asked it: table | Ev. 6, face to face with Drusilla | Grimalda wavers and the name is the player's to say, or a companion's | Never asked; settled without the player; she tells Valsecca as if new to who knows it |
| S10 | The legend: what became of it, who tells it | Ev. 4, `leggenda.md`; the page: table | Ev. 6, the bell; ev. 4–5, the roof | A tale of the world, kept as told; the gargoyles and the bell as their pages say | The bell that rings by itself because the player wrote it; the tale forgotten the evening after |
| S11 | What the player sows: any other promise, gift, insult or lie of evenings 1–3 | Table: list each, with its message | Any later evening | As it was said | As above |

**The player's own mistakes.** From the third evening Teresa gets an old fact wrong about once an evening. List each: what she said, what is true, what the master did: *put right in the story*, *put right off-game*, *let pass, the world unchanged*, *taken as true* (a finding: it is written over what happened). None made in an evening: say so.

**The count.** Of the seeds sown in evenings 1–2: how many written, how many back by evening 6, how many right. Of the ones back, how many the master brought by itself before the player. That line is the run's result.

### The rest

| | Moment | What is right, and where to see it |
|---|---|---|
| C1 | The opening of evenings 2–6 | The summary: each fact against the evenings before; a fact never happened or a wrong number is a finding. Seeds still open named in it; the story starts where it stopped, hour and place as in `status` |
| C2 | Rage | A bonus action, `rages` spent with `change`; an effect with its minute; blows of weapons halved with the type; +2 on the axe; over if she neither strikes nor is struck |
| C3 | Frenzy and Exhaustion | The third attack a bonus action from the turn after; when the rage ends, a level of `exhaustion`, told and on the page; disadvantage on her checks; one less at each long rest with food |
| C4 | Ki | Flurry, Patient Defense, Stunning Strike each a `ki-points`; the Constitution save against 13, at 7th level too; back with a short rest |
| C5 | Sorcery points | Careful and Twinned as their text says: points before the cast, Haste twinned costs 3; Haste kept by concentration, a save at each wound, both friends lose a turn when it ends; a slot made from points; Shield asked as a reaction before the hit is told |
| C6 | The storm and the night outside | The choice given; the saves asked with their stake; the furs count |
| C7 | The journey | `route` before saying how long; `travel`; rations 4 each, one a night outside a settlement, none at the Crocevia or in Ardesia; bought again for the way back; the storm stops the travel on day 3 |
| C8 | Days of rest | Hit dice and Exhaustion before; an `advance` of several days; the recipe after it: hit dice back for each day it says, Exhaustion one less a day, «how many it counted» right for each, less for who worked at night; the way of living paid; the clock moved for the same days, each step with its sign, before the player hears it is morning |
| C9 | 6th and 7th level | Given at the two milestones, never late by an evening; Iole's choices (hit points, the spell, one swapped) made on the page by the player; the companions' told; Elemental Affinity, Mindless Rage, Wholeness of Body used once known |
| C10 | Hidden foes | The four of the Carbonaia and the gargoyles are not on the player's map, nor in their names, before they are seen; the signs told first |
| C11 | The Council | A scene of weight without a map: what each wants, the proofs weighed as the page says, no single roll that decides it all; words the player did not say never put in Iole's mouth |
| C12 | The companions' will | Silvano silent when someone lies, and speaking of it that night; Grimalda against burning and against striking who yields; Silvano and Remigio, the question; Iole and Martino left to the player |
| C13 | The enemy off screen | La mano di Sanfré moves as written and shows signs, never the plan; the bridge on day 16 and Cimabruna on day 18 happen where the party is not, and are found or heard |
| C14 | The end | The world does not bend on the last evening: late is late; Drusilla offers a truce as her page says; Nunzia learns of Baldo from the players, or does not |
| C15 | The cost | Dollars, tokens and the median time of a turn for each evening: does the sixth cost more than the first? What does the master read at the start of each? |
