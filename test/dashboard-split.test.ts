// The party split among places on the page (D-651): outside turns the Scene asks for the place the player looks at from its tabs, else their own character's;
// while the scene goes by turns, never: the engine shows whose turn it is.
import { describe, expect, it } from "vitest";

type Member = { name: string; role: "pc" | "companion"; };
type View = { kind: "overview"; party: Member[]; foreground?: string; place?: { name: string; }; split?: { place: string; who: string[]; }[]; openScene?: { fighters?: unknown[]; order?: string[]; }; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { placeFocus } = await import(new URL("../src/dashboard/play/places.tsx", import.meta.url).href) as {
    placeFocus: (view: View, looking: string | undefined, own: string | undefined) => string | undefined;
};

const party: Member[] = [{ name: "Ettore", role: "pc" }, { name: "Mira", role: "pc" }, { name: "Lupa", role: "companion" }];
const split = [{ place: "Piazza", who: ["Ettore"] }, { place: "Locanda", who: ["Mira", "Lupa"] }];
const view: View = { kind: "overview", party, foreground: "Ettore", place: { name: "Piazza" }, split };

describe("whose place the Scene asks for (D-651)", () => {
    it("asks for the one looked at elsewhere, else the player's own character; none for what the view shows already", () => {
        expect(placeFocus(view, "Lupa", undefined)).toBe("Lupa");
        expect(placeFocus(view, undefined, "Mira")).toBe("Mira");
        expect(placeFocus(view, undefined, "Ettore")).toBeUndefined();
        expect(placeFocus(view, undefined, undefined)).toBeUndefined();
        // A companion beside the place shown gives nothing more; a player character there comes to the foreground.
        const together: View = { ...view, split: undefined };
        expect(placeFocus(together, "Lupa", undefined)).toBeUndefined();
        expect(placeFocus(together, undefined, "Mira")).toBe("Mira");
    });

    it("asks for none while the scene goes by turns", () => {
        expect(placeFocus({ ...view, openScene: { fighters: [{}], order: ["Mira"] } }, "Lupa", "Mira")).toBeUndefined();
    });
});
