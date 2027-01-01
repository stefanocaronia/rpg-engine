// The dashboard's style sheet as a theme's author meets it (docs/dashboard-style.md): every custom property it reads declared, a theme's hooks once in
// tokens.css with no second default at the parts, what the page's code sets named --live-, no colour, corner, transition, size of the words or shadow written by
// hand in a part or a page, the soft grounds mixed as the theme check measures them, and the parts the guide names present.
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
// The sheets that draw figures, whose words are in the drawing's own units: the maps, and a token's number.
const drawings = ["pages/world.css", "pages/place-map.css", "parts/token.css"];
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

    // What is left to a hand: a sign in proportion to the words beside it (em), a drawing's own units, a size past the scale's greatest, as a roll's total, and
    // the story's, which its scale multiplies.
    it("sizes its words by the scale's tokens", () => {
        const greatest = parseFloat(tokenValues.get("--text-display") ?? "");
        const sized = partDeclarations().filter(({ property, value, file }) =>
            /^font(-size)?$/.test(property) && byHand(value).some((word) => {
                const [, size, unit] = /^([\d.]+)(rem|px|pt|vw|%)(?:\/|$)/.exec(word) ?? [];
                return size !== undefined && !(unit === "px" && drawings.includes(file)) && !(unit === "rem" && Number(size) > greatest);
            })
        );
        expect(greatest).toBeGreaterThan(1);
        expect(sized.map(said)).toEqual([]);
    });

    // A drawing's own units are for what is drawn: a word of the page's, even one laid over the drawing, grows with the reader's own size (T-638).
    it("sizes in a drawing's units only what is drawn, never an element of the page's", () => {
        const drawn = new Set(["g", "svg", "text", "textPath", "tspan"]);
        const written = new Set(
            [...pageCode.matchAll(/<([a-z][a-zA-Z0-9]*)\s[^<]*?\bclass=(?:"([^"]*)"|\{([^}]*)\})/g)]
                .filter(([, tag]) => !drawn.has(tag))
                .flatMap(([, , plain, code]) => (plain ?? [...code.matchAll(/["`]([^"`]*)/g)].map((match) => match[1]).join(" ")).split(/\s+/)),
        );
        const sized = sheets.filter((sheet) => drawings.includes(sheet.file)).flatMap(({ file, text }) =>
            [...text.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
                .filter(([, , body]) => /(?<![-\w])font(-size)?\s*:[^;]*\dpx/.test(body))
                .flatMap(([, selectors]) => selectors.split(",").map((selector) => selector.trim().split(/[\s>+~]+/).at(-1) ?? ""))
                .filter((last) => last.includes(".") && [...last.matchAll(/\.([a-z][a-z0-9-]*)/g)].every((match) => written.has(match[1])))
                .map((last) => `${file}: ${last}`)
        );
        expect(written.has("map-credit")).toBe(true);
        expect(sized).toEqual([]);
    });

    // In place stay only lines, rings and the edge of a small drawn thing, blurred 3px at most, of a token's colour or plain black or white.
    it("casts no shadow by hand: a wide one is a token or a custom property of the part that draws with it, the inner line of 1px --line-inside", () => {
        const cast = partDeclarations().filter(({ property, value }) => /shadow$|^filter$/.test(property) && shadowsOf(value).some((shadow) => shadow.blur > 3 || shadow.insideLine || shadow.tinted));
        expect(cast.map(said)).toEqual([]);
        expect(shadowsOf("0 14px 32px -12px var(--ink), inset 0 0 0 1px rgb(42 29 16 / 0.4)")).toEqual([{ blur: 32, insideLine: false, tinted: false }, { blur: 0, insideLine: true, tinted: true }]);
        expect(shadowsOf("drop-shadow(0 12px 8px rgb(0 0 0 / 0.4))")).toEqual([{ blur: 8, insideLine: false, tinted: false }]);
    });

    // The app goes first, then the model's name is cut; its level, the memory and Disconnect stay whole, and nothing stands over them (T-695).
    it("lets only the model's name shrink under the chat's words", () => {
        const chat = sheets.find((sheet) => sheet.file === "pages/chat.css")?.text ?? "";
        const said = (selector: string): string => [...chat.matchAll(/([^{};]+)\{([^{}]*)\}/g)].filter(([, all]) => all.split(",").some((one) => one.trim() === selector)).map(([, , body]) => body).join("");
        expect(said(".model-switch .model-name")).toMatch(/min-width: 0;[^]*overflow: hidden;[^]*text-overflow: ellipsis;[^]*flex: 0 1 auto;/);
        expect(said(".model-switch")).toMatch(/min-width: 0;[^]*max-width: 100%;/);
        expect(said(".model-switch .model-effort")).toMatch(/flex: none;/);
        expect(said(".chat-plays")).toMatch(/min-width: 0;[^]*overflow: hidden;/);
        expect(said(".chat-plays.changes")).not.toContain("overflow");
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

describe("the coin of a portrait", () => {
    it("cuts a photo taller or wider than square to itself, on the page and on the maps, never stretched by it nor banded", () => {
        const token = /\n\s*\.token \{([^}]*)\}/.exec(sheets.find((sheet) => /parts.token\.css$/.test(sheet.file))?.text ?? "")?.[1] ?? "";
        expect(token).toContain("grid-template: 100% / 100%;");

        for (const file of ["place/tokens.tsx", "world/map/drawing.tsx"]) {
            const pictures = readFileSync(join(root, "src/dashboard", file), "utf8").match(/<image\b[^]*?\/>/g) ?? [];
            expect(pictures.length, file).toBeGreaterThan(0);
            pictures.forEach((picture) => expect(picture, file).toContain('preserveAspectRatio="xMidYMid slice"'));
        }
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

/** Each shadow of a value: how wide its blur, in pixels, whether it is the inner line of 1px, and whether its colour is an rgb() neither black nor white. */
function shadowsOf(value: string): { blur: number; insideLine: boolean; tinted: boolean; }[]
{
    const plain = value.replace(/rgb\(\s*(\d+) (\d+) (\d+)[^)]*\)/g, (_all, ...parts) => (["0 0 0", "255 255 255"].includes(parts.slice(0, 3).join(" ")) ? "§" : "tinted"));
    let left = plain;

    for (let before = ""; before !== left;) {
        before = left;
        left = left.replace(/(?:var|calc|color-mix|light-dark)\([^()]*\)/g, "§").replace(/drop-shadow\(([^()]*)\)/g, "$1,");
    }

    return left.split(",").map((each) => each.trim()).filter((each) => each !== "").map((each) => ({
        blur: parseFloat(each.replace("inset ", "").split(/\s+/)[2] ?? "") || 0,
        insideLine: each.startsWith("inset 0 0 0 1px"),
        tinted: each.includes("tinted"),
    }));
}

/** The words of a value written by hand: what is left without its var() and the calc() or clamp() made of them. */
function byHand(value: string): string[]
{
    let left = value;

    for (let before = ""; before !== left;) {
        before = left;
        left = left.replace(/var\([^()]*\)/g, "§").replace(/(?:calc|clamp)\([^()]*\)/g, (sum) => (sum.includes("§") ? "§" : sum));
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
