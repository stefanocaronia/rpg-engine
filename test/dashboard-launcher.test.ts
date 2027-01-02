// The launcher's page and the windows (D-582): where a window goes on a screen, what an address asks of the page it opens, how a listed campaign stands and
// when it was last opened, the new campaign as its form asks for it, what the page asks the launcher, and the way from a campaign's page back to the campaigns.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { addCampaign, type AdventureShown, createCampaign, forgetCampaign, type ListedCampaign, openCampaign, pickFolder, readLauncher, windowTitle } from "../src/dashboard/launcher/api.ts";
import {
    campaignGroups,
    campaignState,
    firstForm,
    fittingExtensions,
    folderName,
    freeName,
    inUsualFolder,
    listedAt,
    offeredFirst,
    openedLabel,
    opens,
    playableLanguages,
    playableSystems,
    wishOf,
    withSystem,
} from "../src/dashboard/launcher/campaigns.ts";
import type { CatalogEntry } from "../src/dashboard/packages/api.ts";
import { matchesQuery, plainName } from "../src/dashboard/packages/find.tsx";
import { setAsSuggested, type Suggested, suggestedProblem } from "../src/dashboard/packages/suggested.tsx";
import { givenLink } from "../src/dashboard/parts/given-link.ts";
import { readHome, reopenAddress } from "../src/dashboard/shell/home.ts";
import { addressAsks, braveSize, markedAddress, windowPlace } from "../src/dashboard/shell/window.ts";
import { setLanguage } from "../src/dashboard/text.ts";
import { pageFolder } from "./i18n/phrases.ts";

const italian = (): Promise<Record<string, string>> => Promise.resolve(JSON.parse(readFileSync(join(pageFolder, "i18n", "it.json"), "utf8")) as Record<string, string>);

const claude = { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: ["low", "medium", "high"], models: [] };

/** A campaign as the launcher lists it, ready to open unless told. */
function listed(changes: Partial<ListedCampaign> = {}): ListedCampaign
{
    return { root: "C:\\Users\\ada\\RPG Engine\\Guadoscuro", name: "Guadoscuro", open: false, missing: false, ...changes };
}

describe("an adventure to play, as the launcher's page asks for it (T-735)", () => {
    it("names its campaign after it, with a number where the list has one of that name, never longer than a name may be", () => {
        expect(freeName("The Mill", [], 80)).toBe("The Mill");
        expect(freeName("The Mill", [{ name: "the mill" }, { name: "The Mill 2" }], 80)).toBe("The Mill 3");
        expect(freeName("The Mill", [{ name: "The Mi" }], 6)).toBe("The 2");
    });

    it("opens the form of its campaign with what it decides, and asks the system it leaves free, with levels where it is written for some", () => {
        const launcher = { languages: ["en", "it"], systems: [{ name: "free", title: "", levelless: true as const }, { name: "5e", title: "" }], campaigns: [listed({ name: "The Mill" })] };
        const mill: AdventureShown = { id: "7", title: "The Mill", about: "", language: "en", version: "1.0.0", content: [], extensions: [], suggests: [] };
        const form = firstForm(launcher, "it", "game", { ...mill, system: { name: "5e", title: "" } });
        expect(form).toEqual({ name: "The Mill 2", kind: "game", language: "en", system: "5e", adventure: "7", extensions: [] });
        expect(wishOf({ ...form, language: "it" })).toEqual({ name: "The Mill 2", language: "it", system: "5e", adventure: "7" });
        expect(inUsualFolder({ ...form, folder: "D:\\Mill" })).toEqual(form);
        expect(firstForm(launcher, "it", "game", mill).system).toBe("free");
        expect(firstForm(launcher, "it", "game", { ...mill, levels: "1-3" }).system).toBe("5e");
        expect(playableSystems(launcher.systems, undefined)).toHaveLength(2);
        expect(playableLanguages(["en", "it"], { language: "pt-BR" })).toEqual(["pt-BR", "en", "it"]);
        expect(playableLanguages(["en", "it"], mill)).toEqual(["en", "it"]);
    });

    it("offers the extensions for the game chosen, and takes off those made for another, saying which", () => {
        const extension = (source: string, system?: string): CatalogEntry => ({ kind: "extension", title: source, from: "engine", code: true, source, update: false, ...(system === undefined ? {} : { system }) });
        const entries = [extension("weather"), extension("lockpicking", "5e")];
        const form = { name: "", kind: "game" as const, language: "it", system: "5e", extensions: ["lockpicking", "weather"] };
        expect(fittingExtensions(entries, "5E").map((one) => one.source)).toEqual(["weather", "lockpicking"]);
        expect(withSystem(form, "free", entries)).toEqual({ form: { ...form, system: "free", extensions: ["weather"] }, dropped: ["lockpicking"] });
        expect(withSystem(form, "5e", entries)).toEqual({ form, dropped: [] });
        expect(wishOf({ ...form, name: "Cripta" })).toMatchObject({ extensions: ["lockpicking", "weather"] });
        expect(["weather", "npm:Weather", "@rpgengine/weather", "@rpgengine/weather@0.9.0"].map(plainName)).toEqual(["weather", "weather", "weather", "weather"]);
    });

    it("says why a suggested extension cannot be added, first what npm says of it, then the game it is for, and how one added was set", () => {
        const told: Suggested = {
            name: "weather",
            title: "weather",
            why: "",
            source: "weather@1.0.0",
            sets: [{ setting: "weather-source", value: "real town", shown: "città vera" }, { setting: "weather-town", value: "Trieste", shown: "Trieste" }],
            says: [],
        };
        expect(suggestedProblem(told, "free")).toBeUndefined();
        expect(suggestedProblem({ ...told, system: "5e" }, "5E")).toBeUndefined();
        expect(suggestedProblem({ ...told, system: "5e" }, "free")).toContain("5e");
        expect(suggestedProblem({ ...told, system: "5e", problem: { code: "old", version: "2.0.0", has: "1.0.0" } }, "free")).toContain("2.0.0");
        // Only what was set, never what the player had chosen.
        expect(setAsSuggested(told, { by: "The Mill", set: ["weather-source real town"] })).toBe("It is set as The Mill suggests: Città vera. You can change it in Settings.");
        expect([setAsSuggested(told, { by: "The Mill", set: [] }), setAsSuggested(undefined, undefined)]).toEqual(["", ""]);
    });

    it("finds one by its title, its author and the words its card shows", () => {
        const entry: CatalogEntry = { kind: "adventure", title: "La città sommersa", author: "Ada", from: "community", code: false, source: "x", update: false };
        expect(["CITTA", "ada", "tedesco", " "].map((query) => matchesQuery(entry, query, ["Tedesco"]))).toEqual([true, true, true, true]);
        expect(matchesQuery(entry, "tedesco")).toBe(false);
    });

    it("offers first those in the reader's language", () => {
        const entry = (title: string, language: string): CatalogEntry => ({ kind: "adventure", title, language, from: "community", code: false, source: title, update: false });
        expect(offeredFirst([entry("a", "en"), entry("b", "it"), entry("c", "pt-BR")], "it-IT").map((one) => one.title)).toEqual(["b", "a", "c"]);
        expect(offeredFirst([entry("a", "en"), entry("c", "pt-BR")], "pt").map((one) => one.title)).toEqual(["c", "a"]);
    });

    it("takes a link as the player copies it", () => {
        expect(givenLink(" github.com/ada/mill ")).toBe("https://github.com/ada/mill");
        expect(givenLink("http://github.com/ada/mill")).toBe("https://github.com/ada/mill");
        expect(givenLink('"D:\\Books\\mill"')).toBe("D:\\Books\\mill");
        expect(givenLink("npm:weather")).toBe("npm:weather");
    });
});

describe("the windows of the launcher and of a campaign (D-582)", () => {
    it("puts the launcher's window small in the middle of its screen's free room, never larger than it, on the screen it is on", () => {
        expect(windowPlace("launcher", { width: 1920, height: 1040 })).toEqual({ width: 960, height: 680, left: 480, top: 180 });
        expect(windowPlace("launcher", { width: 2560, height: 1400 })).toEqual({ width: 960, height: 680, left: 800, top: 360 });
        // A screen smaller than the window: all of it.
        expect(windowPlace("launcher", { width: 800, height: 600 })).toEqual({ width: 800, height: 600, left: 0, top: 0 });
        expect(windowPlace("launcher", { width: 1280, height: 640 })).toEqual({ width: 960, height: 640, left: 160, top: 0 });
        // A second screen beside the first, and one over it: the window stays there.
        expect(windowPlace("launcher", { width: 1920, height: 1040, left: 1920, top: 0 })).toEqual({ width: 960, height: 680, left: 2400, top: 180 });
        expect(windowPlace("launcher", { width: 1920, height: 1040, left: -1920, top: -1080 })).toEqual({ width: 960, height: 680, left: -1440, top: -900 });
    });

    it("gives a campaign's window nine tenths of the screen's free room, centred, and no more than 1920 by 1200 on a large screen", () => {
        expect(windowPlace("campaign", { width: 1920, height: 1040 })).toEqual({ width: 1728, height: 936, left: 96, top: 52 });
        expect(windowPlace("campaign", { width: 1366, height: 728 })).toEqual({ width: 1229, height: 655, left: 69, top: 37 });
        expect(windowPlace("campaign", { width: 2560, height: 1400 })).toEqual({ width: 1920, height: 1200, left: 320, top: 100 });
        expect(windowPlace("campaign", { width: 3840, height: 2120 })).toEqual({ width: 1920, height: 1200, left: 960, top: 460 });
        // A wide and low screen: the width at its most, the height its share.
        expect(windowPlace("campaign", { width: 3440, height: 1400 })).toEqual({ width: 1920, height: 1200, left: 760, top: 100 });
        expect(windowPlace("campaign", { width: 2560, height: 1040, left: 1920, top: 40 })).toEqual({ width: 1920, height: 936, left: 2240, top: 92 });
    });

    it("marks an address for its page to size the window, and reads what an address asks, giving it back without", () => {
        expect(markedAddress("http://127.0.0.1:4747")).toBe("http://127.0.0.1:4747/?opened=1");
        expect(markedAddress("http://127.0.0.1:4747/?open=x#/chat")).toBe("http://127.0.0.1:4747/?open=x&opened=1#/chat");
        expect(addressAsks("http://127.0.0.1:4747/?opened=1#/scene")).toEqual({ opened: true, rest: "/#/scene" });
        expect(addressAsks("http://127.0.0.1:4747/")).toEqual({ opened: false, rest: "/" });
        // The campaign to open at once, by its folder, as the system writes it; with nothing named, nothing asked.
        expect(addressAsks(reopenAddress("http://127.0.0.1:5000", "C:\\Users\\ada\\RPG Engine\\Il Guado & co"))).toEqual({ opened: false, open: "C:\\Users\\ada\\RPG Engine\\Il Guado & co", rest: "/" });
        expect(addressAsks("http://127.0.0.1:5000/?open=&other=1")).toEqual({ opened: false, rest: "/?other=1" });
        expect(reopenAddress("http://127.0.0.1:5000", "/home/ada/RPG Engine/Guado")).toBe("http://127.0.0.1:5000/?open=%2Fhome%2Fada%2FRPG+Engine%2FGuado");
    });

    it("in Brave, whose screen is made up, sizes the launcher's window to its own size and a campaign's within a screen larger than the window, else leaves it", () => {
        // Brave's made-up screen, whatever the monitor.
        const madeUp = { width: 1280, height: 800 };
        expect(braveSize("launcher", madeUp, { width: 1265, height: 1372 })).toEqual({ width: 960, height: 680 });
        expect(braveSize("campaign", madeUp, { width: 1265, height: 1372 })).toBeUndefined();
        expect(braveSize("campaign", madeUp, { width: 800, height: 600 })).toEqual({ width: 1280, height: 800 });
        expect(braveSize("campaign", { width: 2560, height: 1400 }, { width: 960, height: 680 })).toEqual({ width: 1920, height: 1200 });
    });
});

describe("the campaigns as the launcher's page lists them (D-582)", () => {
    afterAll(async () => {
        await setLanguage("en");
    });

    it("says how each stands: gone before unreadable, its table answering, or ready; only the last two open", () => {
        expect([campaignState(listed()), campaignState(listed({ open: true })), campaignState(listed({ problem: "It does not read." })), campaignState(listed({ missing: true, problem: "It does not read." }))])
            .toEqual(["ready", "open", "unreadable", "missing"]);
        expect([opens(listed()), opens(listed({ open: true })), opens(listed({ problem: "x" })), opens(listed({ missing: true }))]).toEqual([true, true, false, false]);
    });

    it("says when one was last opened as a game does, in the page's language: today, yesterday, days and weeks ago, then its day, the year when it is another", () => {
        const now = new Date(2026, 10, 25, 9, 30);
        const at = (year: number, month: number, day: number, hour = 12): string => new Date(year, month, day, hour).toISOString();
        expect([openedLabel(at(2026, 10, 25, 1), now, "en"), openedLabel(at(2026, 10, 24, 23), now, "en"), openedLabel(at(2026, 10, 22), now, "en")]).toEqual(["today", "yesterday", "3 days ago"]);
        expect([openedLabel(at(2026, 10, 18), now, "en"), openedLabel(at(2026, 10, 9), now, "en"), openedLabel(at(2026, 9, 27), now, "en")]).toEqual(["last week", "2 weeks ago", "4 weeks ago"]);
        expect([openedLabel(at(2026, 8, 12), now, "en"), openedLabel(at(2025, 8, 12), now, "en")]).toEqual(["Sep 12", "Sep 12, 2025"]);
        expect([openedLabel(at(2026, 10, 25, 1), now, "it"), openedLabel(at(2026, 10, 24), now, "it"), openedLabel(at(2026, 10, 22), now, "it"), openedLabel(at(2026, 10, 9), now, "it")])
            .toEqual(["oggi", "ieri", "3 giorni fa", "2 settimane fa"]);
        // Never opened, a date that does not read, and a moment ahead of the clock.
        expect([openedLabel(undefined, now, "en"), openedLabel("soon", now, "en"), openedLabel(at(2026, 10, 27), now, "en")]).toEqual([undefined, undefined, "today"]);
    });

    it("gives a folder's own name from either system's path", () => {
        expect([folderName("C:\\Users\\ada\\RPG Engine\\Guadoscuro"), folderName("/home/ada/RPG Engine/Guado/"), folderName("Guado")]).toEqual(["Guadoscuro", "Guado", "Guado"]);
    });

    it("lists the adventures being written apart from the campaigns, each group in the launcher's order (D-632)", () => {
        const guado = listed();
        const torre = listed({ root: "D:\Torre", name: "Torre", kind: "writing" });
        const rocca = listed({ root: "D:\Rocca", name: "Rocca" });
        const sale = listed({ root: "D:\Sale", name: "Sale", kind: "writing" });
        expect(campaignGroups([torre, guado, sale, rocca])).toEqual({ games: [guado, rocca], adventures: [torre, sale] });
        expect(campaignGroups([guado])).toEqual({ games: [guado], adventures: [] });
        expect(campaignGroups([])).toEqual({ games: [], adventures: [] });
    });

    it("opens from its address only a campaign of the list, its folder compared as the launcher compares it; any other folder is no campaign to open", () => {
        const guado = listed();
        const rocca = listed({ root: "/home/ada/RPG Engine/Rocca", name: "Rocca" });
        const campaigns = [guado, rocca];

        expect(listedAt(campaigns, "C:\\Users\\ada\\RPG Engine\\Guadoscuro")).toBe(guado);
        expect(listedAt(campaigns, "c:\\users\\ADA\\rpg engine\\guadoscuro\\")).toBe(guado);
        expect(listedAt(campaigns, "/home/ada/RPG Engine/Rocca/")).toBe(rocca);
        expect(listedAt(campaigns, "/home/ada/rpg engine/rocca")).toBeUndefined();
        expect(listedAt(campaigns, "\\\\server\\share\\Guadoscuro")).toBeUndefined();
        expect(listedAt(campaigns, "C:\\Users\\ada\\RPG Engine\\Guadoscuro\\..\\Other")).toBeUndefined();
        expect(listedAt([], "C:\\Users\\ada\\RPG Engine\\Guadoscuro")).toBeUndefined();
    });

    it("opens the form of a new campaign in the page's language where the launcher offers it, with the first game system, and never an AI app: the chat chooses it", () => {
        const launcher = { languages: ["en", "de", "it"], systems: [{ name: "free", title: "Free play" }, { name: "5e", title: "The fifth edition" }], campaigns: [] };
        expect(firstForm(launcher, "it")).toEqual({ name: "", kind: "game", language: "it", system: "free", extensions: [] });
        expect(firstForm(launcher, "ja").language).toBe("en");
        expect(firstForm({ languages: ["de"], systems: [], campaigns: [] }, "it")).toEqual({ name: "", kind: "game", language: "de", system: "", extensions: [] });
        // Create an adventure opens the same form, for writing (D-632).
        expect(firstForm(launcher, "it", "writing")).toEqual({ name: "", kind: "writing", language: "it", system: "free", extensions: [] });
    });

    it("asks the launcher for a campaign only once it has a name and a game system: the folder only when chosen", () => {
        const form = { name: "  La Brughiera ", kind: "game" as const, language: "it", system: "free", extensions: [] };
        expect(wishOf(form)).toEqual({ name: "La Brughiera", language: "it", system: "free" });
        expect(wishOf({ ...form, folder: "D:\\Giochi\\Brughiera" })).toMatchObject({ folder: "D:\\Giochi\\Brughiera" });
        expect(inUsualFolder({ ...form, folder: "D:\\Giochi\\Brughiera" })).toEqual(form);
        // A campaign for writing an adventure says so, and keeps it in the usual folder; a game is the kind left out.
        expect(wishOf({ ...form, kind: "writing" })).toEqual({ name: "La Brughiera", language: "it", system: "free", kind: "writing" });
        expect(inUsualFolder({ ...form, kind: "writing", folder: "D:\\Giochi\\Brughiera" })).toEqual({ ...form, kind: "writing" });
        expect([wishOf({ ...form, name: "  " }), wishOf({ ...form, system: "" })]).toEqual([undefined, undefined]);
    });
});

describe("what the pages ask of the launcher and of the way back to it (D-582)", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    afterAll(async () => {
        await setLanguage("en");
    });

    /** The server's answers by address and method, and what the page sent. */
    function answering(answers: Record<string, { status: number; body: unknown; }>): { sent: { address: string; method: string; body?: unknown; }[]; }
    {
        const sent: { address: string; method: string; body?: unknown; }[] = [];
        vi.stubGlobal("fetch", (address: string, request?: { method?: string; body?: string; }) => {
            const method = request?.method ?? "GET";
            sent.push({ address, method, ...(request?.body === undefined ? {} : { body: JSON.parse(request.body) as unknown }) });
            const answer = answers[`${method} ${address}`] ?? { status: 404, body: "Not found" };
            return Promise.resolve(new Response(typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body), { status: answer.status }));
        });
        return { sent };
    }

    it("reads the launcher, and says in the page's words that it does not answer", async () => {
        const now = { launcher: true, version: "1.0.0", folder: "C:\\Users\\ada\\RPG Engine", campaigns: [listed()], hosts: [claude], systems: [{ name: "free", title: "Free play" }], languages: ["en", "it"] };
        answering({ "GET /api/launcher": { status: 200, body: now } });
        expect(await readLauncher()).toEqual(now);
        await setLanguage("it", italian);
        answering({});
        await expect(readLauncher()).rejects.toThrow("Non è arrivato al gioco: riprova.");
        vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
        await expect(readLauncher()).rejects.toThrow("Non è arrivato al gioco: riprova.");
        expect(await openCampaign("C:\\x")).toEqual({ error: "Non è arrivato al gioco: riprova." });
    });

    it("opens, makes, adds, picks and forgets, each one request of its shape, and gives a refusal in the launcher's own words, with the folder of a campaign made", async () => {
        const root = "C:\\Users\\ada\\RPG Engine\\Guadoscuro";
        const { sent } = answering({ "POST /api/launcher": { status: 200, body: { url: "http://127.0.0.1:4747", root, campaigns: [listed()], folder: root } } });
        expect(await openCampaign(root)).toMatchObject({ url: "http://127.0.0.1:4747" });
        expect(await createCampaign({ name: "Guadoscuro", language: "it", system: "free" })).toMatchObject({ url: "http://127.0.0.1:4747", root });
        expect(await addCampaign(root)).toMatchObject({ campaigns: [listed()] });
        expect(await pickFolder("Add an existing campaign…", "C:\\Users\\ada\\RPG Engine")).toMatchObject({ folder: root });
        expect(await forgetCampaign(root)).toMatchObject({ campaigns: [listed()] });
        expect(sent.map((one) => one.body)).toEqual([{ open: { root } }, { create: { name: "Guadoscuro", language: "it", system: "free" } }, { add: { root } }, {
            pick: { title: "Add an existing campaign", start: "C:\\Users\\ada\\RPG Engine" },
        }, {
            forget: { root },
        }]);
        expect(sent.every((one) => one.address === "/api/launcher" && one.method === "POST")).toBe(true);
        answering({ "POST /api/launcher": { status: 409, body: { error: "The table did not start within fifteen seconds.", root } } });
        expect(await createCampaign({ name: "Guadoscuro", language: "it", system: "free" })).toEqual({ error: "The table did not start within fifteen seconds.", root });
        const cancelled = answering({ "POST /api/launcher": { status: 200, body: { cancelled: true } } });
        expect(await pickFolder("Scegli un'altra cartella…")).toEqual({ cancelled: true });
        expect(cancelled.sent.at(-1)?.body).toEqual({ pick: { title: "Scegli un'altra cartella" } });
    });

    it("titles the folder window with the words of the control the player clicked, without the ellipsis, as long as the launcher takes", () => {
        expect(windowTitle("Add an existing campaign…")).toBe("Add an existing campaign");
        expect(windowTitle("Choose another folder...")).toBe("Choose another folder");
        expect(windowTitle("フォルダーを開く…")).toBe("フォルダーを開く");
        expect(windowTitle("…")).toBe("…");
        expect(windowTitle("x".repeat(200))).toHaveLength(120);
    });

    it("knows the launcher's link while it answers and the campaign's own folder, by which it has the campaign opened again", async () => {
        const root = "C:\\Users\\ada\\RPG Engine\\Guadoscuro";
        const asked = answering({ "GET /api/home": { status: 200, body: { url: "http://127.0.0.1:5000", root } } });
        expect(await readHome()).toEqual({ url: "http://127.0.0.1:5000", root });
        // The campaign's folder comes with the launcher's link: the page asks nothing else.
        expect(asked.sent.map((one) => one.address)).toEqual(["/api/home"]);
        // A campaign's folder the server could not tell stays unknown.
        answering({ "GET /api/home": { status: 200, body: { root: null } } });
        expect(await readHome()).toEqual({});
        // A page whose server is gone knows nothing.
        vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
        expect(await readHome()).toEqual({});
    });
});
