import { extname } from "node:path";
import { contrast, isLight, mix, reading } from "./contrast.ts";
import { mapTokens } from "./maps.ts";
import { type ColourName, type ModeColours, requiredColours, robotColours } from "./schema.ts";
import type { ModePictures, ThemeMode } from "./types.ts";

/** What a mode gives that is a colour, those it left out derived: a mode's own, or a variant's over them. */
export function modeColours(asked: ModeColours): Omit<ThemeMode, "pageTexture" | "barTexture" | "headPicture">
{
    const colours = derived(asked);
    const cardEdge = asked["card-edge"] ?? colours.rule;
    return {
        colours,
        cardEdge,
        ...(asked["title-glow"] === undefined || asked["title-glow"] === "none" ? {} : { titleGlow: asked["title-glow"] }),
        ...(asked["bar-edge"] === undefined || asked["bar-edge"] === "none" ? {} : { barEdge: asked["bar-edge"] }),
        cardGrain: asked["card-grain"] ?? cardEdge,
        ...optional("shadow", asked.shadow),
        portraitFrame: asked["portrait-frame"] ?? colours.gold,
        ...optional("bar", asked.bar),
        ...optional("pageInk", asked["page-ink"]),
        ...optional("barInk", asked["bar-ink"]),
        ...optional("headInk", asked["head-ink"]),
        ...optional("headInk2", asked["head-ink-2"]),
        ...(asked.maps === undefined ? {} : { maps: mapTokens(asked.maps, colours) }),
        ...robotOf(asked),
    };
}

export function optional<Key extends string, Value>(key: Key, value: Value | undefined): { [K in Key]?: Value; }
{
    return (value === undefined ? {} : { [key]: value }) as { [K in Key]?: Value; };
}

// The inks of a mode's pictures, each with the picture it draws.
const pictureInks = [["page-ink", "pageTexture", "page-texture"], ["bar-ink", "barTexture", "bar-texture"], ["head-ink", "headPicture", "head-picture"], ["head-ink-2", "headPicture", "head-picture"]] as const;

/** What keeps an ink from its picture, said at `place`, a mode or a variant's: no such picture in the mode, or one that is no SVG, which alone takes an ink. */
export function inkProblems(place: string, asked: Partial<Record<(typeof pictureInks)[number][0], string>>, pictures: ModePictures): string[]
{
    return pictureInks.flatMap(([ink, held, key]) => {
        const picture = pictures[held]?.picture;

        if (asked[ink] === undefined) {
            return [];
        }

        return picture === undefined
            ? [`${place}.${ink}: the mode gives no ${key} to draw in it; give its ${key}, or take ${ink} away`]
            : extname(picture).toLowerCase() === ".svg"
            ? []
            : [`${place}.${ink}: ${key}'s picture ${picture} is no SVG; an ink colours an SVG that draws in currentColor`];
    });
}

/** The robot's colours a mode gives, none where it gives none. */
function robotOf(asked: ModeColours): Pick<ThemeMode, "robot">
{
    const given = Object.fromEntries(robotColours.flatMap((name) => (asked[name] === undefined ? [] : [[name, asked[name]]])));
    return Object.keys(given).length === 0 ? {} : { robot: given };
}

/** The colours a mode left out, from those it gave, as the page derives its own. */
function derived(given: ModeColours): Record<ColourName, string>
{
    const goldReads = contrast(given.gold, given.panel) >= 4.5;
    const panelTwo = given["panel-2"] ?? mix(given.ink, given.panel, 0.04);
    return {
        ...Object.fromEntries(requiredColours.map((name) => [name, given[name]])) as Record<(typeof requiredColours)[number], string>,
        "panel-2": panelTwo,
        float: given.float ?? (isLight(given.panel) ? "#ffffff" : mix("#ffffff", given.panel, 0.08)),
        "gold-ink": given["gold-ink"] ?? (goldReads ? given.gold : given.accent),
        warn: given.warn ?? given["gold-ink"] ?? (goldReads ? given.gold : given.accent),
        "on-low": given["on-low"] ?? wordsOn(given.low, ["#ffffff", given["on-gold"], given.ink, given.paper]),
        action: given.action ?? given.gold,
        "on-action": given["on-action"] ?? (given.action === undefined ? given["on-gold"] : wordsOn(given.action, [given["on-gold"], given.ink, given.paper, "#ffffff"])),
        dice: given.dice ?? given.gold,
        "on-dice": given["on-dice"] ?? (given.dice === undefined ? given["on-gold"] : wordsOn(given.dice, [given["on-gold"], given.ink, given.paper, "#ffffff"])),
    };
}

/** The first of these colours that reads on the ground, text's 4.5:1, else the one that reads best: the words on a button of that colour. */
function wordsOn(ground: string, candidates: string[]): string
{
    return reading(ground, candidates);
}
