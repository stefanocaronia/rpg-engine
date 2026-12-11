// The frame of the page out of a phone (D-654), as the page measures it: how wide the column is in a window, and whether it fits beside the section, the
// chat's panel and the side bar taken out; the side bar is as the player keeps it, never narrowed by the room: the column gives way first, then the section.
// The column's edge, dragged or moved by keys, makes it wider or narrower within its limits.
import { describe, expect, it } from "vitest";
import { columnAfterKey, columnAtPointer, columnLimits, columnShown, columnWidth } from "../src/dashboard/shell/frame.ts";

describe("the frame of the page (D-654)", () => {
    it("has a column 320 pixels wide up to 1280, an eighth of the window more past it, 400 at most, until the player drags it", () => {
        expect([columnWidth(800), columnWidth(1280), columnWidth(1366), columnWidth(1600), columnWidth(1920), columnWidth(2560)]).toEqual([320, 320, 331, 360, 400, 400]);
    });

    it("keeps the column while the section keeps 400 pixels beside it, the chat's panel and the side bar", () => {
        expect(columnShown(1280, 0, true)).toBe(320);
        expect(columnShown(1920, 480, true)).toBe(400);
        expect(columnShown(1280, 480, false)).toBe(320);
    });

    it("puts the column under the page where the side bar the player keeps open leaves it less than its least; never narrows the bar", () => {
        expect(columnShown(1280, 480, true)).toBeUndefined();
        expect(columnShown(1024, 480, true)).toBeUndefined();
        expect(columnShown(1024, 0, true)).toBe(320);
        expect(columnShown(760, 0, false)).toBeUndefined();
    });

    it("gives the column the width the player dragged it to, between 320 and 480, never past what leaves the section its least", () => {
        expect(columnShown(1920, 0, true, 450)).toBe(450);
        expect(columnShown(1920, 0, true, 900)).toBe(480);
        expect(columnShown(1920, 0, true, 100)).toBe(320);
        expect(columnShown(1280, 480, false, 480)).toBe(341);
        expect(columnLimits(1280, 480, false)).toEqual({ least: 320, most: 341 });
    });

    it("moves its inner edge, the column's start, under the pointer and by the arrows the way they point, Home and End to its limits", () => {
        expect(columnAtPointer(860, { left: 960, right: 1280 }, "ltr")).toBe(420);
        expect(columnAtPointer(420, { left: 0, right: 320 }, "rtl")).toBe(420);
        const limits = { least: 320, most: 480 };
        expect(["ArrowLeft", "ArrowRight", "Home", "End", "a"].map((key) => columnAfterKey(key, 400, "ltr", limits))).toEqual([424, 376, 320, 480, undefined]);
        expect(["ArrowLeft", "ArrowRight"].map((key) => columnAfterKey(key, 400, "rtl", limits))).toEqual([376, 424]);
        expect(columnAfterKey("ArrowLeft", 470, "ltr", limits)).toBe(480);
    });
});
