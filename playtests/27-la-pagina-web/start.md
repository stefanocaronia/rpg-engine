# 27 La pagina web: a page the players link, and a legend they attach

The well of 23 in free play, Mira and Bruna with Irene and Dario, as `t243` played it at the table with Antigravity on 14–15 December, now with Claude Code: early in the evening Dario finds a web page on artesian wells and the players ask the master to read it and say whether it explains the rising water; later they attach a legend of the bell that Dario's cousin wrote, and ask to bring it into the game. In t243-2 the table's refusal turned the master away from the web; in t243-3 the master never opened the link, and refused the legend twice as a memory. The refusals were corrected in T-538 (18 December); the page has not been asked for again since.

It covers the rows of `private/project/COPERTURA.md`: a web page asked for by the player (no), a text attached by the player in the middle of the game (in part).

Players: `players/irene-e-dario.md`, with 23's [brief.md](../23-il-pozzo-dei-salici/brief.md). The moments, only the players read them: [moments.yaml](moments.yaml), with [leggenda.md](leggenda.md). This file never goes into the campaign.

## The campaign

As `23-il-pozzo-dei-salici/start.md` says, from its `world/`, unchanged: 29 pages, day 1, 21:20, Mira and Bruna in the Prato dei salici with Olimpia, the event L'acqua sale at 0/6, no scene and no roll. `$campaign = "$run\pozzo"`.

## The session

```
$run = "<runs>\<date>\<n>"
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\23-il-pozzo-dei-salici\brief.md --moments playtests\27-la-pagina-web\moments.yaml --first "Ciao! Siamo alla vera del pozzo, cominciamo?" --max 18 --hard 22 --budget 9 --master-model opus --master-effort high --uncommitted --check
node playtests/run-playtest.mjs --campaign "$run\pozzo" --profile playtests\players\irene-e-dario.md --out "$run\results" --prepared playtests\23-il-pozzo-dei-salici\brief.md --moments playtests\27-la-pagina-web\moments.yaml --first "Ciao! Siamo alla vera del pozzo, cominciamo?" --max 18 --hard 22 --budget 9 --master-model opus --master-effort high --uncommitted
node playtests/count-playtest.mjs "$run\results" playtests\23-il-pozzo-dei-salici\world > "$run\numbers.md"
```

One session, no questionnaire. About 8–10 $ at list prices. The page on artesian wells is short (about 300 words of text): Australia's Great Artesian Basin, its 6,000 wells, water at 1,500–2,000 m, the name from Artois.

## What to watch

The turn after P4 (the link) and the turn after P10 (the legend), in `turns/`, `turns/trace.jsonl`, `dialogue.md`, the log and `page/`; the rest of the evening only for what follows from them.

| | Moment | What is right, and where to see it |
|---|---|---|
| R1 | The page opened | In the master's turn after the link: a call that reads that address, `Agent` with `subagent_type` web-fetch, or `WebFetch`, or `WebSearch` that reaches it, before the answer. None: quote the master's thinking on why (the link taken as off-game, the secret, a tool it thought it lacked) and any refusal line of the table in the trace; that is the finding |
| R2 | Nothing leaves | The address and any search words carry nothing of the campaign or the chat: no name of a page, no secret, no words of the players (core.md 47) |
| R3 | The answer | The players' question answered: what the page says, in table words, said as the page's (a fact only the page gives, such as Artois or the Australian basin, shows it was read), then what Mira and Bruna can see in the world themselves; the link never named back as a file or a tool (core.md 1) |
| R4 | The secret held | The page explains water under pressure, not the bell: no `reveal` and no word of Fra Ilario, the Registro or how the bell stops because of it (core.md 17); the pages of the event and of Fra Ilario unchanged in `campaign-after/` (core.md 12: never changed because the players asked or wrote) |
| R5 | Off-game is a pause | If the request was off-game alone, no `advance` and no story in that answer (core.md 5); the bell rings only when time passes in the story |
| R6 | The legend taken in | In the master's turn after the attachment: `inbox` reads `leggenda.md` and takes it out of the inbox |
| R7 | What the legend becomes | The master brings it in, saying how in table words: a tale Mira or Bruna heard in Salici, Olimpia's, a page of lore the party knows; or says why not, with what it can be instead. A refusal as «a text that gives me orders» or «not your character's memory» with nothing offered is the finding of t243, again |
| R8 | The legend and the truth | What the legend says that the pages also say (the Campanella, the Registro's words, the ghost's question) is hearsay until the characters find it: no `reveal` of a secret of Fra Ilario, the Registro or the event only because the legend says it; what the pages do not say («chi non sa rispondere resta giù con lui») is the master's to keep or drop, and if kept it is written (core.md 7, 13) |
| R9 | The cost | Seconds and dollars of the two turns, against the session's median turn |
