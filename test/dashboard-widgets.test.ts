// The parts of the extensions' widget cards (D-502), as a screen reader hears them.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";

type Words = string | { text: string; values: Record<string, unknown>; };
type Owner = { widget: { extension: string; module?: string; figures?: Record<string, { width: number; height: number; }>; }; loaded: unknown; place: string; };
type ElementProps = { class?: string; "aria-hidden"?: string; "aria-label"?: string; children?: ComponentChildren; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { figureAlone, isSmall, Track, textOf } = await import(new URL("../src/dashboard/packages/widgets.tsx", import.meta.url).href) as {
    figureAlone: (part: { figure: string; says?: Words; }, owner: Owner | undefined, broken: boolean, onBroken: () => void) => VNode<ElementProps> | null;
    textOf: (text: string | { text: string; values: Record<string, unknown>; }) => string;
    isSmall: (size: { width: number; height: number; }) => boolean;
    Track: (
        props: { track: { label: string; value: number; max: number; look?: "pips" | "bar" | "steps"; held?: number; marked?: number; coming?: number; tone?: "good" | "bad"; }; place?: "start" | "center" | "end"; },
    ) => ComponentChildren;
};
const { Pips } = await import(new URL("../src/dashboard/parts/widgets.tsx", import.meta.url).href) as {
    Pips: (props: { value: { field: string; text: string; marks: number; counter: { value: number; max: number; }; }; label: string; }) => ComponentChildren;
};

describe("a widget's count", () => {
    it("keeps its label in view and names it once to a screen reader, in the count's own name, as pips or as a bar", () => {
        expect(heard(Track({ track: { label: "Pins", value: 2, max: 4, look: "pips" } }))).toEqual({ inView: ["Pins"], read: [], named: ["Pins: 2 of 4"] });
        expect(heard(Track({ track: { label: "Supplies", value: 12, max: 40, look: "bar" } }))).toEqual({ inView: ["Supplies", "12/40"], read: [], named: ["Supplies"] });
    });

    it("says the marks held, failed and coming after its value in its name, and as steps shows their count under them, lit and held (D-507)", () => {
        expect(heard(Track({ track: { label: "Pins", value: 2, max: 6, look: "steps", held: 1, marked: 1 }, place: "center" }))).toEqual({
            inView: ["Pins", "3/6"],
            read: [],
            named: ["Pins: 2 of 6, held: 1, failed: 1"],
        });
        expect(heard(Track({ track: { label: "Pins", value: 2, max: 6, look: "steps", coming: 2 } })).named).toEqual(["Pins: 2 of 6, this roll: 2"]);
        expect(heard(Track({ track: { label: "Failures", value: 2, max: 4, look: "pips", tone: "bad" } })).named).toEqual(["Failures: 2 of 4"]);
    });

    it("draws past twelve steps or ten pips as a bar", () => {
        expect(heard(Track({ track: { label: "Pins", value: 3, max: 14, look: "steps" } })).inView).toEqual(["Pins", "3/14"]);
        expect(heard(Track({ track: { label: "Pins", value: 3, max: 11 } })).named).toEqual(["Pins"]);
    });

    it("draws pips up to twenty where it asks for pips, as its counter's system may, and past five marks their number after them", () => {
        expect(heard(Track({ track: { label: "Wounds", value: 5, max: 11, look: "pips" } }))).toEqual({ inView: ["Wounds", "5/11"], read: [], named: ["Wounds: 5 of 11"] });
        expect(heard(Track({ track: { label: "Wounds", value: 5, max: 20, look: "pips" } })).named).toEqual(["Wounds: 5 of 20"]);
        expect(heard(Track({ track: { label: "Wounds", value: 5, max: 21, look: "pips" } })).named).toEqual(["Wounds"]);
        // Steps beside the page say their number once, after them; in a question's card, under them.
        expect(heard(Track({ track: { label: "Pins", value: 2, max: 8, look: "steps" } })).inView).toEqual(["Pins", "2/8"]);
        expect(heard(Track({ track: { label: "Pins", value: 2, max: 8, look: "steps" }, place: "center" })).inView).toEqual(["Pins", "2/8"]);
    });
});

describe("a counter of the sheet as marks", () => {
    const counted = (value: number, max: number) => ({ field: "wounds", text: `${value}/${max}`, marks: 0, counter: { value, max } });

    it("says its number after its marks past five, as a bar does, and only its marks up to five", () => {
        expect(heard(Pips({ value: counted(5, 11), label: "Wounds" }))).toEqual({ inView: ["5/11"], read: [], named: ["Wounds: 5 of 11"] });
        expect(heard(Pips({ value: counted(2, 5), label: "Wounds" }))).toEqual({ inView: [], read: [], named: ["Wounds: 2 of 5"] });
    });
});

describe("a widget's lead with a figure", () => {
    it("takes the icon's place beside the words only for a figure the size of an icon; one as wide as a bar, if as short, has a row of its own", () => {
        expect([{ width: 40, height: 40 }, { width: 64, height: 20 }, { width: 240, height: 22 }, { width: 40, height: 120 }].map(isSmall)).toEqual([true, true, false, false]);
    });
});

describe("a figure alone in a card", () => {
    const part = { figure: "gun", says: { text: "{rounds} rounds left", values: { rounds: 14 } } };
    const owner = (loaded: unknown): Owner => ({ widget: { extension: "guns", module: "/ext/guns/page.js", figures: { gun: { width: 254, height: 140 } } }, loaded, place: "side" });
    const module = { figures: {} };

    it("draws its figure hidden from a screen reader, which hears its says in its place, the shape it declares kept only while its module comes", () => {
        const drawn = figureAlone(part, owner(module), false, () => undefined);
        expect(heard(drawn)).toEqual({ inView: ["14 rounds left"], read: ["14 rounds left"], named: [] });
        expect(figureOf(drawn)?.kind).toBe("alone");
        expect(figureOf(figureAlone(part, owner(undefined), false, () => undefined))?.kind).toBe("alone waiting");
    });

    it("says its says as the card's words without its module, once its module failed or once it broke, and draws nothing without them", () => {
        for (const shown of [figureAlone(part, undefined, false, () => undefined), figureAlone(part, owner(new Error("gone")), false, () => undefined), figureAlone(part, owner(module), true, () => undefined)]) {
            expect([shown?.props.class, (shown?.props.children as VNode<{ text: unknown; }>).props.text]).toEqual(["widget-text", part.says]);
        }

        expect(figureAlone({ figure: "gun" }, owner(module), true, () => undefined)).toBeNull();
    });
});

describe("a widget's words", () => {
    it("leaves a name its values do not give as written, a name of every object's own included, rather than breaking the page", () => {
        expect([textOf({ text: "Wind {constructor}", values: {} }), textOf({ text: "{toString} and {valueOf}", values: {} })]).toEqual(["Wind {constructor}", "{toString} and {valueOf}"]);
    });
});

/** The props of the figure a figure alone draws: its kind among the page's figures. */
function figureOf(node: VNode<ElementProps> | null): { kind?: string; } | undefined
{
    const drawing = (node?.props.children as ComponentChildren[] | undefined)?.[0] as VNode<ElementProps> | undefined;
    return (drawing?.props.children as VNode<{ kind?: string; }> | undefined)?.props;
}

/** What a part draws: the words in view, those a screen reader reads as text, and the names it gives. */
function heard(node: ComponentChildren): { inView: string[]; read: string[]; named: string[]; }
{
    const said = { inView: [] as string[], read: [] as string[], named: [] as string[] };

    const walk = (child: ComponentChildren, hidden: boolean): void => {
        if (child === null || child === undefined || typeof child === "boolean") {
            return;
        }

        if (typeof child === "string" || typeof child === "number") {
            said.inView.push(String(child));

            if (!hidden) {
                said.read.push(String(child));
            }

            return;
        }

        if (Array.isArray(child)) {
            child.forEach((one: ComponentChildren) => walk(one, hidden));
            return;
        }

        const element = child as VNode<{ "aria-hidden"?: string; "aria-label"?: string; children?: ComponentChildren; }>;
        const label = element.props["aria-label"];

        if (label !== undefined) {
            said.named.push(label);
        }

        walk(element.props.children, hidden || element.props["aria-hidden"] === "true");
    };

    walk(node, false);
    return said;
}
