// The master's words in the chat as the page draws them: the engine's marks drawn in the story's words and in those out of the game alike, as a roll the master
// tells in an aside (T-499); their work between calls apart (T-511); the player's words out of the game as written.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";
import type { ChatSaid, ShownRoll } from "../src/dashboard/data.ts";

type SaidProps = { message: ChatSaid; rolls: ReadonlyMap<string, ShownRoll>; firstTold: ReadonlyMap<string, number>; turnsAgain: boolean; app: string | undefined; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Said } = await import(new URL("../src/dashboard/chat/log.tsx", import.meta.url).href) as { Said: (props: SaidProps) => ComponentChildren; };

const initiative: ShownRoll = { id: "62b850a5", at: "2026-12-13T13:43:33.712Z", by: "player", who: "Spillo", check: "Initiative", notation: "1d10+6", total: 9, text: "1d10+6 = 9 [3] + 6", dice: [{ sides: 10, value: 3 }] };
const rolls = new Map([[initiative.id, initiative]]);

describe("the master's words in the chat", () => {
    it("draws a roll's mark in words out of the game, a block of their own or among the story's, as in the story's", () => {
        for (const text of ["*[OOC: The initiative is his [roll 62b850a5].]*\n\nHe lunges.", "He lunges *[OOC: the initiative is his [roll 62b850a5]]* and slips."]) {
            const page = html(Said({ message: { id: 94, from: "master", text }, rolls, firstTold: new Map([[initiative.id, 94]]), turnsAgain: false, app: undefined }));
            expect(page, text).toContain('<b class="chat-mark-total">9</b>');
            expect(page, text).not.toContain("[roll");
        }
    });

    it("draws a roll once, where the chat tells it first: a later aside naming it again draws nothing there", () => {
        const page = html(Said({ message: { id: 97, from: "master", text: "*[OOC: It is in your rolls [roll 62b850a5].]*" }, rolls, firstTold: new Map([[initiative.id, 94]]), turnsAgain: false, app: undefined }));
        expect(page).not.toContain("chat-mark");
        expect(page).not.toContain("[roll");
    });

    it("draws the master's work between calls as a quiet line of its own, said to a screen reader as their work, never as the story (T-511)", () => {
        const page = html(Said({ message: { id: 98, from: "master", text: "Checking the rules of the *Net*.", work: true }, rolls, firstTold: new Map(), turnsAgain: false, app: undefined }));
        expect(page).toContain('<li class="chat-message from-master work"><span class="visually-hidden">The master at work</span><div class="chat-work">');
        expect(page).toContain("<em>Net</em>");
        expect(page).not.toContain("chat-prose");
    });

    it("leaves the player's words out of the game as written, marks and all", () => {
        const page = html(Said({ message: { id: 96, from: "player", text: "[OOC: what was **my** total? [roll 62b850a5]]" }, rolls, firstTold: new Map(), turnsAgain: false, app: undefined }));
        expect(page).toContain("what was **my** total? [roll 62b850a5]");
    });
});

/** A drawing as markup: each element with its class, function components called, the page's text as it stands. */
function html(node: ComponentChildren): string
{
    if (node === null || node === undefined || typeof node === "boolean") {
        return "";
    }

    if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
        return String(node);
    }

    if (Array.isArray(node)) {
        return node.map(html).join("");
    }

    const element = node as VNode<{ class?: string; children?: ComponentChildren; }>;

    if (typeof element.type === "function") {
        return html((element.type as (props: object) => ComponentChildren)(element.props));
    }

    const name = element.type === null ? "" : String(element.type);
    const inside = html(element.props.children);
    return name === "" ? inside : `<${name}${element.props.class === undefined ? "" : ` class="${element.props.class}"`}>${inside}</${name}>`;
}
