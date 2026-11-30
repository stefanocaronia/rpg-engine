<p align="center"><img src="https://raw.githubusercontent.com/stefanocaronia/rpg-engine/main/docs/logo.png" width="160" alt="The RPG Engine mascot: a yellow robot behind a game master's screen"></p>

# RPG Engine

Play a tabletop role-playing game with an **AI as your game master**.

![The dashboard during a fight in a tavern: the place's picture, the scene with the party and two hooded bandits, the quest under way and the last rolls](https://raw.githubusercontent.com/stefanocaronia/rpg-engine/main/docs/screenshots/scene.png)

## A world that resists

A game needs a world that resists: a locked door stays locked even when the story would like it open, the arrows run out, a dead innkeeper stays dead. Without that there is nothing to win and nothing to lose, only a story that bends to whoever tells it.

An AI is a wonderful storyteller, but a storyteller tends to make the world fit the story. RPG Engine gives the master determinism: dice that are rolled, not narrated; mechanics that work the same way every time; things that stay where they were left, even when no one is looking. A world with its own rules and its own memory, independent of the master and of us. The AI tells the story and plays everyone else; RPG Engine **keeps the world**, **rolls the dice** and **keeps the accounts**.

## What you can do

- **Play in a chat** with the master, with the **dashboard** open beside it: your sheet, the dice, the maps, the journal.
- **Let the master create the world** as you play, from a premise; **prepare an adventure** before you start, on what you agree together; or **bring your own** adventures, notes and house rules, which the master sets up, secrets and all.
- **Travel with companions** that the master plays as characters of their own, each with what they know and how they feel.
- **Roll real dice**, on the page or your own at the table: the master cannot bend them.
- **Keep secrets secret**: the master never reveals what your character has not discovered.
- **Live in a world that moves**: time passes, and threats advance while you rest or travel.
- **Fight and explore** in scenes with turns, on maps of places and of the world, travelling by road or across country.
- **Follow quests** with goals and deadlines, and a **journal** that tells your story in chapters.
- **Save**, as in a video game: at the end of every scene, to go back or start over as you choose.
- **Choose how you play**: difficulty, lethality, how much the master teaches the rules, its style, your lines and veils.
- **Play in your language**: the dashboard speaks 26, and any other is translated for you.
- **See where you are**: pictures of the places you reach, the quests you take and the people you meet. Painted ones, as the inn above, come from **Codex** signed in with your ChatGPT account, even when your master is Claude Code; Antigravity paints its own with a paid Google plan, and can paint for another master too. Install Codex with `npm install -g @openai/codex` and sign in once with `codex login`. With Claude Code alone, Claude draws simpler vector ones; in OpenCode, and in Antigravity when its tool fails, the master draws them itself, the same way.

## The game

A game comes as a game system, a package the master installs when you set up a campaign; without one, you play free, a story without numbers. Today ours is **fifth edition**, from the free System Reference Document 5.1: races, classes, the 319 spells, items, monsters, and the rules chapters, which the master reads by their exact text. Your sheet works itself out, as a digital character sheet does. A class the SRD lacks, a monster from a manual you own: the master writes them into your campaign, and RPG Engine treats them as its own.

![Your character's sheet on the dashboard: hit points, armor class, experience, the spell slots and hit dice left, and the last rolls](https://raw.githubusercontent.com/stefanocaronia/rpg-engine/main/docs/screenshots/party.png)

## Coming later

- **Play as the master**, with the AI playing the party.
- **An authoring mode**: write an adventure with the AI, then export it and share it.
- **Several players on the same computer**, each with their own character, taking turns in the same chat.
- **Extensions**: settings, adventures, features such as the weather, house rules to share.
- **Other game systems**, and your own.

## What you need

**Node.js 24** or newer, a web browser, and an AI agent to be the master: an AI app that can work with the files on your computer, such as Claude Code, Codex, Antigravity or OpenCode. A plain chat such as claude.ai or ChatGPT, or a phone app, is not enough: the master needs to reach the campaign's files on your computer.

RPG Engine is tied to no AI company: any agent that supports MCP tools can be the master, local ones included. We play and test it with **Claude Code**; **Codex** and **OpenCode** play in the dashboard's chat too, though no whole campaign has been played with them yet; **Antigravity** is on trial there, as it sometimes steps out of the game: [what works in each](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/hosts.md) is a table of its own; [the guide](https://github.com/stefanocaronia/rpg-engine/blob/main/src/dashboard/guide/en.md#24-connect-your-ai) says how to connect any other agent. Give the master the largest model you have: a small one is easier to talk into revealing secrets or bending the rules.

RPG Engine is free: the master runs on your agent's own plan (for Claude Code, a paid Claude plan; for Codex, a ChatGPT account; for Antigravity, a Google account; for OpenCode, the model you choose in it), or on your computer with a local model. RPG Engine itself never asks for an API key nor keeps one: where your agent lets you choose, sign it in with your account rather than with a key, which is paid by the call. You do not need to know how to program, and once your agent is installed, you are playing in a few minutes.

## Quick start

Open a terminal, once, and type:

```text
npm install -g rpg-engine
rpg open
```

If Windows answers that running scripts is disabled, write once `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer yes and try again.

The first time, `rpg open` puts RPG Engine's icon on your desktop and in your menu: from then on you start it from there, with no terminal. It opens a window with your campaigns: make a new one, and its dashboard opens in a window of its own, with the chat with the master beside it. There you choose your AI app and its model; if Claude Code or Codex is missing or signed out, the page installs it and signs you in; for the others it opens their site. Press *Open the chat*, then *Begin*: the master asks how you want to play, a few questions at a time, then you make your character together, and the story begins.

You can still play in your AI app's own chat, from a terminal or its desktop app: `rpg init "The Salt Isles"` makes a campaign in a folder of that name; start your app there (`claude`, `codex`, `opencode`, `agy`), say yes when it asks whether you trust the folder, and write *Hi! Let's start.*

**[The complete guide](https://github.com/stefanocaronia/rpg-engine/blob/main/src/dashboard/guide/en.md)** ([in Italian](https://github.com/stefanocaronia/rpg-engine/blob/main/src/dashboard/guide/it.md)) explains every step, and then how to play; the dashboard shows it in its Help.

## Try it, and tell us

RPG Engine is at its first versions, and it grows with the games played on it. Try it, and when something breaks or confuses you, open an [issue on GitHub](https://github.com/stefanocaronia/rpg-engine/issues/new/choose): what you did, what you expected, what happened. Every report helps. Questions, ideas and the stories of your games go to the [Discussions](https://github.com/stefanocaronia/rpg-engine/discussions).

RPG Engine takes no pull requests: we write its code with our AI, from your reports. To add something to the game, make a package of your own, a [game system](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/game-systems.md) or an [extension](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/extensions.md), in a repository of yours.

## Make a theme

A theme changes how the dashboard looks: its colours, and, if you want, its faces, pictures and a style sheet of its own. It is a folder of data, with no code.

1. In a terminal, from the folder where you want it: `rpg package new "My theme"`. It makes the folder `my-theme` there, with a `theme.yaml` to fill in, and links it to the dashboard.
2. Open any campaign and choose it in **Settings › Dashboard › Theme**.
3. Change its files: the page shows each change as you save it. While a change fails a check, such as two colours that do not read on each other, the page goes back to its own look, and `rpg package list` says what is wrong.

A theme colours the maps too, the place's and the world's: `maps`, in a mode, takes a `paper` and an `ink`, and works the rest out of them, so that a dark page can have dark maps with light lines.

A theme also shapes the page's counters: `bars: {shape: slanted}` cuts every bar as a parallelogram, `pips` the marks of what is counted, each rounded, square or slanted.

A theme can also give variants of its colours, under `variants` in `theme.yaml`: the player chooses one in **Settings › Dashboard › Colours**, under the theme, and the first is shown until they do. The `theme.yaml` that `rpg package new` makes shows an example in a comment.

To work on a theme that exists, clone it and write `rpg package install <its folder> --link`. What each value changes is in [game-systems.md](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/game-systems.md#theme); to share yours, put it in a GitHub repository with the topic `rpg-engine-theme`, and the Packages page finds it.

## How it works

RPG Engine is an MCP server and a command line, `rpg`, made from the same commands. `rpg init` writes into the campaign folder the few files that tell your AI app where RPG Engine is, and that keep the app's own memory off: the campaign lives in its files, and only there, so that going back to a save really goes back.

A campaign is a folder of markdown pages with `[[links]]`, the format of Obsidian, with its settings, its state, a log of every change and its saves. It holds the secrets of your story: you never need to open it.

RPG Engine stays in that folder: it reads and writes the game only there, and never touches your other files. Outside it, it keeps only a data folder of its own (the dashboard's translations, and Codex or Claude Code if you let it install them) and temporary folders while a picture is drawn. The master plays through RPG Engine's tools; anything else your agent wants to do on your computer, it asks you first. A game system or an extension is code, as any npm package is: one that is not ours runs on your computer with your permissions, and RPG Engine installs it only with your yes, in a form of your agent or a window of your computer. Say yes only to packages whose authors you trust.

For developers: [the architecture](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/architecture.md), [the commands](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/commands.md), [game systems](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/game-systems.md), [extensions](https://github.com/stefanocaronia/rpg-engine/blob/main/docs/extensions.md) and [the guide for development agents](https://github.com/stefanocaronia/rpg-engine/blob/main/AGENTS.md).

## License

The code is under the [MIT](https://github.com/stefanocaronia/rpg-engine/blob/main/LICENSE) license.

The 5e system is a package of its own, [5e](https://github.com/stefanocaronia/rpg-engine-5e) (`@rpgengine/system-5e`), installed only for a campaign that plays it: its material from the System Reference Document 5.1 by Wizards of the Coast LLC is under the Creative Commons Attribution 4.0 International License, its icons from game-icons.net under CC BY 3.0, its code under MIT, as [its license](https://github.com/stefanocaronia/rpg-engine-5e/blob/main/LICENSE.md) says with the full attribution. It is compatible with fifth edition.

Our extensions are packages of their own, installed only when a campaign wants them: [weather](https://github.com/stefanocaronia/rpg-engine-weather) (`@rpgengine/weather`), Weather by the climate score, and [lockpicking](https://github.com/stefanocaronia/rpg-engine-lockpicking) (`@rpgengine/lockpicking`), Lockpicking by complexity, both by Stefano Caronia under CC BY 4.0, with their code under MIT; each repo has its license.

rpg-engine and our packages ship only original or open-licensed content: for fifth edition, the SRD 5.1 under CC BY 4.0. Anything else that appears in your game is written by your AI or by you, as pages of your campaign on your computer: it is not part of rpg-engine, and we do not distribute it.

Some of the core's tests borrow the names of Ironsworn's mechanics, such as momentum and vows; Ironsworn is by Shawn Tomkin (https://www.ironswornrpg.com).

## Development notes

Developed with the help of AI coding agents. Everything is designed, reviewed and tested by the project's human maintainer.

**We encourage everyone to use AI for their own purposes.**  
The means of production should belong to the people.  
Fight corporate control of technology, not our right to use it.

---

© 2026 [Stefano Caronia](https://stefanocaronia.it) · [GitHub](https://github.com/stefanocaronia/rpg-engine) · [npm](https://www.npmjs.com/package/rpg-engine) · [♥ Support RPG Engine](https://www.paypal.com/paypalme/stefanocaronia)
