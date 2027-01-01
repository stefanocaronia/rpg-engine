// A newer version of an AI app, as the page says it where an app is chosen (T-663): a note with the button that updates it where the engine does, who updates
// it where it does not, why the last try failed; nothing for an app up to date, and a line of its own while a chat plays in it.
import type { ComponentChildren, VNode } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changeMaster, type HostWish } from "../src/dashboard/api.ts";
import { updateDone } from "../src/dashboard/chat/choice.ts";
import type { ChatHost } from "../src/dashboard/data.ts";

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { ChatNeed, HostUpdate, newerWhilePlaying, StateWords } = await import(new URL("../src/dashboard/chat/apps.tsx", import.meta.url).href) as {
    ChatNeed: (props: { host: ChatHost; onWish(wish: HostWish): void; }) => ComponentChildren;
    HostUpdate: (props: { host: ChatHost; onWish(wish: HostWish): void; }) => ComponentChildren;
    newerWhilePlaying: (host: ChatHost | undefined) => string | undefined;
    StateWords: (props: { state: string; metered?: boolean; newer?: boolean; }) => ComponentChildren;
};

const current: ChatHost = { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: [], models: [], version: "2.1.358" };
const old: ChatHost = { ...current, newer: "2.1.401", update: { by: "engine" } };

describe("a newer version of an app, where an app is chosen", () => {
    it("says it with both versions, and the button asks the update of that app", () => {
        const wishes: HostWish[] = [];
        const drawn = drawing(HostUpdate({ host: old, onWish: (wish) => wishes.push(wish) }));
        expect(drawn.words).toContain("Claude Code 2.1.401 is out, and you have 2.1.358. New versions often bring new models.");
        expect(drawn.buttons.map((button) => button.words)).toEqual(["Update Claude Code"]);
        drawn.buttons[0]?.press();
        expect(wishes).toEqual([{ update: { host: "claudeCode" } }]);
    });

    it("says nothing of an app up to date, or whose version is not known", () => {
        expect(HostUpdate({ host: current, onWish: () => undefined })).toBeNull();
        expect(HostUpdate({ host: { ...current, version: undefined } as unknown as ChatHost, onWish: () => undefined })).toBeNull();
    });

    it("has no button where the engine does not update it, and says who does, with the command where it is known", () => {
        const byApp = drawing(HostUpdate({ host: { ...old, update: { by: "app" } }, onWish: () => undefined }));
        expect([byApp.buttons.length, byApp.words]).toEqual([0, expect.stringContaining("It came with a desktop app, which updates it by itself")]);
        const byHand = drawing(HostUpdate({ host: { ...old, update: { by: "hand" } }, onWish: () => undefined }));
        expect([byHand.buttons.length, byHand.words]).toEqual([0, expect.stringContaining("update it the way you installed it")]);
        const command = drawing(HostUpdate({ host: { ...old, update: { by: "hand", command: "brew upgrade claude-code" } }, onWish: () => undefined }));
        expect(command.words).toContain("open a terminal, write this command");
        expect(command.texts).toContain("brew upgrade claude-code");
    });

    it("says why the last try failed and offers it again, and that another window is at it, which is no failure", () => {
        const failed = drawing(HostUpdate({ host: { ...old, updateWhy: "in use", updateCode: "update-in-use", updateValues: { host: "Claude Code" } }, onWish: () => undefined }));
        expect(failed.words).toContain("It did not update: other programs are using Claude Code. Close them, then try again.");
        expect(failed.buttons.map((button) => button.words)).toEqual(["Try again"]);
        const elsewhere = drawing(HostUpdate({ host: { ...old, updateWhy: "under way", updateCode: "elsewhere" }, onWish: () => undefined }));
        expect(elsewhere.words).toContain("Claude Code is being updated from another window of RPG Engine");
        expect(elsewhere.words).not.toContain("It did not update");
        // At work on a different app: that one is named, never the one pressed (T-692).
        const values = { host: "OpenCode", work: "install" };
        const other = drawing(HostUpdate({ host: { ...old, updateWhy: "under way", updateCode: "elsewhere", updateValues: values }, onWish: () => undefined }));
        expect(other.words).toContain("OpenCode is being installed from another window of RPG Engine");
        expect(other.words).not.toContain("Claude Code is being");
        const missing: ChatHost = { ...current, found: false, install: { page: "https://example.org", engine: true }, installWhy: "under way", installCode: "elsewhere" };
        expect(drawing(ChatNeed({ host: { ...missing, installValues: { ...values, work: "update" } }, onWish: () => undefined })).words).toContain("OpenCode is being updated from another window of RPG Engine");
        expect(drawing(ChatNeed({ host: missing, onWish: () => undefined })).words).toContain("Claude Code is being installed from another window of RPG Engine");
    });

    it("says an update done only with nothing newer left: one that never started, as another app's work went on, is not (T-692)", () => {
        expect([updateDone(current), updateDone(old), updateDone({ ...current, updateWhy: "stopped" })]).toEqual([true, false, false]);
    });

    it("marks its row in two words, before that it is paid by the answer; in the open chat says that it waits for the chat to close", () => {
        expect(drawing(StateWords({ state: "ready", newer: true, metered: true })).words).toBe("new version");
        expect(StateWords({ state: "ready" })).toBeNull();
        expect(drawing(StateWords({ state: "signIn", newer: true })).words).toBe("to set up");
        expect(newerWhilePlaying(old)).toBe("A new version of Claude Code is out, maybe with new models. To update, disconnect Claude Code: the story stays.");
        expect([newerWhilePlaying(current), newerWhilePlaying(undefined)]).toEqual([undefined, undefined]);
    });

    afterEach(() => void vi.unstubAllGlobals());

    it("asks it of the table's chat", async () => {
        const asked: unknown[] = [];
        vi.stubGlobal("fetch", (_address: string, request: { body: string; }) => {
            asked.push(JSON.parse(request.body));
            return Promise.resolve(new Response(JSON.stringify({ error: "x", code: "update-chat-elsewhere", values: { host: "Codex", folder: "C:/Giochi/Guado" } }), { status: 409 }));
        });
        expect((await changeMaster({ update: { host: "codex" } })).error).toBe("Codex is playing in another campaign, in the folder C:/Giochi/Guado: disconnect it there first, then update.");
        expect(asked).toEqual([{ update: { host: "codex" } }]);
    });
});

/** What a part draws: its words, its buttons with their words and what a press does, and every text given to a part of its own, which is not drawn here. */
function drawing(node: ComponentChildren): { words: string; texts: string[]; buttons: { words: string; press(): void; }[]; }
{
    const buttons: { words: string; press(): void; }[] = [];
    const texts: string[] = [];

    const wordsOf = (one: ComponentChildren): string => {
        if (Array.isArray(one)) {
            return one.map(wordsOf).join("");
        }

        if (one === null || one === undefined || typeof one === "boolean") {
            return "";
        }

        if (typeof one !== "object") {
            return String(one);
        }

        const { type, props } = one as VNode<Record<string, unknown>>;

        if (typeof type === "function") {
            // Those with a state of their own say the text they are given; the others are drawn.
            if (typeof props.text === "string") {
                texts.push(props.text);
                return "";
            }

            return type.name === "LookAgain" ? "" : wordsOf((type as (given: unknown) => ComponentChildren)(props));
        }

        const words = wordsOf(props.children as ComponentChildren);

        if (type === "button") {
            buttons.push({ words, press: props.onClick as () => void });
        }

        return words;
    };

    return { words: wordsOf(node), texts, buttons };
}
