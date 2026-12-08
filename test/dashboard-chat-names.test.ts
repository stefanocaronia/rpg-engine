// The pages the co-author names in the chat of a campaign for writing, made links to their entries in the adventure's document (AUT-6): whole words with
// their page's case, the longest name first; never inside brackets, as an engine's mark or a link, nor in code.
import { describe, expect, it } from "vitest";
import { entryLinks } from "../src/dashboard/adventure/links.ts";
import { namesLinked } from "../src/dashboard/chat/names.ts";
import type { AdventureDocument } from "../src/dashboard/data.ts";

const names = ["Bertoldo", "Guado", "Locanda del Guado", "Re"];

describe("the names the co-author writes", () => {
    it("links each name of a page, the longest first, as often as it is written", () => {
        expect(namesLinked("Bertoldo aspetta alla Locanda del Guado; poi Bertoldo scende al Guado.", names))
            .toBe("[[Bertoldo]] aspetta alla [[Locanda del Guado]]; poi [[Bertoldo]] scende al [[Guado]].");
    });

    it("links only a whole word with its page's case, and never a name under three letters", () => {
        expect(namesLinked("Guadoscuro, il guado e i Bertoldoni; il Re dorme.", names)).toBe("Guadoscuro, il guado e i Bertoldoni; il Re dorme.");
        expect(namesLinked("«Bertoldo», disse.", names)).toBe("«[[Bertoldo]]», disse.");
    });

    it("leaves what stands in brackets and code as written", () => {
        expect(namesLinked("[[Bertoldo]] e [clock Guado] e [roll 3fa] e `Guado` e Guado", names)).toBe("[[Bertoldo]] e [clock Guado] e [roll 3fa] e `Guado` e [[Guado]]");
        expect(namesLinked("```\nBertoldo\n```\nBertoldo", names)).toBe("```\nBertoldo\n```\n[[Bertoldo]]");
    });

    it("leaves the words as they are without names, or with names a link cannot hold", () => {
        expect(namesLinked("Bertoldo", [])).toBe("Bertoldo");
        expect(namesLinked("La porta [chiusa] di Bertoldo", ["La porta [chiusa]", "Bertoldo"])).toBe("La porta [chiusa] di [[Bertoldo]]");
    });
});

describe("where a name of the document leads", () => {
    const document = {
        title: "La torre",
        data: {},
        gaps: [],
        chapters: [
            { id: "people", entries: [{ name: "Bertoldo" }] },
            { id: "places", entries: [{ name: "Locanda del Guado" }] },
            { id: "secrets", entries: [{ name: "Bertoldo" }, { name: "Solo un segreto" }] },
        ],
    } as unknown as AdventureDocument;

    it("leads each page to its entry in its chapter, by its name without case or accents; the secrets' chapter leads nowhere of its own", () => {
        const links = entryLinks(document);
        expect(links.names).toEqual(["Bertoldo", "Locanda del Guado"]);
        expect(links.to("bertoldo")).toBe("#/adventure/people/Bertoldo");
        expect(links.to("Locanda del Guado")).toBe("#/adventure/places/Locanda%20del%20Guado");
        expect(links.to("Solo un segreto")).toBeUndefined();
    });
});
