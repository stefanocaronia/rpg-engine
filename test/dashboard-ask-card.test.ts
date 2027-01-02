// The card of a package's question on the dashboard (D-507): what the page keeps of it from one reading to the next, where its widget's parts stand on it,
// and what changed on its counts between two looks, for their marks to move.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeCard } from "../src/dashboard/api.ts";
import type { Asked, AskedCard, SheetGroup, SheetRoll, SheetValue, WidgetShows, WidgetTrack } from "../src/dashboard/data.ts";
import { cardLayout, inCard, nextPackCard, type PackCard, trackChanges } from "../src/dashboard/packages/card.ts";
// The page's .tsx modules are typed by the page's own tsconfig: loaded by their address, with their functions' types.
const { cardDrawn, cardsIn, ownPageIn, ownPageMissing, navPagesOf, sheetRollOf } = await import(new URL("../src/dashboard/packages/page-code.tsx", import.meta.url).href) as {
    sheetRollOf: (sheet: SheetGroup[], field: string) => { roll: SheetRoll; label: string; } | undefined;
    cardsIn: (loaded: object | Error | undefined, page: string, rail?: boolean, lead?: boolean) => [string, { page: string; order?: number; }][] | Error;
    cardDrawn: (card: { widget?: string; }, data: unknown) => boolean;
    ownPageIn: (loaded: object | Error | undefined, page: string) => object | Error | undefined;
    ownPageMissing: (page: string | undefined, modulesRead: boolean, module: object | undefined, loaded: object | Error | undefined) => boolean;
    navPagesOf: (loaded: { module: { package: string; }; loaded: object | Error | undefined; }[]) => object[];
};

const pins = (more: Partial<WidgetTrack> = {}): WidgetTrack => ({ label: "Pins", value: 2, max: 6, look: "steps", stage: "center", ...more });
const rerolls = (value: number): WidgetTrack => ({ label: "Rerolls", value, max: 2, look: "pips", stage: "start", tone: "good" });
const shows = (...tracks: WidgetTrack[]): WidgetShows => ({ parts: [{ lead: "Ettore", icon: "M0 0" }, ...tracks.map((track) => ({ track }))] });

function asked(id: string, question: string, card?: AskedCard): Asked
{
    return { id, question, title: "Roll", labels: ["Roll: Lockpicking (2d6)", "Change of mind"], ...(card === undefined ? {} : { card }) };
}

const attempt = (more: Partial<AskedCard> = {}): AskedCard => ({ widget: "lockpicking.lock", key: "attempt-1", shows: shows(pins({ coming: 2 })), ...more });
const none = new Map<string, string | undefined>();

describe("a package's card from one reading to the next (D-507)", () => {
    it("waits for its widget, then has the question of the attempt as its title", () => {
        expect(nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt({ shows: undefined, coming: true })) }, none)).toEqual({});
        const card = nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card;
        expect(card).toMatchObject({ key: "attempt-1", title: "Pick the lock", asked: { id: "q1" } });
        expect(card?.sent).toBeUndefined();
    });

    it("keeps its title and the card before through the questions of the same attempt, the button pressed only for its own question", () => {
        const pressed: PackCard = { ...nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card!, sent: 0 };
        // The reroll's question, its card not read yet: the card as it was.
        expect(nextPackCard(pressed, { asked: asked("q2", "A 1 came up: reroll?", attempt({ shows: undefined, coming: true })) }, none).card).toBe(pressed);
        const next = nextPackCard(pressed, { asked: asked("q2", "A 1 came up: reroll?", attempt({ shows: shows(pins({ held: 1, marked: 1 })) })) }, none).card;
        expect(next).toMatchObject({ title: "Pick the lock", asked: { question: "A 1 came up: reroll?" } });
        expect(next?.sent).toBeUndefined();
    });

    it("stays while the button pressed goes, then shows how the call left it, until another question without a card takes its place", () => {
        const pressed: PackCard = { ...nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card!, sent: 0 };
        expect(nextPackCard(pressed, { asked: null }, none).card).toBe(pressed);
        const ended = nextPackCard(pressed, { asked: null, card: attempt({ shows: shows(pins({ value: 0 })), ended: true }) }, none).card;
        expect(ended).toMatchObject({ ended: true, title: "Pick the lock", asked: { id: "q1" } });
        expect(nextPackCard(ended, { asked: asked("q9", "Which way?") }, none)).toEqual({});
    });

    it("ended, starts anew at a question of a later call with the same key, as a death save after the counts went back to none: no roll of the one before", () => {
        // Playtest t508 (13 Dec): the second death save showed the first one's 16, without its button.
        const save = (more: Partial<AskedCard> = {}): AskedCard => ({ widget: "5e.death-save", key: "Corrado 3 0/0", shows: shows(pins()), ...more });
        const pressed: PackCard = { ...nextPackCard(undefined, { asked: asked("q1", "Death save", save()) }, none).card!, sent: 0, rolled: { total: 16, faces: [16] } };
        const ended = nextPackCard(pressed, { asked: null, card: save({ ended: true }) }, none).card!;
        expect(ended).toMatchObject({ ended: true, rolled: { total: 16 } });
        const again = nextPackCard(ended, { asked: asked("q2", "Death save, again", save()) }, none).card;
        expect(again).toMatchObject({ key: "Corrado 3 0/0", title: "Death save, again", asked: { id: "q2" } });
        expect([again?.rolled, again?.ended, again?.sent]).toEqual([undefined, undefined, undefined]);
        // Its widget not read yet: no card of the call before in its place.
        expect(nextPackCard(ended, { asked: asked("q2", "Death save, again", save({ shows: undefined, coming: true })) }, none)).toEqual({});
    });

    it("says whose turn it is over its question only while it asks; ended, the roll's name alone, the turn long gone", async () => {
        const { cardTurnLine } = await import(new URL("../src/dashboard/packages/ask-card.tsx", import.meta.url).href) as {
            cardTurnLine: (card: PackCard, widgetTitle: string | undefined, name: string | undefined) => string | undefined;
        };
        const card = nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card!;
        expect(cardTurnLine(card, "Lock", undefined)).toBe("Your turn · Lockpicking");
        expect(cardTurnLine({ ...card, ended: true }, "Lock", undefined)).toBe("Lockpicking");
        const plain = { ...card, asked: { ...card.asked!, labels: ["Pick", "Leave it"] } };
        expect(cardTurnLine(plain, "Lock", "Lupa")).toBe("Lock");
        expect(cardTurnLine({ ...plain, ended: true }, undefined, "Lupa")).toBe("Roll");
    });

    it("goes when its question goes with no button of it pressed, and what the call leaves of it stays away until the attempt is asked again", () => {
        const card = nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card;
        expect(nextPackCard(card, { asked: null }, none)).toEqual({ let: "attempt-1" });
        const gone = new Map([["attempt-1", undefined]]);
        expect(nextPackCard(undefined, { asked: null, card: attempt({ ended: true }) }, gone)).toEqual({});
        // Let go at a question the master has not taken back yet: no card for it.
        expect(nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, new Map([["attempt-1", "q1"]]))).toEqual({});
    });

    it("is none when its widget gave nothing in time, and comes on a fresh page as the call left it", () => {
        expect(nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt({ shows: undefined })) }, none)).toEqual({});
        expect(nextPackCard(undefined, { asked: null, card: attempt({ ended: true }) }, none).card).toMatchObject({ ended: true, key: "attempt-1" });
        expect(nextPackCard(undefined, { asked: null, card: attempt({ shows: undefined, ended: true }) }, none)).toEqual({});
        // Its question as the server kept it, which a page that saw the attempt has already.
        expect(nextPackCard(undefined, { asked: null, card: attempt({ question: "Pick the lock", ended: true }) }, none).card?.title).toBe("Pick the lock");
        const seen = nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card;
        expect(nextPackCard(seen, { asked: null, card: attempt({ question: "A 1 came up: reroll?", ended: true }) }, none).card?.title).toBe("Pick the lock");
    });
});

describe("a package's card and the rest of the page (D-507)", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("answers its question alone while it comes or is there; its widget giving nothing, the banner and the sheet's rows answer it again", () => {
        expect(inCard(asked("q1", "Pick the lock", attempt()))).toBe(true);
        expect(inCard(asked("q1", "Pick the lock", attempt({ shows: undefined, coming: true })))).toBe(true);
        expect(inCard(asked("q1", "Pick the lock", attempt({ shows: undefined })))).toBe(false);
        expect(inCard(asked("q1", "Which way?"))).toBe(false);
        expect(inCard(undefined)).toBe(false);
    });

    it("closed, tells the server the attempt's key, so that no reading here or on another page brings it back", async () => {
        const sent: { url: string; body: unknown; }[] = [];
        vi.stubGlobal("fetch", (url: string, init: { body: string; }) => {
            sent.push({ url, body: JSON.parse(init.body) });
            return Promise.resolve(new Response(null, { status: 202 }));
        });
        await closeCard("attempt-1");
        expect(sent).toEqual([{ url: "/api/card", body: { close: "attempt-1" } }]);
        // The server away: closed on this page alone, never an error.
        vi.stubGlobal("fetch", () => Promise.reject(new Error("away")));
        await expect(closeCard("attempt-1")).resolves.toBeUndefined();
    });

    it("goes when the call is over with nothing to show, as a roll turned down before its first die", () => {
        const pressed: PackCard = { ...nextPackCard(undefined, { asked: asked("q1", "Pick the lock", attempt()) }, none).card!, sent: 1 };
        expect(nextPackCard(pressed, { asked: null, card: attempt({ shows: undefined, ended: true }) }, none)).toEqual({});
    });
});

describe("the parts of a package's card (D-507)", () => {
    it("stands each count in its place, one with none in the middle, the facts under the counts at the end, else in the middle", () => {
        const failures: WidgetTrack = { label: "Failures", value: 2, max: 4, stage: "end", tone: "bad" };
        const loose: WidgetTrack = { label: "Time", value: 1, max: 3 };
        const layout = cardLayout({ parts: [{ lead: "Failed", tone: "bad" }, { track: pins() }, { track: failures }, { track: loose }, { facts: ["Harder"] }, { text: "Two to go" }] });
        expect(layout.lead).toEqual({ lead: "Failed", tone: "bad" });
        expect(layout.places).toEqual({ start: [], center: [pins(), loose], end: [failures] });
        expect([layout.facts, layout.texts]).toEqual([["Harder"], ["Two to go"]]);
    });

    it("takes who acts apart from the counts, the first of them, with what they do (D-509)", () => {
        const layout = cardLayout({ parts: [{ who: "Ettore", does: "picks" }, { track: pins({ figure: "tumblers" }) }, { who: "Lupa" }] });
        expect(layout.who).toEqual({ who: "Ettore", does: "picks" });
        expect(layout.places.center).toEqual([pins({ figure: "tumblers" })]);
        expect(layout.others).toEqual([]);
    });
});

describe("the kit of rpg-engine/page (D-510)", () => {
    it("gives in the page every part its types declare to the extensions, and no other", () => {
        const page = readFileSync("src/page.ts", "utf8");
        // Its functions, and the values it passes on from the core, as the pages a card stands in.
        const passed = [...page.matchAll(/^export \{ ([^}]+) \} from/gm)].flatMap((match) => match[1].split(", ").filter((name) => !name.startsWith("type ")));
        const declared = [...page.matchAll(/^export declare (?:function|const) (\w+)/gm)].map((match) => match[1]).concat(passed).sort();
        const kit = readFileSync("src/dashboard/kit.tsx", "utf8");
        const given = [...kit.matchAll(/^export function (\w+)/gm)].map((match) => match[1]).concat(...[...kit.matchAll(/^export \{ ([^}]+) \}/gm)].map((match) => match[1].split(", "))).sort();
        expect(given).toEqual(declared);
    });

    it("draws a counter with the page's own bar, marks or track, by its size or as asked, named by its field unless a label is given (D-602)", async () => {
        type Drawn = { type: unknown; props: { value: unknown; label: string; }; };
        // In a box of its own, where its bar takes the room given and its marks wrap.
        const boxed = await import(new URL("../src/dashboard/kit.tsx", import.meta.url).href) as {
            Counter(props: { value: SheetValue; label?: string; as?: "bar" | "marks"; }): { type: string; props: { class: string; children: Drawn; }; };
        };
        const kit = { Counter: (props: Parameters<typeof boxed.Counter>[0]): Drawn => boxed.Counter(props).props.children };
        expect(boxed.Counter({ value: { field: "hp", text: "1/2", marks: 0, counter: { value: 1, max: 2 } } })).toMatchObject({ type: "span", props: { class: "kit-counter" } });
        const parts = await import(new URL("../src/dashboard/parts/widgets.tsx", import.meta.url).href) as { Bar: unknown; Pips: unknown; Track: unknown; ValueDrawing(props: { value: SheetValue; label: string; }): Drawn; };
        const hp: SheetValue = { field: "hp", text: "31/45", marks: 0, counter: { value: 31, max: 45 }, thresholds: [{ value: 22, rule: "Seriously Wounded" }] };
        const luck: SheetValue = { field: "luck-pool", text: "3/4", marks: 0, counter: { value: 3, max: 4 } };
        const nerve: SheetValue = { field: "nerve", text: "-2/10", marks: 0, counter: { value: -2, max: 10, min: -6 } };
        // As the sheet draws it: the value whole, its thresholds with it, in the drawing its size asks.
        const drawn = kit.Counter({ value: hp });
        expect([drawn.type, drawn.props.value]).toEqual([parts.ValueDrawing, hp]);
        expect(drawn.props.label).not.toBe("");
        expect([hp, luck, nerve].map((value) => parts.ValueDrawing({ value, label: "x" }).type)).toEqual([parts.Bar, parts.Pips, parts.Track]);
        // Or the one asked, whatever its size, by the name given.
        expect(kit.Counter({ value: luck, as: "bar", label: "Luck" })).toMatchObject({ type: parts.Bar, props: { value: luck, label: "Luck" } });
        expect(kit.Counter({ value: hp, as: "marks" }).type).toBe(parts.Pips);
    });

    it("lists the pages a card stands in as the core declares them to the packages, in the page code and in Settings (D-514)", () => {
        const list = (file: string, pattern: RegExp): string[] => (JSON.parse(`[${pattern.exec(readFileSync(file, "utf8"))?.[1] ?? ""}]`) as string[]).sort();
        const declared = list("src/core/packages/api.ts", /export const cardPages = \[([^\]]*)\]/);
        expect(declared).toEqual(["journal", "scene", "sheet", "world"]);
        expect(list("src/dashboard/packages/page-code.tsx", /export const cardPages = \[([^\]]*)\]/)).toEqual(declared);
        expect(list("src/dashboard/settings/page-settings.tsx", /const widgetPages: WidgetPage\[\] = \[([^\]]*)\]/)).toEqual(declared);
        const union = /export type WidgetPage = ([^;]+);/.exec(readFileSync("src/dashboard/data.ts", "utf8"))?.[1] ?? "";
        expect(union.split("|").map((page) => page.trim().replace(/"/g, "")).sort()).toEqual(declared);
    });
});

describe("a number of the sheet the packages' page code throws (D-280)", () => {
    const roll = (notation: string): SheetRoll => ({ notation, dice: [10], modifier: 0 });
    const sheet: SheetGroup[] = [
        { name: "Stats", values: [{ field: "dex", text: "6", marks: 0, roll: roll("1d10+6") }, { field: "str", text: "14", marks: 0, beside: "+2", besideField: "str-mod", roll: roll("1d20+2") }] },
        { name: "Skills", values: [{ field: "languages", text: "Italian 2", marks: 0, entries: [{ item: "Italian", number: 2, value: 6, text: "6", from: [], roll: roll("1d10+6") }] }, { field: "luck", text: "3", marks: 0 }] },
    ];

    it("finds the roll of a field, of the one beside it, and of an entry of a list as list/entry, case aside; none for a number the system does not roll", () => {
        expect(sheetRollOf(sheet, "DEX")?.roll.notation).toBe("1d10+6");
        expect(sheetRollOf(sheet, "str-mod")?.roll.notation).toBe("1d20+2");
        expect(sheetRollOf(sheet, "languages/italian")).toEqual({ roll: roll("1d10+6"), label: "Italian" });
        expect([sheetRollOf(sheet, "luck"), sheetRollOf(sheet, "languages/French"), sheetRollOf(sheet, "wit")]).toEqual([undefined, undefined, undefined]);
    });
});

describe("a group of the sheet the game system draws (D-510)", () => {
    it("finds its component by the group's name, case aside, and none where the module draws no such group", async () => {
        const { ownDrawing } = await import(new URL("../src/dashboard/sheet/own-group.tsx", import.meta.url).href) as { ownDrawing: (module: object, name: string) => unknown; };
        const stats = () => null;
        expect(ownDrawing({ groups: { stats } }, "Stats")).toBe(stats);
        expect([ownDrawing({ groups: { stats } }, "Skills"), ownDrawing({}, "Stats")]).toEqual([undefined, undefined]);
    });

    it("reads any value of the same sheet by its field, in its own group or another, as that group shows it, and one shown beside another by its text there", async () => {
        const { sheetValue } = await import(new URL("../src/dashboard/sheet/own-group.tsx", import.meta.url).href) as { sheetValue: (sheet: SheetGroup[], field: string) => unknown; };
        const sheet: SheetGroup[] = [
            { name: "Stats", values: [{ field: "body", text: "8", marks: 0 }, { field: "str", text: "14", marks: 0, beside: "+2", besideField: "str-mod" }] },
            { name: "Body", values: [{ field: "hp", text: "31/45", marks: 0, counter: { value: 31, max: 45 } }] },
        ];
        // A counter of another group whole, with its limits; a number worked out, as its group has it; names without case.
        expect(sheetValue(sheet, "HP")).toEqual({ field: "hp", text: "31/45", marks: 0, counter: { value: 31, max: 45 } });
        expect(sheetValue(sheet, "body")).toBe(sheet[0].values[0]);
        expect(sheetValue(sheet, "str-mod")).toEqual({ field: "str-mod", text: "+2", marks: 0 });
        // A field the sheet does not show is not there to read.
        expect(sheetValue(sheet, "humanity")).toBeUndefined();
    });
});

describe("what changed on a card's counts (D-507)", () => {
    it("lights the marks the dice lit, in order, a held one lit already", () => {
        expect(trackChanges(shows(pins({ held: 1, marked: 1 })), shows(pins({ value: 4 }))).get(JSON.stringify("Pins"))).toEqual({ lit: [3], out: [], marked: [] });
        expect(trackChanges(shows(pins({ coming: 2 })), shows(pins({ value: 4 }))).get(JSON.stringify("Pins"))).toEqual({ lit: [2, 3], out: [], marked: [] });
    });

    it("puts them out from the last as the lock resets, marks a failed die anew, and leaves out the counts that did not change", () => {
        const changes = trackChanges(shows(pins({ held: 1, marked: 1 }), rerolls(2)), shows(pins({ value: 0 }), rerolls(1)));
        expect(changes.get(JSON.stringify("Pins"))).toEqual({ lit: [], out: [2, 1, 0], marked: [] });
        expect(changes.get(JSON.stringify("Rerolls"))).toEqual({ lit: [], out: [1], marked: [] });
        expect(trackChanges(shows(pins({ coming: 2 })), shows(pins({ held: 1, marked: 1 }))).get(JSON.stringify("Pins"))).toEqual({ lit: [2], out: [], marked: [3] });
        expect(trackChanges(shows(rerolls(2)), shows(rerolls(2))).size).toBe(0);
        expect(trackChanges(undefined, shows(pins())).size).toBe(0);
    });
});

describe("a package's page code that did not load (D-510 (5), D-511)", () => {
    const broken = new TypeError("Failed to fetch dynamically imported module");
    const draw = () => null;
    const loaded = { cards: { later: { page: "sheet", title: "Later", order: 2, draw }, first: { page: "sheet", title: "First", order: 1, draw }, map: { page: "world", title: "Map", draw } }, pages: { deck: { title: "Deck", draw } } };

    it("gives its error to the cards of every page and to its own pages, for them to say it with whose it is", () => {
        expect(["scene", "sheet", "world", "journal"].map((page) => cardsIn(broken, page))).toEqual([broken, broken, broken, broken]);
        expect(ownPageIn(broken, "deck")).toBe(broken);
    });

    it("gives a page the cards its module puts there, in their order, and none while it comes", () => {
        expect((cardsIn(loaded, "sheet") as [string, object][]).map(([name]) => name)).toEqual(["first", "later"]);
        expect(cardsIn(loaded, "scene")).toEqual([]);
        expect(cardsIn(undefined, "sheet")).toEqual([]);
        expect(ownPageIn(loaded, "deck")).toBe(loaded.pages.deck);
        expect([ownPageIn(loaded, "other"), ownPageIn(undefined, "deck")]).toEqual([undefined, undefined]);
    });

    it("gives the sheet's rail the cards of the sheet that ask for it, in their order, and its end the others; rail elsewhere is its page's end", () => {
        const cards = {
            end: { page: "sheet", title: "End", draw },
            low: { page: "sheet", title: "Low", order: 2, rail: true, draw },
            high: { page: "sheet", title: "High", order: 1, rail: true, draw },
            map: { page: "world", title: "Map", rail: true, draw },
        };
        const names = (found: [string, object][] | Error) => (found as [string, object][]).map(([name]) => name);
        expect([names(cardsIn({ cards }, "sheet", true)), names(cardsIn({ cards }, "sheet")), names(cardsIn({ cards }, "world"))]).toEqual([["high", "low"], ["end"], ["map"]]);
        expect(names(cardsIn({ cards }, "world", true))).toEqual([]);
        // A module that did not load says so once, at the page's end, never in the rail too.
        expect([cardsIn(broken, "sheet", true), cardsIn(broken, "sheet")]).toEqual([[], broken]);
    });

    it("gives the cards of the sheet below 0 to what stands before its groups, in the rail or beside it (API 34); elsewhere an order below 0 only comes first", () => {
        const cards = {
            end: { page: "sheet", title: "End", draw },
            team: { page: "sheet", title: "Team", order: -1, draw },
            rail: { page: "sheet", title: "Rail", order: -1, rail: true, draw },
            map: { page: "world", title: "Map", order: -1, draw },
        };
        const names = (found: [string, object][] | Error) => (found as [string, object][]).map(([name]) => name);
        expect([names(cardsIn({ cards }, "sheet", false, true)), names(cardsIn({ cards }, "sheet")), names(cardsIn({ cards }, "sheet", true, true)), names(cardsIn({ cards }, "sheet", true))]).toEqual([["team"], ["end"], ["rail"], []]);
        expect([names(cardsIn({ cards }, "world")), names(cardsIn({ cards }, "world", false, true))]).toEqual([["map"], []]);
        expect(cardsIn(broken, "sheet", false, true)).toEqual([]);
    });

    it("draws a card of a widget only once its hook gave data for who it shows, and any other card always (API 19)", () => {
        expect([cardDrawn({ widget: "deck" }, undefined), cardDrawn({ widget: "deck" }, { deck: {} }), cardDrawn({ widget: "deck" }, 0)]).toEqual([false, true, true]);
        expect([cardDrawn({}, undefined), cardDrawn({}, { deck: {} })]).toEqual([true, true]);
    });

    it("tells an address of a page no package has, once the modules are read, never while its module comes or when it broke", () => {
        const module = { package: "charms" };
        expect([ownPageMissing(undefined, false, undefined, undefined), ownPageMissing("deck", true, undefined, undefined), ownPageMissing("other", true, module, loaded)]).toEqual([true, true, true]);
        expect([ownPageMissing("deck", false, undefined, undefined), ownPageMissing("deck", true, module, undefined), ownPageMissing("deck", true, module, loaded), ownPageMissing("deck", true, module, broken)]).toEqual([
            false,
            false,
            false,
            false,
        ]);
    });
});

describe("a package's pages in the navigation (D-512)", () => {
    const draw = () => null;

    it("puts each where its module says, a tab or the packages' menu, the menu when it says nothing, in the order of the modules", () => {
        const system = { module: { package: "@rpgengine/system-fake" }, loaded: { pages: { spells: { title: "Spells", icon: "M0 0", nav: "tab", draw } } } };
        const charms = { module: { package: "charms" }, loaded: { pages: { knots: { title: "Knots", draw }, braid: { title: "Braid", nav: "menu", draw } } } };
        expect(navPagesOf([system, charms])).toEqual([
            { package: "@rpgengine/system-fake", name: "spells", title: "Spells", icon: "M0 0", nav: "tab" },
            { package: "charms", name: "knots", title: "Knots", nav: "menu" },
            { package: "charms", name: "braid", title: "Braid", nav: "menu" },
        ]);
    });

    it("leaves out the pages of a module that comes or broke", () => {
        expect(navPagesOf([{ module: { package: "later" }, loaded: undefined }, { module: { package: "broken" }, loaded: new Error("no") }])).toEqual([]);
    });
});
