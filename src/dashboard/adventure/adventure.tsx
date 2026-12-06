// The adventure's document on its author's page (D-630): the section's own, first in the bar of a campaign for writing. The chapters as a list, each with what
// it still lacks, and the one open beside it on a wide screen, in its place on a phone, in the address so that Back returns to it; at its foot the way to the
// chapter before and after. The engine composes it from the pages; the page reads it again as they change, keeping the chapter open and where it was read.
import { useEffect, useRef, useState } from "preact/hooks";
import { adventurePage, sectionAddress } from "../address.ts";
import { readAdventure } from "../api.ts";
import type { AdventureChapter, AdventureDocument } from "../data.ts";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { PageHead } from "../shell/pages.tsx";
import { isolated, listText, t } from "../text.ts";
import { Browse, useOpened } from "../world/lore.tsx";
import { ChapterBody, chapterTitle, documentLinks } from "./chapters.tsx";
import { lacksCount } from "./gaps.ts";

// From this width the chapter stands beside the list, as a reader of the World does.
const wide = "(min-width: 900px)";

/**
 * The adventure's document, read again whenever the game changes (`version`), the chapter the address says open (#/adventure/people). `ask` puts a request
 * for the co-author in the chat's field, where the page has the chat; without it, what lacks is a line alone.
 */
export function AdventureView({ version, chapter, ask }: { version: number; chapter?: string | undefined; ask?: ((words: string) => void) | undefined; })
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
            {read === undefined && <p class="browse-none">{problem ?? t("Reading…")}</p>}
            {read === null && <p class="browse-none">{t("This page could not be read now: try again in a moment.")}</p>}
            {read && <Chapters document={read} open={chapter} besides={besides} ask={ask} />}
        </section>
    );
}

/** The chapters' list and the one open: the address's, or on a wide screen the first. */
function Chapters({ document, open, besides, ask }: { document: AdventureDocument; open?: string | undefined; besides: boolean; ask?: ((words: string) => void) | undefined; })
{
    const chapters = document.chapters;
    const asked = chapters.find((one) => one.id === open);
    const shown = asked ?? (besides ? chapters[0] : undefined);
    const links = documentLinks(document);
    return (
        <Browse open={shown?.id} explicit={asked !== undefined} back={sectionAddress(adventurePage)} backLabel={t("All the chapters")}>
            <div class="browse-list">
                <section class="browse-group" aria-labelledby="adventure-chapters">
                    <h3 class="eyebrow" id="adventure-chapters">
                        {t("Chapters")}
                        <span class="browse-count num">{chapters.length}</span>
                    </h3>
                    <ol class="browse-rows">
                        {chapters.map((one, index) => <ChapterRow key={one.id} document={document} chapter={one} number={index + 1} current={one.id === shown?.id} />)}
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
                    focus={asked !== undefined}
                    links={links}
                    ask={ask}
                />
            )}
        </Browse>
    );
}

/** A chapter in the list: its number, its title, what it holds by name, and how much it still lacks. */
function ChapterRow({ document, chapter, number, current }: { document: AdventureDocument; chapter: AdventureChapter; number: number; current: boolean; })
{
    const lacks = lacksCount(document, chapter);
    const names = chapterNames(chapter);
    return (
        <li>
            <a
                class="browse-row"
                href={sectionAddress(adventurePage, chapter.id)}
                aria-current={current ? "true" : undefined}
                aria-labelledby={`adventure-row-${chapter.id}`}
                aria-describedby={lacks > 0 ? `adventure-meta-${chapter.id} adventure-lacks-${chapter.id}` : `adventure-meta-${chapter.id}`}
                data-name={chapter.id}
            >
                <span class="browse-thumb adventure-number" aria-hidden="true">
                    <span class="num">{number}</span>
                </span>
                <span class="browse-words">
                    <span class="browse-name" id={`adventure-row-${chapter.id}`}>{chapterTitle(chapter.id)}</span>
                    <span class="browse-meta" id={`adventure-meta-${chapter.id}`}>{names.length === 0 ? t("Nothing here yet") : listText(names.map(isolated))}</span>
                    {/* On a line of its own, never cut with the names. */}
                    {lacks > 0 && <span class="adventure-lacks" id={`adventure-lacks-${chapter.id}`}>{t("{count} to write", { count: lacks })}</span>}
                </span>
            </a>
        </li>
    );
}

/** The chapter open: its number and what it lacks, its title, its pages whole, and at its foot the chapters before and after. */
function ChapterReader({ document, chapter, number, before, after, focus, links, ask }: {
    document: AdventureDocument;
    chapter: AdventureChapter;
    number: number;
    before?: AdventureChapter | undefined;
    after?: AdventureChapter | undefined;
    focus: boolean;
    links: ReturnType<typeof documentLinks>;
    ask?: ((words: string) => void) | undefined;
})
{
    const title = useRef<HTMLHeadingElement>(null);
    const lacks = lacksCount(document, chapter);
    useOpened(title, focus);
    return (
        <article class="browse-reader adventure-reader" aria-labelledby="reader-title">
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

/** What a chapter holds, by name: its pages, its places and ways; for the secrets, the pages they are in. */
function chapterNames(chapter: AdventureChapter): string[]
{
    return chapter.id === "secrets" ? [...new Set(chapter.entries.map((one) => one.page))] : chapter.entries.map((one) => one.name);
}
