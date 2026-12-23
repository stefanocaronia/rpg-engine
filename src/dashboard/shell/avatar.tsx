// The game master's avatar, drawn at any size (D-662): a living drawing built element by element in a shadow root of its host, never from markup, its own CSS
// in a style sheet of that root alone; or a picture for each mood, as images, which run nothing. Large, it shows the master's mood, a moment's pop, the master
// away, blinks now and then and breathes; small, the avatar's small one, or its neutral face, still. The host clips whatever the drawing does to its box.
// Where the player asked for less motion nothing moves: neither the page's motion nor the drawing's own, and a picture shows its first frame.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { AvatarDrawing, Mood, PicturesShownAvatar, ShownAvatar } from "../data.ts";
import { useMedia } from "../parts/card.tsx";
import { avatarHooks, avatarMarks, avatarPageCss, breathesBy, planDrawing, type PlannedDrawing, type PlannedElement } from "./avatar-tree.ts";

// A blink lasts this long, every few seconds: the eyes close and open again, each in the style sheet's --quick.
const blinkLength = 200;
const blinkEvery = { least: 3500, most: 7000 };
const lessMotion = "(prefers-reduced-motion: reduce)";
const svgNamespace = "http://www.w3.org/2000/svg";
// The largest a still picture is drawn, a side: sharp at twice the largest the page shows an avatar.
const stillSide = 512;

/**
 * An avatar, large: in the mood given, popping into it for a moment, away; or `small`, the avatar's small one, still. Named for a screen reader by `label`,
 * hidden from it without one.
 */
export function AvatarView({ avatar, mood = "neutral", asleep = false, moment = false, small = false, className, label }: {
    avatar: ShownAvatar;
    mood?: Mood;
    asleep?: boolean;
    moment?: boolean;
    small?: boolean;
    className: string;
    label?: string | undefined;
})
{
    const reduced = useMedia(lessMotion);
    const host = { className, label };

    if (avatar.form === "pictures") {
        const shown = small ? avatar.small ?? avatar.moods.neutral : undefined;
        return shown !== undefined
            ? <PictureHost key={`${avatar.id}:small`} {...host} url={shown} />
            : <PicturesHost key={avatar.id} {...host} avatar={avatar} mood={mood} asleep={asleep} reduced={reduced} />;
    }

    if (small) {
        const given = avatar.small;
        return given !== undefined && "picture" in given
            ? <PictureHost key={`${avatar.id}:small`} {...host} url={given.picture} />
            : <LivingHost key={`${avatar.id}:small`} {...host} id={avatar.id} drawing={given ?? avatar.drawing} {...(given === undefined ? { mood: "neutral" as const } : {})} still />;
    }

    return <LivingHost key={avatar.id} {...host} id={avatar.id} drawing={avatar.drawing} mood={mood} asleep={asleep} moment={moment} still={reduced} />;
}

/** The host of a drawing: its own box, its name for a screen reader or hidden from one. */
function hostProps(className: string, label: string | undefined): Record<string, string | undefined>
{
    return { class: `avatar ${className}`, role: label === undefined ? undefined : "img", "aria-label": label, "aria-hidden": label === undefined ? "true" : undefined };
}

/** A living drawing in a shadow root of its host, its mood, the master away and a moment's pop written on its root; still, nothing of it moves. */
function LivingHost({ id, drawing, mood, asleep = false, moment = false, still, className, label }: {
    id: string;
    drawing: AvatarDrawing;
    mood?: Mood;
    asleep?: boolean;
    moment?: boolean;
    still: boolean;
    className: string;
    label: string | undefined;
})
{
    const host = useRef<HTMLSpanElement>(null);
    const [svg, setSvg] = useState<SVGSVGElement>();

    useLayoutEffect(() => {
        const element = host.current;

        if (element === null) {
            return;
        }

        const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
        root.adoptedStyleSheets = [pageSheet(), drawingSheet(drawing)];
        const built = builtDrawing(id, drawing);
        root.replaceChildren(...(built === undefined ? [] : [built]));
        setSvg(built);
    }, [drawing]);

    useLayoutEffect(() => {
        if (svg === undefined) {
            return;
        }

        if (mood !== undefined) {
            svg.setAttribute(avatarHooks.mood, showMood(svg, mood));
        }

        svg.toggleAttribute(avatarHooks.asleep, asleep);
        svg.toggleAttribute(avatarMarks.moment, moment);
        svg.toggleAttribute(avatarMarks.still, still);

        // The drawing's own SMIL, which no style sheet stops.
        if (still) {
            svg.pauseAnimations();
        } else {
            svg.unpauseAnimations();
        }
    }, [svg, mood, asleep, moment, still]);

    useBlink(svg, svg !== undefined && !still && !asleep && svg.querySelector(`[${avatarMarks.blink}]`) !== null);
    return <span ref={host} {...hostProps(className, label)} />;
}

/** Shows the group of the mood asked for, or the neutral one where the drawing has none for it; the mood shown. */
function showMood(svg: SVGSVGElement, mood: Mood): Mood
{
    const groups = [...svg.querySelectorAll(`[${avatarMarks.moods}]`)];
    const has = (wanted: Mood): boolean => groups.some((group) => moodsOf(group).includes(wanted));
    const shown = has(mood) ? mood : "neutral";
    groups.forEach((group) => group.toggleAttribute(avatarMarks.shown, moodsOf(group).includes(shown)));
    return shown;
}

function moodsOf(group: Element): string[]
{
    return (group.getAttribute(avatarMarks.moods) ?? "").split(" ");
}

/** Awake, the parts that blink shut now and then, for a moment. */
function useBlink(svg: SVGSVGElement | undefined, on: boolean): void
{
    useEffect(() => {
        if (svg === undefined || !on) {
            return;
        }

        let timer: number | undefined;
        let opening: number | undefined;

        const blink = (): void => {
            svg.setAttribute(avatarMarks.blinking, "");
            opening = window.setTimeout(() => svg.removeAttribute(avatarMarks.blinking), blinkLength);
            timer = window.setTimeout(blink, blinkEvery.least + Math.random() * (blinkEvery.most - blinkEvery.least));
        };

        timer = window.setTimeout(blink, blinkEvery.least);

        return () => {
            window.clearTimeout(timer);
            window.clearTimeout(opening);
            svg.removeAttribute(avatarMarks.blinking);
        };
    }, [svg, on]);
}

/** A picture for each mood, all asked for at once, the one shown faded in over the other; away, its own picture or the neutral one dimmed; a first frame alone under less motion. */
function PicturesHost({ avatar, mood, asleep, reduced, className, label }: {
    avatar: PicturesShownAvatar;
    mood: Mood;
    asleep: boolean;
    reduced: boolean;
    className: string;
    label: string | undefined;
})
{
    const files = [...new Set([...Object.values(avatar.moods), ...(avatar.asleep === undefined ? [] : [avatar.asleep])])];
    const shown = asleep ? avatar.asleep ?? avatar.moods.neutral : avatar.moods[mood] ?? avatar.moods.neutral;
    const dim = asleep && avatar.asleep === undefined;
    return (
        <span {...hostProps(className, label)}>
            <span class={dim ? "avatar-pictures dim" : "avatar-pictures"}>
                {reduced
                    ? <StillPicture url={shown} />
                    : files.map((file) => <img key={file} src={file} alt="" decoding="async" class={file === shown ? "shown" : undefined} draggable={false} />)}
            </span>
        </span>
    );
}

/** One picture, its first frame. */
function PictureHost({ url, className, label }: { url: string; className: string; label: string | undefined; })
{
    return (
        <span {...hostProps(className, label)}>
            <span class="avatar-pictures still">
                <StillPicture url={url} />
            </span>
        </span>
    );
}

/** A picture's first frame on a canvas: an animated one stands still, which no style sheet can make it do. */
function StillPicture({ url }: { url: string; })
{
    const canvas = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        let gone = false;
        void stillFrame(url).then((frame) => {
            const element = canvas.current;

            if (gone || frame === undefined || element === null) {
                return;
            }

            element.width = frame.width;
            element.height = frame.height;
            element.getContext("2d")?.drawImage(frame, 0, 0);
        });

        return () => {
            gone = true;
        };
    }, [url]);

    return <canvas ref={canvas} class="shown" aria-hidden="true" />;
}

/**
 * A picture's first frame, drawn once for every place that shows it: a WebP, a GIF or a PNG decoded at its first frame where the browser can, else the
 * picture as the browser draws it into a canvas; undefined when it does not load.
 */
function stillFrame(url: string): Promise<HTMLCanvasElement | undefined>
{
    let frame = stills.get(url);

    if (frame === undefined) {
        frame = drawnStill(url).catch(() => undefined);
        stills.set(url, frame);
    }

    return frame;
}

const stills = new Map<string, Promise<HTMLCanvasElement | undefined>>();

async function drawnStill(url: string): Promise<HTMLCanvasElement | undefined>
{
    const decoded = await firstDecoded(url);
    const source: CanvasImageSource | undefined = decoded ?? await loadedImage(url);

    if (source === undefined) {
        return undefined;
    }

    const [width, height] = decoded !== undefined ? [decoded.displayWidth, decoded.displayHeight] : [(source as HTMLImageElement).naturalWidth, (source as HTMLImageElement).naturalHeight];
    // A decoded picture is never drawn larger than it is; an SVG, which the browser sizes at 150 pixels when it names a viewBox alone, at the largest; one
    // without a size at all, square.
    const largest = width > 0 && height > 0 ? stillSide / Math.max(width, height) : 0;
    const scale = decoded !== undefined ? Math.min(1, largest) : largest;
    const canvas = document.createElement("canvas");
    canvas.width = scale === 0 ? stillSide : Math.round(width * scale);
    canvas.height = scale === 0 ? stillSide : Math.round(height * scale);
    canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    decoded?.close();
    return canvas;
}

/** A picture's first frame as the browser's image decoder gives it, for the kinds it decodes; undefined for an SVG, or a browser without one. */
async function firstDecoded(url: string): Promise<VideoFrame | undefined>
{
    if (typeof ImageDecoder === "undefined") {
        return undefined;
    }

    const response = await fetch(url);
    const type = response.headers.get("Content-Type")?.split(";")[0]?.trim() ?? "";

    if (!response.ok || type === "" || type === "image/svg+xml" || !(await ImageDecoder.isTypeSupported(type))) {
        return undefined;
    }

    const decoder = new ImageDecoder({ data: await response.arrayBuffer(), type });

    try {
        return (await decoder.decode({ frameIndex: 0 })).image;
    } finally {
        decoder.close();
    }
}

async function loadedImage(url: string): Promise<HTMLImageElement | undefined>
{
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
}

/** A drawing built from its plan, its root hidden from a screen reader, as its host names it; what the plan left out told in the console, once. */
function builtDrawing(id: string, drawing: AvatarDrawing): SVGSVGElement | undefined
{
    const plan = plannedDrawing(drawing);

    if (plan.refused.length > 0 && !warned.has(id)) {
        warned.add(id);
        console.warn(`The avatar ${id} holds what the page never draws, left out: ${plan.refused.join("; ")}.`);
    }

    if (plan.root === undefined) {
        return undefined;
    }

    const svg = built(plan.root, drawing.css) as SVGSVGElement;
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    return svg;
}

/** An element and all it holds, one by one, by their names on the lists: never markup; `css`, the drawing's. */
function built(plan: PlannedElement, css: string): Element
{
    const element = document.createElementNS(svgNamespace, plan.tag);
    plan.attributes.forEach(([name, value]) => element.setAttribute(name, value));

    if (plan.moods.length > 0) {
        element.setAttribute(avatarMarks.moods, plan.moods.join(" "));
    }

    if (plan.breathe) {
        element.setAttribute(avatarMarks.breathe, breathesBy(plan, css));
    }

    element.toggleAttribute(avatarMarks.blink, plan.blink);
    element.append(...plan.children.map((child) => ("text" in child ? document.createTextNode(child.text) : built(child, css))));
    return element;
}

// The plans of the drawings, and their style sheets, made once for each drawing however many places show it; the avatars already told of in the console.
const plans = new WeakMap<AvatarDrawing, PlannedDrawing>();
const drawingSheets = new WeakMap<AvatarDrawing, CSSStyleSheet>();
const warned = new Set<string>();
let ownSheet: CSSStyleSheet | undefined;

function plannedDrawing(drawing: AvatarDrawing): PlannedDrawing
{
    let plan = plans.get(drawing);

    if (plan === undefined) {
        plan = planDrawing(drawing.root);
        plans.set(drawing, plan);
    }

    return plan;
}

/** The page's own sheet of every living avatar, made once and shared by all. */
function pageSheet(): CSSStyleSheet
{
    if (ownSheet === undefined) {
        ownSheet = new CSSStyleSheet();
        ownSheet.replaceSync(avatarPageCss);
    }

    return ownSheet;
}

/** A drawing's own CSS as a sheet of its shadow root alone: constructed, as the page's policy lets in, and never reaching the page. */
function drawingSheet(drawing: AvatarDrawing): CSSStyleSheet
{
    let sheet = drawingSheets.get(drawing);

    if (sheet === undefined) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(typeof drawing.css === "string" ? drawing.css : "");
        drawingSheets.set(drawing, sheet);
    }

    return sheet;
}
