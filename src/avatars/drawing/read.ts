// A living drawing read and held to the allow-list (D-662), the first wall: what passes is sent to the page as data, a tree of elements whose names are all
// on the list and the drawing's CSS as text, its style attributes turned into rules; no markup ever reaches the page.
import { moods } from "../../core/mood.ts";
import { readDeclarations, readSheet, valueProblem } from "./css.ts";
import { type DrawingMark, marksOf } from "./marks.ts";
import { animationTags, cssProperties, cssValued, drawingAttributes, drawingTags, linkingTags, neverTags, styleKey, svgNamespace, textTags, unanimated, xlinkNamespace } from "./names.ts";
import { isElement, readXml, type XmlElement } from "./xml.ts";

/** An element of a drawing as the page builds it: its name, its attributes, all on the list, its marks, and what it holds. */
export interface DrawingNode
{
    tag: string;
    attributes: Record<string, string>;
    marks?: DrawingMark[];
    children?: DrawingChild[];
}

/** What an element holds: an element, or text, which only text, tspan, title and desc hold. */
export type DrawingChild = DrawingNode | { text: string; };

/** A living drawing as read: its tree, its CSS, and the pictures of its folder its <image> elements show, as written from the folder. */
export interface Drawing
{
    root: DrawingNode;
    css: string;
    images: string[];
}

/** A drawing as read: the drawing when it passes, else what keeps it from being offered, each a line. */
export type DrawingReading = { drawing: Drawing; } | { problems: string[]; };

/** How a drawing is read: whether it must draw the 13 moods, and what is wrong with a picture of the folder its <image> names, if anything. */
export interface DrawingOptions
{
    moods: boolean;
    imageProblem: (name: string) => string | undefined;
}

// The most problems told of one drawing: the first ones, then how many more.
const mostTold = 12;

// What an id and a class may be: names CSS and url(#id) read as they are.
const idPattern = /^[A-Za-z_][\w.-]*$/;
const classPattern = /^[A-Za-z_][\w-]*(\s+[A-Za-z_][\w-]*)*$/;
// What the other attributes may hold: numbers, names, units, lists and transforms; never a backslash, a quote or an angle bracket.
const plainValue = /^[\w\s.,;:%#+\-()]*$/;
// A picture of the folder an <image> may show: written from it, never a web address, a data: address or another drawing.
const imageFile = /^(?!\/)(?!.*\/\/)[^\\:?#*"<>|]+\.(png|webp|jpe?g)$/i;

/** Reads a drawing's text, `file` its name in its folder for the problems, and holds it to the allow-list and the marks. */
export function readDrawing(text: string, file: string, options: DrawingOptions): DrawingReading
{
    const read = readXml(text);

    if ("problem" in read) {
        return { problems: [`${file}, ${read.problem}`] };
    }

    const reader = new DrawingReader(file, options, idsOf(read.root));
    const root = reader.element(read.root, true);
    const problems = [...reader.problems, ...(root === undefined ? [] : reader.rootProblems(root))];

    if (problems.length > 0 || root === undefined) {
        const told = problems.slice(0, mostTold);
        return { problems: problems.length > mostTold ? [...told, `${file}: and ${problems.length - mostTold} more like these`] : told };
    }

    const own = reader.sheets.length === 0 ? [] : [`@layer drawing {\n${reader.sheets.join("\n")}\n}`];
    return { drawing: { root, css: [...own, ...reader.styleRules].join("\n"), images: [...new Set(reader.images)] } };
}

/** A drawing as the page gets it: its <image> elements showing the addresses `at` gives their files. */
export function drawingSent(drawing: Drawing, at: (file: string) => string): { root: DrawingNode; css: string; }
{
    const sent = (node: DrawingNode): DrawingNode => ({
        ...node,
        attributes: node.tag === "image" && node.attributes.href !== undefined ? { ...node.attributes, href: at(node.attributes.href) } : node.attributes,
        ...(node.children === undefined ? {} : { children: node.children.map((child) => ("text" in child ? child : sent(child))) }),
    });
    return { root: sent(drawing.root), css: drawing.css };
}

/** The ids a drawing gives, for its href and url() to name. */
function idsOf(element: XmlElement): Set<string>
{
    const own = element.attributes.find(([name]) => name === "id")?.[1];
    return new Set([...(own === undefined ? [] : [own]), ...element.children.filter(isElement).flatMap((child) => [...idsOf(child)])]);
}

class DrawingReader
{
    readonly problems: string[] = [];
    readonly sheets: string[] = [];
    readonly styleRules: string[] = [];
    readonly images: string[] = [];
    private readonly marks = new Set<DrawingMark>();
    private readonly file: string;
    private readonly options: DrawingOptions;
    private readonly ids: Set<string>;

    constructor(file: string, options: DrawingOptions, ids: Set<string>)
    {
        this.file = file;
        this.options = options;
        this.ids = ids;
    }

    /** An element as sent, or undefined when it is dropped or refused; a refusal is one of the problems. */
    element(element: XmlElement, isRoot = false): DrawingNode | undefined
    {
        const [prefix, local] = element.name.includes(":") ? element.name.split(":") : [undefined, element.name];

        if (prefix === "sodipodi" || prefix === "inkscape" || (prefix === undefined && local === "metadata")) {
            return undefined;
        }

        if (prefix !== undefined) {
            return this.refuse(element, `<${element.name}> is an element of another namespace; a drawing holds SVG alone: take it out`);
        }

        if (neverTags.includes(local)) {
            const instead = local === "script" || local === "handler" || local === "listener" ? "; the page animates the marks, and the drawing's own CSS and SMIL animations run" : "";
            return this.refuse(element, `<${local}> is never allowed in a drawing: take it out${instead}`);
        }

        if (!drawingTags.includes(local)) {
            return this.refuse(element, `<${local}> is not an element a drawing may hold; draw with shapes, groups, gradients, filters, text and pictures of the folder`);
        }

        if (isRoot && local !== "svg") {
            return this.refuse(element, "the drawing's first element must be <svg>");
        }

        const namespace = element.attributes.find(([name]) => name === "xmlns")?.[1];

        if (isRoot ? namespace !== svgNamespace : namespace !== undefined && namespace !== svgNamespace) {
            return this.refuse(element, `the <svg> must say xmlns="${svgNamespace}", and no element another namespace`);
        }

        if (local === "style") {
            this.style(element);
            return undefined;
        }

        const attributes = this.attributes(element, local);
        const marks = marksOf(attributes.id, attributes.class);
        marks.forEach((mark) => this.marks.add(mark));
        const children = this.children(element, local);
        return { tag: local, attributes, ...(marks.length === 0 ? {} : { marks }), ...(children.length === 0 ? {} : { children }) };
    }

    /** What the root must be, once all is read: a square viewBox, and every mood's group when the drawing is the avatar's. */
    rootProblems(root: DrawingNode): string[]
    {
        const box = (root.attributes.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
        const square = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[2] === box[3];
        const missing = this.options.moods ? moods.filter((mood) => !this.marks.has(`mood-${mood}`)) : [];
        return [
            ...(square ? [] : [`${this.file}: the <svg> needs a square viewBox, as viewBox="0 0 512 512"`]),
            ...(missing.length === 0
                ? []
                : [
                    `${this.file}: no group is marked for ${missing.join(", ")}; give each mood's group an id or a class mood-<name>, as <g class="mood-${missing[0]}">, the page shows one at a time`,
                ]),
        ];
    }

    private attributes(element: XmlElement, tag: string): Record<string, string>
    {
        const kept: Record<string, string> = {};
        const say = (why: string): void => void this.refuse(element, why);

        for (const [name, value] of element.attributes) {
            const [prefix, local] = name.includes(":") ? name.split(":") : [undefined, name];

            if (prefix === "xmlns") {
                if (local === "xlink" && value !== xlinkNamespace) {
                    say(`xmlns:xlink must be ${xlinkNamespace}`);
                }

                continue;
            }

            if (prefix === "sodipodi" || prefix === "inkscape" || prefix === "xml" || name === "xmlns") {
                continue;
            }

            // Words for a screen reader are the page's to give, on what holds the drawing: a drawing's own are dropped, as a drawing program's notes are.
            if (/^aria-/.test(name) && name !== "aria-hidden") {
                continue;
            }

            if (prefix !== undefined && name !== "xlink:href") {
                say(`${name} is an attribute of another namespace; take it out`);
                continue;
            }

            if (/^on/i.test(local)) {
                say(`${name} runs a script when something happens, which a drawing never does: take it out`);
                continue;
            }

            if (local === "href" && kept.href !== undefined) {
                say("gives href twice, as href and xlink:href: keep one");
                continue;
            }

            if (!drawingAttributes.includes(local)) {
                say(`${name} is not an attribute a drawing may give; take it out`);
                continue;
            }

            const problem = this.valueProblem(element, tag, local, value);

            if (problem !== undefined) {
                say(problem);
            } else if (local === "style") {
                this.styleAttribute(element, value, kept);
            } else {
                kept[local] = local === "href" && tag === "image" ? value.replace(/^(\.\/)+/, "") : value;
            }
        }

        return kept;
    }

    /** What is wrong with an attribute's value, if anything. */
    private valueProblem(element: XmlElement, tag: string, name: string, value: string): string | undefined
    {
        // No attribute of a drawing is an address but href: a value that starts as one is refused, whatever reads it.
        const scheme = /^[\s\u0000-\u001f]*([A-Za-z][\w+.-]*)\s*:/.exec(value)?.[1];

        if (scheme !== undefined && name !== "href" && name !== "style" && name !== "attributeName") {
            return `${name}="${value}" starts as an address, ${scheme}:, which no attribute of a drawing holds`;
        }

        if (name === "style") {
            return undefined;
        }

        if (name === "href") {
            return this.hrefProblem(tag, value);
        }

        if (value.includes("\\")) {
            return `${name}="${value}" holds a backslash, which no attribute of a drawing needs`;
        }

        if (name === "id") {
            return idPattern.test(value) ? undefined : `id="${value}": write an id with letters, digits, _, - and ., starting with a letter`;
        }

        if (name === "class") {
            return value.trim() === "" || classPattern.test(value.trim()) ? undefined : `class="${value}": write classes with letters, digits, _ and -, starting with a letter`;
        }

        if (name === "attributeName") {
            return this.animatedProblem(element, value);
        }

        if (cssValued.has(name)) {
            // The browser reads var() in CSS alone: in an attribute the colour would silently fail.
            if (/var\s*\(/i.test(value)) {
                return animationTags.includes(tag)
                    ? `${name}="${value}": var() works in CSS alone; animate it with @keyframes in the drawing's <style>`
                    : `${name}="${value}": var() works in CSS alone; write style="${name}: ${value}" or a rule of the drawing's <style>`;
            }

            const problem = valueProblem(value);
            return problem === undefined ? undefined : `${name}="${value}": ${problem}`;
        }

        return plainValue.test(value) ? undefined : `${name}="${value}" holds a character it cannot; write numbers, names and lists`;
    }

    private hrefProblem(tag: string, value: string): string | undefined
    {
        if (linkingTags.includes(tag)) {
            const id = /^#([A-Za-z_][\w.-]*)$/.exec(value)?.[1];

            if (id === undefined) {
                return `<${tag}> href="${value}" is refused: it names an element of the same drawing alone, as href="#wheel"`;
            }

            return this.ids.has(id) ? undefined : `<${tag}> href="${value}" names no element of the drawing; give that element id="${id}"`;
        }

        if (tag === "image") {
            if (!imageFile.test(value) || value.split("/").includes("..")) {
                return `<image> href="${value}" is refused: it shows a picture of the avatar's folder, png, webp or jpg, written from it, as images/cloak.png; never svg, data: or the web`;
            }

            const name = value.replace(/^(\.\/)+/, "");
            const problem = this.options.imageProblem(name);

            if (problem === undefined) {
                this.images.push(name);
            }

            return problem === undefined ? undefined : `<image> href="${value}": ${problem}`;
        }

        return `<${tag}> may not have href; only <use>, gradients, patterns, animations and <image> link`;
    }

    /** What SMIL may animate: an attribute or a property on the lists, never an href, a handler or a style. */
    private animatedProblem(element: XmlElement, value: string): string | undefined
    {
        const tag = element.name;

        if (!animationTags.includes(tag)) {
            return `attributeName belongs to the animations alone, never to <${tag}>`;
        }

        if (/^on/i.test(value) || /(^|:)href$/i.test(value) || unanimated.includes(value)) {
            return `<${tag}> may never animate ${value}: an animation never changes what an element links to or runs`;
        }

        return drawingAttributes.includes(value) || cssProperties.has(value) ? undefined : `<${tag}> animates ${value}, which a drawing does not give; animate an attribute or a property of its shapes`;
    }

    private styleAttribute(element: XmlElement, value: string, kept: Record<string, string>): void
    {
        const read = readDeclarations(value);

        if ("problems" in read) {
            read.problems.forEach((problem) => this.refuse(element, `style="${value}": ${problem}`));
            return;
        }

        if (read.css === "") {
            return;
        }

        const key = String(this.styleRules.length + 1);
        kept[styleKey] = key;
        this.styleRules.push(`[${styleKey}="${key}"] { ${read.css} }`);
    }

    private style(element: XmlElement): void
    {
        const other = element.attributes.find(([name, value]) => !(name === "type" && /^\s*text\/css\s*$/i.test(value)) && !["id", "class"].includes(name));

        if (other !== undefined) {
            this.refuse(element, `<style> gives ${other[0]}="${other[1]}"; a drawing's style sheet is CSS alone, with no other attribute than type="text/css"`);
            return;
        }

        if (element.children.some(isElement)) {
            this.refuse(element, "<style> holds an element; it holds CSS alone");
            return;
        }

        const read = readSheet(element.children.map((child) => ("text" in child ? child.text : "")).join(""));

        if ("problems" in read) {
            read.problems.forEach((problem) => this.refuse(element, `<style>: ${problem}`));
        } else if (read.css.trim() !== "") {
            this.sheets.push(read.css);
        }
    }

    private children(element: XmlElement, tag: string): DrawingChild[]
    {
        const kept: DrawingChild[] = [];

        for (const child of element.children) {
            if (isElement(child)) {
                const node = this.element(child);

                if (node !== undefined) {
                    kept.push(node);
                }
            } else if (child.text.trim() !== "") {
                if (textTags.includes(tag)) {
                    kept.push({ text: child.text });
                } else {
                    this.problems.push(`${this.file}, line ${child.line}: <${tag}> holds text; only <text>, <tspan>, <title> and <desc> hold words`);
                }
            } else if (tag === "text" || tag === "tspan") {
                kept.push({ text: child.text });
            }
        }

        return kept;
    }

    private refuse(element: XmlElement, why: string): undefined
    {
        this.problems.push(`${this.file}, line ${element.line}: ${why}`);
        return undefined;
    }
}
