// The dashboard's style sheet as a theme's author meets it (docs/dashboard-style.md): every custom property it reads declared, a theme's hooks once in
// tokens.css with no second default at the parts, what the page's code sets named --live-, no colour, corner or transition written by hand in a part or a
// page, the soft grounds mixed as the theme check measures them, and the parts the guide names present.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pageMixes } from "../src/themes/index.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const styleFolder = join(root, "src/dashboard/style");
const sheets = filesIn(styleFolder, /\.css$/).map((file) => ({ file, text: withoutComments(readFileSync(join(styleFolder, file), "utf8")) }));
const pageCode = filesIn(join(root, "src/dashboard"), /\.tsx?$/).map((file) => readFileSync(join(root, "src/dashboard", file), "utf8")).join("\n");
const tokens = sheets.find((sheet) => sheet.file === "tokens.css")?.text ?? "";
const tokenValues = new Map([...tokens.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm)].map((match) => [match[1], match[2].trim()]));
const declaredAnywhere = new Set(sheets.flatMap((sheet) => [...sheet.text.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1])));
// What the engine writes for a theme beyond tokens.css's names: the guarantees' colours of /api/theme.
const writtenByTheEngine = /^--guard-/;
// What the page's code sets inline on an element, as { "--fill": share }: a part's input from its caller, or a measure named --live-.
const setInline = new Set([...pageCode.matchAll(/["'`](--[a-z0-9-]+)["'`]\s*:/g)].map((match) => match[1]));

describe("the custom properties of the dashboard's style sheet", () => {
    it("ends each declaration with its semicolon: a lost one joins it to the next, and the browser drops both without a word", () => {
        const joined = sheets.flatMap(({ file, text }) =>
            [...text.replace(/"[^"]*"/g, '""').matchAll(/(?<=[;{}]\s*)([\w-]+)\s*:([^;{}]*)(?=[;}])/g)]
                .filter(([, , value]) => /[\w-]+\s*:|\)[a-z]/i.test(value.replace(/url\([^)]*\)/g, "")))
                .map(([, property, value]) => `${file}: ${property}: ${value.trim()}`)
        );
        expect(joined).toEqual([]);
    });

    it("reads only what a sheet declares, what the page's code measures as --live-, or a part's input its caller sets", () => {
        const undeclared = reads().filter((read) => !declaredAnywhere.has(read.name) && !read.name.startsWith("--live-") && !setInline.has(read.name) && !writtenByTheEngine.test(read.name));
        expect(undeclared.map(where)).toEqual([]);
    });

    it("names --live- what the page's code measures and sets, and reads each the code sets", () => {
        const measured = new Set([...pageCode.matchAll(/(?:set|remove)Property\(\s*["'`](--[a-z0-9-]+)["'`]/g)].map((match) => match[1]));
        const read = new Set(reads().map((each) => each.name));
        expect([...measured].filter((name) => !name.startsWith("--live-"))).toEqual([]);
        expect([...read].filter((name) => name.startsWith("--live-") && !measured.has(name) && !setInline.has(name))).toEqual([]);
        expect([...measured, ...setInline].filter((name) => !read.has(name))).toEqual([]);
    });

    it("gives a theme's hook its default once, in tokens.css; a hook left initial keeps each part's own", () => {
        const second = reads().filter((read) => read.fallback && tokenValues.has(read.name) && tokenValues.get(read.name) !== "initial");
        expect(second.map(where)).toEqual([]);
    });

    it("mixes the accent's soft grounds and the cells as the theme check measures their contrast", () => {
        // The first mix declared: Lantern's root trades --chosen-ground's for a tint of its own, which a theme sets back to this one.
        const share = (name: string): number => Number(new RegExp(`${name}\\s*:[^;]*?color-mix\\([^;]*?(\\d+)%`).exec(tokens)?.[1]);
        expect(share("--chosen-ground") / 100).toBe(pageMixes.chip[2]);
        expect(share("--chosen-ground") / 100).toBe(pageMixes["open-row"][2]);
        expect(share("--chosen-ground")).toBeGreaterThan(share("--tinted"));
        expect(share("--cell") / 100).toBe(pageMixes.cell[2]);
    });
});

describe("the values of the parts and the pages", () => {
    // A shade of black or white with its alpha, in a shadow or a highlight, is light on the thing, not one of its colours: rgb() stays allowed.
    it("writes no colour by hand: each is a token or a custom property of a part's own palette", () => {
        const colours = partDeclarations().filter(({ property, value }) => !property.startsWith("mask") && /#[0-9a-f]{3,8}\b/i.test(value));
        expect(colours.map(said)).toEqual([]);
    });

    it("rounds a corner by the scale's tokens, a circle (50%) or a pill's ends (999px)", () => {
        const corners = partDeclarations().filter(({ property, value }) => /radius$/.test(property) && byHand(value).some((word) => !["0", "50%", "999px", "inherit"].includes(word)));
        expect(corners.map(said)).toEqual([]);
    });

    it("times a transition by the motion's tokens", () => {
        const timed = partDeclarations().filter(({ property, value }) => property.startsWith("transition") && byHand(value).some((word) => /^\d*\.?\d+m?s$/.test(word) && word !== "0s"));
        expect(timed.map(said)).toEqual([]);
    });

    it("has every part the guide names", () => {
        const guide = readFileSync(join(root, "docs/dashboard-style.md"), "utf8");
        const parts = guide.slice(guide.indexOf("## 2. Parts"), guide.indexOf("## 3."));
        const named = [...new Set([...parts.matchAll(/`\.([a-z][a-z0-9-]*)`/g)].map((match) => match[1]))];
        const all = sheets.map((sheet) => sheet.text).join("\n");
        expect(named.length).toBeGreaterThan(10);
        expect(named.filter((name) => !new RegExp(`\\.${name}(?![a-z0-9-])`).test(all))).toEqual([]);
    });
});

/** Every var() of the sheets: the name it reads, whether it gives a default, and the file. */
function reads(): { name: string; fallback: boolean; file: string; }[]
{
    return sheets.flatMap((sheet) => [...sheet.text.matchAll(/var\(\s*(--[a-z0-9-]+)\s*(,)?/g)].map((match) => ({ name: match[1], fallback: match[2] !== undefined, file: sheet.file })));
}

/** The declarations of parts/ and pages/ other than custom properties, in their files. */
function partDeclarations(): { property: string; value: string; file: string; }[]
{
    return sheets
        .filter((sheet) => /^(parts|pages)\//.test(sheet.file))
        .flatMap((sheet) => [...sheet.text.matchAll(/(?<![-\w])([a-z][a-z-]*)\s*:\s*([^;{}]+);/g)].map((match) => ({ property: match[1], value: match[2].trim(), file: sheet.file })));
}

/** The words of a value written by hand: what is left without its var() and the calc() made of them. */
function byHand(value: string): string[]
{
    let left = value;

    for (let before = ""; before !== left;) {
        before = left;
        left = left.replace(/var\([^()]*\)/g, "§").replace(/calc\([^()]*\)/g, (sum) => (sum.includes("§") ? "§" : sum));
    }

    return left.split(/[\s,]+/).filter((word) => word !== "" && word !== "§");
}

function where(read: { name: string; file: string; }): string
{
    return `${read.file}: ${read.name}`;
}

function said(declaration: { property: string; value: string; file: string; }): string
{
    return `${declaration.file}: ${declaration.property}: ${declaration.value}`;
}

function filesIn(folder: string, ending: RegExp): string[]
{
    return (readdirSync(folder, { recursive: true }) as string[]).map((file) => file.replaceAll("\\", "/")).filter((file) => ending.test(file));
}

function withoutComments(text: string): string
{
    return text.replace(/\/\*[\s\S]*?\*\//g, "");
}
