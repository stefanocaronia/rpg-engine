// The player's journal (D-367, VIEW-8, VIEW-9): the quests the player character knows, as a video game's quest log, with their goals, counters, clock and
// deadline; and the story by its scenes, as chapters, each with what the diary tells of it.
import { type LogEntry, readLog } from "../../core/log.ts";
import type { Mood } from "../../core/mood.ts";
import { comparableText } from "../../core/text.ts";
import { goalsIn, links, type Page, textsIn, type World } from "../../pages/index.ts";
import { type GameDate, readGameDate } from "../../time/index.ts";
import type { StoryScene, WrittenChapter } from "../shared/campaign/book.ts";
import { measuresText, questMeasures } from "../shared/campaign/quests.ts";
import { type Knowledge, knownSecretsApart, knownText } from "../shared/characters/knowledge.ts";
import type { SeenEffect } from "../shared/scene/effects.ts";

/** A quest as the journal shows it (VIEW-8). */
export interface ShownQuest
{
    name: string;
    /** Planned only in a campaign for writing, whose quests are all still to come (AUT-6). */
    status: "open" | "planned" | "done" | "failed";
    main: boolean;
    giver?: string;
    place?: string;
    /** Its text as the character knows it, without the goals. */
    text: string;
    /** Its secrets in that text that only some of the player characters discovered, each with who (VIEW-12). */
    knownBy?: { secret: string; who: string[]; }[];
    goals: { text: string; done: boolean; }[];
    /** Its fields that are counters with a maximum, as clues: 3/5. */
    counters: { field: string; value: number; max: number; }[];
    /** Its clock, with what happens when it fills when the master named it (clock-name, D-369). */
    clock?: { value: number; max: number; name?: string; };
    /** Its deadline, a game date, with the minutes still to come, below zero once passed; none before the game has a date. */
    deadline?: { date: string; minutes?: number; };
    /** Its picture, as the character knows the quest (D-388). */
    picture?: { file: string; version: number; };
    /** Its place's picture and kind, as the character knows the place, which its card shows when the quest has no picture (D-389). */
    placePicture?: { file: string; version: number; };
    placeKind?: string;
}

/** A scene as a chapter of the story (VIEW-9); without a title, what happened between scenes. */
export interface ShownChapter
{
    title?: string;
    /** Its number among the scenes, from the first (D-384). */
    number?: number;
    type?: string;
    place?: string;
    /** The place's kind and picture, as the player character knows the place, else that of the nearest place that holds it (D-384). */
    kind?: string;
    picture?: { file: string; version: number; };
    date?: string;
    summary?: string;
    open: boolean;
    facts: JournalFact[];
}

/** A line of a companion's diary as the journal shows it (DIA-4): who wrote it, as the character knows them, when in the game, what, and the story of its day. */
export interface ShownThought
{
    who: string;
    date?: string;
    text: string;
    story?: ThoughtStory;
}

/** The scene a diary's line was written after on its game day (T-491), with the book's chapter that tells it, once written. */
export interface ThoughtStory
{
    scene: number;
    title: string;
    chapter?: { number: number; title: string; };
}

/** A companion whose diary the journal shows (T-491): their name as the character knows them, their picture, their mood but a neutral one, and whether they died. */
export interface ShownDiarist
{
    who: string;
    image?: { file: string; version: number; };
    mood?: Mood;
    dead?: true;
}

/**
 * The story of a diary's line (T-491): the last scene of its game day that opened before it, by their places in the log when both are known (`written`, a
 * scene's `at`), else at or before its hour; and the chapter of the book that tells it. None on a day with no scene before it, or for a line with no date.
 */
export function thoughtStory(date: string | undefined, written: number | undefined, scenes: (StoryScene & { at?: number; })[], book: WrittenChapter[]): ThoughtStory | undefined
{
    const day = readGameDate(date);

    if (day === undefined) {
        return undefined;
    }

    const scene = scenes.findLast((one) => {
        const opened = readGameDate(one.date);
        return opened?.day === day.day && (written === undefined || one.at === undefined ? (opened.minute ?? 0) <= (day.minute ?? Infinity) : one.at < written);
    });

    if (scene === undefined) {
        return undefined;
    }

    const chapter = book.find((one) => one.first <= scene.number && scene.number <= one.last);
    return { scene: scene.number, title: scene.title, ...(chapter === undefined ? {} : { chapter: { number: chapter.number, title: chapter.title } }) };
}

/**
 * A fact of the story as the journal tells it (VIEW-9), as data the dashboard writes in its language, with its game date: who and where as the character knows
 * them, someone, creature and somewhere for those it does not (D-254); an effect with its end, and the line status gives it.
 */
export type StoryFact =
    & { date?: string; }
    & (
        | { kind: "scene-opened"; title: string; type: string; }
        | { kind: "scene-closed"; title: string; type: string; summary: string; }
        | { kind: "roll"; who?: string; result: string; }
        | { kind: "roll-revealed"; }
        | { kind: "counter"; who: string; field: string; before: string; after: string; stack?: boolean; upkeep?: true; }
        | { kind: "time"; from?: string; to: string; }
        | { kind: "moved"; who: string[]; to?: string; }
        | { kind: "learned"; who: string; what: string[]; /** How pages stand now, learned with reveal's status (REV-2): Varro, dead. */ status?: { who: string; status: string; }[]; }
        | ({ kind: "effect"; who: string; } & SeenEffect)
        | { kind: "effect-ended"; who: string; effect: string; }
        | { kind: "saved"; save: string; label?: string; }
        | { kind: "back"; save: string; }
        | { kind: "mode"; to: string; }
        | { kind: "quest"; status: "open" | "done" | "failed"; quest: string; }
    );

/** A fact the journal tells: of the story, never of the game (D-369); the saves made have their own section, the mode is the setup's, the rolls have their column. */
export type JournalFact = Extract<StoryFact, { kind: (typeof storyKinds)[number]; }>;

// The story tells what happened at its hour; time passing is no fact of it, the hours of the facts show it.
const storyKinds = ["counter", "moved", "learned", "effect", "effect-ended", "back", "quest"] as const;

// The statuses in the journal's order; a planned quest is the author's alone (AUT-6), never the player's.
const statuses = ["open", "planned", "done", "failed"] as const;
const playerStatuses: readonly string[] = ["open", "done", "failed"];

/** A page as the journal shows it: its kind and picture, as the player character knows it; a place's, else that of the nearest place that holds it. */
export type PlaceLook = (name: unknown) => Pick<ShownChapter, "kind" | "picture">;

/**
 * The journal (VIEW-8, VIEW-9): the quests the character knows, open ones first, the main ones first among them, then those changed last; and the chapters, the
 * last first, numbered from the first. `fact` tells a public line of the log as the diary does; `named` names a page as the character knows it; `look` gives a
 * place's kind and picture.
 */
export function shownJournal(
    root: string,
    world: World,
    knowledge: Knowledge,
    now: GameDate | undefined,
    fact: (entry: LogEntry) => StoryFact | undefined,
    named: (name: unknown) => string | undefined,
    look: PlaceLook,
): { quests: ShownQuest[]; chapters: ShownChapter[]; }
{
    // Changed last, as the player saw it: by the public lines alone, never by what the master wrote unseen.
    const log = readLog(root).filter((entry) => entry.visibility === "public");
    return { quests: questsIn(world, knowledge, now, named, look, log, playerStatuses), chapters: chaptersOf(log, fact, named, look) };
}

/** Every quest of a campaign for writing, as the journal shows a quest (AUT-6), in its order: one with no status, or one outside the list, as planned. */
export function authorQuests(root: string, world: World, knowledge: Knowledge, now: GameDate | undefined, named: (name: unknown) => string | undefined, look: PlaceLook): ShownQuest[]
{
    return questsIn(world, knowledge, now, named, look, readLog(root).filter((entry) => entry.visibility === "public"), undefined);
}

/** "Ritrovare gli scomparsi: open, main, 1/2 goals, clues 3/5, I rapitori 2/6, deadline day 5, 18:00 (in 2d 4h)": a quest in the chat's words. */
export function questText(quest: ShownQuest): string
{
    const done = quest.goals.filter((goal) => goal.done).length;
    const measures = measuresText(quest);
    return [
        `${quest.name}: ${quest.status}`,
        ...(quest.main ? ["main"] : []),
        ...(quest.goals.length === 0 ? [] : [`${done}/${quest.goals.length} goals`]),
        ...(measures === "" ? [] : [measures]),
    ].join(", ");
}

/**
 * The quests the character knows with one of these statuses, every one for none: open ones first, the main ones first among them, then those changed last in
 * the log.
 */
function questsIn(
    world: World,
    knowledge: Knowledge,
    now: GameDate | undefined,
    named: (name: unknown) => string | undefined,
    look: PlaceLook,
    log: LogEntry[],
    wanted: readonly string[] | undefined,
): ShownQuest[]
{
    const changed = new Map<string, number>();
    log.forEach((entry, index) => typeof entry.data.quest === "string" && changed.set(comparableText(entry.data.quest), index));
    const order = (quest: ShownQuest): number[] => [statuses.indexOf(quest.status), quest.status === "open" && quest.main ? 0 : 1, -(changed.get(comparableText(quest.name)) ?? -1)];
    return [...knowledge.pages]
        .filter((page) => page.type === "quest" && (wanted === undefined || wanted.includes(String(page.fields.status))))
        .map((page) => shownQuest(world, knowledge, page, now, named, look))
        .sort((one, other) => compareOrders(order(one), order(other)) || one.name.localeCompare(other.name));
}

function shownQuest(world: World, knowledge: Knowledge, page: Page, now: GameDate | undefined, named: (name: unknown) => string | undefined, look: PlaceLook): ShownQuest
{
    const { goals, rest } = goalsIn(knownText(world, knowledge, page));
    const giver = shownLink(page.fields.giver, named);
    const place = shownLink(page.fields.place, named);
    const picture = look(page.name).picture;
    const where = page.fields.place === undefined ? {} : look(textsIn(page.fields.place)[0]);
    const apart = knownSecretsApart(world, knowledge, page);
    return {
        name: page.name,
        // Only the author's view takes a quest with no status or an unknown one: one still to come.
        status: statuses.find((status) => status === page.fields.status) ?? "planned",
        ...questMeasures(page, now),
        ...(giver === undefined ? {} : { giver }),
        ...(place === undefined ? {} : { place }),
        ...(picture === undefined ? {} : { picture }),
        ...(where.picture === undefined ? {} : { placePicture: where.picture }),
        ...(where.kind === undefined ? {} : { placeKind: where.kind }),
        text: rest,
        ...(apart.length === 0 ? {} : { knownBy: apart }),
        goals,
    };
}

/**
 * Who gave a quest, where it is, as the character knows them (VIEW-4): a page it knows by its name, one it does not by the words the link shows instead, if
 * any; a field without a link as it is written.
 */
function shownLink(value: unknown, named: (name: unknown) => string | undefined): string | undefined
{
    const text = textsIn(value)[0]?.trim();

    if (text === undefined || text === "") {
        return undefined;
    }

    const link = links(text)[0];

    if (link === undefined) {
        return text;
    }

    const alias = /\|([^\]]+)\]\]/.exec(text)?.[1]?.trim();
    return named(link.page) === undefined ? alias : (alias ?? named(link.page));
}

/**
 * The story as chapters (VIEW-9): each scene, from its opening to its close, with its summary and the facts the diary tells of it; the facts between scenes in
 * chapters of their own, the saves and the modes left out. The last first.
 */
function chaptersOf(entries: LogEntry[], fact: (entry: LogEntry) => StoryFact | undefined, named: (name: unknown) => string | undefined, look: PlaceLook): ShownChapter[]
{
    const chapters: ShownChapter[] = [];
    let scene: ShownChapter | undefined;
    let scenes = 0;

    for (const entry of entries) {
        const data = entry.data;

        if (entry.type === "scene-opened") {
            scene = chapter(String(data.title ?? ""), ++scenes, data, entry, named, look);
            chapters.push(scene);
            continue;
        }

        if (entry.type === "scene-closed") {
            const closed = scene ?? chapter(String(data.title ?? ""), ++scenes, data, entry, named, look);

            if (scene === undefined) {
                chapters.push(closed);
            }

            closed.summary = typeof data.summary === "string" && data.summary !== "" ? data.summary : undefined;
            closed.open = false;
            scene = undefined;
            continue;
        }

        const told = fact(entry);

        if (told === undefined || !isJournalFact(told)) {
            continue;
        }

        const between = chapters.at(-1)?.title === undefined ? chapters.at(-1) : undefined;
        const holder = scene ?? between ?? { open: false, facts: [], ...(entry.date === undefined ? {} : { date: entry.date }) };

        if (holder !== scene && holder !== between) {
            chapters.push(holder);
        }

        holder.facts.push(told);
    }

    return chapters.toReversed();
}

function chapter(title: string, number: number, data: Record<string, unknown>, entry: LogEntry, named: (name: unknown) => string | undefined, look: PlaceLook): ShownChapter
{
    const place = named(data.place);
    return {
        title,
        number,
        ...(typeof data.type === "string" ? { type: data.type } : {}),
        ...(place === undefined ? {} : { place, ...look(data.place) }),
        ...(entry.date === undefined ? {} : { date: entry.date }),
        open: true,
        facts: [],
    };
}

function isJournalFact(fact: StoryFact): fact is JournalFact
{
    return (storyKinds as readonly string[]).includes(fact.kind);
}

function compareOrders(one: number[], other: number[]): number
{
    const at = one.findIndex((value, index) => value !== other[index]);
    return at < 0 ? 0 : one[at] - other[at];
}
