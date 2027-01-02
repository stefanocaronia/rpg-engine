// The diary a character who speaks for themselves writes by themselves (D-681, DIA): asked by the master, or as a scene they spoke in ends, apart from the
// call; with it, what is on their mind for the days ahead, which their next chat begins from.
import type { Context } from "../../core/context.ts";
import { appendLogEntry, readLog } from "../../core/log.ts";
import { withFiles } from "../../core/store.ts";
import { findPage, type Page, pagesWithNameOrAlias, type World } from "../../pages/index.ts";
import { formatGameDate } from "../../time/index.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { keepsDiary, thoughtsType } from "../shared/characters/thoughts.ts";
import { characterVoice } from "../shared/characters/voices.ts";
import { presenceOf, type Stretch } from "../shared/scene/presence.ts";
import { newDatedLogEntry, readPresent } from "../shared/time/time.ts";
import { askedOf } from "./asked.ts";

// How long what they write may be, in characters: more is cut at a sentence's end.
const mostWritten = 700;
const diaryMoment = "this moment is over. Write in your diary, for yourself, as said of it above, on one line that begins Writes: and then, on a line of its own that begins Mind: "
    + "what is on your mind for the days ahead and has nothing to do with this, in a sentence or two: what you want, what you put off, what you wait for.";

/** What `page` writes in their diary now, or of the time they `lived`, kept in the log at its date; none where they could not. */
export async function diaryOf(root: string, context: Context, world: World, page: Page, signal?: AbortSignal, lived?: { there: Stretch[]; date?: string; }): Promise<string | undefined>
{
    const date = lived === undefined ? dateNow(root) : lived.date;
    const last = readLog(root).at(-1)?.id;
    const written = await context.voices?.writes({ ...askedOf(root, context, world, page), ...(lived === undefined ? {} : { there: lived.there }), moment: diaryMoment }, signal);
    const { text, mind } = readDiary(written ?? "");

    // The game went back while they wrote: what they lived is gone, and so is what they write of it.
    if (text === "" || (last !== undefined && !readLog(root).some((entry) => entry.id === last))) {
        return undefined;
    }

    const visibility = page.fields.role === "companion" ? "public" : "hidden";
    // Dated as they lived it: the game may have gone on while they wrote.
    const keep = (seen: "public" | "hidden", data: Record<string, string>): void => appendLogEntry(root, { ...newDatedLogEntry(root, context, thoughtsType, seen, { page: page.name, ...data }), ...(date === undefined ? {} : { date }) });
    keep(visibility, { text });

    // What is on their mind is theirs alone, a companion's too.
    if (mind !== "") {
        keep("hidden", { mind });
    }

    return text;
}

/**
 * The diaries of a scene about to end, of those who spoke for themselves in it: what it returns, called once the scene ended, has them write, one after the
 * other, apart from the call, of what they lived until then; what fails is let go.
 */
export function diariesAtEnd(root: string, context: Context, before: World): () => void
{
    const names = characterVoice(root, context) === "table" ? spokeIn(root, context, before) : [];

    if (names.length === 0) {
        return () => undefined;
    }

    const date = dateNow(root);
    const to = context.now().getTime();
    const lived = new Map(names.flatMap((name) => {
        const page = findPage(before, name);
        return page === undefined ? [] : [[name, presenceOf(root, before, page).map((stretch) => ({ to, ...stretch }))] as const];
    }));

    const write = async (): Promise<void> => {
        for (const [name, there] of lived) {
            const world = campaignWorld(root, context);
            const page = findPage(world, name);

            if (page !== undefined && keepsDiary(page) && page.fields.status !== "dead") {
                await diaryOf(root, context, world, page, undefined, { there, ...(date === undefined ? {} : { date }) });
            }
        }
    };

    return () => void (context.files === undefined ? write() : withFiles(context.files, write)).catch(() => undefined);
}

/** The pages of those who spoke for themselves since the open scene began, and wrote nothing in their diary after. */
function spokeIn(root: string, context: Context, world: World): string[]
{
    const log = readLog(root);
    const opened = log.findLast((entry) => entry.type === "scene-opened");
    const spoke = opened === undefined ? [] : context.voices?.spoke(Date.parse(opened.at)) ?? [];
    // By the name their page has now, were it another then.
    const pageOf = (name: unknown): Page | undefined => typeof name === "string" ? pagesWithNameOrAlias(world, name)[0] : undefined;
    const wrote = (page: Page): number => Date.parse(log.findLast((entry) => entry.type === thoughtsType && entry.data.text !== undefined && pageOf(entry.data.page) === page)?.at ?? "") || 0;
    const pages = spoke.flatMap(({ name, at }) => {
        const page = pageOf(name);
        return page === undefined || wrote(page) > at ? [] : [page.name];
    });
    return [...new Set(pages)];
}

function dateNow(root: string): string | undefined
{
    const { date } = readPresent(root);
    return date === undefined ? undefined : formatGameDate(date);
}

/** What was written, in its two parts, on one line each. */
function readDiary(written: string): { text: string; mind: string; }
{
    const [text = "", mind = ""] = written.split(/(?:^|\n)[\s*_>#-]*Mind[\s*_]*[:：]/iu);
    const clean = (part: string): string => cut(part.replace(/^[\s*_>#-]*Writes[\s*_]*[:：]/iu, "").replace(/[*_]{2,}/g, "").replace(/\s*\n\s*/g, " ").trim().normalize("NFC"));
    return { text: clean(text), mind: clean(mind) };
}

function cut(text: string): string
{
    if (text.length <= mostWritten) {
        return text;
    }

    const end = Math.max(...[". ", "! ", "? ", "… "].map((mark) => text.lastIndexOf(mark, mostWritten - 1)));
    return end > 0 ? text.slice(0, end + 1) : `${text.slice(0, mostWritten - 1)}…`;
}
