// The theme the page wears (D-639): an installed one, the system's default until the player chooses, or Lantern; and the variants of its colours (D-601),
// the theme's first until the player chooses, and the choice Settings offers, kept in this browser for each theme.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ShownTheme, ShownVariant } from "../src/dashboard/data.ts";
import { takeSharedPrefs } from "../src/dashboard/shell/prefs.ts";
import { campaignStylePref, gameStyle, restoreSystemStyle, sampleMode, shownInstalledTheme, shownStyle, shownVariant, takeSystemStyle } from "../src/dashboard/shell/system-style.ts";
import { launcherHtml, pageHtml } from "../src/server/page/index.ts";

const colours = { paper: "#101010", ink: "#f0f0f0", accent: "#80c0ff", gold: "#e0b45c" };

function variant(id: string, name: string): ShownVariant
{
    return { id, name, sample: { light: colours, dark: colours } };
}

/** The themes installed for the system fake and this campaign: Ledger, its default unless `chosen` says none, and Sea, each with these variants. */
function read(ledger: ShownVariant[], sea: ShownVariant[] = [], chosen: string | false = "ledger", campaign = "camp-a"): ShownTheme
{
    const sample = { light: colours, dark: colours };
    return {
        campaign,
        system: "fake",
        ...(chosen === false ? {} : { default: chosen }),
        themes: [
            { id: "ledger", name: "Ledger", css: "@layer theme {}", icons: {}, sample, ...(ledger.length === 0 ? {} : { variants: ledger }) },
            { id: "sea", name: "Sea", css: "@layer theme {}", icons: {}, sample, preview: { light: "/themes/sea/preview-light.png", dark: "/themes/sea/preview-dark.png" }, ...(sea.length === 0 ? {} : { variants: sea }) },
        ],
        lantern: { preview: { light: "/assets/lantern-preview-light.png", dark: "/assets/lantern-preview-dark.png" } },
    };
}

describe("the theme the page wears (D-639)", () => {
    let kept: Map<string, string>;

    beforeEach(() => {
        kept = new Map();
        Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) } });
        takeSharedPrefs({ campaign: "camp-a", shared: [], prefs: {} });
    });

    afterEach(() => {
        Reflect.deleteProperty(globalThis, "localStorage");
    });

    it("is the system's default theme until the player chooses, when it is installed; else Lantern, the page's own look, always first", () => {
        takeSystemStyle(read([]));
        expect(campaignStylePref("camp-a")).toEqual({ key: "rpg-engine.campaign-theme.camp-a", initial: "theme:ledger", values: ["page", "theme:ledger", "theme:sea"] });
        expect(shownInstalledTheme()).toBe("ledger");
        takeSystemStyle(read([], [], false));
        expect(campaignStylePref("camp-a").initial).toBe("page");
        expect(shownInstalledTheme()).toBeUndefined();
        // A default that is not among those installed is no choice.
        takeSystemStyle(read([], [], "gone"));
        expect(campaignStylePref("camp-a").initial).toBe("page");
        // The game's own style is gone: a browser that kept it shows the initial again.
        takeSystemStyle(read([]));
        kept.set("rpg-engine.campaign-theme.camp-a", "game");
        expect(shownInstalledTheme()).toBe("ledger");
        kept.set("rpg-engine.campaign-theme.camp-a", "page");
        expect(shownInstalledTheme()).toBeUndefined();
    });

    it("keeps each campaign's theme and colour variant apart on the same system", () => {
        const ledger = [variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")];
        const sea = [variant("deep", "Deep"), variant("shallow", "Shallow")];
        takeSystemStyle(read(ledger, sea, "ledger", "camp-a"));
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:sea");
        kept.set("rpg-engine.campaign-variant.camp-a.sea", "shallow");
        expect(shownInstalledTheme()).toBe("sea");
        expect(shownVariant()).toBe("shallow");

        // Another campaign on the same system starts from the system's default and keeps its own variant for Sea too.
        takeSharedPrefs({ campaign: "camp-b", shared: [], prefs: {} });
        takeSystemStyle(read(ledger, sea, "ledger", "camp-b"));
        expect(shownInstalledTheme()).toBe("ledger");
        expect(shownVariant()).toBe("ledger-green");
        kept.set("rpg-engine.campaign-theme.camp-b", "theme:sea");
        expect(shownVariant()).toBe("deep");

        // Going back to the first campaign finds its own theme and variant unchanged.
        takeSharedPrefs({ campaign: "camp-a", shared: [], prefs: {} });
        takeSystemStyle(read(ledger, sea, "ledger", "camp-a"));
        expect(shownInstalledTheme()).toBe("sea");
        expect(shownVariant()).toBe("shallow");
    });

    it("gives Settings each theme with its preview or its sample's colours, the default and Lantern's preview", () => {
        takeSystemStyle(read([]));
        expect(gameStyle()).toEqual({
            campaign: "camp-a",
            system: "fake",
            themes: [{ id: "ledger", name: "Ledger", sample: { light: colours, dark: colours } }, {
                id: "sea",
                name: "Sea",
                preview: { light: "/themes/sea/preview-light.png", dark: "/themes/sea/preview-dark.png" },
                sample: { light: colours, dark: colours },
            }],
            default: "ledger",
            lantern: { light: "/assets/lantern-preview-light.png", dark: "/assets/lantern-preview-dark.png" },
        });
    });
});

describe("the variant of colours the page shows (D-601)", () => {
    let kept: Map<string, string>;

    beforeEach(() => {
        kept = new Map();
        Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) } });
        takeSharedPrefs({ campaign: "camp-a", shared: [], prefs: {} });
    });

    afterEach(() => {
        Reflect.deleteProperty(globalThis, "localStorage");
    });

    it("is the theme's first until the player chooses, then the one kept in this browser for that campaign and theme; one no longer offered goes back to the first", () => {
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")]));
        expect(shownVariant()).toBe("ledger-green");
        const offered = gameStyle().variants;
        expect(offered?.offered.map((one) => one.name)).toEqual(["Ledger green", "Amber Night"]);
        expect(offered?.choice).toEqual({ key: "rpg-engine.campaign-variant.camp-a.ledger", initial: "ledger-green", values: ["ledger-green", "amber-night"] });
        kept.set("rpg-engine.campaign-variant.camp-a.ledger", "amber-night");
        expect(shownVariant()).toBe("amber-night");
        // The theme's author takes that variant away, or it stops reading: the first again.
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("moss", "Moss")]));
        expect(shownVariant()).toBe("ledger-green");
    });

    it("is kept apart for each theme, by its id", () => {
        takeSystemStyle(read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")], [variant("deep", "Deep"), variant("shallow", "Shallow")]));
        kept.set("rpg-engine.campaign-variant.camp-a.ledger", "amber-night");
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:sea");
        expect(shownVariant()).toBe("deep");
        expect(gameStyle().variants?.choice.key).toBe("rpg-engine.campaign-variant.camp-a.sea");
        kept.set("rpg-engine.campaign-variant.camp-a.sea", "shallow");
        expect(shownVariant()).toBe("shallow");
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:ledger");
        expect(shownVariant()).toBe("amber-night");
    });

    it("keeps the style shown and what the server gave, for a page read again to show them before its first drawing, with the player's choices", () => {
        const given = read([variant("ledger-green", "Ledger green"), variant("amber-night", "Amber Night")], [variant("deep", "Deep")]);
        const ledger = { ...given.themes?.[0], css: "@layer theme { :root { --paper: #0f1410; } }", style: "/themes/ledger/look.css?v=1&layer" } as NonNullable<ShownTheme["themes"]>[number];
        kept.set("rpg-engine.campaign-variant.camp-a.ledger", "amber-night");
        takeSystemStyle({ ...given, themes: [ledger, ...(given.themes?.slice(1) ?? [])] });
        // What the page's boot reads: the sheet's text as shown, the variant, the theme's own sheet, tagged with the campaign.
        expect(JSON.parse(kept.get("rpg-engine.style-shown") ?? "")).toEqual({
            css: "@layer theme { :root { --paper: #0f1410; } }",
            variant: "amber-night",
            own: "/themes/ledger/look.css?v=1&layer",
            campaign: "camp-a",
        });
        expect(shownStyle()).toEqual({ css: "@layer theme { :root { --paper: #0f1410; } }", variant: "amber-night", own: "/themes/ledger/look.css?v=1&layer" });
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:sea");
        expect(shownStyle()).toEqual({ css: "@layer theme {}", variant: "deep" });
        kept.set("rpg-engine.campaign-theme.camp-a", "page");
        expect(shownStyle()).toEqual({ css: "" });

        // The page read again: what the server gave is there before it answers, the themes and their variants with it.
        const before = kept.get("rpg-engine.style-read") ?? "";
        takeSystemStyle({});
        expect(gameStyle().themes).toEqual([]);
        kept.set("rpg-engine.style-read", before);
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:ledger");
        restoreSystemStyle();
        expect(gameStyle()).toMatchObject({ campaign: "camp-a", system: "fake", default: "ledger" });
        expect(shownVariant()).toBe("amber-night");

        // Opening another campaign never restores the previous campaign's cached style.
        takeSystemStyle({});
        kept.set("rpg-engine.style-read", before);
        takeSharedPrefs({ campaign: "camp-b", shared: [], prefs: {} });
        restoreSystemStyle();
        expect(gameStyle().themes).toEqual([]);

        // Something kept that does not read leaves the page as it is.
        takeSharedPrefs({ campaign: "camp-a", shared: [], prefs: {} });
        restoreSystemStyle();
        kept.set("rpg-engine.style-read", "{not json");
        restoreSystemStyle();
        expect(gameStyle().themes.map((one) => one.id)).toEqual(["ledger", "sea"]);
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
        expect(boot).toContain("window.rpgEnginePrefs?.campaign");
        expect(boot).toContain('text("campaign") !== campaign');
        // No module: it has nothing to import or give, so that it runs as the head is read.
        expect(boot).not.toMatch(/^(import|export) /m);
        expect(pageHtml.indexOf('<script src="/boot.js"></script>')).toBeGreaterThan(pageHtml.indexOf('<link rel="stylesheet" href="/style.css">'));
        expect(pageHtml.indexOf('<script src="/boot.js"></script>')).toBeLessThan(pageHtml.indexOf('<script type="module" src="/app.js">'));
        expect(launcherHtml).not.toContain("boot.js");
    });

    it("shows a theme's one variant without a choice in Settings, and none for a theme without, nor under the page's own style", () => {
        takeSystemStyle(read([variant("amber-night", "Amber Night")], [variant("deep", "Deep"), variant("shallow", "Shallow")]));
        expect(shownVariant()).toBe("amber-night");
        expect(gameStyle().variants).toBeUndefined();
        kept.set("rpg-engine.campaign-theme.camp-a", "page");
        expect(shownVariant()).toBeUndefined();
        takeSystemStyle(read([]));
        kept.set("rpg-engine.campaign-theme.camp-a", "theme:ledger");
        expect([shownVariant(), gameStyle().variants]).toEqual([undefined, undefined]);
    });
});
