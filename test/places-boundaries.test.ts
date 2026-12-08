import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);
const places = "src/commands/shared/places/";

// The layers of places and the folders each may import from: a real city's data stands on the world, a town on both, the grid of a place on the world.
const layers: Record<string, string[]> = { world: ["world"], real: ["world", "real"], town: ["world", "real", "town"], grid: ["world", "grid"] };

describe("the boundaries of places", () => {
    it("lets every other file in through places/index.ts alone", () => {
        const outside = [...codeFiles("src"), ...codeFiles("test")].filter((path) => !path.startsWith(places));
        const through = outside.flatMap((path) => importsOf(path).filter((target) => target.startsWith(places) && target !== `${places}index.ts`).map((target) => `${path} imports ${target}`));
        expect(outside.length).toBeGreaterThan(100);
        expect(through).toEqual([]);
    });

    it("imports between its layers one way only, and never through its own index", () => {
        const inside = codeFiles(places.slice(0, -1)).filter((path) => path !== `${places}index.ts`);
        const wrong = inside.flatMap((path) => {
            const allowed = layers[layerOf(path)] ?? [];
            return importsOf(path).filter((target) => target.startsWith(places) && !allowed.includes(layerOf(target))).map((target) => `${path} imports ${target}`);
        });
        expect(inside.map(layerOf)).toEqual(expect.arrayContaining(Object.keys(layers)));
        expect(wrong).toEqual([]);
    });
});

/** The .ts files under a folder of the repo, as paths from its root with forward slashes. */
function codeFiles(folder: string): string[]
{
    return (readdirSync(new URL(`${folder}/`, root), { recursive: true }) as string[]).map((path) => `${folder}/${path.replaceAll("\\", "/")}`).filter((path) => /\.tsx?$/.test(path));
}

/** The files of the repo a file imports by a relative path: from "x", import "x" and import("x"). */
function importsOf(path: string): string[]
{
    const source = readFileSync(new URL(path, root), "utf8");
    return [...source.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)].map(([, imported]) => posix.join(posix.dirname(path), imported));
}

/** The layer of a file of places, its first folder; "" for a file at its top, such as environment.ts. */
function layerOf(path: string): string
{
    const rest = path.slice(places.length).split("/");
    return rest.length > 1 ? rest[0] : "";
}
