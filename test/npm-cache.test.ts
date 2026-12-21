// npm past a cache of its own that is broken (T-552): a command that fails naming _cacache runs once more with a new, empty cache, which is taken away
// after; any other failure is as npm gave it. npm is a fake here.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { npmEngine, npmPackages } from "../src/packages/index.ts";
import type { NpmRun } from "../src/packages/npm.ts";
import { makeTempFolder } from "./support.ts";

// What npm said on a player's computer when its cache kept an index entry whose content was gone.
const broken: NpmRun = {
    code: 1,
    out: JSON.stringify({
        error: {
            code: "ENOENT",
            summary: "Invalid response body while trying to fetch https://registry.npmjs.org/@rpgengine%2fweather: ENOENT: no such file or directory, "
                + "stat 'C:\\Users\\player\\AppData\\Local\\npm-cache\\_cacache\\content-v2\\sha512\\7c\\e1\\0123'",
        },
    }),
    errors: "",
};
const busy: NpmRun = { code: 1, out: JSON.stringify({ error: { code: "EBUSY", summary: "resource busy" } }), errors: "" };
const done: NpmRun = { code: 0, out: "{}", errors: "" };

/** npm giving these answers in turn, the last one ever after, with what it was asked and the folders it was given as its cache. */
function npmGiving(answers: NpmRun[], asked: string[], caches: string[] = []): (args: string) => Promise<NpmRun>
{
    return (args) => {
        const cache = /--cache "([^"]*)"/.exec(args);

        if (cache !== null) {
            caches.push(cache[1]);
        }

        asked.push(args.replace(/"[^"]*"/g, "<folder>"));
        return Promise.resolve(answers[Math.min(asked.length, answers.length) - 1]);
    };
}

describe("npm past a broken cache", () => {
    it("installs a package once more with a new, empty cache when npm fails naming its own, and takes that cache away after", async () => {
        const [asked, caches]: string[][] = [[], []];
        const packages = npmPackages(makeTempFolder(), npmGiving([broken, done], asked, caches));
        expect(await packages.install("@rpgengine/weather")).toBeUndefined();
        const install = "install --prefix <folder> @rpgengine/weather --install-links=true --ignore-scripts --save-exact --no-audit --no-fund --json --loglevel=error";
        expect(asked).toEqual([install, `${install} --cache <folder>`]);
        expect(caches).toHaveLength(1);
        expect(existsSync(caches[0])).toBe(false);
    });

    it("runs once a command that fails for anything else, and never a third time when the new cache fails too", async () => {
        const asked: string[] = [];
        expect(await npmPackages(makeTempFolder(), npmGiving([busy], asked)).install("@rpgengine/weather")).toBe("npm said: EBUSY, resource busy");
        expect(asked).toHaveLength(1);

        const [again, caches]: string[][] = [[], []];
        const stillBusy = npmPackages(makeTempFolder(), npmGiving([broken, busy, done], again, caches));
        expect(await stillBusy.install("@rpgengine/weather")).toBe("npm said: EBUSY, resource busy");
        expect(again).toHaveLength(2);
        expect(existsSync(caches[0])).toBe(false);
    });

    it("updates the engine past a broken cache too", async () => {
        const [asked, caches]: string[][] = [[], []];
        expect(await npmEngine(makeTempFolder(), npmGiving([broken, done], asked, caches)).update("1.2.3")).toBeUndefined();
        const install = "install -g rpg-engine@1.2.3 --no-audit --no-fund --json --loglevel=error";
        expect(asked).toEqual([install, `${install} --cache <folder>`]);
        expect(existsSync(caches[0])).toBe(false);
    });
});
