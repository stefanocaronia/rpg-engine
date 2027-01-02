// The launcher: the campaigns of this computer listed, made and opened by starting their tables, its page behind the dashboard's gate, its end, its window,
// the folder window, the icon, and `rpg open`, `rpg launcher` and `rpg icon`. Everything from outside is the test's own: folders, clock, tables, browser.
import { zipSync } from "fflate";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { basename, join } from "node:path";
import { PassThrough } from "node:stream";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campaignKind } from "../src/campaign/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { iconOnFirstRun, type Terminal } from "../src/cli/icon.ts";
import { type OpenWhere, runIcon, runOpen, sayAndEnd } from "../src/cli/open.ts";
import { chooseFolder, dialogCommands, folderCommands } from "../src/confirm/index.ts";
import type { Context, PackageManager } from "../src/core/context.ts";
import { readLog } from "../src/core/log.ts";
import { isPageAddress } from "../src/core/page-address.ts";
import { stopTree } from "../src/core/process.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { FileStore, withFiles } from "../src/core/store.ts";
import { launcherRefusals } from "../src/dashboard/parts/refusals/launcher.ts";
import { productName } from "../src/dashboard/shell/product.ts";
import { windowPlace as pageWindowPlace } from "../src/dashboard/shell/window.ts";
import { setLanguage } from "../src/dashboard/text.ts";
import {
    appBrowser,
    type BrowserOpening,
    type BrowserSystem,
    type IconCommand,
    iconCommand,
    iconSettled,
    iconToRemake,
    keptIconImage,
    makeIcons,
    noteIconMade,
    oneWindowAtATime,
    openedAddress,
    openFolder,
    openInBrowser,
    openWindow,
    pageTitle,
    placeCommand,
    readPlaced,
    readStuck,
    realSystem,
    vsCodeProgram,
    windowPlace,
    windowsIdentity,
    windowTitles,
} from "../src/desktop/index.ts";
import { computerHelpers } from "../src/helpers/index.ts";
import type { HostOffered, MasterDriver, MasterModel } from "../src/master/index.ts";
import { type Dashboard, type LauncherWay, startDashboard } from "../src/server/dashboard/index.ts";
import {
    adventuresFolder,
    campaignsFolder,
    folderName,
    forgetCampaign,
    type Launcher,
    type LauncherOptions,
    launcherToFront,
    launcherWay,
    listCampaigns,
    makeCampaign,
    openCampaign,
    openLauncher,
    reachLauncher,
    readLauncher,
    rememberCampaign,
    runLauncher,
    serveWaitingPage,
    type TableStarter,
    type WaitingPage,
    waitingWords,
} from "../src/server/launcher/index.ts";
import { campaignWindow } from "../src/server/launcher/serve.ts";
import { waitingRefusals } from "../src/server/launcher/waiting.ts";
import { launcherHtml, pageHtml } from "../src/server/page/index.ts";
import { type Probed, readLastChat, type TablePlace } from "../src/server/table/index.ts";
import { writePlace } from "../src/server/table/place.ts";
import { drivenHelpers } from "./fake-helpers.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

const version = "1.2.3";

let home: string;
let userHome: string;
let launchers: Launcher[];

beforeEach(() => {
    home = makeTempFolder();
    userHome = makeTempFolder();
    launchers = [];
});

afterEach(async () => {
    for (const launcher of launchers) {
        await launcher.end("the test is over");
    }
});

/** A campaign made as rpg init makes it, in `folder`, with the fake system. */
async function campaignIn(folder: string, name: string): Promise<string>
{
    mkdirSync(folder, { recursive: true });
    const made = await runCommandLine(["init", "--name", name, "--language", "it", "--system", "fake"], testContext(folder));
    expect(made.exitCode, made.output).toBe(0);
    return folder;
}

/** A table's place, as a table writes it once it serves. */
function placeOf(root: string, tableVersion = version, token = "token"): TablePlace
{
    return { root, pid: 4242, version: tableVersion, socket: join(home, "socket"), token, url: `http://127.0.0.1:6${tableVersion.length}00` };
}

/** Tables that answer as the test says: each place's token gives what its probe says, and a start writes the place given for the campaign. */
function fakeTables(answers: Record<string, Probed>, started: (root: string) => TablePlace | undefined = () => undefined): TableStarter & { starts: string[]; clock: { now: number; }; }
{
    const clock = { now: 0 };
    const starts: string[] = [];
    return {
        home,
        version,
        starts,
        clock,
        start: (root) => {
            starts.push(root);
            const place = started(root);

            if (place !== undefined) {
                writePlace(home, place);
            }
        },
        probe: (place) => Promise.resolve(answers[place.token] ?? "nobody"),
        now: () => clock.now,
        wait: (milliseconds) => {
            clock.now += milliseconds;
            return Promise.resolve();
        },
    };
}

describe("the campaigns of this computer", () => {
    it("lists those remembered, those in the folder of new campaigns and those whose table left its place, each once, the last opened first, then by name", async () => {
        const kept = await campaignIn(join(makeTempFolder(), "kept"), "Rocca");
        const inFolder = await campaignIn(join(campaignsFolder(userHome), "Brughiera"), "Brughiera");
        const another = await campaignIn(join(campaignsFolder(userHome), "Abbazia"), "Abbazia");
        const tabled = await campaignIn(join(makeTempFolder(), "tabled"), "Torre");
        mkdirSync(join(campaignsFolder(userHome), "not a campaign"));
        rememberCampaign(home, kept, new Date("2026-11-20T10:00:00Z"));
        rememberCampaign(home, another, new Date("2026-11-24T10:00:00Z"));
        writePlace(home, placeOf(tabled, version, "open"));
        writePlace(home, placeOf(inFolder, version, "stale"));

        const listed = await listCampaigns({ home, userHome, answers: (place) => Promise.resolve(place.token === "open") });

        expect(listed.map((one) => one.name)).toEqual(["Abbazia", "Rocca", "Brughiera", "Torre"]);
        expect(listed[0]).toEqual({ root: another, name: "Abbazia", system: "fake", language: "it", opened: "2026-11-24T10:00:00.000Z", open: false, missing: false });
        expect(listed.find((one) => one.name === "Torre")?.open).toBe(true);
        expect(listed.find((one) => one.name === "Brughiera")?.open).toBe(false);
    });

    it("says a campaign whose folder is gone, and one whose file does not read, by its folder's name and why", async () => {
        const gone = join(makeTempFolder(), "gone");
        const broken = await campaignIn(join(makeTempFolder(), "broken"), "Rotta");
        writeFileSync(join(broken, "campaign.yaml"), "name: [unclosed\n");
        rememberCampaign(home, gone, new Date("2026-11-20T10:00:00Z"));
        rememberCampaign(home, broken);

        const listed = await listCampaigns({ home, userHome, answers: () => Promise.resolve(false) });

        expect(listed[0]).toMatchObject({ root: gone, name: "gone", missing: true, open: false });
        expect(listed[1]).toMatchObject({ root: broken, name: "broken", missing: false });
        expect(listed[1]?.problem).toEqual(expect.any(String));
    });

    it("forgets a campaign from the list alone, even one the folder of new campaigns lists, and lists it again once remembered", async () => {
        const inFolder = await campaignIn(join(campaignsFolder(userHome), "Brughiera"), "Brughiera");
        forgetCampaign(home, inFolder);

        expect(await listCampaigns({ home, userHome, answers: () => Promise.resolve(false) })).toEqual([]);
        expect(existsSync(join(inFolder, "campaign.yaml"))).toBe(true);

        rememberCampaign(home, inFolder);
        expect((await listCampaigns({ home, userHome, answers: () => Promise.resolve(false) })).map((one) => one.name)).toEqual(["Brughiera"]);
    });
});

describe("a campaign opened from the launcher", () => {
    it("gives the link of its table where one of this engine answers, and starts none", async () => {
        const root = await campaignIn(makeTempFolder(), "Rocca");
        writePlace(home, placeOf(root));
        const tables = fakeTables({ token: { version, seated: false } });

        expect(await openCampaign(root, tables)).toEqual({ url: placeOf(root).url });
        expect(tables.starts).toEqual([]);
    });

    it("starts its table where none answers, a stale place too, and waits for it to serve", async () => {
        const root = await campaignIn(makeTempFolder(), "Rocca");
        writePlace(home, placeOf(root, version, "stale"));
        const tables = fakeTables({ fresh: { version, seated: false } }, (started) => placeOf(started, version, "fresh"));

        expect(await openCampaign(root, tables)).toEqual({ url: placeOf(root).url });
        expect(tables.starts).toEqual([root]);
    });

    it("refuses where its table runs another engine, saying which and how to end it, and never ends it", async () => {
        const root = await campaignIn(makeTempFolder(), "Rocca");
        writePlace(home, placeOf(root, "0.9.0"));
        const tables = fakeTables({ token: { version: "0.9.0", seated: true } });
        const opened = await openCampaign(root, tables);

        expect(opened).toEqual({ error: expect.stringContaining("runs RPG Engine 0.9.0, not 1.2.3"), code: "table-other-engine", values: { root, version: "0.9.0", ours: "1.2.3", pid: "4242" } });
        expect("error" in opened && opened.error).toContain("4242");
        expect(tables.starts).toEqual([]);
    });

    it("refuses once its table has not started within fifteen seconds, and where its folder holds no campaign", async () => {
        const root = await campaignIn(makeTempFolder(), "Rocca");
        const tables = fakeTables({});

        expect(await openCampaign(root, tables)).toEqual({ error: expect.stringContaining("did not start within 15 seconds"), code: "table-not-started", values: { root, seconds: "15" } });
        expect(tables.starts).toEqual([root]);
        expect(tables.clock.now).toBeGreaterThanOrEqual(15_000);
        const empty = makeTempFolder();
        expect(await openCampaign(empty, tables)).toEqual({ error: expect.stringContaining("holds no campaign"), code: "campaign-gone", values: { root: empty } });
    });
});

describe("a campaign made from the launcher", () => {
    const driver = (host: string): MasterDriver | undefined =>
        host === "claudeCode"
            ? {
                open: () => {
                    throw new Error("no chat in a test");
                },
                missing: () => undefined,
                program: () => undefined,
                environment: (given) => given,
                models: () => Promise.resolve([]),
                model: "sonnet",
                efforts: ["low", "high"],
            }
            : undefined;

    function where(tables: TableStarter): Parameters<typeof makeCampaign>[1]
    {
        return { userHome, context: testContext(userHome), now: () => new Date("2026-11-25T08:00:00Z"), driver, tables };
    }

    const opening = (): TableStarter & { starts: string[]; } => fakeTables({ made: { version, seated: false } }, (root) => placeOf(root, version, "made"));

    it("goes in a folder named after it in the folder of new campaigns, as rpg init makes it for a player; it is remembered and opened", async () => {
        const made = await makeCampaign({ name: "La Rocca: atto I?", language: "it", system: "fake" }, where(opening()));
        const root = join(campaignsFolder(userHome), "La Rocca atto I");

        expect(made).toEqual({ url: placeOf(root).url, root });
        expect(readFileSync(join(root, "campaign.yaml"), "utf8")).toContain('name: "La Rocca: atto I?"');
        expect(readFileSync(join(root, "state.yaml"), "utf8")).toContain("mode: setup");
        expect((await listCampaigns({ home, userHome, answers: () => Promise.resolve(true) }))[0]).toMatchObject({ root, opened: "2026-11-25T08:00:00.000Z" });
    });

    it("never goes in a folder that holds files already: -2, -3 after the name", async () => {
        mkdirSync(join(campaignsFolder(userHome), "Rocca"), { recursive: true });
        writeFileSync(join(campaignsFolder(userHome), "Rocca", "notes.txt"), "mine");
        writeFileSync(join(campaignsFolder(userHome), "Rocca-2"), "a file");
        const made = await makeCampaign({ name: "Rocca", language: "it", system: "fake" }, where(opening()));

        expect(made).toMatchObject({ root: join(campaignsFolder(userHome), "Rocca-3") });
        expect(folderName("con")).toBe("Campaign");
        expect(folderName(" ...")).toBe("Campaign");
    });

    it("is made for writing an adventure when the page asks for it, and for a game where it says nothing (D-627)", async () => {
        const written = await makeCampaign({ name: "Rocca", language: "it", system: "fake", kind: "writing" }, where(opening()));
        const played = await makeCampaign({ name: "Guado", language: "it", system: "fake" }, where(opening()));
        const writingRoot = "root" in written ? written.root ?? "" : "";
        const gameRoot = "root" in played ? played.root ?? "" : "";

        expect(readFileSync(join(writingRoot, "campaign.yaml"), "utf8")).toContain("kind: writing");
        expect(withFiles(new FileStore(), () => [campaignKind(writingRoot), campaignKind(gameRoot)])).toEqual(["writing", "game"]);
    });

    it("says in the list a campaign made for writing, and nothing for a game (D-627)", async () => {
        const written = await makeCampaign({ name: "Rocca", language: "it", system: "fake", kind: "writing" }, where(opening()));
        const writingRoot = "root" in written ? written.root ?? "" : "";
        rememberCampaign(home, writingRoot);
        await makeCampaign({ name: "Guado", language: "it", system: "fake" }, where(opening()));

        const listed = await listCampaigns({ home, userHome, answers: () => Promise.resolve(false) });
        expect(listed.map((one) => [one.name, one.kind])).toEqual(expect.arrayContaining([["Rocca", "writing"], ["Guado", undefined]]));
    });

    it("is made as the player makes it, as the page's own writes run their commands", async () => {
        const made = await makeCampaign({ name: "Rocca", language: "it", system: "fake" }, where(opening()));
        const root = "root" in made ? made.root ?? "" : "";

        expect(withFiles(new FileStore(), () => readLog(root)).find((entry) => entry.type === "campaign-created")).toMatchObject({ by: "player" });
    });

    it("goes in the folder given when it is empty or not there yet; a folder with files is refused, and nothing is made", async () => {
        const given = join(makeTempFolder(), "here");
        expect(await makeCampaign({ name: "Rocca", folder: given, language: "it", system: "fake" }, where(opening()))).toMatchObject({ root: given });

        const full = makeTempFolder();
        writeFileSync(join(full, "notes.txt"), "mine");
        expect(await makeCampaign({ name: "Rocca", folder: full, language: "it", system: "fake" }, where(opening()))).toEqual({
            error: expect.stringContaining("already holds files"),
            code: "folder-not-empty",
            values: { folder: full },
        });
        expect(existsSync(join(full, "campaign.yaml"))).toBe(false);
    });

    it("writes the first chat's host, model and effort for its page to propose, after the checks the table makes; refuses others before making anything", async () => {
        const made = await makeCampaign({ name: "Rocca", language: "it", system: "fake", host: "claudeCode", effort: "high" }, where(opening()));
        const root = "root" in made ? made.root ?? "" : "";

        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", effort: "high" });
        const wish = { name: "Altra", language: "it", system: "fake" };
        expect(await makeCampaign({ ...wish, host: "claudeCode", effort: "max" }, where(opening()))).toEqual({
            error: expect.stringContaining("knows no effort max"),
            code: "effort-unknown",
            values: { host: "Claude Code", effort: "max", efforts: expect.any(String) },
        });
        // The host by its name for the player where the engine knows it, else as the page wrote it.
        expect(await makeCampaign({ ...wish, host: "codex" }, where(opening()))).toEqual({ error: expect.stringContaining("cannot open in codex yet"), code: "host-not-yet-new", values: { host: "Codex" } });
        expect(await makeCampaign({ ...wish, host: "nobody" }, where(opening()))).toEqual({ error: expect.stringContaining("cannot open in nobody yet"), code: "host-not-yet-new", values: { host: "nobody" } });
        expect(await makeCampaign({ ...wish, host: "claudeCode", model: "two words" }, where(opening()))).toEqual({
            error: expect.stringContaining("no name of a model"),
            code: "model-no-name",
            values: { model: "two words", host: "Claude Code" },
        });
        // A code with no values.
        expect(await makeCampaign({ ...wish, model: "sonnet" }, where(opening()))).toEqual({ error: "Choose the host first, then its model and effort.", code: "host-first" });
        // What the command that makes a campaign refuses, in its own words.
        expect(await makeCampaign({ ...wish, system: "nowhere" }, where(opening()))).toMatchObject({ error: expect.stringContaining("is not an installed system") });
        expect(existsSync(join(campaignsFolder(userHome), "Altra", "campaign.yaml"))).toBe(false);
    });

    it("takes an effort of the model chosen as its host listed it, refuses one it does not take naming its own, and takes a model the host did not list", async () => {
        const models = (host: string): MasterModel[] => (host === "claudeCode" ? [{ id: "haiku", name: "Haiku 4.5", efforts: [] }, { id: "opus", name: "Opus 5.5", efforts: ["low", "max"] }] : []);
        const listed = (tables: TableStarter): Parameters<typeof makeCampaign>[1] => ({ ...where(tables), models });
        const wish = { name: "Rocca", language: "it", system: "fake", host: "claudeCode" };

        expect(await makeCampaign({ ...wish, model: "opus", effort: "high" }, listed(opening()))).toEqual({
            error: "Opus 5.5 takes no effort high in Claude Code: choose one of low, max.",
            code: "effort-not-of-model",
            values: { model: "Opus 5.5", effort: "high", host: "Claude Code", efforts: "low, max" },
        });
        expect(await makeCampaign({ ...wish, model: "haiku", effort: "low" }, listed(opening()))).toEqual({
            error: "Haiku 4.5 takes no effort in Claude Code: leave the effort to the host.",
            code: "effort-none",
            values: { model: "Haiku 4.5", host: "Claude Code" },
        });
        const made = await makeCampaign({ ...wish, model: "opus", effort: "max" }, listed(opening()));
        const root = "root" in made ? made.root ?? "" : "";
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "opus", effort: "max" });
        const typed = await makeCampaign({ ...wish, name: "Altra", model: "claude-opus-6", effort: "high" }, listed(opening()));
        expect(readLastChat(home, "root" in typed ? typed.root ?? "" : "")).toMatchObject({ model: "claude-opus-6", effort: "high" });
    });
});

/** The options of a launcher in the test's folders, with fake tables, hosts and folder window. */
function launcherOptions(options: Partial<LauncherOptions> = {}): LauncherOptions
{
    const tables = fakeTables({ made: { version, seated: false } }, (root) => placeOf(root, version, "made"));
    const hosts: HostOffered[] = [
        { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: ["low", "medium", "high"], models: [{ id: "opus", name: "Opus 5.5", efforts: ["low", "high"] }] },
        { id: "codex", name: "Codex", ready: false, found: false, model: "", efforts: [], models: [] },
    ];
    return {
        home,
        userHome,
        platform: "linux",
        version,
        context: testContext(userHome),
        ports: [0],
        lookAgainFor: 0,
        page: pageFolder,
        tables,
        answers: (place) => Promise.resolve(place.token === "made"),
        pick: () => Promise.resolve(join(userHome, "Chosen")),
        hosts: () => hosts,
        // Never the VS Code of the test's computer: its PATH, read as the platform given, may name a network folder that holds every list for seconds.
        vsCode: () => false,
        openWindow: () => Promise.resolve(false),
        ...options,
    };
}

async function startLauncher(options: Partial<LauncherOptions> = {}): Promise<Launcher>
{
    const opened = await openLauncher(launcherOptions(options));

    if (!("url" in opened)) {
        throw new Error(`The launcher did not start: ${JSON.stringify(opened)}`);
    }

    launchers.push(opened);
    return opened;
}

/** A request to a server as its page sends it, with the page's origin on a POST unless the headers say otherwise: its status and JSON or text. */
function call(url: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: unknown; text: string; type: string; }>
{
    const address = new URL(path, url);
    const sent = body === undefined ? undefined : JSON.stringify(body);
    const own = method === "POST" ? { origin: address.origin } : {};
    return new Promise((done, fail) => {
        request(address, { method, headers: { ...own, ...headers } }, (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => (text += chunk));
            response.on("end", () => {
                let parsed: unknown;

                try {
                    parsed = JSON.parse(text);
                } catch {
                    parsed = undefined;
                }

                done({ status: response.statusCode ?? 0, body: parsed, text, type: String(response.headers["content-type"] ?? "") });
            });
        }).on("error", fail).end(sent);
    });
}

describe("the launcher's server", () => {
    it("offers our game systems this computer lacks, and installs the one chosen as it makes the campaign (D-513 (1))", async () => {
        const modules = join(makeTempFolder(), "node_modules");
        const npmFolder = join(makeTempFolder(), "system-5e");
        mkdirSync(modules, { recursive: true });
        mkdirSync(npmFolder, { recursive: true });
        writeFileSync(join(npmFolder, "package.json"), JSON.stringify({ name: "@rpgengine/system-5e", version: "1.0.0", "rpg-engine": { kind: "system", api: 5 } }));
        writeFileSync(join(npmFolder, "system.yaml"), "title: a fifth edition\nlanguage: en\n");
        const asked: string[] = [];
        const packages: PackageManager = {
            describe: () => Promise.resolve({ name: "@rpgengine/system-5e", version: "1.0.0", kind: "system", api: 5 }),
            install: (spec) => {
                asked.push(spec);
                cpSync(npmFolder, join(modules, "@rpgengine", "system-5e"), { recursive: true });
                return Promise.resolve(undefined);
            },
            uninstall: () => Promise.resolve(undefined),
            search: () => Promise.resolve([]),
        };
        const base = testContext(userHome);
        const launcher = await startLauncher({ context: { ...base, systemFolders: [...base.systemFolders, modules], extensionFolders: [modules], packages } });

        expect((await call(launcher.url, "GET", "/api/launcher")).body).toMatchObject({ systems: expect.arrayContaining([{ name: "5e", title: expect.any(String), install: true }]) });
        expect(await call(launcher.url, "POST", "/api/launcher", { create: { name: "Rupe", language: "en", system: "5e" } })).toMatchObject({ status: 200 });
        expect(asked).toEqual(["@rpgengine/system-5e@1.0.0"]);
        expect(readFileSync(join(campaignsFolder(userHome), "Rupe", "campaign.yaml"), "utf8")).toContain("system: 5e");
        // Installed now, it is one of those on this computer.
        expect((await call(launcher.url, "GET", "/api/launcher")).body).toMatchObject({ systems: expect.arrayContaining([{ name: "5e", title: "a fifth edition", levelless: true }]) });
    });

    it("gives the page the campaigns, the hosts, the systems and the languages, behind the dashboard's gate", async () => {
        const kept = await campaignIn(join(campaignsFolder(userHome), "Rocca"), "Rocca");
        const launcher = await startLauncher();
        const read = await call(launcher.url, "GET", "/api/launcher");

        expect(read.status).toBe(200);
        expect(read.body).toMatchObject({
            launcher: true,
            version,
            folder: campaignsFolder(userHome),
            campaigns: [{ root: kept, name: "Rocca", system: "fake", language: "it", open: false, missing: false }],
            hosts: [
                { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: ["low", "medium", "high"], models: [{ id: "opus", name: "Opus 5.5", efforts: ["low", "high"] }] },
                { id: "codex", name: "Codex", ready: false, found: false, model: "", efforts: [], models: [] },
            ],
            systems: expect.arrayContaining([{ name: "fake", title: expect.any(String) }, { name: "free", title: expect.any(String), levelless: true }]),
            languages: expect.arrayContaining(["en", "it", "ja", "ar"]),
        });
        expect((read.body as { languages: string[]; }).languages[0]).toBe("en");
        expect((await call(launcher.url, "GET", "/api/launcher", undefined, { host: "evil.example" })).status).toBe(403);
        expect((await call(launcher.url, "GET", "/api/launcher", undefined, { "sec-fetch-site": "cross-site" })).status).toBe(403);
        expect((await call(launcher.url, "POST", "/api/launcher", { pick: true }, { origin: "http://evil.example" })).status).toBe(403);
        expect((await call(launcher.url, "POST", "/api/launcher", { pick: true }, { origin: "" })).status).toBe(403);
        expect((await call(launcher.url, "PUT", "/api/launcher")).status).toBe(405);
    });

    it("gives each campaign its system's default theme's dice colours and its player character, with their portrait at an address of its own, the only picture it serves", async () => {
        const kept = await campaignIn(join(campaignsFolder(userHome), "Rocca"), "Rocca");
        const bare = await campaignIn(join(campaignsFolder(userHome), "Abbazia"), "Abbazia");
        // The fake system names Ledger as its default theme, installed on this computer from that repository (D-639).
        const systems = makeTempFolder();
        const fake = join(systems, "fake");
        cpSync(join(import.meta.dirname, "systems", "fake"), fake, { recursive: true });
        writeFileSync(join(fake, "system.yaml"), readFileSync(join(fake, "system.yaml"), "utf8").replace("language: en\n", "language: en\ntheme: https://github.com/ada/ledger\n"));
        const ledger = join(import.meta.dirname, "themes", "ledger");
        const zip = zipSync(Object.fromEntries(["theme.yaml", "icons/party.svg", "images/corner.svg", "images/ruled.svg"].map((path) => [`ledger-main/${path}`, readFileSync(join(ledger, path))])));
        const unpacked = join(makeTempFolder(), "unpacked");
        const theme = await runCommandLine(["package", "install", "https://github.com/ada/ledger"], { ...testContext(kept), unpacked, download: () => Promise.resolve(zip) });
        expect(theme.exitCode, theme.output).toBe(0);
        const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b2b1d60000000049454e44ae426082", "hex");
        mkdirSync(join(kept, "images"), { recursive: true });
        writeFileSync(join(kept, "images", "ettore.png"), png);
        writeFileSync(join(kept, "world", "characters", "Ettore.md"), '---\nrole: pc\nimage: "[[ettore.png]]"\n---\n\n# Ettore\n');
        writeFileSync(join(bare, "world", "characters", "Mira.md"), "---\nrole: pc\n---\n\n# Mira\n");
        // An adventure being written: its player character is the author's, for whoever will play it, and no one plays it yet.
        const written = await campaignIn(join(campaignsFolder(userHome), "Bottega"), "Bottega");
        writeFileSync(join(written, "campaign.yaml"), `${readFileSync(join(written, "campaign.yaml"), "utf8")}kind: writing\n`);
        writeFileSync(join(written, "world", "characters", "Tu.md"), "---\nrole: pc\n---\n\n# Tu\n");
        const base = testContext(userHome);
        const launcher = await startLauncher({ context: { ...base, systemFolders: [systems, ...base.systemFolders], unpacked } });
        const read = await call(launcher.url, "GET", "/api/launcher");
        const campaigns = (read.body as { campaigns: { name: string; colours?: unknown; character?: { name: string; portrait?: string; }; }[]; }).campaigns;
        const rocca = campaigns.find((one) => one.name === "Rocca");

        expect(rocca).toMatchObject({
            colours: { light: { body: "#2d5a3a", ink: "#ffffff" }, dark: { body: "#9fd3a8", ink: "#0f1410" } },
            character: { name: "Ettore", portrait: expect.stringMatching(/^\/portraits\/[0-9a-f]{24}\?v=\d+$/) },
        });
        expect(campaigns.find((one) => one.name === "Abbazia")?.character).toEqual({ name: "Mira" });
        expect(campaigns.find((one) => one.name === "Bottega")).toMatchObject({ kind: "writing" });
        expect(campaigns.find((one) => one.name === "Bottega")?.character).toBeUndefined();
        const portrait = await call(launcher.url, "GET", rocca?.character?.portrait ?? "");
        expect(portrait).toMatchObject({ status: 200, type: "image/png" });
        expect((await call(launcher.url, "GET", "/portraits/000000000000000000000000")).status).toBe(404);
        expect((await call(launcher.url, "GET", "/portraits/..%2Fcampaign.yaml")).status).toBe(404);
        expect((await call(launcher.url, "GET", "/images/ettore.png")).status).toBe(404);
    });

    it("serves its page, its entry and the page's files, with the dashboard's policy", async () => {
        const launcher = await startLauncher();
        const page = await call(launcher.url, "GET", "/");

        expect(page.status).toBe(200);
        expect(page.text).toContain('<script type="module" src="/launcher/main.js"></script>');
        expect((await call(launcher.url, "GET", "/assets/favicon.svg")).type).toBe("image/svg+xml");
        expect((await call(launcher.url, "GET", "/vendor/preact.js")).status).toBe(200);
        expect((await call(launcher.url, "GET", "/api/view")).status).toBe(404);
        expect((await call(launcher.url, "GET", "/images/map.png")).status).toBe(404);
    });

    it("opens a campaign, makes one, adds and forgets one, and says to the pages listening that the list changed", async () => {
        const kept = await campaignIn(join(makeTempFolder(), "Rocca"), "Rocca");
        const launcher = await startLauncher();
        const heard = listenTo(launcher.url);
        await vi.waitFor(() => expect(heard.opened()).toBe(true));

        expect(await call(launcher.url, "POST", "/api/launcher", { open: { root: kept } })).toMatchObject({ status: 200, body: { url: placeOf(kept).url } });
        expect(await call(launcher.url, "POST", "/api/launcher", { open: { root: makeTempFolder() } })).toMatchObject({ status: 409, body: { error: expect.stringContaining("holds no campaign") } });
        const made = await call(launcher.url, "POST", "/api/launcher", { create: { name: "Brughiera", language: "it", system: "fake" } });
        const root = join(campaignsFolder(userHome), "Brughiera");
        expect(made).toMatchObject({ status: 200, body: { url: placeOf(root).url, root } });
        expect(await call(launcher.url, "POST", "/api/launcher", { create: { name: "Altra", language: "it", system: "nowhere" } })).toMatchObject({ status: 409, body: { error: expect.any(String) } });

        const other = await campaignIn(join(makeTempFolder(), "Torre"), "Torre");
        const added = await call(launcher.url, "POST", "/api/launcher", { add: { root: other } });
        expect(added.status).toBe(200);
        expect((added.body as { campaigns: { name: string; }[]; }).campaigns.map((one) => one.name)).toEqual(["Brughiera", "Rocca", "Torre"]);
        expect(await call(launcher.url, "POST", "/api/launcher", { add: { root: makeTempFolder() } })).toMatchObject({ status: 409, body: { error: expect.stringContaining("is no campaign") } });

        const forgotten = await call(launcher.url, "POST", "/api/launcher", { forget: { root: other } });
        expect((forgotten.body as { campaigns: { name: string; }[]; }).campaigns.map((one) => one.name)).toEqual(["Brughiera", "Rocca"]);
        expect(existsSync(join(other, "campaign.yaml"))).toBe(true);
        // The open, the campaign made, its page opened, the one added and the one forgotten.
        await vi.waitFor(() => expect(heard.count()).toBe(5));
        heard.close();
    });

    it("opens a listed campaign's folder in the file manager or in VS Code, which the page offers where it is there; never a folder off the list", async () => {
        const kept = await campaignIn(join(makeTempFolder(), "Rocca"), "Rocca");
        const shown: string[] = [];
        let starts = true;
        const launcher = await startLauncher({ openFolder: (folder, app) => Promise.resolve(shown.push(`${app} ${folder}`) > 0 && starts), vsCode: () => true });
        expect(await call(launcher.url, "POST", "/api/launcher", { add: { root: kept } })).toMatchObject({ status: 200 });
        expect(await call(launcher.url, "GET", "/api/launcher")).toMatchObject({ body: { vsCode: true } });

        expect(await call(launcher.url, "POST", "/api/launcher", { show: { root: kept, app: "files" } })).toMatchObject({ status: 200, body: {} });
        expect(await call(launcher.url, "POST", "/api/launcher", { show: { root: kept, app: "code" } })).toMatchObject({ status: 200 });
        starts = false;
        expect(await call(launcher.url, "POST", "/api/launcher", { show: { root: kept, app: "code" } })).toMatchObject({ status: 409, body: { code: "code-not-started", values: { root: kept } } });
        expect(shown).toEqual([`files ${kept}`, `code ${kept}`, `code ${kept}`]);

        // A folder off the list, and a file of a listed campaign, open nothing: the file manager would run a program it was given.
        const off = makeTempFolder();
        expect(await call(launcher.url, "POST", "/api/launcher", { show: { root: off, app: "files" } })).toMatchObject({ status: 409, body: { code: "not-listed-folder" } });
        expect(await call(launcher.url, "POST", "/api/launcher", { show: { root: kept, app: "browser" } })).toMatchObject({ status: 400 });
        expect(shown).toHaveLength(3);
    });

    it("opens a campaign's page in a window of its own once its table answers, one for two quick asks; where it opens none, the page goes there itself", async () => {
        const kept = await campaignIn(join(makeTempFolder(), "Rocca"), "Rocca");
        const windows: string[] = [];
        let opens = true;

        const opening = (url: string, kind: string): Promise<boolean> => {
            windows.push(`${kind} ${url}`);
            return new Promise((done) => setTimeout(() => done(opens), 50));
        };

        // Each campaign's table at an address of its own.
        const ports: Record<string, number> = { Rocca: 6501, Brughiera: 6502, Torre: 6503 };
        const tableOf = (root: string): TablePlace => ({ ...placeOf(root, version, "made"), url: `http://127.0.0.1:${ports[basename(root)] ?? 6500}` });
        const tables = fakeTables({ made: { version, seated: false } }, tableOf);
        const launcher = await startLauncher({ openWindow: opening, tables });

        const twice = await Promise.all([1, 2].map(() => call(launcher.url, "POST", "/api/launcher", { open: { root: kept } })));
        expect(twice.map((one) => one.body)).toEqual([{ url: tableOf(kept).url, window: true }, { url: tableOf(kept).url, window: true }]);
        expect(windows).toEqual([`campaign ${tableOf(kept).url}`]);

        const root = join(campaignsFolder(userHome), "Brughiera");
        const made = await call(launcher.url, "POST", "/api/launcher", { create: { name: "Brughiera", language: "it", system: "fake" } });
        expect(made.body).toEqual({ url: tableOf(root).url, root, window: true });
        expect(windows.at(-1)).toBe(`campaign ${tableOf(root).url}`);

        // No window could be opened, as with no Chromium: nothing opened, and the page goes there itself.
        opens = false;
        const other = await campaignIn(join(makeTempFolder(), "Torre"), "Torre");
        expect((await call(launcher.url, "POST", "/api/launcher", { open: { root: other } })).body).toEqual({ url: tableOf(other).url, window: false });
        // A refusal opens nothing.
        expect(await call(launcher.url, "POST", "/api/launcher", { open: { root: makeTempFolder() } })).toMatchObject({ status: 409 });
        expect(windows).toHaveLength(3);
    });

    it("gives the folder the player chose, a cancel, or why there is no window", async () => {
        const answers = [
            join(userHome, "Chosen"),
            undefined,
            { refused: "no window here" },
            { refused: "The window could not open: Add-Type failed.", code: "folder-window-failed", values: { why: "Add-Type failed" } },
        ];
        const launcher = await startLauncher({ pick: () => Promise.resolve(answers.shift()) });

        expect(await call(launcher.url, "POST", "/api/launcher", { pick: true })).toMatchObject({ status: 200, body: { folder: join(userHome, "Chosen") } });
        expect(await call(launcher.url, "POST", "/api/launcher", { pick: true })).toMatchObject({ status: 200, body: { cancelled: true } });
        // Why there is no window: the words alone where whoever shows it knows no code, else its code and values with them.
        expect((await call(launcher.url, "POST", "/api/launcher", { pick: true })).body).toEqual({ error: "no window here" });
        expect(await call(launcher.url, "POST", "/api/launcher", { pick: true })).toMatchObject({
            status: 409,
            body: { error: "The window could not open: Add-Type failed.", code: "folder-window-failed", values: { why: "Add-Type failed" } },
        });
    });

    it("gives the folder window the page's title and the folder it opens in, a whole path; refuses a title it cannot show and a path that is not whole", async () => {
        const asked: unknown[] = [];
        const launcher = await startLauncher({
            pick: (wish) => {
                asked.push(wish);
                return Promise.resolve(undefined);
            },
        });
        const start = join(userHome, "RPG Engine");

        expect(await call(launcher.url, "POST", "/api/launcher", { pick: { title: "Apri una cartella", start } })).toMatchObject({ status: 200, body: { cancelled: true } });
        expect(await call(launcher.url, "POST", "/api/launcher", { pick: {} })).toMatchObject({ status: 200 });
        expect(await call(launcher.url, "POST", "/api/launcher", { pick: true })).toMatchObject({ status: 200 });
        expect(asked).toEqual([{ title: "Apri una cartella", start }, {}, {}]);

        for (const bad of [{ title: "" }, { title: "x".repeat(121) }, { title: "Two\nlines" }, { start: "RPG Engine" }, { title: "Ok", other: 1 }, false]) {
            expect(await call(launcher.url, "POST", "/api/launcher", { pick: bad })).toMatchObject({ status: 400 });
        }

        expect(asked).toHaveLength(3);
        expect((await call(launcher.url, "POST", "/api/launcher", { pick: { title: "Two\nlines" } })).body).toEqual({ error: expect.stringContaining("on one line") });
    });

    it("opens one folder window at a time: a second ask while it is open is refused, and one after it closed opens again", async () => {
        let close: (folder: string | undefined) => void = () => undefined;
        let opened = 0;
        const launcher = await startLauncher({
            pick: () => {
                opened++;
                return new Promise((done) => (close = done));
            },
        });

        const first = call(launcher.url, "POST", "/api/launcher", { pick: { title: "Apri una cartella" } });
        await vi.waitFor(() => expect(opened).toBe(1));

        expect(await call(launcher.url, "POST", "/api/launcher", { pick: true })).toMatchObject({ status: 409, body: { error: expect.stringContaining("open already") } });
        close(undefined);
        expect(await first).toMatchObject({ status: 200, body: { cancelled: true } });
        const again = call(launcher.url, "POST", "/api/launcher", { pick: true });
        await vi.waitFor(() => expect(opened).toBe(2));
        close(join(userHome, "Chosen"));
        expect(await again).toMatchObject({ status: 200, body: { folder: join(userHome, "Chosen") } });
    });

    it("refuses a body of another shape in one sentence naming the shapes", async () => {
        const launcher = await startLauncher();
        const bad = [{}, { pick: true, open: { root: userHome } }, { create: { name: "Rocca", language: "it", system: "fake", extra: 1 } }, { open: { root: 7 } }];

        for (const body of bad) {
            expect(await call(launcher.url, "POST", "/api/launcher", body), JSON.stringify(body)).toMatchObject({ status: 400, body: { error: expect.stringContaining("Send one of") } });
        }
    });

    it("refuses a body of the right shape with what is wrong in it, and what to do", async () => {
        const launcher = await startLauncher();
        const bad: [unknown, string][] = [
            [{ open: { root: "relative/folder" } }, "Give the folder's whole path"],
            [{ open: { root: `${userHome}\0x` } }, "Give the folder's whole path"],
            [{ add: { root: `/${"a".repeat(1001)}` } }, "at most 1000 characters"],
            [{ create: { name: "  ", language: "it", system: "fake" } }, "a name of 1 to 80 characters"],
            [{ create: { name: "x".repeat(81), language: "it", system: "fake" } }, "a name of 1 to 80 characters"],
            [{ create: { name: "Rocca\tseconda", language: "it", system: "fake" } }, "without tabs or other control characters"],
            [{ create: { name: "Rocca", language: "italiano!", system: "fake" } }, "by its code"],
            [{ create: { name: "Rocca", language: "it", system: "fake", kind: "story" } }, "Choose what the campaign is for: game, to play it, or writing"],
        ];

        for (const [body, why] of bad) {
            expect(await call(launcher.url, "POST", "/api/launcher", body), JSON.stringify(body).slice(0, 60)).toMatchObject({ status: 400, body: { error: expect.stringContaining(why) } });
        }

        // A kind it knows goes to the campaign; an adventure to write, in the folder of new adventures, apart from the games.
        expect(await call(launcher.url, "POST", "/api/launcher", { create: { name: "Rocca", language: "it", system: "fake", kind: "writing" } })).toMatchObject({ status: 200 });
        expect(readFileSync(join(adventuresFolder(userHome), "Rocca", "campaign.yaml"), "utf8")).toContain("kind: writing");
        expect((await call(launcher.url, "GET", "/api/launcher")).body).toMatchObject({ campaigns: expect.arrayContaining([expect.objectContaining({ name: "Rocca", kind: "writing" })]) });
    });

    it("quits only with its place's token, its place taken away", async () => {
        const launcher = await startLauncher();

        expect((await call(launcher.url, "POST", "/api/launcher", { quit: { token: "wrong" } })).status).toBe(403);
        expect(readLauncher(home)?.token).toBe(launcher.place.token);
        expect((await call(launcher.url, "POST", "/api/launcher", { quit: { token: launcher.place.token } })).status).toBe(200);
        await launcher.ended;
        expect(readLauncher(home)).toBeUndefined();
    });

    it("ends by itself three seconds after its last page went, by its clock, and half a minute after it started where none came", async () => {
        let now = 0;
        const launcher = await startLauncher({ now: () => now, idleEvery: 20 });
        const heard = listenTo(launcher.url);
        await vi.waitFor(() => expect(heard.opened()).toBe(true));
        now = 11 * 60_000;
        await new Promise((done) => setTimeout(done, 100));
        expect(readLauncher(home)).toBeDefined();

        // The page goes: two seconds later it is still there, for a page loading again; three end it.
        heard.close();
        await new Promise((done) => setTimeout(done, 100));
        now += 2000;
        await new Promise((done) => setTimeout(done, 100));
        expect(readLauncher(home)).toBeDefined();
        now += 1000;
        await launcher.ended;

        // One whose page never came waits half a minute.
        now = 0;
        const alone = await startLauncher({ now: () => now, idleEvery: 20 });
        now = 29_000;
        await new Promise((done) => setTimeout(done, 100));
        expect(readLauncher(home)).toBeDefined();
        now = 30_000;
        await alone.ended;
    });

    it("gives the link of the launcher of this engine already there, and says one of another engine", async () => {
        const first = await startLauncher();

        expect(await openLauncher(launcherOptions())).toEqual({ running: first.url });
        expect(await openLauncher(launcherOptions({ version: "2.0.0" }))).toMatchObject({ other: { url: first.url, answered: version, token: first.place.token } });
    });

    it("takes away the place of a launcher that no longer answers, and starts", async () => {
        writeFileSync(join(home, "launcher.json"), JSON.stringify({ pid: 4242, version, url: "http://127.0.0.1:9", token: "gone" }));
        const launcher = await startLauncher();

        expect(readLauncher(home)?.token).toBe(launcher.place.token);
    });
});

describe("the AI apps from the launcher's page", () => {
    /** Hosts as the launcher offers them, Codex found once `found.codex` says so. */
    function appHosts(found: { codex: boolean; }): () => HostOffered[]
    {
        return () => [
            { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: [], models: [] },
            { id: "codex", name: "Codex", ready: true, found: found.codex, model: "", efforts: [], models: [] },
            { id: "openCode", name: "OpenCode", ready: true, found: true, model: "", efforts: [], models: [] },
        ];
    }

    it("gives each host's account at once, never waiting for a program's status, and a notice once it is known", async () => {
        const helpers = drivenHelpers({ claude: "ready", codex: "logged out" });
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: true }) });
        const heard = listenTo(launcher.url);
        await vi.waitFor(() => expect(heard.opened()).toBe(true));

        // The looks wait for the test: the page reads what is known now.
        const first = await call(launcher.url, "GET", "/api/launcher");
        expect((first.body as { hosts: unknown[]; }).hosts).toEqual([
            expect.objectContaining({ id: "claudeCode", found: true, account: "unknown", signIn: "page", install: { page: "https://code.claude.com/docs/en/setup", engine: true } }),
            expect.objectContaining({ id: "codex", account: "unknown", signIn: "page", install: { page: "https://learn.chatgpt.com/docs/codex/cli", engine: true } }),
            { id: "openCode", name: "OpenCode", ready: true, found: true, model: "", efforts: [], models: [], account: "unknown", install: { page: "https://opencode.ai/download", engine: true } },
        ]);

        helpers.answerLooks();
        await vi.waitFor(() => expect(heard.count()).toBe(2));
        const known = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { account: string; }[]; };
        expect(known.hosts.map((host) => host.account)).toEqual(["in", "out", "unknown"]);
        heard.close();
    });

    it("starts a sign-in once, tells the pages while it waits and once it is done, and cancels one", async () => {
        const helpers = drivenHelpers({ claude: "logged out", codex: "logged out" }, true);
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: true }) });
        const heard = listenTo(launcher.url);
        await vi.waitFor(() => expect(heard.opened()).toBe(true));
        await call(launcher.url, "GET", "/api/launcher");
        await vi.waitFor(() => expect(heard.count()).toBe(2));

        const started = await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "codex" } });
        expect(started.status).toBe(200);
        expect((started.body as { hosts: unknown[]; }).hosts).toContainEqual(expect.objectContaining({ id: "codex", account: "out", signingIn: true }));
        expect((await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "codex" } })).status).toBe(200);
        expect(helpers.asked.filter((one) => one.startsWith("login"))).toEqual(["login codex"]);
        // The sign-in's own link, for a browser that did not open, comes with its first answer: a notice of its own.
        await vi.waitFor(() => expect(heard.count()).toBe(4));
        expect((await call(launcher.url, "GET", "/api/launcher")).body).toMatchObject({ hosts: expect.arrayContaining([expect.objectContaining({ id: "codex", signInLink: "https://auth.example/codex" })]) as unknown });

        helpers.states.codex = "ready";
        helpers.endLogin("codex", { state: "done" });
        await vi.waitFor(() => expect(heard.count()).toBe(6));
        const done = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; account: string; signingIn?: true; }[]; };
        expect(done.hosts.find((host) => host.id === "codex")).toMatchObject({ account: "in" });
        expect(done.hosts.find((host) => host.id === "codex")?.signingIn).toBeUndefined();
        expect(done.hosts.find((host) => host.id === "codex")).not.toHaveProperty("signInLink");

        await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "claudeCode" } });
        const cancelled = await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "claudeCode", cancel: true } });
        expect(cancelled.status).toBe(200);
        expect(helpers.asked).toContain("cancel claude");
        expect((cancelled.body as { hosts: { id: string; signingIn?: true; }[]; }).hosts.find((host) => host.id === "claudeCode")?.signingIn).toBeUndefined();
        heard.close();
    });

    it("says why a sign-in failed", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: false }) });
        await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "claudeCode" } });
        helpers.endLogin("claude", { state: "failed", why: "it said: address already in use" });

        await vi.waitFor(async () => {
            const read = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; signInWhy?: string; }[]; };
            expect(read.hosts.find((host) => host.id === "claudeCode")?.signInWhy).toBe("it said: address already in use");
        });
    });

    it("installs a host the computer lacks, once, and offers it found once it is there; says why one failed", async () => {
        const found = { codex: false };
        const helpers = drivenHelpers({}, true);
        const launcher = await startLauncher({ helpers, hosts: appHosts(found) });

        const started = await call(launcher.url, "POST", "/api/launcher", { install: { host: "codex" } });
        expect((started.body as { hosts: unknown[]; }).hosts).toContainEqual(expect.objectContaining({ id: "codex", found: false, installing: true }));
        await call(launcher.url, "POST", "/api/launcher", { install: { host: "codex" } });
        expect(helpers.asked.filter((one) => one.startsWith("install"))).toEqual(["install codex"]);

        found.codex = true;
        helpers.states.codex = "logged out";
        helpers.endInstall("codex", undefined);
        await vi.waitFor(async () => {
            const read = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; }[]; };
            expect(read.hosts.find((host) => host.id === "codex")).toMatchObject({ found: true, account: "out" });
        });
        expect(await call(launcher.url, "POST", "/api/launcher", { install: { host: "codex" } })).toMatchObject({
            status: 409,
            body: { error: "Codex is on this computer already: choose it for a campaign, and play." },
        });

        found.codex = false;
        await call(launcher.url, "POST", "/api/launcher", { install: { host: "codex" } });
        helpers.endInstall("codex", "npm said: EACCES");
        await vi.waitFor(async () => {
            const read = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; installWhy?: string; }[]; };
            expect(read.hosts.find((host) => host.id === "codex")?.installWhy).toBe("npm said: EACCES");
        });
    });

    it("refuses in words a host that signs in or installs from its own app, a host it does not know, and a launcher given no programs", async () => {
        const helpers = drivenHelpers({}, true);
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: false }) });

        expect(await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "antigravity" } })).toMatchObject({
            status: 409,
            body: { error: expect.stringContaining("Antigravity signs in from its own app, not from here"), code: "signin-in-app-account", values: { host: "Antigravity", account: "Google" } },
        });
        expect(await call(launcher.url, "POST", "/api/launcher", { install: { host: "antigravity" } })).toMatchObject({
            status: 409,
            body: {
                error: "RPG Engine does not install Antigravity: install it from https://antigravity.google/download, then look again.",
                code: "install-from-page",
                values: { host: "Antigravity", page: "https://antigravity.google/download" },
            },
        });
        // A host that is on this computer already is never installed again.
        expect(await call(launcher.url, "POST", "/api/launcher", { install: { host: "claudeCode" } })).toMatchObject({
            status: 409,
            body: { error: "Claude Code is on this computer already: choose it for a campaign, and play.", code: "app-here", values: { host: "Claude Code" } },
        });
        expect(await call(launcher.url, "POST", "/api/launcher", { signIn: { host: "cursor" } })).toMatchObject({
            status: 400,
            body: { error: "Give a host the launcher knows: claudeCode, codex, antigravity, openCode." },
        });
        expect(helpers.asked.filter((one) => !/^(look|version)/.test(one))).toEqual([]);

        await launcher.end("a launcher given no programs comes next");
        const bare = await startLauncher({ hosts: appHosts({ codex: false }) });
        expect(await call(bare.url, "POST", "/api/launcher", { hosts: true })).toMatchObject({ status: 409, body: { error: expect.stringContaining("start it again with rpg launcher"), code: "no-access-launcher" } });
    });

    it("does not end while a program is being updated, though its last page went: its exit would leave it half replaced (T-663)", async () => {
        const program = join(makeTempFolder(), "program.cjs");
        writeFileSync(program, `if (process.argv[2] !== "--version") { setTimeout(() => {}, 400); } else { console.log("1.0.0"); }`);
        const launcher = await startLauncher({ idle: 1, idleEvery: 20 });
        let ended = false;
        void launcher.ended.then(() => (ended = true));
        const update = computerHelpers(makeTempFolder()).updateApp?.("antigravity", { command: process.execPath, args: [program] });
        await new Promise((done) => setTimeout(done, 300));
        expect(ended).toBe(false);
        await update;
        await vi.waitFor(() => expect(ended).toBe(true));
    });

    it("tells an open page that another window updates a program, and that it ended, with nothing asked of it (T-685)", async () => {
        const helpers = drivenHelpers({ codex: "ready" }, true);
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: true }), idleEvery: 20 });
        const codexNow = async (): Promise<unknown> => ((await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; }[]; }).hosts.find((host) => host.id === "codex");
        await codexNow();
        const heard = listenTo(launcher.url);
        await vi.waitFor(() => expect(heard.opened()).toBe(true));
        await new Promise((done) => setTimeout(done, 50));
        const before = heard.count();
        helpers.updatedElsewhere.add("codex");
        await vi.waitFor(() => expect(heard.count()).toBe(before + 1));
        expect(await codexNow()).toMatchObject({ updating: true });
        // The click of a page that has not read it yet starts no second one.
        expect((await call(launcher.url, "POST", "/api/launcher", { update: { host: "codex" } })).status).toBe(200);
        expect(helpers.asked).not.toContain("update codex");
        helpers.updatedElsewhere.clear();
        await vi.waitFor(() => expect(heard.count()).toBe(before + 2));
        expect(await codexNow()).not.toHaveProperty("updating");
        heard.close();
    });

    it("looks at every host again when the page asks, at most once a minute", async () => {
        const helpers = drivenHelpers({ claude: "logged out", codex: "logged out" }, true);
        let time = Date.now();
        const launcher = await startLauncher({ helpers, hosts: appHosts({ codex: true }), now: () => time });
        const looks = (): number => helpers.asked.filter((one) => one.startsWith("look")).length;
        await call(launcher.url, "GET", "/api/launcher");
        await vi.waitFor(() => expect(looks()).toBe(2));

        // As the page's window comes back to the front, again and again: nothing within the minute.
        helpers.states.claude = "ready";
        expect((await call(launcher.url, "POST", "/api/launcher", { hosts: true })).status).toBe(200);
        expect((await call(launcher.url, "POST", "/api/launcher", { hosts: true })).status).toBe(200);
        expect(looks()).toBe(2);

        time += 61_000;
        expect((await call(launcher.url, "POST", "/api/launcher", { hosts: true })).status).toBe(200);
        await vi.waitFor(async () => {
            const read = (await call(launcher.url, "GET", "/api/launcher")).body as { hosts: { id: string; account: string; }[]; };
            expect(read.hosts.find((host) => host.id === "claudeCode")?.account).toBe("in");
        });
        expect(helpers.asked.filter((one) => one === "look claude")).toHaveLength(2);
    });
});

/** A page that listens for the launcher's notices: how many came, whether it is listening, and its end. */
function listenTo(url: string): { count: () => number; closes: () => number; opened: () => boolean; close: () => void; }
{
    let count = 0;
    let closes = 0;
    let opened = false;
    const asked = request(new URL("/events", url), (response) => {
        opened = true;
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
            count += chunk.split("event: changed").length - 1;
            closes += chunk.split("event: close\n").length - 1;
        });
        response.on("error", () => undefined);
    });
    asked.on("error", () => undefined);
    asked.end();
    return { count: () => count, closes: () => closes, opened: () => opened, close: () => asked.destroy() };
}

describe("reaching the launcher", () => {
    it("brings its window open forward rather than another, or has its pages close as the next takes their place: one launcher window (T-477)", async () => {
        const launcher = await startLauncher();
        const brought: string[] = [];

        const bring = (answer: boolean) => (title: string): Promise<boolean> => {
            brought.push(title);
            return Promise.resolve(answer);
        };

        // No page open: nothing to bring, and the window opens as before.
        expect((await call(launcher.url, "GET", "/api/ping")).body).toMatchObject({ launcher: true, pages: 0 });
        expect(await launcherToFront(home, version, "win32", bring(true))).toBe(false);
        expect(brought).toEqual([]);

        const page = listenTo(launcher.url);
        await vi.waitFor(() => expect((call(launcher.url, "GET", "/api/ping")).then((ping) => ping.body)).resolves.toMatchObject({ pages: 1 }));

        // On Windows the window comes to the front, by the launcher's title, and its page stays.
        expect(await launcherToFront(home, version, "win32", bring(true))).toBe(true);
        expect(brought).toEqual(["RPG Engine"]);
        expect(page.closes()).toBe(0);

        // Where it does not come, or on another system, the page is asked to close, as the window opened next takes its place.
        expect(await launcherToFront(home, version, "win32", bring(false))).toBe(false);
        expect(await launcherToFront(home, version, "linux", bring(true))).toBe(false);
        await vi.waitFor(() => expect(page.closes()).toBe(2));
        expect(brought).toHaveLength(2);

        // A launcher of another engine is not this one's: reaching it asks it to quit, as before.
        expect(await launcherToFront(home, "0.0.1", "win32", bring(true))).toBe(false);
        expect(brought).toHaveLength(2);

        // Only who reads the launcher's place closes its pages.
        expect((await call(launcher.url, "POST", "/api/launcher", { close: { token: "wrong" } })).status).toBe(403);
        page.close();
    });

    it("asks one of another engine to quit, starts this engine's apart, and gives its link", async () => {
        const old = await startLauncher({ version: "0.9.0" });
        let started: Launcher | undefined;
        const reached = await reachLauncher(home, version, {
            start: () => void startLauncher().then((one) => (started = one)),
            wait: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
        });

        await old.ended;
        expect(reached).toEqual({ url: started?.url });
    });

    it("refuses once none answers within ten seconds", async () => {
        let now = 0;
        const starts: number[] = [];
        const reached = await reachLauncher(home, version, { start: () => void starts.push(now), now: () => now, wait: (milliseconds) => Promise.resolve(void (now += milliseconds)) });

        expect(reached).toEqual({ error: expect.stringContaining("did not start within ten seconds"), code: "launcher-not-started", values: { seconds: "10" } });
        expect(starts).toEqual([0]);
    });
});

describe("the way back from a campaign's page", () => {
    let folder: string;
    let session: SessionStore;
    let dashboard: Dashboard | undefined;

    beforeEach(async () => {
        folder = await campaignIn(makeTempFolder(), "Rocca");
        inPlay(folder);
        session = new SessionStore({ systemFolders: testContext(folder).systemFolders, watchFolder: () => ({ close: () => undefined }) });
    });

    afterEach(async () => {
        await dashboard?.close();
        session.close();
    });

    async function serve(launcher?: LauncherWay, own: Partial<Context> = { home }): Promise<string>
    {
        dashboard = await startDashboard({ ...testContext(folder), files: session, ...own }, session, { ports: [0], ...(launcher === undefined ? {} : { launcher }) });
        return dashboard?.url ?? "";
    }

    it("gives the campaign's root always, and the launcher's link where it answers", async () => {
        const url = await serve(launcherWay(home));

        expect((await call(url, "GET", "/api/home")).body).toEqual({ root: folder });
        const launcher = await startLauncher();
        expect((await call(url, "GET", "/api/home")).body).toEqual({ url: launcher.url, root: folder });
    });

    it("gives no launcher's link to a page served with no way to it, as a chat's own", async () => {
        await startLauncher();

        expect((await call(await serve(), "GET", "/api/home")).body).toEqual({ root: folder });
    });

    it("finds the launcher of the engine updated under a running table, and starts none from the page", async () => {
        const url = await serve(launcherWay(home));

        expect((await call(url, "POST", "/api/home", { start: true })).status).toBe(405);
        const launcher = await startLauncher();
        expect(await launcherWay(home).find()).toEqual({ url: launcher.url });
    });
});

describe("the folder window", () => {
    it("is Explorer's own folder window on Windows, through PowerShell run hidden, its script on the input, its title and folder in the environment", () => {
        const [command] = folderCommands("win32", { SystemRoot: "C:\\Windows" }, { title: "Choose a folder; Remove-Item *\n", start: "C:\\Users\\ann\\RPG Engine" });

        expect(command?.file).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
        expect(command?.args).toEqual(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Sta", "-Command", "-"]);
        expect(command?.hidden).toBe(true);
        expect(command?.input).toContain("FileOpenDialog");
        expect(command?.input).toContain("pickFolders | forceFileSystem | pathMustExist");
        expect(command?.input).not.toContain("FolderBrowserDialog");
        expect(command?.input).not.toContain("Remove-Item");
        expect(command?.input).not.toContain('RPG Engine"');
        // Plain ASCII, one block that ends with the empty line PowerShell waits for.
        expect(command?.input).toMatch(/^& \{\n[\x20-\x7e\n]*\n\}\n\n$/);
        expect(command?.env).toEqual({ RPG_FOLDER_TITLE: "Choose a folder; Remove-Item *", RPG_FOLDER_START: "C:\\Users\\ann\\RPG Engine" });
        expect(folderCommands("win32", {})[0]?.env).toEqual({ RPG_FOLDER_TITLE: "", RPG_FOLDER_START: "" });
    });

    it("leaves the yes and no window of a package as it was: its PowerShell shown, its script on the command line, nothing on its input", () => {
        const [command] = dialogCommands("win32", { SystemRoot: "C:\\Windows" }, "Title", "Text");

        expect(command?.hidden).toBeUndefined();
        expect(command?.input).toBeUndefined();
        expect(command?.args.at(-2)).toBe("-Command");
    });

    it("reads the folder chosen, a cancel, and no desktop on Windows", async () => {
        const answers = [{ code: 0, out: "C:\\Giochi\\Città\r\n" }, { code: 11, out: "" }, { code: 12, out: "" }];
        const run = (): Promise<{ code: number; out: string; }> => Promise.resolve(answers.shift() ?? { code: 1, out: "" });

        expect(await chooseFolder("win32", {}, { title: "Choose" }, run)).toBe("C:\\Giochi\\Città");
        expect(await chooseFolder("win32", {}, { title: "Choose" }, run)).toBeUndefined();
        // A window that failed without a word: a code with no values.
        expect(await chooseFolder("win32", {}, { title: "Choose" }, run)).toEqual({ refused: expect.stringContaining("could not open"), code: "folder-window-failed" });
    });

    it("says why the window did not open on Windows, as PowerShell wrote it, and that PowerShell is missing", async () => {
        const failed = (): Promise<{ code: number; out: string; err: string; }> => Promise.resolve({ code: 1, out: "", err: "Add-Type failed\r\n" });

        // What PowerShell wrote travels as it is, in a value.
        expect(await chooseFolder("win32", {}, {}, failed)).toEqual({
            refused: "The window to choose a folder could not open: Add-Type failed. Write the folder's path instead.",
            code: "folder-window-failed",
            values: { why: "Add-Type failed" },
        });
        expect(await chooseFolder("win32", {}, {}, () => Promise.resolve("missing"))).toEqual({ refused: expect.stringContaining("no window to choose a folder"), code: "folder-window-none" });
    });

    it("is osascript's choose folder on macOS, its prompt and its folder arguments, each the system's own when empty; Escape is a cancel", async () => {
        const [command] = folderCommands("darwin", {}, { title: "Choose", start: "/Users/ann/RPG Engine" });
        const answers = [{ code: 0, out: "/Users/ann/Giochi/\n" }, { code: 1, out: "", err: "execution error: User canceled. (-128)" }];
        const run = (): Promise<{ code: number; out: string; err?: string; }> => Promise.resolve(answers.shift() ?? { code: 1, out: "" });

        expect(command?.file).toBe("/usr/bin/osascript");
        expect(command?.args.slice(-2)).toEqual(["Choose", "/Users/ann/RPG Engine"]);
        expect(command?.args.join(" ")).not.toContain('RPG Engine"');
        expect(command?.args.join(" ")).toContain("default location (POSIX file startFolder)");
        expect(folderCommands("darwin", {})[0]?.args.slice(-2)).toEqual(["", ""]);
        expect(await chooseFolder("darwin", {}, { title: "Choose" }, run)).toBe("/Users/ann/Giochi");
        expect(await chooseFolder("darwin", {}, { title: "Choose" }, run)).toBeUndefined();
    });

    it("gives zenity and kdialog the title and the folder as arguments, and nothing of either where none is given", () => {
        const [zenity, kdialog] = folderCommands("linux", { DISPLAY: ":0", HOME: "/home/ann" }, { title: "Scegli; rm -rf ~", start: "/home/ann/RPG Engine" });

        expect(zenity?.args).toEqual(["--file-selection", "--directory", "--title=Scegli; rm -rf ~", "--filename=/home/ann/RPG Engine/"]);
        expect(kdialog?.args).toEqual(["--getexistingdirectory", "/home/ann/RPG Engine", "--title", "Scegli; rm -rf ~"]);
        expect(folderCommands("linux", { DISPLAY: ":0", HOME: "/home/ann" }).map((command) => command.args)).toEqual([
            ["--file-selection", "--directory"],
            ["--getexistingdirectory", "/home/ann"],
        ]);
    });

    it("is zenity on a Linux desktop, else kdialog, else a refusal; none at all with no desktop", async () => {
        const tried: string[] = [];

        const zenityMissing = (command: { file: string; }): Promise<"missing" | { code: number; out: string; }> => {
            tried.push(command.file);
            return Promise.resolve(command.file === "zenity" ? "missing" : { code: 0, out: "/home/ann/Giochi\n" });
        };

        expect(folderCommands("linux", { DISPLAY: ":0" }, { title: "Choose" }).map((command) => command.file)).toEqual(["zenity", "kdialog"]);
        expect(await chooseFolder("linux", { DISPLAY: ":0" }, { title: "Choose" }, zenityMissing)).toBe("/home/ann/Giochi");
        expect(tried).toEqual(["zenity", "kdialog"]);
        expect(await chooseFolder("linux", { DISPLAY: ":0" }, { title: "Choose" }, () => Promise.resolve({ code: 1, out: "" }))).toBeUndefined();
        expect(await chooseFolder("linux", { DISPLAY: ":0" }, { title: "Choose" }, () => Promise.resolve("missing"))).toEqual({ refused: expect.stringContaining("zenity or kdialog"), code: "folder-window-missing" });
        expect(await chooseFolder("linux", {}, { title: "Choose" }, () => Promise.reject(new Error("never run")))).toEqual({ refused: expect.any(String), code: "folder-window-missing" });
    });
});

describe("the launcher's window", () => {
    const env = { ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\ann\\AppData\\Local" };
    const chrome = "C:\\Users\\ann\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe";
    const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
    const brave = "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe";
    const choices = "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http";

    // A system with these files, whose commands print what is given for them, which starts the programs it is told start, and whose PowerShell prints `ran`,
    // or each of a list in turn, the last again.
    const system = (
        files: string[],
        printed: Record<string, string> = {},
        starts: (command: string) => boolean = () => true,
        ran: { printed: string; ended: boolean; } | { printed: string; ended: boolean; }[] = { printed: "", ended: true },
    ): BrowserSystem & { started: string[][]; run: BrowserSystem["run"] & { asked: { command: string; args: string[]; env: Record<string, string>; input: string; }[]; }; } => {
        const started: string[][] = [];
        const asked: { command: string; args: string[]; env: Record<string, string>; input: string; }[] = [];
        return {
            started,
            exists: (path) => files.includes(path),
            output: (command) => Promise.resolve(printed[command] ?? ""),
            start: (command, args) => {
                started.push([command, ...args]);
                return Promise.resolve(starts(command));
            },
            run: Object.assign((command: string, args: string[], env: Record<string, string>, input: string) => {
                asked.push({ command, args, env, input });
                return Promise.resolve(Array.isArray(ran) ? ran[Math.min(asked.length, ran.length) - 1] ?? { printed: "", ended: true } : ran);
            }, { asked }),
        };
    };

    // What reg prints of the default browser for http: the old key, and the newer one Windows reads in its place when it has it.
    const userChoice = (progId: string, latest?: string): string =>
        [
            `${choices}\\UserChoice`,
            `    ProgId    REG_SZ    ${progId}`,
            "",
            ...(latest === undefined ? [] : [`${choices}\\UserChoiceLatest`, "", `${choices}\\UserChoiceLatest\\ProgId`, `    ProgId    REG_SZ    ${latest}`]),
            "",
        ].join("\r\n");

    it("opens in Chrome on Windows, else in Edge, wherever each installs itself; else none", async () => {
        expect(await appBrowser("win32", env, system([chrome, edge]))).toBe(chrome);
        expect(await appBrowser("win32", env, system([edge]))).toBe(edge);
        expect(await appBrowser("win32", env, system([]))).toBeUndefined();
    });

    it("opens in the default browser of Windows when it is a Chromium that takes --app, by the ProgId Windows reads, the newer key first", async () => {
        expect(await appBrowser("win32", env, system([chrome, edge, brave], { reg: userChoice("MSEdgeHTM") }))).toBe(edge);
        expect(await appBrowser("win32", env, system([chrome, edge, brave], { reg: userChoice("MSEdgeHTM", "BraveHTML") }))).toBe(brave);
        expect(await appBrowser("win32", env, system([chrome, edge], { reg: userChoice("ChromeHTML.ABCDEF") }))).toBe(chrome);
        expect(await appBrowser("win32", env, system([chrome, edge], { reg: userChoice("MSEdgeHTM", "FirefoxURL-308046B0AF4A39CB") }))).toBe(chrome);
        expect(await appBrowser("win32", env, system([edge], { reg: userChoice("BraveHTML") }))).toBe(edge);
    });

    it("finds Chrome and Edge in the Applications of macOS, and on the PATH of Linux, the default browser first there", async () => {
        const mac = "/Users/ann/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";
        const linux = "/snap/bin/chromium";
        const linuxEdge = "/usr/bin/microsoft-edge";

        expect(await appBrowser("darwin", { HOME: "/Users/ann" }, system([mac]))).toBe(mac);
        expect(await appBrowser("linux", { PATH: "/usr/bin:/snap/bin" }, system([linux]))).toBe(linux);
        expect(await appBrowser("linux", { PATH: "/usr/bin:/snap/bin" }, system([linux, linuxEdge], { "xdg-settings": "microsoft-edge.desktop\n" }))).toBe(linuxEdge);
        expect(await appBrowser("linux", { PATH: "/usr/bin:/snap/bin" }, system([linux, linuxEdge], { "xdg-settings": "firefox.desktop\n" }))).toBe(linux);
    });

    it("on Windows has PowerShell start the browser and place its window, the address unmarked, the sizes and titles of its kind in the environment", async () => {
        const placed = system([chrome], {}, () => true, { printed: "placed 1728x936 at 96,52\r\n", ended: true });
        expect(await openInBrowser("http://127.0.0.1:5750/", "campaign", "win32", { ...env, SystemRoot: "D:\\Win" }, placed)).toEqual({ opened: "window", placed: true });
        expect(placed.started).toEqual([]);
        const [asked] = placed.run.asked;
        expect(asked?.command).toBe("D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
        // The script on PowerShell's input: the command line stays short, as Windows keeps it.
        expect(asked?.args).toEqual(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"]);
        expect(`${asked?.command ?? ""} ${asked?.args.join(" ") ?? ""}`.length).toBeLessThan(200);
        expect(asked?.env).toEqual({
            RPG_WINDOW_BROWSER: chrome,
            // A browser's profile of the engine's own for each kind of window, which then opens at its place at once (T-309).
            RPG_WINDOW_ARGUMENTS: [
                "--user-data-dir=C:\\Users\\ann\\AppData\\Local\\rpg-engine\\windows\\chrome-campaign",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-features=Translate",
                "--app=http://127.0.0.1:5750/",
            ].join("\n"),
            RPG_WINDOW_WIDTH: "1920",
            RPG_WINDOW_HEIGHT: "1200",
            RPG_WINDOW_SHARE: "0.9",
            RPG_WINDOW_WAIT: "8000",
            RPG_WINDOW_TITLES: "RPG Engine\nRPG Engine\u2026",
            RPG_WINDOW_ENDINGS: " · RPG Engine",
            RPG_WINDOW_ADDRESS: "127.0.0.1:5750",
            // The engine's own identity on the taskbar: a window pinned keeps its icon and opens the engine again, as its shortcut does (T-476).
            RPG_WINDOW_APP_ID: "RpgEngine.RpgEngine",
            RPG_WINDOW_RELAUNCH: expect.stringMatching(/^"D:\\Win\\System32\\conhost\.exe" --headless .+ open$/),
            RPG_WINDOW_ICON: expect.stringMatching(/icon\.ico$/),
            // Held for no page to be drawn, as only the launcher's is, behind the splash.
            RPG_WINDOW_DRAWN: "",
            RPG_WINDOW_DRAWN_WAIT: "5000",
            RPG_WINDOW_SPLASH: "",
        });
        // The values never in the script, which is plain ASCII, as PowerShell reads its input.
        const script = asked?.input ?? "";
        expect(script).toContain("$env:RPG_WINDOW_BROWSER");
        expect(script).toContain("RpgEngine.AppWindow");
        expect(script).not.toContain("127.0.0.1");
        expect(script).not.toContain("Chrome\\Application");
        expect(script).toMatch(/^[\x20-\x7e\r\n\t]*$/);
        expect(script.endsWith("}\n\n")).toBe(true);

        const launcher = system([chrome], {}, () => true, { printed: "opened\n", ended: true });
        expect(await openInBrowser("http://127.0.0.1:5750/", "launcher", "win32", env, launcher)).toEqual({ opened: "window", placed: false, unseen: true });
        expect(launcher.run.asked[0]?.env).toMatchObject({ RPG_WINDOW_WIDTH: "960", RPG_WINDOW_HEIGHT: "680", RPG_WINDOW_SHARE: "1", RPG_WINDOW_TITLES: "RPG Engine\nRPG Engine\u2026", RPG_WINDOW_ENDINGS: "" });
        expect(launcher.started).toEqual([]);
    });

    it("knows its window by the titles the pages have as they open: the shell's, which the launcher keeps and a campaign's page ends with", () => {
        expect(pageHtml).toContain(`<title>${pageTitle}</title>`);
        expect(launcherHtml).toContain(`<title>${pageTitle}</title>`);
        expect(productName).toBe(pageTitle);
        expect(windowTitles("launcher", "http://127.0.0.1:5751/?opened=1")).toEqual({ address: "127.0.0.1:5751", exact: ["RPG Engine", "RPG Engine\u2026"], endings: [] });
        expect(windowTitles("campaign", "http://127.0.0.1:6500")).toEqual({ address: "127.0.0.1:6500", exact: ["RPG Engine", "RPG Engine\u2026"], endings: [" · RPG Engine"] });
    });

    it("refuses an address that is no page of the engine's on this computer, before any browser is looked for", async () => {
        for (const url of ['http://127.0.0.1:5750/" --x', "http://127.0.0.1:5750/a b", "https://127.0.0.1:5750/", "http://localhost:5750/", "http://127.0.0.1:0/", "http://127.0.0.1:5750/\n", "file:///C:/x"]) {
            const nothing = system([chrome]);
            await expect(openInBrowser(url, "launcher", "win32", env, nothing), url).rejects.toThrow("is no address of RPG Engine's pages");
            expect(nothing.run.asked, url).toEqual([]);
            expect(nothing.started, url).toEqual([]);
        }

        expect(isPageAddress("http://127.0.0.1:5750")).toBe(true);
        expect(isPageAddress("http://127.0.0.1:5750/?open=C%3A%5CGames%5CRocca&opened=1")).toBe(true);
    });

    it("on Windows starts the browser itself, the address marked, where PowerShell did not; never a second time where PowerShell was cut short", async () => {
        const failed = system([chrome], {}, () => true, { printed: "", ended: true });
        expect(await openInBrowser("http://127.0.0.1:5750/", "campaign", "win32", env, failed)).toEqual({ opened: "window", placed: false });
        expect(failed.started).toEqual([[chrome, "--app=http://127.0.0.1:5750/?opened=1"]]);

        const late = system([chrome], {}, () => true, { printed: "", ended: false });
        expect(await openInBrowser("http://127.0.0.1:5750/", "campaign", "win32", env, late)).toEqual({ opened: "window", placed: false, unseen: true });
        expect(late.started).toEqual([]);

        const found = system([chrome], {}, () => true, { printed: "found\r\n", ended: true });
        expect(await openInBrowser("http://127.0.0.1:5750/", "campaign", "win32", env, found)).toEqual({ opened: "window", placed: false });
    });

    it("ends the browser of the engine's own profile that took the window and showed none, as one stuck after a crash, and asks the window again (T-481)", async () => {
        const opened = { printed: "opened\r\n", ended: true };
        const placed = { printed: "placed 1728x936 at 96,52\r\n", ended: true };
        const stuck = system([chrome], {}, () => true, [opened, { printed: "ended\r\n", ended: true }, placed]);
        expect(await openWindow("http://127.0.0.1:4747/", "campaign", "win32", env, stuck)).toEqual({ opened: "window", placed: true });
        expect(stuck.run.asked).toHaveLength(3);
        // Only the processes of that browser with that profile's folder, never the player's own browser.
        expect(stuck.run.asked[1]?.env).toEqual({ RPG_STUCK_BROWSER: chrome, RPG_STUCK_PROFILE: "C:\\Users\\ann\\AppData\\Local\\rpg-engine\\windows\\chrome-campaign", RPG_STUCK_SINCE: expect.stringMatching(/^\d+$/) });
        expect(stuck.run.asked[1]?.input).toContain("--user-data-dir=");
        expect(stuck.run.asked[1]?.input).not.toContain("ann");
        expect(stuck.started).toEqual([]);

        // A browser that answers with a window, or none there before the window was asked: left as it is, and the window not taken for there.
        for (const found of ["alive", "fresh", ""]) {
            const left = system([chrome], {}, () => true, [opened, { printed: `${found}\r\n`, ended: true }, placed]);
            expect(await openWindow("http://127.0.0.1:4747/", "campaign", "win32", env, left), found).toEqual({ opened: "window", placed: false, unseen: true });
            expect(left.run.asked, found).toHaveLength(2);
        }

        // Without a profile of the engine's own, nothing is ended.
        const shared = system([edge], {}, () => true, [opened, { printed: "ended\r\n", ended: true }]);
        expect(await openWindow("http://127.0.0.1:4747/", "campaign", "win32", { ...env, LOCALAPPDATA: "" }, shared)).toEqual({ opened: "window", placed: false, unseen: true });
        expect(shared.run.asked).toHaveLength(1);
        expect(readStuck("ended")).toBe("ended");
        expect(readStuck("Get-CimInstance: access denied")).toBeUndefined();
    });

    it("closes the launcher for a campaign's window only where that window was seen: else the launcher's own window goes to the campaign's page", async () => {
        const opening = (result: BrowserOpening) => campaignWindow("win32", () => Promise.resolve(result));
        expect(await opening({ opened: "window", placed: true })("http://127.0.0.1:4747/", "campaign")).toBe(true);
        expect(await opening({ opened: "window", placed: false })("http://127.0.0.1:4747/", "campaign")).toBe(true);
        // The browser asked and no window of ours seen, as where its script was cut short before it started the browser: the player is never left with none.
        expect(await opening({ opened: "window", placed: false, unseen: true })("http://127.0.0.1:4747/", "campaign")).toBe(false);
        expect(await opening({ opened: "none", placed: false })("http://127.0.0.1:4747/", "campaign")).toBe(false);
    });

    it("elsewhere opens a window marked so that the page sizes it, else a tab of the default browser, else none; a window alone where only one will do", async () => {
        const linux = system(["/usr/bin/google-chrome"]);
        expect(await openInBrowser("http://127.0.0.1:5750/", "launcher", "linux", { PATH: "/usr/bin" }, linux)).toEqual({ opened: "window", placed: false });
        expect(linux.started).toEqual([["/usr/bin/google-chrome", "--app=http://127.0.0.1:5750/?opened=1"]]);
        expect(linux.run.asked).toEqual([]);

        const none = system([]);
        expect(await openInBrowser("http://127.0.0.1:5750/", "launcher", "win32", env, none)).toEqual({ opened: "tab", placed: false });
        expect(none.started).toEqual([["explorer.exe", "http://127.0.0.1:5750/"]]);
        expect(await openInBrowser("http://127.0.0.1:5750/", "launcher", "darwin", {}, system([], {}, () => false))).toEqual({ opened: "none", placed: false });
        expect(openedAddress("http://127.0.0.1:5750")).toBe("http://127.0.0.1:5750/?opened=1");

        const windowOnly = system([]);
        expect(await openWindow("http://127.0.0.1:5750/", "campaign", "win32", env, windowOnly)).toEqual({ opened: "none", placed: false });
        expect(windowOnly.started).toEqual([]);
    });

    it("reads PowerShell's line: where it placed the window, that it opened one it could not place, or nothing it knows", () => {
        expect(readPlaced("placed 1728x936 at 96,52\r\n")).toEqual({ width: 1728, height: 936, left: 96, top: 52 });
        expect(readPlaced("placed 960x680 at -1440,-900")).toEqual({ width: 960, height: 680, left: -1440, top: -900 });
        expect(readPlaced("opened\r\n")).toBe("opened");
        expect(readPlaced("found\r\n")).toBe("found");
        expect(readPlaced("")).toBeUndefined();
        expect(readPlaced("Exception calling Start")).toBeUndefined();
        expect(placeCommand("C:\\B\\b.exe", ["--a", "--b=c d"], "launcher", "C:\\Windows", windowTitles("launcher", "http://127.0.0.1:5750")).env.RPG_WINDOW_ARGUMENTS).toBe("--a\n--b=c d");
    });

    it("ends with the program it ran, not with one that program started and left holding its output", async () => {
        const held =
            `const child = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => undefined, 9000)"], { detached: true, stdio: ["ignore", "inherit", "ignore"], windowsHide: true }); console.log(child.pid); child.unref();`;
        const began = Date.now();
        const ran = await realSystem.run(process.execPath, ["-e", held], {}, "");
        const waited = Date.now() - began;
        const left = Number(ran.printed.trim());

        try {
            expect(ran.ended).toBe(true);
            expect(Number.isInteger(left) && left > 1).toBe(true);
            // Two seconds after its end at most, where the output is held: never the nine of the one it left.
            expect(waited).toBeLessThan(6000);
        } finally {
            stopTree(left, "SIGKILL");
        }
    }, 20_000);

    it("says a program that is not there ended, with nothing printed", async () => {
        expect(await realSystem.run(join(makeTempFolder(), "no-such-program"), [], {}, "")).toEqual({ printed: "", ended: true });
    });
});

describe("a campaign's folder outside the game", () => {
    // A system with these files, which records what it starts and whether its arguments went as written, and what PowerShell was asked; it prints `printed`.
    const system = (files: string[], printed = ""): BrowserSystem & { started: { line: string[]; verbatim: boolean; }[]; asked: Record<string, string>[]; } => {
        const started: { line: string[]; verbatim: boolean; }[] = [];
        const asked: Record<string, string>[] = [];
        return {
            started,
            asked,
            exists: (path) => files.includes(path),
            output: () => Promise.resolve(""),
            start: (command, args, options) => Promise.resolve(started.push({ line: [command, ...args], verbatim: options?.verbatim === true }) > 0),
            run: (command, args, env) => Promise.resolve(asked.push(env) > 0 ? { printed, ended: true } : { printed: "", ended: true }),
        };
    };

    it("on Windows has PowerShell open the folder and bring its window forward, in Explorer or VS Code; where it opened none, starts the program itself", async () => {
        const opened = system([], "opened True");
        expect(await openFolder("C:\\Giochi\\Rocca", "files", "win32", {}, opened)).toBe(true);
        expect(opened.asked).toEqual([{ RPG_FOLDER: "C:\\Giochi\\Rocca", RPG_PROGRAM: "" }]);
        expect(opened.started).toEqual([]);

        const code = "C:\\Programmi\\Microsoft VS Code\\Code.exe";
        const withCode = system([code], "opened False");
        expect(await openFolder("C:\\Giochi\\Rocca", "code", "win32", { PROGRAMFILES: "C:\\Programmi" }, withCode)).toBe(true);
        expect(withCode.asked).toEqual([{ RPG_FOLDER: "C:\\Giochi\\Rocca", RPG_PROGRAM: code }]);
        expect(withCode.started).toEqual([]);

        const silent = system([code]);
        await openFolder("C:\\Giochi\\Rocca", "code", "win32", { PROGRAMFILES: "C:\\Programmi" }, silent);
        expect(silent.started).toEqual([{ line: [code, "C:\\Giochi\\Rocca"], verbatim: false }]);
    });

    it("opens in the file manager of each system: on Windows Explorer, the folder quoted as written, as a comma in it would split it", async () => {
        const windows = system([]);
        expect(await openFolder("C:\\Giochi\\Rocca, la torre", "files", "win32", {}, windows)).toBe(true);
        expect(windows.started).toEqual([{ line: ["explorer.exe", '"C:\\Giochi\\Rocca, la torre"'], verbatim: true }]);
        const others = system([]);
        await openFolder("/home/ada/Rocca", "files", "darwin", {}, others);
        await openFolder("/home/ada/Rocca", "files", "linux", {}, others);
        expect(others.started.map((one) => one.line)).toEqual([["open", "/home/ada/Rocca"], ["xdg-open", "/home/ada/Rocca"]]);
    });

    it("finds VS Code where it installs itself or beside its code on the PATH, and opens a folder in it; where it is not, starts nothing", async () => {
        const user = "C:\\Users\\ada\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe";
        expect(vsCodeProgram("win32", { LOCALAPPDATA: "C:\\Users\\ada\\AppData\\Local" }, (path) => path === user)).toBe(user);
        expect(vsCodeProgram("win32", { Path: "C:\\Windows;D:\\Tools\\VSCode\\bin" }, (path) => path === "D:\\Tools\\VSCode\\Code.exe")).toBe("D:\\Tools\\VSCode\\Code.exe");
        expect(vsCodeProgram("darwin", { HOME: "/Users/ada" }, (path) => path === "/Users/ada/Applications/Visual Studio Code.app")).toBe("/Users/ada/Applications/Visual Studio Code.app");
        expect(vsCodeProgram("linux", { PATH: "/opt/bin:/home/ada/bin" }, (path) => path === "/home/ada/bin/code")).toBe("/home/ada/bin/code");
        expect(vsCodeProgram("linux", { PATH: "/usr/local/bin" }, () => false)).toBeUndefined();

        const mac = system(["/Applications/Visual Studio Code.app"]);
        expect(await openFolder("/Users/ada/Rocca", "code", "darwin", {}, mac)).toBe(true);
        expect(mac.started.map((one) => one.line)).toEqual([["open", "-a", "/Applications/Visual Studio Code.app", "/Users/ada/Rocca"]]);
        const none = system([]);
        expect(await openFolder("/home/ada/Rocca", "code", "linux", { PATH: "/usr/local/bin" }, none)).toBe(false);
        expect(none.started).toEqual([]);
    });
});

describe("where a window goes", () => {
    it("puts the launcher's small in the middle of its screen's free room, never larger than it, in the room wherever it starts", () => {
        expect(windowPlace("launcher", { width: 1920, height: 1040 })).toEqual({ width: 960, height: 680, left: 480, top: 180 });
        expect(windowPlace("launcher", { width: 3840, height: 2080 })).toEqual({ width: 960, height: 680, left: 1440, top: 700 });
        expect(windowPlace("launcher", { width: 800, height: 560 })).toEqual({ width: 800, height: 560, left: 0, top: 0 });
        expect(windowPlace("launcher", { width: 1920, height: 1040, left: 1920, top: 40 })).toEqual({ width: 960, height: 680, left: 2400, top: 220 });
        expect(windowPlace("launcher", { width: 1366, height: 728, left: -1366, top: -768 })).toEqual({ width: 960, height: 680, left: -1163, top: -744 });
    });

    it("gives a campaign's nine tenths of the room, at most 1920 by 1200, centred, on small, usual and very large screens", () => {
        expect(windowPlace("campaign", { width: 1280, height: 680 })).toEqual({ width: 1152, height: 612, left: 64, top: 34 });
        expect(windowPlace("campaign", { width: 1920, height: 1040 })).toEqual({ width: 1728, height: 936, left: 96, top: 52 });
        expect(windowPlace("campaign", { width: 5120, height: 2840 })).toEqual({ width: 1920, height: 1200, left: 1600, top: 820 });
        expect(windowPlace("campaign", { width: 2560, height: 1400, left: 2560, top: 0 })).toEqual({ width: 1920, height: 1200, left: 2880, top: 100 });
    });

    it("keeps its sizes in step with the page's own, which sizes its window where nobody placed it", () => {
        for (const room of [{ width: 800, height: 560 }, { width: 1366, height: 728 }, { width: 1920, height: 1040, left: 1920, top: 40 }, { width: 5120, height: 2840 }]) {
            for (const kind of ["launcher", "campaign"] as const) {
                expect(windowPlace(kind, room)).toEqual(pageWindowPlace(kind, room));
            }
        }
    });

    it("opens one window for an address at a time: asked again while it opens, it answers as the first did", async () => {
        const opened: string[] = [];
        const open = oneWindowAtATime((url, kind) => {
            opened.push(`${kind} ${url}`);
            return new Promise((done) => setTimeout(() => done(true), 20));
        }, 0);

        expect(await Promise.all([open("http://a", "campaign"), open("http://a", "campaign"), open("http://b", "campaign")])).toEqual([true, true, true]);
        expect(opened).toEqual(["campaign http://a", "campaign http://b"]);
        await new Promise((done) => setTimeout(done, 5));
        expect(await open("http://a", "campaign")).toBe(true);
        expect(opened).toHaveLength(3);
        expect(await oneWindowAtATime(() => Promise.reject(new Error("no browser")))("http://c", "launcher")).toBe(false);
    });
});

/** A desktop and a menu of the test's own, the desktop there already as on a Linux desktop. */
function places(): { desktop: string; menu: string; }
{
    const desktop = join(makeTempFolder(), "Desktop");
    mkdirSync(desktop);
    return { desktop, menu: join(makeTempFolder(), "applications") };
}

describe("the icon", () => {
    const command: IconCommand = { node: "/opt/node 22/bin/node", args: ["/opt/rpg-engine/cli.js", "open"], folder: "/home/ann", path: "/opt/homebrew/bin:/usr/bin" };

    it("is a desktop entry on Linux, in the menu and on the desktop, that runs rpg open with the terminal's PATH and no terminal", async () => {
        const where = places();
        const made = await makeIcons("linux", command, where);
        const entry = readFileSync(join(where.menu, "rpg-engine.desktop"), "utf8");

        expect(made).toEqual([join(where.desktop, "rpg-engine.desktop"), join(where.menu, "rpg-engine.desktop")]);
        expect(entry).toContain(`Exec="env" "PATH=/opt/homebrew/bin:/usr/bin" "/opt/node 22/bin/node" "/opt/rpg-engine/cli.js" "open"\n`);
        expect(entry).toContain("Path=/home/ann\n");
        expect(entry).toContain("Name=RPG Engine\nComment=Tabletop role-playing with an AI game master\n");
        expect(entry).toContain("Categories=Game;RolePlaying;\n");
        expect(existsSync(/^Icon=(.+)$/m.exec(entry)?.[1] ?? "")).toBe(true);
    });

    it("escapes a backslash and a % in the desktop entry's folder, and starts with env even where the terminal had no PATH, as GLib reads its first word", async () => {
        const where = places();
        await makeIcons("linux", { ...command, node: "/opt/node 100%/bin/node", folder: "/home/ann/a\\b 100%", path: "" }, where);
        const entry = readFileSync(join(where.menu, "rpg-engine.desktop"), "utf8");

        expect(entry).toContain("Path=/home/ann/a\\\\b 100%\n");
        expect(entry).toContain(`Exec="env" "/opt/node 100%%/bin/node" "/opt/rpg-engine/cli.js" "open"\n`);
    });

    it("keeps its picture in the engine's data folder, where it stays when the package moves, as when a linked copy is deleted (9 December)", () => {
        const data = makeTempFolder();
        const kept = keptIconImage(data, "win32");

        expect(kept).toBe(join(data, "icon.ico"));
        expect(readFileSync(kept).equals(readFileSync(join(import.meta.dirname, "..", "src", "dashboard", "assets", "icon.ico")))).toBe(true);
        writeFileSync(kept, "an older picture");
        expect(readFileSync(keptIconImage(data, "win32")).equals(readFileSync(join(import.meta.dirname, "..", "src", "dashboard", "assets", "icon.ico")))).toBe(true);
        expect(keptIconImage(data, "linux")).toBe(join(data, "icon.png"));
        // The taskbar's picture of the engine's windows is the one kept, once there.
        expect(windowsIdentity("C:\\Windows", iconCommand(""), data).icon).toBe(kept);
        expect(windowsIdentity("C:\\Windows", iconCommand(""), makeTempFolder()).icon).toMatch(/assets[\\/]icon\.ico$/);
    });

    it("goes only in the menu on a Linux with no desktop folder", async () => {
        const where = { desktop: join(makeTempFolder(), "Desktop"), menu: join(makeTempFolder(), "applications") };

        expect(await makeIcons("linux", command, where)).toEqual([join(where.menu, "rpg-engine.desktop")]);
    });

    it("is made again when its Node or script is gone, unless the player removed it; another copy of the engine, or another PATH, is no reason", async () => {
        const where = places();
        const image = keptIconImage(home, "linux");
        noteIconMade(home, command, await makeIcons("linux", command, where, image), "desk", image);

        expect(iconToRemake(home, command, "desk")).toBe(false);
        expect(iconToRemake(home, { ...command, path: "/usr/local/bin" }, "desk")).toBe(false);
        // The noted /opt/node 22 and /opt/rpg-engine are not on this machine: gone.
        expect(iconToRemake(home, iconCommand("/home/ann"), "desk")).toBe(true);
        expect(iconToRemake(home, iconCommand("/home/ann"), "desk", () => false)).toBe(false);
        // A copy of the engine run elsewhere, while the noted one still runs.
        expect(iconToRemake(home, iconCommand("/home/ann"), "desk", () => true)).toBe(false);
        expect(iconSettled(home, "desk")).toBe(true);

        // Its picture gone, or never kept in the data folder, as an icon made before: made again by the same engine, which keeps it there (9 December).
        expect(iconToRemake(home, command, "desk", (path) => path !== image)).toBe(true);
        noteIconMade(home, command, await makeIcons("linux", command, where), "desk");
        expect(iconToRemake(home, command, "desk")).toBe(true);
        expect(iconCommand("/home/ann", "/bin")).toMatchObject({ node: process.execPath, folder: "/home/ann", path: "/bin", args: expect.arrayContaining(["open"]) });
    });

    it.skipIf(process.platform === "win32")("is a small application on macOS, linked from the desktop, that runs rpg open in the player's home with the terminal's PATH", async () => {
        const where = { desktop: makeTempFolder(), menu: makeTempFolder() };
        await makeIcons("darwin", command, where);
        const launcher = readFileSync(join(where.desktop, "RPG Engine.app", "Contents", "MacOS", "rpg-engine"), "utf8");

        expect(launcher).toBe("#!/bin/sh\ncd '/home/ann' && exec 'env' 'PATH=/opt/homebrew/bin:/usr/bin' '/opt/node 22/bin/node' '/opt/rpg-engine/cli.js' 'open'\n");
        expect(readFileSync(join(where.menu, "RPG Engine.app", "Contents", "Info.plist"), "utf8")).toContain("<string>io.github.stefanocaronia.rpg-engine</string>");
    });

    it.runIf(process.platform === "win32")("is a shortcut on Windows, on the desktop and in the Start menu, that keeps every letter of its paths and runs rpg open through a console with no window", async () => {
        const root = join(makeTempFolder(), "Ελληνικά Кириллица 日本語 🎲");
        const where = { desktop: join(root, "Desktop"), menu: join(root, "Start Menu") };
        mkdirSync(where.desktop, { recursive: true });
        mkdirSync(where.menu, { recursive: true });
        const ours: IconCommand = { node: join(root, "node", "node.exe"), args: [join(root, "rpg engine", "cli.js"), "open"], folder: root, path: "" };
        const made = await makeIcons("win32", ours, where);
        const link = shellLink(readFileSync(made[0] ?? ""));

        expect(made).toEqual([join(where.desktop, "RPG Engine.lnk"), join(where.menu, "RPG Engine.lnk")]);
        expect(link.target).toMatch(/system32\\conhost\.exe$/i);
        expect(link.arguments).toBe(`--headless "${ours.node}" "${ours.args[0]}" open`);
        expect(link.folder).toBe(root);
        expect(link.icon).toMatch(/icon\.ico$/);
        expect(link.name).toBe("RPG Engine");
        // The taskbar's id of the engine's windows, in the shortcut's property store: a window pinned is this shortcut, its icon kept (T-476).
        expect(readFileSync(made[1] ?? "").includes(Buffer.from("RpgEngine.RpgEngine", "utf16le"))).toBe(true);
    }, 60_000);

    it.runIf(process.platform === "win32")("makes again, in their place, its shortcuts pinned to the taskbar, which still ran an older rpg, and leaves other programs' pins alone (T-523)", async () => {
        const root = makeTempFolder();

        const folder = (...path: string[]) => {
            const made = join(root, ...path);
            mkdirSync(made, { recursive: true });
            return made;
        };

        const before = { desktop: folder("old desktop"), menu: folder("old menu") };
        const older: IconCommand = { node: "C:\\old\\node.exe", args: ["F:\\repo\\dist\\cli\\cli.js", "open"], folder: root, path: "" };
        const [olderLink = ""] = await makeIcons("win32", older, before);
        const pinned = folder("User Pinned");

        const pin = (path: string[], bytes: Buffer) => {
            const file = join(folder(...path.slice(0, -1)), path.at(-1) ?? "");
            writeFileSync(file, bytes);
            return file;
        };

        // Another program's id, as long as the engine's, in the same shortcut.
        const otherId = readFileSync(olderLink);
        Buffer.from("Another.AnotherApps", "utf16le").copy(otherId, otherId.indexOf(Buffer.from("RpgEngine.RpgEngine", "utf16le")));
        const ours = [
            pin(["User Pinned", "TaskBar", "RPG Engine.lnk"], readFileSync(olderLink)),
            pin(["User Pinned", "ImplicitAppShortcuts", "1a2b", "Il mio motore.lnk"], readFileSync(olderLink)),
            // One made before the engine's shortcuts carried its id: known by its name.
            pin(["User Pinned", "TaskBar", "Old", "RPG Engine.lnk"], emptyShellLink()),
        ];
        const others = [
            pin(["User Pinned", "ImplicitAppShortcuts", "3c4d", "RPG Engine.lnk"], otherId),
            pin(["User Pinned", "TaskBar", "Notepad.lnk"], emptyShellLink()),
            pin(["User Pinned", "TaskBar", "Broken.lnk"], Buffer.from("not a shortcut")),
        ];
        const kept = others.map((file) => readFileSync(file));
        const where = { desktop: folder("Desktop"), menu: folder("Start Menu"), pinned };
        const now: IconCommand = { node: "C:\\Program Files\\nodejs\\node.exe", args: ["C:\\Users\\ann\\AppData\\Roaming\\npm\\node_modules\\rpg-engine\\dist\\cli\\cli.js", "open"], folder: root, path: "" };

        expect(await makeIcons("win32", now, where)).toEqual([join(where.desktop, "RPG Engine.lnk"), join(where.menu, "RPG Engine.lnk")]);

        for (const file of ours) {
            const link = shellLink(readFileSync(file));
            expect(link.target, file).toMatch(/system32\\conhost\.exe$/i);
            expect(link.arguments, file).toBe(`--headless "${now.node}" ${now.args[0]} open`);
            expect(readFileSync(file).includes(Buffer.from("RpgEngine.RpgEngine", "utf16le")), file).toBe(true);
        }

        expect(others.map((file) => readFileSync(file))).toEqual(kept);
        // No pins at all, or none of the engine's, is no failure.
        expect(await makeIcons("win32", now, { ...where, pinned: join(root, "missing") })).toHaveLength(2);
    }, 120_000);
});

/** A Windows shortcut with nothing in it, not even an id: the smallest the shell reads. */
function emptyShellLink(): Buffer
{
    const bytes = Buffer.alloc(0x4c + 4);
    bytes.writeUInt32LE(0x4c, 0);
    Buffer.from("0114020000000000c000000000000046", "hex").copy(bytes, 4);
    bytes.writeUInt32LE(0x80, 0x14);
    bytes.writeUInt32LE(1, 0x3c);
    return bytes;
}

/**
 * A Windows shortcut as its own format holds it, read without Windows' help: its name, its folder, its arguments and its icon, and the target's path from its
 * link information.
 */
function shellLink(bytes: Buffer): { target: string; name?: string; folder?: string; arguments?: string; icon?: string; }
{
    const flags = bytes.readUInt32LE(0x14);
    const unicode = (flags & 0x80) !== 0;
    let at = 0x4c;

    if ((flags & 0x1) !== 0) {
        at += 2 + bytes.readUInt16LE(at);
    }

    let target = "";

    if ((flags & 0x2) !== 0) {
        const info = bytes.subarray(at, at + bytes.readUInt32LE(at));
        const headerSize = info.readUInt32LE(4);
        const basePath = headerSize >= 0x24 ? info.readUInt32LE(0x1c) : 0;
        target = headerSize >= 0x24 && basePath !== 0
            ? info.subarray(basePath).toString("utf16le").split("\0")[0] ?? ""
            : info.subarray(info.readUInt32LE(0x10)).toString("latin1").split("\0")[0] ?? "";
        at += info.length;
    }

    const strings: Record<string, string> = {};

    for (const [flag, name] of [[0x4, "name"], [0x8, "relative"], [0x10, "folder"], [0x20, "arguments"], [0x40, "icon"]] as const) {
        if ((flags & flag) !== 0) {
            const count = bytes.readUInt16LE(at);
            const size = unicode ? count * 2 : count;
            strings[name] = bytes.subarray(at + 2, at + 2 + size).toString(unicode ? "utf16le" : "latin1");
            at += 2 + size;
        }
    }

    return { target, ...strings };
}

/** A terminal that answers the question once it is shown, on a Linux desktop unless told otherwise; what it showed. */
function fakeTerminal(options: { tty?: boolean; env?: NodeJS.ProcessEnv; } = {}): Terminal
{
    return { output: { isTTY: options.tty ?? true }, env: options.env ?? { DISPLAY: ":0" } };
}

/** What the window of the wait shows once its own script, run as a browser runs it, took why the launcher was not reached: its line, and the answer it read. */
async function windowShows(page: WaitingPage): Promise<{ text: string; failed: boolean; answer: unknown; }>
{
    const html = await (await fetch(page.url)).text();
    const line = { textContent: /<p role="status">(.*)<\/p>/.exec(html)?.[1] };
    let answer: unknown;
    const failed = await new Promise<boolean>((done) => {
        runInNewContext(/<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? "", {
            fetch: async (path: string) => {
                answer = await (await fetch(new URL(path, page.url))).json();
                return { json: () => answer };
            },
            document: { querySelector: (what: string) => (what === "p" ? line : undefined), body: { classList: { add: (name: string) => done(name === "failed") } } },
            location: { search: "", replace: () => done(false) },
            setTimeout,
        });
    });
    return { text: line.textContent ?? "", failed, answer };
}

describe("rpg open, rpg icon and rpg launcher", () => {
    // Every icon in the test's own folders: should a check of the terminal fail, none goes on the real desktop.
    const where = (own: Partial<OpenWhere> = {}): OpenWhere => ({
        home,
        userHome,
        platform: "linux",
        places: places(),
        version,
        reach: () => Promise.resolve({ url: "http://127.0.0.1:5750" }),
        front: () => Promise.resolve(false),
        browser: () => Promise.resolve("window"),
        waiting: () => Promise.resolve({ url: "http://127.0.0.1:5799/", reached: () => undefined, ended: Promise.resolve() }),
        terminal: fakeTerminal({ tty: false }),
        now: () => new Date("2026-11-25T08:00:00Z"),
        ...own,
    });

    it("opens the launcher's page in a window, or says its link where no browser started", async () => {
        expect(await runOpen([], where())).toEqual({ output: "RPG Engine's campaigns are open in a window: http://127.0.0.1:5750", exitCode: 0 });
        expect((await runOpen([], where({ browser: () => Promise.resolve("none") }))).output).toBe("RPG Engine's campaigns are at http://127.0.0.1:5750: open that link in your browser.");
        expect(await runOpen(["now"], where())).toEqual({ output: "rpg open takes no options: now.", exitCode: 1 });
    });

    it("brings the launcher's window open already to the front, and opens no other (T-477)", async () => {
        const opened: string[] = [];

        const browser = (url: string): Promise<"window"> => {
            opened.push(url);
            return Promise.resolve("window");
        };

        expect(await runOpen([], where({ front: () => Promise.resolve(true), browser }))).toEqual({ output: "RPG Engine's campaigns were open already: their window is in front.", exitCode: 0 });
        expect(opened).toEqual([]);
        // What does not answer opens the window as before.
        expect((await runOpen([], where({ front: () => Promise.reject(new Error("no")), browser }))).exitCode).toBe(0);
        expect(opened).not.toEqual([]);
    });

    it("ends the process once its line is out, with its exit code, whatever is left open, as under the icon's console nobody reads; the command line ends so", async () => {
        const [out, err] = [new PassThrough(), new PassThrough()];
        const ended: number[] = [];
        // Something left open, which alone would keep the process alive.
        const left = setInterval(() => undefined, 1000);

        try {
            sayAndEnd({ output: "open", exitCode: 0 }, { out, err }, (code) => ended.push(code));
            sayAndEnd({ output: "failed", exitCode: 1 }, { out, err }, (code) => ended.push(code));
            await vi.waitFor(() => expect(ended).toEqual([0, 1]));
        } finally {
            clearInterval(left);
        }

        expect(String(out.read())).toBe("open\n");
        expect(String(err.read())).toBe("failed\n");

        // A console that never says the line is out, as the icon's: the process ends all the same, once.
        const silent = { write: (): boolean => true } as unknown as NodeJS.WritableStream;
        const late: number[] = [];
        sayAndEnd({ output: "open", exitCode: 0 }, { out: silent, err: silent }, (code) => late.push(code), 20);
        await vi.waitFor(() => expect(late).toEqual([0]));
        await new Promise((done) => setTimeout(done, 60));
        expect(late).toEqual([0]);
        expect(readFileSync(join(import.meta.dirname, "..", "src", "cli", "cli.ts"), "utf8")).toMatch(/sayAndEnd\(await \(args\[0\] === "open" \? runOpen : runIcon\)/);
    });

    it("opens one window at a time: a second rpg open while the first waits, as from clicks on the icon, ends at once and opens none", async () => {
        let opened = 0;
        let arrive: (() => void) | undefined;
        const slow = where({
            reach: () => new Promise((done) => (arrive = () => done({ url: "http://127.0.0.1:5750" }))),
            browser: () => {
                opened++;
                return Promise.resolve("window");
            },
        });
        const first = runOpen([], slow);
        await vi.waitFor(() => expect(existsSync(join(home, "opening"))).toBe(true));

        expect(await runOpen([], slow)).toEqual({ output: "RPG Engine is opening already: its window comes in a moment.", exitCode: 0 });
        await vi.waitFor(() => expect(arrive).toBeDefined());
        arrive?.();
        expect((await first).exitCode).toBe(0);
        expect(opened).toBe(1);
        expect(existsSync(join(home, "opening"))).toBe(false);

        // A mark left by a process that is gone, or older than half a minute, holds nothing.
        writeFileSync(join(home, "opening"), `999999999 ${String(new Date("2026-11-25T08:00:00Z").getTime())}`);
        expect((await runOpen([], where())).exitCode).toBe(0);
        writeFileSync(join(home, "opening"), `${String(process.pid)} ${String(new Date("2026-11-25T07:59:00Z").getTime())}`);
        expect((await runOpen([], where())).output).toBe("RPG Engine's campaigns are open in a window: http://127.0.0.1:5750");
    });

    it("shows the robot alone on the screen where the system can, until the launcher's window comes with its page drawn", async () => {
        const steps: string[] = [];
        const never = new Promise<never>(() => undefined);
        const splash = (lost: Promise<void>): OpenWhere["splash"] => () => (steps.push("splash"), { lost, close: () => void steps.push("closed") });
        const shows = (own: Partial<OpenWhere>): OpenWhere =>
            where({
                browser: (url, held) => (steps.push(held === true ? `${url} held` : url), new Promise((done) => setTimeout(() => (steps.push("there"), done("window")), 5))),
                waiting: () => (steps.push("wait"), Promise.resolve({ url: "http://127.0.0.1:5799/", reached: () => undefined, ended: Promise.resolve() })),
                splash: splash(never),
                ...own,
            });

        expect((await runOpen([], shows({}))).output).toBe("RPG Engine's campaigns are open in a window: http://127.0.0.1:5750");
        expect(steps).toEqual(["splash", "http://127.0.0.1:5750 held", "there", "closed"]);

        // Not reached: the robot goes, and the window of the wait says why.
        steps.length = 0;
        expect(await runOpen([], shows({ reach: () => Promise.resolve({ error: "It did not start." }) }))).toEqual({ output: "It did not start.", exitCode: 1 });
        expect(steps).toEqual(["splash", "closed", "wait", "http://127.0.0.1:5799/", "there"]);

        // The robot never came, as where Windows lets no script run: the window of the wait opens before the launcher is reached.
        steps.length = 0;
        const slow = (): Promise<{ url: string; }> => new Promise((done) => setTimeout(() => (steps.push("reached"), done({ url: "http://127.0.0.1:5750" })), 60));
        expect((await runOpen([], shows({ splash: splash(Promise.resolve()), reach: slow }))).exitCode).toBe(0);
        expect(steps).toEqual(["splash", "closed", "wait", "http://127.0.0.1:5799/", "there", "reached"]);

        // A browser that fails never leaves the robot on the screen.
        steps.length = 0;
        await expect(runOpen([], shows({ browser: () => Promise.reject(new Error("no")) }))).rejects.toThrow("no");
        expect(steps).toEqual(["splash", "closed"]);
    });

    it("holds a window out of the screens until its page is drawn: asked of the browser with the page's mark, and drawn though nobody sees it", async () => {
        const ran: Record<string, string>[] = [];
        const env = { ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\ann\\AppData\\Local" };
        const windows: BrowserSystem = {
            exists: () => true,
            output: () => Promise.resolve(""),
            start: () => Promise.resolve(true),
            run: (_command, _args, given) => (ran.push(given), Promise.resolve({ printed: "placed 960x680 at 0,0", ended: true })),
        };
        expect(await openInBrowser("http://127.0.0.1:5750/", "launcher", "win32", env, windows, true)).toEqual({ opened: "window", placed: true });
        expect(ran[0]?.RPG_WINDOW_ARGUMENTS).toContain("--disable-features=Translate,CalculateNativeWinOcclusion\n--app=http://127.0.0.1:5750/?held=1");
        expect(ran[0]).toMatchObject({ RPG_WINDOW_DRAWN: "RPG Engine", RPG_WINDOW_SPLASH: "RPG Engine splash" });

        // The page of a held window comes titled as not drawn yet; any other as ever.
        const launcher = await startLauncher();
        expect(await (await fetch(`${launcher.url}/?held=1`)).text()).toContain("<title>RPG Engine\u2026</title>");
        expect(await (await fetch(launcher.url)).text()).toContain("<title>RPG Engine</title>");
    });

    it("opens the window at once on a page of the wait, which goes to the launcher once it answers, or says why it did not", async () => {
        const opened: string[] = [];
        const told: unknown[] = [];
        const waiting = (): Promise<WaitingPage> => Promise.resolve({ url: "http://127.0.0.1:5799/", reached: (answer) => told.push(answer), ended: Promise.resolve() });

        const browser = (url: string): Promise<"window"> => {
            opened.push(url);
            return Promise.resolve("window");
        };

        expect((await runOpen([], where({ waiting, browser }))).exitCode).toBe(0);
        expect(opened).toEqual(["http://127.0.0.1:5799/"]);
        expect(told).toEqual([{ url: "http://127.0.0.1:5750" }]);

        const failing = where({ waiting, browser, reach: () => Promise.resolve({ error: "It did not start." }) });
        expect(await runOpen([], failing)).toEqual({ output: "It did not start.", exitCode: 1 });
        expect(told.at(-1)).toEqual({ error: "It did not start." });

        // Where the page of the wait cannot be served, the window opens on the launcher once it is there.
        opened.length = 0;
        expect((await runOpen([], where({ browser, waiting: () => Promise.reject(new Error("no port")) }))).exitCode).toBe(0);
        expect(opened).toEqual(["http://127.0.0.1:5750"]);
    });

    it("serves the page of the wait in the computer's language, with the page's loading screen, until the window took where to go", async () => {
        expect(waitingWords("it-IT", pageFolder)).toEqual({ text: "Apro RPG Engine: può volerci qualche secondo…", language: "it" });
        expect(waitingWords("xx", pageFolder)).toEqual({ text: "Opening RPG Engine: it can take a few seconds…", language: "en" });
        // As the launcher's page reads a language: Norwegian as Bokmål, and Chinese in traditional characters never as the simplified.
        expect(waitingWords("no", pageFolder).language).toBe("nb");
        expect(waitingWords("zh-TW", pageFolder).language).toBe("en");
        // A file of words written by hand that does not read, or holds no phrases: English.
        const broken = makeTempFolder();
        mkdirSync(join(broken, "i18n"));
        writeFileSync(join(broken, "i18n", "it.json"), "{ not json");
        writeFileSync(join(broken, "i18n", "fr.json"), "null");
        writeFileSync(join(broken, "i18n", "de.json"), JSON.stringify({ "Opening {name}: it can take a few seconds…": 3 }));
        expect(["it", "fr", "de", "../it"].map((language) => waitingWords(language, broken).language)).toEqual(["en", "en", "en", "en"]);

        const page = await serveWaitingPage("it", 5000, pageFolder);
        const html = await (await fetch(page.url)).text();
        expect(html).toContain("Apro RPG Engine");
        expect(html).toContain('<div id="loading" class="loading" aria-hidden="true">');
        expect(html).toContain('class="loading-frames"');
        expect(await (await fetch(`${page.url}ready`)).json()).toEqual({ waiting: true });

        page.reached({ url: "http://127.0.0.1:5750" });
        expect(await (await fetch(`${page.url}ready`)).json()).toEqual({ url: "http://127.0.0.1:5750" });
        await page.ended;
        await expect(fetch(page.url)).rejects.toThrow();
    });

    it("answers the window why the launcher was not reached with its words, its code and its values, and the window says the page's phrase in its language", async () => {
        const page = await serveWaitingPage("it", 5000, pageFolder);
        const refused = { error: "RPG Engine's launcher, at http://127.0.0.1:5750, is there but does not answer: end its process, 4321, then try again.", code: "launcher-silent", values: { url: "http://127.0.0.1:5750", pid: "4321" } };
        const said = "RPG Engine è già avviato, su http://127.0.0.1:5750, ma non risponde: termina il suo processo, 4321, o riavvia il computer, poi riprova.";
        page.reached(refused);
        expect(await windowShows(page)).toEqual({ text: said, failed: true, answer: { ...refused, said } });
        await page.ended;
    });

    it("says each reason the launcher was not reached as the launcher's page says it, and the engine's words where it has no phrase or a value did not come", async () => {
        const says = async (language: string, refused: { error: string; code?: string; values?: Record<string, string>; }): Promise<unknown> => {
            const page = await serveWaitingPage(language, 5000, pageFolder);
            page.reached(refused);
            const answer = await (await fetch(`${page.url}ready`)).json() as { said: string; };
            await page.ended;
            return answer.said;
        };

        const late = { error: "RPG Engine's launcher did not start within ten seconds…", code: "launcher-not-started", values: { seconds: "10" } };
        const silent = { error: "RPG Engine's launcher, at http://127.0.0.1:5750, is there…", code: "launcher-silent", values: { url: "http://127.0.0.1:5750", pid: "4321" } };
        const kept = { error: "The launcher of RPG Engine 1.2.2…", code: "launcher-not-quit", values: { version: "1.2.2", url: "http://127.0.0.1:5750", pid: "77" } };
        expect([...waitingRefusals.keys()]).toEqual([late.code, silent.code, kept.code]);

        // The same words as the page's own phrase of each code, character by character, with the values under the page's names; from right to left each
        // value keeps its own order, as on the page.
        try {
            for (const language of ["en", "it", "ar"]) {
                await setLanguage(language, (code) => Promise.resolve(JSON.parse(readFileSync(join(pageFolder, "i18n", `${code}.json`), "utf8")) as Record<string, string>));

                for (const refused of [late, silent, kept]) {
                    expect(await says(language, refused), `${refused.code} in ${language}`).toBe(launcherRefusals[refused.code](refused.values));
                }
            }
        } finally {
            await setLanguage("en");
        }

        expect(await says("it-IT", late)).toBe("RPG Engine non è partito entro 10 secondi: riprova. Se succede ancora, scrivi rpg launcher in un terminale per vedere perché.");
        expect(await says("it", kept)).toBe("RPG Engine 1.2.2 è ancora avviato, su http://127.0.0.1:5750, e non si è chiuso: termina il suo processo, 77, o riavvia il computer, poi riprova.");
        expect(await says("he-IL", silent)).toContain(`${String.fromCodePoint(0x2068)}http://127.0.0.1:5750${String.fromCodePoint(0x2069)}`);
        // A language the page does not ship: the page's English.
        expect(await says("tlh", late)).toBe("RPG Engine did not start within 10 seconds: try again. If it happens again, type rpg launcher in a terminal to see why.");
        // The engine's words for a code with no phrase here, a name every object has, no code at all, and a value that did not come.
        expect(await says("it", { error: "Something new.", code: "tomorrow's" })).toBe("Something new.");
        expect(await says("it", { error: "Its own.", code: "constructor" })).toBe("Its own.");
        expect(await says("it", { error: "It did not start." })).toBe("It did not start.");
        expect(await says("it", { ...kept, values: { version: "1.2.2", url: "http://127.0.0.1:5750" } })).toBe("The launcher of RPG Engine 1.2.2…");
    });

    it("writes why it failed to open.log, the last time alone, for the icon that has no console", async () => {
        const failing = where({ reach: () => Promise.resolve({ error: "RPG Engine's launcher did not start within ten seconds." }) });

        expect(await runOpen([], failing)).toEqual({ output: "RPG Engine's launcher did not start within ten seconds.", exitCode: 1 });
        await runOpen([], failing);
        expect(readFileSync(join(home, "open.log"), "utf8")).toBe("2026-11-25T08:00:00.000Z RPG Engine's launcher did not start within ten seconds.\n");
    });

    it("puts the icon there the first time it runs in a terminal of a machine, without asking, and says so in a line; then never again", async () => {
        const at = places();
        const said = await runOpen([], where({ terminal: fakeTerminal(), places: at }));

        expect(said.output).toBe(
            "RPG Engine's campaigns are open in a window: http://127.0.0.1:5750\nRPG Engine's icon is on your desktop and in your applications menu: double-click it to see your campaigns. To take it away: rpg icon --remove.",
        );
        expect(existsSync(join(at.desktop, "rpg-engine.desktop"))).toBe(true);
        expect(iconSettled(home)).toBe(true);
        expect(await iconOnFirstRun({ home, userHome, platform: "linux", places: places() }, fakeTerminal())).toBeUndefined();
    });

    it("never puts it back once the player took it away with rpg icon --remove", async () => {
        const at = places();
        expect(await iconOnFirstRun({ home, userHome, platform: "linux", places: at }, fakeTerminal())).toContain("RPG Engine's icon is on your desktop");
        expect((await runIcon(["--remove"], where())).exitCode).toBe(0);

        expect(await iconOnFirstRun({ home, userHome, platform: "linux", places: at }, fakeTerminal())).toBeUndefined();
        expect(existsSync(join(at.menu, "rpg-engine.desktop"))).toBe(false);
    });

    it("says once why it could not put the icon there, and leaves it to rpg icon", async () => {
        const blocked = join(makeTempFolder(), "file");
        writeFileSync(blocked, "");
        const nowhere = { desktop: join(blocked, "Desktop"), menu: join(blocked, "applications") };

        expect(await iconOnFirstRun({ home, userHome, platform: "linux", places: nowhere }, fakeTerminal())).toMatch(/^RPG Engine could not add its icon \(.+\)\. Try again with rpg icon\.$/);
        expect(await iconOnFirstRun({ home, userHome, platform: "linux", places: nowhere }, fakeTerminal())).toBeUndefined();
    });

    it("never puts it there with no terminal, in CI, or on a Linux with no desktop, and tries again another time", async () => {
        const at = places();
        const first = (terminal: Terminal): Promise<string | undefined> => iconOnFirstRun({ home, userHome, platform: "linux", places: at }, terminal);

        expect(await first(fakeTerminal({ tty: false }))).toBeUndefined();
        expect(await first(fakeTerminal({ env: { DISPLAY: ":0", CI: "true" } }))).toBeUndefined();
        expect(await first(fakeTerminal({ env: {} }))).toBeUndefined();
        expect(iconSettled(home)).toBe(false);
        expect(existsSync(join(at.menu, "rpg-engine.desktop"))).toBe(false);
    });

    it("puts the icon there with rpg icon, and takes it away with rpg icon --remove, saying the files", async () => {
        const at = places();
        const made = await runIcon([], where({ places: at }));

        expect(made.exitCode).toBe(0);
        expect(made.output).toContain(join(at.menu, "rpg-engine.desktop"));
        expect(await runIcon(["--remove"], where())).toEqual({ output: expect.stringContaining("Done: RPG Engine's icon is gone"), exitCode: 0 });
        expect(existsSync(join(at.menu, "rpg-engine.desktop"))).toBe(false);
        expect(await runIcon(["--remove"], where())).toEqual({ output: "RPG Engine found no icon of its own on this computer.", exitCode: 0 });
        expect(await runIcon(["now"], where())).toMatchObject({ exitCode: 1 });
    });

    it("runs with no programs of this computer unless the caller gives them: the page reads no account and cannot sign in", async () => {
        const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
        const said: string[] = [];
        const given = { ...launcherOptions(), log: (line: string) => said.push(line), programsWait: 5000 };

        try {
            const running = runLauncher(given);
            await vi.waitFor(() => expect(readLauncher(home)).toBeDefined());
            const place = readLauncher(home);
            const shown = await call(place?.url ?? "", "POST", "/api/launcher", { signIn: { host: "claudeCode" } });
            expect(shown.status).toBe(409);
            expect(JSON.stringify(shown.body)).toContain("cannot sign in");
            await call(place?.url ?? "", "POST", "/api/launcher", { quit: { token: place?.token } });
            expect(await running).toBe(0);
            // How the programs it started ended, said with the time, after its own end.
            expect(said.slice(-2)).toEqual(["The launcher ended: asked to quit.", expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z The programs the launcher started ended by themselves in \d+ ms\.$/)]);
        } finally {
            write.mockRestore();
        }
    });

    it("runs the launcher in the foreground with rpg launcher: its link on stdout, 0 once it quits; the link of one there already; 1 for another engine's", async () => {
        const printed: string[] = [];
        const write = vi.spyOn(process.stdout, "write").mockImplementation((text) => printed.push(String(text)) > 0);
        // Driven programs: the real ones are this computer's own, with the player's accounts.
        const given = { ...launcherOptions(), helpers: drivenHelpers(), log: () => undefined };

        try {
            const running = runLauncher(given);
            await vi.waitFor(() => expect(readLauncher(home)).toBeDefined());
            const place = readLauncher(home);

            expect(await runLauncher(given)).toBe(0);
            expect(await runLauncher({ ...given, version: "2.0.0" })).toBe(1);
            await call(place?.url ?? "", "POST", "/api/launcher", { quit: { token: place?.token } });
            expect(await running).toBe(0);
            expect(printed).toEqual([`${place?.url}\n`, `${place?.url}\n`]);
        } finally {
            write.mockRestore();
        }
    });
});
