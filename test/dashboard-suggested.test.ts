// What the Packages page says of an extension an adventure of the campaign suggests (ADV-11): told with who suggests it while the campaign has it not, and how it
// was set once the player adds it.
import { strToU8, zipSync } from "fflate";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { type Dashboard, startDashboard } from "../src/server/dashboard/index.ts";
import { makeTempFolder, removeFolder, testContext } from "./support.ts";

const declared = "title: the tides\nabout: the sea rises and falls\nlanguage: en\nsettings:\n  tides-of:\n    about: whose\n    dice: {means: dice, default: true}\n    real sea: {means: real, player: it sees your address}\n";

let folder: string;
let context: Context;
let dashboard: Dashboard;
let session: SessionStore;

beforeEach(async () => {
    folder = makeTempFolder();
    const modules = join(makeTempFolder(), "node_modules");
    const from = makeTempFolder();
    mkdirSync(modules, { recursive: true });
    writeFileSync(join(from, "package.json"), JSON.stringify({ name: "@rpgengine/tides", version: "1.0.0", "rpg-engine": { kind: "extension", api: 33 } }));
    writeFileSync(join(from, "extension.yaml"), declared);
    context = {
        ...testContext(folder),
        extensionFolders: [modules],
        // The player's yes to a .zip outside the campaign.
        confirm: { ask: () => Promise.resolve("yes") },
        packages: {
            describe: () => Promise.resolve({ name: "@rpgengine/tides", version: "1.0.0", kind: "extension", api: 33 }),
            install: () => {
                cpSync(from, join(modules, "@rpgengine", "tides"), { recursive: true });
                return Promise.resolve(undefined);
            },
            uninstall: () => Promise.resolve(undefined),
            search: () => Promise.resolve([]),
            texts: () => Promise.resolve({ texts: { "extension.yaml": declared } }),
        },
    };
    const zip = join(makeTempFolder(), "mill.zip");
    const manifest = "title: The Mill\nabout: A mill.\nlanguage: en\nversion: 1.0.0\nsuggests: {tides: {version: 1.0.0, why: The river is the sea's., settings: {tides-of: real sea}}}\n";
    writeFileSync(zip, zipSync({ "adventure.yaml": strToU8(manifest), "world/places/Mill.md": strToU8("---\n---\n\nA mill.\n") }));
    await runCommandLine(["init", "--name", "Mill", "--language", "en", "--system", "free"], context);
    const installed = await runCommandLine(["package", "install", zip], context);
    expect(installed.exitCode, installed.output).toBe(0);
    session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
    const started = await startDashboard({ ...context, files: session }, session, { ports: [0] });

    if (started === undefined) {
        throw new Error("The dashboard did not start.");
    }

    dashboard = started;
});

afterEach(async () => {
    await dashboard.close();
    session.close();
    removeFolder(folder);
});

it("tells it with who suggests it until the campaign has it, then how it was set", async () => {
    const suggested = async (): Promise<unknown> => (await (await fetch(`${dashboard.url}/api/suggested`)).json() as { suggested: unknown; }).suggested;
    expect(await suggested()).toMatchObject([{ by: "The Mill", title: "tides", why: "The river is the sea's.", says: ["it sees your address"], source: "@rpgengine/tides@1.0.0" }]);

    const added = await fetch(`${dashboard.url}/api/add`, { method: "POST", headers: { "Origin": dashboard.url, "Content-Type": "application/json" }, body: JSON.stringify({ source: "@rpgengine/tides@1.0.0" }) });
    expect([added.status, await added.json()]).toEqual([202, { kind: "extension", suggested: { by: "The Mill", set: ["tides-of real sea"] } }]);
    expect(await suggested()).toEqual([]);
});
