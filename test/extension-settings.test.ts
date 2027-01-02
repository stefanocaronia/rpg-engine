// The settings an extension adds to the player's (DAT-19): a value that holds until they choose another, a setting of their own words, never asked by the
// setup; the extension told of this moment as one changes, as when it comes to a game going on.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readAdventureZip } from "../src/adventures/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { type PlayerSetting, setupQuestions } from "../src/commands/config/dashboard.ts";
import { missingWithSystems } from "../src/commands/shared/campaign/offers.ts";
import type { Context } from "../src/core/context.ts";
import { packageApi } from "../src/core/packages/declarations.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { withFiles } from "../src/core/store.ts";
import { readExtension } from "../src/extensions/index.ts";
import { type Dashboard, startDashboard } from "../src/server/dashboard/index.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

let folder: string;
let packages: string;
let context: Context;

const tides = "  tides-from:\n    about: where the tides come from\n    moon: {means: the moon gives them, player: by the moon, default: true}\n    harbour: {means: a harbour gives them, player: as in a harbour, asks: [tides-harbour]}\n"
    + "  tides-harbour: {about: the harbour, text: 20}\n";

function extension(settings: string): string
{
    const own = join(packages, "tides");
    mkdirSync(join(own, "src"), { recursive: true });
    mkdirSync(join(own, "words"), { recursive: true });
    writeFileSync(join(own, "package.json"), JSON.stringify({ name: "@rpgengine/tides", version: "1.0.0", main: "dist/index.js", "rpg-engine": { kind: "extension", api: packageApi } }));
    writeFileSync(join(own, "extension.yaml"), `title: tides\nabout: tides for the tests\nlanguage: en\nsettings:\n${settings}`);
    writeFileSync(join(own, "words", "it.yaml"), "words: {Tides: Maree, tides-from: Da dove vengono, by the moon: con la luna, unused: mai detto}\n");
    writeFileSync(join(own, "src", "index.ts"), "export default () => ({ timePassed: ({ from, to }, game) => [`Tide ${game.setting('tides-from')} ${game.setting('tides-harbour') ?? '-'} ${from.date === to.date ? 'now' : 'later'}.`] });\n");
    return own;
}

const ok = async (...args: string[]): Promise<string> => {
    const ran = await runCommandLine(args, context);
    expect(ran.exitCode, ran.output).toBe(0);
    return ran.output;
};

const settings = async (): Promise<PlayerSetting[]> => (JSON.parse(await ok("view", "--settings", "--json")) as { settings: PlayerSetting[]; }).settings.filter((one) => one.from !== undefined);

beforeEach(async () => {
    folder = makeTempFolder();
    packages = makeTempFolder();
    extension(tides);
    context = { ...testContext(folder), extensionFolders: [packages] };
    await ok("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    appendFileSync(join(folder, "campaign.yaml"), 'extensions:\n  "@rpgengine/tides": 1.0.0\n');
});

afterEach(() => [folder, packages].forEach(removeFolder));

describe("the settings an extension adds (DAT-19)", () => {
    it("hold their default and are never asked, by the master's list nor by the setup's questions", () => {
        withFiles(new SessionStore(), () => {
            expect(missingWithSystems(folder, [], context).filter((one) => one.startsWith("tides"))).toEqual([]);
            expect(setupQuestions(folder, context, false).map((one) => one.name).filter((name) => name.startsWith("tides"))).toEqual([]);
        });
    });

    it("are the player's on the dashboard, under the extension's name, the one a value asks only with it", async () => {
        inPlay(folder);
        expect(await settings()).toEqual([{ name: "tides-from", about: "where the tides come from", value: "moon", choices: [{ value: "moon", means: "by the moon" }, { value: "harbour", means: "as in a harbour" }], from: "tides" }]);
        await ok("config", "tides-from", "harbour");
        expect((await settings())[1]).toEqual({ name: "tides-harbour", about: "the harbour", most: 20, from: "tides" });
    });

    it("come in the campaign's language with the system's words, those of the settings alone", async () => {
        inPlay(folder);
        await ok("write", "Kira", "--type", "character", "--set", "role=pc");
        const { words } = JSON.parse(await ok("view", "--json")) as { words?: { words: Record<string, string>; }; };
        expect(words?.words).toMatchObject({ "Tides": "Maree", "tides-from": "Da dove vengono", "by the moon": "con la luna" });
        expect(words?.words.unused).toBeUndefined();
    });

    it("change what the extension does at once, told of this moment, and are written and logged", async () => {
        inPlay(folder);
        expect(await ok("config", "tides-from", "harbour")).not.toContain("Tide harbour");
        await ok("config", "tides-from", "moon");
        expect(await ok("advance", "--to", "day 1, 10:00")).toContain("Tide moon - now.");
        expect(await ok("config", "tides-from", "harbour")).toContain("Tide harbour - now.");
        expect(await ok("config", "tides-harbour", "  Porto   Vecchio ")).toContain("Tide harbour Porto Vecchio now.");
        expect(await ok("advance", "--by", "1h")).toContain("Tide harbour Porto Vecchio later.");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toContain("tides-harbour: Porto Vecchio\n");
        expect(readLogFile(folder).filter((entry) => entry.type === "config-changed").at(-1)?.data).toEqual({ setting: "tides-harbour", value: "Porto Vecchio" });
        expect(await ok("config", "tides-harbour", "none")).toContain("Tide harbour - now.");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).not.toContain("tides-harbour");
    });

    it("refuse too long a text, a list, a value they have not, and one its value does not ask", async () => {
        inPlay(folder);
        const refused = async (...args: string[]): Promise<string> => (await runCommandLine(["config", ...args], context)).output;
        expect(await refused("tides-harbour", "Porto")).toContain("tides-harbour holds only with tides-from harbour");
        await ok("config", "tides-from", "harbour");
        expect(await refused("tides-harbour", "a".repeat(21))).toContain("takes at most 20 letters");
        expect(await refused("tides-harbour", "--add", "Porto")).toContain("the player's own words, at most 20 letters, or none");
        expect(await refused("tides-from", "sun")).toContain('"sun" is not a value of tides-from');
    });

    it("change from the page too, the extension done by the time it answers", async () => {
        inPlay(folder);
        await ok("advance", "--to", "day 1, 10:00");
        const session = new SessionStore();
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0], page: folder }) as Dashboard;

        try {
            const send = (body: object): Promise<Response> =>
                fetch(new URL("/api/config", dashboard.url), { method: "POST", headers: { "content-type": "application/json", "origin": new URL(dashboard.url).origin }, body: JSON.stringify(body) });
            expect((await send({ setting: "tides-from", value: "harbour" })).status).toBe(202);
            expect((await send({ setting: "tides-harbour", value: "Porto" })).status).toBe(202);
            expect((await settings()).map((one) => one.value)).toEqual(["harbour", "Porto"]);
            expect(dashboard.news().lines.join("\n")).toContain("The player set tides-from to harbour on the dashboard: a harbour gives them.");
        } finally {
            session.close();
            await dashboard.close();
        }
    });

    it("are refused with another's name, with nothing that holds before the player chooses, or with words and values together", async () => {
        expect(() => readExtension(extension("  moon: {a: {means: a, default: true}, b: {means: b}}\n"))).toThrow("settings.moon: start its name with the extension's, as tides-moon");
        expect(() => readExtension(extension("  tides-from: {a: {means: a}, b: {means: b}}\n"))).toThrow("settings.tides-from: give default: true");
        extension("  tides-from: {text: 20, b: {means: b, default: true}}\n");
        expect((await runCommandLine(["validate"], context)).output).toContain("a setting of the player's own words has no values");
        extension("  tides-from: {a: {means: a, default: true}, b: {means: b, default: true}}\n");
        expect((await runCommandLine(["validate"], context)).output).toContain("give default to one value at most");
    });

    it("come with an adventure that suggests the extension, where the campaign has it, new enough, and the player has not chosen (ADV-11)", async () => {
        const suggesting = (version: string, setup = ""): string => {
            const own = join(makeTempFolder(), "harbour");
            mkdirSync(join(own, "world", "places"), { recursive: true });
            writeFileSync(join(own, "world", "places", "Molo.md"), "---\n---\n\nUn molo.\n");
            writeFileSync(
                join(own, "adventure.yaml"),
                `title: Il molo\nabout: Un molo.\nlanguage: it\nversion: 1.0.0\nsuggests:\n  tides: {version: ${version}, why: Il mare entra in casa., note: Chiede il porto., settings: {tides-from: harbour, tides-harbour: Trieste, difficulty: brutal}}\n${setup}`,
            );
            return own;
        };

        const campaign = (): string => readFileSync(join(folder, "campaign.yaml"), "utf8");
        const before = campaign();
        context = { ...context, confirm: { ask: () => Promise.resolve("yes") } };

        const again = (text: string): void => {
            removeFolder(folder);
            mkdirSync(folder);
            writeFileSync(join(folder, "campaign.yaml"), text);
        };

        expect(await ok("package", "install", suggesting("1.0.0"))).toContain("Its author chose for the player, who changes them when they want: tides-from harbour, tides-harbour Trieste.");
        expect(campaign()).toMatch(/tides-from: harbour[\s\S]*tides-harbour: Trieste/);
        // Another setting than the extension's own is no suggestion of it.
        expect(campaign()).not.toContain("brutal");

        // What an extension does is told with what suggests it alone: the setup's answers never set it unseen.
        again(before);
        const unseen = await ok("package", "install", suggesting("2.0.0", "setup: {tides-from: harbour}\n"));
        expect(unseen).toContain("Not taken: tides-from harbour (an extension's setting goes in suggests).");
        expect(campaign()).not.toContain("tides-from");

        for (const [text, version] of [[before, "1.1.0"], [before.replace(/extensions:[\s\S]*$/, ""), "1.0.0"]]) {
            again(text);
            expect(await ok("package", "install", suggesting(version))).not.toContain("tides");
            expect(campaign()).not.toContain("tides-from");
        }
    });

    it("go out with the adventure being written, its extension suggested and not needed (ADV-11)", async () => {
        const root = makeTempFolder();
        const own: Context = { ...context, folder: root };

        const run = async (...args: string[]): Promise<void> => {
            const ran = await runCommandLine(args, own);
            expect(ran.exitCode, ran.output).toBe(0);
        };

        await run("init", "--name", "Il molo", "--kind", "writing", "--system", "fake", "--language", "it");
        appendFileSync(join(root, "campaign.yaml"), 'extensions:\n  "@rpgengine/tides": 1.0.0\n');
        await run("write", "Molo", "--type", "place", "--text", "Un molo.");
        await run("write", "Apertura", "--type", "topic", "--add", "tags=opening", "--set", "start=[[Molo]]", "--text", "Leggi [[Molo]].");
        await run("config", "adventure", "suggests: {tides: {version: 1.0.0, why: Il mare entra in casa., settings: {tides-from: harbour}}}");
        await run("package", "export");
        const { manifest } = readAdventureZip(readFileSync(join(root, "exports", "Il molo.adventure.zip")), "Il molo");
        expect(manifest.needs.extensions).toEqual({});
        expect(manifest.suggests).toEqual({ tides: { version: "1.0.0", why: "Il mare entra in casa.", settings: { "tides-from": "harbour" } } });
        removeFolder(root);
    });
});
