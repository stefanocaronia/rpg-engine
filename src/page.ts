// The types of rpg-engine/page (D-510): what a package's page code gets from the dashboard to draw its figures inside the dashboard's own frame. In the
// page, rpg-engine/page is the dashboard's kit, its components and its style sheet, given with the dashboard's own Preact.
import type { ComponentChildren, ComponentType, JSX } from "preact";
import type { CodeCardPage, CounterFigureData, DieTone, FigureSize, Track, WidgetText, WidgetValue } from "./core/packages/api.ts";

export { type CardPage, cardPages, type CodeCardPage, type CounterFigureData, type DieTone, type FigureSize, type Track, type WidgetText, type WidgetValue } from "./core/packages/api.ts";

/**
 * Where a figure is drawn: a chip in the top, a card beside the rolls, a card in a page, a roll's card, the panel on someone of the party (D-516), or a
 * cell of an item's row on the sheet, where a system's figure draws a counter and gets a CounterFigureData.
 */
export type FigurePlace = "top" | "side" | "page" | "ask" | "person" | "sheet";

/**
 * The part a figure draws in place of the dashboard's own, its words translated: what the dashboard says of it to a screen reader. A figure part alone has
 * only its says, if any: without it, the figure says its own words. A lead's with backdrop fills its whole card, under the card's words (API 26): it draws
 * no words, and keeps what it shows where the head's veil and the lead's leave it seen.
 */
export type FigurePart = { track: Track; } | { lead: WidgetText; icon?: string; value?: WidgetValue; tone?: DieTone; backdrop?: true; } | { figure: string; says?: WidgetText; };

/** What every drawing of a package gets (D-510, D-511): its words and numbers in the dashboard's language, its direction, theme and motion, its commands. */
export interface PageProps
{
    /** The package's words in the dashboard's language, its {names} filled. */
    words(text: string, values?: Record<string, string | number>): string;
    /** A number as the dashboard's language writes it. */
    number(value: number): string;
    language: string;
    dir: "ltr" | "rtl";
    theme: "light" | "dark";
    reducedMotion: boolean;
    /** Runs a command of the package marked player, as the player: what it said (D-510); one marked readOnly tells the master nothing. */
    run(command: string, input?: Record<string, unknown>): Promise<string>;
    /** A field of the game system's sheet as the dashboard names it in its language, as PF for hp in Italian. */
    field(name: string): string;
    /** The same field's name in full, as a roll and the screen reader say it, as Punti ferita for hp in Italian; its short name where the system gives no other. */
    fieldName(name: string): string;
    /**
     * Throws a number of someone's sheet for fun, as a click on it does: the same dice and rules, in the dashboard's tray, never logged, "Free roll · not logged".
     * The field, or the one shown beside it, as dex-mod by dex; an entry of a list worked out entry by entry as list/entry, as languages/Italian. Who is the
     * player character when not named. Whether the sheet rolls that number.
     */
    freeRoll(field: string, who?: string): Promise<boolean>;
    /** The address of a picture of the package's own images/ folder, by its file's name, as a widget's image part shows it (API 24). */
    image(file: string): string;
}

/** What the component of a figure gets (D-510). */
export interface FigureProps extends PageProps
{
    /** Its name, as its extension.yaml or system.yaml declares it. */
    name: string;
    /** What the widget's hook gave for the page code: in a roll's card, as it is after the dice, given once they land; in place sheet, a CounterFigureData. */
    data: unknown;
    /** The data it drew before, once what it draws changed: in a roll's card, before the dice; for the figure to move from it. */
    before?: unknown;
    /** The part it draws, when it stands for one. */
    part?: FigurePart;
    place: FigurePlace;
    size: FigureSize;
}

/** A card a package puts in a page of the dashboard (D-511): its title and icon (a path on a grid of 24) in the dashboard's frame, its order, its inside. */
export interface PageCard
{
    /** One of cardPages, or item: the page of a thing in World, the card about the thing it shows (API 23). */
    page: CodeCardPage;
    title: string;
    icon?: string;
    order?: number;
    /**
     * One of its package's widgets, whose hook gives the card its data, for the character the card shows (D-514): the card is then its widget's, drawn only
     * once its hook gives data for them, never while it comes or when it gives nothing.
     */
    widget?: string;
    /** On the sheet alone: the card at the end of the sheet's rail, the narrow column of its short groups, rather than at the end of the page. */
    rail?: boolean;
    draw: ComponentType<PageCardProps>;
}

/**
 * What a package's card in a page gets: its name and page; as who, on the sheet whose sheet it is, in the Scene the player character in front, on the page of
 * a thing that thing (API 23); what the page shows there.
 */
export interface PageCardProps extends PageProps
{
    name: string;
    page: CodeCardPage;
    who?: string;
    /** On the sheet the character shown, in the Scene their place, as the dashboard's view gives them. */
    view?: unknown;
    /** The data its widget's hook gives for who, when the card names a widget: always there then, as the card is drawn only with it. */
    data?: unknown;
}

/** A page of a package's own (D-511), at #/pkg/<package>/<name>, linked from its row in Packages: its title and icon in the page's head, its whole inside. */
export interface OwnPage
{
    title: string;
    icon?: string;
    /**
     * Where the dashboard's navigation has it (D-512): a tab beside Party, Scene, Journal and World, for what is central to a game, as a system's spells;
     * the menu, the default, in the menu of the packages' icon at the top.
     */
    nav?: "tab" | "menu";
    /** One of its package's widgets, whose hook gives the page its data (D-514). */
    widget?: string;
    draw: ComponentType<OwnPageProps>;
}

/** What a package's own page gets. */
export interface OwnPageProps extends PageProps
{
    name: string;
    /** The data its widget's hook gives, once it came, when the page names a widget. */
    data?: unknown;
    /** Whom the page is asked for, by name, as its address says, as #/pkg/<package>/<name>/Ettore from a card of the sheet (API 28): none when it says no one. */
    who?: string;
    /** Shows the page for another, writing whom in its address in place, with no step in the history: a reload keeps it, Back leaves the page (API 28). */
    choose(who: string): void;
}

/**
 * What the component that draws the whole inside of a roll's card gets (D-510): a figure's props, and the question's buttons it draws with the dashboard's
 * components, the dashboard keeping the question and the field for the player's own words.
 */
export interface BodyProps extends FigureProps
{
    /** The widget's parts, its words translated. */
    parts: unknown[];
    /** The dice of a rest the card asks (ASK-14), as they stand: its buttons are then a die of each counter, in their order, and last the one that ends it. */
    rest?: RestDice;
    /** The last roll made from it, once its dice landed: its total, its faces, and how it went against its target, when the roll had one (ASK-16). */
    rolled?: { total: number; faces: number[]; target?: RolledTarget; };
    /** The question's buttons, as the kit's Choices draws them. */
    buttons: CardButton[];
    /** The question a die asks over the buttons, as "A 1 came up: reroll?", when it is not the card's title. */
    prompt?: string;
    /** The rule under the buttons, in a line. */
    rule?: string;
    /** What the roll asked must reach, before the dice (ASK-16). */
    target?: AskedTarget;
    /** The button pressed, while its answer goes: the others wait. */
    sent?: number;
    /** The call that asked in it is over: no buttons, and its outcome. */
    ended: boolean;
    /** Answers the question with one of its buttons, by its place among them. */
    answer(button: number): void;
}

/**
 * What a roll must reach, as the dashboard may show it before the dice (ASK-16): behind the screen only that there is one, `screened`; else its comparison,
 * its number, the natural faces that decide alone, and the field of who rolls the number was read from, which is always shown.
 */
export type AskedTarget = { screened: true; } | { operator: ">=" | ">" | "<" | "<="; value: number; faces: { face: number; succeeds: boolean; }[]; field?: string; };

/**
 * How a roll went against its target (ASK-16): `met`, whether it reached it, and `natural`, the face that decided alone; behind the screen only these, with
 * `screened`; else the target too.
 */
export type RolledTarget = { met: boolean; natural?: number; screened: true; } | ({ met: boolean; natural?: number; } & Exclude<AskedTarget, { screened: true; }>);

/** The map's materials an element of a drawing on the map takes, as a stroke of square-kinds, never a colour: line is an outline alone; bodywork, a car's paint, one of four by tone. */
export type MapMaterial = "wood" | "dark-wood" | "stone" | "metal" | "cloth" | "glass" | "paint" | "leaf" | "water" | "fire" | "paper" | "ink" | "line" | "bodywork";

/**
 * What the component that draws a kind of square gets: it draws SVG on a viewBox of the kind's box, 20 a metre, front at the top, one a footprint for a kind
 * with a size, else one a square, the dashboard turning it where it lies; the squares that one takes, as A1, none in the key; its tone, 0 to 3, the next for
 * the next of a row, as the engine's cars; and material(name), the classes of an element in that material, the map's ink round it, in the map's colours
 * of each theme and mode. It throws for a name that is not one.
 */
export interface SquareProps extends PageProps
{
    kind: string;
    box: [number, number];
    squares: string[];
    tone: number;
    material(name: MapMaterial): string;
}

/** What the component of a group of the sheet gets: the group's name in system.yaml and its title in the dashboard's language, whose sheet it is, and its values. */
export interface GroupProps extends PageProps
{
    name: string;
    title: string;
    who: string;
    /** Whose sheet it is: their gender, as their page says it, for a drawing of them (API 28); none when it does not say. */
    gender?: "male" | "female" | "other";
    /** Its values as the dashboard has them, in the order of the sheet: each field, its text, a counter's value, what is beside it, its roll. */
    values: SheetNumber[];
    /**
     * A value of the same sheet by its field, wherever the sheet shows it, in this group or another, as that group has it; for a field shown beside another,
     * as dex-now by dex, its field and its text there. Undefined for a field the sheet does not show.
     */
    value(field: string): SheetNumber | undefined;
    /**
     * The things of a group that lists them, as the weapons of the attacks, in the order of the sheet: each its name (its page's), its values, whether it is
     * equipped, the icon of its kind by value-icons (API 28).
     */
    items?: SheetThing[];
    /** Throws one of its numbers for fun, as a click on it does: by its field, the one beside it, or list/entry; a thing's, by its name; whether the sheet rolls it. */
    roll(field: string, item?: string): boolean;
    /**
     * A thing of the group as its name acts on the sheet (API 28): the words of its verbs, as its tooltip says them, and what opens its card with them from the
     * element pressed, as a click on its name does; undefined where the page has no actions, as for an author.
     */
    act(item: string): { verbs: string[]; open(from: HTMLElement): void; } | undefined;
    /** The check the master asks now that one of its numbers answers, as the dashboard lights it, and what answers it; undefined when none asks it. */
    asked(field: string): { check: string; dice: string; answer(): void; } | undefined;
    /**
     * How each of its numbers is made, by field, in the dashboard's words, as the tooltips say: "dex 6", "Brawling 4 in skills"; a thing's, by its name and
     * the field, as "Rifle/attack".
     */
    explain(): Promise<Record<string, string[]>>;
}

/** A thing a group of the sheet lists, as a weapon of the attacks (API 28). */
export interface SheetThing
{
    item: string;
    values: SheetNumber[];
    equipped?: boolean;
    /** The icon of its kind by the system's value-icons: the d of a path on a grid of 24. */
    icon?: string;
}

/**
 * A value of the sheet as the dashboard has it: its field and kind, its text as the chat gives it, a counter with its limits, a list's names, what is shown
 * beside it and its field, as dex-now by dex, its marks; the free roll the sheet offers; for a list worked out entry by entry, each entry with its number,
 * value, text, what it comes from and its roll. The shape the dashboard reads; fields it does not name here may come and go.
 */
export interface SheetNumber
{
    field: string;
    kind?: string;
    text: string;
    counter?: { value: number; max?: number; min?: number; };
    /** How the system says a counter is drawn, whatever its size: as marks, up to twenty, or as a bar. */
    look?: "marks" | "bar";
    items?: string[];
    /** The icon the system gives this value of a text field in value-icons, as an alignment's: the d of a path on a grid of 24. */
    icon?: string;
    /** A thing's counter the system draws with a figure of its page module, as a magazine: the figure's name and what it gets (API 28). */
    figure?: { name: string; data: CounterFigureData; };
    beside?: string;
    besideField?: string;
    marks: number;
    roll?: { notation: string; dice: number[]; modifier: number; odds?: { better: string[]; worse: string[]; }; };
    entries?: { item: string; number?: number; value: number; text: string; from: string[]; roll?: SheetNumber["roll"]; }[];
    /** For the counter a fight follows: where the system's thresholds start on it, each with its rule, which its bar marks with a notch. */
    thresholds?: { value: number; rule: string; }[];
    /** For the same counter: how it stands in the system's words, as hurt; low past their half, down at the last. */
    state?: { word: string; wound?: "low" | "down"; };
}

/**
 * The dice of a rest the player spends one at a time (ASK-14): whose they are; each counter of dice with its die and what a die adds; the counter they give to
 * as it was at the question and as it is; the dice rolled so far, each by the id of its roll.
 */
export interface RestDice
{
    who: string;
    dice: { field: string; sides: number; value: number; max: number; adds: number; }[];
    gives: { field: string; from: number; value: number; max?: number; };
    rolls: { id: string; field: string; face: number; adds: number; total: number; }[];
}

/** A button of a question: its name, the note after it, its dice when it rolls; danger when what it does loses something, as "it resets". */
export interface CardButton
{
    name: string;
    note?: string;
    dice?: string;
    danger?: boolean;
}

/**
 * The default export of a package's page module (D-510, D-511): by name, the components of its figures (declared in its extension.yaml or system.yaml) and of its cards'
 * insides, its cards in the dashboard's pages and its own pages.
 */
export interface PageModule
{
    figures?: Record<string, ComponentType<FigureProps>>;
    bodies?: Record<string, ComponentType<BodyProps>>;
    cards?: Record<string, PageCard>;
    pages?: Record<string, OwnPage>;
    /**
     * A game system's alone: by the name of a group of its sheet in system.yaml, as Stats, the component that draws the inside of that group's card, the
     * dashboard keeping the card, its title and icon, and opening and closing it. While the module comes, where it gives none, or once it breaks, the
     * dashboard's own group stands there; what broke is in the console.
     */
    groups?: Record<string, ComponentType<GroupProps>>;
    /**
     * By the name of a kind of square the game declares in square-kinds, the component that draws one of it on the place map, in the map's own SVG: over
     * the kind's strokes, an extension's over its system's. While the module comes, or once it breaks, the strokes or its like stand there; what broke is in
     * the console. It is no shadow root: the module's style does not reach it, and a style element in it would style the whole page: give each element material(name) and attributes.
     */
    squares?: Record<string, ComponentType<SquareProps>>;
    /** Its own style sheet, which each of its drawings takes after the dashboard's: the layout and motion of its own parts, with the dashboard's tokens. */
    style?: string;
}

// The dashboard's own parts, which /kit.js gives in the page (src/dashboard/kit.tsx): drawn as the dashboard draws its own, with its style sheet's classes.

/** A button of words: gold for the one main action, quiet for a secondary one, danger for one that loses something; disabled waits, keeping the focus. */
export declare function Button(props: { children: ComponentChildren; onClick(): void; kind?: "gold" | "quiet" | "danger"; disabled?: boolean; tip?: string; }): JSX.Element;
/** A button of an icon, a path on a grid of 24, named by its words, which its tooltip shows. */
export declare function IconButton(props: { path: string; label: string; onClick(): void; }): JSX.Element;
/** An icon, a path on a grid of 24, stroked in the accent. */
export declare function Icon(props: { path: string; }): JSX.Element;
/** The dice of a notation as the dashboard draws them, as a d20 for 1d20+5. */
export declare function Dice(props: { notation: string; }): JSX.Element;
/** Things of a list, as chips. */
export declare function Chips(props: { items: WidgetText[]; }): JSX.Element;
/** Someone's portrait as a coin: the party and those at the place by name, with their picture, else their initials. */
export declare function Portrait(props: { name: string; large?: boolean; }): JSX.Element;
/** Who acts, as "Ettore picks": their portrait, their name and what they do. */
export declare function Who(props: { who: string; does?: WidgetText; }): JSX.Element;
/** A count as pips, a bar or steps, with its label; in a card of a roll, its place there; a screen reader hears its name and value. */
export declare function Track(props: { track: Track; place?: "start" | "center" | "end"; }): JSX.Element;
/**
 * A counter as the dashboard's own sheet draws it, in the shape the theme gives its bars and marks: a bar with its number, a notch where each threshold of the
 * system starts and its state in words; marks for a short one, up to ten; a track for one that goes below zero. `as` asks for the bar or the marks whatever
 * its size. The value is one of a sheet, as a group's `values` and `value(field)` give it, or one made by hand. Named by `label`, else by its field.
 */
export declare function Counter(props: { value: SheetNumber; label?: string; as?: "bar" | "marks"; }): JSX.Element;
/** Words of the package, their values written in the dashboard's language. */
export declare function Text(props: { text: WidgetText; }): JSX.Element;
/** A value written in the dashboard's language, set apart right to left. */
export declare function Value(props: { value: WidgetValue; }): JSX.Element;
/** The pictures of the dashboard's states, paths on a grid of 24: the skull of the dead, one fallen, one kept from acting, a condition with no picture of its own. */
export declare const statusIcons: { dead: string; fallen: string; inactive: string; condition: string; };
/** The buttons of a question in a card of a roll: a roll in gold with its dice, a choice that loses something with a red edge; the one pressed marked. */
export declare function Choices(props: { buttons: CardButton[]; sent?: number; onChoose(button: number): void; }): JSX.Element;
