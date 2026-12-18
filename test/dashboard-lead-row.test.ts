// A card of the Scene before its map as a row on a phone (API 23), and the cards of a package's page code on the page of a thing (API 23).
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";
import type { ShownWidget } from "../src/dashboard/data.ts";

type Row = VNode<{ class?: string; "aria-haspopup"?: string; onClick?: (event: { currentTarget: unknown; }) => void; children?: ComponentChildren; }>;

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { leadRow } = await import(new URL("../src/dashboard/packages/widgets.tsx", import.meta.url).href) as {
    leadRow: (widget: ShownWidget, onOpen: (row: unknown) => void) => Row | null;
};
const { cardsIn } = await import(new URL("../src/dashboard/packages/page-code.tsx", import.meta.url).href) as {
    cardsIn: (loaded: object | Error | undefined, page: string, rail?: boolean) => [string, { page: string; }][] | Error;
};

function lead(shows: ShownWidget["shows"]): ShownWidget
{
    return { id: "shaft.net", extension: "shaft", from: "shaft", title: "Shaft", place: "page", page: "scene", order: -1, own: { place: "page", order: -1 }, shows };
}

// The words a row shows, as a screen reader reads them, its icon aside.
function words(node: ComponentChildren): string
{
    if (typeof node === "string" || typeof node === "number") {
        return String(node);
    }

    if (Array.isArray(node)) {
        return node.map(words).join("");
    }

    if (node === null || typeof node !== "object" || !("props" in node)) {
        return "";
    }

    const props = (node as VNode<{ children?: ComponentChildren; text?: unknown; }>).props;
    return typeof props.text === "string" ? props.text : `${words(props.children)} `;
}

describe("a card of the Scene before its map, on a phone", () => {
    const parts = [{ text: "Level 3 of 5" }];

    it("is a row of its title and its chip, which opens it in a sheet, and says Open at its end", () => {
        let opened: unknown;
        const row = leadRow(lead({ chip: "−3 · hunted", says: "Kira on level 3, hunted.", parts }), (one) => (opened = one));
        expect(row?.props.class).toBe("card lead-row");
        expect(row?.props["aria-haspopup"]).toBe("dialog");
        expect(words(row?.props.children).replace(/\s+/g, " ").trim()).toBe("Shaft −3 · hunted Open");
        row?.props.onClick?.({ currentTarget: "the row" });
        expect(opened).toBe("the row");
    });

    it("says its says where it has no chip, and stays a card where it gives neither", () => {
        expect(words(leadRow(lead({ says: "Kira on level 3.", parts }), () => undefined)?.props.children).replace(/\s+/g, " ").trim()).toBe("Shaft Kira on level 3. Open");
        expect(leadRow(lead({ parts }), () => undefined)).toBeNull();
    });
});

describe("a card of a package's page code on the page of a thing", () => {
    const draw = () => null;
    const loaded = { cards: { fitting: { page: "item", title: "Fitting", widget: "cost", draw }, deck: { page: "sheet", title: "Deck", draw } } };

    it("stands only on the page of a thing, and the thing's error with it when its module broke", () => {
        expect((cardsIn(loaded, "item") as [string, object][]).map(([name]) => name)).toEqual(["fitting"]);
        expect((cardsIn(loaded, "sheet") as [string, object][]).map(([name]) => name)).toEqual(["deck"]);
        const broken = new TypeError("Failed to fetch dynamically imported module");
        expect(cardsIn(broken, "item")).toBe(broken);
    });
});
