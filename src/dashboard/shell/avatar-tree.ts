// A living avatar's drawing as the page builds it (D-662): the tree the server sends held again to the allow-lists before a single element is made, and the
// page's own style sheet of what every living avatar does: one mood at a time, the blink, the breath, a moment's pop, and no motion when the player asked
// for less. Pure, so that a test reads what the page would build; shell/avatar.tsx builds it.
import { type AvatarNode, type Mood, moods } from "../data.ts";
import { avatarAttributes, avatarTags } from "./avatar-names.ts";

/** An element as the page builds it: its name and attributes, all on the lists; the moods it is the group of, whether it blinks or breathes; what it holds. */
export interface PlannedElement
{
    tag: string;
    attributes: [string, string][];
    moods: Mood[];
    blink: boolean;
    breathe: boolean;
    children: PlannedChild[];
}

/** What an element holds: an element, or words. */
export type PlannedChild = PlannedElement | { text: string; };

/** A drawing as planned: its root, none when the root itself is refused; and what was left out, each a line, for the console. */
export interface PlannedDrawing
{
    root?: PlannedElement;
    refused: string[];
}

/** The attributes the page writes on what it builds, which the drawing's own CSS may read: the mood shown and the master away, on its root. */
export const avatarHooks = { mood: "data-mood", asleep: "data-asleep" } as const;

/** What the page marks on the elements it builds, for its own sheet: never given by a drawing, which the lists keep from these names. */
export const avatarMarks = {
    moods: "data-avatar-mood",
    shown: "data-avatar-shown",
    blink: "data-avatar-blink",
    breathe: "data-avatar-breathe",
    blinking: "data-avatar-blinking",
    moment: "data-avatar-moment",
    still: "data-avatar-still",
} as const;

/**
 * Plans the elements of a drawing from the server's tree, `root` as it came, read as unknown: an element whose name or one of whose attributes is not on the
 * lists is left out whole, with all it holds; an href kept only when it names an element of the drawing, #id, or, on an <image>, a picture the server serves
 * at /avatars/; an animation never animating an href, a handler or a style.
 */
export function planDrawing(root: unknown): PlannedDrawing
{
    const refused: string[] = [];
    const planned = planElement(root, refused, true);
    return { ...(planned === undefined ? {} : { root: planned }), refused: [...new Set(refused)] };
}

/**
 * What a part breathes by: `transform`, which the browser moves without drawing the page again at every frame, as it does for an SVG's `translate`; but
 * `translate` where the drawing has a `transform` of its own, which the breath would take the place of.
 */
export function breathesBy(part: PlannedElement, css: string): "transform" | "translate"
{
    const own = part.attributes.some(([name]) => name === "transform") || part.children.some((child) => "tag" in child && child.tag === "animateTransform") || /(^|[\s;{])transform\s*:/i.test(css);
    return own ? "translate" : "transform";
}

/**
 * The page's own sheet of every living avatar, adopted in its shadow root before the drawing's: in the layer avatar-page, which the drawing's layer, drawing,
 * comes after, so that the drawing's rules win over these defaults while the page's !important win over all of the drawing's. The host clips whatever the
 * drawing does, and keeps the box the page gives it.
 */
export const avatarPageCss = `@layer avatar-page, drawing;
@layer avatar-page {
    :host {
        display: inline-block;
        aspect-ratio: 1;
        overflow: clip !important;
        contain: paint !important;
    }

    :host > svg {
        display: block !important;
        width: 100% !important;
        height: 100% !important;
        overflow: visible;
    }

    [${avatarMarks.moods}] {
        display: inline !important;
    }

    [${avatarMarks.moods}]:not([${avatarMarks.shown}]) {
        opacity: 0 !important;
        pointer-events: none !important;
    }

    :is([${avatarMarks.moods}], [${avatarMarks.blink}], [${avatarMarks.breathe}]) {
        transform-box: fill-box;
        transform-origin: center;
    }

    svg:is([${avatarMarks.blinking}], [${avatarHooks.asleep}]) [${avatarMarks.blink}] {
        scale: 1 0.1;
    }

    @media (prefers-reduced-motion: no-preference) {
        [${avatarMarks.moods}] {
            transition: opacity var(--short) var(--ease);
        }

        [${avatarMarks.moods}]:not([${avatarMarks.shown}]) {
            transition-duration: var(--quick);
        }

        [${avatarMarks.blink}] {
            transition: scale var(--quick);
        }

        [${avatarMarks.breathe}] {
            animation: avatar-breathe 4.8s ease-in-out infinite;
        }

        [${avatarMarks.breathe}="transform"] {
            animation-name: avatar-breathe-transform;
        }

        svg[${avatarHooks.asleep}] [${avatarMarks.breathe}] {
            animation-duration: 8s;
        }

        svg[${avatarMarks.moment}] [${avatarMarks.shown}] {
            animation: avatar-pop var(--medium) var(--ease-bounce);
        }
    }

    @media (prefers-reduced-motion: reduce) {
        :host, svg, svg * {
            animation: none !important;
            transition: none !important;
        }
    }

    svg[${avatarMarks.still}], svg[${avatarMarks.still}] * {
        animation: none !important;
        transition: none !important;
    }

    @keyframes avatar-breathe {
        50% {
            translate: 0 var(--avatar-breathe, 2.25%);
        }
    }

    @keyframes avatar-breathe-transform {
        50% {
            transform: translateY(var(--avatar-breathe, 2.25%));
        }
    }

    @keyframes avatar-pop {
        from {
            scale: 0.8;
        }
    }
}`;

const tags = new Set(avatarTags);
const attributes = new Set(avatarAttributes);
const animations = new Set(["animate", "animateTransform", "animateMotion", "set"]);
const textHolders = new Set(["text", "tspan"]);
const unshown = new Set(["title", "desc"]);
// An element of the same drawing, as url(#id) names it; a picture the server serves of the avatar's folder, each part of its path a plain one.
const ownElement = /^#[A-Za-z_][\w.-]*$/;
const servedPicture = /^\/avatars(\/[\w.~!*'()%-]+)+$/;
const marks = new Map<string, { mood?: Mood; blink?: true; breathe?: true; }>([
    ...moods.map((mood): [string, { mood: Mood; }] => [`mood-${mood}`, { mood }]),
    ["blink", { blink: true }],
    ["breathe", { breathe: true }],
]);

function planElement(node: unknown, refused: string[], isRoot = false): PlannedElement | undefined
{
    if (!isNode(node)) {
        refused.push("an element that is not one");
        return undefined;
    }

    if (!tags.has(node.tag) || (isRoot && node.tag !== "svg")) {
        refused.push(isRoot && tags.has(node.tag) ? `<${node.tag}> as the drawing's root, which is <svg>` : `<${node.tag}>`);
        return undefined;
    }

    const kept: [string, string][] = [];

    for (const [name, value] of Object.entries(node.attributes)) {
        const why = attributeProblem(node.tag, name, value);

        if (why !== undefined) {
            refused.push(why);
            return undefined;
        }

        kept.push([name, value as string]);
    }

    const found = (node.marks ?? []).map((mark) => marks.get(mark)).filter((mark) => mark !== undefined);
    const children: PlannedChild[] = [];

    for (const child of node.children ?? []) {
        if (isText(child)) {
            if (textHolders.has(node.tag)) {
                children.push({ text: child.text });
            } else {
                refused.push(`words in <${node.tag}>`);
            }

            continue;
        }

        // A title or a description is for a picture opened by itself: the host names the avatar, and the page shows no tooltip of the browser's.
        if (isNode(child) && unshown.has(child.tag)) {
            continue;
        }

        const planned = planElement(child, refused);

        if (planned !== undefined) {
            children.push(planned);
        }
    }

    return {
        tag: node.tag,
        attributes: kept,
        moods: found.flatMap((mark) => (mark.mood === undefined ? [] : [mark.mood])),
        blink: found.some((mark) => mark.blink === true),
        breathe: found.some((mark) => mark.breathe === true),
        children,
    };
}

/** Why an attribute keeps its element from being built: not on the list, a handler, an href elsewhere than the drawing, or an animation of what links or runs. */
function attributeProblem(tag: string, name: string, value: unknown): string | undefined
{
    if (typeof value !== "string" || !attributes.has(name) || /^on/i.test(name)) {
        return `${name} on <${tag}>`;
    }

    if (name === "href" && !(ownElement.test(value) || (tag === "image" && servedPicture.test(value) && !/\/\.\.?(\/|$)/.test(value)))) {
        return `href="${value}" on <${tag}>`;
    }

    if (name === "attributeName" && (!animations.has(tag) || /^on|(^|:)href$|^style$|^attributeName$|^id$/i.test(value.trim()))) {
        return `attributeName="${value}" on <${tag}>`;
    }

    return undefined;
}

function isNode(node: unknown): node is AvatarNode
{
    if (typeof node !== "object" || node === null) {
        return false;
    }

    const { tag, attributes, marks, children } = node as Partial<AvatarNode>;
    return typeof tag === "string" && typeof attributes === "object" && attributes !== null && !Array.isArray(attributes)
        && (marks === undefined || (Array.isArray(marks) && marks.every((mark) => typeof mark === "string")))
        && (children === undefined || Array.isArray(children));
}

function isText(child: unknown): child is { text: string; }
{
    return typeof child === "object" && child !== null && !("tag" in child) && typeof (child as { text?: unknown; }).text === "string";
}
