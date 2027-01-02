# Make an adventure

An adventure is a world that someone else's master can run: places, people, quests and pictures, written as a campaign writes them, with an `adventure.yaml` that says what it is. You write it in a campaign made for writing, with an AI as your co-author or by hand, export it as a `.zip`, and share it.

You need Node 24 and RPG Engine (`npm install -g rpg-engine`), and an AI app that plays RPG Engine, or a text editor: an adventure is a folder of markdown pages.

## Steps

1. Start an adventure to write, with the game system and the language the adventure is for:

   ```sh
   rpg init "The Drowned Mill" --kind writing --system free --language en
   cd "The Drowned Mill"
   ```

   Nothing is played while an adventure is written, and its folder never becomes a game: the AI you open in it is your co-author, who speaks openly of every secret. The launcher makes one too. Its name becomes the adventure's title. Set a premise, one or two sentences: its first sentence becomes the adventure's description.

   ```sh
   rpg config premise "A flooded mill hides what happened to its miller."
   ```

2. Write the world. Open your AI app in the folder and say hello: your co-author asks, proposes and writes what you choose. Or write the pages yourself with `rpg write`, or by hand in `world/<folder>/<Name>.md` (`characters`, `places`, `factions`, `quests`, `items`, `events`, `topics`, `creatures`). Pictures go in `images/`, house rules in `rules/`.

   ```sh
   rpg write "The Drowned Mill" --type place --text "A mill half under the river, its wheel still turning."
   rpg write "Find the Miller" --type quest --text "The miller vanished the night the river rose."
   ```

   Secrets go in `> [!secret]` blocks: the master who runs it reads them, their player does not.

3. Write an opening page: a page tagged `opening`, with the situation, the hooks, what happens if no one steps in and the pages to read first; its `start` field is the place where the adventure starts.

   ```sh
   rpg write "The River Rises" --type topic --add tags=opening --set "start=[[The Drowned Mill]]" --text "Rain for nine days. Hooks: ... Read first: [[The Drowned Mill]], [[Find the Miller]]."
   ```

4. Say who it is for, and whose it is: your co-author asks, or you set the entries of `adventure` yourself.

   ```sh
   rpg config adventure "party: 1 to 4 characters, length: 2 sessions, content: [drowning, grief]"
   rpg config adventure "author: Jane Doe, license: CC BY 4.0"
   ```

   The entries are `levels` (only if the system has levels), `party`, `length`, `content` (its strong themes), `setup`, `suggests`, `author`, `license` and `version`.

   For an adventure with its own player character, write the page with `role: pc`, its sheet left blank in free play if the player comes as themselves; with `setup` answering every setting too, a new campaign starts at once. `rpg status` says which are still unsaid.

5. Export it:

   ```sh
   rpg package export
   ```

   You should see:

   ```text
   Wrote ...\exports\The Drowned Mill.adventure.zip: 3 pages, from the world as it is, before play. Its opening is [[The River Rises]]. The player shares it as a file, and only what they have the right to share.
   ```

   The export takes `world/`, `images/`, `rules/` and `decks/`, what came in with `package install` included, and writes `adventure.yaml` from the campaign's name, premise, language and `adventure` entries, with its `square-kinds` as they are now. Without a licence, all rights are reserved. A campaign made to play exports too, as it was at its start: the save of session zero if there is one, else the world as it is, if it has not been played, without the player characters and the adventures it installed.

6. Check `adventure.yaml`. Unzip the export into a folder outside the campaign, such as `the-drowned-mill` beside it; `adventure.yaml` is at its top. Only `attribution` and `engine` are yours to add by hand:

   ```yaml
   title: The Drowned Mill          # at most 12 words
   about: A flooded mill hides what happened to its miller.   # at most 40 words, never a secret
   language: en
   version: 1.0.0
   engine: "0.68"                   # the lowest RPG Engine that reads it, in quotes; only if it needs a newer one
   author: Jane Doe
   license: CC BY 4.0               # leave it out: all rights reserved
   attribution: ...                 # the credits you give, if any
   needs: {system: 5e, extensions: {weather: 0.5.0}}   # the export sets these: the system, if its pages use it, and the campaign's extensions at their lowest versions
   suggests:                        # extensions it is better with, and plays without: the player turns each on
     weather: {version: 0.9.0, why: The storm is half the story., settings: {weather-source: dice}}   # and note: what to know first
   levels: 1-3                      # only if the system has levels
   content: [drowning, grief]       # its strong themes, for the player's lines and veils
   length: 2 sessions
   party: 1 to 4 characters
   setup: {outcomes: told, lethality: narrative}   # settings you answer, so the player is never asked them
   start: "[[The Drowned Mill]]"
   opening: "[[The River Rises]]"
   square-kinds: {gallows: {like: pillar}}   # from campaign.yaml; installed, a kind the campaign has keeps its own
   ```

   Any other key refuses the whole adventure. Other files at the top (README, LICENSE) are allowed and ignored.

7. Test it in a new campaign that plays the same system:

   ```sh
   cd ..
   rpg init test-table --system free --language en
   cd test-table
   rpg package install ../the-drowned-mill
   ```

   It takes a folder, a `.zip` or a link. You should see:

   ```text
   Installed the adventure The Drowned Mill 1.0.0 by Jane Doe (CC BY 4.0): A flooded mill hides what happened to its miller. 1 places, 1 quests, 1 topics. Show [[The River Rises]] and the pages it says to read first before you narrate. ...
   ```

   `rpg package list` then says `Its adventures: The Drowned Mill 1.0.0.`

8. Publish it on GitHub. Put the folder's contents at the top of a public repository (`adventure.yaml` at the root of the default branch, with `world/`, `images/`, `rules/`, `decks/` beside it) and give the repository the topic `rpg-engine-adventure` (on GitHub: the gear beside **About**, then **Topics**). Or share the `.zip` as a file.

RPG Engine's window and the dashboard's **Packages** page list the repositories with the topic `rpg-engine-adventure`, with the title, author, levels, length and language from their `adventure.yaml`.

## What the player sees

The player presses **New campaign** in RPG Engine's window, then **An adventure already written**, and chooses it from those on GitHub, or gives its link or its `.zip`. RPG Engine shows what it is and what it installs, asks only what it leaves open, as the game system where neither `needs` nor `setup` gives one, then creates a campaign with it. The player may choose another language: the master speaks it, your pages stay as you wrote them. Each extension of `suggests` is a switch, off, with your `why` and `note`: on, it is installed and set as you say. Extensions that RPG Engine did not publish ask the player's yes in a window.

In a campaign that exists, the player adds it on the **Packages** page, by its link, a folder or a file, or asks the master for it. The master installs it when it brings the adventure's hook into the story: it reads the opening page and the pages it names, places the starting place in the world, and the adventure begins when the player takes the hook. Its pages are the campaign's from then on. An adventure is data, so no permission window is shown.

## Update it

Raise `version` in `adventure.yaml` and publish again. A campaign that already has the adventure is never updated: the master's story may have changed its pages. Before the story touches it, the player can take it out with `rpg package remove "The Drowned Mill"` and install the new version.

## When something fails

- `The campaign has been played, and has no save of its start`: export from a campaign for writing, one before play, or one that has a save of session zero.
- `This campaign is for writing an adventure, and nothing is played here`: play it in another campaign, as in step 7.
- `The Drowned Mill is for the game system 5e, and the campaign plays free`: install it in a campaign of the system in `needs.system`.
- `The Drowned Mill needs the extension weather: install it with package install weather first.`: install the extensions in `needs.extensions`.
- `... says the levels it is for, and the game system free has no levels`: take `levels` out.
- `The campaign has The Drowned Mill 1.0.0: a played adventure is not updated.`: see "Update it".
- `The Drowned Mill cannot be installed: ...`: some of its page names are already in the campaign. Rename the adventure's pages, or the campaign's.
- `... has no adventure.yaml at its top: it is not an adventure.`: `adventure.yaml` must be at the top of the folder, or of the `.zip` (or inside the one folder a `.zip` holds, as GitHub zips a repository).
- If the export says its pages come from the player's own documents (`source:`), it sets the licence to "personal use only". Share it only if you have the rights to that text.

## Reference

- The `package` command, `export` included: [commands.md, package](../commands.md#package); `write`: [commands.md, write](../commands.md#write).
- How packages of data are installed: [extensions.md, Installing](../extensions.md#5-installing).
- Pages, fields and sections: [game-systems.md, Pages, rules, words and instructions](../game-systems.md#4-pages-rules-words-and-instructions).
