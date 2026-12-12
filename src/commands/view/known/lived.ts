// What the player characters lived, as the log keeps it, read once for a page of the World section (VIEW-14, VIEW-15): when a line falls, the links each line gave
// their knows, the scenes as the journal numbers them with who was in each and how they were seen, the quests that name a page, and how it died.
import type { Context } from "../../../core/context.ts";
import { type LogEntry, readLog } from "../../../core/log.ts";
import { comparableText } from "../../../core/text.ts";
import { goalsIn, links, type Page, pagesWithNameOrAlias, parsePageReference, sectionsAbove, textsIn, type World } from "../../../pages/index.ts";
import { campaignBook } from "../../shared/campaign/book.ts";
import { type Knowledge, knownIntroduction, type KnownLink, knownLink, knownText, knownTextParts, textList } from "../../shared/characters/knowledge.ts";
import { readOpenScene } from "../../shared/scene/scene.ts";
import { shownName } from "../page.ts";

/** When the player characters learned something: at a game date, or before play began; left out where no line of the log says. */
export type Learned = { date: string; } | { before: true; };

/** A part of a page's text as the player characters read it (VIEW-3): the introduction has no name; each with when they learned it, where a line says. */
export interface KnownPart
{
    name?: string;
    secret: boolean;
    text: string;
    learned?: Learned;
}

/** A quest the player characters know that names a page (VIEW-8, VIEW-14): its status, its goals done, and when the line that closed it falls. */
export interface KnownQuest
{
    name: string;
    status: "open" | "done" | "failed";
    goals: { done: number; all: number; };
    closed?: Learned;
}

/** A scene as the journal numbers it (VIEW-9), with the book's chapter that tells it once written, and its place as the player characters know it. */
export interface KnownScene
{
    number: number;
    title: string;
    type?: string;
    date?: string;
    place?: string;
    summary?: string;
    chapter?: { number: number; title: string; };
    /** The scene still open. */
    open?: true;
}

/** A death as the player characters know it: lived in a scene, with its date and the scene's place; or learned later (REV-2), with when they learned it. */
export interface KnownDeath
{
    date?: string;
    place?: string;
    told?: true;
}

/** A scene of the log, with where its lines stand, who was in it, who only by what was seen of them, and the words they were seen by, first given. */
export interface LoggedScene
{
    index: number;
    end?: number;
    place?: Page;
    members: Page[];
    unnamed: Page[];
    /** Each with its place among the names the log gave as seen in the scene, which a page deleted later does not shift. */
    seen: [Page, string, number][];
    shown: KnownScene;
}

/** The log as the player characters lived it, read once for one view. */
export interface Lived
{
    root: string;
    context: Context;
    world: World;
    knowledge: Knowledge;
    log: LogEntry[];
    players: Set<Page>;
    scenes: LoggedScene[];
    /** The links each line gave a player character's knows, in the log's order. */
    knows: { index: number; link: KnownLink; }[];
    pageOf(name: unknown): Page | undefined;
    learnedAt(index: number): Learned | undefined;
}

/** The log read once as the player characters lived it, for the knowledge of the player's view. */
export function livedLog(root: string, context: Context, world: World, knowledge: Knowledge): Lived
{
    const log = readLog(root);
    const pageOf = (name: unknown): Page | undefined => (typeof name === "string" ? pagesWithNameOrAlias(world, parsePageReference(name).name)[0] : undefined);
    const players = new Set((knowledge.each ?? [knowledge]).map((one) => one.pc));
    const played = log.findIndex((entry) => entry.type === "mode-changed" && entry.data.to === "play");
    const start = played >= 0 ? played : log.findIndex((entry) => entry.type === "scene-opened");

    const learnedAt = (index: number): Learned | undefined => {
        const date = log[index]?.date;
        return start < 0 || index < start ? { before: true } : date === undefined ? undefined : { date };
    };

    const lived = { root, context, world, knowledge, log, players, pageOf, learnedAt, knows: knowsLines(log, world, players, pageOf), scenes: [] };
    return { ...lived, scenes: loggedScenes(lived) };
}

/**
 * The scenes a player character was in with someone (VIEW-14): one they were only seen in counts only when a later scene together has them by name, and then
 * with the words they were seen by; until then the stranger might be anyone (D-416).
 */
export function scenesWith(lived: Lived, page: Page): { scene: LoggedScene; seenAs?: string; }[]
{
    const together = lived.scenes.filter((scene) => scene.members.includes(page) && scene.members.some((one) => lived.players.has(one)));
    const named = together.findLast((scene) => !scene.unnamed.includes(page))?.index ?? -1;
    return together.flatMap((scene) => {
        const unnamed = scene.unnamed.includes(page);

        if (unnamed && scene.index > named) {
            return [];
        }

        // Empty where the log kept no words: still only seen, never met by name there.
        const seenAs = unnamed ? scene.seen.find(([one]) => one === page)?.[1] ?? "" : undefined;
        return [{ scene, ...(seenAs === undefined ? {} : { seenAs }) }];
    });
}

/** Where the first line that gave a player character the page, or one of its secrets, stands in the log. */
export function firstKnown(lived: Lived, page: Page): number | undefined
{
    return lived.knows.find((line) => line.link.page === page)?.index;
}

/** The earliest of these places in the log, as when the player characters learned it. */
export function earliest(lived: Lived, indexes: (number | undefined)[]): Learned | undefined
{
    const first = indexes.filter((index): index is number => index !== undefined && index >= 0).sort((one, other) => one - other)[0];
    return first === undefined ? undefined : lived.learnedAt(first);
}

/** The introduction, then the sections and secrets the player characters read, each with the first line that gave one of them it, or a section it is written under. */
export function knownParts(lived: Lived, page: Page): KnownPart[]
{
    const introduction = knownIntroduction(lived.world, lived.knowledge, page);
    const parts = knownTextParts(lived.world, lived.knowledge, page).map((part) => {
        const titles = (part.secret ? [part.name] : [part.name, ...sectionsAbove(part.holder.body, part.name)]).map(comparableText);
        const line = lived.knows.find(({ link }) => link.page === part.holder && link.secret !== undefined && titles.includes(comparableText(link.secret)));
        const learned = line === undefined ? undefined : lived.learnedAt(line.index);
        return { name: part.name, secret: part.secret, text: part.text, ...(learned === undefined ? {} : { learned }) };
    });
    return [...(introduction === "" ? [] : [{ secret: false, text: introduction }]), ...parts];
}

/**
 * The quests the player characters know that the page gave, that have it as their place, or whose text as they know it names it: open first, then by name;
 * whether it gave them.
 */
export function questsNaming(lived: Lived, page: Page): (KnownQuest & { gave: boolean; })[]
{
    const statuses = ["open", "done", "failed"] as const;
    const fieldNames = (value: unknown): boolean => textsIn(value).some((text) => lived.pageOf(links(text)[0]?.page ?? text.trim()) === page);
    return [...lived.knowledge.pages].flatMap((quest) => {
        const status = statuses.find((one) => one === quest.fields.status);

        if (quest.type !== "quest" || status === undefined) {
            return [];
        }

        const gave = fieldNames(quest.fields.giver);
        const text = knownText(lived.world, lived.knowledge, quest);

        if (!gave && !fieldNames(quest.fields.place) && !links(text).some((link) => lived.pageOf(link.page) === page)) {
            return [];
        }

        const goals = goalsIn(text).goals;
        const closing = status === "open"
            ? -1
            : lived.log.findLastIndex((entry) => entry.type === "quest-changed" && entry.visibility === "public" && entry.data.status === status && comparableText(String(entry.data.quest)) === comparableText(quest.name));
        const closed = closing < 0 ? undefined : lived.learnedAt(closing);
        return [{ name: quest.name, status, gave, goals: { done: goals.filter((goal) => goal.done).length, all: goals.length }, ...(closed === undefined ? {} : { closed }) }];
    }).sort((one, other) => Number(one.status !== "open") - Number(other.status !== "open") || one.name.localeCompare(other.name));
}

/**
 * A death as the player characters know it: when the last line that wrote the page dead falls in one of these scenes, lived; else when a public line of a
 * player character learned it after (REV-2), told. None for one not dead now.
 */
export function deathIn(lived: Lived, page: Page, scenes: LoggedScene[], told = true): KnownDeath | undefined
{
    if (page.fields.status !== "dead") {
        return undefined;
    }

    const died = lived.log.findLastIndex((entry) => writtenSet(lived, entry, page, "status") === "dead");
    const scene = died < 0 ? undefined : scenes.find((one) => one.index < died && (one.end === undefined || died < one.end));
    const date = died < 0 ? undefined : lived.log[died].date;

    if (scene !== undefined) {
        return { ...(date === undefined ? {} : { date }), ...(scene.shown.place === undefined ? {} : { place: scene.shown.place }) };
    }

    const learned = told ? lived.log.findIndex((entry, index) => index > died && entry.visibility === "public" && learnedStatus(lived, entry, page) === "dead") : -1;
    const when = learned < 0 ? undefined : lived.log[learned].date;
    return learned < 0 ? undefined : { told: true, ...(when === undefined ? {} : { date: when }) };
}

/** The status a learned line of a player character gave of a page (REV-2); undefined for any other line. */
export function learnedStatus(lived: Lived, entry: LogEntry, page: Page): unknown
{
    const learner = entry.type === "learned" ? lived.pageOf(entry.data.page) : undefined;
    return learner !== undefined && lived.players.has(learner) ? Object.entries(fieldsOf(entry.data.status)).find(([name]) => lived.pageOf(name) === page)?.[1] : undefined;
}

/** The value a line that created or changed this page set a field to; undefined for any other line. */
export function writtenSet(lived: Lived, entry: LogEntry, page: Page, field: string): unknown
{
    return (entry.type === "page-created" || entry.type === "page-updated") && lived.pageOf(entry.data.page) === page ? fieldsOf(entry.data.set)[field] : undefined;
}

/** A value of the log as an object of fields; empty for anything else. */
export function fieldsOf(value: unknown): Record<string, unknown>
{
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** The links each line of the log gave a player character's knows, in the log's order: a reveal's learned line, or a write that added or set knows. */
function knowsLines(log: LogEntry[], world: World, players: Set<Page>, pageOf: (name: unknown) => Page | undefined): Lived["knows"]
{
    return log.flatMap((entry, index) => {
        const written = entry.type === "learned"
            ? textList(entry.data.knows)
            : entry.type === "page-created" || entry.type === "page-updated"
            ? [...textList(fieldsOf(entry.data.add).knows), ...textList(fieldsOf(entry.data.set).knows)]
            : [];
        const learner = written.length === 0 ? undefined : pageOf(entry.data.page);
        return learner === undefined || !players.has(learner) ? [] : written.flatMap(links).map((link) => ({ index, link: knownLink(world, link) }));
    });
}

/**
 * The scenes as the journal numbers them by the public lines that open and close them (VIEW-9): who was in a closed one from its close, in the open one from
 * the scene as it stands; the words someone was seen by from the hidden lines that keep them (D-416), first given.
 */
function loggedScenes(lived: Omit<Lived, "scenes">): LoggedScene[]
{
    const { root, world, knowledge, log, pageOf } = lived;
    const book = campaignBook(root);
    const read: { index: number; end?: number; data: Record<string, unknown>; date?: string; seen: [string, string][]; }[] = [];
    let open: (typeof read)[number] | undefined;

    for (const [index, entry] of log.entries()) {
        if (entry.type === "scene-changed" && open !== undefined) {
            open.seen.push(...Object.entries(fieldsOf(entry.data.seen)).flatMap(([name, words]) => (typeof words === "string" ? [[name, words] as [string, string]] : [])));
            continue;
        }

        if (entry.visibility !== "public" || (entry.type !== "scene-opened" && entry.type !== "scene-closed")) {
            continue;
        }

        if (entry.type === "scene-opened" || open === undefined) {
            open = { index, data: entry.data, ...(entry.date === undefined ? {} : { date: entry.date }), seen: [] };
            read.push(open);
        }

        if (entry.type === "scene-closed") {
            Object.assign(open, { end: index, data: { ...open.data, ...entry.data } });
            open = undefined;
        }
    }

    // Who is in the open scene, and how they are seen, as the scene stands now.
    const current = open === undefined ? undefined : readOpenScene(root).scene;

    if (open !== undefined && current !== undefined) {
        open.data = { ...open.data, with: current.with, left: current.left, unnamed: Object.keys(current.seen ?? {}) };
        open.seen.push(...Object.entries(current.seen ?? {}));
    }

    return read.map((scene, at) => {
        const number = at + 1;
        const pages = (value: unknown): Page[] => [...new Set(textList(value).flatMap((name) => pageOf(name) ?? []))];
        const members = pages([...textList(scene.data.with), ...textList(scene.data.left)]);
        const place = pageOf(scene.data.place);
        const placeName = shownName(world, knowledge, scene.data.place);
        const summary = typeof scene.data.summary === "string" && scene.data.summary.trim() !== "" ? scene.data.summary.trim() : undefined;
        const chapter = book.find((one) => one.first <= number && number <= one.last);
        const seen = scene.seen.flatMap(([name, words], order): [Page, string, number][] => {
            const page = pageOf(name);
            return page === undefined || words.trim() === "" ? [] : [[page, words.trim(), order]];
        });
        return {
            index: scene.index,
            ...(scene.end === undefined ? {} : { end: scene.end }),
            ...(place === undefined ? {} : { place }),
            members,
            unnamed: pages(scene.data.unnamed),
            seen: seen.filter(([page], index) => seen.findIndex(([other]) => other === page) === index),
            shown: {
                number,
                title: String(scene.data.title ?? ""),
                ...(typeof scene.data.type === "string" ? { type: scene.data.type } : {}),
                ...(scene.date === undefined ? {} : { date: scene.date }),
                ...(placeName === undefined ? {} : { place: placeName }),
                ...(summary === undefined ? {} : { summary }),
                ...(chapter === undefined ? {} : { chapter: { number: chapter.number, title: chapter.title } }),
                ...(scene.end === undefined ? { open: true as const } : {}),
            },
        };
    });
}
