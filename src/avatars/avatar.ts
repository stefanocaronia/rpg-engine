// An avatar of the game master (D-662): a folder of data, avatar.yaml with a living drawing or a picture for each mood, read and checked as a theme is.
// What fails a check is not offered, and each problem says what is wrong and the fix.
import { extname, isAbsolute, join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { type Mood, moods } from "../core/mood.ts";
import { packageFile } from "../core/packages/file.ts";
import { files } from "../core/store.ts";
import { type Drawing, isElement, readDrawing, readXml, type XmlElement } from "./drawing/index.ts";
import { pictureSize } from "./pictures.ts";

/** The name of an avatar's file in its folder. */
export const avatarFileName = "avatar.yaml";

/** What every avatar gives: its name, version, the lowest rpg-engine that reads it, a line saying what it is, and the folder it is read from. */
interface AvatarBase
{
    name: string;
    version?: string;
    engine?: string;
    description?: string;
    folder: string;
}

/** A living drawing: one SVG with a group for each mood, and a small one, living too when it is an SVG, else a picture. */
export interface LivingAvatar extends AvatarBase
{
    form: "drawing";
    drawing: Drawing & { file: string; };
    small?: (Drawing & { file: string; }) | { picture: string; };
}

/** A picture for each mood, files of the folder, with a small one and one for the master away when it gives them. */
export interface PicturesAvatar extends AvatarBase
{
    form: "pictures";
    moods: Record<Mood, string>;
    small?: string;
    asleep?: string;
}

/** An avatar as read, its files checked. */
export type Avatar = LivingAvatar | PicturesAvatar;

/** An avatar as read: the avatar when it passes every check, else none and what to fix, each a line. */
export interface AvatarReading
{
    avatar?: Avatar;
    problems: string[];
}

// What an avatar's file may weigh at most, and how large a PNG or WebP must be at least: a mood's, shown large, and the small one, shown at 20 to 32 pixels.
const mostBytes = 1_000_000;
const leastSide = 256;
const leastSmallSide = 64;
const pictureKinds = [".svg", ".png", ".webp"];
const imageKinds = [".png", ".webp", ".jpg", ".jpeg"];

const fileName = z.string().trim().min(1);
const line = (most: number) => z.string().trim().min(1).max(most).regex(/^[^\n\r]*$/, { error: "write it on one line" });

const avatarSchema = z.object({
    name: line(80),
    version: z.union([z.string().min(1), z.number()]).transform(String).optional(),
    // The lowest rpg-engine that reads it, such as "0.59": checked as it is installed.
    engine: z.string({ error: 'engine is written in quotes, as engine: "0.59": without them YAML reads 0.60 as the number 0.6' }).regex(/^\d+(\.\d+){0,2}$/, 'engine is the lowest rpg-engine version, such as "0.59", not a range').optional(),
    description: line(200).optional(),
    drawing: fileName.optional(),
    moods: z.object(Object.fromEntries(moods.map((mood) => [mood, fileName])) as Record<Mood, typeof fileName>).strict().optional(),
    small: fileName.optional(),
    asleep: fileName.optional(),
}).strict();

/** Reads and checks the avatar in this folder: its keys, its files, and a living drawing held to the allow-list. */
export function readAvatar(folder: string): AvatarReading
{
    const text = files().text(join(folder, avatarFileName));

    if (text === undefined) {
        return { problems: [`there is no ${avatarFileName} in ${folder}`] };
    }

    let data: unknown;

    try {
        data = parse(text);
    } catch (error) {
        return { problems: [`${avatarFileName} is not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`] };
    }

    const parsed = avatarSchema.safeParse(data ?? {});

    if (!parsed.success) {
        return { problems: parsed.error.issues.map(issueText) };
    }

    const given = parsed.data;
    const base: AvatarBase = {
        name: given.name,
        ...(given.version === undefined ? {} : { version: given.version }),
        ...(given.engine === undefined ? {} : { engine: given.engine }),
        ...(given.description === undefined ? {} : { description: given.description }),
        folder,
    };

    if (given.drawing !== undefined && given.moods !== undefined) {
        return { problems: ["drawing and moods are both given; an avatar is a living drawing or a picture for each mood, never both: keep one"] };
    }

    if (given.drawing === undefined && given.moods === undefined) {
        return { problems: ["neither drawing nor moods is given; give drawing: avatar.svg for a living drawing, or moods: with a picture for each of the 13 moods"] };
    }

    return given.drawing === undefined ? picturesAvatar(base, given as typeof given & { moods: Record<Mood, string>; }) : livingAvatar(base, given.drawing, given);
}

/**
 * The files an avatar.yaml names, with forward slashes, as written from its folder: its drawing or its moods' pictures, its small one and the one asleep,
 * and the pictures a drawing shows, read by `read`. None when it does not read: its checks say why.
 */
export function avatarFilesNamed(text: string, read: (name: string) => string | undefined = () => undefined): string[]
{
    let data: unknown;

    try {
        data = parse(text);
    } catch {
        return [];
    }

    const given = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    const pictures = typeof given.moods === "object" && given.moods !== null ? Object.values(given.moods) : [];
    const named = [given.drawing, given.small, given.asleep, ...pictures].filter((one): one is string => typeof one === "string").map(written);
    const drawn = named.filter((name) => name.toLowerCase().endsWith(".svg")).flatMap((name) => imagesOf(read(name)));
    return [...new Set([...named, ...drawn])];
}

/** The files of the folder the page may be served of an avatar: a living one's pictures and small picture, or the pictures of each mood. */
export function avatarFilesServed(avatar: Avatar): string[]
{
    if (avatar.form === "drawing") {
        const small = avatar.small === undefined ? [] : "picture" in avatar.small ? [avatar.small.picture] : avatar.small.images;
        return [...new Set([...avatar.drawing.images, ...small])];
    }

    return [...new Set([...Object.values(avatar.moods), ...(avatar.small === undefined ? [] : [avatar.small]), ...(avatar.asleep === undefined ? [] : [avatar.asleep])])];
}

function livingAvatar(base: AvatarBase, drawingFile: string, given: { small?: string; asleep?: string; }): AvatarReading
{
    const problems: string[] = [];
    const drawing = drawingOf(base.folder, "drawing", drawingFile, true, problems);
    let small: LivingAvatar["small"];

    if (given.asleep !== undefined) {
        problems.push("asleep: goes with moods alone; a living drawing shows the master away by shutting what its blink mark marks: take asleep out");
    }

    if (given.small !== undefined && extname(given.small).toLowerCase() === ".svg") {
        small = drawingOf(base.folder, "small", given.small, false, problems);
    } else if (given.small !== undefined && pictureProblems(base.folder, "small", given.small, problems, leastSmallSide)) {
        small = { picture: written(given.small) };
    }

    return problems.length > 0 || drawing === undefined ? { problems } : { avatar: { ...base, form: "drawing", drawing, ...(small === undefined ? {} : { small }) }, problems };
}

function picturesAvatar(base: AvatarBase, given: { moods: Record<Mood, string>; small?: string; asleep?: string; }): AvatarReading
{
    const problems: string[] = [];

    // A file named by several moods, or by small and asleep too, is told of once, by the first that names it.
    const named = [...moods.map((mood) => [`moods.${mood}`, given.moods[mood]] as const), ["small", given.small] as const, ["asleep", given.asleep] as const];
    const checked = new Set<string>();

    for (const [place, name] of named) {
        if (name !== undefined && !checked.has(written(name))) {
            checked.add(written(name));
            pictureProblems(base.folder, place, name, problems, place === "small" ? leastSmallSide : leastSide);
        }
    }

    if (problems.length > 0) {
        return { problems };
    }

    const chosen = Object.fromEntries(moods.map((mood) => [mood, written(given.moods[mood])])) as Record<Mood, string>;
    return {
        avatar: { ...base, form: "pictures", moods: chosen, ...(given.small === undefined ? {} : { small: written(given.small) }), ...(given.asleep === undefined ? {} : { asleep: written(given.asleep) }) },
        problems,
    };
}

/** A living drawing of the folder, read and held to the allow-list; undefined, with its problems added, when it fails. */
function drawingOf(folder: string, place: string, name: string, needsMoods: boolean, problems: string[]): (Drawing & { file: string; }) | undefined
{
    const wrong = fileProblem(folder, name, [".svg"]);

    if (wrong !== undefined) {
        problems.push(`${place}: ${wrong}`);
        return undefined;
    }

    const file = written(name);
    const text = files().text(packageFile(folder, file) ?? "") ?? "";
    const imageProblem = (image: string): string | undefined => fileProblem(folder, image, imageKinds) ?? kindProblem(folder, image);
    const read = readDrawing(text, file, { moods: needsMoods, imageProblem });

    if ("problems" in read) {
        problems.push(...read.problems.map((problem) => `${place}: ${problem}`));
        return undefined;
    }

    return { ...read.drawing, file };
}

/** Adds what keeps a picture of the folder from standing for a mood, small or asleep: its file, its kind by its bytes, square, large enough. Whether it passes. */
function pictureProblems(folder: string, place: string, name: string, problems: string[], least = leastSide): boolean
{
    const wrong = fileProblem(folder, name, pictureKinds) ?? kindProblem(folder, name);
    const size = wrong === undefined ? pictureSize(files().bytes(packageFile(folder, written(name)) ?? "") ?? new Uint8Array()) : undefined;
    const sides = size?.width === undefined || size.height === undefined ? undefined : `${size.width}×${size.height}`;
    const shape = size === undefined
        ? undefined
        : size.width === undefined || size.height === undefined
        ? size.kind === "svg" ? `"${name}" gives no square viewBox; give its <svg> one, as viewBox="0 0 512 512"` : `"${name}" does not say its size; save it again from the drawing program`
        : size.width !== size.height
        ? `"${name}" is ${sides}; a mood's picture is square`
        : size.kind !== "svg" && size.width < least
        ? `"${name}" is ${sides}; ${least === leastSide ? `a picture is at least ${least} pixels a side, 512 is good` : `the small picture is at least ${least} pixels a side`}`
        : undefined;
    const problem = wrong ?? shape ?? (size?.kind === "svg" ? pageColourProblem(folder, name) : undefined);

    if (problem !== undefined) {
        problems.push(`${place}: ${problem}`);
    }

    return problem === undefined;
}

/**
 * A picture that reads a colour it never sets, as var(--robot-body): the page shows a picture as an image, which gets nothing of the page's, so it would
 * show its fallback, or nothing, on every theme, without a word.
 */
function pageColourProblem(folder: string, name: string): string | undefined
{
    const text = files().text(packageFile(folder, written(name)) ?? "") ?? "";
    const set = new Set([...text.matchAll(/(--[\w-]+)\s*:/g)].map((found) => found[1]));
    const read = [...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((found) => found[1]).find((property) => !set.has(property));
    return read === undefined
        ? undefined
        : `"${name}" reads var(${read}), which a picture never gets from the page: it would show its fallback on every theme; write the colour itself, or make a living drawing (drawing:) to follow the theme`;
}

/** What is wrong with a file an avatar names, if anything: outside its folder, an address of the web, of another kind, missing, or too heavy. */
function fileProblem(folder: string, name: string, kinds: string[]): string | undefined
{
    if (/^[a-z][a-z\d+.-]*:/i.test(name) || name.startsWith("//")) {
        return `"${name}" must be a file of the avatar's folder, such as moods/happy.webp; an avatar never reaches the web`;
    }

    if (isAbsolute(name) || name.split(/[\\/]/).includes("..")) {
        return `"${name}" must be a file of the avatar's folder, written from it, such as moods/happy.webp`;
    }

    if (!kinds.includes(extname(name).toLowerCase())) {
        return `"${name}" must be ${kinds.length === 1 ? "an" : "a"} ${kinds.slice(0, -1).join(", ")}${kinds.length === 1 ? "" : " or "}${kinds.at(-1)} file`;
    }

    const path = packageFile(folder, written(name));

    if (path === undefined) {
        return `"${name}" is not in the avatar's folder ${folder}${similar(folder, name)}; names are written as on disk, capitals too`;
    }

    const size = files().size(path) ?? 0;
    return size > mostBytes ? `"${name}" weighs ${Math.round(size / 1000)} KB; an avatar's file weighs at most ${mostBytes / 1000} KB` : undefined;
}

/** What keeps a file from being the picture its name says, by its first bytes; undefined when it is one. */
function kindProblem(folder: string, name: string): string | undefined
{
    const size = pictureSize(files().bytes(packageFile(folder, written(name)) ?? "", 4096) ?? new Uint8Array());
    const said = extname(name).toLowerCase().replace(".jpeg", ".jpg").slice(1);
    return size?.kind === said ? undefined : `"${name}" is no ${said.toUpperCase()} picture, whatever its name says`;
}

/** The files of the same folder, to say which one was meant: those of the same name but its case or its kind first, each written from the avatar's folder. */
function similar(folder: string, name: string): string
{
    const parts = written(name).split("/");
    const within = parts.slice(0, -1);
    const bare = (file: string): string => file.slice(0, file.length - extname(file).length).toLowerCase();
    const wanted = bare(parts.at(-1) ?? "");
    const there = files().entries(join(folder, ...within)).map((entry) => entry.name).sort();
    const alike = there.filter((file) => bare(file) === wanted && /\.(svg|png|webp|jpe?g)$/i.test(file));
    const told = [...alike, ...there.filter((file) => !alike.includes(file))].slice(0, 6).map((file) => [...within, file].join("/"));
    return told.length === 0 ? "" : alike.length > 0 ? `; there is ${told.slice(0, alike.length).join(", ")}` : `; there are ${told.join(", ")}`;
}

/** The pictures a drawing's <image> elements show, as written; none when it does not read. */
function imagesOf(text: string | undefined): string[]
{
    const read = text === undefined ? undefined : readXml(text);
    return read === undefined || "problem" in read ? [] : imagesIn(read.root);
}

function imagesIn(element: XmlElement): string[]
{
    const href = element.name === "image" ? element.attributes.find(([name]) => name === "href" || name === "xlink:href")?.[1] : undefined;
    return [...(href === undefined ? [] : [written(href)]), ...element.children.filter(isElement).flatMap(imagesIn)];
}

/** A name as written from an avatar's folder, with forward slashes and no ./ before it. */
function written(name: string): string
{
    return name.replaceAll("\\", "/").replace(/^(\.\/)+/, "");
}

/** A zod issue of avatar.yaml as a line: where, and what to write. */
function issueText(issue: z.core.$ZodIssue): string
{
    const place = issue.path.map(String).join(".");
    const keys = issue.code === "unrecognized_keys" ? issue.keys : [];

    if (keys.length > 0) {
        const unknown = `${place === "" ? "" : `${place}: `}unknown ${keys.length === 1 ? "key" : "keys"} ${keys.map((key) => `"${key}"`).join(", ")}`;
        return place === "moods"
            ? `${unknown}; the moods are ${moods.join(", ")}`
            : `${unknown}; an avatar.yaml gives name, version, engine, description, drawing or moods, small and asleep`;
    }

    const missing = issue.code === "invalid_type" && /received undefined/.test(issue.message);

    if (missing && place.startsWith("moods.")) {
        return `${place}: missing; an avatar of pictures gives one for each of the 13 moods: ${moods.join(", ")}`;
    }

    if (missing && place === "name") {
        return "name: missing; give the avatar's name, as name: Old Wizard";
    }

    return `${place}: ${missing ? "missing" : issue.message}`;
}
