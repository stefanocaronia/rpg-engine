// The strip of the levels as the page lays it out (LVL-4, D-641): the lines from the top, a «?» only where a known passage leads to a level unseen, one for each
// gap and never a count; on a phone the lines round the character's level; a level's mark; a passage's kind in words where its name does not say it.
import { describe, expect, it } from "vitest";
import type { ShownLevels } from "../src/dashboard/data.ts";
import { levelMark, nearLines, passageKind, type StripLine, stripLines } from "../src/dashboard/place/strip.ts";

/** The lines as words, to read a strip at a glance: a level by its name, a passage as "| road", or "/ road" toward the unseen, the «?», a gap as ":". */
function read(lines: StripLine[]): string[]
{
    return lines.map((line) => line.kind === "level" ? line.level.name : line.kind === "passage" ? `${line.open ? "/" : "|"} ${line.passage.road}` : line.kind === "unknown" ? "?" : ":");
}

const palace: ShownLevels = {
    structure: "Palazzo",
    levels: [{ name: "Soffitta", number: 2 }, { name: "Primo piano", number: 1, here: true, party: ["Ettore"] }, { name: "Piano terra", number: 0, party: ["Lupa"] }],
    passages: [
        { road: "Scala della soffitta", kind: "ladder", upper: "Soffitta", lower: "Primo piano" },
        { road: "Montacarichi", kind: "lift", upper: "Primo piano", lower: "Piano terra" },
        { road: "Scalone", kind: "stairs", upper: "Primo piano", lower: "Piano terra" },
        { road: "Scala di servizio", kind: "stairs", upper: "Piano terra" },
    ],
};

describe("the strip of the levels (LVL-4, D-641)", () => {
    it("lays the levels from the top, the passages between them, a «?» under a passage down to a level unseen", () => {
        expect(read(stripLines(palace))).toEqual(["Soffitta", "| Scala della soffitta", "Primo piano", "| Montacarichi", "| Scalone", "Piano terra", "/ Scala di servizio", "?"]);
    });

    it("gives a level unseen between two known one «?», with the passages of both sides toward it; one over the highest, from below", () => {
        const strip: ShownLevels = {
            structure: "Palazzo",
            levels: [{ name: "Primo piano", number: 1, here: true }, { name: "Cantina", number: -1 }],
            passages: [{ road: "Scala", kind: "stairs", lower: "Primo piano" }, { road: "Scala", kind: "stairs", upper: "Primo piano" }, { road: "Scala", kind: "stairs", lower: "Cantina" }],
        };
        expect(read(stripLines(strip))).toEqual(["?", "/ Scala", "Primo piano", "/ Scala", "?", "/ Scala", "Cantina"]);
    });

    it("joins two known levels with no passage known between them by a gap, and gives a level alone no line but its own", () => {
        const levels = [{ name: "Ponte 1", number: 1 }, { name: "Ponte 3", number: -1, here: true as const }];
        expect(read(stripLines({ structure: "Nave", levels, passages: [] }))).toEqual(["Ponte 1", ":", "Ponte 3"]);
        expect(read(stripLines({ structure: "Nave", levels: [levels[1]], passages: [] }))).toEqual(["Ponte 3"]);
    });

    it("cuts the strip on a phone to the levels next to the character's, every passage that touches one of them, the «?» they lead to", () => {
        // Three floors known round the character's: nothing to leave out, the «?» under the ground floor kept.
        expect(nearLines(stripLines(palace))).toEqual(stripLines(palace));
        const deep: ShownLevels = {
            structure: "Rete",
            levels: [1, 2, 4, 5, 6].map((level) => ({ name: `Livello ${level}`, number: -level, ...(level === 2 ? { here: true as const } : {}) })),
            passages: [
                { road: "Discesa", kind: "ladder", upper: "Livello 1", lower: "Livello 2" },
                { road: "Discesa", kind: "ladder", upper: "Livello 2" },
                { road: "Discesa", kind: "ladder", lower: "Livello 4" },
                { road: "Discesa", kind: "ladder", upper: "Livello 4", lower: "Livello 5" },
                { road: "Pozzo", kind: "ladder", upper: "Livello 5", lower: "Livello 6" },
            ],
        };
        expect(read(stripLines(deep))).toEqual(["Livello 1", "| Discesa", "Livello 2", "/ Discesa", "?", "/ Discesa", "Livello 4", "| Discesa", "Livello 5", "| Pozzo", "Livello 6"]);
        // Livello 5 and 6 are farther: they go with the Pozzo between them; the way down from Livello 4 touches a level shown, and stays.
        expect(read(nearLines(stripLines(deep)))).toEqual(["Livello 1", "| Discesa", "Livello 2", "/ Discesa", "?", "/ Discesa", "Livello 4", "| Discesa"]);
    });

    it("marks a level by its number with its sign, and says a passage's kind where its name does not, none for a plain road", () => {
        expect([levelMark(2), levelMark(0), levelMark(-1)]).toEqual(["+2", "0", "−1"]);
        expect(passageKind({ road: "Montacarichi", kind: "lift" })).toEqual({ label: "lift", icon: "lift" });
        expect(passageKind({ road: "Grand staircase", kind: "stairs" })).toEqual({ icon: "stairs" });
        expect(passageKind({ road: "Discesa", kind: "discesa" })).toEqual({});
        expect(passageKind({ road: "Pozzo", kind: "rope" })).toEqual({ label: "rope" });
        expect(passageKind({ road: "Corridoio", kind: "road" })).toEqual({});
    });
});
