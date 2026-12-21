// A new theme's files: theme.yaml with its colours set and every other key it may give shown in a comment, its variants of colours too, an empty style sheet
// and a README for its author.
import { stringify } from "yaml";
import { themeFileName } from "./theme.ts";

/** The files of a new theme by this name, for this rpg-engine's version, each with its path from the theme's folder. */
export function themeTemplate(name: string, engineVersion: string): [string, string][]
{
    const engine = engineVersion.split(".").slice(0, 2).join(".");
    return [[themeFileName, themeYaml(name, engine)], ["style.css", styleSheet], ["README.md", readme(name)]];
}

/** theme.yaml: the keys every theme gives, set, and the others in comments, each saying what it changes and the values it takes. */
function themeYaml(name: string, engine: string): string
{
    return `# A theme of RPG Engine's dashboard. Every key a theme may give is here: take the # off a line to use it.
# Each file it names is one of this folder, written from it; pictures as svg, png, webp or jpg, each at most 1000 KB.
${stringify({ name }).trim()}
version: 0.1.0
engine: "${engine}"               # the lowest rpg-engine that reads this theme, in quotes

# Faces: woff2, woff, ttf or otf files of this folder, each naming the file of its licence beside it, .txt or .md.
# A face under the SIL Open Font License (most of Google Fonts) may be shared with its OFL.txt; any other, only as its own licence says.
# fonts:
#   - {family: Alegreya, file: fonts/Alegreya.woff2, weight: 400 900, license: fonts/OFL.txt}   # weight: one, or two for a variable face
# text-font: Alegreya            # the face of the text: the family of one of fonts
# title-font: Alegreya           # the face of the titles
# story-font: Alegreya           # the face of the story the master tells
# story-size: 1                  # the size of the story's letters, in the chat, the scene's line and the book: a share of the page's own, 0.85 to 1.4
# number-font: text              # the big numbers in the text's face or the titles': text, title

# corners: 6                     # a card's corner in pixels, 0 to 16; the page's other corners follow it
# titles:
#   case: as-written             # as-written, capitals, small-capitals
#   spacing: 0.01                # the titles' letter spacing in em, -0.02 to 0.15
# cards:
#   inner-line: none             # a second line inside the cards' edge, a double line with it: none, solid, dashed, dotted
#   ornament: images/corner.svg  # an SVG in a card's lower corner, drawn in currentColor, in the cards' edge colour
#   corner: round                # round, cut, notch, scoop, as large as corners
#   texture: {picture: images/grain.svg, fit: tile}   # an SVG under the cards in currentColor alone, drawn in card-grain; fit: tile, cover
# buttons:
#   shape: rounded               # the buttons of words: rounded, square, pill, cut
# tabs:
#   shape: underline             # the chosen tab: underline, rounded, square, pill, cut
# bars:
#   shape: rounded               # what is measured, as hit points: rounded, square, slanted (a parallelogram, with its fill and notches)
# pips:
#   shape: round                 # the marks of what is counted, as uses: round, square, slanted
# shadows: soft                  # soft, sharp, none, glow
# papers:
#   documents: "#efe2c2"         # the paper of the documents found, the same in both modes: the page writes dark ink on it
#   maps: "#ecdfc0"              # the paper of the maps
# portraits:
#   shape: round                 # round, rounded, square, cut
#   frame: none                  # a frame inside their edge: none, thin, thick, double
style: style.css                 # this folder's style sheet, added over the page's rules: empty until you write in it
# preview: preview.png          # a 1280x800 screenshot of the dashboard in this theme: png, jpg or webp, at most 1000 KB;
#                                # or one for each mode, as { light: preview-light.png, dark: preview-dark.png }
# icons:                         # the page's icons drawn anew: SVGs of paths alone on a grid of 24
#   party: icons/party.svg       # party, scene, combat, journal, world, saves, help, settings, about, packages, menu

# The light page. Required: paper, panel, rule, ink, muted, accent, gold, on-gold, ally, low; the page checks that each reads on what it sits on.
light:
  paper: "#f3f1ec"               # the page's ground
  panel: "#fdfcf9"               # the cards
  rule: "#d6d1c4"                # lines and edges
  ink: "#1e2430"                 # the text
  muted: "#545d6b"               # softer text
  accent: "#2f5d8a"              # links, the focus ring, what is chosen
  gold: "#7a4f12"                # the strong colour: the main button, the player's turn
  on-gold: "#ffffff"             # the words on gold
  ally: "#2e6b3f"                # friends, what is gained
  low: "#a8321f"                 # foes, danger, what is lost
  # panel-2: "#f6f4ef"           # the cards' second tone; else derived from ink and panel
  # float: "#ffffff"             # what floats over the page, menus and tooltips; else derived
  # gold-ink: "#7a4f12"          # gold as text on the cards; else gold, or the accent when gold does not read
  # warn: "#7a4f12"              # warnings; else gold-ink
  # on-low: "#ffffff"            # the words on the danger's button; else the first colour that reads
  # action: "#7a4f12"            # the main action's button, apart from gold; else gold
  # on-action: "#ffffff"         # the words on it; else on-gold, or the first colour that reads on action
  # dice: "#7a4f12"              # the player's dice, apart from gold; else gold
  # on-dice: "#ffffff"           # the numbers on them; else on-gold, or the first colour that reads on dice
  # title-glow: none             # a glow round the titles: a colour, or none
  # card-edge: "#d6d1c4"         # the cards' edge; else rule
  # bar-edge: none               # a line under the top: a colour, or none
  # page-texture: {picture: images/paper.svg, fit: tile}   # a picture under the page; fit: tile, cover
  # bar-texture: {picture: images/band.svg, fit: tile}     # a picture under the top
  # head-picture: {picture: images/crest.svg, fit: cover}  # a picture beside the campaign's name, under no words; not on a phone
  # page-ink: "#d6d1c4"          # the colour the page's texture is drawn in, an SVG that draws in currentColor; else the file's own colours
  # bar-ink: "#d6d1c4"           # the same for the top's texture
  # head-ink: "#2f5d8a"          # the same for the head's picture
  # head-ink-2: "#7a4f12"        # its second ink: what the SVG draws in var(--ink-2)
  # card-grain: "#d6d1c4"        # the colour of the cards' texture; else card-edge
  # shadow: "#1e2430"            # the shadows' colour; else the page's, the accent for glow
  # portrait-frame: "#7a4f12"    # the portraits' frame; else gold; never like low, a foe's ring
  # bar: "#2e6b3f"               # the counters' bars and marks on the sheet; else ally for a bar, accent for marks; the turns and the party's strip keep ally
  # robot-body: "#f4c84c"        # the master's robot, the page's logo: its body
  # robot-trim: "#dcaa32"        # its antenna and ears
  # robot-display: "#192d4d"     # the screen of its face
  # robot-face: "#fff4d5"        # the face on it, which must read on robot-display
  # robot-screen: "#4268b2"      # the master's screen it holds, the co-author's book
  # robot-screen-shade: "#29477f" # that screen's side and its die, the book's cover
  # maps:                        # the maps' own colours on this page, the place's and the world's; without it they are the page's paper and ink
  #   paper: "#f1e6cc"           # the sheet, round the floor of a place; required with ink: every other colour of a map is made of the two
  #   ink: "#3f2f1f"             # the lines, the walls, the names, the letters and numbers at the edges; it must read on paper, floor and land
  #   floor: "#f6ecd6"           # where one walks; else a little off the paper
  #   things: "#dcb47c"          # what stands on the map, as tables, crates and doors, in tones of it; else between ink and floor
  #   water: "#b5d1ea"           # water, on both maps, and a river in a darker tone; else a blue into the floor
  #   land: "#f1e6cc"            # the world's land, its biomes each a breath of their hue on it; else paper
  #   roads: "#3f2f1f"           # the world's roads and paths; else ink

# The dark page: the same keys, its own colours.
dark:
  paper: "#14171d"
  panel: "#1c2129"
  rule: "#343b47"
  ink: "#eceff3"
  muted: "#a7b0bd"
  accent: "#8fb8e3"
  gold: "#e0b45c"
  on-gold: "#14171d"
  ally: "#8fd0a0"
  low: "#ff9580"
  # panel-2: "#21262e"
  # float: "#2a3039"
  # gold-ink: "#e0b45c"
  # warn: "#e0b45c"
  # on-low: "#14171d"
  # action: "#e0b45c"
  # on-action: "#14171d"
  # dice: "#e0b45c"
  # on-dice: "#14171d"
  # title-glow: none
  # card-edge: "#343b47"
  # bar-edge: none
  # page-texture: {picture: images/paper-dark.svg, fit: tile}
  # bar-texture: {picture: images/band-dark.svg, fit: tile}
  # head-picture: {picture: images/crest-dark.svg, fit: cover}
  # page-ink: "#343b47"
  # bar-ink: "#343b47"
  # head-ink: "#8fb8e3"
  # head-ink-2: "#e0b45c"
  # card-grain: "#343b47"
  # shadow: "#000000"
  # portrait-frame: "#e0b45c"
  # bar: "#8fd0a0"
  # robot-body: "#f4c84c"
  # robot-trim: "#dcaa32"
  # robot-display: "#192d4d"
  # robot-face: "#fff4d5"
  # robot-screen: "#4268b2"
  # robot-screen-shade: "#29477f"
  # maps:                        # a dark map with light lines; without it the maps stay light on the dark page
  #   paper: "#0f1216"
  #   ink: "#c9d3df"
  #   floor: "#171c23"
  #   things: "#4f5b6b"
  #   water: "#23496b"
  #   land: "#141a21"
  #   roads: "#c9d3df"

# Variants of the theme's colours, which the player chooses in Settings, under the theme. Each has a name and, for either page, the colours it gives anew:
# any key of light or dark above that is a colour, never a picture, a face or a shape. A name alone is the theme as written above. The first is the one
# shown until the player chooses; each is checked as the two pages are, and one that does not read is not offered.
# variants:
#   - name: As written
#   - name: Sea
#     light: {accent: "#17524e", gold: "#17524e"}
#     dark: {accent: "#7fd6cf", gold: "#7fd6cf"}
`;
}

const styleSheet = `/* This theme's own style sheet, added over the dashboard's rules: theme.yaml names it, style: style.css.
   Its url() name pictures of this folder, written from this file; it never uses @import, and its faces go in theme.yaml's fonts.
   It sets on :root the hooks the page declares, each with its use, in
   https://github.com/stefanocaronia/rpg-engine/blob/main/src/dashboard/style/tokens.css, and reads them without a second default: var(--raise),
   not var(--raise, none); one declared initial keeps each part's own, as var(--button-radius, var(--radius-m)). It styles the parts by the classes the style guide names (docs/dashboard-style.md, Parts). A zone of the page that gives
   itself its own colours has the class retone: a hook tokens.css declares on :root, .retone, as --tinted or --field-ground, this theme sets there too,
   made of tokens where it can, as color-mix(in srgb, var(--accent) 14%, transparent); a zone it recolours itself sets them there too. */
`;

/** The README of a new theme: what it is, how its author sees it, how it is shared. */
function readme(name: string): string
{
    return `# ${name}

A theme of RPG Engine's dashboard: its colours in \`theme.yaml\`, and, if you want, its faces, pictures, icons, a style sheet of its own, and variants of
its colours for the player to choose among.

## See it

\`\`\`
rpg package install <this folder> --link
\`\`\`

Then choose it in the Settings of the dashboard of any campaign on this computer. Linked, it is read from this folder: the dashboard shows each change you save.
While it fails a check it is not offered, and \`rpg package list\` says why; a variant of its colours that fails one is left out alone, and the list names it.

## Show it

Take a screenshot of the dashboard in this theme, 1280×800 at best, save it here as \`preview.png\` and take the # off \`preview\` in \`theme.yaml\`: Settings
and the Packages page show it; without one they show a sample of its colours. One is enough; give one for each mode if you want each shown its own.

## Share it

Put this folder in a GitHub repository with the topic \`rpg-engine-theme\`: the dashboard's Packages page finds it there. Add a licence for the theme, and keep
each face's own licence beside it.
`;
}
