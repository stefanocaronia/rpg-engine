import { contrast, distance, mix } from "./contrast.ts";
import type { ModeColours, ThemeModeName } from "./schema.ts";
import type { ThemeMode } from "./types.ts";

// The pairs of colours the page sets one on the other, the contrast each needs, text 4.5:1 and the focus ring 3:1 on the page, and the colour of the theme to
// change when one does not reach it. The grounds and words the page mixes are measured as it mixes them: an effect's chip, the accent at 14% on the card's
// second tone, its end the muted at 70% with the ink; a list's open row, the same accent on the paper, with its softer words; the player's turn, its softer words
// on-gold at 75%; an ornament may lie under a word in a card's corner; on-low, given or derived, on the danger's button.
const pairs: Pair[] = [
    { ink: "ink", ground: "paper", least: 4.5, change: "ink" },
    { ink: "ink", ground: "panel", least: 4.5, change: "ink" },
    { ink: "ink", ground: "float", least: 4.5, change: "ink" },
    { ink: "muted", ground: "panel", least: 4.5, change: "muted" },
    { ink: "muted", ground: "cell", least: 4.5, change: "muted" },
    { ink: "chip-muted", ground: "chip", least: 4.5, change: "muted" },
    { ink: "accent", ground: "panel", least: 4.5, change: "accent" },
    { ink: "accent", ground: "chip", least: 4.5, change: "accent" },
    { ink: "muted", ground: "open-row", least: 4.5, change: "muted" },
    { ink: "accent", ground: "paper", least: 3, change: "accent" },
    { ink: "on-gold", ground: "gold", least: 4.5, change: "on-gold" },
    { ink: "on-gold-soft", ground: "gold", least: 4.5, change: "on-gold" },
    { ink: "gold-ink", ground: "panel", least: 4.5, change: "gold-ink" },
    { ink: "ally", ground: "panel", least: 4.5, change: "ally" },
    { ink: "low", ground: "panel", least: 4.5, change: "low" },
    { ink: "warn", ground: "panel", least: 4.5, change: "warn" },
    { ink: "ink", ground: "card-edge", least: 4.5, change: "card-edge" },
    // The last button of a confirm that loses something.
    { ink: "on-low", ground: "low", least: 4.5, change: "on-low" },
];

interface Pair
{
    ink: string;
    ground: string;
    least: number;
    change: string;
}

// The pairs a hook adds when a theme uses it: the chosen tab's accent on its tint, and the words of a card on its texture where it is thickest, whose grain
// colour is the one to change.
const tabPairs: Pair[] = [{ ink: "accent", ground: "tab", least: 4.5, change: "accent" }];
const grainPairs: Pair[] = ["ink", "muted", "accent", "gold-ink", "ally", "low", "warn"].map((ink) => ({ ink, ground: "grain", least: 4.5, change: "card-grain" }));

// The words of the main action on its button and the numbers on the player's dice, when a theme gives them apart from the strong colour.
const actionPairs: Pair[] = [{ ink: "on-action", ground: "action", least: 4.5, change: "on-action" }];
const dicePairs: Pair[] = [{ ink: "on-dice", ground: "dice", least: 4.5, change: "on-dice" }];

// The chat's words on its own ground, which is the chat's panel too: the paper with a little gold in the light mode, near black in the dark one (chat.css).
const chatPairs: Pair[] = ["ink", "muted", "accent", "gold-ink", "ally", "low", "warn"].map((ink) => ({ ink, ground: "chat", least: 4.5, change: ink }));

// The maps of a mode that gives them their own colours (D-603): the ink of their lines, names and letters on the paper, on the floor and on the world's land,
// the regions' names in their softer ink, the mark of a thing on its stone, a river on the land.
const mapPairs: Pair[] = [
    { ink: "maps.ink", ground: "maps.paper", least: 4.5, change: "maps.ink" },
    { ink: "maps.ink", ground: "maps.floor", least: 4.5, change: "maps.ink" },
    { ink: "maps.ink", ground: "maps.land", least: 4.5, change: "maps.ink" },
    { ink: "map-region", ground: "maps.land", least: 4.5, change: "maps.ink" },
    { ink: "maps.ink", ground: "map-stone", least: 3, change: "maps.things" },
    { ink: "map-river", ground: "maps.land", least: 3, change: "maps.water" },
];

// What the maps mix of their few colours, as themes/maps.ts does: measured only where a mode gives its maps.
const mapMixes: Record<string, [string, string, number]> = {
    "map-region": ["maps.ink", "maps.land", 0.85],
    "map-stone": ["maps.floor", "maps.things", 0.5],
    "map-river": ["maps.ink", "maps.water", 0.6],
};

/**
 * What does not read in a mode: by colour of the theme to change, the pairs it fails, and the nearest colour that makes them all read without making another
 * pair fail; or, when none does, that one of the colours it sits on or under must change.
 */
export function legibilityProblems(mode: ThemeModeName, given: ThemeMode, hooks: Hooks): string[]
{
    const maps = given.maps;
    // A bar's fill and a mark of the theme's own colour are drawings on the card: 3:1, as the focus ring on the page.
    const barPairs: Pair[] = given.bar === undefined ? [] : [{ ink: "bar", ground: "panel", least: 3, change: "bar" }];
    // The robot's face is a drawing on the screen of its face, the page's logo: 3:1, its own or the page's colours.
    const robotPairs: Pair[] = [{ ink: "robot-face", ground: "robot-display", least: 3, change: "robot-face" }];
    const all = [...pairsOf(hooks), ...barPairs, ...robotPairs, ...(maps === undefined ? [] : mapPairs)];
    // The maps' few colours by the names theme.yaml gives them, what it left out as worked out.
    const ofMaps: Record<string, string> = maps === undefined
        ? {}
        : { "maps.paper": maps["map-paper"], "maps.ink": maps["map-ink"], "maps.floor": maps["map-floor"], "maps.land": maps["m-land"], "maps.things": maps["map-wood"], "maps.water": maps["map-water"] };
    const written: Record<string, string> = {
        ...given.colours,
        "card-edge": given.cardEdge,
        "card-grain": given.cardGrain,
        black: "#000000",
        ...(given.bar === undefined ? {} : { bar: given.bar }),
        ...robotDefaults,
        ...given.robot,
        ...ofMaps,
    };
    const shown = measured(written, mode);
    const failing = all.filter((pair) => !reads(pair, shown));
    const problems = [...new Set(failing.map((pair) => pair.change))].map((change) => {
        const own = failing.filter((pair) => pair.change === change);
        const fails = own.map((pair) => `${pair.ink === change ? "" : `${pair.ink} `}on ${pair.ground} ${shown[pair.ground]} is ${ratioText(shown[pair.ink], shown[pair.ground])}:1`);
        const said = `${mode}: ${change} ${written[change]} does not read: ${fails.join(", ")}, the page needs ${own[0].least}:1`;
        const offered = readingColour(written, change, all, mode);
        const others = [...new Set(all.filter((pair) => pair.change === change).flatMap((pair) => madeOf(pair.ground === change ? pair.ink : pair.ground, mode)))].filter((name) => name !== change);
        return offered === undefined ? `${said}; no one colour reads on ${others.join(" and ")} as they are: change one of those` : `${said}; ${offered} would do`;
    });

    if (!apart(written)) {
        problems.push(`${mode}: ally ${written.ally} and low ${written.low} are too alike; friends and foes must not look the same`);
    }

    if (hooks.frame && distance(given.portraitFrame, written.low) < 60) {
        problems.push(`${mode}: portrait-frame ${given.portraitFrame} and low ${written.low} are too alike; a foe is ringed in low, and every portrait would look like one`);
    }

    return problems;
}

/** The hooks of a theme that add pairs to check: the chosen tab's shape, a texture under the cards, a frame round the portraits, the action and dice of its own. */
export interface Hooks
{
    tabs: string;
    grain: boolean;
    frame: boolean;
    action: boolean;
    dice: boolean;
}

/** The theme's hooks with the main action's words on its button and a die's numbers on it, measured when a mode gives either apart from the strong colour. */
export function hooksOf(hooks: Hooks, asked: ModeColours): Hooks
{
    return { ...hooks, action: asked.action !== undefined || asked["on-action"] !== undefined, dice: asked.dice !== undefined || asked["on-dice"] !== undefined };
}

// The inks the page writes on the paper of the documents and of the maps, copied from tokens.css and world.css, and the contrast each needs: words 4.5:1,
// a mark 3:1. The documents' ruled lines are faint, a texture, and need none.
const paperInks: Record<"documents" | "maps", [string, string, number][]> = {
    documents: [["the documents' ink", "#2f261b", 4.5], ["their notes", "#5c4a30", 4.5], ["their links", "#7a3b16", 4.5], ["their seals", "#9b2f24", 3]],
    maps: [["the maps' ink", "#3f2f1f", 4.5], ["the regions' names", "#5a3f4f", 4.5], ["their marks", "#6b4a5c", 3], ["the rivers", "#3a6d96", 3], ["the party's trail", "#b2361f", 3]],
};

/** What does not read on the paper a theme gives the documents or the maps, the same in both modes, and the nearest paper that reads. */
export function paperProblems(papers: { maps?: string; documents?: string; }): string[]
{
    return (["documents", "maps"] as const).flatMap((kind) => {
        const paper = papers[kind];
        const failing = paper === undefined ? [] : paperInks[kind].filter(([, ink, least]) => contrast(ink, paper) < least);

        if (paper === undefined || failing.length === 0) {
            return [];
        }

        const fails = failing.map(([name, ink, least]) => `${name} ${ink} on it is ${ratioText(ink, paper)}:1, the page needs ${least}:1`).join(", ");
        const offered = [...Array(100).keys()].map((step) => mix("#ffffff", paper, (step + 1) / 100)).find((tried) => paperInks[kind].every(([, ink, least]) => contrast(ink, tried) >= least));
        return [`papers.${kind} ${paper} does not read: ${fails}; the page writes dark on it in both modes, ${offered ?? "#ffffff"} would do`];
    });
}

/** The pairs a theme's colours must pass, with those of the hooks it uses. */
function pairsOf(hooks: Hooks): Pair[]
{
    return [...pairs, ...chatPairs, ...(hooks.tabs === "underline" ? [] : tabPairs), ...(hooks.grain ? grainPairs : []), ...(hooks.action ? actionPairs : []), ...(hooks.dice ? dicePairs : [])];
}

// The colours the page mixes of the theme's: the two each mixes, and how much of the first. A chip, the accent's strongest soft ground (tokens.css's
// --chosen-ground) on a card's second tone, and on the paper under a list's open row; the chosen tab's tint over the page; a card's texture where it is
// thickest, its grain at 30% over the card. The page's style sheet and the theme's custom properties mix them by these numbers, which a test holds together.
export const pageMixes: Record<string, [string, string, number]> = {
    cell: ["ink", "panel", 0.06],
    chip: ["accent", "panel-2", 0.14],
    "open-row": ["accent", "paper", 0.14],
    "chip-muted": ["muted", "ink", 0.7],
    "on-gold-soft": ["on-gold", "gold", 0.75],
    tab: ["accent", "paper", 0.16],
    grain: ["card-grain", "panel", 0.3],
};

// What the page mixes otherwise in each mode: the chat's ground.
const modeMixes: Record<ThemeModeName, Record<string, [string, string, number]>> = {
    light: { chat: ["paper", "gold", 0.88] },
    dark: { chat: ["paper", "black", 0.45] },
};

/** The colours as the page shows them in a mode, those it mixes included. */
function measured(written: Record<string, string>, mode: ThemeModeName): Record<string, string>
{
    const all = { ...pageMixes, ...modeMixes[mode], ...("maps.ink" in written ? mapMixes : {}) };
    return { ...written, ...Object.fromEntries(Object.entries(all).map(([name, [first, second, share]]) => [name, mix(written[first], written[second], share)])) };
}

/** The theme's colours a colour the page shows is made of: itself, or the two it mixes, which a message can name. */
function madeOf(name: string, mode: ThemeModeName): string[]
{
    const mixed = pageMixes[name] ?? modeMixes[mode][name] ?? mapMixes[name];
    return mixed === undefined ? [name] : [mixed[0], mixed[1]].filter((colour) => colour !== "black");
}

/** Whether friends and foes look apart. */
function apart(colours: Record<string, string>): boolean
{
    return distance(colours.ally, colours.low) >= 60;
}

function reads(pair: { ink: string; ground: string; least: number; }, shown: Record<string, string>): boolean
{
    return contrast(shown[pair.ink], shown[pair.ground]) >= pair.least;
}

/** A contrast as the message says it, cut down and never rounded up: 4.497 is 4.49:1, short of 4.5. */
function ratioText(first: string, second: string): string
{
    return (Math.floor(contrast(first, second) * 100) / 100).toFixed(2);
}

/**
 * The colour nearest to the one written, toward white or toward black, that makes every pair it is in read, no pair that read stop reading, and friends and foes
 * that looked apart still look so; undefined when there is none.
 */
function readingColour(written: Record<string, string>, change: string, pairs: Pair[], mode: ThemeModeName): string | undefined
{
    const before = measured(written, mode);
    const readBefore = pairs.filter((pair) => reads(pair, before));
    const apartBefore = apart(written);

    for (let step = 1; step <= 100; step++) {
        for (const toward of ["#000000", "#ffffff"]) {
            const tried = { ...written, [change]: mix(toward, written[change], step / 100) };
            const shown = measured(tried, mode);
            const readsNow = pairs.filter((pair) => pair.change === change).every((pair) => reads(pair, shown)) && readBefore.every((pair) => reads(pair, shown));

            if (readsNow && (!apartBefore || apart(tried))) {
                return tried[change];
            }
        }
    }

    return undefined;
}

// The robot's face and the screen it is drawn on, as tokens.css gives them: the check measures the one against the other where a theme leaves either.
const robotDefaults = { "robot-face": "#fff4d5", "robot-display": "#192d4d" };
