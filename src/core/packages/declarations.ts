// What every package for rpg-engine declares alike, an extension in extension.yaml and a game system in system.yaml (D-502, D-510, D-514): the version of the
// API it is made for, and its icons, widgets and figures, with the same limits.
import { z } from "zod";
import { type CardPage, cardPages, type FigureSize } from "./api.ts";

// The pages a card stands in and the room of a figure, as rpg-engine/page declares them to the packages, for the modules that read a package.
export type { CardPage, FigureSize };

/**
 * The version of the API a package is made for, which its package.json names as rpg-engine.api: the contract its code is given and what its extension.yaml or
 * system.yaml may declare. It goes up with every addition an older engine would refuse or misread, and the engine reads a range (D-515, D-549): 2 added the widgets, 3 an extension's
 * additions to the game system and asking the player, 4 the code in the dashboard's page, 5 one contract for every kind of package, 6 the fields of
 * knowledge of a game system (sheet-knowledge), 7 what a page carries and the pictures of the dashboard's states, 8 where a game system's oracle says yes, 9 a game system's dawn, 10 where a chip stands,
 * 11 dice that explode once, targets of rolls, the sheet a system draws, its counters' looks and the page kit's Counter, 12 the fields a computed field needs,
 * 13 the lists whose entries are pages (page-lists) and what an item opens into (opens), 14 the icons of a text field's values (value-icons), 15 the uses of
 * a turn its marks show (turn-uses shown), 16 a counter of item-columns a system's figure draws (counters' figure, the figure's place sheet), 17 a figure
 * alone as a part of a widget's card ({figure, says}), 18 the words of a page, and the system's pages by name (text, page), 19 a card of a widget drawn
 * only with its data, and the cards of the sheet's rail (rail), 20 who is in the scene, takes turns and attacks (scene's with, order, hostile), what holds a
 * page (inside), whether the player knows it (known), and a card of the Scene before its map (order below 0), 21 a widget's marks on the map of the scene's
 * place (map's marks and areas), 22 a fight's words that start below their share (combat in-words-below), 23 an area the walls screen (screened), a card on
 * the page of a thing (page item) and a card of the Scene before its map as a row on a phone, by its chip or says, 24 the address of a picture of the
 * package's images/ for its page code (image), 25 the things a package adds to a place's map, or the engine's it redraws (square-kinds), which its page
 * code may draw (squares), 26 a lead's figure as its card's backdrop, the card's words over it (backdrop), 27 the page lists of items the formulas read
 * through the containers (deep-lists), what a container holds (capacity) and what a page holds (holds), 28 a card of the sheet that links to one of the
 * system's own pages (sheet-cards pages), whom a package's own page is asked for, by its address (who, choose), its widget's hook asked for them too, and
 * which members of the party keep the sheet (party's sheet); a group's drawing gets its things, their verbs and whose gender it is (items, act, gender),
 * 29 a counter whose points the player adds to a roll asked, before the dice (counters' boosts), 30 what a rest
 * brings back on the items carried (recipes' carried), 31 the decks of cards a package brings (decks/, an item's deck and card),
 * 32 what a form takes from a creature's page (down's forms, with takes and best), 33 the settings
 * an extension adds to the player's (settings), a value that holds until another is chosen (default) and a setting of the player's own words (text), and
 * where on Earth the party is in a real city (party's earth), the player's own time (clock), the credit of a card's data (credit), and a
 * page a package's code creates (create), 34 which opening of a scene is open (scene's id), and a card of the sheet before its groups, in its rail too (order below 0).
 */
export const packageApi = 34;

/**
 * Our game systems (D-513): the name a campaign gives each, which package install takes alone, its package, and what it is; the setup offers them even when
 * npm does not answer. A list of names, as our scope is, never a game's code; Ironsworn joins it once it is playable.
 */
export const ourSystems: readonly { name: string; package: string; title: string; }[] = [
    { name: "5e", package: "@rpgengine/system-5e", title: "compatible with fifth edition, from the SRD" },
];

/** The kinds of package whose API is read. */
type ApiKind = "extension" | "system";

// The oldest API each kind is read at: a system's first is 5, the one contract.
const oldestApi: Record<ApiKind, number> = { extension: 1, system: 5 };

/** Whether this rpg-engine reads a package of this kind made for this version of the API: from the kind's first up to its own. */
export function readsApi(api: number | undefined, kind: ApiKind): boolean
{
    return api !== undefined && Number.isInteger(api) && api >= oldestApi[kind] && api <= packageApi;
}

/** What a package made for a newer API asks of the player, said where it is refused: the Packages page says what then, at the dashboard's chat or in one opened by hand. */
const updateEngine = "rpg-engine must be updated first: ask the player to update it on the Packages page of their dashboard, which then says how to play on with it";

/** What a package made for an API this rpg-engine does not read asks: the engine updated, for a newer API; the package, for an older one or none. */
export function apiRemedy(api: number | undefined): "update-engine" | "update-package"
{
    return api !== undefined && api > packageApi ? "update-engine" : "update-package";
}

/** A package refused for the API it is made for, with that API, for apiRemedy. */
export class ApiRefusal extends Error
{
    readonly api: number | undefined;

    constructor(message: string, api: number | undefined)
    {
        super(message);
        this.api = api;
    }
}

/** Why this rpg-engine does not read a package made for this API, with what to do; undefined when it reads it. */
export function apiProblem(api: number | undefined, kind: ApiKind): string | undefined
{
    if (readsApi(api, kind)) {
        return undefined;
    }

    const range = oldestApi[kind] === packageApi ? `${packageApi}` : `${oldestApi[kind]} to ${packageApi}`;
    const reads = `this rpg-engine reads the API ${range} for ${kind === "system" ? "a game system" : "an extension"}`;
    return api !== undefined && api > packageApi
        ? `it is made for the API ${api}, and ${reads}: ${updateEngine}`
        : `it is made for ${api === undefined ? "no API, as its package.json does not name one in rpg-engine.api" : `the API ${api}`}, and ${reads}: install a newer version of it`;
}

/**
 * The places of the dashboard a widget may stand in (D-502): a chip in the top, a card in the table's column beside the rolls, a card in a page; on each of
 * the party (D-514), under their name on their sheet, in their row of the turns and as the word of their state; or only in the card of a question its
 * package's code asks in (D-507), as the 5e's death save.
 */
export const widgetPlaces = ["top", "side", "page", "person", "card"] as const;

export type WidgetPlace = (typeof widgetPlaces)[number];

/** Where a chip stands (D-502): in the row of the game's world under the sections, as by default, or in the top beside the campaign's name, for the table's own. */
const chipRows = ["row", "top"] as const;

export type ChipRow = (typeof chipRows)[number];

/** A widget as a package declares it (D-502): its name, which its code's hook has, its title, its icon, and where it stands, among the cards in order. */
export interface DeclaredWidget
{
    name: string;
    title: string;
    icon?: string;
    place: WidgetPlace;
    /** Where a chip stands, when its widget says. */
    where?: ChipRow;
    /** The page of a card that stands in one. */
    page?: CardPage;
    /** Its order among the cards of its place, the lowest first; one of the Scene below 0 stands before its map, one of the sheet before its groups, from 0 at the end. */
    order: number;
}

// How many icons, widgets and figures a package may declare, and the longest path of an icon.
const mostIcons = 40;
const mostWidgets = 16;
const mostFigures = 8;
const longestPath = 4000;

/** A name of an icon, a widget or a figure, as weather or sky-rain. */
const ownName = z.string().regex(/^[a-z][a-z0-9-]*$/, "use lowercase letters, digits and hyphens, as sky-rain");

const widgetSchema = z.object({
    title: z.string().trim().min(1).max(40),
    icon: ownName.optional(),
    place: z.enum(widgetPlaces, { error: `a widget's place is ${widgetPlaces.join(", ")}` }),
    where: z.enum(chipRows, { error: `a chip's where is ${chipRows.join(" or ")}` }).optional(),
    page: z.enum(cardPages, { error: `a card's page is ${cardPages.join(", ")}` }).optional(),
    order: z.int().min(-100).max(100).optional(),
}).strict().refine((widget) => (widget.place === "page") === (widget.page !== undefined), {
    error: "a widget in place page names its page (scene, sheet, world or journal), and only one in a page does",
}).refine((widget) => widget.where === undefined || widget.place === "top", {
    error: "only a chip, a widget in place top, says where it stands: row or top",
});

/** The keys of extension.yaml and system.yaml that declare a package's icons, widgets and figures (D-502, D-510). */
export const packagePartsShape = {
    icons: z.record(ownName, z.string().max(longestPath).regex(/^[MmLlHhVvCcSsQqTtAaZz\d\s,.+-]+$/, "an icon is the path of an SVG, as M4 12h16")).optional(),
    widgets: z.record(ownName, widgetSchema).optional(),
    figures: z.record(ownName, z.object({ width: z.int().min(8).max(1280), height: z.int().min(8).max(800), mirror: z.boolean().optional() }).strict()).optional(),
};

/** A package's icons, widgets and figures, as its file declares them. */
interface DeclaredParts
{
    icons?: Record<string, string>;
    widgets?: Record<string, z.infer<typeof widgetSchema>>;
    figures?: Record<string, FigureSize>;
}

/** The issues of a package's icons, widgets and figures beyond their shape: too many, or a widget's icon that is not among the icons. */
export function packagePartsIssues(declared: DeclaredParts, owner: "an extension" | "a game system"): { path: string[]; message: string; }[]
{
    const icons = Object.keys(declared.icons ?? {});
    const widgets = Object.entries(declared.widgets ?? {});
    const many = icons.length > mostIcons || widgets.length > mostWidgets || Object.keys(declared.figures ?? {}).length > mostFigures
        ? [{ path: [], message: `${owner} declares at most ${mostIcons} icons, ${mostWidgets} widgets and ${mostFigures} figures` }]
        : [];
    const strays = widgets.filter(([, widget]) => widget.icon !== undefined && !icons.includes(widget.icon)).map(([name, widget]) => ({
        path: ["widgets", name, "icon"],
        message: `the icon ${widget.icon ?? ""} is not among the icons: add it there`,
    }));
    return [...many, ...strays];
}

/** A package's widgets as the engine keeps them, in the order written, each with its order among the cards. */
export function declaredWidgets(widgets: DeclaredParts["widgets"]): DeclaredWidget[]
{
    return Object.entries(widgets ?? {}).map(([name, widget]) => ({ name, ...widget, order: widget.order ?? 0 }));
}
