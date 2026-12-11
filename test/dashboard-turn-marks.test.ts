// The marks of a turn in the band (D-453, TRN-4): the uses that stand alone, then after a use those its system shows within it, "or" between, a mark for
// each of their most, those spent empty, how many are left; as they show and as a screen reader hears them.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";

type Mark = { use: string; used: boolean; within?: string; left?: number; most?: number; };
type Props = { class?: string; "aria-hidden"?: string; children?: ComponentChildren; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { TurnMarks } = await import(new URL("../src/dashboard/play/turns.tsx", import.meta.url).href) as {
    TurnMarks: (props: { marks: Mark[]; }) => VNode<Props>;
};

describe("the marks of a turn", () => {
    it("are each use alone as before: a mark, its name, free or used", () => {
        const marks = shown([{ use: "action", used: true }, { use: "bonus action", used: false }, { use: "reaction", used: false }]);
        expect(marks).toEqual([
            { kind: "used", signs: "◇", inView: "Action", heard: "Action: used" },
            { kind: "free", signs: "◆", inView: "Bonus action", heard: "Bonus action: free" },
            { kind: "free", signs: "◆", inView: "Reaction", heard: "Reaction: free" },
        ]);
    });

    it("draw a use within another after it, with or between, a mark for each of its most, the spent ones empty, and how many are left", () => {
        const marks = shown([
            { use: "movement", used: false },
            { use: "action", used: true },
            { use: "net action", used: false, within: "action", left: 2, most: 3 },
        ]);
        expect(marks.at(-1)).toEqual({ kind: "free within", signs: "◆◆◇", inView: "or Net action 2/3", heard: "or Net action: 2 of 3" });
        expect(marks.map((mark) => mark.inView)).toEqual(["Movement", "Action", "or Net action 2/3"]);
    });

    it("empty and struck once none is left, by its most or by the use that holds it gone to something else", () => {
        const [, , net] = shown([{ use: "movement", used: false }, { use: "action", used: true }, { use: "net action", used: true, within: "action", left: 0, most: 3 }]);
        expect(net).toEqual({ kind: "used within", signs: "◇◇◇", inView: "or Net action 0/3", heard: "or Net action: 0 of 3" });
    });

    it("are one mark for a use without a most, and those for whom no holder shows come at the end, with no or", () => {
        const marks = shown([
            { use: "deed", used: false },
            { use: "flourish", used: false },
            { use: "strike", used: false, within: "deed" },
            { use: "invocation", used: false, within: "rite" },
        ]);
        expect(marks.map((mark) => [mark.inView, mark.signs])).toEqual([["Deed", "◆"], ["or Strike", "◆"], ["Flourish", "◆"], ["Invocation", "◆"]]);
    });
});

/** Each mark of the band: its classes, its signs (full or empty), the words in view, and what a screen reader hears. */
function shown(marks: Mark[]): { kind: string; signs: string; inView: string; heard: string; }[]
{
    const list = TurnMarks({ marks });
    return children(list).map((item) => {
        const words = { inView: [] as string[], heard: [] as string[], signs: "" };
        walk(item, false, false, words);
        // A used one's marks are all empty, by its class.
        const kind = item.props.class ?? "";
        return { kind, signs: kind.split(" ").includes("used") ? words.signs.replaceAll("◆", "◇") : words.signs, inView: words.inView.join(" "), heard: words.heard.join(" ") };
    });
}

/** Gathers what a part of a mark shows and says: words in view unless only for a screen reader, words heard unless hidden from one, and its signs. */
function walk(node: ComponentChildren, hidden: boolean, offView: boolean, words: { inView: string[]; heard: string[]; signs: string; }): void
{
    if (node === null || node === undefined || typeof node === "boolean") {
        return;
    }

    if (typeof node === "string" || typeof node === "number") {
        if (!offView) {
            words.inView.push(String(node));
        }

        if (!hidden) {
            words.heard.push(String(node));
        }

        return;
    }

    if (Array.isArray(node)) {
        node.forEach((one: ComponentChildren) => walk(one, hidden, offView, words));
        return;
    }

    const element = node as VNode<Props>;
    const kinds = (element.props.class ?? "").split(" ");

    if (kinds.includes("mark-pip")) {
        words.signs += kinds.includes("spent") ? "◇" : "◆";
    }

    walk(element.props.children, hidden || element.props["aria-hidden"] === "true", offView || kinds.includes("visually-hidden"), words);
}

/** The elements a list holds. */
function children(node: VNode<Props>): VNode<Props>[]
{
    return [node.props.children].flat(Infinity as 1).filter((child): child is VNode<Props> => typeof child === "object" && child !== null);
}
