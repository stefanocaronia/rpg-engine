// The frame of the page out of a phone (D-654), as the page measures it: how wide the column is in a window, whether it fits beside the section, the chat's
// panel taken out, and whether the side bar can stay open beside them; the column stays as long as it fits, the side bar narrowing first.
import { describe, expect, it } from "vitest";
import { columnWidth, frameFit } from "../src/dashboard/shell/frame.ts";

describe("the frame of the page (D-654)", () => {
    it("has a column 320 pixels wide up to 1280, an eighth of the window more past it, 400 at most", () => {
        expect([columnWidth(800), columnWidth(1280), columnWidth(1366), columnWidth(1600), columnWidth(1920), columnWidth(2560)]).toEqual([320, 320, 331, 360, 400, 400]);
    });

    it("keeps the column and the open side bar while the section keeps 400 pixels beside them", () => {
        expect(frameFit(1280, 0)).toEqual({ column: true, sideOpen: true });
        expect(frameFit(1920, 480)).toEqual({ column: true, sideOpen: true });
    });

    it("narrows the side bar to its icons before it puts the column under the page, as beside the chat at 1280", () => {
        expect(frameFit(1280, 480)).toEqual({ column: true, sideOpen: false });
        expect(frameFit(1366, 480)).toEqual({ column: true, sideOpen: false });
        expect(frameFit(800, 0)).toEqual({ column: true, sideOpen: false });
    });

    it("puts the column under the page only where even the icons leave the section less than 400 pixels; the side bar opens again then", () => {
        expect(frameFit(1140, 520)).toEqual({ column: false, sideOpen: true });
        expect(frameFit(700, 0)).toEqual({ column: false, sideOpen: true });
        expect(frameFit(560, 0)).toEqual({ column: false, sideOpen: false });
    });

    it("opens the side bar beside the chat where the player put the column under the page", () => {
        expect(frameFit(1280, 480, false)).toEqual({ column: false, sideOpen: true });
    });
});
