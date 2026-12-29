// The adventure as a book (T-439): its front, the contents with how to read it and what it owes to others, its chapters one after the other, the
// game system's pages it uses, the players' sheets, each alone on its leaf. Composed from the pages, nothing rewritten and nothing said to be missing: a chapter with no page
// is not there. What it is broken into pages by is print.css; the numbers of the pages come from pages.ts.
import { type ComponentChildren, Fragment } from "preact";
import { chapterTitle } from "../adventure/chapters.tsx";
import type { AdventurePrint } from "../data.ts";
import { InlineText } from "../parts/markdown.tsx";
import { isolated, listText, numberText, t } from "../text.ts";
import { creditLines } from "./credits.ts";
import { Entry, isTold, SystemEntry } from "./entries.tsx";
import { townOf, type World, WorldMaps } from "./maps.tsx";
import { bookNames, entryId, Names, nameWords, PageNumber, systemId } from "./names.tsx";
import { BlankPage, PlayersSheet, type Sheet } from "./sheets.tsx";

/** A chapter of the book: its title, what the contents list of it, its body. */
interface Chapter
{
    id: string;
    title: string;
    listed: { id: string; name: string; }[];
    body: ComponentChildren;
}

/** The whole book; `sheets`, the players' sheets the author prints. */
export function Book({ print, world, sheets }: { print: AdventurePrint; world: World; sheets: Sheet[]; })
{
    const chapters = bookChapters(print, world, sheets);
    // What the book owes to others.
    const credits = creditLines(print, print.chapters.some((chapter) => chapter.id === "places" && chapter.entries.some((entry) => isRealCity(world, entry.name))));
    return (
        <Names.Provider value={bookNames(print)}>
            <Front print={print} />
            {(chapters.length > 0 || credits.length > 0) && (
                <section class="print-part print-contents" data-section="">
                    {chapters.length > 0 && (
                        <>
                            <h2>{t("Contents")}</h2>
                            <div class="print-lists">
                                {chapters.map((chapter, index) => <Listed key={chapter.id} id={`chapter-${chapter.id}`} title={`${numberText(index + 1)}. ${chapter.title}`} entries={chapter.listed} />)}
                                {sheets.length > 0 && <Listed id={sheets[0].id} title={t("Sheets for the players")} entries={sheets.map((sheet) => ({ id: sheet.id, mark: sheet.mark, name: sheet.entry.name }))} />}
                            </div>
                        </>
                    )}
                    <HowToRead print={print} sheets={sheets.length > 0} />
                    {credits.length > 0 && <footer class="print-colophon">{credits.map((line, index) => <p key={index} dir="auto">{line}</p>)}</footer>}
                </section>
            )}
            {chapters.length > 0 && (
                <div class="print-part print-chapters">
                    {chapters.map((chapter, index) => (
                        <section key={chapter.id} class="print-chapter" data-section={chapter.title}>
                            <div class="print-chapter-head">
                                <h2 id={`chapter-${chapter.id}`}>
                                    <span class="print-chapter-number">{numberText(index + 1)}</span> {chapter.title}
                                </h2>
                            </div>
                            <div class="print-flow">{chapter.body}</div>
                        </section>
                    ))}
                </div>
            )}
            {sheets.map((sheet, index) => (
                <Fragment key={sheet.id}>
                    <BlankPage lead={index === 0} />
                    <PlayersSheet sheet={sheet} world={world} />
                </Fragment>
            ))}
        </Names.Provider>
    );
}

/** Whether a place of the adventure is a real city, whose streets are drawn. */
export function isRealCity(world: World, place: string): boolean
{
    return world.real.has(place) && townOf(world, place) !== undefined;
}

/** The chapters of the adventure that have pages, then the game system's pages it uses. */
function bookChapters(print: AdventurePrint, world: World, sheets: Sheet[]): Chapter[]
{
    const names = bookNames(print);
    const before = print.chapters.map((_, index) => print.chapters.slice(0, index).reduce((count, chapter) => count + chapter.entries.length, 0));
    return [
        ...print.chapters.map(({ id, entries }, at): Chapter => ({
            id,
            title: chapterTitle(id),
            listed: entries.map((entry, index) => ({ id: entryId(before[at] + index), name: entry.name })),
            body: (
                <>
                    {id === "places" && <WorldMaps world={world} />}
                    {entries.map((entry, index) => <Entry key={index} id={entryId(before[at] + index)} entry={entry} sheets={sheets.filter((sheet) => sheet.entry === entry)} world={world} />)}
                </>
            ),
        })),
        ...(print.used.length === 0 ? [] : [{
            id: "system",
            title: t("From the game system"),
            listed: print.used.map((one, index) => ({ id: systemId(index), name: nameWords(one.name, names) })),
            body: print.used.map((one, index) => <SystemEntry key={index} id={systemId(index)} one={one} />),
        }]),
    ];
}

/** The book's first page: its title, who wrote it, its premise, its data for whoever runs it. */
function Front({ print: { title, premise, data } }: { print: AdventurePrint; })
{
    const { levels } = data;
    const facts = [
        { name: t("Party"), value: data.party },
        { name: t("Levels"), value: levels === undefined ? undefined : levels.from === levels.to ? numberText(levels.from) : `${numberText(levels.from)}–${numberText(levels.to)}` },
        { name: t("Length"), value: data.length },
        { name: t("Strong themes"), value: data.content === undefined || data.content.length === 0 ? undefined : listText(data.content.map(isolated)) },
    ].filter((fact) => fact.value !== undefined);
    return (
        <section class="print-front" data-section="">
            <div class="print-front-title">
                <h1 dir="auto">{title}</h1>
                {data.author !== undefined && <p class="print-author">{t("by {author}", { author: isolated(data.author) })}</p>}
            </div>
            {premise !== undefined && <p class="print-premise" dir="auto">{premise}</p>}
            {facts.length > 0 && (
                <dl class="print-data">
                    {facts.map((fact) => (
                        <div key={fact.name}>
                            <dt>{fact.name}</dt>
                            <dd dir="auto">{fact.value}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </section>
    );
}

/** A chapter in the contents, with the page of each thing in it. */
function Listed({ id, title, entries }: { id: string; title: string; entries: { id: string; mark?: string; name: string; }[]; })
{
    return (
        <div class="print-listed">
            <p class="print-line first">
                <span>{title}</span>
                <PageNumber to={id} listed={title} />
            </p>
            {entries.map((entry) => <Line key={entry.id} {...entry} />)}
        </div>
    );
}

/** A name with the page it is on, dots between the two; a players' sheet has its mark first. */
function Line({ id, mark, name }: { id: string; mark?: string; name: string; })
{
    return (
        <p class="print-line">
            <span>
                {mark !== undefined && `${mark} · `}
                <bdi>{name}</bdi>
            </span>
            <PageNumber to={id} listed={mark === undefined ? name : `${mark} · ${isolated(name)}`} />
        </p>
    );
}

/** How the book is read at the table: what is marked as told to the players, all the rest the game master's; only what the book has. */
function HowToRead({ print, sheets }: { print: AdventurePrint; sheets: boolean; })
{
    const told = print.chapters.some((chapter) => chapter.entries.some((entry) => isTold(entry) && entry.text !== ""));
    const lines = [
        ...(!told ? [] : [t("All the rest is **for the game master alone**: what happens, the goals, the lines under a name, the maps, and above all the boxes with a lock.")]),
        ...(print.chapters.length === 0 ? [] : [t("The number after a name is the page that tells of it.")]),
        ...(print.used.length === 0 ? [] : [t("The numbers of the game system are at the end, each once.")]),
        ...(sheets ? [t("The **sheets for the players**, last, hold no secrets: cut them out and give them when it is time.")] : []),
    ];
    return lines.length === 0 ? null : (
        <aside class="print-how">
            <h2>{t("How to read it")}</h2>
            {told && <p class="print-told">{t("The lines with a dotted bar beside them, like these, are what the characters see: read them aloud or tell them in your own words.")}</p>}
            {lines.map((line, index) => (
                <p key={index}>
                    <InlineText text={line} />
                </p>
            ))}
        </aside>
    );
}
