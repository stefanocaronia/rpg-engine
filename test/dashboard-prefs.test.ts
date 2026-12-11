// The page's preferences, the same on every device (D-605): the computer's over this browser's copy, this browser's offered once to a computer that lacks
// them, each change sent on, and what stays each screen's own never sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedPrefs } from "../src/dashboard/data.ts";

describe("the page's preferences on every device (D-605)", () => {
    let kept: Map<string, string>;
    let sent: { key: string; value: string; }[];
    // The server's answers to what was sent, which the test gives when it wants.
    let answers: (() => void)[];
    let prefs: typeof import("../src/dashboard/shell/prefs.ts");

    // The keys as the server lists them, and what it keeps.
    const shared = ["rpg-engine.theme", "rpg-engine.campaign-theme.", "rpg-engine.campaign-variant.", "rpg-engine.dice-sound", "rpg-engine.rolls-by-hand.", "rpg-engine.dice-set.", "rpg-engine.followed-quest."];
    const given = (kept: Record<string, string>, campaign = "camp-a"): SharedPrefs => ({ campaign, shared, prefs: kept });

    beforeEach(async () => {
        kept = new Map();
        sent = [];
        answers = [];
        const storage = {
            get length() {
                return kept.size;
            },
            key: (index: number) => [...kept.keys()][index] ?? null,
            getItem: (key: string) => kept.get(key) ?? null,
            setItem: (key: string, value: string) => kept.set(key, value),
        };

        const fetch = (_address: string, init: { body: string; }): Promise<{ status: number; }> => {
            sent.push(JSON.parse(init.body) as { key: string; value: string; });
            return new Promise((done) => answers.push(() => done({ status: 202 })));
        };

        vi.stubGlobal("localStorage", storage);
        vi.stubGlobal("window", new EventTarget());
        vi.stubGlobal("fetch", fetch);
        // A page opened anew: its modules, and what they keep, as fresh as the page's.
        vi.resetModules();
        prefs = await import("../src/dashboard/shell/prefs.ts");
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    /** The server's answers given, and what follows them done. */
    async function answered(): Promise<void>
    {
        answers.splice(0).forEach((answer) => answer());
        await new Promise((done) => setTimeout(done, 0));
    }

    it("shows the computer's over this browser's, and offers it once those this browser kept that it lacks, never what is this screen's own", async () => {
        kept.set("rpg-engine.theme", "dark");
        kept.set("rpg-engine.dice-sound", "off");
        kept.set("rpg-engine.followed-quest.Guadoscuro", "");
        kept.set("rpg-engine.chat-side", "left");
        kept.set("rpg-engine.style-shown", "{}");
        expect(prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light", "rpg-engine.campaign-theme.camp-a": "theme:sea" }))).toBe(true);
        expect(prefs.readKept("rpg-engine.theme")).toBe("light");
        expect(prefs.readChoice({ key: "rpg-engine.campaign-theme.camp-a", initial: "page", values: ["page", "theme:sea"] })).toBe("theme:sea");
        // The quest the player chose not to follow goes too: empty is a choice.
        expect(sent).toEqual([{ key: "rpg-engine.dice-sound", value: "off" }, { key: "rpg-engine.followed-quest.Guadoscuro", value: "" }]);

        // Kept there; then another device changed the dice: this page shows them, and sends nothing again; a key the server lists not is left alone.
        await answered();
        expect(prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light", "rpg-engine.dice-sound": "off", "rpg-engine.dice-set.camp-a": "obsidian", "rpg-engine.chat-side": "right" }))).toBe(true);
        expect(prefs.readKept("rpg-engine.dice-set.camp-a")).toBe("obsidian");
        expect(kept.get("rpg-engine.chat-side")).toBe("left");
        expect(sent).toHaveLength(2);
        // The same again changes nothing.
        expect(prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light", "rpg-engine.dice-set.camp-a": "obsidian" }))).toBe(false);
    });

    it("keeps per-campaign preferences apart by campaign id while sharing global ones", () => {
        const diceChoice = { key: "rpg-engine.dice-set", initial: "theme", values: ["theme", "obsidian", "ruby"], perCampaign: true as const };
        prefs.takeSharedPrefs(given({}, "camp-a"));
        prefs.writeChoice(diceChoice, "obsidian");
        prefs.writeKept(prefs.soundPref.key, "off");
        expect(kept.get("rpg-engine.dice-set.camp-a")).toBe("obsidian");
        expect(prefs.readChoice(diceChoice)).toBe("obsidian");

        expect(prefs.takeSharedPrefs(given({ "rpg-engine.dice-sound": "off", "rpg-engine.dice-set.camp-a": "obsidian" }, "camp-b"))).toBe(true);
        expect(prefs.readChoice(diceChoice)).toBe("theme");
        expect(prefs.readKept(prefs.soundPref.key)).toBe("off");
        prefs.writeChoice(diceChoice, "ruby");
        expect(kept.get("rpg-engine.dice-set.camp-b")).toBe("ruby");

        prefs.takeSharedPrefs(given({ "rpg-engine.dice-sound": "off", "rpg-engine.dice-set.camp-a": "obsidian", "rpg-engine.dice-set.camp-b": "ruby" }, "camp-a"));
        expect(prefs.readChoice(diceChoice)).toBe("obsidian");
    });

    it("sends the player's change on, and keeps it over an answer older than it while it goes; what is this screen's own stays here", async () => {
        prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light" }));
        prefs.writeKept("rpg-engine.theme", "dark");
        prefs.writeKept("rpg-engine.chat-width", "420");
        expect(sent).toEqual([{ key: "rpg-engine.theme", value: "dark" }]);
        expect(kept.get("rpg-engine.chat-width")).toBe("420");

        // The server's answer read before the change reached it: the player's change stays.
        expect(prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light" }))).toBe(false);
        expect(prefs.readKept("rpg-engine.theme")).toBe("dark");

        // Kept there: from then on the server's is the one, as another device's change.
        await answered();
        prefs.takeSharedPrefs(given({ "rpg-engine.theme": "light" }));
        expect(prefs.readKept("rpg-engine.theme")).toBe("light");
    });

    it("tells every part of the page of a change from another device", () => {
        let told = 0;
        window.addEventListener("rpg-engine:pref", () => told++);
        prefs.takeSharedPrefs(given({ "rpg-engine.dice-sound": "off" }));
        expect(told).toBe(1);
        prefs.takeSharedPrefs(given({ "rpg-engine.dice-sound": "off" }));
        expect(told).toBe(1);
    });
});
