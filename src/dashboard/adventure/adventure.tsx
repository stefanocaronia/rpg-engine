// The adventure's document on its author's page (D-630): the section's own, first in the bar of a campaign for writing. The chapters as a list, each with what
// it still lacks, the open one unfolding its entries, each a link to it in the reader; the chapter open beside the list on a wide screen, in its place on a
// phone, in the address with the entry asked so that Back returns to it; at its foot the way to the chapter before and after. The engine composes it from the
// pages; the page reads it again as they change, keeping the chapter open and where it was read. Its author writes a page's text and name in its card.
import { Fragment } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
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
import { HandContext, useHand } from "./hand.tsx";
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
    const hand = useHand(ask);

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
            {read && (
                <HandContext.Provider value={hand}>
                    <Chapters document={read} open={chapter} entry={entry} besides={besides} ask={ask} />
                </HandContext.Provider>
            )}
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
                        {chapters.map((one, index) => (
                            <ChapterRow
                                key={one.id}
                                document={document}
                                chapter={one}
                                number={index + 1}
                                current={one.id === shown?.id}
                                unfolded={one === unfolded}
                                reading={asked !== undefined && one.id === asked.id ? entry : undefined}
                            />
                        ))}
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
function ChapterRow({ document, chapter, number, current, unfolded, reading }: {
    document: AdventureDocument;
    chapter: AdventureChapter;
    number: number;
    current: boolean;
    unfolded: boolean;
    /** The entry the address asks, marked as the one read. */
    reading?: string | undefined;
})
{
    const lacks = lacksCount(document, chapter);
    const names = chapterNames(chapter);
    const outline = unfolded ? chapterOutline(chapter) : [];
    const described = [...(outline.length === 0 ? [`adventure-meta-${chapter.id}`] : []), ...(lacks > 0 ? [`adventure-lacks-${chapter.id}`] : [])];
    return (
        <li>
            <a
                class="browse-row list-row"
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
            {outline.length > 0 && <Outline items={outline} chapter={chapter.id} reading={reading} labelledBy={`adventure-row-${chapter.id}`} />}
        </li>
    );
}

/**
 * The entries of the chapter unfolded, each a link to it in the reader; the places as a tree of folders, each that holds others with its chevron that opens
 * and closes them, open at first; the count of what each lacks, quiet, after its name.
 */
function Outline({ items, chapter, reading, labelledBy, lane }: {
    items: OutlineItem[];
    chapter: AdventureChapter["id"];
    reading?: string | undefined;
    labelledBy?: string;
    lane?: boolean;
})
{
    // The chevrons' lane, kept by every row of a tree so that the names line up; a chapter with no tree has none.
    const folds = lane ?? items.some((item) => item.children.length > 0);
    return (
        <ul class={folds ? "adventure-outline tree" : "adventure-outline"} aria-labelledby={labelledBy}>
            {items.map((item, index) => (
                <Fragment key={index}>
                    {/* The ways after the places, under their word, as the reader has them. */}
                    {item.way === true && items[index - 1]?.way !== true && (
                        <li class="adventure-outline-group eyebrow" role="presentation">
                            {t("Ways")}
                        </li>
                    )}
                    <OutlineRow item={item} chapter={chapter} reading={reading} lane={folds && item.way !== true} />
                </Fragment>
            ))}
        </ul>
    );
}

/** An entry of the index: its chevron where it holds others, its link, marked as the chapter's row is when it is the one read, and what it holds while open. */
function OutlineRow({ item, chapter, reading, lane }: { item: OutlineItem; chapter: AdventureChapter["id"]; reading?: string | undefined; lane: boolean; })
{
    const [open, setOpen] = useState(true);
    const name = useId();
    const holds = item.children.length > 0;
    return (
        <li>
            <div class="adventure-outline-row">
                {holds && (
                    <button type="button" class="adventure-outline-fold" aria-expanded={open} aria-labelledby={name} onClick={() => setOpen(!open)}>
                        <Icon name="fold" />
                    </button>
                )}
                {!holds && lane && <span class="adventure-outline-fold" aria-hidden="true" />}
                <a
                    class="adventure-outline-link list-row"
                    href={sectionAddress(adventurePage, chapter, item.name)}
                    aria-current={item.name === reading ? "location" : undefined}
                    onClick={(event) => again(event, chapter, item.name)}
                >
                    <span class="adventure-outline-name" id={name} dir="auto">{item.name}</span>
                    {item.lacks > 0 && (
                        <>
                            <span class="adventure-outline-lacks num" aria-hidden="true">{numberText(item.lacks)}</span> <span class="visually-hidden">{t("{count} to write", { count: item.lacks })}</span>
                        </>
                    )}
                </a>
            </div>
            {holds && open && <Outline items={item.children} chapter={chapter} reading={reading} lane />}
        </li>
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
