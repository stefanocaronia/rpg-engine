// An adventure played from the launcher (T-735): read from its link, a .zip or the catalog and told before anything is made; then a campaign of its own with it in
// one step, its system and extensions first, each with the yes it always asks; or nothing at all. npm, the web and the yes are the test's own.
import { strToU8, zipSync } from "fflate";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { type SuggestedTold, suggestedTold } from "../src/commands/shared/packages/suggested.ts";
import type { Confirmed, Context, PackageManager } from "../src/core/context.ts";
import { DownloadAway, DownloadRefused } from "../src/core/download.ts";
import {
    type AdventureRead,
    type AdventureShown,
    beginUnfinished,
    campaignsFolder,
    endUnfinished,
    isUnfinished,
    type Launcher,
    listCampaigns,
    makeCampaign,
    openLauncher,
    readAdventure,
    removeUnfinished,
    type TableStarter,
} from "../src/server/launcher/index.ts";
import type { TablePlace } from "../src/server/table/index.ts";
import { writePlace } from "../src/server/table/place.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { makeTempFolder, readLogFile, testContext, testExtensionFolders } from "./support.ts";

const version = "1.2.3";
const link = "https://github.com/ada/drowned-mill";
const pages = {
    "world/places/The Mill.md": "---\n---\n\nA mill by the river.\n",
    "world/topics/The River Rises.md": '---\ntags: [opening]\nstart: "[[The Mill]]"\n---\n\nThe river rises.\n',
};

let home: string;
let userHome: string;
let modules: string;
let context: Context;
let launcher: Launcher | undefined;
/** What the window of the player's computer answers, and what it was asked. */
let answer: Confirmed;
let asked: string[];
/** What npm was given to install, and whether it answers. */
let installs: string[];
let offline: boolean;

beforeEach(() => {
    home = makeTempFolder();
    userHome = makeTempFolder();
    modules = join(makeTempFolder(), "node_modules");
    mkdirSync(modules, { recursive: true });
    launcher = undefined;
    answer = "yes";
    asked = [];
    installs = [];
    offline = false;
    const base = testContext(userHome);
    context = {
        ...base,
        systemFolders: [...base.systemFolders, modules],
        extensionFolders: [modules],
        packages: fakeNpm(),
        download: (url) =>
            url === "https://codeload.github.com/ada/drowned-mill/zip/HEAD" ? Promise.resolve(mill()) : Promise.reject(url.includes("gone") ? new DownloadRefused(`${url} answered 404`, 404) : new DownloadAway(`${url} did not answer`)),
        confirm: {
            ask: (title, text) => {
                asked.push(`${title}: ${text}`);
                return Promise.resolve(answer);
            },
        },
    };
});

afterEach(() => launcher?.end("the test is over"));

/** npm as these tests have it: the skies, ours, and someone else's rumors, copied as it would install them. */
function fakeNpm(): PackageManager
{
    const known: Record<string, string> = { "@rpgengine/skies": "skies", "@test/rumors": "rumors" };
    return {
        describe: (name) => {
            const folder = known[name];

            if (offline) {
                return Promise.resolve({ failed: "npm could not be reached" });
            }

            return Promise.resolve(folder === undefined ? { failed: `npm has no package ${name}`, missing: true } : { name, version: versionOf(folder), kind: "extension", api: 1 });
        },
        install: (spec) => {
            const name = spec.replace(/(?<=.)@[^@/]*$/, "");
            installs.push(name);
            cpSync(join(testExtensionFolders[0], known[name]), join(modules, ...name.split("/")), { recursive: true });
            return Promise.resolve(undefined);
        },
        uninstall: () => Promise.resolve(undefined),
        search: () => Promise.resolve([]),
    };
}

function versionOf(extension: string): string
{
    return (JSON.parse(readFileSync(join(testExtensionFolders[0], extension, "package.json"), "utf8")) as { version: string; }).version;
}

/** The .zip of an adventure as GitHub gives a repository, with these lines in its adventure.yaml and these files beside it. */
function mill(lines = "needs: {system: free}\n", files: Record<string, string> = {}): Uint8Array
{
    const top = `title: The Drowned Mill\nabout: A flooded mill.\nlanguage: en\nversion: 1.0.0\nauthor: Jane Doe\nlength: 2 sessions\ncontent: [drowning]\n${lines}opening: "[[The River Rises]]"\n`;
    return zipOf({ "adventure.yaml": top, ...pages, ...files });
}

function zipOf(files: Record<string, string>): Uint8Array
{
    return zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [`drowned-mill-main/${path}`, strToU8(text)])));
}

/** Tables that start at once for any campaign. */
function tables(): TableStarter
{
    return {
        home,
        version,
        start: (root) => writePlace(home, { root, pid: 4242, version, socket: join(home, "socket"), token: "made", url: "http://127.0.0.1:6100" } satisfies TablePlace),
        probe: () => Promise.resolve({ version, seated: false }),
        wait: () => Promise.resolve(),
    };
}

async function read(bytes: Uint8Array, file = "mill.zip"): Promise<AdventureRead>
{
    const found = await readAdventure({ file, bytes }, context);

    if ("error" in found) {
        throw new Error(found.error);
    }

    return found;
}

const refusalOf = async (bytes: Uint8Array, file = "mill.zip") => await readAdventure({ file, bytes }, context) as { code?: string; values?: Record<string, string>; };
const play = (adventure: AdventureRead, wish: { name?: string; language?: string; system?: string; folder?: string; } = {}, signal = new AbortController().signal) =>
    makeCampaign({ name: "The Drowned Mill", language: "en", system: "free", ...wish }, { userHome, context, now: () => new Date("2027-01-02T08:00:00Z"), tables: tables() }, { adventure, signal });
const made = (): string[] => existsSync(campaignsFolder(userHome)) ? readdirSync(campaignsFolder(userHome)) : [];

describe("an adventure read before it is played", () => {
    it("is told by what its author says and what it installs, from its repository's link or from a file", async () => {
        const fromLink = await readAdventure({ link }, context) as AdventureRead;
        const fromFile = await read(mill());
        const told = {
            title: "The Drowned Mill",
            about: "A flooded mill.",
            language: "en",
            version: "1.0.0",
            author: "Jane Doe",
            length: "2 sessions",
            content: ["drowning"],
            system: { name: "free", title: expect.any(String) },
            extensions: [],
        };

        expect(fromLink.shown).toMatchObject(told);
        expect(fromFile.shown).toMatchObject(told);
        expect([fromLink.from, fromFile.from]).toEqual([link, "mill.zip"]);
        expect(made()).toEqual([]);
    });

    it("says the system of ours it downloads, and which extensions ask the player's yes, those of a bare name ours where npm has ours", async () => {
        const { shown, extensions } = await read(mill('needs: {system: 5E, extensions: {skies: 1.0.0, "@test/rumors": 1.0.0, tides: 1.0.0}}\nlevels: 1-3\n'));

        expect(shown.system).toEqual({ name: "5e", title: expect.any(String), install: true });
        expect(shown.levels).toBe("1-3");
        expect(shown.extensions).toEqual([{ name: "skies", asks: false }, { name: "rumors", asks: true }, { name: "tides", asks: true }]);
        expect(extensions).toEqual(["@rpgengine/skies", "@test/rumors", "npm:tides"]);
    });

    it("has no game system where the adventure needs none and its author answers none: its player chooses", async () => {
        expect((await read(mill(""))).shown.system).toBeUndefined();
        expect((await read(mill("setup: {system: free}\n"))).shown.system).toMatchObject({ name: "free" });
        expect((await read(mill("setup: {system: starforged}\n"))).shown.system).toBeUndefined();
    });

    it("refuses what is no adventure, or none this engine plays, each with a code of its own", async () => {
        expect(await refusalOf(zipOf({ "notes.txt": "x" }))).toMatchObject({ code: "no-adventure", values: { name: "mill.zip" } });
        expect(await refusalOf(strToU8("hello"))).toMatchObject({ code: "no-adventure" });
        expect(await refusalOf(zipOf({ "theme.yaml": "name: X\n" }))).toMatchObject({ code: "other-than-adventure" });
        expect(await refusalOf(strToU8("%PDF"), "story.pdf")).toMatchObject({ code: "adventure-document", values: { name: "story.pdf" } });
        expect(await refusalOf(mill("wonders: [x]\n"))).toMatchObject({ code: "adventure-unread" });
        // A newer engine is asked before any key this one does not know is read.
        expect(await refusalOf(mill("engine: 99.0.0\nwonders: [x]\n"))).toMatchObject({ code: "part-engine", values: { name: "The Drowned Mill", engine: "99.0.0" } });
        expect(await refusalOf(mill("needs: {system: starforged}\n"))).toMatchObject({ code: "adventure-system", values: { name: "The Drowned Mill", system: "starforged" } });
    });

    it("refuses one whose extensions are named by a file, a folder or a link, never asked of npm nor of this computer", async () => {
        for (const name of ["C:/skies.tgz", "../skies", "skies.tgz", "@test/rumors.tgz", "https://example.org/skies.tgz", "skies; rm", "@test/rumors@9"]) {
            expect(await refusalOf(mill(`needs: {system: free, extensions: {"${name}": 0.1.0}}\n`)), name).toMatchObject({ code: "adventure-unread", values: { why: expect.stringContaining(name) } });
        }
    });

    it("refuses a link where nothing is, one that does not answer, and what is no link", async () => {
        const given = async (text: string) => await readAdventure({ link: text }, context);

        expect(await given("https://github.com/ada/gone")).toMatchObject({ code: "link-missing", values: { name: "https://github.com/ada/gone" } });
        expect(await given("https://example.org/away.zip")).toMatchObject({ code: "link-away", values: { name: "https://example.org/away.zip" } });
        expect(await given("weather")).toMatchObject({ code: "no-adventure" });
        // A folder or a file of this computer is never read by its path.
        expect(await given(join(userHome, "mill.zip"))).toMatchObject({ code: "no-adventure" });
    });
});

describe("an adventure played", () => {
    it("is a campaign of its own with the adventure in it, made as the player makes it, listed and opened", async () => {
        const played = await play(await read(mill("needs: {system: free}\nsetup: {difficulty: story}\n")));
        const root = join(campaignsFolder(userHome), "The Drowned Mill");

        expect(played).toEqual({ url: "http://127.0.0.1:6100", root });
        expect(readFileSync(join(root, "campaign.yaml"), "utf8")).toMatch(/system: free[\s\S]*difficulty: story/);
        expect(existsSync(join(root, "world", "places", "The Drowned Mill", "The Mill.md"))).toBe(true);
        expect(readLogFile(root).map((entry) => [entry.type, entry.by])).toEqual([["campaign-created", "player"], ["adventure-installed", "player"], ["config-changed", "player"]]);
        expect(existsSync(join(home, "unfinished.json"))).toBe(false);
        expect(await listCampaigns({ home, userHome, answers: () => Promise.resolve(false) })).toMatchObject([{ root, opened: "2027-01-02T08:00:00.000Z" }]);
    });

    it("speaks the language its player chose, and plays the system they chose only where the adventure leaves it free", async () => {
        const campaign = (name: string): string => readFileSync(join(campaignsFolder(userHome), name, "campaign.yaml"), "utf8");
        await play(await read(mill("setup: {language: en}\n")), { name: "Mulino", language: "it", system: "fake" });
        expect(campaign("Mulino")).toMatch(/language: it[\s\S]*system: fake/);
        await play(await read(mill()), { name: "Mill", system: "fake" });
        expect(campaign("Mill")).toMatch(/language: en[\s\S]*system: free/);
    });

    it("goes in the folder its player chose, which stays, empty, where nothing could be made", async () => {
        const folder = makeTempFolder();
        answer = "no";
        expect(await play(await read(mill(`needs: {system: free, extensions: {"@test/rumors": 0.1.0}}\n`)), { folder })).toMatchObject({ code: "adventure-declined" });
        expect(readdirSync(folder)).toEqual([]);
        expect(await play(await read(mill()), { folder })).toMatchObject({ root: folder });
        expect(await play(await read(mill()), { folder })).toMatchObject({ code: "folder-not-empty" });
        expect(existsSync(join(folder, "campaign.yaml"))).toBe(true);
        expect(made()).toEqual([]);
    });

    it("takes from a folder that was there only what making it put there, a link to the folder and a file that came meanwhile staying", async () => {
        const rumors = await read(mill(`needs: {system: free, extensions: {"@test/rumors": 0.1.0}}\n`, { "images/The Mill.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>" }));
        const real = makeTempFolder();
        const linked = join(makeTempFolder(), "linked");
        symlinkSync(real, linked, "junction");
        context = { ...context, confirm: { ask: () => (writeFileSync(join(real, "notes.txt"), "mine"), Promise.resolve<Confirmed>("no")) } };
        expect(await play(rumors, { folder: linked })).toMatchObject({ code: "adventure-declined" });
        expect(lstatSync(linked).isSymbolicLink()).toBe(true);
        expect(readdirSync(real)).toEqual(["notes.txt"]);

        // One that was not there goes whole.
        const fresh = join(makeTempFolder(), "fresh");
        expect(await play(rumors, { folder: fresh })).toMatchObject({ code: "adventure-declined" });
        expect(existsSync(fresh)).toBe(false);
    });

    it("never touches a campaign that is there, were it behind a link or made meanwhile, nor takes a folder of links for an empty one", async () => {
        const real = makeTempFolder();
        expect((await runCommandLine(["init", "--name", "Mine", "--system", "free"], testContext(real))).exitCode).toBe(0);
        const before = readFileSync(join(real, "log.jsonl"), "utf8");
        mkdirSync(campaignsFolder(userHome), { recursive: true });
        symlinkSync(real, join(campaignsFolder(userHome), "The Drowned Mill"), "junction");
        expect(await play(await read(mill()))).toMatchObject({ root: join(campaignsFolder(userHome), "The Drowned Mill-2") });
        expect(readFileSync(join(real, "log.jsonl"), "utf8")).toBe(before);

        const links = makeTempFolder();
        symlinkSync(real, join(links, "pictures"), "junction");
        expect(await play(await read(mill()), { folder: links })).toMatchObject({ code: "folder-not-empty" });
        expect(readdirSync(links)).toEqual(["pictures"]);

        // Made by another between the look at the folder and its making.
        const folder = makeTempFolder();
        const wish = {
            name: "Late",
            folder,
            system: "free",
            get language(): string {
                cpSync(real, folder, { recursive: true });
                return "en";
            },
        };
        expect(await makeCampaign(wish, { userHome, context, now: () => new Date("2027-01-02T08:00:00Z"), tables: tables() }, { adventure: await read(mill()) })).toMatchObject({ code: "folder-not-empty" });
        expect(readFileSync(join(folder, "log.jsonl"), "utf8")).toBe(before);
        expect(existsSync(join(home, "unfinished.json"))).toBe(false);
    });

    it("begins again from its adventure where the game goes back to before its first scene (ADV-10)", async () => {
        const folder = makeTempFolder();
        await play(await read(mill()), { folder });
        const own = { ...context, folder };
        const run = async (...args: string[]): Promise<string> => (await runCommandLine(args, { ...own, told: new Set() })).output;
        await run("config", "saves", "free");
        writeFileSync(join(folder, "state.yaml"), "mode: play\n");
        await run("write", "Kira", "--type", "character", "--set", "role=pc", "--text", "One who walks.");
        await run("save", "make", "--label", "before");
        await run("scene", "open", "--title", "Arrival", "--type", "exploration", "--with", "Kira");
        expect(await run("status")).toContain("which has no quest to follow");
        await run("save", "load", "1");
        const back = await run("status");
        expect(back).toContain("This campaign starts with the adventure The Drowned Mill");
        expect(back).not.toContain("which has no quest to follow");
        // Taken out, and back once the game has begun: one among others.
        await run("scene", "open", "--title", "Arrival", "--type", "exploration", "--with", "Kira");
        await run("package", "remove", "The Drowned Mill");
        expect(await run("status")).not.toContain("which has no quest to follow");
        writeFileSync(join(home, "mill.zip"), mill());
        expect(await run("package", "install", join(home, "mill.zip"))).toContain("Installed the adventure");
        expect(await run("status")).not.toContain("which has no quest to follow");
    });

    it("tells its master which page to start from, until the first scene opens", async () => {
        await play(await read(mill()));
        const own = { ...context, folder: join(campaignsFolder(userHome), "The Drowned Mill") };
        const line = "This campaign starts with the adventure The Drowned Mill 1.0.0, which stands for its premise: never ask for one, only for what is missing. "
            + "Show [[The River Rises]] and the pages it says to read first before you narrate, and open the first scene on its hook. Its content: drowning; keep to the player's lines and veils.";
        const made = (await runCommandLine(["status"], { ...own, dashboard: "http://localhost:5760" })).output;

        expect(made).toContain(line);
        expect(made).toContain("Still to agree with the player:");
        expect(made).toContain("ask in the chat only the day the story starts.");
        writeFileSync(join(own.folder, "log.jsonl"), `${readFileSync(join(own.folder, "log.jsonl"), "utf8")}${JSON.stringify({ ...readLogFile(own.folder)[0], id: "scene", type: "scene-opened" })}\n`);
        expect((await runCommandLine(["status"], own)).output).not.toContain(line);
    });

    it("keeps its master to the opening page where it has no quest, and has the next one built where its quests are over (ADV-10)", async () => {
        const begin = async (files: Record<string, string>, folder: string): Promise<string> => {
            expect(await play(await read(mill(undefined, files)), { folder })).toHaveProperty("url");
            const opened = JSON.stringify({ ...readLogFile(folder)[0], id: "scene", type: "scene-opened" });
            writeFileSync(join(folder, "log.jsonl"), `${readFileSync(join(folder, "log.jsonl"), "utf8")}${opened}\n`);
            writeFileSync(join(folder, "state.yaml"), "mode: play\n");
            return (await runCommandLine(["status"], { ...context, folder, told: new Set() })).output;
        };

        const kept = "The campaign plays The Drowned Mill, which has no quest to follow: show [[The River Rises]] and the pages it says to read first before you narrate.";
        const visited = await begin({}, makeTempFolder());
        const ended = await begin({ "world/quests/The Miller.md": "---\nstatus: done\n---\n\nWhere is he?\n" }, makeTempFolder());

        expect(visited).toContain(kept);
        expect(visited).not.toContain("build the next adventure");
        expect(ended).not.toContain(kept);
        expect(ended).toContain("build the next adventure");
    });

    it("installs the extensions it needs: ours at once, another's with the player's yes in a window", async () => {
        const played = await play(await read(mill(`needs: {system: free, extensions: {skies: 0.1.0, "@test/rumors": 0.1.0}}\n`)));

        expect(played).toHaveProperty("url");
        expect(installs).toEqual(["@rpgengine/skies", "@test/rumors"]);
        expect(asked).toEqual([expect.stringContaining("@test/rumors")]);
        expect(readFileSync(join(campaignsFolder(userHome), "The Drowned Mill", "campaign.yaml"), "utf8")).toMatch(/@rpgengine\/skies[\s\S]*@test\/rumors/);
    });

    it("leaves nothing where the player says no, npm does not answer, or its pages do not stand", async () => {
        const rumors = await read(mill(`needs: {system: free, extensions: {"@test/rumors": 0.1.0}}\n`));
        answer = "no";
        expect(await play(rumors)).toMatchObject({ code: "adventure-declined" });
        answer = "none";
        expect(await play(rumors)).toMatchObject({ code: "adventure-no-window" });
        const skies = await read(mill("needs: {system: free, extensions: {skies: 0.1.0}}\n"));
        offline = true;
        expect(await play(skies)).toMatchObject({ code: "part-away" });
        offline = false;
        expect(await play(await read(mill("needs: {system: free}\nlevels: 1-3\n")))).toMatchObject({ code: "adventure-unplayable", values: { why: expect.stringContaining("has no levels") } });
        expect(await play(await read(mill(undefined, { "world/characters/Bob.md": "---\ninventory: [a sword that is no page]\n---\n" })))).toMatchObject({ code: "adventure-unplayable" });

        expect(made()).toEqual([]);
        expect(readdirSync(home)).toEqual([]);
    });

    it("leaves nothing where the page closes midway, and goes beside a folder that is there already", async () => {
        const stop = new AbortController();
        const adventure = await read(mill(`needs: {system: free, extensions: {"@test/rumors": 0.1.0}}\n`));
        context = { ...context, confirm: { ask: () => (stop.abort(), Promise.resolve<Confirmed>("yes")) } };
        expect(await play(adventure, {}, stop.signal)).toMatchObject({ code: "making-stopped" });
        expect(made()).toEqual([]);

        mkdirSync(join(campaignsFolder(userHome), "The Drowned Mill"), { recursive: true });
        writeFileSync(join(campaignsFolder(userHome), "The Drowned Mill", "notes.txt"), "mine");
        expect(await play(await read(mill()))).toMatchObject({ root: join(campaignsFolder(userHome), "The Drowned Mill-2") });
    });
});

describe("a campaign left halfway", () => {
    it("is taken away by the next launcher once who made it is gone, and kept once someone wrote in it", async () => {
        const campaign = async (name: string): Promise<string> => {
            const root = join(campaignsFolder(userHome), name);
            mkdirSync(root, { recursive: true });
            expect((await runCommandLine(["init", "--name", name, "--system", "free", "--language", "en"], testContext(root))).exitCode).toBe(0);
            return root;
        };

        const left = await campaign("Left");
        beginUnfinished(home, left);
        // Another process, still at work, keeps it.
        writeFileSync(join(home, "unfinished.json"), JSON.stringify({ campaigns: [{ root: left, pid: process.ppid }] }));
        removeUnfinished(home);
        expect(made()).toEqual(["Left"]);
        beginUnfinished(home, left);
        removeUnfinished(home);
        expect(made()).toEqual([]);

        const written = await campaign("Written");
        expect((await runCommandLine(["write", "Anna", "--type", "character", "--text", "Anna"], testContext(written))).exitCode).toBe(0);
        beginUnfinished(home, written);
        removeUnfinished(home);
        expect(made()).toEqual(["Written"]);
        expect(existsSync(join(home, "unfinished.json"))).toBe(false);
        rmSync(written, { recursive: true });
        // One already gone by hand is nothing to take away.
        beginUnfinished(home, written);
        expect(() => removeUnfinished(home)).not.toThrow();
    });

    it("goes even beside another, stopped before the first line of its log or while it was taken away", async () => {
        const campaign = async (name: string): Promise<string> => {
            const root = join(campaignsFolder(userHome), name);
            mkdirSync(root, { recursive: true });
            expect((await runCommandLine(["init", "--name", name, "--system", "free"], testContext(root))).exitCode).toBe(0);
            rmSync(join(root, "log.jsonl"));
            return root;
        };

        const page = (root: string): void => writeFileSync(join(root, "world", "Anna.md"), "Anna");

        const [begun, undone, hers] = [await campaign("Begun"), await campaign("Undone"), await campaign("Hers")];
        page(undone);
        page(hers);
        writeFileSync(join(home, "unfinished.json"), JSON.stringify({ campaigns: [{ root: begun, pid: 0 }, { root: undone, pid: 0, undone: true }, { root: hers, pid: 0 }] }));
        // One made since never makes the launcher forget those before it.
        const kept = makeTempFolder();
        beginUnfinished(home, kept, true);
        endUnfinished(home, kept);
        expect(isUnfinished(home, undone)).toBe(true);
        removeUnfinished(home);
        // With no log and pages in its world, whose they are is not known: they stay.
        expect(made()).toEqual(["Hers"]);
    });
});

describe("the launcher's page playing an adventure", () => {
    async function started(): Promise<string>
    {
        const opened = await openLauncher({
            home,
            userHome,
            platform: "linux",
            version,
            context,
            page: pageFolder,
            ports: [0],
            lookAgainFor: 0,
            hosts: () => [],
            tables: tables(),
            answers: () => Promise.resolve(false),
            openWindow: () => Promise.resolve(false),
        });

        if (!("end" in opened)) {
            throw new Error("The launcher did not start.");
        }

        launcher = opened;
        return opened.url;
    }

    const post = async (url: string, path: string, body: string | Uint8Array, headers: Record<string, string> = { "Content-Type": "application/json" }) => {
        const response = await fetch(`${url}${path}`, { method: "POST", headers: { Origin: url, ...headers }, body: body as BodyInit });
        return { status: response.status, body: await response.json() as Record<string, unknown> };
    };

    it("reads one from a file, plays it by its id under a name no campaign has, and once only the last read", async () => {
        const url = await started();
        const zip = { "Content-Type": "application/zip", "X-File-Name": encodeURIComponent("mill.zip") };
        const first = await post(url, "/api/adventures", mill(), zip);
        const second = await post(url, "/api/adventures", mill(), zip);
        const playing = (id: unknown, name: string) => post(url, "/api/launcher", JSON.stringify({ create: { name, language: "en", system: "free", adventure: id } }));

        expect(second).toMatchObject({ status: 200, body: { title: "The Drowned Mill" } });
        expect(await playing((first.body as unknown as AdventureShown).id, "Mill")).toMatchObject({ status: 409, body: { code: "adventure-again" } });
        expect(await playing(second.body.id, " ")).toMatchObject({ status: 400, body: { code: "campaign-name-length" } });
        expect(await playing(second.body.id, "Mill")).toMatchObject({ status: 200, body: { url: "http://127.0.0.1:6100", root: join(campaignsFolder(userHome), "Mill"), window: false } });
        expect(await playing(second.body.id, "Mill again")).toMatchObject({ status: 409, body: { code: "adventure-again" } });
        expect(await playing((await post(url, "/api/adventures", mill(), zip)).body.id, "MILL")).toMatchObject({ status: 409, body: { code: "campaign-name-taken", values: { name: "MILL" } } });
        expect(await post(url, "/api/adventures", JSON.stringify({ link: "https://github.com/ada/gone" }))).toMatchObject({ status: 409, body: { code: "link-missing" } });
        // A campaign without an adventure asks for a name of its own too; an adventure to write is no game.
        const create = (wish: object) => post(url, "/api/launcher", JSON.stringify({ create: { name: "mill", language: "en", system: "free", ...wish } }));
        expect(await create({})).toMatchObject({ status: 409, body: { code: "campaign-name-taken" } });
        expect(await create({ kind: "writing" })).toMatchObject({ status: 200 });
        expect(made()).toEqual(["Adventures", "Mill"]);
    });

    it("makes one campaign at a time, off the list until it is there, and undone where its page closes or the launcher quits first", async () => {
        let asking = 0;
        context = { ...context, confirm: { ask: (_title, _text, signal) => new Promise((done) => (asking++, signal?.addEventListener("abort", () => done("none"), { once: true }))) } };
        const url = await started();
        const create = (wish: object, signal?: AbortSignal) =>
            fetch(`${url}/api/launcher`, {
                method: "POST",
                headers: { "Origin": url, "Content-Type": "application/json" },
                body: JSON.stringify({ create: { name: "First", language: "en", system: "free", ...wish } }),
                ...(signal === undefined ? {} : { signal }),
            });
        const page = new AbortController();
        const first = create({ extensions: ["@test/rumors"] }, page.signal).catch((error: Error) => error.name);
        await vi.waitFor(() => expect(asking).toBe(1));
        expect(made()).toEqual(["First"]);
        expect(await (await create({ name: "Second" })).json()).toMatchObject({ code: "making-busy" });
        expect(await (await fetch(`${url}/api/launcher`)).json()).toMatchObject({ campaigns: [], asking: true });
        page.abort();
        expect(await first).toBe("AbortError");
        await vi.waitFor(() => expect(made()).toEqual([]));
        await vi.waitFor(async () => expect((await create({ name: "Third" })).status).toBe(200));

        const last = create({ name: "Fourth", extensions: ["@test/rumors"] }).catch(() => undefined);
        await vi.waitFor(() => expect(asking).toBe(2));
        await launcher?.end("the player quits");
        await last;
        await vi.waitFor(() => expect(made()).toEqual(["Third"]));
        expect(existsSync(join(home, "unfinished.json"))).toBe(false);
    });

    it("gives the adventures GitHub offers, asked once, and says that it does not answer", async () => {
        const searches: string[] = [];
        const manifest = (lines: string): Uint8Array => strToU8(`title: The Drowned Mill\nabout: A flooded mill.\nlanguage: en\nversion: 1.0.0\n${lines}`);
        const repository = (name: string) => ({ full_name: `ada/${name}`, default_branch: "main", html_url: `https://github.com/ada/${name}` });
        context = {
            ...context,
            download: (url) => {
                searches.push(url);
                return offline
                    ? Promise.reject(new DownloadAway(`${url} did not answer`))
                    : Promise.resolve(url.includes("api.github.com") ? strToU8(JSON.stringify({ items: [repository("mill"), repository("future")] })) : manifest(url.includes("future") ? "engine: 99.0.0\n" : "needs: {system: 5e}\n"));
            },
        };
        const url = await started();
        const catalog = async (path = "/api/adventures") => await (await fetch(`${url}${path}`)).json() as unknown;

        // One that asks a newer engine is not offered: it would be refused.
        expect(await catalog()).toMatchObject({ entries: [{ kind: "adventure", title: "The Drowned Mill", system: "5e", source: "https://github.com/ada/mill" }], failed: {} });
        expect((await catalog() as { entries: unknown[]; }).entries).toHaveLength(1);
        expect(searches.filter((one) => one.includes("api.github.com"))).toEqual([expect.stringContaining("topic:rpg-engine-adventure")]);
        offline = true;
        expect(await catalog("/api/adventures?fresh=true")).toMatchObject({ entries: [], failed: { github: expect.any(String) } });
    });
});

describe("the extensions a campaign starts with", () => {
    const wish = { name: "Brughiera", language: "en", system: "free" };
    const make = (extensions: string[], adventure?: AdventureRead) => makeCampaign({ ...wish, extensions }, { userHome, context, now: () => new Date("2027-01-02T08:00:00Z"), tables: tables() }, adventure === undefined ? {} : { adventure });
    const settings = (): string => readFileSync(join(campaignsFolder(userHome), "Brughiera", "campaign.yaml"), "utf8");

    it("are those the player ticked, each with the yes it always asks; with an adventure, after those it needs, each once", async () => {
        expect(await make(["skies", "@test/rumors"])).toHaveProperty("url");
        expect(installs).toEqual(["@rpgengine/skies", "@test/rumors"]);
        expect(asked).toHaveLength(1);
        expect(settings()).toMatch(/@rpgengine\/skies[\s\S]*@test\/rumors/);

        rmSync(campaignsFolder(userHome), { recursive: true });
        rmSync(join(modules, "@rpgengine"), { recursive: true });
        installs = [];
        expect(await make(["skies", "@test/rumors"], await read(mill("needs: {system: free, extensions: {skies: 0.1.0}}\n")))).toHaveProperty("url");
        // The one this computer has already is asked again, never downloaded again.
        expect(installs).toEqual(["@rpgengine/skies"]);
        expect(asked).toHaveLength(2);
        expect(settings()).toMatch(/@rpgengine\/skies[\s\S]*@test\/rumors/);
    });

    it("leave no campaign where one cannot be had, and say which", async () => {
        answer = "no";
        expect(await make(["skies", "@test/rumors"])).toMatchObject({ code: "extension-declined", values: { name: expect.stringContaining("@test/rumors") } });
        answer = "none";
        expect(await make(["@test/rumors"])).toMatchObject({ code: "extension-no-window" });
        offline = true;
        expect(await make(["skies"])).toMatchObject({ code: "part-away", values: { name: "skies" } });
        expect(made()).toEqual([]);
        expect(readdirSync(home)).toEqual([]);
    });

    it("are offered by npm in the page's language where their words are here, and taken by their names alone", async () => {
        const described = { "@rpgengine/skies": "The skies.", "@test/rumors": "Rumours." };
        context = {
            ...context,
            packages: {
                ...fakeNpm(),
                search: () =>
                    offline
                        ? Promise.resolve({ failed: "npm could not be reached" })
                        : Promise.resolve([...Object.entries(described).map(([name, description]) => ({ name, description, version: "1.0.0", kind: "extension", api: 1 })), {
                            name: "@rpgengine/lang-de",
                            version: "1.0.0",
                            kind: "language",
                        }]),
            },
        };
        cpSync(join(testExtensionFolders[0], "skies"), join(modules, "@rpgengine", "skies"), { recursive: true });
        mkdirSync(join(modules, "@rpgengine", "skies", "words"), { recursive: true });
        writeFileSync(join(modules, "@rpgengine", "skies", "words", "it.yaml"), "about: il cielo di oggi\nwords: {Skies: Cieli}\n");
        const opened = await openLauncher({
            home,
            userHome,
            platform: "linux",
            version,
            context,
            page: pageFolder,
            ports: [0],
            lookAgainFor: 0,
            hosts: () => [],
            tables: tables(),
            answers: () => Promise.resolve(false),
            openWindow: () => Promise.resolve(false),
        });

        if (!("end" in opened)) {
            throw new Error("The launcher did not start.");
        }

        launcher = opened;
        const offered = async (query: string) => await (await fetch(`${opened.url}/api/extensions${query}`)).json() as { entries: { title: string; description: string; }[]; failed: object; };
        offline = true;
        expect(await offered("")).toMatchObject({ entries: [], failed: { npm: expect.any(String) } });
        // Away is never kept: it is asked again.
        offline = false;
        expect((await offered("?language=it")).entries.map((one) => [one.title, one.description])).toEqual([["cieli", "il cielo di oggi"], ["rumors", "Rumours."]]);
        expect((await offered("")).entries.map((one) => one.description)).toEqual(["The skies.", "Rumours."]);

        const create = async (extensions: string[]) => {
            const response = await fetch(`${opened.url}/api/launcher`, { method: "POST", headers: { "Origin": opened.url, "Content-Type": "application/json" }, body: JSON.stringify({ create: { ...wish, extensions } }) });
            return { status: response.status, body: await response.json() as unknown };
        };

        for (const path of ["../skies", "C:\\skies", "https://example.org/skies.tgz", "./skies.tgz", "skies.tgz", "npm:skies.tgz"]) {
            expect(await create([path])).toMatchObject({ status: 400 });
        }

        expect(await create(["skies"])).toMatchObject({ status: 200 });
    });
});

describe("the extensions an adventure suggests (ADV-11)", () => {
    const skies = "  skies: {version: 0.1.0, why: The sky matters., note: Mind it., settings: {skies-source: real town, skies-town: Trieste, skies-none: x, lethality: dice}}\n";
    /** What the skies' package says of itself, by its files. */
    let texts: Record<string, string>;
    let reads: string[];

    beforeEach(() => {
        reads = [];
        texts = {
            "extension.yaml": [
                "title: skies",
                "about: the sky of today",
                "language: en",
                "settings:",
                "  skies-source:",
                "    about: whence",
                "    dice: {means: dice, player: rolled, default: true}",
                "    real town: {means: real, player: it sees your address}",
                "  skies-town: {about: the town, text: 10}",
                "",
            ].join("\n"),
            "words/it.yaml": "about: il cielo di oggi\nwords: {Skies: Cieli, Real town: Città vera, it sees your address: vede il tuo indirizzo}\n",
        };
        context = {
            ...context,
            packages: {
                ...fakeNpm(),
                texts: (name, of, wanted) => {
                    reads.push(`${name}@${of}`);
                    return Promise.resolve({ texts: Object.fromEntries(Object.entries(texts).filter(([path]) => wanted(path))) });
                },
            },
        };
    });

    async function told(lines: string, language = "it"): Promise<SuggestedTold>
    {
        const { suggests } = await read(mill(`needs: {system: free}\nsuggests:\n${lines}`));
        return (await suggestedTold(suggests, context, language))[0];
    }

    it("are told from the package itself, in the reader's language, with what it says of the values they come with; nothing is installed", async () => {
        const one = await told(skies);
        expect(one).toMatchObject({
            name: "skies",
            title: "cieli",
            why: "The sky matters.",
            note: "Mind it.",
            about: "il cielo di oggi",
            source: `@rpgengine/skies@${versionOf("skies")}`,
            sets: [{ setting: "skies-source", value: "real town", shown: "città vera" }, { setting: "skies-town", value: "Trieste", shown: "Trieste" }],
            says: ["vede il tuo indirizzo"],
        });
        expect(one).not.toHaveProperty("asks");
        expect(await told(skies, "en")).toMatchObject({ about: "the sky of today", says: ["it sees your address"] });
        // A value it does not take, or too long, is none of them, and keeps nothing from being told.
        expect(await told("  skies: {version: 0.1.0, why: W., settings: {skies-source: moon, skies-town: a town too long}}\n")).toMatchObject({ sets: [], says: [], source: expect.any(String) });
        expect(installs).toEqual([]);
    });

    it("are read from the copy on this computer where it is the version npm has", async () => {
        cpSync(join(testExtensionFolders[0], "skies"), join(modules, "@rpgengine", "skies"), { recursive: true });
        expect(await told(skies)).toMatchObject({ source: expect.any(String), about: expect.any(String) });
        expect(reads).toEqual([]);
    });

    it("are never offered where what they do cannot be told, or npm has none that will do, each with why", async () => {
        const problem = async (lines: string) => (await told(lines)).problem;
        expect(await problem("  skies: {version: 99.0.0, why: W.}\n")).toEqual({ code: "old", version: "99.0.0", has: versionOf("skies") });
        expect(await problem("  tides: {version: 1.0.0, why: W.}\n")).toEqual({ code: "missing" });
        expect(await problem("  ../skies: {version: 1.0.0, why: W.}\n")).toEqual({ code: "missing" });
        expect(await told('  "@test/rumors": {version: 0.1.0, why: W.}\n')).toMatchObject({ asks: true });
        texts["extension.yaml"] = "x: [";
        expect(await problem(skies)).toEqual({ code: "unread" });
        offline = true;
        const away = await told(skies);
        expect(away).toMatchObject({ problem: { code: "away" }, why: "The sky matters." });
        expect(away).not.toHaveProperty("source");
    });
});

describe("the launcher's page with what an adventure suggests, and a campaign stopped", () => {
    async function started(): Promise<(path: string, body?: string | Uint8Array, file?: string) => Promise<{ status: number; body: Record<string, unknown>; }>>
    {
        const opened = await openLauncher({
            home,
            userHome,
            platform: "linux",
            version,
            context,
            page: pageFolder,
            ports: [0],
            lookAgainFor: 0,
            hosts: () => [],
            tables: tables(),
            answers: () => Promise.resolve(false),
            openWindow: () => Promise.resolve(false),
        });

        if (!("end" in opened)) {
            throw new Error("The launcher did not start.");
        }

        launcher = opened;

        return async (path, body, file) => {
            const headers = { "Origin": opened.url, "Content-Type": file === undefined ? "application/json" : "application/zip", ...(file === undefined ? {} : { "X-File-Name": file }) };
            const response = await fetch(`${opened.url}${path}`, body === undefined ? {} : { method: "POST", headers, body: body as BodyInit });
            return { status: response.status, body: await response.json() as Record<string, unknown> };
        };
    }

    it("installs one only as it was told, at that version, for the adventure shown", async () => {
        context = {
            ...context,
            packages: { ...fakeNpm(), describe: (name) => fakeNpm().describe(name.replace(/(?<=.)@[^@/]*$/, "")), texts: () => Promise.resolve({ texts: { "extension.yaml": "about: the sky of today\nlanguage: en\n" } }) },
        };
        const ask = await started();
        const { body: { id } } = await ask("/api/adventures", mill("needs: {system: free}\nsuggests: {skies: {version: 0.1.0, why: The sky matters.}}\n"), "mill.zip");
        const create = (extensions: string[]) => ask("/api/launcher", JSON.stringify({ create: { name: "Mill", language: "en", system: "free", adventure: id, extensions } }));

        expect(await create(["@rpgengine/skies@99.0.0"])).toMatchObject({ status: 409, body: { code: "extension-untold" } });
        expect(await ask("/api/suggested?adventure=another")).toMatchObject({ status: 409, body: { code: "adventure-again" } });
        expect(await ask(`/api/suggested?adventure=${String(id)}`)).toMatchObject({ status: 200, body: { suggested: [{ name: "skies", about: "the sky of today" }] } });
        expect(made()).toEqual([]);
        expect(await create(["skies"])).toMatchObject({ status: 200 });
        expect(installs).toEqual(["@rpgengine/skies"]);
    });

    it("stops the campaign being made when the player asks, and nothing of it is left; with none under way it does nothing", async () => {
        const npm = fakeNpm();
        let reached = (): void => undefined;
        let go = (): void => undefined;
        const installing = new Promise<void>((done) => (reached = done));
        const gone = new Promise<void>((done) => (go = done));
        context = {
            ...context,
            packages: {
                ...npm,
                install: async (spec) => {
                    reached();
                    await gone;
                    return await npm.install(spec);
                },
            },
        };
        const ask = await started();
        const creating = ask("/api/launcher", JSON.stringify({ create: { name: "Mill", language: "en", system: "free", extensions: ["skies"] } }));
        await installing;
        expect(await ask("/api/launcher", JSON.stringify({ stop: true }))).toMatchObject({ status: 200 });
        go();
        expect(await creating).toMatchObject({ status: 409, body: { code: "making-stopped" } });
        expect(made()).toEqual([]);
        expect(await ask("/api/launcher", JSON.stringify({ stop: true }))).toMatchObject({ status: 200 });
    });
});
