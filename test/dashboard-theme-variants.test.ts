// The variants of a theme's colours on the page (D-601): which one the page shows, the theme's first until the player chooses, and the choice Settings
// offers, kept in this browser for each theme.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ShownTheme, ShownVariant } from "../src/dashboard/data.ts";
import { gameStyle, restoreSystemStyle, sampleMode, shownStyle, shownVariant, takeSystemStyle } from "../src/dashboard/shell/system-style.ts";
import { launcherHtml, pageHtml } from "../src/server/page/index.ts";

const colours = { paper: "#101010", ink: "#f0f0f0", accent: "#80c0ff", gold: "#e0b45c" };

function variant(id: string, name: string): ShownVariant
{
    return { id, name, sample: { light: colours, dark: colours } };
}

/** The theme of the system fake, with these variants, and an installed theme, Sea, with its own. */
function read(game: ShownVariant[], sea: ShownVariant[] = []): ShownTheme
{
    return {
        system: "fake",
        name: "Ledger",
        css: "@layer theme {}",
        icons: {},
        ...(game.length === 0 ? {} : { variants: game }),
        themes: [{ id: "sea", name: "Sea", css: "@layer theme {}", icons: {}, ...(sea.length === 0 ? {} : { variants: sea }) }],
    };
}

describe("the variant of colours the page shows (D-601)", () => {
    let kept: Map<string, string>;

    beforeEach(() => {
        kept = new Map();
        Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) } });
    });

    afterEach(() => {
        Reflect.deleteProperty(globalThis, "localStorage");
    });

    it("is the theme's first until the player chooses, then the one kept in this browser for that theme; one no longer offered goes back to the first", () => {
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")]), undefined);
        expect(shownVariant()).toBe("ledger-green");
        const offered = gameStyle().variants;
        expect(offered?.offered.map((one) => one.name)).toEqual(["Ledger green", "Amber Night"]);
        expect(offered?.choice).toEqual({ key: "rpg-engine.theme-variant.game.fake", initial: "ledger-green", values: ["ledger-green", "amber-night"] });
        kept.set("rpg-engine.theme-variant.game.fake", "amber-night");
        expect(shownVariant()).toBe("amber-night");
        // The theme's author takes that variant away, or it stops reading: the first again.
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("moss", "Moss")]), undefined);
        expect(shownVariant()).toBe("ledger-green");
    });

    it("is kept apart for each theme: an installed theme's by its id, the game's by its system", () => {
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")], [variant("deep", "Deep"), variant("shallow", "Shallow")]), undefined);
        kept.set("rpg-engine.theme-variant.game.fake", "amber-night");
        kept.set("rpg-engine.game-style.fake", "theme:sea");
        expect(shownVariant()).toBe("deep");
        expect(gameStyle().variants?.choice.key).toBe("rpg-engine.theme-variant.sea");
        kept.set("rpg-engine.theme-variant.sea", "shallow");
        expect(shownVariant()).toBe("shallow");
        kept.set("rpg-engine.game-style.fake", "game");
        expect(shownVariant()).toBe("amber-night");
    });

    it("keeps the style shown and what the server gave, for a page read again to show them before its first drawing, with the player's choices", () => {
        const given = read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")], [variant("deep", "Deep")]);
        kept.set("rpg-engine.theme-variant.game.fake", "amber-night");
        takeSystemStyle({ ...given, css: "@layer theme { :root { --paper: #0f1410; } }", style: "/theme/look.css?v=1&layer" }, ".band { color: red; }");
        // What the page's boot reads: the sheets' text as shown, the variant, the theme's own sheet while it is on.
        expect(JSON.parse(kept.get("rpg-engine.style-shown") ?? "")).toEqual({ css: "@layer theme { :root { --paper: #0f1410; } }", free: ".band { color: red; }", variant: "amber-night", own: "/theme/look.css?v=1&layer" });
        expect(shownStyle()).toEqual(JSON.parse(kept.get("rpg-engine.style-shown") ?? ""));
        // A theme's own sheet goes with it always: an «off» a browser kept of the choice there once was turns nothing off.
        kept.set("rpg-engine.theme-style.game.fake", "off");
        expect(shownStyle().own).toBe("/theme/look.css?v=1&layer");
        expect(Object.keys(gameStyle())).not.toContain("ownStyle");
        // An installed theme chosen: its values alone, never the system's free style under another's colours, nor the system's theme's own sheet.
        kept.set("rpg-engine.game-style.fake", "theme:sea");
        expect(shownStyle()).toEqual({ css: "@layer theme {}", free: "", variant: "deep" });
        kept.set("rpg-engine.game-style.fake", "page");
        expect(shownStyle()).toEqual({ css: "", free: "" });

        // The page read again: what the server gave is there before it answers, the theme's name and its variants with it.
        const before = kept.get("rpg-engine.style-read") ?? "";
        takeSystemStyle({}, undefined);
        expect(gameStyle().name).toBeUndefined();
        kept.set("rpg-engine.style-read", before);
        kept.set("rpg-engine.game-style.fake", "game");
        restoreSystemStyle();
        expect(gameStyle()).toMatchObject({ system: "fake", name: "Ledger", shows: true });
        expect(shownVariant()).toBe("amber-night");
        expect(shownStyle().free).toBe(".band { color: red; }");
        // Something kept that does not read leaves the page as it is.
        kept.set("rpg-engine.style-read", "{not json");
        restoreSystemStyle();
        expect(gameStyle().name).toBe("Ledger");
    });

    it("samples the variants in the mode where they differ: the one shown, or the other when they are alike in it", () => {
        const sample = (accent: string): ShownVariant["sample"]["light"] => ({ ...colours, accent });
        const night = [{ id: "a", name: "A", sample: { light: sample("#111111"), dark: sample("#aaaaaa") } }, { id: "b", name: "B", sample: { light: sample("#111111"), dark: sample("#bbbbbb") } }];
        expect([sampleMode(night, "light"), sampleMode(night, "dark")]).toEqual(["dark", "dark"]);
        const both = [night[0], { id: "c", name: "C", sample: { light: sample("#222222"), dark: sample("#cccccc") } }];
        expect([sampleMode(both, "light"), sampleMode(both, "dark")]).toEqual(["light", "dark"]);
        // Alike in both, as two names for the theme as written: the mode shown.
        expect(sampleMode([night[0], { ...night[0], id: "d" }], "light")).toBe("light");
    });

    it("has the page's boot read the style where the page keeps it, in a script of the campaign's page alone, before its entry", () => {
        const boot = readFileSync(new URL("../src/dashboard/boot.ts", import.meta.url), "utf8");
        const style = readFileSync(new URL("../src/dashboard/shell/system-style.ts", import.meta.url), "utf8");
        expect(style).toContain('const shownKey = "rpg-engine.style-shown";');
        expect(boot).toContain('kept("rpg-engine.style-shown")');
        expect(boot).toContain('kept("rpg-engine.theme")');
        // No module: it has nothing to import or give, so that it runs as the head is read.
        expect(boot).not.toMatch(/^(import|export) /m);
        expect(pageHtml.indexOf('<script src="/boot.js"></script>')).toBeGreaterThan(pageHtml.indexOf('<link rel="stylesheet" href="/style.css">'));
        expect(pageHtml.indexOf('<script src="/boot.js"></script>')).toBeLessThan(pageHtml.indexOf('<script type="module" src="/app.js">'));
        expect(launcherHtml).not.toContain("boot.js");
    });

    it("shows a theme's one variant without a choice in Settings, and none for a theme without, nor under the page's own style", () => {
        takeSystemStyle(read([variant("amber-night", "Amber Night")], [variant("deep", "Deep"), variant("shallow", "Shallow")]), undefined);
        expect(shownVariant()).toBe("amber-night");
        expect(gameStyle().variants).toBeUndefined();
        kept.set("rpg-engine.game-style.fake", "page");
        expect(shownVariant()).toBeUndefined();
        takeSystemStyle(read([]), undefined);
        kept.set("rpg-engine.game-style.fake", "game");
        expect([shownVariant(), gameStyle().variants]).toEqual([undefined, undefined]);
    });
});
