# Make a theme

A theme changes how the dashboard looks: its colours, and, if you want, its fonts, pictures, icons and a style sheet of its own. It is a folder of data, with no code, and it serves every campaign on your computer.

You need Node 24 and RPG Engine (`npm install -g rpg-engine`). You do not need a campaign to make a theme, but you need one to see it on the dashboard.

## Steps

1. Make the theme. In a terminal, from the folder where you want it:

   ```sh
   rpg package new "Old Parchment"
   ```

   You should see:

   ```text
   Made the theme Old Parchment 0.1.0 in ...\old-parchment and linked it: choose it in Settings, in the dashboard of any campaign on this computer. Change its theme.yaml there: the dashboard shows each change by itself.
   ```

   The folder `old-parchment` holds `theme.yaml`, an empty `style.css` it names and a `README.md`. The theme is *linked*: the engine reads it from your folder, so every campaign on this computer sees your changes. Use `--folder <path>` to make it somewhere else. The folder must be empty, and no other installed theme may have the same name.

2. Open the dashboard of any campaign and choose the theme in **Settings › Dashboard › Theme**. If you have no campaign yet, make one for testing: `rpg init test-campaign --system free`.

3. Edit `theme.yaml`. It has the keys every theme needs set, and every other key in a comment: take the `#` off a line to use it. The page shows each change as you save it.
   - `name`, `version` and `engine` come first. `engine` is the lowest RPG Engine that reads the theme, in quotes: `engine: "0.35"`. `package new` writes the version you have.
   - `light` and `dark` are both required, each with ten colours: `paper`, `panel`, `rule`, `ink`, `muted`, `accent`, `gold`, `on-gold`, `ally`, `low`. The others are optional and derived when left out.
   - `style.css` is for what `theme.yaml` cannot say. It sets on `:root` the hooks of [tokens.css](../../src/dashboard/style/tokens.css), each with its use, and reads them without a second default (`var(--raise)`, not `var(--raise, none)`), but for one declared `initial`, which keeps each part's own (`var(--button-radius, var(--radius-m))`). It styles the parts by the classes [dashboard-style.md](../dashboard-style.md#2-parts) names. A zone that gives itself its own colours has `.retone`: a hook `tokens.css` declares on `:root, .retone`, as `--tinted` or `--field-ground`, goes there too when the theme changes it, made of tokens where it can (`color-mix(in srgb, var(--accent) 14%, transparent)`). A zone the theme recolours itself sets its soft marks there too.
   - Every file the theme names (fonts, pictures, icons, `style.css`, its preview) is a file of this folder, written from it, never a web address. Each file is at most 1000 KB. Each font names its licence file, `.txt` or `.md`, beside it.

4. Check it after each change:

   ```sh
   rpg package list
   ```

   A theme that passes is listed by its name and version. One that fails a check is listed with the reason and the fix, and the dashboard keeps its own look until you fix it:

   ```text
   Themes of the dashboard, which the player chooses in Settings: old-parchment, linked from ...\old-parchment (not offered: light: muted #dddddd does not read: on panel #fdfcf9 is 1.32:1, ..., the page needs 4.5:1; #616161 would do).
   ```

5. Add variants of its colours, if you want. Under `variants` in `theme.yaml`, each variant has a `name` and, under `light` and `dark`, only the colours it changes. A name alone is the theme as written. The player chooses one in **Settings › Dashboard › Colours**; the first is shown until they do. A variant changes colours only: never a picture, a font or a shape.

   ```yaml
   variants:
     - name: Ink
     - name: Sea
       light: {accent: "#17524e", gold: "#17524e"}
       dark: {accent: "#7fd6cf", gold: "#7fd6cf"}
   ```

   A variant that fails a check is left out alone; the theme and the other variants stay.

6. Add a preview, if you want: a screenshot of the dashboard of the demo campaign in your theme, 1280×800, PNG, JPEG or WebP, at most 1 MB.
   Save it in the folder and name it in `theme.yaml`, as `preview: preview.png`. One is enough: Settings and the Packages page show it in both modes;
   without one they show a sample of the theme's colours. To show each mode its own, give two:

   ```yaml
   preview:
     light: preview-light.png
     dark: preview-dark.png
   ```

   Either may be missing; the page then shows the other.

7. Publish it on GitHub. Put the folder's contents at the top of a public repository (`theme.yaml` at the root of the default branch), add a licence file (`LICENSE`, `LICENSE.md` or `COPYING`), and give the repository the topic `rpg-engine-theme` (on GitHub: the gear beside **About**, then **Topics**).

8. Check that it installs as others will get it. From a campaign folder:

   ```sh
   rpg package install https://github.com/<you>/<repository>
   ```

   You should see `Installed the theme Old Parchment 0.1.0 for every campaign on this computer: the player chooses it in Settings. It takes the place of Old Parchment 0.1.0.` It takes the place of your linked copy; link it again to go on editing (see "Update it").

The dashboard's **Packages** page lists the repositories with the topic `rpg-engine-theme`, with the name and version of their `theme.yaml`. Players add yours from there, or by pasting its link.

## What a player gets

`package install` takes a GitHub link, a `.zip` or a folder. It keeps only `theme.yaml`, the files it names, the pictures `style.css` names and a licence at the top: nothing else in the repository. The `.zip` may unpack to at most 50 MB, and what is kept to at most 20 MB. A theme installs for every campaign on the computer, in place of one with the same name. A theme is data, so no permission window is shown.

## Update it

- To work on a theme you already published, clone it and link the clone: `rpg package install <its folder> --link`. Linked, it is read where it is, it is never offered updates, and uninstalling it leaves your folder alone.
- To release a new version, raise `version` in `theme.yaml` and push. The Packages page offers the update to players who installed it from your repository.
- If the theme uses a key that needs a newer engine, raise `engine` too. An older engine refuses to install it and offers no update to it.

## When something fails

- `not offered: light: muted #dddddd does not read: ... #616161 would do`: two colours do not read on each other. Text needs 4.5:1, the focus ring 3:1. Use the colour it suggests, or change the one under it.
- `engine is written in quotes, as engine: "0.22": without them YAML reads 0.30 as the number 0.3`: write `engine` in quotes.
- `Old Parchment 0.1.0 needs rpg-engine 0.99 or newer; this is 0.35.0.`: `engine` asks for a newer RPG Engine than the one installed. Update RPG Engine, or lower `engine`.
- `variants.Pale: light: accent #eeeeee does not read: ...`: that variant is not offered; fix its colours.
- `A theme old-parchment is installed on this computer already`: `package new` will not make a second theme with the same name. Pick another name, or remove that one with `rpg package uninstall theme:old-parchment`.
- `preview: "preview.png" is no PNG, JPEG or WebP picture`: save the screenshot as one of those, or take it away.
- `... is not empty`: `package new` needs an empty or new folder.

To take a theme off the computer: `rpg package uninstall theme:<id>`, where `<id>` is its name in lower case with hyphens, such as `theme:old-parchment`.

## theme.yaml

Every key a theme may give; the engine checks them and turns them into CSS custom properties.
[dashboard-style.md](../dashboard-style.md#themes) says what each value changes.

| Key | Shape |
|---|---|
| `name` | text |
| `version`, `engine` | its version; the lowest rpg-engine that reads it, quoted (`"0.22"`) |
| `fonts` | `[{family, file, weight, license}]`: woff2, woff, ttf or otf, each with its license file |
| `text-font`, `title-font`, `story-font` | a family of `fonts` |
| `story-size` | 0.85 to 1.4 of the page's letters |
| `number-font` | `text` or `title` |
| `corners` | px, 0 to 16 |
| `titles` | `{case: as-written, capitals or small-capitals, spacing}` |
| `cards` | `{inner-line, ornament, corner, texture}` |
| `buttons`, `tabs`, `bars`, `pips` | `{shape}`: rounded, square, pill, cut, underline, slanted, round as each allows |
| `shadows` | soft, sharp, none or glow |
| `papers` | `{documents, maps}` colours |
| `portraits` | `{shape, frame}` |
| `style` | a CSS file, added in layer `theme-style` over the page's rules; it sets the hooks of [tokens.css](../../src/dashboard/style/tokens.css), each with its use, and styles the parts [dashboard-style.md](../dashboard-style.md#2-parts) names |
| `preview` | optional: a picture of the dashboard in the theme for both modes, or `light` and `dark`, PNG, JPEG or WebP, at most 1 MB each, 1280×800 |
| `icons` | SVGs for party, scene, combat, journal, world, saves, help, settings, about, packages, menu |
| `light`, `dark` | each mode's colours, both required |
| `variants` | `[{name, light, dark}]`: colour variants offered in Settings |

- **Mode colours**: required `paper`, `panel`, `rule`, `ink`, `muted`, `accent`, `gold`, `on-gold`, `ally`, `low`. Optional, else derived: `panel-2`, `float`, `gold-ink`, `warn`, `on-low`, `action`, `on-action`, `dice`, `on-dice`, `card-edge`, `title-glow`, `bar-edge`, `card-grain`, `shadow`, `portrait-frame`, `bar`.
- **Mode pictures**: `page-texture`, `bar-texture`, `head-picture` as `{picture, fit: tile or cover}`; `page-ink`, `bar-ink`, `head-ink`, `head-ink-2` colour an SVG picture's `currentColor`.
- **Maps**: `maps: {paper, ink, floor, things, water, land, roads}` in a mode; `paper` and `ink` required, the rest derived.
- **The robot**, the master's avatar and the page's logo: `robot-body`, `robot-trim` (antenna and ears), `robot-display` (its face's screen), `robot-face`, `robot-screen` (the screen it holds, the co-author's book) and `robot-screen-shade`; each left out stays Lantern's, and the face must read 3:1 on its screen.
- **Variants** change colours only, never pictures, faces, shapes or papers.
- **Files** stay in the theme folder, at most 1000 KB each, named with their case on disk; icons are SVG paths on a 24 grid. The cards' texture SVG paints only in `currentColor`, with no style, picture, filter or animation. The `style` sheet's `url()` names only theme files, with no `@import` or font faces.
- **Checks**: the engine measures contrast (text 4.5:1, focus ring 3:1) in each mode and variant; a failing theme is not offered and `package list` names the colour to change.

## Reference

- Every key of `theme.yaml` and every check: [theme.yaml](#themeyaml), above.
- What each colour changes on the page: [dashboard-style.md, Themes](../dashboard-style.md#themes).
- A game system names its default theme by its repository: [game-systems.md, Theme](../game-systems.md#theme).
- How packages of data are installed: [extensions.md, Installing](../extensions.md#5-installing).
- The `package` command and its options: [commands.md, package](../commands.md#package).
