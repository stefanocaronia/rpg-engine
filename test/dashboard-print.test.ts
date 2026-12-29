// The page that prints the adventure (T-439), its parts that need no browser: where each name stands, the players' sheets, the words of a value, the rules of
// the printed page, and its address, served while an adventure is written alone.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { SessionStore } from "../src/core/session-store.ts";
import type { PrintEntry, PrintUsed, SheetValue } from "../src/dashboard/data.ts";
import { creditLines } from "../src/dashboard/print/credits.ts";
import { startSheetsInFront } from "../src/dashboard/print/pages.ts";
import { type PageMargins, pageRules, papers, usualPaper } from "../src/dashboard/print/paper.ts";
import { isolated } from "../src/dashboard/text.ts";
import { startDashboard } from "../src/server/dashboard/index.ts";
import { makeTempFolder, removeFolder, testContext } from "./support.ts";

type Names = { of(name: string): string | undefined; secret(page: string, name: string): string | undefined; secretsOf(page: string): string[]; isSystem(name: string): boolean; };
const page = async <Module>(file: string): Promise<Module> => await import(new URL(`../src/dashboard/print/${file}`, import.meta.url).href) as Module;
const { bookNames, countedFirst } = await page<{
    bookNames(print: { chapters: { id: string; entries: PrintEntry[]; }[]; used: PrintUsed[]; secrets: { page: string; name: string; }[]; }): Names;
    countedFirst(item: string): string;
}>("names.tsx");
const { sheetsOf, sheetMark } = await page<{
    sheetsOf(print: { chapters: { id: string; entries: PrintEntry[]; }[]; }, isCity: (place: string) => boolean): { id: string; mark: string; of: string; entry: PrintEntry; }[];
    sheetMark(index: number): string;
}>("sheets.tsx");
const { Book } = await page<{ Book(given: { print: unknown; world: unknown; sheets: unknown[]; }): unknown; }>("book.tsx");
const { isTold } = await page<{ isTold(entry: PrintEntry): boolean; }>("entries.tsx");
const { valueWords } = await page<{ valueWords(value: SheetValue): string; }>("numbers.tsx");

const map = { columns: 3, rows: 3, ground: "indoor", squareMeters: 1.5, lines: ["###", "#.#", "###"], legend: [], exits: [], at: [] } as unknown as NonNullable<PrintEntry["map"]>;
const wolf: PrintUsed = { name: "Wolf", type: "creature", by: ["Lupo"], sheet: [], text: "" };

describe("where a name stands in the book", () => {
    const names = bookNames({
        chapters: [{ id: "quests", entries: [{ name: "Il conto", text: "" }] }, { id: "places", entries: [{ name: "Città alta", text: "" }, { name: "Wolf's Den", text: "" }] }],
        used: [wolf, { ...wolf, name: "Il conto" }],
        secrets: [{ page: "Città alta", name: "Il pozzo" }, { page: "Il conto", name: "Chi paga" }, { page: "Città alta", name: "Secret 2" }],
    });

    it("counts the entries through the chapters, finds them without case and accents, the adventure's own before the system's", () => {
        expect([names.of("Il conto"), names.of("citta ALTA"), names.of("Wolf"), names.of("Nobody")]).toEqual(["entry-1", "entry-2", "system-1", undefined]);
        expect([names.isSystem("Wolf"), names.isSystem("Il conto")]).toEqual([true, false]);
    });

    it("finds a secret by its page and name, and a page's in their order, one with no title of its own too", () => {
        expect(names.secret("Città alta", "il pozzo")).toBe("secret-1");
        expect(names.secret("Il conto", "Il pozzo")).toBeUndefined();
        expect(names.secretsOf("Città alta")).toEqual(["secret-1", "secret-3"]);
    });

    it("says how many before what", () => {
        expect(["[[Torch]] 2", "[[Torch]]", "a rope 10 m long"].map(countedFirst)).toEqual(["2 × [[Torch]]", "[[Torch]]", "a rope 10 m long"]);
    });
});

describe("the players' sheets", () => {
    it("are the documents first, then the maps, then the real cities; nothing for a document that is all a secret", () => {
        const sheets = sheetsOf({
            chapters: [
                { id: "places", entries: [{ name: "Molo", type: "place", text: "", playersMap: map }, { name: "Londra", type: "place", text: "" }, { name: "Baia", type: "place", text: "" }] },
                { id: "documents", entries: [{ name: "Lettera", type: "item", text: "Vieni.", playersText: "Vieni." }, { name: "Cifra", type: "item", text: "x", playersText: "" }] },
            ],
        }, (place) => place === "Londra");
        expect(sheets.map(({ id, mark, of, entry }) => [id, mark, of, entry.name])).toEqual([
            ["sheet-1", "A", "document", "Lettera"],
            ["sheet-2", "B", "map", "Molo"],
            ["sheet-3", "C", "city", "Londra"],
        ]);
    });

    it("are marked with letters, two past the alphabet", () => {
        expect([0, 25, 26, 27, 52].map(sheetMark)).toEqual(["A", "Z", "AA", "AB", "BA"]);
    });
});

describe("the book", () => {
    /** What a drawing holds, its components not drawn: the name of each and, of an element, its class. */
    const parts = (node: unknown): { name: string; props: Record<string, unknown>; }[] => {
        if (Array.isArray(node)) {
            return node.flatMap(parts);
        }

        if (node === null || typeof node !== "object") {
            return [];
        }

        const { type, props } = node as { type: string | { name: string; }; props: Record<string, unknown>; };
        return [{ name: typeof type === "string" ? type : type.name, props }, ...parts(props.children)];
    };

    const entries: PrintEntry[] = [{ name: "Molo", type: "place", text: "Un molo.\n\n> [!secret] Chi\n> Ugo.", playersMap: map }, { name: "Lettera", type: "item", text: "Vieni.", playersText: "Vieni." }];
    const print = { title: "Il molo", data: {}, chapters: [{ id: "places", entries }], secrets: [{ page: "Molo", name: "Chi" }], used: [], credits: { brought: [], sourced: false } };
    const drawn = parts(Book({ print, world: { map: { maps: [], places: [], roads: [] }, real: new Map() }, sheets: sheetsOf(print, () => false) }));

    it("has the chapters of its pages alone, none that says again where the secrets are", () => {
        expect(drawn.filter((part) => part.name === "section" && part.props.class === "print-chapter").map((part) => part.props["data-section"])).toEqual(["Places"]);
    });

    it("is its front alone, with no page left blank, while nothing is written", () => {
        const nothing = parts(Book({ print: { ...print, chapters: [], secrets: [] }, world: { map: { maps: [], places: [], roads: [] }, real: new Map() }, sheets: [] }));
        expect(nothing.filter((part) => ["Front", "section"].includes(part.name)).map((part) => part.name)).toEqual(["Front"]);
    });

    it("has a blank page before each sheet, the first one's for where the book ends on a front", () => {
        expect(drawn.filter((part) => ["BlankPage", "PlayersSheet"].includes(part.name)).map(({ name, props }) => [name, props.lead])).toEqual([["BlankPage", true], ["PlayersSheet", undefined], ["BlankPage", false], [
            "PlayersSheet",
            undefined,
        ]]);
    });

    it("marks as told what opens a place, a road, someone or something; never the opening, a quest, an event or a document", () => {
        const told = (given: Partial<PrintEntry>): boolean => isTold({ name: "x", text: "", ...given });
        expect(["place", "character", "faction", "creature", "item"].map((type) => told({ type }))).toEqual([true, true, true, true, true]);
        expect(told({ stops: [] })).toBe(true);
        expect([...["topic", "quest", "event"].map((type) => told({ type })), told({}), told({ type: "item", playersText: "Vieni." })]).toEqual([false, false, false, false, false]);
    });
});

describe("the players' sheets on both sides of the paper", () => {
    afterEach(() => vi.unstubAllGlobals());

    /** A book whose first sheet falls on this page, or on the one after while the blank page before it is there. */
    function blanksAfter(page: number, hidden: boolean): boolean[]
    {
        const { a4 } = papers;
        const lead = { hidden, dataset: { lead: "" } };
        // One that led before the author chose other sheets.
        const other = { hidden: true, dataset: {} };
        const sheet = {
            getClientRects: () => {
                const top = (page - 1 + (lead.hidden ? 0 : 1)) * (a4.height + 8);
                return [{ top, bottom: top + 10, left: 0, right: 10, height: 10 }];
            },
        };
        vi.stubGlobal("CSS", { supports: () => true });
        vi.stubGlobal("getComputedStyle", () => ({ direction: "ltr" }));
        startSheetsInFront({ querySelector: () => sheet, querySelectorAll: () => [lead, other], getBoundingClientRect: () => ({ top: 0, left: 0, right: a4.width - 34, width: a4.width - 34 }) } as unknown as HTMLElement, a4);
        return [lead.hidden, other.hidden];
    }

    it("start on an odd page, a blank one before them only where they would fall on an even one, however it was before", () => {
        expect([blanksAfter(3, true), blanksAfter(3, false), blanksAfter(4, true), blanksAfter(4, false)]).toEqual([[true, false], [true, false], [false, false], [false, false]]);
    });
});

describe("a value of the numbers", () => {
    it("is a list's items, the most a counter holds, else its text with a true minus", () => {
        expect(valueWords({ field: "senses", text: "", items: ["darkvision", "smell"], marks: 0 })).toBe("Darkvision, Smell");
        expect(valueWords({ field: "hp", text: "7/11", counter: { value: 7, max: 11 }, marks: 0 } as SheetValue)).toBe("11");
        expect(valueWords({ field: "dex-mod", text: "-1", marks: 0 })).toBe("−1");
    });
});

describe("the rules of the printed page", () => {
    const pages: PageMargins[] = [{ title: "", chapters: "", numbered: false }, { title: 'The "Lock"', chapters: "People · Places", numbered: true }];

    it("say its paper, and a mark a page for its title, its chapters and its number, none on a cover", () => {
        const rules = pageRules(papers.letter, pages, { direction: "ltr", italics: true, number: String });
        expect(rules).toContain("@page { size: letter; margin: 21mm 17mm 19mm;");
        expect(rules).toContain(String.raw`@counter-style print-title { system: fixed; symbols: "" "The \"Lock\""; suffix: ""; }`);
        expect(rules).toContain('@counter-style print-chapters { system: fixed; symbols: "" "People · Places"; suffix: ""; }');
        expect(rules).toContain('@counter-style print-number { system: fixed; symbols: "" "2"; suffix: ""; }');
        expect(rules).toMatch(/@top-left \{ content: counter\(page, print-title\); font: italic /);
    });

    it("turn round for a language written right to left, upright for one without italics", () => {
        const rules = pageRules(papers.a4, pages, { direction: "rtl", italics: false, number: String });
        expect(rules).toMatch(/@top-right \{ content: counter\(page, print-title\); font: 8\.5pt/);
        expect(rules).toContain("size: A4;");
    });

    it("start from the paper of the reader's country, A4 where the language names none", () => {
        expect([["en-US", "en"], ["fr-CA"], ["en"], ["en-GB"], ["it-IT"], []].map(usualPaper)).toEqual(["letter", "letter", "a4", "a4", "a4", "a4"]);
        // The first country named, as a browser in Italian lists American English after it.
        expect([["it-IT", "it", "en-US", "en"], ["en", "en-US"]].map(usualPaper)).toEqual(["a4", "letter"]);
    });
});

describe("the page's address", () => {
    const folders: string[] = [];

    afterEach(() => folders.splice(0).forEach(removeFolder));

    async function statusOf(...kind: string[]): Promise<{ status: number; text: string; }>
    {
        const folder = makeTempFolder();
        folders.push(folder);
        const context = testContext(folder);
        expect((await runCommandLine(["init", "--name", "Il pozzo", "--system", "fake", "--language", "en", ...kind], context)).exitCode).toBe(0);
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0] });

        try {
            const response = await fetch(new URL("/print", dashboard?.url));
            return { status: response.status, text: await response.text() };
        } finally {
            await dashboard?.close();
            session.close();
        }
    }

    it("is there while an adventure is written, never in a game to play", async () => {
        const written = await statusOf("--kind", "writing");
        expect([written.status, written.text]).toEqual([200, expect.stringContaining('<script type="module" src="/print/main.js"></script>')]);
        expect((await statusOf()).status).toBe(404);
    });
});

describe("the credits", () => {
    const owed = { brought: ["The pier is Ada's, CC BY 4.0."], sourced: true, system: "The SRD, CC BY 4.0." };
    const nothing = { brought: [], sourced: false };

    it("say nothing where nothing is owed and nobody signs", () => {
        expect(creditLines({ data: {}, credits: nothing }, false)).toEqual([]);
        expect(creditLines({ data: { license: "CC0 1.0" }, credits: nothing }, false)).toEqual([isolated("CC0 1.0")]);
    });

    it("say the author's licence first, that what follows keeps its own, then the system's credit with its changes, the adventures' brought in and the streets'", () => {
        expect(creditLines({ data: { author: "Ada", license: "CC BY 4.0" }, credits: owed }, true)).toEqual([
            `${isolated("Ada")} · ${isolated("CC BY 4.0")}`,
            "The material credited below keeps its own licence.",
            "The SRD, CC BY 4.0.",
            "Changes were made: this material was adapted into game pages, and may be changed further by the author.",
            "The pier is Ada's, CC BY 4.0.",
            expect.stringContaining("https://opendatacommons.org/licenses/odbl/1-0/"),
        ]);
    });

    it("say it is for personal use only where parts come from the author's documents and no licence is given", () => {
        expect(creditLines({ data: {}, credits: { brought: [], sourced: true } }, false)).toEqual(["Personal use only: parts come from the author's own documents."]);
    });
});
