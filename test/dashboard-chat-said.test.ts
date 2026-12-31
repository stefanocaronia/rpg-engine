// The master's words in the chat as the page draws them: the engine's marks drawn in the story's words and in those out of the game alike, as a roll the master
// tells in an aside (T-499); their work between calls apart (T-511); the player's words out of the game as written.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";
import type { ChatSaid, ShownRoll } from "../src/dashboard/data.ts";

type SaidProps = { message: ChatSaid; rolls: ReadonlyMap<string, ShownRoll>; firstTold: ReadonlyMap<string, number>; turnsAgain: boolean; app: string | undefined; party?: readonly string[]; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Said, Work, readyAddress } = await import(new URL("../src/dashboard/chat/log.tsx", import.meta.url).href) as {
    Said: (props: SaidProps) => ComponentChildren;
    Work: (props: { notes: ChatSaid[]; }) => ComponentChildren;
    readyAddress: (page: string, values: Record<string, string>, party: readonly string[]) => string;
};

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

    it("draws in a roll's pill its target after the total and an oracle's answer after its number, in the page's words (T-514)", () => {
        const attack: ShownRoll = { ...initiative, id: "a1a1a1a1", check: "Athletics", total: 14, target: { met: true, operator: ">=", value: 13, faces: [] } };
        const oracle: ShownRoll = { id: "0e0e0e0e", at: initiative.at, by: "master", notation: "d100", total: 51, text: "50/50 (50%): [d100 = 51] No.", dice: [{ sides: 100, value: 51 }], oracle: { chance: 50, yes: false } };
        const both = new Map([[attack.id, attack], [oracle.id, oracle]]);
        const page = html(
            Said({ message: { id: 99, from: "master", text: "He climbs [roll a1a1a1a1]. Nothing hangs there [roll 0e0e0e0e]." }, rolls: both, firstTold: new Map([[attack.id, 99], [oracle.id, 99]]), turnsAgain: false, app: undefined }),
        );
        expect(page).toContain('<span>Athletics</span><b class="chat-mark-total">14</b><span class="chat-mark-target">≥ 13</span><span class="outcome chat-mark-outcome met">');
        expect(page).toContain('<span>Oracle</span><b class="chat-mark-total">51</b><span class="chat-mark-answer">No</span><span class="visually-hidden">d100 = 51, 50%, No</span>');
        expect(page).not.toContain("[d100 = 51]");
    });

    it("names a copy the character does not know by name, whose turn it is, as the turns column does (T-514)", () => {
        const turns = { order: ["Lucia", "creature 2"], turn: "creature 2" };
        const page = html(Said({ message: { id: 100, from: "master", text: "[turns] The orc swings.", marks: { turns } }, rolls, firstTold: new Map(), turnsAgain: false, app: undefined }));
        expect(page).toContain('<span class="chat-turns-name">Creature 2</span>');
    });

    it("draws a roll once, where the chat tells it first: a later aside naming it again draws nothing there", () => {
        const page = html(Said({ message: { id: 97, from: "master", text: "*[OOC: It is in your rolls [roll 62b850a5].]*" }, rolls, firstTold: new Map([[initiative.id, 94]]), turnsAgain: false, app: undefined }));
        expect(page).not.toContain("chat-mark");
        expect(page).not.toContain("[roll");
    });

    it("draws the master's work between calls as a line that says so, their words closed under it, never as the story (T-511, T-618)", () => {
        const page = html(Work({ notes: [{ id: 98, from: "master", text: "Checking the rules of the *Net*.", work: true }, { id: 99, from: "master", text: "Now Corti arrives.", work: true }] }));
        expect(page).toContain('<li class="chat-message from-master work"><details class="chat-work"><summary>The master at work</summary><div>');
        expect(page).toContain("<em>Net</em>");
        expect(page).toContain("Now Corti arrives.");
        expect(page).not.toContain("<details open");
        expect(page).not.toContain("chat-prose");
    });

    it("makes the name in the line that a picture is ready a link to where the picture shows: the sheet, the journal's quests or the world (T-243)", () => {
        const ready = { id: 101, from: "table" as const, text: "The picture of Scala dei frati is ready.", code: "picture-ready", values: { page: "Scala dei frati", type: "place" } };
        const page = html(Said({ message: ready, rolls, firstTold: new Map(), turnsAgain: false, app: undefined, party: ["Bruna"] }));
        expect(page).toContain('<p class="chat-text">The picture of <a class="md-link">Scala dei frati</a> is ready.</p>');
        expect(readyAddress("Scala dei frati", { type: "place" }, ["Bruna"])).toBe("#/world/lore/Scala%20dei%20frati");
        expect(readyAddress("Il pozzo", { type: "quest" }, ["Bruna"])).toBe("#/journal/quests/Il%20pozzo");
        expect(readyAddress("Bruna", { type: "character" }, ["Bruna"])).toBe("#/party/Bruna");
        // A line kept before the page's type came: the world.
        expect(readyAddress("Anwy", {}, [])).toBe("#/world/lore/Anwy");
        // One known by sight alone: by what was seen, as World names them, to their page there.
        const stranger = { ...ready, values: { page: "figura velata", type: "character", seen: "seen-1-1" } };
        expect(html(Said({ message: stranger, rolls, firstTold: new Map(), turnsAgain: false, app: undefined }))).toContain('The picture of <a class="md-link">Figura velata</a> is ready.');
        expect(readyAddress("figura velata", stranger.values, [])).toBe("#/world/lore/seen-1-1");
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
