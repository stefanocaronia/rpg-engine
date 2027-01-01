// The game master's avatars (D-662): avatar.yaml read and checked, each problem a line with its fix; a living drawing read by our own strict reader and held
// to the allow-list, the first wall, against a table of attacks and property tests; what the page gets, a tree of allow-listed names and CSS written anew.
import * as fc from "fast-check";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { readDeclarations, readSheet, valueProblem } from "../src/avatars/drawing/css.ts";
import { marksOf } from "../src/avatars/drawing/marks.ts";
import { readXml } from "../src/avatars/drawing/xml.ts";
import { avatarFilesNamed, avatarTemplate, drawingAttributes, drawingSent, drawingTags, readAvatar, readDrawing, robotAvatar, robotFolder, sentAttributes } from "../src/avatars/index.ts";
import type { DrawingChild, DrawingNode } from "../src/avatars/index.ts";
import { pictureSize } from "../src/avatars/pictures.ts";
import { moods } from "../src/core/mood.ts";
import { moods as pageMoods } from "../src/dashboard/data.ts";
import { avatarAttributes, avatarTags } from "../src/dashboard/shell/avatar-names.ts";
import { makeTempFolder } from "./support.ts";

const robot = readFileSync(join(robotFolder, "avatar.svg"), "utf8");
const square = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle r="3"/></svg>';

/** A drawing of these elements, without moods, read as a small one is. */
function read(inner: string, rootAttributes = ""): ReturnType<typeof readDrawing>
{
    return readDrawing(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"${rootAttributes}>${inner}</svg>`, "a.svg", { moods: false, imageProblem: () => undefined });
}

/** The problems of a drawing, or none when it passes. */
function problemsOf(inner: string, rootAttributes = ""): string[]
{
    const reading = read(inner, rootAttributes);
    return "problems" in reading ? reading.problems : [];
}

/** The header of a PNG of this size, all pictureSize reads. */
function png(width: number, height: number): Buffer
{
    const bytes = Buffer.alloc(33);
    Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(bytes);
    bytes.writeUInt32BE(width, 16);
    bytes.writeUInt32BE(height, 20);
    return bytes;
}

/** A folder of these files; its path. */
function folderOf(files: Record<string, string | Buffer>): string
{
    const folder = makeTempFolder();

    for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), content);
    }

    return folder;
}

/** An avatar.yaml of pictures, each mood the file `over` gives it, else m.svg. */
function pictures(over: Record<string, string> = {}): string
{
    return `name: Masks\nmoods:\n${moods.map((mood) => `  ${mood}: ${over[mood] ?? "m.svg"}`).join("\n")}\n`;
}

/** Every element of a sent tree, the root first. */
function nodesOf(node: DrawingNode): DrawingNode[]
{
    return [node, ...(node.children ?? []).flatMap((child: DrawingChild) => ("text" in child ? [] : nodesOf(child)))];
}

describe("an avatar.yaml read and checked", () => {
    const living = (rest = ""): string => `name: Wizard\ndrawing: a.svg\n${rest}`;
    const cases: [string, Record<string, string | Buffer>, string[]][] = [
        ["an unknown key", { "avatar.yaml": living("colour: red\n"), "a.svg": robot }, [
            'unknown key "colour"; an avatar.yaml gives name, version, engine, description, drawing or moods, small and asleep',
        ]],
        ["no name", { "avatar.yaml": "drawing: a.svg\n", "a.svg": robot }, ["name: missing; give the avatar's name, as name: Old Wizard"]],
        ["both forms", { "avatar.yaml": `${living()}${pictures().replace("name: Masks\n", "")}`, "a.svg": robot, "m.svg": square }, [
            "drawing and moods are both given; an avatar is a living drawing or a picture for each mood, never both: keep one",
        ]],
        ["neither form", { "avatar.yaml": "name: Wizard\n" }, [
            "neither drawing nor moods is given; give drawing: avatar.svg for a living drawing, or moods: with a picture for each of the 13 moods",
        ]],
        ["a mood missing", { "avatar.yaml": pictures().replace("  sad: m.svg\n", ""), "m.svg": square }, [
            `moods.sad: missing; an avatar of pictures gives one for each of the 13 moods: ${moods.join(", ")}`,
        ]],
        ["a mood unknown", { "avatar.yaml": `${pictures()}  bored: m.svg\n`, "m.svg": square }, [`moods: unknown key "bored"; the moods are ${moods.join(", ")}`]],
        ["engine as a number", { "avatar.yaml": living("engine: 0.6\n"), "a.svg": robot }, [
            'engine: engine is written in quotes, as engine: "0.59": without them YAML reads 0.60 as the number 0.6',
        ]],
        ["engine as a range", { "avatar.yaml": living('engine: ">=0.6"\n'), "a.svg": robot }, ['engine: engine is the lowest rpg-engine version, such as "0.59", not a range']],
        ["a web address", { "avatar.yaml": "name: X\ndrawing: https://example.com/a.svg\n" }, [
            'drawing: "https://example.com/a.svg" must be a file of the avatar\'s folder, such as moods/happy.webp; an avatar never reaches the web',
        ]],
        ["a file outside its folder", { "avatar.yaml": "name: X\ndrawing: ../a.svg\n" }, ['drawing: "../a.svg" must be a file of the avatar\'s folder, written from it, such as moods/happy.webp']],
        ["a drawing that is no SVG", { "avatar.yaml": "name: X\ndrawing: a.png\n", "a.png": png(512, 512) }, ['drawing: "a.png" must be an .svg file']],
        ["a file too heavy", { "avatar.yaml": living(), "a.svg": robot.replace("</svg>", `<desc>${"x".repeat(1_000_001)}</desc></svg>`) }, [
            'drawing: "a.svg" weighs 1009 KB; an avatar\'s file weighs at most 1000 KB',
        ]],
        ["a drawing without its moods", { "avatar.yaml": living(), "a.svg": square }, [
            `drawing: a.svg: no group is marked for ${moods.join(", ")}; give each mood's group an id or a class mood-<name>, as <g class="mood-neutral">, the page shows one at a time`,
        ]],
        ["a drawing not square", { "avatar.yaml": living(), "a.svg": robot.replace('viewBox="0 0 512 512"', 'viewBox="0 0 512 400"') }, [
            'drawing: a.svg: the <svg> needs a square viewBox, as viewBox="0 0 512 512"',
        ]],
        ["asleep with a drawing", { "avatar.yaml": living("asleep: s.png\n"), "a.svg": robot, "s.png": png(512, 512) }, [
            "asleep: goes with moods alone; a living drawing shows the master away by shutting what its blink mark marks: take asleep out",
        ]],
        ["a picture not square", { "avatar.yaml": pictures({ sad: "s.png" }), "m.svg": square, "s.png": png(512, 400) }, ['moods.sad: "s.png" is 512×400; a mood\'s picture is square']],
        ["a picture too small", { "avatar.yaml": pictures({ sad: "s.png" }), "m.svg": square, "s.png": png(100, 100) }, [
            'moods.sad: "s.png" is 100×100; a picture is at least 256 pixels a side, 512 is good',
        ]],
        ["a small picture too small for a screen that doubles its 32 pixels, while one of 64 passes", { "avatar.yaml": `${pictures()}small: s.png\n`, "m.svg": square, "s.png": png(48, 48) }, [
            'small: "s.png" is 48×48; the small picture is at least 64 pixels a side',
        ]],
        ["a picture that is not what its name says", { "avatar.yaml": pictures({ sad: "s.png" }), "m.svg": square, "s.png": "<svg/>" }, [
            'moods.sad: "s.png" is no PNG picture, whatever its name says',
        ]],
        ["an SVG picture without a viewBox, told once for every mood naming it", {
            "avatar.yaml": pictures(),
            "m.svg": '<svg xmlns="http://www.w3.org/2000/svg"><circle r="3"/></svg>',
        }, ['moods.neutral: "m.svg" gives no square viewBox; give its <svg> one, as viewBox="0 0 512 512"']],
        ["an image of the drawing missing", { "avatar.yaml": living(), "a.svg": robot.replace("</svg>", '<image href="img/d.png"/></svg>') }, [
            'drawing: a.svg, line 100: <image> href="img/d.png": "img/d.png" is not in the avatar\'s folder <folder>; names are written as on disk, capitals too',
        ]],
        ["an image of the drawing that is no picture", { "avatar.yaml": living(), "a.svg": robot.replace("</svg>", '<image href="c.png"/></svg>'), "c.png": "text" }, [
            'drawing: a.svg, line 100: <image> href="c.png": "c.png" is no PNG picture, whatever its name says',
        ]],
        ["a small drawing that fails the allow-list", {
            "avatar.yaml": living("small: s.svg\n"),
            "a.svg": robot,
            "s.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><script/></svg>',
        }, ["small: s.svg, line 1: <script> is never allowed in a drawing: take it out; the page animates the marks, and the drawing's own CSS and SMIL animations run"]],
    ];

    it.each(cases)("refuses %s, saying what to fix", (_name, files, problems) => {
        const folder = folderOf(files);
        const reading = readAvatar(folder);
        expect(reading.avatar).toBeUndefined();
        expect(reading.problems.map((problem) => problem.replaceAll(folder, "<folder>"))).toEqual(problems);
    });

    it("says what it lacks: no avatar.yaml, YAML that does not read, a file's name written in another case, with the files there", () => {
        expect(readAvatar(folderOf({})).problems[0]).toMatch(/^there is no avatar\.yaml in /);
        expect(readAvatar(folderOf({ "avatar.yaml": "name: [\n" })).problems[0]).toMatch(/^avatar\.yaml is not valid YAML: /);
        const folder = folderOf({ "avatar.yaml": "name: X\ndrawing: Avatar.svg\n", "avatar.svg": robot });
        expect(readAvatar(folder).problems).toEqual([`drawing: "Avatar.svg" is not in the avatar's folder ${folder}; there is avatar.svg; names are written as on disk, capitals too`]);
    });

    it("reads a picture for each mood, two moods sharing one, with small and asleep", () => {
        const folder = folderOf({ "avatar.yaml": `${pictures({ sad: "moods/sad.png" })}small: s.webp\nasleep: moods/sad.png\nversion: 1.2.0\n`, "m.svg": square, "moods/sad.png": png(512, 512), "s.webp": webp(300, 300) });
        const { avatar, problems } = readAvatar(folder);
        expect(problems).toEqual([]);
        expect(avatar).toMatchObject({ name: "Masks", version: "1.2.0", form: "pictures", small: "s.webp", asleep: "moods/sad.png" });
        expect(avatar?.form === "pictures" ? avatar.moods : undefined).toEqual({ ...Object.fromEntries(moods.map((mood) => [mood, "m.svg"])), sad: "moods/sad.png" });
    });

    it("reads a living drawing with a picture of its folder and a living small one; install keeps what it names, the pictures its drawing shows too", () => {
        const drawing = robot.replace("</svg>", '<image href="./img/cloak.png" width="10" height="10"/></svg>');
        const folder = folderOf({ "avatar.yaml": "name: Wizard\ndrawing: a.svg\nsmall: s.svg\n", "a.svg": drawing, "img/cloak.png": png(10, 10), "s.svg": square });
        const { avatar, problems } = readAvatar(folder);
        expect(problems).toEqual([]);
        expect(avatar?.form === "drawing" ? [avatar.drawing.images, avatar.small !== undefined && "root" in avatar.small] : undefined).toEqual([["img/cloak.png"], true]);
        expect(avatarFilesNamed(readFileSync(join(folder, "avatar.yaml"), "utf8"), (name) => (name === "a.svg" ? drawing : undefined))).toEqual(["a.svg", "s.svg", "img/cloak.png"]);
    });

    it("reads the engine's robot by the same code: a living drawing whose 13 moods, blink and breathe are marked", () => {
        const { avatar, problems } = robotAvatar();
        expect(problems).toEqual([]);
        expect(avatar).toMatchObject({ name: "Robot", form: "drawing" });
        const marks = avatar?.form === "drawing" ? nodesOf(avatar.drawing.root).flatMap((node) => node.marks ?? []) : [];
        expect(new Set(marks)).toEqual(new Set([...moods.map((mood) => `mood-${mood}`), "blink", "breathe"]));
    });

    it("makes from the template a new avatar of either form that passes every check", () => {
        for (const form of ["drawing", "pictures"] as const) {
            const files = avatarTemplate("Old Wizard", form, "0.59.3");
            const folder = folderOf(Object.fromEntries(files));
            const { avatar, problems } = readAvatar(folder);
            expect(problems, form).toEqual([]);
            expect(avatar).toMatchObject({ name: "Old Wizard", version: "0.1.0", engine: "0.59", form });
        }

        // Each mood's picture shows that mood's group alone.
        const curious = avatarTemplate("Old Wizard", "pictures", "0.59.3").find(([path]) => path === "moods/curious.svg")?.[1] ?? "";
        expect(curious).toContain('class="robot-mood robot-mood-curious mood-curious">');
        expect(curious).not.toContain("mood-happy");
    });
});

/** The header of a lossless WebP of this size. */
function webp(width: number, height: number): Buffer
{
    const bytes = Buffer.alloc(30);
    bytes.write("RIFF", 0, "ascii");
    bytes.write("WEBPVP8L", 8, "ascii");
    bytes[20] = 0x2f;
    bytes.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
    return bytes;
}

describe("a picture's size by its header", () => {
    it("reads PNG, WebP, JPEG and SVG, and nothing else", () => {
        expect(pictureSize(png(300, 200))).toEqual({ kind: "png", width: 300, height: 200 });
        expect(pictureSize(webp(512, 512))).toEqual({ kind: "webp", width: 512, height: 512 });
        expect(pictureSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ kind: "jpg" });
        expect(pictureSize(Buffer.from(square))).toEqual({ kind: "svg", width: 64, height: 64 });
        expect(pictureSize(Buffer.from('<svg width="40px" height="40">'))).toEqual({ kind: "svg", width: 40, height: 40 });
        expect(pictureSize(Buffer.from("GIF89a"))).toBeUndefined();
    });
});

describe("the marks of a living drawing", () => {
    it("match a name that is the mark, or the mark followed by _, - or . and anything, by id or class", () => {
        expect(marksOf("blink", undefined)).toEqual(["blink"]);
        expect(marksOf("blink_2", "mood-sad")).toEqual(["mood-sad", "blink"]);
        expect(marksOf(undefined, "robot-eyes blink-left breathe.1")).toEqual(["blink", "breathe"]);
        expect(marksOf("blinking", "mood-sadder moodhappy breathe2")).toEqual([]);
    });
});

describe("a living drawing read as XML, strictly", () => {
    const refused: [string, string][] = [
        ["a DOCTYPE", '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>'],
        ["an entity declared", '<!DOCTYPE svg [<!ENTITY x "&#60;script&#62;">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>'],
        ["an entity unknown", '<svg xmlns="http://www.w3.org/2000/svg">&x;</svg>'],
        ["a bare &", '<svg xmlns="http://www.w3.org/2000/svg">a & b</svg>'],
        ["a processing instruction", '<?xml-stylesheet href="x.css"?><svg xmlns="http://www.w3.org/2000/svg"/>'],
        ["an encoding other than UTF-8", '<?xml version="1.0" encoding="UTF-7"?><svg xmlns="http://www.w3.org/2000/svg"/>'],
        ["a tag not closed", '<svg xmlns="http://www.w3.org/2000/svg"><g></svg>'],
        ["an attribute twice", '<svg xmlns="http://www.w3.org/2000/svg" id="a" id="b"/>'],
        ["an attribute without quotes", "<svg xmlns=http://www.w3.org/2000/svg/>"],
        ["a < in an attribute", '<svg xmlns="http://www.w3.org/2000/svg" id="<"/>'],
        ["-- in a comment", '<svg xmlns="http://www.w3.org/2000/svg"><!-- a -- b --></svg>'],
        ["]]> in text", '<svg xmlns="http://www.w3.org/2000/svg">]]></svg>'],
        ["a control character", '<svg xmlns="http://www.w3.org/2000/svg">\u0001</svg>'],
        ["a character reference out of XML's range", '<svg xmlns="http://www.w3.org/2000/svg">&#0;</svg>'],
        ["two roots", '<svg xmlns="http://www.w3.org/2000/svg"/><svg xmlns="http://www.w3.org/2000/svg"/>'],
        ["elements too deep", `<svg xmlns="http://www.w3.org/2000/svg">${"<g>".repeat(70)}${"</g>".repeat(70)}</svg>`],
    ];

    it.each(refused)("refuses %s", (_name, text) => {
        expect(readXml(text)).toHaveProperty("problem");
    });

    it("reads entities, CDATA and comments as XML does: text, never markup", () => {
        const read = readXml('<?xml version="1.0" encoding="utf-8"?><svg a="&lt;&#x41;&#66;&quot;"><text><![CDATA[<b>]]>&amp;</text><!-- <script/> --></svg>');
        expect(read).toEqual({ root: { name: "svg", attributes: [["a", '<AB"']], line: 1, children: [{ name: "text", attributes: [], line: 1, children: [{ text: "<b>&", line: 1 }] }] } });
    });
});

describe("the allow-list of a living drawing, the first wall", () => {
    const svgNs = 'xmlns="http://www.w3.org/2000/svg"';
    // Each must be refused: whatever a drawing hides, a script never runs and nothing is loaded.
    const attacks: [string, string, string][] = [
        ["<script>", "<script>alert(1)</script>", "<script> is never allowed"],
        ["<SCRIPT>, another case", "<SCRIPT>alert(1)</SCRIPT>", "<SCRIPT> is not an element a drawing may hold"],
        ["<svg:script>, a prefix", `<svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script>`, "another namespace"],
        ["a script in an XHTML namespace", '<script xmlns="http://www.w3.org/1999/xhtml">alert(1)</script>', "<script> is never allowed"],
        ["a <g> in the XHTML namespace", '<g xmlns="http://www.w3.org/1999/xhtml"/>', 'must say xmlns="http://www.w3.org/2000/svg"'],
        ["a script in a nested <svg>", `<svg ${svgNs}><g><script>alert(1)</script></g></svg>`, "<script> is never allowed"],
        ["<foreignObject>", '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml" onclick="alert(1)">x</div></foreignObject>', "<foreignObject> is never allowed"],
        ["<a>", '<a href="javascript:alert(1)"><circle r="5"/></a>', "<a> is never allowed"],
        ["<iframe>", '<iframe src="https://example.com"/>', "<iframe> is never allowed"],
        ["<handler>", '<handler type="application/ecmascript">alert(1)</handler>', "<handler> is never allowed"],
        ["<feImage>", '<filter id="f"><feImage href="https://example.com/x.png"/></filter>', "<feImage> is never allowed"],
        ["an element unknown", "<marquee/>", "<marquee> is not an element a drawing may hold"],
        ["onload", '<g onload="alert(1)"/>', "onload runs a script"],
        ["ONLOAD, another case", '<circle ONLOAD="alert(1)"/>', "ONLOAD runs a script"],
        ["onbegin on an animation", '<animate onbegin="alert(1)" attributeName="x" dur="1s"/>', "onbegin runs a script"],
        ["onend on <set>", '<set onend="alert(1)" attributeName="x" to="1"/>', "onend runs a script"],
        ["javascript: in <use>", '<use href="javascript:alert(1)"/>', "it names an element of the same drawing alone"],
        ["javascript: written with spaces and capitals", '<use href=" JavaScript:alert(1)"/>', "it names an element of the same drawing alone"],
        ["javascript: written with entities", '<use href="&#106;ava&#x73;cript&#58;alert(1)"/>', "it names an element of the same drawing alone"],
        ["javascript: split by a tab and a newline", '<use href="java&#9;script&#10;:alert(1)"/>', "it names an element of the same drawing alone"],
        ["vbscript:", '<use href="vbscript:msgbox(1)"/>', "it names an element of the same drawing alone"],
        ["data: in <use>", '<use href="data:image/svg+xml,&lt;svg onload=alert(1)&gt;"/>', "it names an element of the same drawing alone"],
        ["xlink:href to another file", '<use xlink:href="other.svg#a"/>', "it names an element of the same drawing alone"],
        ["href to an id the drawing lacks", '<use href="#nowhere"/>', 'href="#nowhere" names no element of the drawing'],
        ["href and xlink:href together", '<g id="a"/><use href="#a" xlink:href="#a"/>', "gives href twice"],
        ["an href on a <g>", '<g href="#a"/>', "<g> may not have href"],
        ["data: in <image>", '<image href="data:image/png;base64,AAAA"/>', "never svg, data: or the web"],
        ["javascript: in <image>", '<image href="javascript:alert(1)"/>', "never svg, data: or the web"],
        ["a web picture", '<image href="https://example.com/x.png"/>', "never svg, data: or the web"],
        ["a picture outside the folder", '<image href="../x.png"/>', "never svg, data: or the web"],
        ["a picture at the root of the disk", '<image href="/etc/x.png"/>', "never svg, data: or the web"],
        ["an SVG picture", '<image href="x.svg"/>', "never svg, data: or the web"],
        ["a picture by a Windows path", '<image href="C:\\x.png"/>', "never svg, data: or the web"],
        ["SMIL setting onclick", '<set attributeName="onclick" to="alert(1)"/>', "may never animate onclick"],
        ["SMIL animating href", '<animate attributeName="href" values="javascript:alert(1)" dur="1s"/>', "may never animate href"],
        ["SMIL animating xlink:href", '<animate attributeName="xlink:href" values="javascript:alert(1)" dur="1s"/>', "may never animate xlink:href"],
        ["SMIL animating style", '<set attributeName="style" to="fill:red"/>', "may never animate style"],
        ["SMIL animating attributeName", '<set attributeName="attributeName" to="href"/>', "may never animate attributeName"],
        ["SMIL setting an href by the attribute's own name in another case", '<set attributeName="HREF" to="javascript:alert(1)"/>', "may never animate HREF"],
        ["attributeName outside an animation", '<g attributeName="x"/>', "attributeName belongs to the animations alone"],
        ["an attribute of another namespace", '<g foo:bar="1" xmlns:foo="urn:x"/>', "foo:bar is an attribute of another namespace"],
        ["a descendant's namespace", '<g xmlns="urn:x"/>', 'must say xmlns="http://www.w3.org/2000/svg"'],
        ["xmlns:xlink to another namespace", '<g xmlns:xlink="urn:evil"/>', "xmlns:xlink must be http://www.w3.org/1999/xlink"],
        ["an attribute unknown", '<g formaction="x"/>', "formaction is not an attribute a drawing may give"],
        ["text where shapes go", "<g>hello</g>", "<g> holds text"],
        ["@import in <style>", "<style>@import url(x.css);</style>", "@import is not allowed"],
        ["@font-face in <style>", "<style>@font-face{font-family:x;src:url(x.woff)}</style>", "@font-face is not allowed"],
        ["@namespace in <style>", "<style>@namespace x url(urn:x);</style>", "@namespace is not allowed"],
        ["url() to the web in <style>", "<style>g{fill:url(https://example.com/x)}</style>", "never a file or the web"],
        ["url() in quotes to the web", "<style>g{fill:url('https://example.com/x')}</style>", "never a file or the web"],
        ["url() written with an escape", "<style>g{fill:\\75rl(https://example.com/x)}</style>", "never a file or the web"],
        ["url() written with a long escape", "<style>g{fill:\\000075 rl(https://example.com/x)}</style>", "never a file or the web"],
        ["url() cut by a comment", "<style>g{fill:u/**/rl(https://example.com/x)}</style>", "rl() is not a function"],
        ["expression()", "<style>g{fill:expression(alert(1))}</style>", "expression() is not a function"],
        ["expression() written with an escape", "<style>g{fill:\\65xpression(alert(1))}</style>", "expression() is not a function"],
        ["image-set()", "<style>g{fill:image-set('x.png' 1x)}</style>", "image-set() is not a function"],
        ["attr()", "<style>g{fill:attr(id)}</style>", "attr() is not a function"],
        ["behavior", "<style>g{behavior:url(x.htc)}</style>", "behavior is not a property"],
        ["-moz-binding", "<style>g{-moz-binding:url(x.xml#a)}</style>", "-moz-binding is not a property"],
        ["background", "<style>g{background:red}</style>", "background is not a property"],
        ["content", "<style>g::after{content:'x'}</style>", "content is not a property"],
        [":host", "<style>:host{display:none}</style>", ":host reaches the page outside the drawing"],
        ["::slotted()", "<style>::slotted(*){fill:red}</style>", ":slotted reaches the page outside the drawing"],
        ["::part()", "<style>::part(x){fill:red}</style>", ":part reaches the page outside the drawing"],
        ["a } that closes the sheet", "<style>g{fill:red}}body{display:none}</style>", "a } closes nothing"],
        ["a { never closed", "<style>g{fill:red</style>", "never closed"],
        ["a rule inside a rule", "<style>g{fill:red; h{fill:blue}}</style>", "something other than declarations"],
        ["a stray backslash", "<style>g{fill:red}\\</style>", "a stray backslash"],
        ["<!-- in CSS", "<style>&lt;!-- g{fill:red} --&gt;</style>", "<!-- and --> have no place"],
        ["a string not closed on its line", "<style>g{font-family:'a\n}</style>", "a string is not closed on its line"],
        ["an element in <style>", "<style><g/></style>", "<style> holds an element"],
        ["<style> of another type", '<style type="text/xsl">g{}</style>', 'gives type="text/xsl"'],
        ["url() in a style attribute", '<g style="fill:url(http://example.com/x)"/>', "never a file or the web"],
        ["a } in a style attribute", '<g style="fill:red} body{display:none"/>', "a } stands in a style attribute"],
        ["@import in a style attribute", '<g style="@import url(x)"/>', "something other than declarations"],
        ["url() in a fill attribute", '<g fill="url(https://example.com/x)"/>', "never a file or the web"],
        ["a function in a fill attribute", '<g fill="expression(alert(1))"/>', "expression() is not a function"],
        ["a backslash in an attribute", '<g fill="\\75rl(x)"/>', "holds a backslash"],
        ["var() in an attribute, which CSS alone reads", '<g fill="var(--robot-body)"/>', "var() works in CSS alone"],
        ["var() in an animation's value", '<g id="v"><set attributeName="fill" to="var(--x)"/></g>', "animate it with @keyframes"],
        ["url() to the web in an animation's value", '<g id="w"><animate attributeName="fill" values="url(http://x)" dur="1s"/></g>', "never a file or the web"],
        ["an id that is no name", '<g id="a b"/>', "write an id with letters"],
        ["an address in an attribute that is none", '<g role="javascript:alert(1)"/>', "starts as an address, javascript:"],

        ["a class with a quote", `<g class="a&quot;b"/>`, "write classes with letters"],
        ["an angle bracket in a value", '<rect width="1&lt;2"/>', "holds a character it cannot"],
        ["a viewBox not square", "", "needs a square viewBox"],
    ];

    it.each(attacks)("refuses %s", (_name, inner, words) => {
        const root = words === "needs a square viewBox" ? ' viewBox="0 0 10 20"' : ' xmlns:xlink="http://www.w3.org/1999/xlink"';
        const text = `<svg ${svgNs}${root.includes("viewBox") ? root : ` viewBox="0 0 10 10"${root}`}>${inner}</svg>`;
        const reading = readDrawing(text, "a.svg", { moods: false, imageProblem: () => undefined });
        expect("problems" in reading ? reading.problems.join(" | ") : "passed").toContain(words);
    });

    it("drops Inkscape's own elements and attributes, and <metadata>, without a problem", () => {
        const reading = read('<sodipodi:namedview xmlns:sodipodi="urn:s" pagecolor="#fff"/><metadata><rdf/></metadata><g inkscape:label="x" xmlns:inkscape="urn:i" xml:space="preserve" id="a"/>');
        expect(reading).toEqual({ drawing: { root: { tag: "svg", attributes: { viewBox: "0 0 10 10" }, children: [{ tag: "g", attributes: { id: "a" } }] }, css: "", images: [] } });
    });

    it("drops a drawing's own words for a screen reader, which the page gives on what holds it, whatever they hold", () => {
        expect(read('<g aria-label="url(http://x) javascript:alert(1)" aria-describedby="a" aria-hidden="true"/>')).toMatchObject({ drawing: { root: { children: [{ tag: "g", attributes: { "aria-hidden": "true" } }] } } });
    });

    it("refuses a picture that reads a colour of the page, which an image never gets, and takes one that sets what it reads", () => {
        const yaml = (file: string): string => `name: X\nmoods:\n${moods.map((mood) => `  ${mood}: ${file}`).join("\n")}\n`;
        const picture = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${inside}</svg>`;
        const reads = folderOf({ "avatar.yaml": yaml("a.svg"), "a.svg": picture("<style>g { fill: var(--robot-body, #5B4B8A); }</style><g/>") });
        expect(readAvatar(reads).problems[0]).toContain('"a.svg" reads var(--robot-body), which a picture never gets from the page');
        const sets = folderOf({ "avatar.yaml": yaml("a.svg"), "a.svg": picture("<style>svg { --own: red; } g { fill: var(--own); }</style><g/>") });
        expect(readAvatar(sets).problems).toEqual([]);
    });

    it("reads comments and CDATA as nothing and as text: what they hide is never an element", () => {
        expect(read("<!-- <script>alert(1)</script> --><g/>")).toEqual({ drawing: { root: { tag: "svg", attributes: { viewBox: "0 0 10 10" }, children: [{ tag: "g", attributes: {} }] }, css: "", images: [] } });
        expect(read("<text><![CDATA[<script>alert(1)</script>]]></text>")).toMatchObject({ drawing: { root: { children: [{ tag: "text", children: [{ text: "<script>alert(1)</script>" }] }] } } });
    });

    it("turns xlink:href into href, an <image>'s picture into its served address, and style attributes into rules keyed by an attribute of its own", () => {
        const reading = read('<g id="a" style="fill: var(--robot-body); opacity:.5"/><use xlink:href="#a"/><image href="./img/c.png"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink"');

        if ("problems" in reading) {
            throw new Error(reading.problems.join("\n"));
        }

        expect(reading.drawing.images).toEqual(["img/c.png"]);
        const sent = drawingSent(reading.drawing, (file) => `/avatars/wizard/${file}`);
        expect(sent).toEqual({
            root: {
                tag: "svg",
                attributes: { viewBox: "0 0 10 10" },
                children: [
                    { tag: "g", attributes: { id: "a", "data-avatar-style": "1" } },
                    { tag: "use", attributes: { href: "#a" } },
                    { tag: "image", attributes: { href: "/avatars/wizard/img/c.png" } },
                ],
            },
            css: '[data-avatar-style="1"] { fill: var(--robot-body); opacity: .5; }',
        });
    });

    it("tells the first problems of a drawing, then how many more", () => {
        const problems = problemsOf("<script/>".repeat(20));
        expect(problems).toHaveLength(13);
        expect(problems.at(-1)).toBe("a.svg: and 8 more like these");
    });
});

describe("a drawing's CSS, read and written again", () => {
    it("keeps what a drawing may say: keyframes, media, supports, selectors by the page's data-mood, url(#id), custom properties", () => {
        expect(readSheet("@keyframes nod{from{transform:rotate(0)}50%{transform:rotate(-4deg)}} @media (prefers-reduced-motion:reduce){.x{animation:none}}")).toEqual({
            css: "@keyframes nod {\nfrom { transform: rotate(0); }\n50% { transform: rotate(-4deg); }\n}\n@media (prefers-reduced-motion:reduce) {\n.x { animation: none; }\n}",
        });
        expect(readSheet('svg[data-mood="curious"] .head { transform: rotate(-6deg) } .eye { fill: url(#shine) !important; --glow: 2px }')).toEqual({
            css: 'svg[data-mood="curious"] .head { transform: rotate(-6deg); }\n.eye { fill: url(#shine) !important; --glow: 2px; }',
        });
        expect(readDeclarations("fill: red; stroke-width: 2")).toEqual({ css: "fill: red; stroke-width: 2;" });
        expect(valueProblem("rotate(5deg) translate(1px, 2px)")).toBeUndefined();
    });

    it("writes tokens so that they read back as they were checked, never joined into another", () => {
        expect(readDeclarations("--a: 1/**/px")).toEqual({ css: "--a: 1/**/px;" });
        expect(readDeclarations("--a: \\31 x")).toEqual({ css: "--a: \\31 x;" });
        expect(readDeclarations('--a: "a\\"b"')).toEqual({ css: '--a: "a\\22 b";' });
    });
});

describe("what the page gets of a drawing, the server's half of the second wall", () => {
    // What a tree is made of, many names on the list and some never, with values that try to start a script.
    const tags = [...drawingTags.filter((tag) => tag !== "style"), "script", "foreignObject", "a", "iframe", "x:script", "svg:script", "SCRIPT", "metadata"];
    const attributes = [...drawingAttributes, "onload", "onclick", "ONBEGIN", "xlink:href", "xml:base", "srcdoc", "formaction", "x:onload", "attributeName"];
    const values = ["#a", "a", "1", "red", "url(#a)", "javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "url(http://x)", "href", "onclick", "fill: red", "x.png", "../x.png"];
    const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

    interface Made
    {
        tag: string;
        attributes: [string, string][];
        children: Made[];
    }

    // Trees three levels deep at most, each element with a few attributes and children.
    const treeOf = (depth: number): fc.Arbitrary<Made> =>
        fc.record({
            tag: fc.constantFrom(...tags),
            attributes: fc.uniqueArray(fc.tuple(fc.constantFrom(...attributes), fc.constantFrom(...values)), { maxLength: 4, selector: ([name]) => name }),
            children: depth === 0 ? fc.constant([]) : fc.array(treeOf(depth - 1), { maxLength: 3 }),
        });
    const tree = treeOf(2);
    const written = (node: Made): string => `<${node.tag}${node.attributes.map(([name, value]) => ` ${name}="${escape(value)}"`).join("")}>${node.children.map(written).join("")}</${node.tag}>`;

    it("holds only allow-listed names, and no value that starts a script or loads what is not the drawing's, for any drawing the reader passes", async () => {
        let passed = 0;
        await fc.assert(
            fc.property(fc.array(tree, { maxLength: 4 }), (children) => {
                const text = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:x="urn:x" viewBox="0 0 8 8"><g id="a"/>${children.map(written).join("")}</svg>`;
                const reading = readDrawing(text, "a.svg", { moods: false, imageProblem: () => undefined });

                if ("problems" in reading) {
                    return;
                }

                passed++;
                const sent = drawingSent(reading.drawing, (file) => `/avatars/x/${file}`);

                for (const node of nodesOf(sent.root)) {
                    expect(avatarTags).toContain(node.tag);

                    for (const [name, value] of Object.entries(node.attributes)) {
                        expect(sentAttributes).toContain(name);
                        expect(value).not.toMatch(/^\s*(javascript|vbscript|data):/i);
                        expect(value).not.toMatch(/url\((?!#)/i);

                        if (name === "href") {
                            expect(value).toMatch(node.tag === "image" ? /^\/avatars\/x\/[\w./-]+$/ : /^#[\w.-]+$/);
                        }
                    }
                }
            }),
            { numRuns: 400 },
        );
        // The property means something only when drawings pass.
        expect(passed).toBeGreaterThan(20);
    });

    it("writes CSS that reads back the same, and holds nothing that loads, for any CSS the reader passes", async () => {
        const pieces = [
            "g",
            ".x",
            "#a",
            "{",
            "}",
            ";",
            ":",
            "fill",
            "opacity",
            "--v",
            "red",
            "1px",
            "url(#a)",
            "url(x)",
            "u\\72l(x)",
            "@import",
            "@media",
            "(",
            ")",
            "/**/",
            "'s'",
            '"',
            "\\",
            "rotate(1deg)",
            "var(--v)",
            "!important",
            " ",
            "@keyframes k",
            "from",
            "expression(",
            "<!--",
            "attr(x)",
            ":host",
            "%",
        ];
        let passed = 0;
        await fc.assert(
            fc.property(fc.array(fc.constantFrom(...pieces), { maxLength: 24 }), (parts) => {
                const reading = readSheet(parts.join(""));

                if ("problems" in reading) {
                    return;
                }

                passed++;
                expect(readSheet(reading.css)).toEqual(reading);
                // Of attr, the function alone: in 1pxattr(x) it is the end of a unit, which reads nothing.
                expect(reading.css).not.toMatch(/@import|expression|(?<![\w-])attr\(|:host\b|<!--|url\((?!#)/i);
            }),
            { numRuns: 2000 },
        );
        expect(passed).toBeGreaterThan(20);
    });

    it("sends a tree and CSS, never markup: the robot as the page gets it holds no element written as text", () => {
        const { avatar } = robotAvatar();

        if (avatar?.form !== "drawing") {
            throw new Error("The robot reads as a living drawing.");
        }

        const sent = drawingSent(avatar.drawing, (file) => file);
        expect(sent.root.tag).toBe("svg");
        expect(JSON.stringify(sent)).not.toMatch(/<\w/);
    });

    it("gives the page the same lists it checks the names it builds against, and the same moods", () => {
        expect([...avatarTags]).toEqual(drawingTags.filter((tag) => tag !== "style"));
        expect([...avatarAttributes]).toEqual(sentAttributes);
        expect([...pageMoods]).toEqual([...moods]);
    });
});
