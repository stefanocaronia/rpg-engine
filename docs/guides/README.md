# Make a package

A package adds to RPG Engine without changing it: a game to play, something more for every game, a story, a look, a language. There are five kinds, each with its guide:

| Kind | What it adds | Made of | Shared on |
|---|---|---|---|
| [Game system](system.md) | a game: its sheet, numbers, pages and rules text | data and TypeScript | npm |
| [Extension](extension.md) | commands, fields and widgets for any game | data and TypeScript | npm |
| [Adventure](adventure.md) | a world to play: places, people, quests | data | GitHub, or a `.zip` |
| [Theme](theme.md) | how the dashboard looks | data | GitHub, or a `.zip` |
| [Language](language.md) | the dashboard in a language, by hand | data | GitHub, or npm |

`rpg package new` makes a new game system, extension or theme that already works: start from there. An adventure starts as a campaign you write in; a language starts from a translation the dashboard has.

## Packages with code

A game system or an extension is an npm package with code. Its code runs on the player's computer, so a player installs one that is not RPG Engine's own only after allowing it in a window. Its code reaches the game only through what the engine gives it, and it is tested with the engine's test kit, `rpg-engine/testing`.

Its `package.json` names the version of the package API it is written for, as `"rpg-engine": {"kind": "extension", "api": 11}`. The engine reads packages written for older APIs too; a package written for a newer one asks its player to update RPG Engine first. [What each API number added](../extensions.md#1-the-package).

The keyword `rpg-engine-package` in its `package.json` lists it on the dashboard's **Packages** page.

## Packages of data

An adventure, a theme or a language is a folder of files, with no code: no window asks the player. It is shared as a GitHub repository with a topic (`rpg-engine-adventure`, `rpg-engine-theme`, `rpg-engine-language`), which lists it on the Packages page, or as a `.zip`. A player installs it from the Packages page, or with `rpg package install <link, .zip or folder>`.

## Working with an AI

The guides and the reference are written for your AI too. Give it this page and the guide of the kind you make, and work in the package's folder: the package's own `README.md` says where everything is. Test what the AI writes with `npm test`, and in a campaign.

## Older versions

These pages describe the latest RPG Engine. The docs of an older version are in the repository at its tag: `https://github.com/stefanocaronia/rpg-engine/tree/v<version>/docs`, such as [v0.35.0](https://github.com/stefanocaronia/rpg-engine/tree/v0.35.0/docs).

## Help

Questions, and packages you made, go to the [Discussions](https://github.com/stefanocaronia/rpg-engine/discussions); a bug of the engine to an [issue](https://github.com/stefanocaronia/rpg-engine/issues/new/choose).
