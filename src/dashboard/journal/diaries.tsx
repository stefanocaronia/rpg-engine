// The companions' diaries (D-497, T-491): a notebook for each, set as the Story's book and read from its first page, its entries by game day, each with the
// scene of its day; all of them together, the last first. The pages the player has not opened are marked as letters that came: a dot on the tab, their count
// on the notebook's chip and at its head, a seal beside each, kept in this browser for each campaign.
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import type { ShownDiarist, ShownThought } from "../data.ts";
import { gameDateLabel, gameDateParts } from "../parts/game-words.ts";
import { phraseLabel } from "../parts/labels.ts";
import { MoodFace, moodLabel } from "../parts/mood.tsx";
import { Token, type Tokened } from "../sheet/party.tsx";
import { useKeptText } from "../shell/prefs.ts";
import { arrowStep, t } from "../text.ts";

/** The companions' diaries: one's notebook, the first with pages not yet opened or the first by name, or all of them; the chips between them with more than one. */
export function Diaries({ thoughts, diarists, campaign }: { thoughts: ShownThought[]; diarists: ShownDiarist[]; campaign: string | undefined; })
{
    const [seen, see] = useSeenPages(campaign);
    const [picked, pick] = useState<string | undefined>(undefined);
    const chips = useRef<HTMLDivElement>(null);
    // Oldest first, as a notebook is read; by name, so that a chip never moves when its companion writes again.
    const lines = thoughts.toReversed();
    const writers = [...new Set(lines.map((line) => line.who))].toSorted((first, second) => first.localeCompare(second));
    const pagesOf = (who: string): ShownThought[] => lines.filter((line) => line.who === who);
    const fresh = (who: string): number => newPages(pagesOf(who).length, seen[who]);
    // The notebook that opens first, chosen once the campaign is known, so that it stays as its pages count as seen.
    const first = writers.find((who) => fresh(who) > 0) ?? writers[0] ?? "";
    const shown = picked === everyone && writers.length > 1 ? everyone : writers.find((who) => who === picked) ?? first;
    const opened = shown === everyone ? writers : [shown];
    // Where each notebook's new pages start, as the player found it this time: marked while they read, though it counts as seen as soon as it opens.
    const from = useRef(new Map<string, number>());

    if (campaign !== undefined && picked !== undefined) {
        opened.filter((who) => !from.current.has(who)).forEach((who) => from.current.set(who, Math.min(seen[who] ?? 0, pagesOf(who).length)));
    }

    useEffect(() => {
        if (campaign === undefined) {
            return;
        }

        if (picked === undefined) {
            pick(first);
            return;
        }

        const counts = Object.fromEntries(opened.map((who) => [who, pagesOf(who).length]));

        if (opened.some((who) => seen[who] !== counts[who])) {
            see(counts);
        }
    }, [campaign, shown, picked, thoughts.length]);

    // The chips are one stop of Tab; the arrows go along them, as in the catalog of Packages.
    const chipKey = (event: KeyboardEvent): void => {
        const buttons = [...chips.current?.querySelectorAll("button") ?? []];
        const at = buttons.indexOf(event.target as HTMLButtonElement);
        const step = arrowStep(event.key, true);

        if (step !== 0 && at >= 0) {
            event.preventDefault();
            const to = buttons[(at + step + buttons.length) % buttons.length];
            to?.focus();
            to?.click();
        }
    };

    const isNew = (line: ShownThought): boolean => pagesOf(line.who).indexOf(line) >= (from.current.get(line.who) ?? Infinity);
    const faceOf = (who: string): ShownDiarist => diarists.find((one) => one.who === who) ?? { who };
    return (
        <div class="diaries">
            {writers.length > 1 && (
                <div class="filter-chips diary-chips" role="group" aria-label={t("Companions")} ref={chips} onKeyDown={chipKey}>
                    {writers.map((who) => {
                        const waiting = shown === who ? 0 : fresh(who);
                        return (
                            <button
                                type="button"
                                key={who}
                                class="with-token"
                                aria-label={waiting > 0 ? `${who}, ${newPagesText(waiting)}` : undefined}
                                aria-pressed={shown === who}
                                tabIndex={shown === who ? 0 : -1}
                                onClick={() => pick(who)}
                            >
                                <Token member={tokenOf(faceOf(who))} />
                                <bdi>{who}</bdi>
                                {waiting > 0 && <span class="diary-chip-new" aria-hidden="true">{waiting}</span>}
                            </button>
                        );
                    })}
                    <button type="button" key={everyone} aria-pressed={shown === everyone} tabIndex={shown === everyone ? 0 : -1} onClick={() => pick(everyone)}>
                        {t("All")}
                    </button>
                </div>
            )}
            {shown === everyone
                ? <Notebook lines={thoughts} isNew={isNew} faceOf={faceOf} />
                : <Notebook lines={pagesOf(shown)} isNew={isNew} owner={faceOf(shown)} fresh={pagesOf(shown).length - (from.current.get(shown) ?? pagesOf(shown).length)} />}
        </div>
    );
}

/** How many pages of the companions' diaries the player has not opened yet in this campaign: the dot on the Companions tab. */
export function useUnseenPages(campaign: string | undefined, thoughts: ShownThought[]): number
{
    const [seen] = useSeenPages(campaign);
    const counts = new Map<string, number>();
    thoughts.forEach((line) => counts.set(line.who, (counts.get(line.who) ?? 0) + 1));
    return campaign === undefined ? 0 : [...counts].reduce((sum, [who, count]) => sum + newPages(count, seen[who]), 0);
}

/** A count of new pages in words: 1 new page, 3 new pages. */
export function newPagesText(count: number): string
{
    return count === 1 ? t("1 new page") : t("{count} new pages", { count });
}

// The choice of all the notebooks together, among the companions' names.
const everyone = "\u0000all";

/**
 * A notebook on its paper: its owner's portrait, name, mood and pages at its head, the new ones counted; with no owner, all the diaries, each entry with
 * whose it is. Its entries by game day, in the order given, each with its hour, the scene of its day and a seal when new.
 */
function Notebook({ lines, isNew, owner, fresh = 0, faceOf }: {
    lines: ShownThought[];
    isNew(line: ShownThought): boolean;
    owner?: ShownDiarist;
    fresh?: number;
    faceOf?: (who: string) => ShownDiarist;
})
{
    const pages = lines.length === 1 ? t("1 page") : t("{count} pages", { count: lines.length });
    return (
        <article class="diary-book" aria-labelledby="diary-title">
            <header class="diary-head">
                {owner !== undefined && <Token member={tokenOf(owner)} large />}
                <div class="diary-title">
                    <h3 id="diary-title">{owner === undefined ? t("All") : <bdi>{owner.who}</bdi>}</h3>
                    <p class="diary-meta">
                        {owner?.dead === true ? <span>{phraseLabel(t("dead"))}</span> : owner?.mood !== undefined && (
                            <span class="mood-word">
                                <MoodFace mood={owner.mood} />
                                {phraseLabel(moodLabel(owner.mood))}
                            </span>
                        )}
                        <span>{pages}</span>
                        {fresh > 0 && <span class="diary-new">{newPagesText(fresh)}</span>}
                    </p>
                </div>
            </header>
            <span class="book-ornament" aria-hidden="true">❦</span>
            <ol class="diary-days">
                {byDay(lines).map(({ day, lines: entries }) => (
                    <li key={`${day}·${entries[0]?.text ?? ""}`}>
                        {day !== "" && <h4 class="diary-day">{phraseLabel(gameDateLabel(day))}</h4>}
                        <ol class="diary-entries">
                            {entries.map((line) => <Entry key={line.text} line={line} isNew={isNew(line)} face={faceOf?.(line.who)} />)}
                        </ol>
                    </li>
                ))}
            </ol>
        </article>
    );
}

/** An entry: whose, when all are together; its hour; the scene of its day, the book's chapter that tells it once written; a seal when new; its words. */
function Entry({ line, isNew, face }: { line: ShownThought; isNew: boolean; face: ShownDiarist | undefined; })
{
    const time = line.date === undefined ? undefined : gameDateParts(line.date)?.time;
    const story = line.story;
    const told = story === undefined
        ? undefined
        : story.chapter === undefined
        ? { href: sectionAddress("journal", "timeline", String(story.scene)), text: `${t("Scene {number}", { number: story.scene })} · ${story.title}` }
        : { href: sectionAddress("journal", "story", String(story.chapter.number)), text: `${t("Chapter {number}", { number: story.chapter.number })} · ${story.chapter.title}` };
    return (
        <li class={isNew ? "diary-entry new" : "diary-entry"}>
            <p class="diary-when">
                {isNew && (
                    <span class="diary-seal">
                        <span class="visually-hidden">{t("New page")}</span>
                    </span>
                )}
                {face !== undefined && (
                    <span class="diary-who">
                        <Token member={tokenOf(face)} />
                        <bdi>{face.who}</bdi>
                    </span>
                )}
                {time !== undefined && <span class="diary-time">{time}</span>}
                {told !== undefined && <a href={told.href} dir="auto">{told.text}</a>}
            </p>
            <blockquote class="diary-text" dir="auto">{line.text}</blockquote>
        </li>
    );
}

/** The entries by game day, in the order given; those with no date apart, with no day. */
function byDay(lines: ShownThought[]): { day: string; lines: ShownThought[]; }[]
{
    return lines.reduce<{ day: string; lines: ShownThought[]; }[]>((days, line) => {
        const parts = line.date === undefined ? undefined : gameDateParts(line.date);
        const day = parts === undefined ? "" : `day ${parts.day}`;
        const last = days.at(-1);
        return last?.day === day ? [...days.slice(0, -1), { day, lines: [...last.lines, line] }] : [...days, { day, lines: [line] }];
    }, []);
}

/** The new pages of a notebook of `count` pages, `seen` of them opened before; all of them for one never opened, none when it has fewer than it had. */
function newPages(count: number, seen: number | undefined): number
{
    return Math.max(0, count - (seen ?? 0));
}

/** How many pages of each notebook the player has opened in this campaign, kept in this browser, and what records the ones they open now. */
function useSeenPages(campaign: string | undefined): [Record<string, number>, (counts: Record<string, number>) => void]
{
    const [kept, keep] = useKeptText(`rpg-engine.diary-seen.${campaign ?? ""}`);
    const seen = readSeen(kept);
    return [seen, (counts) => keep(JSON.stringify({ ...seen, ...counts }))];
}

function readSeen(kept: string | undefined): Record<string, number>
{
    try {
        const read: unknown = JSON.parse(kept ?? "{}");
        return typeof read === "object" && read !== null ? Object.fromEntries(Object.entries(read).filter((entry): entry is [string, number] => typeof entry[1] === "number")) : {};
    } catch {
        return {};
    }
}

/** A companion's token: their picture, or their initials, greyed once dead. */
function tokenOf(face: ShownDiarist): Tokened
{
    return { name: face.who, role: "companion", ...(face.image === undefined ? {} : { image: face.image }), ...(face.dead === true ? { dead: true } : {}) };
}
