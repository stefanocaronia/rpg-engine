// The place in the Scene (T-653, T-637): closed to a line over its map, in and out of turns; on a phone a package's card that comes first over the character's.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { closesPlace } = await import(new URL("../src/dashboard/play/scene.tsx", import.meta.url).href) as { closesPlace: (place: { map?: object; }, byTurns: boolean) => boolean; };
const sheet = readFileSync(fileURLToPath(new URL("../src/dashboard/style/pages/scene.css", import.meta.url)), "utf8");

describe("the place over its map", () => {
    it("closes to a line where it has a map, and while the scene goes by turns", () => {
        expect(closesPlace({ map: {} }, false)).toBe(true);
        expect(closesPlace({ map: {} }, true)).toBe(true);
        expect(closesPlace({}, true)).toBe(true);
    });

    it("stays whole, its picture and its text, where it has no map and no turns", () => {
        expect(closesPlace({}, false)).toBe(false);
    });
});

describe("the player's turn on a phone", () => {
    // The last rule of the sheet for what the selector ends with, as the phone's come last.
    const orderOf = (what: string): number => Number([...sheet.matchAll(/([^{}]+)\{\s*order: (-?\d+);/g)].filter(([, selector]) => selector.includes(what)).at(-1)?.[2]);

    it("has the turns, the place and a package's card that comes first, then the character's card", () => {
        expect(orderOf(".turn-band.mine) .at-hand")).toBeGreaterThan(orderOf(".widget-cards.lead"));
        expect(orderOf(".widget-cards.lead")).toBe(orderOf(".place-line"));
        expect(orderOf(".place-line")).toBeGreaterThan(orderOf("> .turn-band"));
    });
});
