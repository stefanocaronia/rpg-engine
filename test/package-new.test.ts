// package new for a game system and an extension: the skeleton of an npm package in TypeScript, named by a title or an npm name, in an empty folder, its
// system.yaml or extension.yaml read as the engine reads them. The made packages' own tests run outside this repository, against the engine built.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { packageCommand } from "../src/commands/package/package.ts";
import { packageApi } from "../src/core/packages/declarations.ts";
import { getVersion } from "../src/core/version.ts";
import { readExtension } from "../src/extensions/index.ts";
import { systemChecks } from "../src/testing/system-checks.ts";
import { makeTempFolder, testContext } from "./support.ts";

/** Every file of a folder, by its path from it, in order. */
function filesIn(folder: string): string[]
{
    return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1).replaceAll("\\", "/")).sort();
}

/** What package new makes from this name, in a new folder of its own where the command runs: its folder and what it said. */
async function made(name: string, kind: "system" | "extension"): Promise<{ folder: string; said: string; here: string; }>
{
    const here = makeTempFolder();
    const result = await packageCommand.run({ action: "new", name, kind }, testContext(here));
    expect(result.kind).toBe("package-made");
    return { folder: result.kind === "package-made" ? result.folder : "", said: packageCommand.format(result), here };
}

function manifestOf(folder: string): Record<string, any>
{
    return JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Record<string, any>;
}

const shared = [".github/workflows/ci.yml", ".gitignore", "LICENSE.md", "README.md", "package.json", "tsconfig.json", "vitest.config.ts"];

describe("package new, a game system", () => {
    it("makes from a title a package system-<name>, in its folder, with a system.yaml that passes the engine's checks", async () => {
        const { folder, said, here } = await made("Ironsworn Starforged", "system");
        expect(folder).toBe(join(here, "system-ironsworn-starforged"));
        expect(filesIn(folder)).toEqual(
            [...shared, "instructions/play.md", "rules/Basics.md", "src/index.ts", "system.yaml", "test/system.test.ts", "world/creatures/Wolf.md"].sort(),
        );
        expect(said).toBe(
            `Made the game system Ironsworn Starforged in ${folder}: system-ironsworn-starforged on npm, played as ironsworn-starforged.\n`
                + "Next, in that folder: npm install, then npm test, which builds it and runs its tests.\n"
                + `Then, in a campaign's folder, rpg package install "${folder}" puts it on this computer for a new campaign: its setup offers it, `
                + "or rpg init <folder> --system ironsworn-starforged makes one that plays it.",
        );

        const checks = systemChecks(folder);
        expect(checks).toMatchObject({ name: "ironsworn-starforged", pages: 1, chapters: 4, unread: [], names: [], unquoted: [], bases: [], declarations: [], rules: [], values: [] });
        expect(checks).toMatchObject({ undeclared: [], pictures: [], theme: [] });
        expect(checks.attribution).toContain("Ironsworn Starforged, by its author");
        expect(readFileSync(join(folder, "src", "index.ts"), "utf8")).toContain('name: "ironsworn-starforged-roll"');
        expect(readFileSync(join(folder, "test", "system.test.ts"), "utf8")).toContain('testCampaign({ system: "ironsworn-starforged", systems: [repository] })');
    });

    it("names in package.json the package API and this engine's version, and ships only what it needs", async () => {
        const { folder } = await made("Starforged", "system");
        const manifest = manifestOf(folder);
        expect(manifest).toMatchObject({ name: "system-starforged", version: "0.1.0", type: "module", main: "dist/index.js", license: "MIT", engines: { node: ">=24" } });
        expect(manifest["rpg-engine"]).toEqual({ kind: "system", api: packageApi });
        expect(manifest.keywords).toEqual(["rpg-engine-package", "rpg-engine"]);
        expect(manifest.files).toEqual(["dist", "system.yaml", "rules", "world", "instructions", "LICENSE.md", "README.md"]);
        expect(manifest.scripts).toEqual({ build: "tsc", test: "npm run build && vitest run" });
        expect(manifest.devDependencies["rpg-engine"]).toBe(`^${getVersion()}`);
    });

    it("keeps an npm name as given, scoped or not, its name what follows system-, its title made from it", async () => {
        const scoped = await made("@me/system-sky-high", "system");
        expect(scoped.folder).toBe(join(scoped.here, "system-sky-high"));
        expect(manifestOf(scoped.folder).name).toBe("@me/system-sky-high");
        expect(systemChecks(scoped.folder).name).toBe("sky-high");
        expect(readFileSync(join(scoped.folder, "system.yaml"), "utf8")).toContain("\ntitle: Sky High\n");
        expect((await made("system-dune", "system")).said).toContain("system-dune on npm, played as dune.");
    });
});

describe("package new, an extension", () => {
    it("makes from a title a package of its name, with an extension.yaml the engine reads and commands named as it", async () => {
        const { folder, said, here } = await made("Tide Clock", "extension");
        expect(folder).toBe(join(here, "tide-clock"));
        expect(filesIn(folder)).toEqual([...shared, "extension.yaml", "instructions/play.md", "src/index.ts", "test/extension.test.ts"].sort());
        expect(said).toBe(
            `Made the extension Tide Clock in ${folder}: tide-clock on npm, its commands tide-clock and tide-clock-advance.\n`
                + "Next, in that folder: npm install, then npm test, which builds it and runs its tests.\n"
                + `Then, in a campaign's folder, rpg package install "${folder}" adds it to the campaign, its code from the dist/ the build made.`,
        );

        const extension = readExtension(folder);
        expect(extension).toMatchObject({ name: "tide-clock", package: "tide-clock", version: "0.1.0", title: "Tide Clock", language: "en", code: join(folder, "dist/index.js") });
        expect(extension.widgets).toEqual([{ name: "clock", title: "Clock", icon: "clock", place: "side", order: 0 }]);
        expect(Object.keys(extension.parts)).toEqual(["play"]);
        expect(manifestOf(folder)["rpg-engine"]).toEqual({ kind: "extension", api: packageApi });
        expect(manifestOf(folder).files).toEqual(["dist", "extension.yaml", "instructions", "LICENSE.md", "README.md"]);
        expect(readFileSync(join(folder, "src", "index.ts"), "utf8")).toContain('name: "tide-clock-advance"');
    });

    it("keeps a scoped npm name, its commands named by what follows the scope", async () => {
        const { folder, said } = await made("@me/sky-bell", "extension");
        expect(said).toContain("@me/sky-bell on npm, its commands sky-bell and sky-bell-advance.");
        expect(readExtension(folder)).toMatchObject({ name: "sky-bell", package: "@me/sky-bell", title: "Sky Bell" });
    });
});

describe("package new, refused", () => {
    it("refuses a name that names no package, a system's npm name without system-, and a folder that is not empty", async () => {
        const context = testContext(makeTempFolder());

        for (const [name, kind] of [["@Me/x", "extension"], ["@me/", "system"], ["9 Lives", "extension"], ["!!!", "system"], ["@me/dune", "system"], ["@me/system-", "system"], ["tide_clock", "extension"]] as const) {
            await expect(packageCommand.run({ action: "new", name, kind }, context), name).rejects.toMatchObject({ code: "bad-name", values: { name } });
        }

        await expect(packageCommand.run({ action: "new", name: "@dune/dune", kind: "system" }, context)).rejects.toThrow(
            "A game system's npm name ends in system- and its name, as @dune/system-dune: the engine plays it by what follows system-. Give that, or a title. Nothing changed.",
        );
        await expect(packageCommand.run({ action: "new", name: "@me/system-", kind: "system" }, context)).rejects.toThrow("@me/system- has no name after system-");
        const full = makeTempFolder();
        writeFileSync(join(full, "notes.txt"), "");
        await expect(packageCommand.run({ action: "new", name: "Taken", kind: "extension", folder: full }, context)).rejects.toMatchObject({ code: "folder-not-empty", values: { name: full } });
        await expect(packageCommand.run({ action: "new", name: "Taken", kind: "extension", folder: join(full, "notes.txt") }, context)).rejects.toThrow("is a file");
        expect(readdirSync(full)).toEqual(["notes.txt"]);
        await expect(packageCommand.run({ action: "list", kind: "system" }, context)).rejects.toMatchObject({ code: "kind-without-new" });
    });

    it("refuses a name the engine would refuse once installed: a game system's taken, an engine's command, rpg-engine itself", async () => {
        const here = makeTempFolder();
        const context = testContext(here);

        for (const [name, kind] of [["Free", "system"], ["Roll", "extension"], ["Scene", "extension"], ["RPG Engine", "extension"]] as const) {
            await expect(packageCommand.run({ action: "new", name, kind }, context), name).rejects.toMatchObject({ code: "name-taken" });
        }

        expect(readdirSync(here)).toEqual([]);
    });

    it("takes a bare word in lowercase as a game system's title, and a title on one line", async () => {
        const { said } = await made("starforged", "system");
        expect(said).toContain("system-starforged on npm, played as starforged.");
        const { folder } = await made("Tide\nBell", "extension");
        expect(readExtension(folder)).toMatchObject({ name: "tide-bell", title: "Tide Bell" });
    });

    it("works outside a campaign, from the command line", async () => {
        const here = makeTempFolder();
        const ran = await runCommandLine(["package", "new", "Starforged", "--kind", "system"], testContext(here));
        expect(ran).toMatchObject({ exitCode: 0 });
        expect(ran.output).toContain(`Made the game system Starforged in ${join(here, "system-starforged")}`);
    });
});
