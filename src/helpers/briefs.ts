// The briefs of the pictures (D-308, D-388, D-390): a painted one for Codex, an SVG one for Claude, the same subject, never what the table keeps out of sight.
import type { PictureSubject } from "../core/context.ts";

/**
 * The painted brief as the chat makes the picture itself with its own tool (D-390), as Antigravity: saved by the chat, a place 16:9, the widest its tool makes,
 * which the page crops.
 */
export function chatBrief(subject: PictureSubject): string
{
    return paintedBrief(subject).replace(imageAsk, chatAsk).replace("landscape, 21:9", "landscape, 16:9");
}

/** Antigravity's painted brief, with the SVG drawing for when its image tool fails (D-572). */
export function antigravityBrief(subject: PictureSubject): string
{
    return `${chatBrief(subject)}\n${svgInstead}`;
}

/** The SVG brief as the chat draws the picture itself (D-572), as OpenCode: handed back with image, svg, never as a file. */
export function drawnBrief(subject: PictureSubject): string
{
    return `${svgBrief(subject).replace(svgOpening, chatDraw)}\n${handIn}`;
}

/** The painted brief as an image service takes it, as ElevenLabs (D-645): the subject alone, with no words to an agent. */
export function serviceBrief(subject: PictureSubject): string
{
    return paintedBrief(subject).replace(`${imageAsk}\n\n`, "");
}

/** The painted brief of a place's or a quest's picture, a portrait or a creature's head, as Codex makes it. */
export function paintedBrief(subject: PictureSubject): string
{
    if (subject.kind === "portrait") {
        return portraitBrief(subject.name, subject.seen, subject.unseen, subject.who);
    }

    if (subject.kind === "creature") {
        return creatureBrief(subject.name, subject.seen, subject.unseen, subject.who);
    }

    if (subject.kind === "item") {
        return itemBrief(subject.name, subject.seen, subject.unseen);
    }

    if (subject.kind === "deck") {
        return deckBrief(subject.name, subject.seen, subject.unseen);
    }

    return subject.kind === "quest" ? questBrief(subject.name, subject.seen, subject.unseen) : placeBrief(subject.name, subject.seen, subject.unseen);
}

/**
 * The brief of a place's picture (D-308): only what the party sees arriving, wide, without people, creatures or writing, the style the same for the campaign;
 * never what the table's lines and veils keep out of sight.
 */
function placeBrief(name: string, seen: string, unseen: string[] = []): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: wide banner for the location screen of a tabletop role-playing game, landscape, 21:9",
        `Primary request: ${name}, as adventurers see it arriving: ${seen}`,
        paintedStyle,
        "Composition/framing: wide establishing shot at eye level, the subject in the middle third, edges that can be cropped",
        "Constraints: show only what is described; no people or creatures; no text, letters, numbers, signs, captions, logos, watermark or frame",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

/**
 * The brief of a quest's picture (D-388): the quest as the character knows it, as the banner of its card, wide and low, its subject in the middle third; people
 * and creatures only as small figures, no writing; never what the table's lines and veils keep out of sight.
 */
function questBrief(name: string, known: string, unseen: string[] = []): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: wide low banner for a quest card of a tabletop role-playing game, landscape, 16:6",
        `Primary request: the quest ${name}, as an emblem of what it is about: ${known}`,
        paintedStyle,
        "Composition/framing: the subject in the middle third, half of the height shown, edges that can be cropped",
        "Constraints: people or creatures only as small distant figures, never faces; no text, letters, numbers, signs, captions, logos, watermark or frame",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

/**
 * The brief of a portrait of one of the party (D-408): the face, close, for the round token of the dashboard, exactly what the game says they are, their
 * people above all, with the look described, alone on a plain background, without writing; never what the table's lines and veils keep out of sight.
 */
function portraitBrief(name: string, seen: string, unseen: string[] = [], who?: string): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: square portrait for the round token of a character of a tabletop role-playing game, 1:1",
        ...portraitRequest(name, seen, who),
        paintedStyle,
        `Composition/framing: ${faceFraming}`,
        "Constraints: this one figure alone; no text, letters, numbers, signs, captions, logos, watermark or frame",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

/**
 * The brief of a kind of creature's token (D-420): its head, close, for the round token of all its copies, as the character sees it, alone on a plain background,
 * without writing; never what the table's lines and veils keep out of sight.
 */
function creatureBrief(name: string, seen: string, unseen: string[] = [], who?: string): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: square picture of a creature for the round token of a tabletop role-playing game, 1:1",
        ...creatureRequest(name, seen, who),
        paintedStyle,
        `Composition/framing: ${creatureFraming}`,
        "Constraints: this one creature alone; no text, letters, numbers, signs, captions, logos, watermark or frame",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

/** The brief of an item's token (D-634 (4)): the thing alone, whole and close, on a plain background, without writing; never what the lines and veils keep out. */
function itemBrief(name: string, seen: string, unseen: string[] = []): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: square picture of an object for the round token of a tabletop role-playing game, 1:1",
        `Primary request: ${name}: ${seen}`,
        paintedStyle,
        `Composition/framing: ${itemFraming}`,
        "Constraints: this one object alone, no hands or people; no text, letters, numbers, signs, captions, logos, watermark or frame",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

/** The brief of the back of a deck's cards (D-670): one flat design to the edges, alike upside down, without writing; never what the lines and veils keep out. */
function deckBrief(name: string, seen: string, unseen: string[] = []): string
{
    return [
        imageAsk,
        "",
        "Use case: illustration-story",
        "Asset type: the back of the cards of a deck of a tabletop role-playing game, portrait, 3:5",
        `Primary request: the back shared by all the cards of ${name}: ${seen}`,
        "Style/medium: flat ornamental design as printed on old playing cards, two or three colours, clean shapes",
        `Composition/framing: ${deckFraming}`,
        "Constraints: the design alone, no table, hands or other cards; no text, letters, numbers, suits, captions, logos or watermark",
        ...(unseen.length === 0 ? [] : [`Never show: ${unseen.join("; ")}`]),
    ].join("\n");
}

// What every brief asks of the helper first, and the style every picture is painted in.
const imageAsk = "Use your built-in image generation tool to make exactly one new image from the brief below. Do not copy, save or edit any file and run no commands: "
    + 'the caller collects the image itself. If you cannot make it, reply with one line saying why; otherwise reply with only "done".';
const chatAsk = "Make exactly one new image from the brief below with your own image generation tool, as a PNG file.";
const paintedStyle = "Style/medium: painterly digital illustration, fantasy concept art, muted natural colours, soft brushwork";
// A portrait, a person's or a creature's, as a circle crops it.
const faceFraming = "a close-up of the face, centred, from the top of the head to the chin and only a hint of the shoulders, the face filling most of the picture; "
    + "a plain softly lit background, nothing that matters near the corners, which a circle crops";
const creatureFraming = "a close-up of the head, its face or muzzle centred and filling most of the picture, only a hint of the neck; "
    + "a plain softly lit background, nothing that matters near the corners, which a circle crops";
const itemFraming = "the whole object, centred and filling most of the picture, seen slightly from above; "
    + "a plain softly lit background, nothing that matters near the corners, which a circle crops";
const deckFraming = "seen flat from the front, filling the picture to its edges, square corners; a thin frame, a repeated pattern and one emblem in the middle; "
    + "the same turned upside down, so that no card shows which way it lies";

// The SVG drawing as a probe proved it: depth from layers and gradients, a sober palette, and only the elements the engine keeps.
const svgOpening = "Draw exactly one picture as SVG code from the brief below. Reply with the SVG alone, from <svg to </svg>: no words, no code fence.";
const svgStyle = "Style/medium: vector illustration with depth: layered shapes from far to near, gradients for sky, light and water, far layers paler and bluer, "
    + "a few soft blurred shapes for mist and glow; a sober palette of muted natural colours";
// The chat draws the SVG itself, and gives it to the engine in its call.
const chatDraw = "Draw exactly one new picture from the brief below yourself, as SVG code.";
const handIn = "Then call image again for the same page with svg holding the code, from <svg to </svg>: write no file, and do not show the code to the player.";
const svgInstead = "If your image tool fails or you have none, draw it as SVG code instead: one <svg> root with a viewBox of the same proportions, only shapes and gradients, "
    + "no text, script, style or image, under 40 KB; then call image again for the same page with svg holding the code.";
const svgRules = "SVG rules: one <svg> root with only the viewBox above and xmlns; only the elements svg, g, defs, path, rect, circle, ellipse, polygon, polyline, line, "
    + "linearGradient, radialGradient, stop, clipPath, mask, filter, feGaussianBlur; no script, style, text, image, use, a, foreignObject or animation, "
    + "no event attributes, no href, no url() other than url(#id) of this file; under 40 KB";

/** The SVG brief of a place's or a quest's picture, a portrait or a creature's head, as Claude draws it (D-342, D-390): the same subject as the painted one, in shapes the engine keeps. */
export function svgBrief(subject: PictureSubject): string
{
    const never = subject.unseen.length === 0 ? [] : [`Never show: ${subject.unseen.join("; ")}`];
    const portrait = [
        'Asset type: square portrait for the round token of a character of a tabletop role-playing game, viewBox="0 0 1024 1024" (1:1)',
        ...portraitRequest(subject.name, subject.seen, subject.who),
        svgStyle,
        `Composition/framing: ${faceFraming}`,
        "Constraints: this one figure alone; no text, letters, numbers, signs, logos or frame",
    ];
    const creature = [
        'Asset type: square picture of a creature for the round token of a tabletop role-playing game, viewBox="0 0 1024 1024" (1:1)',
        ...creatureRequest(subject.name, subject.seen, subject.who),
        svgStyle,
        `Composition/framing: ${creatureFraming}`,
        "Constraints: this one creature alone; no text, letters, numbers, signs, logos or frame",
    ];
    const item = [
        'Asset type: square picture of an object for the round token of a tabletop role-playing game, viewBox="0 0 1024 1024" (1:1)',
        `Primary request: ${subject.name}: ${subject.seen}`,
        svgStyle,
        `Composition/framing: ${itemFraming}`,
        "Constraints: this one object alone, no hands or people; no text, letters, numbers, signs, logos or frame",
    ];
    const deck = [
        'Asset type: the back of the cards of a deck of a tabletop role-playing game, viewBox="0 0 600 1000" (3:5)',
        `Primary request: the back shared by all the cards of ${subject.name}: ${subject.seen}`,
        "Style/medium: flat ornamental design as printed on old playing cards, two or three colours, clean shapes",
        `Composition/framing: ${deckFraming}`,
        "Constraints: the design alone, no table, hands or other cards; no text, letters, numbers, suits or logos",
    ];
    const lines = subject.kind === "portrait"
        ? portrait
        : subject.kind === "creature"
        ? creature
        : subject.kind === "item"
        ? item
        : subject.kind === "deck"
        ? deck
        : subject.kind === "quest"
        ? [
            'Asset type: wide low banner for a quest card of a tabletop role-playing game, viewBox="0 0 1600 600" (16:6)',
            `Primary request: the quest ${subject.name}, as an emblem of what it is about: ${subject.seen}`,
            svgStyle,
            "Composition/framing: the subject in the middle third, edges that can be cropped; the lower left corner and the top corners plain and darker, where the card writes over it",
            "Constraints: people or creatures only as small distant figures, never faces; no text, letters, numbers, signs, logos or frame",
        ]
        : [
            'Asset type: wide banner for the location screen of a tabletop role-playing game, viewBox="0 0 2100 900" (21:9)',
            `Primary request: ${subject.name}, as adventurers see it arriving: ${subject.seen}`,
            svgStyle,
            "Composition/framing: wide establishing shot at eye level, the subject in the middle third, edges that can be cropped",
            "Constraints: show only what is described; no people or creatures; no text, letters, numbers, signs, logos or frame",
        ];
    return [svgOpening, "", ...lines, ...never, svgRules].join("\n");
}

/** A portrait's request: who it is, what the game says they are, and the look described; faithful to their people as the game has them (D-408). */
function portraitRequest(name: string, seen: string, who: string | undefined): string[]
{
    return who === undefined || who === ""
        ? [`Primary request: a portrait of ${name}: ${seen}`]
        : [
            `Primary request: a portrait of ${name}, ${who}: ${seen}`,
            `Faithfulness: exactly what the game says they are (${who}), first their people as this game world has them, its build, features and colouring, `
            + "then the look described; nothing of another people",
        ];
}

/** A creature's request: what it is as far as the character knows, and what is seen of it (D-420). */
function creatureRequest(name: string, seen: string, who: string | undefined): string[]
{
    return who === undefined || who === ""
        ? [`Primary request: the head of ${name}: ${seen}`]
        : [`Primary request: the head of ${name}, ${who}: ${seen}`, `Faithfulness: exactly what the game says it is (${who}), as this game world has it, then the look described`];
}
