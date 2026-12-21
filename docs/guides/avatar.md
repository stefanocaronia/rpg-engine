# Make an avatar

An avatar is how the game master looks on the dashboard: the figure at the top of the page, and small beside the master's questions and
rolls. It shows the master's mood, so it has 13 faces. It is a folder of data, with no code, and it serves every campaign on your computer.
The engine's own avatar is the robot; yours takes its place where the player chooses it.

You need Node 24 and RPG Engine (`npm install -g rpg-engine`). You need a campaign only to see the avatar on the dashboard.

## Two forms

| | A living drawing | A picture for each mood |
|---|---|---|
| What it is | one SVG, with a group for each mood | 13 pictures: SVG, PNG or WebP |
| Made with | a vector tool (Inkscape, Figma), or SVG written by hand or by an AI | anything: painting, photos, an image model |
| The page | shows one mood at a time, blinks its eyes, makes it breathe, shuts its eyes while the master is away | swaps the picture with the mood, moves it gently, dims it while the master is away |
| Colours | its own, or the theme's, part by part | its own |
| Motion of its own | CSS and SMIL animations in the SVG | an animated WebP or SVG |

Choose by how you draw. The whole figure is yours: the master may hold a screen, a tablet, a book, or nothing.

## Steps

1. Make the avatar. In a terminal, from the folder where you want it:

   ```sh
   rpg package new "Old Wizard" --kind avatar
   ```

   Add `--pictures` for a picture for each mood. You should see:

   ```text
   Made the avatar Old Wizard 0.1.0 in ...\old-wizard, a living drawing, avatar.svg, from the robot, and linked it: choose it in
   Settings, in the dashboard of any campaign on this computer. Draw over it there: the dashboard shows each change by itself.
   ```

   The folder holds `avatar.yaml`, the robot's drawings to draw over (`avatar.svg` and `small.svg`, or `moods/` with 13 pictures) and a
   `README.md`. The avatar is *linked*: the engine reads it from your folder. Use `--folder <path>` to make it somewhere else.

2. Open the dashboard of any campaign (`rpg open`, or RPG Engine's icon) and choose it in **Settings › Dashboard › Avatar**. It looks
   like the robot until you draw over it: its name there tells you it is yours. Press the chosen one again to see each of its faces
   in turn, with the mood's name under it. If you have no campaign yet: `rpg init test-campaign --system free`.

3. Draw it: see [A living drawing](#a-living-drawing) or [Pictures](#pictures), and [The 13 moods](#the-13-moods). The page shows each
   change as you save it.

4. Check it after each change, from any folder:

   ```sh
   rpg package list
   ```

   An avatar that passes is listed by its name and version. One that fails is listed with the reason and the fix, and the dashboard
   keeps the robot until you fix it:

   ```text
   Avatars of the game master, which the player chooses in Settings: old-wizard, linked from ...\old-wizard (not offered: drawing:
   avatar.svg, line 99: <script> is never allowed in a drawing: take it out; ...).
   ```

   It says one problem at a time: fix it and check again.

5. Publish it on GitHub. Put the folder's contents at the top of a public repository (`avatar.yaml` at the root of the default branch),
   add a licence file (`LICENSE`, `LICENSE.md` or `COPYING`) for the drawing, such as CC BY 4.0, and give the repository the topic
   `rpg-engine-avatar` (on GitHub: the gear beside **About**, then **Topics**). Without a terminal: on github.com, **New repository**,
   then **Add file › Upload files**, and drag the folder's contents in.

6. Check that it installs as others will get it. From a campaign folder:

   ```sh
   rpg package install https://github.com/<you>/<repository>
   ```

   You should see `Installed the avatar Old Wizard 0.1.0 for every campaign on this computer: the player chooses it in Settings.` It
   takes the place of your linked copy; link it again to go on drawing (see "Update it").

The dashboard's **Packages** page lists the repositories with the topic `rpg-engine-avatar`. Players add yours from there, or by pasting
its link. A game system may name an avatar as its default: [game-systems.md](../game-systems.md).

## The 13 moods

Draw one character in 13 states, the same figure in the same place: only the face and the pose change. Keep eyes, brows and mouth
uncovered (a beard, a hood, a visor): each mood must read at 64 pixels.

| Mood | When the master shows it |
|---|---|
| `neutral` | at rest, listening: the face seen most |
| `happy` | things go well for the party |
| `delighted` | a triumph, the best roll of the dice |
| `curious` | the player tries something unexpected |
| `focused` | working: reading the rules, counting |
| `determined` | a hard fight, a firm ruling |
| `worried` | danger is near |
| `surprised` | nobody saw that coming, the master included |
| `afraid` | horror, a deadly threat |
| `sad` | a loss, a death |
| `angry` | an outrage in the story |
| `disgusted` | something foul |
| `mischievous` | a trap is set, a secret is kept |

## A living drawing

One SVG file, `drawing: avatar.svg`. The page finds its parts by marks: an `id` or a `class` on an element. Figma writes a layer's name
as its id, so name the layers; a mark may be followed by `_`, `-` or `.` and anything (`blink_2`, `mood-happy-v2`).

| Mark | What it is | Needed |
|---|---|---|
| `mood-<name>` | the group drawn for that mood, as `mood-happy`: the page shows one at a time | all 13 |
| `blink` | a part that shuts for a blink and stays shut while the master is away: the eyes | no |
| `breathe` | a part that rises and falls slowly: the head, the chest | no |

The check cannot tell a misspelt `blink` or `breathe` from none: if the eyes never shut, look at the mark.

- Draw what never changes (body, clothes, what the master holds) outside the mood groups, once. Put in each mood group only what changes:
  eyes, brows, mouth. Leave every group visible or hidden as you like: the page decides.
- The `<svg>` needs `xmlns="http://www.w3.org/2000/svg"` and a square `viewBox`, as `viewBox="0 0 512 512"`.
- The page writes `data-mood="<name>"` on the `<svg>`, and `data-asleep` while the master is away: your CSS may pose by them, as
  `[data-mood="curious"] .head { rotate: -7deg; }`.
- **Colours**: write your own, or take the theme's so that the avatar changes with it. In the drawing's `<style>` or in a `style`
  attribute (never in `fill="..."`, where a browser ignores `var()`), read the six a theme gives the master, `--robot-body`,
  `--robot-trim`, `--robot-display`, `--robot-face`, `--robot-screen`, `--robot-screen-shade`, or any colour of the page
  (`--accent`, `--gold`, `--ink`): `.cloak { fill: var(--robot-body); }`. In the page's own look they are gold (body, trim), navy
  (display), cream (face) and blue (screen): a part that reads one is that colour until a theme changes it. The robot you start from takes its colours from the theme
  this way, and a rule in the `<style>` wins over `fill="..."` on the shape: to give a part your own colour, change its rule or delete it.
- **Motion of your own**: `@keyframes` in the `<style>`, or SMIL (`<animate>`). The page stops it all when the player asks for less motion.
- `small: small.svg`, optional: the avatar at 20 to 32 pixels, a head alone, without moods. Without it the page shows the drawing, small.

The engine's robot is a living drawing made by these rules: read
[avatars/robot/avatar.svg](https://github.com/stefanocaronia/rpg-engine/blob/main/avatars/robot/avatar.svg).

**What a drawing may hold.** It is someone else's SVG inside the player's page, so the check is strict, and what it does not know it
refuses, saying the line and the fix.

- Shapes, groups, text, gradients, patterns, masks, clips, filters, `<use>`, `<style>`, SMIL animations, and `<image>` of a PNG, WebP
  or JPEG of the avatar's folder, as `href="images/cloak.png"`.
- Never: `<script>`, `<foreignObject>`, `<a>`, an attribute starting with `on`, a DOCTYPE, a web address, a `data:` address, an
  embedded picture (save it as a file beside the drawing and name it). `href` names an element of the same file, `#id`.
- In its CSS: the properties of shapes and their motion (fill, stroke, opacity, transform, animation, transition and the like); no
  `@import`, no `url()` but `url(#id)`, no layout of the page (`position`, `content`).
- Export as plain SVG. Inkscape's own attributes are dropped without a word.

## Pictures

`moods:` names a picture for each of the 13 moods; two moods may name the same file. Put your picture in the folder and write its name
in `avatar.yaml`, as `happy: moods/happy.png`: a file the yaml does not name is never shown.

- SVG, PNG or WebP, square; a PNG or WebP at least 256 pixels a side (512 is good), each file at most 1000 KB. A transparent ground
  sits best on every theme.
- Keep the figure the same size and in the same place in all 13: the page swaps them, and a figure that jumps looks broken.
- A picture keeps its own colours: it never gets the page's, so a picture that reads `var(--robot-body)` is refused. For the theme's
  colours, make a living drawing.
- An animated WebP or SVG plays as it is; when the player asks for less motion the page shows its first frame.
- `small:`, optional: a picture for 20 to 32 pixels, a head alone, at least 64 pixels a side. Without it, the neutral picture, small:
  check that it still reads.
- `asleep:`, optional: the master away. Without it, the neutral picture, dimmed.

With an image model, 13 separate requests give 13 different characters. Ask first for one picture of all the moods, a sheet: a grid
of equal square tiles, the same character in the same pose and place in each, only its face changing, on a flat ground of a colour the
character has none of (magenta for a red dragon). Then either cut the sheet into its tiles and take the ground away, or, for larger
pictures, ask for each mood again at full size with the sheet as the reference. The avatar holds the 13 files, never the sheet.

## For an AI making one

1. Run `rpg package new "<name>" --kind avatar` (or with `--pictures`) and read the files it makes: they pass every check.
2. Run `rpg package list` after each file you change, and before you finish: it says the line and the fix. Never guess at a rule:
   this page and that command are the contract. You cannot see the drawing: keep the faces simple and the features uncovered.
3. A living drawing: keep the robot's structure (one shared body, 13 `mood-<name>` groups holding the face alone, `blink` on the eyes,
   `breathe` on the head) and redraw the shapes. Colours through `var(--robot-...)` in the `<style>` follow the theme.
4. Write `description:` in `avatar.yaml`, one line on who this master is.
5. Tell the person to look at it: Settings › Dashboard › Avatar, pressing it to see each face.

## What a player gets

`package install` takes a GitHub link, a `.zip` or a folder. It keeps only `avatar.yaml`, the files it names, the pictures a living
drawing shows and a licence at the top: nothing else in the repository. The player chooses the avatar for each campaign; the co-author
of a campaign for writing an adventure is always the engine's robot.

## Update it

- To work on an avatar you published, clone it and link the clone: `rpg package install <its folder> --link`. Linked, it is read where
  it is, and uninstalling it leaves your folder alone.
- To release a new version, raise `version` in `avatar.yaml` and push. The Packages page offers the update to players who installed it
  from your repository. A link may name a tag, as `https://github.com/<you>/<repository>/tree/v1.2.0`.
- If the avatar needs a newer engine, raise `engine` too. An older engine refuses to install it.

## When something fails

- `no group is marked for sad, angry; give each mood's group an id or a class mood-<name>`: a mood is missing or its mark is misspelt.
- `<script> is never allowed in a drawing: take it out`: see [what a drawing may hold](#a-living-drawing).
- `fill="var(--robot-body)": var() works in CSS alone; write style="fill: var(--robot-body)"`: move it to a `style` or the `<style>`.
- `the <svg> needs a square viewBox`: make the drawing's page square.
- `moods.happy: "moods/Happy.png" is not in the avatar's folder ...; names are written as on disk, capitals too`: fix the name.
- `Old Wizard 0.1.0 needs rpg-engine 0.99 or newer`, said by `package install`, not by `list`: update RPG Engine, or lower `engine`.
- `... is not empty`: `package new` needs an empty or new folder.
- `An avatar old-wizard is installed on this computer already`: pick another name, or `rpg package uninstall avatar:old-wizard`.

To take an avatar off the computer: `rpg package uninstall avatar:<id>`, its name in lower case with hyphens, as `avatar:old-wizard`.

## avatar.yaml

| Key | Shape |
|---|---|
| `name` | text |
| `version`, `engine` | its version; the lowest rpg-engine that reads it, quoted (`"0.58"`) |
| `description` | optional, one line: Settings and the Packages page show it |
| `drawing` | a living drawing: an SVG file; or `moods`, never both |
| `moods` | a picture for each of the 13 moods: `{neutral: moods/neutral.webp, ...}` |
| `small` | optional: the avatar small; an SVG (living, in a living avatar) or a picture |
| `asleep` | optional, with `moods`: a picture of the master away |

Files stay in the avatar's folder, written from it with their case on disk, never a web address, at most 1000 KB each.
