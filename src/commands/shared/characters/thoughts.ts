// The diaries of companions and of the campaign's other characters (D-497, D-566, DIA): how they took the story, kept in the log; never the facts, which the log already tells.
import type { Context } from "../../../core/context.ts";
import { type LogEntry, readLog } from "../../../core/log.ts";
import { isInParty, isPlayerCharacter, type Page, pagesWithNameOrAlias, parsePageReference, type World } from "../../../pages/index.ts";
import { readOpenScene } from "../scene/scene.ts";
import { textList } from "./knowledge.ts";
import { characterVoice } from "./voices.ts";

/** The type of a diary's line in the log (DIA-1). */
export const thoughtsType = "thoughts";

/** How long a line of a diary may be, in characters (DIA-1). */
export const thoughtsLength = 350;

/** How many of their last lines a character reads in view as, and the master in show (DIA-3). */
export const thoughtsShown = 3;

/** How many a character who reads their own view is given (VIEW-10): what stayed with them, as far back as they remember it. */
export const ownThoughtsShown = 8;

/** What a character writes of themselves, as the character agent and the master read it (DIA-3): a companion's the player reads too, another's no one but them. */
export function thoughtsRule(companion: boolean): string
{
    return companion
        ? "first an image that stayed with you, then how you took what you lived; whom you trust or fear, what you mean to do, only if it weighs; in the way your page says you keep "
            + "your diary (if you cannot write: what you would say, if you had words); never what happened (Lived keeps it), and nothing you hide from the others"
        : "first an image that stayed with you, then how you took what you lived, even what you would show no one: no one reads it but you; whom you trust or fear, what you mean to do, "
            + "only if it weighs; never what happened (Lived keeps it), nor a secret or a plan your page already holds";
}

/** Whether a page keeps a diary (DIA-1): a character of the campaign, not the player's. */
export function keepsDiary(page: Page): boolean
{
    return page.type === "character" && page.system === undefined && !isPlayerCharacter(page);
}

/** A line of a diary: whose, its game date, its text, and whether it is hidden from the player, as another character's than a companion (DIA-4). */
export interface Thought
{
    page: Page;
    date?: string;
    text: string;
    hidden: boolean;
}

/** The lines of the diaries, oldest first (DIA-1); of one character when `page` is given. Lines of a page no longer there are left out. */
export function thoughtsIn(root: string, world: World, page?: Page): Thought[]
{
    return readLog(root).flatMap((entry) => {
        const thought = thoughtOf(world, entry);
        return thought === undefined || (page !== undefined && thought.page !== page) ? [] : [thought];
    });
}

/** What was on a character's mind the last time they said it, and when (D-681): theirs alone, never the player's to read. */
export function mindOf(root: string, world: World, page: Page): { date?: string; text: string; } | undefined
{
    const entry = readLog(root).findLast((one) => one.type === thoughtsType && typeof one.data.mind === "string" && typeof one.data.page === "string" && pageOf(world, one.data.page) === page);
    return entry === undefined ? undefined : { ...(entry.date === undefined ? {} : { date: entry.date }), text: String(entry.data.mind) };
}

/**
 * The line that says whose diary is due (DIA-2): one companion who lived a scene since their last line, the one whose last line is oldest; how, by the character
 * agent or by the master. Empty when it is no one's.
 */
export function diaryDueLine(root: string, context: Context, world: World): string
{
    const page = diaryDue(root, world);

    if (page === undefined) {
        return "";
    }

    const voice = characterVoice(root, context);
    const how = voice === "table"
        ? `voice, with character ${page.name}, unheard [] and diary true`
        : voice === "agent"
        ? `ask their agent "Write your diary" and keep its Writes line with thoughts`
        : "write it yourself in their voice, with thoughts";
    const what = "an image that stayed with them and how they took what they lived, in the way their page says they keep a diary (none yet: add it there, one line)";
    return `Diary: ${page.name}'s is due: at this pause, before the story goes on, have them write a few lines, ${what}: ${how}.`;
}

/** The companion whose diary is due (DIA-2), or none. */
function diaryDue(root: string, world: World): Page | undefined
{
    const log = readLog(root);
    const { scene } = readOpenScene(root);
    const opened = scene === undefined ? -1 : log.findLastIndex((entry) => entry.type === "scene-opened");
    const isPage = (page: Page) => (name: unknown): boolean => typeof name === "string" && pageOf(world, name) === page;
    const due = world.pages.filter((page) => page.type === "character" && page.fields.role === "companion" && page.system === undefined && isInParty(page)).flatMap((page) => {
        const last = log.findLastIndex((entry) => thoughtOf(world, entry)?.page === page);
        const lived = log.some((entry, index) => index > last && entry.type === "scene-closed" && [...textList(entry.data.with), ...textList(entry.data.left)].some(isPage(page)));
        const living = opened > last && (scene?.with ?? []).some(isPage(page));
        return lived || living ? [{ page, last }] : [];
    });
    // The oldest last line first; sort is stable, so the order of the pages decides a tie.
    return due.sort((one, other) => one.last - other.last)[0]?.page;
}

/** A line of the log as a line of a diary, or nothing when it is not one, or its page is gone. */
function thoughtOf(world: World, entry: LogEntry): Thought | undefined
{
    const page = entry.type === thoughtsType && typeof entry.data.page === "string" ? pageOf(world, entry.data.page) : undefined;
    return page === undefined || typeof entry.data.text !== "string"
        ? undefined
        : { page, ...(entry.date === undefined ? {} : { date: entry.date }), text: entry.data.text, hidden: entry.visibility !== "public" };
}

function pageOf(world: World, name: string): Page | undefined
{
    return pagesWithNameOrAlias(world, parsePageReference(name).name)[0];
}
