// Whether the open scene goes by turns on the page (D-315, T-502): those in it and an order of them; a fight whose turns ended has no band of the turns.
import { describe, expect, it } from "vitest";

type Scene = { title: string; type: string; who: never[]; order?: string[]; turn?: string; fighters?: { name: string; role: string; }[]; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { hasTurns } = await import(new URL("../src/dashboard/play/turns.tsx", import.meta.url).href) as { hasTurns: (scene: Scene | undefined) => boolean; };

const fighters = [{ name: "Ettore", role: "pc" }, { name: "magro col cappuccio", role: "foe" }];

describe("a scene by turns", () => {
    it("is one with those in it and an order of them", () => {
        expect(hasTurns({ title: "L'agguato", type: "combat", who: [], fighters, order: ["magro col cappuccio", "Ettore"], turn: "Ettore" })).toBe(true);
    });

    it("is not a fight whose turns ended, nor one with no one in it, nor no scene", () => {
        expect(hasTurns({ title: "L'agguato", type: "combat", who: [], fighters })).toBe(false);
        expect(hasTurns({ title: "L'agguato", type: "combat", who: [], fighters, order: [] })).toBe(false);
        expect(hasTurns({ title: "Al guado", type: "social", who: [], order: ["Ettore"] })).toBe(false);
        expect(hasTurns(undefined)).toBe(false);
    });
});
