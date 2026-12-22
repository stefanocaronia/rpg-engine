// The game master's avatar as a package of its own (D-662): installed from a .zip, a folder or a GitHub link, linked for its author, listed, taken away and
// made new in either form; installed with a game system that names it; and what the dashboard serves of it, as data and as pictures that run nothing.
import { zipSync } from "fflate";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { robotFolder } from "../src/avatars/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { packageCommand } from "../src/commands/package/package.ts";
import { systemDefaultAvatar } from "../src/commands/shared/campaign/avatar.ts";
import { catalog } from "../src/commands/shared/packages/catalog.ts";
import type { Context, PackageInfo, PackageManager } from "../src/core/context.ts";
import { moods } from "../src/core/mood.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { type Dashboard, startDashboard } from "../src/server/dashboard/index.ts";
import { campaignPrefId } from "../src/server/dashboard/prefs.ts";
import { inPlay, makeTempFolder, readLogFile, testContext } from "./support.ts";

const robot = readFileSync(join(robotFolder, "avatar.svg"), "utf8");
const square = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle r="3"/></svg>';

/** A living avatar's files, with what a repository has beside them. */
function wizardFiles(yaml = "name: Wizard\nversion: 1.0.0\ndrawing: wizard.svg\nsmall: head.png\n"): Record<string, string | Uint8Array>
{
    return {
        "avatar.yaml": yaml,
        "wizard.svg": robot.replace("</svg>", '<image href="img/cloak.png" width="10" height="10"/></svg>'),
        "img/cloak.png": png(64),
        "head.png": png(256),
        LICENSE: "CC BY 4.0\n",
        "README.md": "never kept\n",
        "img/unused.png": png(64),
        "src/wizard.fig": "never kept",
    };
}

/** An avatar of a picture for each mood. */
function masksFiles(): Record<string, string | Uint8Array>
{
    return { "avatar.yaml": `name: Masks\nmoods:\n${moods.map((mood) => `  ${mood}: m.svg`).join("\n")}\nasleep: asleep.png\n`, "m.svg": square, "asleep.png": png(512) };
}

/** The header of a square PNG of this side. */
function png(side: number): Uint8Array
{
    const bytes = Buffer.alloc(33);
    Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(bytes);
    bytes.writeUInt32BE(side, 16);
    bytes.writeUInt32BE(side, 20);
    return bytes;
}

function zipBytes(files: Record<string, string | Uint8Array>, top = ""): Uint8Array
{
    return zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [`${top}${path}`, typeof content === "string" ? new TextEncoder().encode(content) : content])));
}

function zipOf(files: Record<string, string | Uint8Array>, top = ""): string
{
    const file = join(makeTempFolder(), "avatar.zip");
    writeFileSync(file, zipBytes(files, top));
    return file;
}

function folderOf(files: Record<string, string | Uint8Array>): string
{
    const folder = makeTempFolder();

    for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), content);
    }

    return folder;
}

const listing = (path: string): string[] => readdirSync(path, { recursive: true }).map(String).map((one) => one.replaceAll("\\", "/")).sort();

let folder: string;
let unpacked: string;
let context: Context;
const rpg = (...args: string[]) => runCommandLine(args, context);
const avatarsThere = (): string[] => (existsSync(join(unpacked, "avatars")) ? readdirSync(join(unpacked, "avatars")) : []);

beforeEach(async () => {
    folder = makeTempFolder();
    unpacked = join(makeTempFolder(), "unpacked");
    context = { ...testContext(folder), unpacked, pageFolder: fileURLToPath(new URL("../src/dashboard/", import.meta.url)), confirm: { ask: () => Promise.resolve("yes") } };
    const made = await rpg("init", "--name", "Prova", "--language", "en", "--system", "free", "--difficulty", "normal", "--lethality", "dice");
    expect(made.exitCode, made.output).toBe(0);
    inPlay(folder);
});

describe("an avatar as a package of its own", () => {
    it("installs one from a .zip GitHub made, keeping only avatar.yaml, the files it names, the pictures its drawing shows and a licence, and logs it", async () => {
        const zip = zipOf(wizardFiles(), "wizard-main/");
        expect((await rpg("package", "install", zip)).output).toBe("Installed the avatar Wizard 1.0.0 for every campaign on this computer: the player chooses it in Settings.");
        expect(avatarsThere()).toEqual(["wizard"]);
        expect(listing(join(unpacked, "avatars", "wizard"))).toEqual([".source", "LICENSE", "avatar.yaml", "head.png", "img", "img/cloak.png", "wizard.svg"]);
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "package-installed", data: { package: "wizard", version: "1.0.0", verified: false, kind: "avatar" } });
        expect((await rpg("package", "list")).output).toContain("Avatars of the game master, which the player chooses in Settings: Wizard 1.0.0.");
    });

    it("installs one of pictures from a folder, and from a GitHub link in place of the one before", async () => {
        expect((await rpg("package", "install", folderOf(masksFiles()))).output).toContain("Installed the avatar Masks for every campaign");
        context = { ...context, download: () => Promise.resolve(zipBytes({ ...masksFiles(), "avatar.yaml": `version: 2.0.0\n${String(masksFiles()["avatar.yaml"])}` }, "masks-main/")) };
        expect((await rpg("package", "install", "https://github.com/ada/masks")).output).toBe(
            "Installed the avatar Masks 2.0.0 for every campaign on this computer: the player chooses it in Settings. It takes the place of Masks.",
        );
        expect(readFileSync(join(unpacked, "avatars", "masks", ".source"), "utf8")).toBe("https://github.com/ada/masks\n");
    });

    it("refuses one that fails its checks, saying what to fix, and leaves nothing; one that would take the robot's id; one that asks a newer engine", async () => {
        const scripted = { ...wizardFiles(), "wizard.svg": robot.replace("</svg>", "<script>alert(1)</script></svg>") };
        await expect(packageCommand.run({ action: "install", name: folderOf(scripted) }, context)).rejects.toMatchObject({
            code: "avatar-refused",
            message: expect.stringContaining("<script> is never allowed in a drawing") as string,
        });
        await expect(packageCommand.run({ action: "install", name: folderOf(wizardFiles("name: Robot\ndrawing: wizard.svg\n")) }, context)).rejects.toMatchObject({
            code: "avatar-refused",
            message: expect.stringContaining("would take the id robot, the engine's own avatar's") as string,
        });
        await expect(packageCommand.run({ action: "install", name: folderOf(wizardFiles('name: Wizard\nengine: "99.0"\ndrawing: wizard.svg\n')) }, context)).rejects.toMatchObject({
            code: "engine-too-old",
        });
        expect(avatarsThere()).toEqual([]);
    });

    it("is taken off this computer by its name or avatar:<id>, and is no more listed", async () => {
        await rpg("package", "install", zipOf(wizardFiles()));
        expect((await rpg("package", "uninstall", "avatar:wizard")).output).toBe("Wizard is off this computer.");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "package-uninstalled", data: { package: "wizard", kind: "avatar" } });
        await rpg("package", "install", zipOf(masksFiles()));
        expect((await rpg("package", "uninstall", "Masks")).output).toBe("Masks is off this computer.");
        expect(avatarsThere()).toEqual([]);
        expect((await rpg("package", "list")).output).not.toContain("Avatars of the game master");
    });
});

describe("an avatar linked for its author", () => {
    it("is read from the author's folder, never copied, and never taken away with its link; one failing its checks is linked, saying why", async () => {
        const author = folderOf(wizardFiles());
        const before = listing(author);
        expect((await rpg("package", "install", author, "--link")).output).toBe(
            `Linked the avatar Wizard 1.0.0, read from ${author}: it shows in the dashboard of any campaign on this computer, chosen in Settings, and the dashboard shows each change by itself.`,
        );
        expect(listing(join(unpacked, "avatars", "wizard"))).toEqual([".link", ".source"]);
        writeFileSync(join(author, "wizard.svg"), robot.replace('viewBox="0 0 512 512"', 'viewBox="0 0 512 400"'));
        expect((await rpg("package", "list")).output).toContain(`wizard, linked from ${author} (not offered: drawing: wizard.svg: the <svg> needs a square viewBox`);
        expect((await rpg("package", "uninstall", "avatar:wizard")).output).toBe("wizard is off this computer.");
        expect(listing(author)).toEqual([...before].sort());
    });

    it("links only a theme's or an avatar's folder, and pictures go with new of an avatar alone", async () => {
        await expect(packageCommand.run({ action: "install", name: folderOf({ "adventure.yaml": "title: X\n", "avatar.yaml": "name: X\n" }), link: true }, context)).rejects.toMatchObject({
            code: "not-linkable",
        });
        await expect(packageCommand.run({ action: "new", name: "Moss", pictures: true }, context)).rejects.toMatchObject({ code: "pictures-without-avatar" });
        await expect(packageCommand.run({ action: "install", name: "x", pictures: true }, context)).rejects.toMatchObject({ code: "pictures-without-avatar" });
    });

    it("is made new from the robot, a living drawing or a picture for each mood, linked at once, passing every check", async () => {
        const here = makeTempFolder();
        const living = await packageCommand.run({ action: "new", name: "Old Wizard", kind: "avatar" }, { ...context, folder: here });
        const author = join(here, "old-wizard");
        expect(packageCommand.format(living)).toBe(
            `Made the avatar Old Wizard 0.1.0 in ${author}, a living drawing, avatar.svg, from the robot, and linked it: choose it in Settings, in the dashboard of any campaign on this computer. `
                + "Draw over it there: the dashboard shows each change by itself.",
        );
        expect(readdirSync(author).sort()).toEqual(["README.md", "avatar.svg", "avatar.yaml", "small.svg"]);

        const masks = join(makeTempFolder(), "masks");
        const pictured = packageCommand.format(await packageCommand.run({ action: "new", name: "Masks", kind: "avatar", pictures: true, folder: masks }, context));
        expect(pictured).toContain("a picture for each mood, in moods/, from the robot");
        expect(pictured).not.toContain("not offered");
        expect(readdirSync(join(masks, "moods"))).toHaveLength(13);

        await expect(packageCommand.run({ action: "new", name: "Old Wizard", kind: "avatar" }, { ...context, folder: makeTempFolder() })).rejects.toMatchObject({ code: "avatar-here" });
        await expect(packageCommand.run({ action: "new", name: "Robot", kind: "avatar" }, { ...context, folder: makeTempFolder() })).rejects.toMatchObject({ code: "avatar-refused" });
        expect((await rpg("package", "list")).output).toContain("Avatars of the game master, which the player chooses in Settings: Masks 0.1.0, linked from");
    });
});

describe("the avatar a game system names", () => {
    /** npm with one game system, which names its default avatar. */
    function npmWith(modules: string, system: string): PackageManager
    {
        const info: PackageInfo = { name: "@test/system-tiny", version: "1.0.0", kind: "system", api: 5 };
        return {
            describe: (spec) => Promise.resolve(spec === info.name ? info : { failed: `npm has no package ${spec}`, missing: true }),
            install: () => {
                cpSync(system, join(modules, "@test", "system-tiny"), { recursive: true });
                return Promise.resolve(undefined);
            },
            uninstall: () => Promise.resolve(undefined),
            search: () => Promise.resolve([]),
        };
    }

    it("is installed with the system, once, and says so; one that cannot come leaves the system installed, saying why", async () => {
        const tiny = folderOf({
            "package.json": JSON.stringify({ name: "@test/system-tiny", version: "1.0.0", "rpg-engine": { kind: "system", api: 5 } }),
            "system.yaml": "title: a tiny test system\nlanguage: en\navatar: github.com/ada/wizard\n",
        });
        const modules = join(makeTempFolder(), "node_modules");
        let online = false;
        const asked: string[] = [];
        context = {
            ...context,
            packages: npmWith(modules, tiny),
            systemFolders: [...context.systemFolders, modules],
            download: (url) => {
                asked.push(url);
                return online ? Promise.resolve(zipBytes(wizardFiles(), "wizard-main/")) : Promise.reject(new Error(`${url} answered 404`));
            },
        };

        const offline = (await rpg("package", "install", "@test/system-tiny")).output;
        expect(offline).toContain("Installed the game system tiny 1.0.0");
        expect(offline).toContain("Its avatar of the game master, https://github.com/ada/wizard, could not be installed: https://codeload.github.com/ada/wizard/zip/HEAD answered 404;");

        online = true;
        expect((await rpg("package", "install", "@test/system-tiny")).output).toContain("Its avatar of the game master, Wizard, is installed too");
        asked.length = 0;
        expect((await rpg("package", "install", "@test/system-tiny")).output).not.toContain("Its avatar of the game master");
        expect(asked).toEqual([]);
    });

    it("refuses a system whose avatar is no GitHub repository", async () => {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "..", "systems", "free"), join(systems, "free"), { recursive: true });
        const yaml = join(systems, "free", "system.yaml");
        writeFileSync(yaml, readFileSync(yaml, "utf8").replace(/^language: (.+)$/m, "language: $1\navatar: wizard"));
        const made = await runCommandLine(["status"], { ...context, systemFolders: [systems, ...context.systemFolders] });
        expect(made.output).toContain("avatar: write it as an avatar's GitHub repository, such as https://github.com/you/your-avatar: an avatar is a package of its own, never a folder of the system");
    });
});

describe("the avatars on the dashboard", () => {
    let session: SessionStore;
    let dashboard: Dashboard;
    let port: number;

    /** The campaign's system names Wizard's repository as its default avatar, from a copy of free. */
    function namingWizard(): string[]
    {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "..", "systems", "free"), join(systems, "free"), { recursive: true });
        const yaml = join(systems, "free", "system.yaml");
        writeFileSync(yaml, readFileSync(yaml, "utf8").replace(/^language: (.+)$/m, "language: $1\navatar: https://github.com/ada/wizard"));
        return [systems, ...context.systemFolders];
    }

    beforeEach(async () => {
        context = { ...context, systemFolders: namingWizard() };
        session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0], page: folder }) as Dashboard;
        port = Number(new URL(dashboard.url).port);
    });

    afterEach(async () => {
        await dashboard.close();
        session.close();
    });

    function send(method: string, path: string, body?: Uint8Array, headers: Record<string, string> = {}): Promise<{ status: number; body: string; type: string; policy: string; }>
    {
        const sentHeaders = { ...(body === undefined ? {} : { origin: `http://127.0.0.1:${port}` }), ...headers };
        return new Promise((done, fail) => {
            const sent = request({ host: "127.0.0.1", port, path, method, headers: sentHeaders }, (response) => {
                let text = "";
                response.setEncoding("utf8");
                response.on("data", (chunk: string) => (text += chunk));
                response.on("end", () => done({ status: response.statusCode ?? 0, body: text, type: String(response.headers["content-type"]), policy: String(response.headers["content-security-policy"]) }));
            });
            sent.on("error", fail);
            sent.end(body);
        });
    }

    interface Answer
    {
        campaign?: string;
        system?: string;
        default?: string;
        avatars: { id: string; name: string; form: string; drawing?: { root: { tag: string; }; css: string; }; small?: unknown; moods?: Record<string, string>; asleep?: string; }[];
    }

    const avatars = async (): Promise<Answer> => JSON.parse((await send("GET", "/api/avatar")).body) as Answer;

    it("gives the robot first, as a tree and CSS and never markup, then each installed avatar that passes, and the system's default once it is here", async () => {
        const first = await avatars();
        expect(first).toMatchObject({ campaign: campaignPrefId(folder), system: "free", avatars: [{ id: "robot", name: "Robot", form: "drawing", drawing: { root: { tag: "svg" } } }] });
        // The robot's colours are its own style's, read from the theme's hooks (D-662).
        expect(first.avatars[0]?.drawing?.css).toMatch(/^@layer drawing \{[^]*\.robot-housing \{ fill: var\(--robot-body, #F4C84C\); \}/);
        expect(first.default).toBeUndefined();
        expect(JSON.stringify(first)).not.toMatch(/<\w/);

        const added = await send("POST", "/api/add", zipBytes(wizardFiles()), { "content-type": "application/zip", "x-file-name": "wizard.zip" });
        expect(JSON.parse(added.body)).toEqual({ kind: "avatar" });
        await runCommandLine(["package", "install", folderOf(masksFiles())], { ...context, files: session });
        // The system names Wizard's repository: a .zip is not it, so it is the default only once installed from there.
        expect((await avatars()).default).toBeUndefined();
        await runCommandLine(["package", "install", "https://github.com/ada/wizard"], { ...context, files: session, download: () => Promise.resolve(zipBytes(wizardFiles(), "wizard-main/")) });
        expect(systemDefaultAvatar(folder, context)?.id).toBe("wizard");

        const answer = await avatars();
        expect(answer.default).toBe("wizard");
        expect(answer.avatars.map((one) => one.id)).toEqual(["robot", "masks", "wizard"]);
        const wizard = answer.avatars[2];
        expect(JSON.stringify(wizard.drawing)).toContain('"href":"/avatars/wizard/img/cloak.png"');
        expect(wizard.small).toEqual({ picture: "/avatars/wizard/head.png" });
        expect(answer.avatars[1]).toMatchObject({ form: "pictures", asleep: "/avatars/masks/asleep.png" });
        expect(answer.avatars[1].moods?.sad).toBe("/avatars/masks/m.svg");
        expect(JSON.parse((await send("GET", "/api/packages")).body).avatars).toEqual([
            { id: "masks", name: "Masks", from: "local", form: "pictures" },
            { id: "wizard", name: "Wizard", from: "community", author: "ada", version: "1.0.0", form: "drawing" },
        ]);
    });

    it("leaves out an avatar that fails its checks: the page never gets it", async () => {
        const author = folderOf({ ...wizardFiles(), "wizard.svg": robot.replace("</svg>", '<g onclick="alert(1)"/></svg>') });
        await runCommandLine(["package", "install", author, "--link"], { ...context, files: session });
        expect((await avatars()).avatars.map((one) => one.id)).toEqual(["robot"]);
        expect((await send("GET", "/avatars/wizard/head.png")).status).toBe(404);
    });

    it("serves only the pictures an avatar names or shows, from its folder, sandboxed; a linked one's at an address that changes with its files", async () => {
        await runCommandLine(["package", "install", zipOf(wizardFiles())], { ...context, files: session });
        const picture = await send("GET", "/avatars/wizard/img/cloak.png");
        expect(picture).toMatchObject({ status: 200, type: "image/png" });
        expect(picture.policy).toContain("sandbox");

        for (
            const refused of [
                "wizard/avatar.yaml",
                "wizard/wizard.svg",
                "wizard/LICENSE",
                "wizard/../../campaign.yaml",
                "wizard/%2e%2e/%2e%2e/campaign.yaml",
                "wizard/..%5C..%5Ccampaign.yaml",
                "Wizard/head.png",
                "other/head.png",
                "robot/avatar.svg",
                "wizard",
            ]
        ) {
            expect((await send("GET", `/avatars/${refused}`)).status, refused).toBe(404);
        }

        const author = folderOf(masksFiles());
        await runCommandLine(["package", "install", author, "--link"], { ...context, files: session });
        const address = (await avatars()).avatars.find((one) => one.id === "masks")?.asleep ?? "";
        expect(address).toMatch(/^\/avatars\/masks\.[\w-]+\/asleep\.png$/);
        expect(await send("GET", address)).toMatchObject({ status: 200, type: "image/png" });
        writeFileSync(join(author, "asleep.png"), png(600));
        expect((await avatars()).avatars.find((one) => one.id === "masks")?.asleep).not.toBe(address);
        rmSync(author, { recursive: true });
        expect((await avatars()).avatars.map((one) => one.id)).toEqual(["robot", "wizard"]);
    });
});

describe("the catalog's avatars", () => {
    it("lists an avatar GitHub has by its topic, here only when installed from its repository", async () => {
        const download = (url: string): Promise<Uint8Array> => {
            const text = url.includes("topic:rpg-engine-avatar")
                ? JSON.stringify({ items: [{ full_name: "ada/wizard", default_branch: "main", html_url: "https://github.com/ada/wizard", owner: { login: "ada" }, description: "A wizard" }] })
                : url.includes("api.github.com")
                ? JSON.stringify({ items: [] })
                : url.endsWith("/avatar.yaml")
                ? "name: Wizard\nversion: 1.1.0\ndescription: An old wizard\n"
                : "";
            return Promise.resolve(new TextEncoder().encode(text));
        };

        const listed = (await catalog(folder, { ...context, download })).catalog;
        expect(listed.entries.filter((one) => one.kind === "avatar")).toEqual([
            expect.objectContaining({ kind: "avatar", title: "Wizard", description: "An old wizard", author: "ada", version: "1.1.0", from: "community", code: false, source: "https://github.com/ada/wizard" }),
        ]);
        expect(listed.entries.find((one) => one.kind === "avatar")?.installed).toBeUndefined();
    });
});
