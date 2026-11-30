import { describe, expect, it } from "vitest";
import { defaultContext } from "../src/core/context.ts";
import { notationLabel } from "../src/dashboard/parts/game-words.ts";
import { checkTargetDice, DiceError, notationParts, outcomeText, readTarget, rollDice, targetOutcome, targetText } from "../src/dice/index.ts";

describe("dice notation", () => {
    it.each([
        ["1d20+5", [14], 19, "1d20+5 = 19 [14] + 5"],
        ["2d20kh1+5", [14, 7], 19, "2d20kh1+5 = 19 [14, (7)] + 5"],
        ["2d20kl1", [14, 7], 7, "2d20kl1 = 7 [(14), 7]"],
        ["4d6dl1", [3, 5, 1, 6], 14, "4d6dl1 = 14 [3, 5, (1), 6]"],
        ["2d6ro<=2", [1, 6, 3], 9, "2d6ro<=2 = 9 [1->6, 3]"],
        ["1d6!", [6, 6, 2], 14, "1d6! = 14 [6, 6, 2]"],
        ["1d6!!", [6, 3], 9, "1d6!! = 9 [6+3]"],
        ["1d10!o", [10, 10], 20, "1d10!o = 20 [10+10]"],
        ["1d10io", [1, 7], -6, "1d10io = -6 [1-7]"],
        ["1d10!oio+3", [5], 8, "1d10!oio+3 = 8 [5] + 3"],
        ["2d10!oio", [10, 4, 1, 1], 14, "2d10!oio = 14 [10+4, 1-1]"],
        ["1d6!o>=5io<=2", [2, 6], -4, "1d6!o>=5io<=2 = -4 [2-6]"],
        ["2d6ro<=2io", [1, 1, 3, 4], 2, "2d6ro<=2io = 2 [1->1-3, 4]"],
        ["6d10>=8", [8, 3, 10, 5, 2, 7], 2, "6d10>=8 = 2 successes [8*, 3, 10*, 5, 2, 7]"],
        ["4dF+2", [1, 0, -1, 1], 3, "4dF+2 = 3 [+, 0, -, +] + 2"],
        ["d%", [57], 57, "d% = 57 [57]"],
        ["1d8-1", [1], 0, "1d8-1 = 0 [1] - 1"],
        ["2d6 + 1d4 + 3", [2, 3, 4], 12, "2d6 + 1d4 + 3 = 12 [2, 3] + [4] + 3"],
    ])("%s with faces %j totals %i", (notation, faces, total, text) => {
        const diceRoll = rollDice(notation, { values: faces });
        expect(diceRoll.total).toBe(total);
        expect(diceRoll.text).toBe(text);
    });

    it("covers the dice of games very different from the fifth edition", () => {
        expect(rollDice("1d6+2", { values: [4] }).total).toBe(6); // Ironsworn action die
        expect(rollDice("2d10", { values: [3, 9] }).total).toBe(12); // Ironsworn challenge dice
        expect(rollDice("3d6kh1", { values: [2, 6, 4] }).total).toBe(6); // Blades in the Dark pool
        expect(rollDice("5d10>=8", { values: [8, 9, 1, 10, 3] }).total).toBe(3); // dice pool with successes
        expect(rollDice("1d10!+5", { values: [10, 4] }).total).toBe(19); // exploding d10
    });

    it.each(["", "d", "1d", "1d1", "0d6", "101d6", "1d6x", "2d20kh1dl1", "1d6!>=1", "4dFkh1", "1d10!o!", "1d10!!o", "1d10ioio", "1d6!o<=3io<=3", "1d6!io=6", "4dFio", "1d20++5", "2d6kh3", "2d6dl2"])(
        "rejects %j",
        (notation) => {
            expect(() => rollDice(notation, { random: () => 1 })).toThrow(DiceError);
        },
    );
});

describe("a notation that does not read", () => {
    it("says the shapes dice are written in, and refuses a number too large to count", () => {
        const roll = (notation: string) => () => rollDice(notation, { random: () => 1 });

        for (const notation of ["", "1d20+", "2d6x", "d"]) {
            expect(roll(notation), notation).toThrow("write dice as 1d20+5, 2d20kh1");
        }

        expect(roll("1d20+99999999999999999999")).toThrow("a number added to the dice is 1000000 at most");
    });
});

describe("a notation in words (D-292)", () => {
    it.each([
        ["2d20kh1+5", "2d20, keep the highest, +5"],
        ["4d6dl1", "4d6, drop the lowest"],
        ["2d6ro<=2+2", "2d6, reroll once on 2 or less, +2"],
        ["1d6!", "1d6, roll one more on 6"],
        ["1d6!!", "1d6, add a die to the die on 6"],
        ["6d10>=8", "6d10, count the dice on 8 or more"],
        ["3d6kh2-1", "3d6, keep the 2 highest, −1"],
    ])("gives %s in parts, which the page writes as %s", (notation, words) => {
        expect(notationLabel(notationParts(notation))).toBe(words);
    });

    it("gives the parts as data: the dice with their rules, and the numbers added", () => {
        expect(notationParts("2d6ro<=2+2")).toEqual([{ dice: "2d6", rerollOnce: { operator: "<=", value: 2 } }, { add: "+2" }]);
        expect(notationParts("1d10!oio")).toEqual([{ dice: "1d10", explode: { condition: { operator: "=", value: 10 }, compound: true, once: true }, implodeOnce: { operator: "=", value: 1 } }]);
    });

    it("says nothing of a notation that is only its dice and numbers, or that cannot be read", () => {
        expect([notationParts("1d20+2"), notationParts("d%"), notationParts("4dF"), notationParts("tre dadi")]).toEqual([undefined, undefined, undefined, undefined]);
    });
});

describe("physical dice", () => {
    it("gives the value of each die, dropped ones included, for a roll kept for later (KEP-2)", () => {
        expect(rollDice("2d20kh1+3", { values: [14, 3] }).faces).toEqual([14, 3]);
        expect(rollDice("1d6+2", { values: [5] }).faces).toEqual([5]);
    });

    it("rejects an impossible face", () => {
        expect(() => rollDice("1d6", { values: [9] })).toThrow("Impossible value 9 on a d6");
        expect(() => rollDice("4dF", { values: [2, 0, 0, 0] })).toThrow("Impossible value 2 on a Fudge die");
    });

    it("asks for missing faces and refuses extra ones", () => {
        expect(() => rollDice("2d20kh1", { values: [14] })).toThrow("needs at least 2 values (2 d20)");
        expect(() => rollDice("1d6!", { values: [6] })).toThrow("needs one more d6");
        expect(() => rollDice("1d10io", { values: [1] })).toThrow("needs one more d10, for a reroll, an explosion or an implosion");
        expect(() => rollDice("1d10!o", { values: [10, 10, 3] })).toThrow("Too many values: 3 given, but the roll used 2");
        expect(() => rollDice("1d6", { values: [3, 4] })).toThrow("Too many values");
    });
});

describe("digital dice", () => {
    it("stays within the faces of the dice", () => {
        const random = defaultContext().random;

        for (let index = 0; index < 1000; index++) {
            const d20 = rollDice("1d20", { random }).total;
            const fudge = rollDice("4dF", { random }).total;
            expect(d20).toBeGreaterThanOrEqual(1);
            expect(d20).toBeLessThanOrEqual(20);
            expect(fudge).toBeGreaterThanOrEqual(-4);
            expect(fudge).toBeLessThanOrEqual(4);
        }
    });
});

describe("each die as it was thrown (D-279)", () => {
    it("gives each die's sides and face, what was dropped, rerolled, added by explosions or a success, for a page that shows the throw", () => {
        expect(rollDice("2d20kh1+5", { values: [14, 7] }).dice).toEqual([{ sides: 20, value: 14 }, { sides: 20, value: 7, dropped: true }]);
        expect(rollDice("2d6ro<=2", { values: [1, 6, 3] }).dice).toEqual([{ sides: 6, value: 6, rerolledFrom: 1 }, { sides: 6, value: 3 }]);
        expect(rollDice("1d6!!", { values: [6, 3] }).dice).toEqual([{ sides: 6, value: 9, faces: [6, 3] }]);
        expect(rollDice("2d10>=8", { values: [8, 3] }).dice).toEqual([{ sides: 10, value: 8, success: true }, { sides: 10, value: 3, success: false }]);
        expect(rollDice("d% + 2", { values: [57] }).dice).toEqual([{ sides: 100, value: 57 }]);
    });

    it("tells an imploded die by its second face, subtracted, and gives the faces in the order they were thrown", () => {
        const imploded = rollDice("2d10!oio", { values: [1, 7, 10, 2] });
        expect(imploded.dice).toEqual([{ sides: 10, value: -6, faces: [1, 7], imploded: true }, { sides: 10, value: 12, faces: [10, 2] }]);
        expect(imploded.faces).toEqual([-6, 12]);
        expect(imploded.total).toBe(6);
    });

    it("explodes and implodes digital dice once, with the faces the generator gives", () => {
        const faces = [10, 10, 1, 10];
        const random = (): number => faces.shift() ?? 5;
        expect(rollDice("1d10!o", { random }).dice).toEqual([{ sides: 10, value: 20, faces: [10, 10] }]);
        expect(rollDice("1d10io", { random }).dice).toEqual([{ sides: 10, value: -9, faces: [1, 10], imploded: true }]);
        expect(faces).toEqual([]);
    });
});

describe("a target to reach (ASK-16)", () => {
    const noField = (name: string): number => {
        throw new Error(`no ${name}`);
    };

    it.each([
        [">= 15", "1d20", [15], true, undefined],
        [">= 15", "1d20", [14], false, undefined],
        ["> 15", "1d20", [15], false, undefined],
        ["< 6", "1d10", [5], true, undefined],
        ["<= 12", "1d20", [12], true, undefined],
        ["<= 12", "1d20", [13], false, undefined],
        ["≥ 15", "1d20+3", [12], true, undefined],
        [">= 15, natural 1 fails", "1d20+20", [1], false, 1],
        [">= 15, natural 20 succeeds", "1d20", [20], true, 20],
        ["<= 12, natural 10 fails", "1d10+0", [10], false, 10],
        [">= 15, natural 1 fails, natural 20 succeeds", "2d20kh1", [20, 1], true, 20],
        [">= 15, natural 1 fails", "2d20kh1", [1, 3], false, undefined],
        [">= 8, natural 1 fails", "1d6!", [6, 1], false, undefined],
        [">= 8, natural 6 succeeds", "1d6!", [6, 1], true, 6],
    ])("%s on %s with faces %j: met %s, natural %s", (text, notation, faces, met, natural) => {
        const target = readTarget(text, noField);
        checkTargetDice(target, notation);
        const outcome = targetOutcome(target, rollDice(notation, { values: faces }));
        expect(outcome.met).toBe(met);
        expect(outcome.natural).toBe(natural);
    });

    it("reads a field in place of the number, and writes itself back", () => {
        const target = readTarget("<= dex, natural 20 fails", (name) => (name === "dex" ? 13 : noField(name)));
        expect(target).toEqual({ operator: "<=", value: 13, faces: [{ face: 20, succeeds: false }], field: "dex" });
        expect(targetText(target)).toBe("<= dex, natural 20 fails");
        expect(outcomeText({ ...target, met: false, natural: 20 })).toBe("target <= dex (13), natural 20 fails: failed, on a natural 20");
        expect(outcomeText({ ...readTarget("> 9", noField), met: true })).toBe("target > 9: succeeded");
    });

    it("refuses what is no target, and natural faces of more than one die or one the die never shows", () => {
        expect(() => readTarget("15", noField)).toThrow('"15" is no target: give target as a comparison and a number, such as ">= 10" (at least)');
        expect(() => readTarget("= 15", noField)).toThrow(DiceError);
        expect(() => readTarget(">= 15, 1 fails", noField)).toThrow('"1 fails" in ">= 15, 1 fails" is no natural face: write it as natural 1 fails or natural 20 succeeds');
        expect(() => checkTargetDice(readTarget(">= 10, natural 1 fails", noField), "3d6")).toThrow("A natural face decides only a roll that keeps one die, as 1d20 or 2d20kh1; 3d6 keeps 3");
        expect(() => checkTargetDice(readTarget(">= 10, natural 20 succeeds", noField), "1d10+2")).toThrow("1d10+2 never shows a natural 20: give a face its die has.");
        expect(() => checkTargetDice(readTarget(">= 10", noField), "3d6")).not.toThrow();
    });
});
