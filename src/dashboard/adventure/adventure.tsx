// The adventure's document on its author's page (D-630): the section's own, first in the bar of a campaign for writing. The chapters as a list, each with what
// it still lacks, the open one unfolding its entries, each a link to it in the reader; the chapter open beside the list on a wide screen, in its place on a
// phone, in the address with the entry asked so that Back returns to it; at its foot the way to the chapter before and after. The engine composes it from the
// pages; the page reads it again as they change, keeping the chapter open and where it was read.
import { useEffect, useRef, useState } from "preact/hooks";
import { adventurePage, readAddress, sectionAddress } from "../address.ts";
import { readAdventure } from "../api.ts";
import type { AdventureChapter, AdventureDocument } from "../data.ts";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { PageHead } from "../shell/pages.tsx";
import { isolated, listText, numberText, t } from "../text.ts";
import { Browse, useOpened } from "../world/lore.tsx";
import { ChapterBody, chapterTitle, documentLinks, revealEntry } from "./chapters.tsx";
import { type AskCoauthor, lacksCount } from "./gaps.ts";
import { chapterOutline, type OutlineItem } from "./outline.ts";
import { TrialLine, type TrialView } from "./trial-line.tsx";

// From this width the chapter stands beside the list, as a reader of the World does.
const wide = "(min-width: 900px)";

/**
 * The adventure's document, read again whenever the game changes (`version`), the chapter the address says open (#/adventure/people) and the entry of it
 * asked (#/adventure/people/Bertoldo). `ask` sends the co-author, unseen, what a line of what lacks asks for, where the page has the chat; without it, what
 * lacks is a line alone. Under its lead, the adventure's trial while it runs and for a while after (D-638).
 */
export function AdventureView({ version, chapter, entry, ask, trial }: {
    version: number;
    chapter?: string | undefined;
    entry?: string | undefined;
    ask?: AskCoauthor | undefined;
    trial?: TrialView | undefined;
})
{
    const [read, setRead] = useState<AdventureDocument | null>();
    const [problem, setProblem] = useState<string>();
    const reads = useRef(0);
    const besides = useMedia(wide);

    // Read again whenever the game changes; only the last reading counts, and the last one shown stays while the next comes.
    useEffect(() => {
        const reading = ++reads.current;
        readAdventure().then((document) => {
            if (reading === reads.current) {
                setRead(document ?? null);
                setProblem(undefined);
            }
        }, (error: unknown) => reading === reads.current && setProblem(error instanceof Error ? error.message : String(error)));
    }, [version]);

    return (
        <section class="adventure" aria-labelledby="adventure-title">
            <PageHead section={adventurePage} id="adventure-title" />
            <p class="adventure-lead">{t("The document for whoever will run the adventure: made from the pages, it grows as you and the co-author write them.")}</p>
            {trial !== undefined && <TrialLine trial={trial} ask={ask} />}
            {read === undefined && <p class="browse-none">{problem ?? t("Reading…")}</p>}
            {read === null && <p class="browse-none">{t("This page could not be read now: try again in a moment.")}</p>}
            {read && <Chapters document={read} open={chapter} entry={entry} besides={besides} ask={ask} />}
        </section>
    );
}

/**
 * The chapters' list and the one open: the address's, or on a wide screen the first. The list unfolds the entries of the chapter open, or on a phone's list of
 * all the chapters the one last read, the first before any.
 */
function Chapters({ document, open, entry, besides, ask }: {
    document: AdventureDocument;
    open?: string | undefined;
    entry?: string | undefined;
    besides: boolean;
    ask?: AskCoauthor | undefined;
})
{
    const chapters = document.chapters;
    const asked = chapters.find((one) => one.id === open);
    const shown = asked ?? (besides ? chapters[0] : undefined);
    const links = documentLinks(document);
    const lastRead = useRef<string>(undefined);
    lastRead.current = shown?.id ?? lastRead.current;
    const unfolded = shown ?? chapters.find((one) => one.id === lastRead.current) ?? chapters[0];
    return (
        <Browse open={shown?.id} explicit={asked !== undefined} back={sectionAddress(adventurePage)} backLabel={t("All the chapters")}>
            <div class="browse-list">
                <section class="browse-group" aria-labelledby="adventure-chapters">
                    <h3 class="eyebrow" id="adventure-chapters">
                        {t("Chapters")}
                        <span class="browse-count num">{chapters.length}</span>
                    </h3>
                    <ol class="browse-rows">
                        {chapters.map((one, index) => <ChapterRow key={one.id} document={document} chapter={one} number={index + 1} current={one.id === shown?.id} unfolded={one === unfolded} />)}
                    </ol>
                </section>
            </div>
            {shown !== undefined && (
                <ChapterReader
                    key={shown.id}
                    document={document}
                    chapter={shown}
                    number={chapters.indexOf(shown) + 1}
                    before={chapters[chapters.indexOf(shown) - 1]}
                    after={chapters[chapters.indexOf(shown) + 1]}
                    entry={asked === undefined ? undefined : entry}
                    focus={asked !== undefined}
                    links={links}
                    ask={ask}
                />
            )}
        </Browse>
    );
}

/** A chapter in the list: its number, its title, what it holds by name, and how much it still lacks; unfolded, its entries under it in place of the names. */
function ChapterRow({ document, chapter, number, current, unfolded }: { document: AdventureDocument; chapter: AdventureChapter; number: number; current: boolean; unfolded: boolean; })
{
    const lacks = lacksCount(document, chapter);
    const names = chapterNames(chapter);
    const outline = unfolded ? chapterOutline(chapter) : [];
    const described = [...(outline.length === 0 ? [`adventure-meta-${chapter.id}`] : []), ...(lacks > 0 ? [`adventure-lacks-${chapter.id}`] : [])];
    return (
        <li>
            <a
                class="browse-row"
                href={sectionAddress(adventurePage, chapter.id)}
                aria-current={current ? "true" : undefined}
                aria-labelledby={`adventure-row-${chapter.id}`}
                aria-describedby={described.length === 0 ? undefined : described.join(" ")}
                data-name={chapter.id}
            >
                <span class="browse-thumb adventure-number" aria-hidden="true">
                    <span class="num">{number}</span>
                </span>
                <span class="browse-words">
                    <span class="browse-name" id={`adventure-row-${chapter.id}`}>{chapterTitle(chapter.id)}</span>
                    {outline.length === 0 && <span class="browse-meta" id={`adventure-meta-${chapter.id}`}>{names.length === 0 ? t("Nothing here yet") : listText(names.map(isolated))}</span>}
                    {/* On a line of its own, never cut with the names. */}
                    {lacks > 0 && <span class="adventure-lacks" id={`adventure-lacks-${chapter.id}`}>{t("{count} to write", { count: lacks })}</span>}
                </span>
            </a>
            {outline.length > 0 && <Outline items={outline} chapter={chapter.id} labelledBy={`adventure-row-${chapter.id}`} />}
        </li>
    );
}

/** The entries of the chapter unfolded, each a link to it in the reader, the places under what holds them; the count of what each lacks, quiet, after its name. */
function Outline({ items, chapter, labelledBy }: { items: OutlineItem[]; chapter: AdventureChapter["id"]; labelledBy?: string; })
{
    return (
        <ul class="adventure-outline" aria-labelledby={labelledBy}>
            {items.map((item, index) => (
                <li key={index}>
                    <a class="adventure-outline-link" href={sectionAddress(adventurePage, chapter, item.name)} onClick={(event) => again(event, chapter, item.name)}>
                        <span class="adventure-outline-name" dir="auto">{item.name}</span>
                        {item.lacks > 0 && (
                            <>
                                <span class="adventure-outline-lacks num" aria-hidden="true">{numberText(item.lacks)}</span> <span class="visually-hidden">{t("{count} to write", { count: item.lacks })}</span>
                            </>
                        )}
                    </a>
                    {item.children.length > 0 && <Outline items={item.children} chapter={chapter} />}
                </li>
            ))}
        </ul>
    );
}

/** A link to the entry the address already asks leads there again, as no change of address would. */
function again(event: MouseEvent, chapter: string, name: string): void
{
    const address = readAddress(window.location.hash);
    const reader = (event.currentTarget as HTMLElement).closest(".browse")?.querySelector<HTMLElement>(".adventure-reader");

    if (address.tab === chapter && address.name === name && reader !== null && reader !== undefined) {
        event.preventDefault();
        revealEntry(reader, name, true);
    }
}

/**
 * The chapter open: its number and what it lacks, its title, its pages whole, and at its foot the chapters before and after. The entry asked is brought to the
 * reader's top with the focus; the chapter asked again without one, its top. Opened from its row on a wide screen, the focus stays in the list, where the
 * chapter's entries unfold next.
 */
function ChapterReader({ document, chapter, number, before, after, entry, focus, links, ask }: {
    document: AdventureDocument;
    chapter: AdventureChapter;
    number: number;
    before?: AdventureChapter | undefined;
    after?: AdventureChapter | undefined;
    entry?: string | undefined;
    focus: boolean;
    links: ReturnType<typeof documentLinks>;
    ask?: AskCoauthor | undefined;
})
{
    const box = useRef<HTMLElement>(null);
    const title = useRef<HTMLHeadingElement>(null);
    const read = useRef(false);
    const fromList = useRef(matchMedia(wide).matches && listFocused());
    const lacks = lacksCount(document, chapter);
    useOpened(title, focus && entry === undefined && !fromList.current);

    // Within a chapter already open, gliding; coming in, at once. Its first opening without an entry is useOpened's.
    useEffect(() => {
        const reader = box.current;
        const within = read.current;
        read.current = true;

        if (reader === null) {
            return;
        }

        if (entry !== undefined) {
            revealEntry(reader, entry, within);
        } else if (within) {
            reader.scrollTo({ top: 0, behavior: "instant" });
        }
    }, [entry]);

    return (
        <article class="browse-reader adventure-reader" aria-labelledby="reader-title" ref={box}>
            <header class="reader-head">
                <div>
                    <p class="eyebrow">
                        {t("Chapter {number}", { number })}
                        {lacks > 0 && (
                            <>
                                {" · "}
                                <span class="adventure-lacks">{t("{count} to write", { count: lacks })}</span>
                            </>
                        )}
                    </p>
                    <h3 id="reader-title" tabIndex={-1} ref={title}>{chapterTitle(chapter.id)}</h3>
                </div>
            </header>
            <div class="adventure-body">
                <ChapterBody document={document} chapter={chapter} links={links} ask={ask} />
            </div>
            <nav class="adventure-turn" aria-label={t("Chapters")}>
                {before === undefined ? <span /> : (
                    <a class="adventure-step back" href={sectionAddress(adventurePage, before.id)} aria-label={t("Previous chapter: {name}", { name: chapterTitle(before.id) })}>
                        <Icon name="fold" />
                        {chapterTitle(before.id)}
                    </a>
                )}
                <span class="adventure-folio num" aria-hidden="true">{t("{value} of {max}", { value: number, max: document.chapters.length })}</span>
                {after === undefined ? <span /> : (
                    <a class="adventure-step" href={sectionAddress(adventurePage, after.id)} aria-label={t("Next chapter: {name}", { name: chapterTitle(after.id) })}>
                        {chapterTitle(after.id)}
                        <Icon name="fold" />
                    </a>
                )}
            </nav>
        </article>
    );
}

/** Whether the focus is in the chapters' list, as after a row or an entry of it is chosen. */
function listFocused(): boolean
{
    return (document.activeElement?.closest(".browse-list") ?? null) !== null;
}

/** What a chapter holds, by name: its pages, its places and ways; for the secrets, the pages they are in. */
function chapterNames(chapter: AdventureChapter): string[]
{
    return chapter.id === "secrets" ? [...new Set(chapter.entries.map((one) => one.page))] : chapter.entries.map((one) => one.name);
}
