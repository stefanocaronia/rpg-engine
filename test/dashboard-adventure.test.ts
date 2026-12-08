// The adventure's document on its author's page (D-630): what it lacks in the page's words, and its places as a tree.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type GapCode as EngineGapCode, gapCodes } from "../src/commands/shared/campaign/gaps.ts";
import { chapterLacks, checkPrompt, handStart, lackLine, lackNote, lackPrompt, lacksCount } from "../src/dashboard/adventure/gaps.ts";
import { placeTree } from "../src/dashboard/adventure/tree.ts";
import type { AdventureChapter, AdventureDocument, Gap, GapCode, PlaceEntry } from "../src/dashboard/data.ts";
import { setLanguage } from "../src/dashboard/text.ts";
import { pageFolder } from "./i18n/phrases.ts";

// The page's codes are the engine's: a code the engine adds fails here until the page has its words for it.
const sameCodes: [GapCode] extends [EngineGapCode] ? ([EngineGapCode] extends [GapCode] ? true : false) : false = true;
const codes = gapCodes.filter((code) => code !== "unsaid");

const gap = (code: GapCode, more: Partial<Gap> = {}): Gap => ({ code, text: `the engine's words for ${code}`, ...more });

describe("the author's hand on the document (D-642)", () => {
    it("writes by hand only a page's own text or secret, under its own card; fields, pages to make and lines of no page stay the co-author's", () => {
        expect(handStart([gap("place-no-text", { page: "Cantina" })], "cantina")).toBe("");
        expect(handStart([gap("opening-no-text", { page: "Inizio" })], "Inizio")).toBe("");
        expect(handStart([gap("no-secret", { page: "Bruna" })], "Bruna")).toBe("> [!secret] Secret\n> ");
        expect(handStart([gap("opening-no-secret", { page: "Inizio" })], "Inizio")).toMatch(/^> \[!secret\] /);
        const coauthors = (["creature-no-numbers", "no-voice", "place-no-map", "place-no-position", "no-page", "quest-no-steps"] as GapCode[]).map((code) => handStart([gap(code, { page: "Bruna" })], "Bruna"));
        expect(coauthors).toEqual(coauthors.map(() => undefined));
        expect(handStart([gap("place-no-text", { page: "Cantina" })], "Bruna")).toBeUndefined();
        expect(handStart([gap("no-opening")], "Inizio")).toBeUndefined();
    });

    it("asks the co-author, unseen, to check a page written by hand: spelling and its logic in the adventure, proposals before any change", () => {
        const prompt = checkPrompt("Bruna");
        expect(prompt).toContain("Read it with show Bruna");
        expect(prompt).toContain("spelling and grammar");
        expect(prompt).toContain("its logic against the rest of the adventure");
        expect(prompt).toContain("write nothing before the author's yes");
        expect(prompt).toContain("Answer in the adventure's language.");
    });
});

describe("the adventure's document", () => {
    it("says each thing it lacks in words of its own, the page and the names in them, never the engine's text", () => {
        const values = { start: "Rocca di Vetta", name: "Porto Salso", pages: "Alba; Inizio" };
        const lines = codes.map((code) => lackLine([gap(code, { values, page: "Sorella Ilde" })]));
        expect(new Set(lines).size).toBe(codes.length);
        expect(lines.filter((words) => words.includes("{") || words.includes("the engine's words"))).toEqual([]);
        expect(lackLine([gap("start-not-a-place", { values })])).toBe("A page for Rocca di Vetta, where the adventure starts: still to write.");
    });

    it("asks the co-author, unseen, for what lacks in the engine's words, to check with the page first, or with status for a line of no page", () => {
        const map = lackPrompt([gap("place-no-map", { page: "Cantina" })]);
        expect(map).toContain("still missing: the engine's words for place-no-map.");
        expect(map).toContain("Check first with show Cantina that it still is");
        expect(map).toContain("as you agreed with the author");
        const unsaid = lackPrompt([gap("unsaid", { text: "the party for whoever runs it" }), gap("unsaid", { text: "the length for whoever runs it" })]);
        expect(unsaid).toContain("still missing: the party for whoever runs it; the length for whoever runs it. Check first with status");
        // The chat says what was asked, as the table's line: of the page, or of the whole adventure.
        expect(lackNote([gap("place-no-map", { page: "Cantina" })])).toEqual({ code: "lack-asked", page: "Cantina" });
        expect(lackNote([gap("unsaid", { text: "the party" })])).toEqual({ code: "lack-asked" });
    });

    it("puts the data not said yet in one line with the opening, and counts a chapter's lines with its pages' (AUT-6)", () => {
        const unsaid = [gap("unsaid", { values: { entry: "party" } }), gap("unsaid", { values: { entry: "content" } })];
        const opening: AdventureChapter = { id: "opening", entries: [], gaps: [gap("no-opening", { stops: true })] };
        const people = { id: "people", gaps: [], entries: [{ gaps: [gap("no-voice"), gap("no-secret")] }, { gaps: [] }] } as unknown as AdventureChapter;
        const document: AdventureDocument = { title: "La torre", data: {}, gaps: unsaid, chapters: [opening, people] };
        expect(chapterLacks(document, opening)).toEqual([unsaid, [opening.gaps[0]]]);
        expect(chapterLacks(document, people)).toEqual([]);
        expect([lacksCount(document, opening), lacksCount(document, people)]).toEqual([2, 2]);
        expect(lackLine(unsaid)).toBe("Still to say for whoever runs it: the party and the strong themes.");
    });

    it("reads what it lacks in the page's language", async () => {
        const italian = (): Promise<Record<string, string>> => Promise.resolve(JSON.parse(readFileSync(join(pageFolder, "i18n", "it.json"), "utf8")) as Record<string, string>);

        try {
            await setLanguage("it", italian);
            expect(lackLine([gap("no-voice")])).toBe("Come parla: ancora da scrivere.");
        } finally {
            await setLanguage("en");
        }
    });

    it("puts each place under the nearest that holds it among them, the others at the root, in the order given", () => {
        const place = (name: string, within?: string[]): PlaceEntry => ({ name, type: "place", summary: "", text: "", gaps: [], ...(within === undefined ? {} : { within }) });
        const places = [place("Valle"), place("Torre", ["Rocca", "Valle"]), place("Rocca", ["Valle"]), place("Cella", ["Torre", "Rocca", "Valle"]), place("Guado", ["Regno"])];
        const tree = placeTree(places);
        expect(tree.roots.map((one) => one.name)).toEqual(["Valle", "Guado"]);
        expect([...tree.children].map(([holder, held]) => [holder, held.map((one) => one.name)])).toEqual([["Rocca", ["Torre"]], ["Valle", ["Rocca"]], ["Torre", ["Cella"]]]);
    });

    it("draws every place with a cycle in what holds what, those in the cycle at the root", () => {
        const place = (name: string, within: string[]): PlaceEntry => ({ name, type: "place", summary: "", text: "", gaps: [], within });
        const tree = placeTree([place("Torre", ["Rocca", "Torre"]), place("Rocca", ["Torre", "Rocca"]), place("Cella", ["Torre", "Rocca"])]);
        expect(tree.roots.map((one) => one.name)).toEqual(["Torre", "Rocca"]);
        expect([...tree.children].map(([holder, held]) => [holder, held.map((one) => one.name)])).toEqual([["Torre", ["Cella"]]]);
    });

    it("has the engine's codes, and says one it does not know by the engine's own sentence, never an empty line", () => {
        expect(sameCodes).toBe(true);
        const unknown = gap("brand-new" as GapCode, { text: "a map of the well", page: "Pozzo" });
        expect(lackLine([unknown])).toBe("a map of the well");
    });

    it("says a start that names a page of another type is no place, with what it is", () => {
        const values = { start: "Bruna", type: "character" };
        expect(lackLine([gap("start-not-a-place", { values })])).toBe("Bruna is no place (Person): where the adventure starts, still to say.");
    });
});
