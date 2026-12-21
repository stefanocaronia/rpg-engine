// The open scene as several commands use it: read from state.yaml, written back, and checked against the world.
import { z } from "zod";
import { changeStateAt, readStateValues } from "../../../campaign/index.ts";
import { readLog } from "../../../core/log.ts";
import type { Problem } from "../../../core/problem.ts";
import { Refusal } from "../../../core/refusal.ts";
import { sameName } from "../../../core/text.ts";
import {
    baseChain,
    bracketsHint,
    findPage,
    isEmptyField,
    isInParty,
    kindMessage,
    levelOf,
    locate,
    type Page,
    pagesWithName,
    parsePageReference,
    readOnlyMessage,
    systemFirstFix,
    systemLabel,
    systemPageNamed,
    type World,
} from "../../../pages/index.ts";
import { readScene, type Scene, type SceneCopy } from "../../../scene/index.ts";
import { missingSystemHint } from "../campaign/world.ts";
import { countersText, pageCounters } from "../sheet/counters.ts";

/** A scene that has been closed, as the log keeps it. */
export interface ClosedScene
{
    title: string;
    type: string;
    summary: string;
}

const closedSceneSchema = z.looseObject({ title: z.string(), type: z.string(), summary: z.string() });
const loggedCopiesSchema = z.record(z.string(), z.looseObject({ creature: z.string() }));

/** Who is in a scene, by name: its characters, then its copies. */
export function sceneMembers(scene: Scene): string[]
{
    return [...scene.with.map((link) => parsePageReference(link).name), ...Object.keys(scene.copies)];
}

/** The place where the open scene is, where its copies are (ENV-2); none when there is no scene, or it is in no place that exists. */
export function scenePlace(world: World, scene: Scene | undefined): Page | undefined
{
    return scene?.place === undefined ? undefined : pagesWithName(world, parsePageReference(scene.place).name)[0];
}

/**
 * The place a copy of the open scene stands in (CON-3): the one inside the scene's place that move took it to, as a deck or a floor, which the scene keeps in
 * `within`; else the scene's own. A place no longer inside the scene's is not kept: validate reports it.
 */
export function copyPlace(world: World, scene: Scene | undefined, copy: string): Page | undefined
{
    const within = withinPlace(world, scene, copy);
    return within !== undefined && inSceneReach(world, scene, within) ? within : scenePlace(world, scene);
}

/**
 * Whether a place is where the open scene's copies may stand (CON-3): the scene's place or one inside it, or another level of the structure that holds the
 * scene's place, or one inside that level, as the deck under the one where a fight opened (D-649); or a place a fight went out of, or one inside it (CON-6).
 */
export function inSceneReach(world: World, scene: Scene | undefined, place: Page): boolean
{
    const at = scenePlace(world, scene);
    const behind = (scene?.behind ?? []).flatMap((link) => pagesWithName(world, parsePageReference(link).name).slice(0, 1));
    return at !== undefined && [at, ...behind].some((one) => inReachOf(world, one, place));
}

/** Whether a page stands within the reach of a scene's place (CON-3, CON-6): in it, or on another level of the structure that holds it, or inside one. */
export function inReachOf(world: World, at: Page, page: Page): boolean
{
    const structure = levelOf(world, at)?.structure;
    return page === at || locate(world, page).chain.includes(at) || (structure !== undefined && levelOf(world, page)?.structure === structure);
}

/** The place the scene's `within` names for a copy, as written; none when it names none, or no place. */
export function withinPlace(world: World, scene: Scene | undefined, copy: string): Page | undefined
{
    const link = Object.entries(scene?.within ?? {}).find(([name]) => sameName([name], copy) !== undefined)?.[1];
    const page = link === undefined ? undefined : pagesWithName(world, parsePageReference(link).name)[0];
    return page?.type === "place" ? page : undefined;
}

/** The open scene, or the problem that keeps state.yaml from giving it; neither when no scene is open. */
export function readOpenScene(root: string): { scene?: Scene; problem?: Problem; }
{
    let value: unknown;

    try {
        value = rawScene(root);
    } catch (error) {
        return { problem: { message: error instanceof Error ? error.message : String(error), fix: "fix state.yaml by hand" } };
    }

    if (isEmptyField(value)) {
        return {};
    }

    try {
        return { scene: readScene(value) };
    } catch (error) {
        const message = `The open scene in state.yaml is not valid: ${error instanceof Error ? error.message : String(error)}`;
        return { problem: { path: "state.yaml", message, fix: "close it with scene close and a summary, then open it again" } };
    }
}

/**
 * " If it goes on, its moment still says «…»: …": the open scene's moment, written before the time passed or the party went elsewhere, for the master to write
 * it again once it is no longer so (T-565); nothing for a scene without one.
 */
export function sceneNowText(now: string | undefined): string
{
    return now === undefined || now.trim() === "" ? "" : ` If it goes on, its moment still says «${now.trim()}»: once that is no longer so, write what happens now with scene now.`;
}

/** The open scene; undefined when there is none. A scene that cannot be read stops the command, with how to fix it. */
export function openScene(root: string): Scene | undefined
{
    const { scene, problem } = readOpenScene(root);

    if (problem !== undefined) {
        throw new Error(`${problem.message} To fix it, ${problem.fix}.`);
    }

    return scene;
}

/** The scene as state.yaml holds it, unchecked: what is left of a scene that cannot be read. */
export function rawScene(root: string): unknown
{
    return readStateValues(root).scene;
}

/** What a copy changed: all its fields but the creature it copies (D-110). */
export function copyChanges(copy: SceneCopy): Record<string, unknown>
{
    return Object.fromEntries(Object.entries(copy).filter(([field]) => field !== "creature"));
}

/** A copy seen as a page that derives from its creature (INH-14): what it changed are its fields, the scene is where it is written. */
export function copyPage(name: string, copy: SceneCopy): Page
{
    return { name, type: "creature", path: "state.yaml", fields: { creature: copyLink(copy), ...copyChanges(copy) }, body: "" };
}

/** The creature a copy copies, as a link: one written by hand without brackets is a link all the same. */
export function copyLink(copy: SceneCopy): string
{
    return `[[${parsePageReference(copy.creature).name}]]`;
}

/** A copy's counters as the outputs show them (INH-12): what it changed, and the current/max ones it reads from its creature. */
export function copyCounters(world: World, copy: SceneCopy): Record<string, unknown>
{
    return pageCounters(world, copyPage("copy", copy));
}

/**
 * The copy in the open scene or the page that `name` names, the copy first (INH-14); refused, with how to find it, when there is none.
 * `partHint` says why a part of a page, such as Ennio#Storia, cannot be meant.
 */
export function pageOrCopy(world: World, open: { scene?: Scene; problem?: Problem; }, name: string, partHint: (page: string) => string): { page: Page; copy?: string; }
{
    const reference = parsePageReference(name);

    if (reference.section !== undefined) {
        throw new Error(`Give the page without #${reference.section}: ${partHint(reference.name)}.`);
    }

    // A scene that cannot be read holds no copies here; validate reports it.
    const copy = copyName(world, open.scene, reference.name);

    if (open.scene !== undefined && copy !== undefined) {
        return { page: copyPage(copy, open.scene.copies[copy]), copy };
    }

    const page = findPage(world, reference.name);

    if (page === undefined) {
        const copies = open.scene === undefined ? "" : ", nor a copy of that name in the open scene";
        const unreadable = open.problem === undefined ? "" : " The open scene in state.yaml cannot be read: validate shows how to fix it.";
        throw new Error(`There is no page named ${reference.name}${copies}.${bracketsHint(reference.name) || " Look for it with the find command."}${unreadable}${missingSystemHint(world)}`);
    }

    return { page };
}

/** Whether the open scene is a fight: of type combat, or with turns or someone hostile, as one breaks out in a scene of another type (D-593). */
export function inFight(scene: Scene): boolean
{
    return scene.type === "combat" || scene.order !== undefined || (scene.hostile ?? []).length > 0;
}

/** The copy in the open scene that `name` names, ignoring case; undefined when none does. A page with the same name leaves unclear which one is meant: refused. */
export function copyName(world: World, scene: Scene | undefined, name: string): string | undefined
{
    const copy = scene === undefined ? undefined : sameName(Object.keys(scene.copies), name);

    if (copy !== undefined && pagesWithName(world, copy).length > 0) {
        throw new Error(`${copy} is both a copy in the open scene and a page, so it is not clear which one is meant. Close the scene, which removes the copy, or rename the page. Nothing changed.`);
    }

    return copy;
}

/**
 * A creature whose copies are in the open scene, directly or through a variant, gives them what they do not change: what is meant for a copy must not land on it (INH-10, INH-11).
 * A scene that cannot be read may hold copies of any creature.
 */
export function checkNotCopied(world: World, open: { scene?: Scene; problem?: Problem; }, page: Page): void
{
    if (open.problem !== undefined && page.type === "creature") {
        throw new Error(`${page.name} is a creature, and the open scene, which may hold its copies, cannot be read: ${open.problem.message} To fix it, ${open.problem.fix}. Nothing changed.`);
    }

    const copies = open.scene === undefined ? [] : copiesReadingFrom(world, open.scene, page);

    if (copies.length > 0) {
        // A refusal with a code, by which an adventure's install tells it and says its own: these words name the copies and their numbers, the master's.
        throw new Refusal(
            `${page.name} has copies in the open scene, which read from it what they do not change: ${copies.join(", ")}. Change a copy; to change ${page.name} for all, close the scene first. Nothing changed.`,
            "copies-in-scene",
            { page: page.name },
        );
    }
}

/** Refuses to change a page of the game system (SYS-6): the same call goes to one of its copies in the open scene; with none, how one enters the story. */
export function checkNotSystemPage(world: World, open: { scene?: Scene; }, page: Page): void
{
    if (page.system === undefined) {
        return;
    }

    const copies = open.scene === undefined ? [] : Object.entries(open.scene.copies).filter(([name, copy]) => baseChain(world, copyPage(name, copy)).includes(page)).map(([name]) => name);

    if (copies.length > 0) {
        throw new Error(`${page.name} is ${systemLabel(page)}, read-only: its copies in the open scene are ${copies.join(", ")}. Make the same call on the one you mean, such as page "${copies[0]}". Nothing changed.`);
    }

    throw new Error(page.type === "creature" ? `${kindMessage(page)} Nothing changed.` : readOnlyMessage(page, [], world));
}

/**
 * "in the files Ettore is in Mulino abbandonato: if they are in Ossario, move, page Ettore, to Ossario; if they left the scene, scene leave Ettore": the living members
 * of the party in a scene whom the files put elsewhere, as a hand-made change may leave them (CON-8). Empty when there are none, or the scene is a travel one.
 */
export function partyAwayText(world: World, scene: Scene): string
{
    // Read without stopping at names two pages share, which validate reports.
    const pageCalled = (link: string): Page | undefined => pagesWithName(world, parsePageReference(link).name)[0];
    const place = scene.place === undefined ? undefined : pageCalled(scene.place);
    const members = scene.with.map(pageCalled).filter((page): page is Page => page !== undefined && isInParty(page));
    // One on another level of the structure that holds the scene's place is in the scene, as down in the hold (CON-6, D-649).
    const away = place === undefined || scene.type === "travel" ? [] : members.filter((page) => !inSceneReach(world, scene, page));

    if (place === undefined || away.length === 0) {
        return "";
    }

    // More than one name goes as a list, which the tools take as it is.
    const names = away.length === 1 ? away[0].name : `[${away.map((page) => page.name).join(", ")}]`;
    const where = away.map((page) => `${page.name} is in ${locate(world, page).chain.find((holder) => holder.type === "place")?.name ?? "no place"}`).join(", ");
    return `in the files ${where}: if they are in ${place.name}, move, page ${names}, to ${place.name}; if they left the scene, scene leave, who ${names}`;
}

/** Writes a whole new scene into state.yaml, or, undefined, removes it when the scene closes. */
export function saveScene(root: string, scene: Scene | undefined): void
{
    changeStateAt(root, [[["scene"], scene]]);
}

/** Changes values inside the open scene, each at its path, such as ["copies", "Annegato 1", "hp"]; the rest of the scene stays as it is. */
export function updateScene(root: string, changes: [string[], unknown][]): void
{
    changeStateAt(root, changes.map(([path, value]) => [["scene", ...path], value]));
}

/**
 * What happened in the open scene since it opened, from the log, round by round, with every why (D-266, SCN-10): what a master who starts a new chat in the
 * middle of a fight reads before the recap. Where each one stands is never written, and the text says so.
 */
export function openSceneLog(root: string, scene: Scene): string
{
    const entries = readLog(root);
    // The last scene opened with its title, or the last opened when state.yaml was written by hand.
    const titled = entries.findLastIndex((entry) => entry.type === "scene-opened" && entry.data.title === scene.title);
    const opened = titled >= 0 ? titled : entries.findLastIndex((entry) => entry.type === "scene-opened");
    const lines: string[] = [];
    let round: unknown;

    for (const entry of opened < 0 ? [] : entries.slice(opened + 1)) {
        // A line first, as who left at the end of a round, then the round its turn moved to.
        const line = sceneLogLine(entry.type, entry.data);

        if (line !== "") {
            lines.push(`- ${line}`);
        }

        if (entry.type === "scene-changed" && entry.data.round !== undefined && entry.data.round !== round) {
            round = entry.data.round;
            lines.push(`Round ${String(round)}:`);
        }

        // The first order of turns starts round 1 with its first, who acts before any turn passes (SCN-6); an empty one ends the turns, and the next starts again (D-593).
        if (entry.type === "scene-changed" && Array.isArray(entry.data.order) && entry.data.order.length === 0) {
            round = undefined;
        } else if (entry.type === "scene-changed" && Array.isArray(entry.data.order) && round === undefined) {
            round = 1;
            lines.push("Round 1:");
        }
    }

    const place = scene.place === undefined ? "" : ` at ${parsePageReference(scene.place).name}`;
    return [
        `${scene.title} (${scene.type}, open)${place}: what happened since it opened, from the log.`,
        ...(lines.length === 0 ? ["Nothing yet."] : lines),
        "Where each one stands is not kept: leave it out of a recap, and ask the player only when it matters to their next move.",
    ].join("\n");
}

/** The scenes closed so far, newest first, from the log; lines written wrongly by hand are left out. */
export function closedScenes(root: string): ClosedScene[]
{
    return readLog(root).filter((entry) => entry.type === "scene-closed").flatMap((entry) => {
        const parsed = closedSceneSchema.safeParse(entry.data);
        return parsed.success ? [parsed.data] : [];
    }).reverse();
}

/**
 * The copies of the last scene that closed, at their last numbers as its hidden log lines keep them: those that left during it and those its close removed; with
 * the name of the place it was in, when it had one.
 */
export function lastClosedCopies(root: string): { copies: Record<string, SceneCopy>; place?: string; }
{
    let copies: Record<string, SceneCopy> = {};
    let closed: { copies: Record<string, SceneCopy>; place?: string; } = { copies: {} };

    for (const entry of readLog(root)) {
        if (entry.type === "scene-opened") {
            copies = {};
        } else if (entry.type === "scene-closed") {
            const place = typeof entry.data.place === "string" && entry.data.place.trim() !== "" ? parsePageReference(entry.data.place).name : undefined;
            closed = { copies, ...(place === undefined ? {} : { place }) };
            copies = {};
        } else if (entry.type === "scene-changed") {
            const logged = loggedCopiesSchema.safeParse(entry.data.copies);
            copies = logged.success ? { ...copies, ...logged.data } : copies;
        }
    }

    return closed;
}

/** The problems of the open scene: a scene that cannot be read, links to pages that do not exist, copies named like pages. A state.yaml that cannot be read at all is reported with the game date. */
export function sceneProblems(root: string, world: World): Problem[]
{
    try {
        readStateValues(root);
    } catch {
        return [];
    }

    const { scene, problem } = readOpenScene(root);

    if (problem !== undefined) {
        return [problem];
    }

    if (scene === undefined) {
        return [];
    }

    const exists = (name: string): boolean => pagesWithName(world, name).length > 0;
    // A copy may copy a creature of the game system (SYS-7).
    const creatureExists = (name: string): boolean => exists(name) || systemPageNamed(world, name) !== undefined;
    const links = [scene.place, ...scene.with].filter((link) => link !== undefined).map((link) => ({ link, found: exists }));
    const copied = Object.values(scene.copies).map((copy) => ({ link: copy.creature, found: creatureExists }));
    const missing = [...links, ...copied].filter(({ link, found }) => !found(parsePageReference(link).name)).map(({ link }) => ({
        path: "state.yaml",
        message: `The open scene links to ${link}, which does not exist.`,
        fix: systemFirstFix(world) === undefined ? "create that page, or close the scene and open it again" : `${systemFirstFix(world)}; otherwise create that page`,
    }));
    const clashes = Object.keys(scene.copies).filter(exists).map((name) => ({
        path: "state.yaml",
        message: `${name} is both a copy in the open scene and a page, so change cannot tell which one is meant.`,
        fix: "close the scene, which removes the copy, or rename the page",
    }));
    return [...missing, ...clashes, ...withinProblems(world, scene)];
}

/** What is wrong with where the scene keeps its copies (CON-3): a name that is no copy of it, a place that is not inside the scene's. */
function withinProblems(world: World, scene: Scene): Problem[]
{
    const place = scenePlace(world, scene);
    return Object.entries(scene.within ?? {}).flatMap(([name, link]): Problem[] => {
        const copy = sameName(Object.keys(scene.copies), name);

        if (copy === undefined) {
            return [{ path: "state.yaml", message: `The open scene keeps ${name} within ${link}, but has no copy by that name.`, fix: `remove ${name} from the scene's within in state.yaml` }];
        }

        const within = withinPlace(world, scene, copy);
        const inside = within !== undefined && inSceneReach(world, scene, within);
        const structure = place === undefined ? undefined : levelOf(world, place)?.structure;
        const levels = structure === undefined ? "" : `, nor on a level of ${structure.name}`;
        return inside || place === undefined ? [] : [{
            path: "state.yaml",
            message: `The open scene keeps ${copy} within ${link}, which is not a place inside ${place.name}, where the scene is${levels}.`,
            fix: `move ${copy} --to ${place.name}, or to a place inside it`,
        }];
    });
}

/** The copies in the scene that read from a page, directly or through a variant, with their counters: "Annegato 1 (hp 22/22)". */
function copiesReadingFrom(world: World, scene: Scene, page: Page): string[]
{
    return Object.entries(scene.copies).filter(([name, copy]) => baseChain(world, copyPage(name, copy)).includes(page)).map(([name, copy]) => {
        const counters = countersText(copyCounters(world, copy));
        return counters === "" ? name : `${name} (${counters})`;
    });
}

/** One line of the log as the open scene's log gives it, or nothing for a line it leaves out, such as a turn passing, a save, or one written by hand without what it needs. */
function sceneLogLine(type: string, data: Record<string, unknown>): string
{
    const why = typeof data.why === "string" && data.why !== "" ? ` (${data.why})` : "";
    const needs: Record<string, string[]> = {
        roll: ["total"],
        "counter-changed": ["page", "field", "before", "after"],
        "effect-added": ["page", "effect"],
        "effect-ended": ["page", "effect"],
        moved: ["pages", "to"],
        asked: ["question"],
        "time-advanced": ["to"],
        "page-created": ["page"],
        "page-updated": ["page"],
    };

    if ((needs[type] ?? []).some((field) => data[field] === undefined || data[field] === null)) {
        return "";
    }

    switch (type) {
        case "roll":
            return `${typeof data.who === "string" ? data.who : "roll"}: ${String(data.why ?? data.notation)}: ${String(data.total)}`;
        case "counter-changed":
            return `${String(data.page)}: ${String(data.field)} ${String(data.before)} → ${String(data.after)}${why}`;
        case "effect-added":
            return `${String(data.page)}: ${String(data.effect)}${why}`;
        case "effect-ended":
            return `${String(data.page)}: ${String(data.effect)} ended${why}`;
        case "moved":
            return `${namesText(data.pages)} to ${String(data.to)}${why}`;
        case "asked":
            return `asked the player: ${String(data.question)} → ${data.answer === undefined ? "no answer" : String(data.answer)}`;
        case "time-advanced":
            return `time to ${String(data.to)}${why}`;
        case "page-created":
        case "page-updated":
            return `wrote ${String(data.page)}${why}`;
        case "scene-changed":
            return sceneChangeLine(data);
        case "scene-now":
            return `now: ${String(data.now)}`;
        case "turn-used":
            return `${String(data.who)} used ${String(data.use)}${typeof data.by === "string" ? `, by ${data.by}` : ""}`;
        default:
            return "";
    }
}

/** "left: Cultista 1 (hp 2/9)": who joined or left, the order, or the copies, as the open scene's log gives them; nothing for a turn passing. */
function sceneChangeLine(data: Record<string, unknown>): string
{
    const copies = data.copies !== null && typeof data.copies === "object" ? (data.copies as Record<string, Record<string, unknown>>) : {};

    const withNumbers = (name: string): string => {
        const copy = copies[name];
        const numbers = copy === null || typeof copy !== "object" ? [] : Object.entries(copy).filter(([field]) => field !== "creature").map(([field, value]) => `${field} ${String(value)}`);
        return numbers.length === 0 ? name : `${name} (${numbers.join(", ")})`;
    };

    if (Array.isArray(data.order)) {
        return data.order.length === 0 ? "turns ended" : `order: ${data.order.map(String).join(" · ")}`;
    }

    if (Array.isArray(data.left)) {
        return `left: ${data.left.map((name) => withNumbers(String(name))).join(", ")}`;
    }

    // Who reveal gave back their name, no longer seen (D-568).
    if (Array.isArray(data.named)) {
        return `named: ${namesText(data.named)}`;
    }

    const seen = data.seen !== null && typeof data.seen === "object" ? Object.entries(data.seen as Record<string, unknown>).map(([name, said]) => `${name} as ${String(said)}`) : [];
    const joined = Array.isArray(data.added) && data.added.length > 0 ? [`joined: ${namesText(data.added)}`] : [];

    if (joined.length > 0 || seen.length > 0) {
        return [...joined, ...(seen.length === 0 ? [] : [`seen: ${seen.join(", ")}`])].join("; ");
    }

    return Object.keys(copies).length === 0 ? "" : `copies: ${Object.keys(copies).map(withNumbers).join(", ")}`;
}

function namesText(value: unknown): string
{
    return Array.isArray(value) ? value.map(String).join(", ") : String(value);
}
