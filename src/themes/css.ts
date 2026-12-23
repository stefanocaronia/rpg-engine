// The CSS of a theme, written by the engine alone: its faces, then one layer, theme, of custom properties and nothing else, which the page's rules read; and
// in the layer guarantees, the colours its focus ring and tooltip draw with.
import { pathInAddress } from "../core/paths.ts";
import { mix } from "./contrast.ts";
import { pageMixes } from "./legibility.ts";
import type { ThemeModeName } from "./schema.ts";
import type { Theme, ThemeMode, ThemeTexture } from "./types.ts";

// What follows a theme's face, always: a Latin face has no Arabic or Japanese letters, and the page's own faces have.
const textFaces = `system-ui, -apple-system, "Segoe UI", sans-serif`;
const storyFaces = `"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
const titleCases = { "as-written": "none", capitals: "uppercase", "small-capitals": "none" };

// A shape as a corner: its radius and the shape CSS gives it; a cut corner is 8 px of bevel, where the browser draws one, else a round corner.
const shapeCorners = { rounded: undefined, square: ["0", "round"], pill: ["999px", "round"], cut: ["8px", "bevel"] } as const;
const cardCorners = { round: "round", cut: "bevel", notch: "notch", scoop: "scoop" } as const;

// The portraits' shapes: their corner and the rim of their glass, which is round only on a round coin.
const portraitCorners = { round: undefined, rounded: ["22%", "round"], square: ["4px", "round"], cut: ["28%", "bevel"] } as const;

// The inks the page draws on the documents' paper and the maps', as tokens.css gives them: their folds, rules and grids are a little of it on the paper the theme gives.
const documentInk = "#2f261b";
const mapInk = "#3f2f1f";

/** The CSS of a theme: its @font-face rules, the layer theme with the values of both modes, the colours of the guarantees; its files at this address, such as /theme. */
export function themeCss(theme: Theme, address: string): string
{
    const at = (file: string): string => `${address}/${pathInAddress(file)}`;
    const faces = theme.fonts.map((font) => `@font-face { font-family: "${font.family}"; src: url("${at(font.file)}"); font-weight: ${font.weight}; font-display: swap; }`);
    const common = [
        ...face("--font", theme.textFont, textFaces),
        ...face("--title-font", theme.titleFont, textFaces),
        ...face("--serif", theme.storyFont, storyFaces),
        ...(theme.storySize === undefined ? [] : [`--story-scale: ${theme.storySize};`]),
        `--number-font: ${theme.numberFont === "title" ? "var(--title-font)" : "var(--font)"};`,
        ...corners(theme.corners),
        ...(theme.titleCase === undefined ? [] : [`--title-case: ${titleCases[theme.titleCase]};`, `--title-variant: ${theme.titleCase === "small-capitals" ? "small-caps" : "normal"};`]),
        ...(theme.titleSpacing === undefined ? [] : [`--title-spacing: ${theme.titleSpacing}em;`]),
        ...(theme.innerLine === undefined ? [] : [`--card-inner-line: ${theme.innerLine};`]),
        ...(theme.cardCorner === undefined || theme.cardCorner === "round" ? [] : [`--card-corner: ${cardCorners[theme.cardCorner]};`]),
        ...shape("--button", theme.buttonShape),
        ...tabs(theme.tabShape),
        ...bars(theme.barShape),
        ...pips(theme.pipShape),
        ...papers(theme.papers),
        ...portraits(theme),
        // The mix the page's own look trades for a tint of its own (tokens.css), back for every theme.
        `--chosen-ground: color-mix(in srgb, var(--accent) ${percent(pageMixes.chip)}%, transparent);`,
    ];
    const modes = modeNames.flatMap((mode) => withZones(root(mode), [`color-scheme: ${mode};`, ...modeValues(theme, theme.modes[mode], mode, at)]));
    // Each variant, where the page names it on its root: what it changes of its mode, and nothing where it changes nothing.
    const variants = theme.variants.flatMap((variant) =>
        modeNames.flatMap((mode) => {
            const lines = overMode(modeValues(theme, theme.modes[mode], mode, at), modeValues(theme, variant.modes[mode], mode, at));
            return lines.length === 0 ? [] : withZones(root(mode, variant.id), lines);
        })
    );
    return [...faces, `@layer theme {\n${[...withZones(":root", common), ...modes, ...variants].join("\n")}\n}`, `@layer guarantees {\n${guarded(theme).join("\n")}\n}`, ""].join("\n");
}

const modeNames = ["light", "dark"] as const;

// The hooks made of other tokens, which tokens.css works out again in each zone with the class retone: a theme that gives one gives it there too, or the
// page's own would stand in the zone.
const zoned = new Set(["--tinted", "--tinted-edge", "--chosen-ground", "--chosen-edge", "--chosen-bar", "--cell", "--card-edge", "--tab-bar", "--field-edge", "--field-ground"]);

/** The block of a theme's values, and after it the block of those a zone with the class retone works out again, for the zones under this selector. */
function withZones(selector: string, lines: string[]): string[]
{
    const again = lines.filter((line) => zoned.has(line.slice(0, line.indexOf(":"))));
    return [block(selector, lines), ...(again.length === 0 ? [] : [block(`${selector} .retone`, again)])];
}

/** The page's root in a mode, and in a variant of the theme when the page names one, by its id. */
function root(mode: ThemeModeName, variant?: string): string
{
    return `:root[data-theme="${mode}"]${variant === undefined ? "" : `[data-theme-variant="${variant}"]`}`;
}

/**
 * A variant's values over its mode's: those that differ, and each the mode sets and the variant does not, as a glow it puts out, back to what the page's own
 * layers give.
 */
function overMode(mode: string[], variant: string[]): string[]
{
    const token = (line: string): string => line.slice(0, line.indexOf(":"));
    const set = new Set(variant.map(token));
    return [...variant.filter((line) => !mode.includes(line)), ...mode.filter((line) => !set.has(token(line))).map((line) => `${token(line)}: revert-layer;`)];
}

/**
 * The colours the focus ring and the tooltip draw with, the theme's, in the layer guarantees: on every element and !important, as guarantees.css sets the
 * page's own, so that no rule of a theme's own style sheet changes them (D-575); a variant's, where they differ from its mode's.
 */
function guarded(theme: Theme): string[]
{
    const values = ({ colours }: ThemeMode): string[] => Object.entries({ accent: colours.accent, ink: colours.ink, paper: colours.paper, gold: colours.gold }).map(([name, value]) => `--guard-${name}: ${value} !important;`);
    const everywhere = (selector: string): string => `${selector}, ${selector} *`;
    const variants = theme.variants.flatMap((variant) =>
        modeNames.flatMap((mode) => {
            const own = values(variant.modes[mode]).filter((line) => !values(theme.modes[mode]).includes(line));
            return own.length === 0 ? [] : [block(everywhere(root(mode, variant.id)), own)];
        })
    );
    return [...modeNames.map((mode) => block(everywhere(root(mode)), values(theme.modes[mode]))), ...variants];
}

function modeValues(theme: Theme, given: ThemeMode, mode: ThemeModeName, at: (file: string) => string): string[]
{
    const ornament = (mirrored: boolean): string => `url("${at(theme.ornament ?? "")}?ink=${encodeURIComponent(given.cardEdge)}${mirrored ? "&mirrored" : ""}")`;
    return [
        ...Object.entries(given.colours).map(([name, value]) => `--${name}: ${value};`),
        `--cell: color-mix(in srgb, var(--ink) ${percent(pageMixes.cell)}%, var(--panel));`,
        `--glow: color-mix(in srgb, ${given.colours.accent} ${mode === "light" ? 10 : 22}%, transparent);`,
        // The dice and the coins of the set Theme: the theme's dice, the strong colour unless it gives them apart, with their words for the numbers.
        `--dice-body: ${given.colours.dice};`,
        `--dice-ink: ${given.colours["on-dice"]};`,
        `--card-edge: ${given.cardEdge};`,
        ...(given.titleGlow === undefined ? [] : [`--title-glow: 0 0 1px ${given.titleGlow}, 0 0 9px color-mix(in srgb, ${given.titleGlow} 70%, transparent);`]),
        ...(given.barEdge === undefined ? [] : [`--bar-edge: ${given.barEdge};`]),
        ...texture("--page-texture", given.pageTexture, at, given.pageInk),
        ...texture("--bar-texture", given.barTexture, at, given.barInk),
        ...texture("--head-picture", given.headPicture, at, given.headInk, given.headInk2),
        ...(given.headPicture === undefined ? [] : [`--head-picture-shown: "";`]),
        ...(theme.ornament === undefined ? [] : [`--card-ornament: ${ornament(false)};`, `--card-ornament-mirrored: ${ornament(true)};`]),
        ...cardTexture(theme.cardTexture, given.cardGrain, at),
        ...shadows(theme.shadows, given, mode),
        ...(theme.portraitFrame === undefined || theme.portraitFrame === "none" ? [] : [`--portrait-frame: ${frame(theme.portraitFrame, given.portraitFrame)};`]),
        // The counters' own colour on the sheet, where the mode gives one: their bars and their marks, never where a bar says whose side one is on.
        ...(given.bar === undefined ? [] : [`--bar-fill: ${given.bar};`]),
        // The maps' own colours where the mode gives them: the place's map and the world's read each by its name.
        ...Object.entries(given.maps ?? {}).map(([name, value]) => `--${name}: ${value};`),
        // The robot's colours where the mode gives them, each its hook.
        ...Object.entries(given.robot ?? {}).map(([name, value]) => `--${name}: ${value};`),
    ];
}

function percent(mixed: [string, string, number]): number
{
    return Math.round(mixed[2] * 100);
}

function face(token: string, family: string | undefined, after: string): string[]
{
    return family === undefined ? [] : [`${token}: "${family}", ${after};`];
}

/** The page's scale of corners, from a card's: a tooltip's a third of it, a button's half, a chip's two thirds, the banner's a third more. */
function corners(card: number | undefined): string[]
{
    if (card === undefined) {
        return [];
    }

    const scale = { xs: card / 3, s: card / 2, m: (card * 2) / 3, l: card, xl: (card * 4) / 3 };
    return Object.entries(scale).map(([step, value]) => `--radius-${step}: ${Math.round(value)}px;`);
}

/** The corner of a kind of control, the page's own while the theme leaves it rounded. */
function shape(token: string, given: Theme["buttonShape"]): string[]
{
    const corner = given === undefined ? undefined : shapeCorners[given];
    return corner === undefined ? [] : [`${token}-radius: ${corner[0]};`, `${token}-corner: ${corner[1]};`];
}

/** The chosen tab: the page's bar under it, or a tint of the accent over the page, in the shape asked. */
function tabs(given: Theme["tabShape"]): string[]
{
    if (given === undefined || given === "underline") {
        return [];
    }

    const corner = shapeCorners[given] ?? ["var(--radius-m)", "round"];
    return [`--tab-radius: ${corner[0]};`, `--tab-corner: ${corner[1]};`, `--tab-chosen: color-mix(in srgb, var(--accent) ${percent(pageMixes.tab)}%, var(--paper));`, `--tab-bar: transparent;`];
}

// How far a slanted bar and a row of slanted marks lean, in degrees, toward the end at their top, the other way on a page that reads right to left: a bar,
// a few pixels tall, leans more to show it. And a slanted mark's size, taller than wide, with more room between two.
const slant = { bar: 25, pip: 12 };

/** A counter's bar or track: the page's rounded ends while the theme leaves them, square ends, or slanted ones, the whole bar a parallelogram with its fill and notches. */
function bars(given: Theme["barShape"]): string[]
{
    return given === undefined || given === "rounded" ? [] : [`--bar-radius: 0;`, ...slanted("--bar", slant.bar, given === "slanted")];
}

/**
 * The marks of what is counted: the page's circles while the theme leaves them, squares, or slanted ones. The marks of what goes against stay apart by shape
 * as well as colour: round and upright among squares, as they are square among circles.
 */
function pips(given: Theme["pipShape"]): string[]
{
    return given === undefined || given === "round"
        ? []
        : [`--pip-radius: 0;`, `--pip-bad-radius: 50%;`, ...slanted("--pip", slant.pip, given === "slanted"), ...(given === "slanted" ? [`--pip-width: 10px;`, `--pip-height: 14px;`, `--pip-gap: 4px;`] : [])];
}

function slanted(token: string, degrees: number, is: boolean): string[]
{
    return is ? [`${token}-skew: skewX(-${degrees}deg);`, `${token}-skew-rtl: skewX(${degrees}deg);`] : [];
}

/** The paper of the documents, with its folds and rules drawn of its ink; and the land of the maps, a place's floor and grid and the world's fog drawn of it. */
function papers(given: Theme["papers"]): string[]
{
    return [
        ...(given.documents === undefined ? [] : [`--doc-paper: ${given.documents};`, `--doc-fold: ${mix(documentInk, given.documents, 0.12)};`, `--doc-rule: ${mix(documentInk, given.documents, 0.3)};`]),
        ...(given.maps === undefined
            ? []
            : [`--m-land: ${given.maps};`, `--map-paper: ${given.maps};`, `--map-floor: ${mix("#ffffff", given.maps, 0.3)};`, `--map-grid: ${mix(mapInk, given.maps, 0.2)};`, `--map-fog: ${mix(mapInk, given.maps, 0.15)};`]),
    ];
}

/** The portraits' corner and their glass's rim, which only a round coin has. */
function portraits(theme: Theme): string[]
{
    const corner = theme.portraitShape === undefined ? undefined : portraitCorners[theme.portraitShape];
    return corner === undefined ? [] : [`--portrait-radius: ${corner[0]};`, `--portrait-corner: ${corner[1]};`, `--portrait-rim: linear-gradient(transparent, transparent);`];
}

/** A frame inside a portrait's edge, over the picture: one line, a thick one, or two with a dark line between them. */
function frame(kind: "thin" | "thick" | "double", colour: string): string
{
    return {
        thin: `inset 0 0 0 2px ${colour}`,
        thick: `inset 0 0 0 4px ${colour}`,
        double: `inset 0 0 0 1.5px ${colour}, inset 0 0 0 3px rgb(0 0 0 / 0.55), inset 0 0 0 4.5px ${colour}`,
    }[kind];
}

/** The cards' texture, drawn by the page in the grain's colour, faint under the card's own colour: 30% where it is thickest, which the check measures. */
function cardTexture(given: ThemeTexture | undefined, grain: string, at: (file: string) => string): string[]
{
    if (given === undefined) {
        return [];
    }

    const veil = "linear-gradient(color-mix(in srgb, var(--panel) 70%, transparent), color-mix(in srgb, var(--panel) 70%, transparent))";
    const place = given.fit === "cover" ? "center / cover no-repeat" : "0 0 / auto repeat";
    return [`--card-texture-layer: ${veil}, url("${at(given.picture)}?ink=${encodeURIComponent(grain)}&texture") ${place};`];
}

/**
 * The shadows of whatever lifts, of the colour the mode gives or the page's: soft as the page's own, sharp as a cut-out laid on the page, none, or a glow
 * all round; what lifts most, what floats, the most.
 */
function shadows(kind: Theme["shadows"], given: ThemeMode, mode: ThemeModeName): string[]
{
    if (kind === undefined || (kind === "soft" && given.shadow === undefined)) {
        return [];
    }

    const colour = given.shadow ?? (kind === "glow" ? given.colours.accent : mode === "light" ? "#182c4c" : "#000000");
    const of = (share: number): string => `color-mix(in srgb, ${colour} ${share}%, transparent)`;
    const shadow = {
        soft: {
            lift: `0 1px 2px ${of(mode === "light" ? 8 : 30)}${mode === "light" ? "" : ", inset 0 1px 0 rgb(255 255 255 / 0.05)"}`,
            raise: `0 6px 18px -10px ${of(mode === "light" ? 35 : 60)}`,
            up: `0 -6px 18px -12px ${of(35)}`,
            overlay: `0 14px 32px -12px ${of(45)}, 0 3px 8px -3px ${of(25)}`,
        },
        sharp: { lift: `1px 1px 0 ${of(30)}`, raise: `3px 3px 0 ${of(22)}`, up: `0 -3px 0 ${of(22)}`, overlay: `5px 5px 0 ${of(35)}` },
        none: { lift: "0 0 0 transparent", raise: "0 0 0 transparent", up: "0 0 0 transparent", overlay: "0 0 0 transparent" },
        glow: { lift: `0 0 0 1px ${of(18)}`, raise: `0 0 16px -4px ${of(55)}`, up: `0 -4px 16px -6px ${of(45)}`, overlay: `0 0 28px -6px ${of(65)}, 0 0 0 1px ${of(35)}` },
    }[kind];
    return [`--lift: ${shadow.lift};`, `--raise: ${shadow.raise};`, `--raise-up: ${shadow.up};`, `--overlay: ${shadow.overlay};`];
}

/** A picture under the page or the top, or at the head: as its file is, or drawn in the mode's inks, what it draws in currentColor in the first, in var(--ink-2) in the second. */
function texture(token: string, given: ThemeTexture | undefined, at: (file: string) => string, ink?: string, second?: string): string[]
{
    if (given === undefined) {
        return [];
    }

    const inks = [ink === undefined ? "" : `ink=${encodeURIComponent(ink)}`, second === undefined ? "" : `ink2=${encodeURIComponent(second)}`].filter((part) => part !== "");
    return [`${token}: url("${at(given.picture)}${inks.length === 0 ? "" : `?${inks.join("&")}`}");`, `${token}-size: ${given.fit === "cover" ? "cover" : "auto"};`, `${token}-repeat: ${given.fit === "cover" ? "no-repeat" : "repeat"};`];
}

function block(selector: string, lines: string[]): string
{
    return `    ${selector} {\n${lines.map((line) => `        ${line}`).join("\n")}\n    }`;
}
