// Who speaks in the chat where more than one player character plays (T-273): the choice beside the player's words, there only with more than one living
// player character; who it starts on, and how long a pick lasts; and the token in the bubble of the player's words.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";
import { speakerNow, speakersOf } from "../src/dashboard/chat/speakers.ts";
import type { ChatSaid, Member } from "../src/dashboard/data.ts";

type SaidProps = { message: ChatSaid; rolls: ReadonlyMap<string, never>; firstTold: ReadonlyMap<string, number>; turnsAgain: boolean; app: string | undefined; by?: Pick<Member, "name" | "role">; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Said } = await import(new URL("../src/dashboard/chat/log.tsx", import.meta.url).href) as { Said: (props: SaidProps) => ComponentChildren; };

const member = (name: string, role: Member["role"] = "pc", dead = false): Member => ({ name, role, dead, counters: [], effects: [] });
const ettore = member("Ettore");
const mira = member("Mira");

describe("who speaks in the chat", () => {
    it("offers no choice with one player character, companions and the dead aside: the chat is as it always was", () => {
        expect(speakersOf([ettore])).toEqual([]);
        expect(speakersOf([ettore, member("Lupa", "companion")])).toEqual([]);
        expect(speakersOf([ettore, member("Bruno", "pc", true)])).toEqual([]);
        expect(speakerNow(speakersOf([ettore]), undefined, "Ettore")).toBeUndefined();
    });

    it("offers the living player characters where more than one plays", () => {
        expect(speakersOf([ettore, member("Lupa", "companion"), mira, member("Bruno", "pc", true)])).toEqual([ettore, mira]);
    });

    it("starts on the one the page calls, whose turn it is or in the foreground, else the first; a pick lasts until the page calls another", () => {
        const speakers = [ettore, mira];
        expect(speakerNow(speakers, undefined, "Mira")).toBe(mira);
        expect(speakerNow(speakers, undefined, undefined)).toBe(ettore);
        expect(speakerNow(speakers, undefined, "Lupa")).toBe(ettore);
        // Picked while the page called Ettore: it stands while it does.
        expect(speakerNow(speakers, { name: "Mira", over: "Ettore" }, "Ettore")).toBe(mira);
        // A fight's turn passes to Ettore's: the pick made before lapses.
        expect(speakerNow(speakers, { name: "Mira", over: undefined }, "Ettore")).toBe(ettore);
        // One picked who no longer plays.
        expect(speakerNow(speakers, { name: "Bruno", over: "Ettore" }, "Ettore")).toBe(ettore);
    });

    it("draws the token of who said the player's words in their bubble, and names them to a screen reader in place of «You»", () => {
        const said: ChatSaid = { id: 3, from: "player", text: "I open the door.", speaker: "Mira" };
        const plain = { rolls: new Map<string, never>(), firstTold: new Map<string, number>(), turnsAgain: false, app: undefined };
        const page = html(Said({ message: said, ...plain, by: mira }));
        expect(page).toContain('<li class="chat-message from-player by-speaker"><span class="visually-hidden">Mira:</span><Token Mira><p class="chat-text">');
        expect(page).toContain('<p class="chat-text">I open the door.</p>');
        // With one character the page gives no one, and the bubble is as ever.
        expect(html(Said({ message: said, ...plain }))).toContain('<li class="chat-message from-player"><span class="visually-hidden">You</span><p class="chat-text">');
    });
});

/** A drawing as markup: each element with its class, function components called, a token by whose it is, the page's text as it stands. */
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

    if (typeof element.type === "function" && element.type.name === "Token") {
        return `<Token ${(element.props as unknown as { member: { name: string; }; }).member.name}>`;
    }

    if (typeof element.type === "function") {
        return html((element.type as (props: object) => ComponentChildren)(element.props));
    }

    const name = element.type === null ? "" : String(element.type);
    const inside = html(element.props.children);
    return name === "" ? inside : `<${name}${element.props.class === undefined ? "" : ` class="${element.props.class}"`}>${inside}</${name}>`;
}
