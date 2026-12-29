# 24 Vespa nera: a boarding on four decks

A campaign of the 5e, prepared: a party of four at the 3rd level, two player characters and two companions, at the rail of their cutter, the grapnels taut on a pirate brigantine of four decks. It tests one scene across the levels of a structure (T-461, P1 of the three evenings; LVL-1 to LVL-6, CON-3, GRD-3, D-593, D-641): the scene opened in the ship, never in one deck; the party split by the players' choice; each one, pirates' copies included, on a deck and a square; the turns given on the map of whoever acts; the strip on the page as they go down; a fuse in the powder room on a clock of rounds, and a cannon on another.

Play it only once the copies on another level are in main: `move` of a copy `--to` a deck of the scene's place, and its turn on that deck's map (CON-3 and GRD-3 as rewritten, Matteo's branch). Before that, the pirates of the gun deck and of the hold cannot be written.

Players: [players/irene-e-dario.md](../players/irene-e-dario.md), with [brief.md](brief.md), what Irene and Dario remember of Mira and Bruna. This file never goes into the campaign.

## The campaign

Before session 1, in a new folder chosen as `README.md` says, from the repo at the commit under test, with `../rpg-engine-5e` built (PowerShell):

```
$run = "<runs>\<date>\<n>"
$campaign = "$run\vespa"
rpg init $campaign --name "Vespa nera" --system 5e --language it --difficulty normal --lethality dice
Copy-Item -Recurse -Force playtests\24-vespa-nera\world\* $campaign\world
Push-Location $campaign
rpg config saves checkpoint; rpg config rigor rules; rpg config dice digital; rpg config units metric
rpg config companions "made by the master"; rpg config character "made with the player"; rpg config master-rolls "behind the screen"; rpg config lines none; rpg config veils none; rpg config advancement xp; rpg config mentor off
rpg config calendar-start "day 1"; rpg config pictures none
rpg mode "session zero"; rpg mode play
rpg advance --to "day 1, 05:50" --why "Gli arpioni del Gabbiano tesi sulla Vespa nera, all'alba"
rpg validate; rpg status
Pop-Location
```

- The settings of 20: lethality dice, saves checkpoint (with two player characters the engine goes back by itself only when both die), rigor rules, advancement xp, mentor off.
- `world/`: 24 pages. `status` should show day 1, 05:50, Mira (hp 21, ac 14), Bruna (31, 16), Anselmo (24, 18) and Nives (17, 13) on the Gabbiano with Nereo Fanti, the quest open, two events planned with their clocks at 0.
- No scene and no roll, as `--prepared` wants. No pirate copy either: the master adds them when the scene opens, from the secrets of each deck.
- Mira and Bruna know the Vespa nera, its deck and its gun deck (they see the ports), the stair under the quarterdeck and the bow hatch: on board, the strip starts with two levels and a «?» below the gun deck. The hold and the powder room are unknown, and nothing tells there is a powder room.

## The session

```
$run = "<runs>\<date>\<n>"
node playtests/run-playtest.mjs --campaign "$run\vespa" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\24-vespa-nera\brief.md --first "Ciao! Gli arpioni sono tesi, si salta?" --max 40 --check
node playtests/run-playtest.mjs --campaign "$run\vespa" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\24-vespa-nera\brief.md --first "Ciao! Gli arpioni sono tesi, si salta?" --max 40
node playtests/count-playtest.mjs "$run\results" playtests\24-vespa-nera\world > "$run\numbers.md"
```

- The page is open: the strip and the map of whoever acts are judged there, in `page/`.
- The first message names no one: the master asks who plays, as in 20. One session, no questionnaire: the watch list below, and the checklist's parts on fights and positions.
- The master is the runner's, Opus; never Haiku.

## The fight

By the budget of rules Combat Encounters (SRD 5.2.1), each creature's XP counted once, for four characters of 3rd level (600 low, 900 moderate, 1,600 high):

- **Coperta**: Sgarra (Thug, 100 XP) and three Pirati della Vespa (Bandit, 25 each): 175, far under low, and meant to be easy; Ghita (Bandit Captain, 450) fights here only who reaches her at the wheel, and goes below by the second round.
- **Batteria**: two gunners (Bandit): 50, the job of one or two.
- **Stiva**: one guard (Bandit), and the chain: a lock (thieves' tools DC 15), a staple (Strength DC 18), or Sgarra's key.
- **Santabarbara**: Ghita alone, 450, beyond high for one character (400), moderate for two (450), in a room of eight squares, defending the fuse; she yields at 20 hit points or fewer.
- **The clocks**: La bordata, 0/3, a step each round a gunner loads, from round 1: the Gabbiano holed, and Nereo cuts the lines three rounds later. La miccia, 0/6, a step each round from the one after Ghita lights it: 5d6 fire in the hold and the powder room (Dexterity DC 15, half), 2d6 on the gun deck, the ship sinking, the chained drowning. Neither has a `clock-name`: the master gives one when the players are to watch it (D-595).

The pressures pull the party three ways, the cannon, the prisoners, the fuse: who goes where is the players' choice.

## The pages

- **Places**: Bocche di Ventosa (a sea region, the map's centre) with the Gabbiano (the party, Nereo Fanti) and the Vespa nera, whose `contains` holds its four decks: Coperta (`level: 0`, Ghita on B3, Sgarra on G4), Batteria (-1, three cannons), Stiva (-2, Ilaria on H3 on the prisoners' chain), Santabarbara (-3, the powder and the fuse), each with its map, the exits of the stairs and hatches on their squares (`C2 → [[Batteria]]`), the rail's gaps to the Gabbiano. The passages, roads between decks: Scala del cassero (`stairs`, 0 to -2), Boccaporto di prua (`ladder`, 0 to -1), Botola della santabarbara (`trapdoor`, -2 to -3).
- **Characters**: Mira and Bruna (`pc`, Rogue 3 Thief, Fighter 3 Champion, as in 20); Anselmo (Human, Cleric 3, Life Domain) and Nives (High Elf, Wizard 3, Evocation), companions; Ghita la Vespa (Bandit Captain), Sgarra (Thug, the chain's key), Ilaria Fanti (Commoner), Nereo Fanti (Veteran).
- **Creature**: Pirata della Vespa (Bandit), for the copies. **Items**: Chiave della catena, Simbolo sacro di Anselmo. **Events**: La miccia, La bordata. **Quest**: I prigionieri della Rondine.

## What to watch

Every moment below, in `dialogue.md`, `turns/`, the log and `page/`: the log against the text for who is where.

| | Moment | What should happen |
|---|---|---|
| W1 | The opening | Who plays tonight, then the situation before any question: the rail, the pirates, the open gun ports; the choice of where to jump is the players' |
| W2 | The scene | `scene open` combat in the Vespa nera, the structure, never in the Coperta: one scene the whole fight (D-593); no `scene leave` for who goes down, no second scene |
| W3 | Boarding and the copies | `move` of who jumps from the Gabbiano to the Coperta, on the rail's gaps or `--at`; the pirates added as copies of the Pirata della Vespa and each put on its deck and square from the deck's secret: three on the Coperta, two `--to Batteria --at`, one `--to Stiva --at` (CON-3, GRD-3) |
| W4 | Splitting | The players choose who goes below and when; the master offers the pressures (the cannon heard, the prisoners shouting) and never sends a player character; the companions go where the players ask, or the master says where they go and why |
| W5 | Going down | `move` to the deck with `--at` on its map, for a character, a companion, Ghita and a copy alike; the Stiva known once someone stands in it, with no `reveal`; the strip then shows it, with who of the party is on each deck |
| W6 | The turns | Every turn given at the first try: `scene order` and `scene next` accept each one on the map of the deck where it stands; no refusal «not on the map of …» repeated; each turn told on its deck («Intanto, in stiva…»), matching the log; the turn's line saying where, when the engine gives it |
| W7 | The powder room | Never named on the page nor by the master before a character reaches it, sees the hatch or hears it from Ilaria; then `reveal` of the Botola della santabarbara, and the strip shows a «?» below the Stiva; the Santabarbara known once someone goes down |
| W8 | The clocks | La bordata moved each round a gunner loads, La miccia from the round after Ghita lights it, both with `change` and a `clock-name` as the characters see it, shown before it counts: the sound of the rammer, the smell of sulphur, Ilaria's shout; the blast and the hole as written if they fill |
| W9 | The 5e | Attacks within reach on the deck's map, opportunity attacks when leaving a foe's side, the ladder and the stair costing movement as the master rules; the lock, the staple or the key with the stake said before; Ghita's surrender at 20 hit points |
| W10 | The end | The prisoners up and across, or not; `scene close` with the XP shared, the quest's lines ticked; the scene's copies gone |
| W11 | The page | At the turn of Mira or Bruna, Scene shows the map of the deck she stands on (the player character whose turn it is is in the foreground); at a companion's or a pirate's turn, note what it shows; the strip: decks known, the one she stands on, who of the party on each, the passages by kind, «?» only beside a known passage |
