// A package's page code (D-510, D-511): its module, loaded once by its address, draws inside the places the page keeps for it, each a shadow root that
// takes the page's style sheet, with the page's own Preact: a count or a lead of its widget, the whole inside of its card of a roll, its cards in the pages
// and its own pages; the kinds of square it draws on the map, there in the map's own SVG (GRD-7). Each drawing is given the page's language, direction,
// theme and motion, its package's words, and the people the page knows, for their portraits. When it breaks, its place says the error and whose it is, for
// whoever fixes it. The shapes are rpg-engine/page's, which src/page.ts declares.
import { Component, type ComponentChildren, type ComponentType, createContext, render, type VNode } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { readView, runCommand } from "../api.ts";
import type { AskedTarget, FigureSize, Member, PackageCode, RestDice, SheetGroup, SheetRoll, SheetValue, ShownModule, ShownRoll, Tone, WidgetText, WidgetTrack, WidgetValue } from "../data.ts";
import { fieldLabel, phraseLabel, rollLabel } from "../parts/labels.ts";
import type { MapMaterial } from "../place/drawn.tsx";
import { shownTheme } from "../shell/theme.ts";
import { isolated, numberText, pageDirection, pageLocale } from "../text.ts";
import { readWidgetData } from "./api.ts";
import { PeopleContext } from "./people.ts";

/** Where a figure is drawn: a chip in the top, a card beside the rolls, a card in a page, a roll's card, the panel on someone of the party (D-516), or a cell of an item's row on the sheet. */
export type FigurePlace = "top" | "side" | "page" | "ask" | "person" | "sheet";

/** The part a figure draws in place of the page's own. */
export type FigurePart = { track: WidgetTrack; } | { lead: WidgetText; icon?: string; value?: WidgetValue; tone?: Tone; backdrop?: true; } | { figure: string; says?: WidgetText; };

/** What every drawing of a package gets: its words and numbers in the page's language, its direction, theme and motion, and its commands for the player. */
export interface PageProps
{
    words(text: string, values?: Record<string, string | number>): string;
    number(value: number): string;
    language: string;
    dir: "ltr" | "rtl";
    theme: "light" | "dark";
    reducedMotion: boolean;
    run(command: string, input?: Record<string, unknown>): Promise<string>;
    /** A field of the game system's sheet as the page names it, as PF for hp in Italian. */
    field(name: string): string;
    /** The same field's name in full, as a roll and the screen reader say it, as Punti ferita for hp in Italian. */
    fieldName(name: string): string;
    /** Throws a number of someone's sheet for fun, as a click on it does (D-280): whether the sheet rolls it. */
    freeRoll(field: string, who?: string): Promise<boolean>;
    /** The address of a picture of the package's images/ folder, by its file's name. */
    image(file: string): string;
}

/** What the component of a figure gets (D-510). */
export interface FigureProps extends PageProps
{
    name: string;
    data: unknown;
    before?: unknown;
    part?: FigurePart;
    place: FigurePlace;
    size: FigureSize;
}

/** The pages of the dashboard a package's card stands in (D-511), after their own cards: as src/page.ts declares them to the packages. */
export const cardPages = ["scene", "sheet", "world", "journal"] as const;

export type CardPage = (typeof cardPages)[number];

/** The page a card of a package's page code stands in: one of a widget's, or a thing's own page in World, the card about that thing (API 23). */
export type CodeCardPage = CardPage | "item";

/** A card a package puts in a page of the dashboard (D-511): its title and icon in the page's frame, its order among the packages' cards, its inside its own. */
export interface PageCard
{
    page: CodeCardPage;
    title: string;
    icon?: string;
    order?: number;
    /** One of its package's widgets, whose hook gives the card its data, for the character it shows (D-514): the card is drawn only with that data. */
    widget?: string;
    /** On the sheet alone: the card at the end of the sheet's rail rather than at the end of the page. */
    rail?: boolean;
    draw: ComponentType<PageCardProps>;
}

/**
 * What a package's card in a page gets: its name and page; on the sheet whose sheet it is, on the page of a thing that thing (API 23); and what the page
 * shows there, as the page's view gives it.
 */
export interface PageCardProps extends PageProps
{
    name: string;
    page: CodeCardPage;
    who?: string;
    view?: unknown;
    data?: unknown;
}

/** A page of a package's own (D-511), at #/pkg/<package>/<name>: its title and icon in the page's head, its whole inside its own. */
export interface OwnPage
{
    title: string;
    icon?: string;
    /** Where the navigation has it (D-512): a tab beside the sections, or the packages' menu, which is where a page that says nothing goes. */
    nav?: "tab" | "menu";
    /** One of its package's widgets, whose hook gives the page its data (D-514). */
    widget?: string;
    draw: ComponentType<OwnPageProps>;
}

/** A package's own page as the navigation shows it (D-512): its package and name, its title and icon, a tab or in the packages' menu. */
export interface NavPage
{
    package: string;
    name: string;
    title: string;
    icon?: string;
    nav: "tab" | "menu";
}

/** The packages' own pages in the order of their modules, the system's first, each where it says, the menu when it says nothing (D-512); none of a module coming or broken. */
export function navPagesOf(loaded: { module: ShownModule; loaded: LoadedModule; }[]): NavPage[]
{
    return loaded.flatMap(({ module, loaded: one }) =>
        one === undefined || one instanceof Error
            ? []
            : Object.entries(one.pages ?? {}).map(([name, page]) => ({
                package: module.package,
                name,
                title: page.title,
                ...(page.icon === undefined ? {} : { icon: page.icon }),
                nav: page.nav === "tab" ? "tab" as const : "menu" as const,
            }))
    );
}

/** The packages' own pages once their modules came, drawn again as they come. */
export function useNavPages(shown: ShownModule[]): NavPage[]
{
    return navPagesOf(useLoadedModules(shown));
}

/**
 * The kinds of square the packages' page code draws (GRD-7), by the kind's name, each with every package that draws it, from their modules as they stand: the
 * map says which of them may (squareCodeFor); none of a module coming or broken.
 */
export function squareCodesOf(loaded: { module: ShownModule; loaded: LoadedModule; }[]): Map<string, SquareCode[]>
{
    const codes = new Map<string, SquareCode[]>();

    for (const { module, loaded: one } of loaded) {
        if (one === undefined || one instanceof Error) {
            continue;
        }

        for (const [kind, draw] of Object.entries(one.squares ?? {})) {
            if (typeof draw === "function") {
                const code = { package: module.package, version: module.version, draw, page: () => pagePropsOf(codeOfModule(module)) };
                codes.set(kind, [...(codes.get(kind) ?? []), code]);
            }
        }
    }

    return codes;
}

/** The page code that draws a kind of the map: the first of its drawers, the nearest to the campaign, that has one; undefined where none may, or does. */
export function squareCodeFor(codes: ReadonlyMap<string, SquareCode[]> | undefined, feature: { kind: string; drawers?: string[]; }): SquareCode | undefined
{
    const drawing = codes?.get(feature.kind) ?? [];
    return (feature.drawers ?? []).flatMap((name) => drawing.filter((code) => code.package === name))[0];
}

/** A package's page code that draws a kind of square: whose it is, its component, and what the page gives its drawings now. */
export interface SquareCode
{
    package: string;
    version: string;
    draw: ComponentType<SquareProps>;
    page(): PageProps;
}

/** The kinds of square the packages' page code draws, by the kind's name, for the maps (GRD-7). */
export const SquareCodes = createContext<ReadonlyMap<string, SquareCode[]>>(new Map());

/** The page modules of the campaign's packages for what is drawn inside, and the kinds of square they draw once they came, drawn again as they come. */
export function ModulesProvider({ modules: shown, children }: { modules: ShownModule[]; children: ComponentChildren; })
{
    const loaded = useLoadedModules(shown);
    const codes = useMemo(() => squareCodesOf(loaded), [loaded]);
    return (
        <ModulesContext.Provider value={shown}>
            <SquareCodes.Provider value={codes}>{children}</SquareCodes.Provider>
        </ModulesContext.Provider>
    );
}

/** The page modules as they stand, each coming, come or broken, the same list until one comes or the modules change. */
function useLoadedModules(shown: ShownModule[]): { module: ShownModule; loaded: LoadedModule; }[]
{
    const [come, setCome] = useState(0);
    const key = shown.map((module) => module.address).join(" ");

    useEffect(() => {
        let live = true;
        void Promise.all(shown.map((module) => moduleAt(module.address))).then(() => live && setCome((count) => count + 1));

        return () => {
            live = false;
        };
    }, [key]);

    return useMemo(() => shown.map((module) => ({ module, loaded: modules.get(module.address) })), [shown, come]);
}

/** A package's page as the navigation and the address name it: package/name. */
export function ownKey(page: { package: string; name: string; }): string
{
    return `${page.package}/${page.name}`;
}

/** What a package's own page gets: whom its address asks it for, and what writes another there in place. */
export interface OwnPageProps extends PageProps
{
    name: string;
    data?: unknown;
    who?: string;
    choose(who: string): void;
}

/**
 * The data a widget of a package gives a card or a page of its page code that names it, for the character it shows (D-514): undefined until it comes, or when
 * the card names none or its hook gives nothing. Read again each time the page reads the game again (`reading`, the widgets as last read), the data drawn
 * kept until the new comes; for another widget, none from the first drawing until its comes, never the last one's; for another character the same, but on a
 * page that chooses among them (`chosen`), which keeps what it shows, and its focus, until the other's comes.
 */
export function useWidgetData(owner: string, widget: string | undefined, who: string | undefined, reading: unknown, chosen = false): unknown
{
    const asked = JSON.stringify([owner, widget ?? null, who ?? null]);
    const whose = JSON.stringify([owner, widget ?? null]);
    const [kept, setKept] = useState<{ asked: string; whose: string; data: unknown; } | undefined>(undefined);

    useEffect(() => {
        let current = true;

        if (widget !== undefined) {
            void readWidgetData(owner, widget, who).then((shows) => current && setKept({ asked, whose, data: shows?.data }), () => undefined);
        }

        return () => {
            current = false;
        };
    }, [asked, reading]);

    return kept?.asked === asked || (chosen && kept?.whose === whose) ? kept?.data : undefined;
}

/** What the component that draws the whole inside of a roll's card gets (D-510): a figure's, and the question's buttons, drawn with the page's own. */
export interface BodyProps extends FigureProps
{
    parts: unknown[];
    /** The dice of a rest the card asks, as they stand: its buttons are a die of each counter, in their order, then the one that ends it (ASK-14). */
    rest?: RestDice;
    /** The last roll made from it, once its dice landed, and whether it reached its target (ASK-16). */
    rolled?: { total: number; faces: number[]; target?: ShownRoll["target"]; };
    buttons: CardButton[];
    /** The question a die asks over the buttons, as "A 1 came up: reroll?", when it is not the card's title. */
    prompt?: string;
    rule?: string;
    /** What the roll asked must reach (ASK-16): behind the screen only that there is one. */
    target?: AskedTarget;
    /** The button pressed, while its answer goes. */
    sent?: number;
    /** The call that asked in it is over: no buttons, its outcome. */
    ended: boolean;
    answer(button: number): void;
}

/** What a game system's drawing of a group of the sheet gets: whose sheet, the group's name and title, its values as the page has them, and their rolls. */
export interface GroupProps extends PageProps
{
    name: string;
    title: string;
    who: string;
    /** Whose sheet it is: their gender, as their page says it; none when it does not say. */
    gender?: Member["gender"];
    values: SheetValue[];
    /** A value of the same sheet by its field, in this group or another, as that group has it; one shown beside another, by its text there; undefined for one the sheet does not show. */
    value(field: string): SheetValue | undefined;
    /** The things of a group that lists them, as the weapons of the attacks. */
    items?: SheetGroup["items"];
    /** Throws one of its numbers for fun, as a click on it does (D-280): the field, the one beside it or list/entry, a thing's by its name; whether it rolls. */
    roll(field: string, item?: string): boolean;
    /** A thing's verbs, in words, and what opens its card with them, as its name on the sheet does (D-495); undefined where the page has no actions. */
    act(item: string): { verbs: string[]; open(from: HTMLElement): void; } | undefined;
    /** The check the master asks now that one of its numbers answers, with what answers it (ASK-12); undefined when none asks it. */
    asked(field: string): { check: string; dice: string; answer(): void; } | undefined;
    /** How each of its numbers is made, by field, a thing's by item/field, in the page's words (FOR-8), read when asked. */
    explain(): Promise<Record<string, string[]>>;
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
 * What the drawing of a kind of square gets (GRD-7), drawn in the map's own SVG on the kind's box: the kind, its box, the squares one of it takes, its tone,
 * one of four, and the classes of an element in a material of the map.
 */
export interface SquareProps extends PageProps
{
    kind: string;
    box: [number, number];
    squares: string[];
    tone: number;
    material(name: MapMaterial): string;
}

/** What an extension's page module gives as its default export: by their names in extension.yaml, its figures and its cards' insides. */
export interface PageModule
{
    figures?: Record<string, ComponentType<FigureProps>>;
    bodies?: Record<string, ComponentType<BodyProps>>;
    cards?: Record<string, PageCard>;
    pages?: Record<string, OwnPage>;
    /** A game system's alone: by a group's name in its sheet, the inside of that group's card, the page's own group where it is missing or breaks. */
    groups?: Record<string, ComponentType<GroupProps>>;
    /** By the name of a kind of square the game declares, its drawing on the map; the game's strokes, or its like, while it comes or where it breaks. */
    squares?: Record<string, ComponentType<SquareProps>>;
    /** Its own style sheet, which each of its drawings takes after the page's: its layout and motion, with the page's tokens. */
    style?: string;
}

/** The page modules of the campaign's packages whose code runs, its system's first (D-511), as last read. */
export const ModulesContext = createContext<ShownModule[]>([]);

/** A package's page module as a widget's or a card's owner knows it. */
export function codeOfModule(module: ShownModule): PackageCode
{
    return { extension: module.package, version: module.version, module: module.address, figures: module.figures, ...(module.words === undefined ? {} : { words: module.words }) };
}

/** A module as it stands: coming, come, or broken with why. */
export type LoadedModule = PageModule | Error | undefined;

/**
 * A package's cards in a page of the dashboard (D-511), in their order, those of the sheet's rail apart from the others: none while its module comes; the
 * error of a module that did not load, which the page says in a card of the package's at the end of each of its pages, as a figure or a body says it in its
 * place (D-510 (5)). `rail` on a card of another page leaves it at its end. `lead` gives those of the sheet whose order is below 0, which stand before the groups, of the rail or beside it (API 34).
 */
export function cardsIn(loaded: LoadedModule, page: CodeCardPage, rail = false, lead = false): [string, PageCard][] | Error
{
    if (loaded instanceof Error) {
        return rail || lead ? [] : loaded;
    }

    return Object.entries(loaded?.cards ?? {}).filter(([, card]) => card.page === page && inRail(card) === rail && leads(card) === lead).sort(([, first], [, second]) => (first.order ?? 0) - (second.order ?? 0));
}

/** Whether a card of a package is drawn now: one of a widget only once its hook gave data for who it shows, as it is its widget's; any other always. */
export function cardDrawn(card: Pick<PageCard, "widget">, data: unknown): boolean
{
    return card.widget === undefined || data !== undefined;
}

/** Whether a card stands in the sheet's rail: one of the sheet that asks for it. */
function inRail(card: PageCard): boolean
{
    return card.page === "sheet" && card.rail === true;
}

/** Whether a card stands before the groups of its column: one of the sheet whose order is below 0. */
function leads(card: PageCard): boolean
{
    return card.page === "sheet" && (card.order ?? 0) < 0;
}

/** A package's own page by its name (D-511): undefined while its module comes or when it has no such page; the error of a module that did not load. */
export function ownPageIn(loaded: LoadedModule, page: string): OwnPage | Error | undefined
{
    return loaded instanceof Error ? loaded : loaded?.pages?.[page];
}

/**
 * Whether an address of a package's page names one no package has: no package or page in it, a package the modules read have not, or its module come
 * without that page. Never while the modules are not read or its module comes; a module that broke has its page, which says why.
 */
export function ownPageMissing(page: string | undefined, modulesRead: boolean, module: ShownModule | undefined, loaded: LoadedModule): boolean
{
    if (page === undefined) {
        return true;
    }

    if (module === undefined) {
        return modulesRead;
    }

    return loaded !== undefined && ownPageIn(loaded, page) === undefined;
}

/** Starts loading these page modules, so that a card of a roll finds its own there when it comes. */
export function preloadModules(owners: PackageCode[]): void
{
    for (const owner of owners) {
        if (owner.module !== undefined) {
            void moduleAt(owner.module);
        }
    }
}

/** A widget's page module as it stands, drawn again once it comes. */
export function usePageModule(owner: PackageCode | undefined): LoadedModule
{
    const address = owner?.module;
    const [, setCome] = useState(0);

    useEffect(() => {
        if (address === undefined || modules.has(address)) {
            return;
        }

        let live = true;
        void moduleAt(address).then(() => live && setCome((count) => count + 1));

        return () => {
            live = false;
        };
    }, [address]);

    return address === undefined ? undefined : modules.get(address);
}

/** What the page gives every drawing of this package, now: its language, direction, theme, motion, words, numbers, and its commands. */
export function pagePropsOf(owner: PackageCode): PageProps
{
    return {
        words: (text, values) => filled(owner.words?.[text] ?? text, values),
        number: numberText,
        language: pageLocale(),
        dir: pageDirection(),
        theme: shownTheme(),
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        run: runCommand,
        // As a label of the page's own rows writes it, its first letter a capital: Melee weapon, never melee weapon.
        field: (name) => phraseLabel(fieldLabel(name)),
        fieldName: (name) => rollLabel(name),
        freeRoll: throwField,
        image: (file) => packageImage(owner.extension, owner.version, file),
    };
}

/** Where the page finds a picture of a package's images/ folder, by its file's name; a mark of its version, for the page to ask for it again once it changes. */
export function packageImage(owner: string, version: string | number | undefined, file: string): string
{
    const address = `/images/ext/${encodeURIComponent(owner)}/${encodeURIComponent(file)}`;
    return version === undefined ? address : `${address}?v=${encodeURIComponent(version)}`;
}

/** What throws a number of the sheet for fun, the page's tray (D-280), once the page draws. */
let sheetThrower: ((roll: SheetRoll, label: string, who?: string) => void) | undefined;

/** Gives the packages' drawings the page's own free roll of a number of the sheet. */
export function setSheetThrower(thrower: (roll: SheetRoll, label: string, who?: string) => void): void
{
    sheetThrower = thrower;
}

/**
 * The free roll of a number of a sheet and its label: the value of the field, or the one beside it, as str-mod by str; an entry of a list worked out entry by
 * entry as list/entry, as languages/Italian. Names compared without case; undefined when the sheet does not roll it.
 */
export function sheetRollOf(sheet: SheetGroup[], field: string): { roll: SheetRoll; label: string; } | undefined
{
    const wanted = field.trim().toLowerCase();
    const values = sheet.flatMap((group) => group.values);
    const value = values.find((one) => one.roll !== undefined && (one.field.toLowerCase() === wanted || one.besideField?.toLowerCase() === wanted));

    if (value?.roll !== undefined) {
        return { roll: value.roll, label: rollLabel(value.field) };
    }

    const entry = values.flatMap((one) => (one.entries ?? []).map((item) => ({ key: `${one.field}/${item.item}`.toLowerCase(), item }))).find((one) => one.key === wanted);
    return entry?.item.roll === undefined ? undefined : { roll: entry.item.roll, label: entry.item.item };
}

/** Throws a number of someone's sheet, the player character's when no one is named, as the sheet throws it; whether there was one to throw. */
async function throwField(field: string, who?: string): Promise<boolean>
{
    const named = who ?? (await readView().then((view) => (view.kind === "overview" ? view.party.find((member) => member.role === "pc")?.name : undefined), () => undefined));
    const view = named === undefined ? undefined : await readView(named).catch(() => undefined);
    const found = view?.kind === "page" ? sheetRollOf(view.sheet, field) : undefined;

    if (found === undefined || sheetThrower === undefined) {
        return false;
    }

    sheetThrower(found.roll, found.label, named);
    return true;
}

/** The room of a figure its extension declares, or the room it is given when it declares none. */
export function figureSize(owner: PackageCode, name: string): FigureSize
{
    return owner.figures?.[name] ?? { width: 320, height: 120 };
}

/**
 * The place of an extension's drawing: an element of the page with a shadow root, the page's style sheet in it, where the drawing renders with the page's
 * Preact; the room of a figure kept while its module comes. A drawing that throws, or a module that does not load, leaves the error and whose it is.
 */
export function ExtensionRoot({ widget, loaded, kind, size, draw, onBroken }: {
    widget: PackageCode;
    loaded: LoadedModule;
    kind: string;
    size?: FigureSize | undefined;
    /** What breaks goes here in place of its error in the place, for the page to draw its own instead. */
    onBroken?: ((error: Error) => void) | undefined;
    /** The drawing, once its module came; what it throws is caught as its components' errors are. */
    draw(module: PageModule): VNode | null;
})
{
    const element = useRef<HTMLDivElement>(null);
    const people = useContext(PeopleContext);
    const [sheet, setSheet] = useState(pageSheet);
    const owner = `${widget.extension}${widget.version === undefined ? "" : ` ${widget.version}`}`;

    useEffect(() => {
        if (sheet === undefined) {
            void loadPageSheet().then(setSheet);
        }
    }, []);

    useLayoutEffect(() => {
        const box = element.current;

        if (box === null || sheet === undefined) {
            return;
        }

        const root = box.shadowRoot ?? box.attachShadow({ mode: "open" });
        const own = loaded === undefined || loaded instanceof Error ? undefined : moduleSheet(loaded);
        root.adoptedStyleSheets = own === undefined ? [sheet] : [sheet, own];
        const inside = loaded === undefined
            ? null
            : loaded instanceof Error
            ? <Broken owner={owner} error={loaded} />
            : (
                <Boundary owner={owner} onBroken={onBroken}>
                    <Drawing draw={draw} module={loaded} />
                </Boundary>
            );
        render(<PeopleContext.Provider value={people}>{inside}</PeopleContext.Provider>, root);
    });

    useEffect(() => () => {
        const root = element.current?.shadowRoot;

        if (root !== null && root !== undefined) {
            render(null, root);
        }
    }, []);

    const room = size === undefined ? undefined : { "--figure-width": `${size.width}px`, "--figure-ratio": String(size.width / size.height) };
    const classes = ["ext-root", kind, size?.mirror === true ? "mirrored" : ""].filter((name) => name !== "").join(" ");
    return <div ref={element} class={classes} style={room} />;
}

/** The first element of the selector in this element, its extensions' drawings included: the focus's next stop after a button pressed in one. */
export function deepQuery(element: Element, selector: string): HTMLElement | null
{
    const found = element.querySelector<HTMLElement>(selector);

    if (found !== null) {
        return found;
    }

    for (const host of element.querySelectorAll(".ext-root")) {
        const inside = host.shadowRoot?.querySelector<HTMLElement>(selector);

        if (inside !== null && inside !== undefined) {
            return inside;
        }
    }

    return null;
}

/** Words of an extension with their {names} filled, numbers as the page writes them, each set apart right to left. */
export function filled(text: string, values: Record<string, string | number> = {}): string
{
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
        const value = values[name];
        return value === undefined ? whole : isolated(typeof value === "number" ? numberText(value) : value);
    });
}

// The modules by their address, once asked for; what came of each.
const loading = new Map<string, Promise<void>>();
const modules = new Map<string, PageModule | Error>();

function moduleAt(address: string): Promise<void>
{
    let promise = loading.get(address);

    if (promise === undefined) {
        promise = import(address).then(
            (loaded: { default?: PageModule; }) => {
                modules.set(address, loaded.default ?? new Error("its page module has no default export"));
            },
            (error: unknown) => {
                modules.set(address, error instanceof Error ? error : new Error(String(error)));
            },
        );
        loading.set(address, promise);
    }

    return promise;
}

// The page's style sheet, read once and adopted by every drawing's shadow root: the page's parts look the same inside.
let pageSheet: CSSStyleSheet | undefined;
let sheetLoading: Promise<CSSStyleSheet> | undefined;

function loadPageSheet(): Promise<CSSStyleSheet>
{
    // One that did not come is asked again by the next drawing, never kept as failed.
    sheetLoading ??= fetch("/style.css").then(async (response) => {
        if (!response.ok) {
            throw new Error(`/style.css did not come (${response.status}).`);
        }

        const sheet = await new CSSStyleSheet().replace(await response.text());
        pageSheet = sheet;
        return sheet;
    }).catch((error: unknown) => {
        sheetLoading = undefined;
        throw error;
    });
    return sheetLoading;
}

// Each module's own style sheet, made once.
const moduleSheets = new WeakMap<PageModule, CSSStyleSheet>();

/** A module's own style sheet, when it gives one. */
function moduleSheet(module: PageModule): CSSStyleSheet | undefined
{
    if (module.style === undefined) {
        return undefined;
    }

    let sheet = moduleSheets.get(module);

    if (sheet === undefined) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(module.style);
        moduleSheets.set(module, sheet);
    }

    return sheet;
}

/** The drawing, called inside its boundary, which catches what it throws as well as what its components do. */
function Drawing({ draw, module }: { draw(module: PageModule): VNode | null; module: PageModule; })
{
    return draw(module);
}

/** A drawing that threw: the error in its place, and whose code it is, from then on (D-510 (5)). */
class Boundary extends Component<{ owner: string; onBroken?: ((error: Error) => void) | undefined; children: ComponentChildren; }, { error?: Error; }>
{
    static getDerivedStateFromError(error: unknown): { error: Error; }
    {
        return { error: error instanceof Error ? error : new Error(String(error)) };
    }

    // One that gives way to the page's own says why in the console, for whoever fixes it.
    componentDidCatch(error: unknown): void
    {
        if (this.props.onBroken !== undefined) {
            const broken = error instanceof Error ? error : new Error(String(error));
            console.warn(`${this.props.owner}: its page code broke, and the page draws its own in its place. ${broken.name}: ${broken.message}`);
            this.props.onBroken(broken);
        }
    }

    render()
    {
        if (this.state.error !== undefined) {
            return this.props.onBroken === undefined ? <Broken owner={this.props.owner} error={this.state.error} /> : null;
        }

        return this.props.children;
    }
}

/** What the place says of a drawing that broke, for whoever fixes it: in English, as an error of code. */
function Broken({ owner, error }: { owner: string; error: Error; })
{
    return (
        <p class="ext-broken" role="alert" lang="en" dir="ltr">
            <b>{owner}</b>
            {`: its page code broke. ${error.name}: ${error.message}`}
        </p>
    );
}
