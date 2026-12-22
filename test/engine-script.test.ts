// The engine starts itself again by its own command line (T-579): never by the script that started this process, nor with that script's own code.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { engineScript } from "../src/core/engine-script.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

const source = fileURLToPath(new URL("../src/", import.meta.url));

describe("the engine's own command line", () => {
    let folder: string;

    beforeEach(() => {
        folder = makeTempFolder();
    });

    afterEach(() => removeFolder(folder));

    // A program that imports the engine, as a tool or a probe does, and says what the engine would start.
    const program = `import { engineArguments, lastingEngineArguments } from ${JSON.stringify(new URL("../src/core/engine-script.ts", import.meta.url).href)};`
        + `console.log(JSON.stringify([engineArguments("launcher"), lastingEngineArguments("open")]));`;

    const said = (...args: string[]): unknown => {
        const run = spawnSync(process.execPath, ["--no-warnings", ...args], { encoding: "utf8" });
        expect(run.stderr).toBe("");
        return JSON.parse(run.stdout);
    };

    it("is this engine's file, which is there", () => {
        expect(engineScript).toBe(join(source, "cli", "cli.ts"));
        expect(readFileSync(engineScript, "utf8")).toContain("#!/usr/bin/env node");
    });

    it("is what another program's script starts, never that script again", () => {
        const script = join(folder, "probe.mjs");
        writeFileSync(script, program);
        expect(said(script)).toEqual([[engineScript, "launcher"], [engineScript, "open"]]);
    });

    it("is what code given with -e starts, without that code", () => {
        expect(said("--input-type=module", "-e", program)).toEqual([[engineScript, "launcher"], [engineScript, "open"]]);
    });

    it("is the only way the source names it: no process started by process.argv[1]", () => {
        const named = (readdirSync(source, { recursive: true }) as string[]).filter((path) => /\.tsx?$/.test(path) && readFileSync(join(source, path), "utf8").includes("process.argv[1]"));
        expect(named.map((path) => path.replaceAll("\\", "/"))).toEqual(["core/engine-script.ts"]);
    });
});
