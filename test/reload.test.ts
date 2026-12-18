// A package's code loaded anew in one process: a new query on its entry loads every file of its folder again, never the entry over the old ones (T-538).
// Node's own loader keeps the modules, not vitest's: the imports run in a process of their own.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { makeTempFolder } from "./support.ts";

describe("importAnew", () => {
    it("loads the entry's own files again under its new query, and leaves a file outside its folder as first loaded", () => {
        const folder = makeTempFolder();
        const own = join(folder, "package", "dist");
        mkdirSync(own, { recursive: true });
        writeFileSync(join(folder, "shared.js"), "export const loads = (globalThis.sharedLoads = (globalThis.sharedLoads ?? 0) + 1);\n");
        writeFileSync(join(own, "index.js"), 'import { said } from "./deep/say.js";\nimport { loads } from "../../shared.js";\nexport default () => `${said}, shared loaded ${loads}`;\n');
        mkdirSync(join(own, "deep"));
        writeFileSync(join(own, "deep", "say.js"), 'export const said = "old";\n');
        const script = join(folder, "run.mjs");
        const reload = pathToFileURL(join(process.cwd(), "src", "core", "reload.ts")).href;
        const entry = pathToFileURL(join(own, "index.js")).href;
        writeFileSync(
            script,
            [
                `import { writeFileSync } from "node:fs";`,
                `const { importAnew } = await import(${JSON.stringify(reload)});`,
                `const load = async (query) => (await importAnew(${JSON.stringify(entry)} + query, ${JSON.stringify(join(folder, "package"))})).default();`,
                `const first = await load("?installs=0");`,
                `writeFileSync(${JSON.stringify(join(own, "deep", "say.js"))}, 'export const said = "new";\\n');`,
                `console.log(JSON.stringify([first, await load("?installs=1"), await load("?installs=1")]));`,
            ].join("\n"),
        );

        const ran = spawnSync(process.execPath, ["--no-warnings", script], { encoding: "utf8" });

        expect(ran.stderr).toBe("");
        expect(JSON.parse(ran.stdout)).toEqual(["old, shared loaded 1", "new, shared loaded 1", "new, shared loaded 1"]);
    });
});
