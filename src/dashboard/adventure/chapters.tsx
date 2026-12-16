// A chapter of the adventure's document (D-630), each page whole as the author's view gives it (AUT-6): its name leads to its page in the World, or to its
// quest; how a character speaks, its secrets in their box, a creature's numbers in their cards, closed at first, the places one after the other with
// where each stands and where the adventure starts, the ways with their km, the documents on their paper, every secret with the page it is in. A chapter's
// pages are cards joined into one block, as the entries of a manual. What a page or a chapter still lacks is a dashed line in the muted ink, never a
// problem's colour, with the way to ask the co-author for it where the page has the chat, and to write it by hand where it is a page's text (D-642).
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { pictureAddress } from "../api.ts";
import type { AdventureChapter, AdventureDocument, PageEntry, PlaceEntry, RoadEntry, ShownQuest } from "../data.ts";
import { Goals, MeasureBar, QuestBar } from "../journal/journal.tsx";
import { ClockFace } from "../parts/clock.tsx";
import { byDateLabel } from "../parts/game-words.ts";
import { Icon } from "../parts/icons.tsx";
import { placeKindLabel } from "../parts/map-symbols.ts";
import { InlineText, type LinkTo, Markdown } from "../parts/markdown.tsx";
import { Token } from "../sheet/party.tsx";
import { SheetToRead } from "../sheet/sheet.tsx";
import { capitalized, foldedText, isolated, listText, numberText, t, tParts } from "../text.ts";
import { documentLook } from "../world/known.ts";
import { documentLabel } from "../world/lore.tsx";
import { wayLabel } from "../world/map/key.tsx";
import { type AskCoauthor, chapterLacks, handStart, type Lack, lackLine, lackNote, lackPrompt, typeLabel } from "./gaps.ts";
import { CheckLine, HandEditor, useHandContext } from "./hand.tsx";
import { placeTree } from "./tree.ts";

/** Where a name of the document leads: a quest to its card, a document to its paper, any other page to its page in the World; a name with no page stays words. */
export type DocumentLinks = LinkTo;

/** A chapter's title in the page's language. */
export function chapterTitle(id: AdventureChapter["id"]): string
{
    const titles: Record<AdventureChapter["id"], string> = {
        opening: t("Opening"),
        quests: t("Quests"),
        people: t("Characters and factions"),
        places: t("Places"),
        events: t("Events"),
        creatures: t("Creatures"),
        items: t("Items and treasure"),
        documents: t("Documents"),
        secrets: t("Secrets"),
        other: t("Other pages"),
    };
    return titles[id];
}

/**
 * Brings the reader to one of its entries by name, as its index leads there: its title at the reader's top, or the page's on a phone, and the focus on it;
 * gliding only within a chapter already open, with motion allowed. Whether the reader scrolls on its own is the layout's.
 */
export function revealEntry(reader: HTMLElement, name: string, glide: boolean): void
{
    const entry = [...reader.querySelectorAll<HTMLElement>("[data-entry]")].find((one) => one.dataset.entry === name);

    if (entry === undefined) {
        return;
    }

    const behavior = glide && matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "instant";
    entry.querySelector<HTMLElement>("[tabindex='-1']")?.focus({ preventScroll: true });

    if (getComputedStyle(reader).overflowY !== "visible") {
        reader.scrollTo({ top: entry.getBoundingClientRect().top - reader.getBoundingClientRect().top + reader.scrollTop - 12, behavior });
    } else {
        entry.scrollIntoView({ block: "start", behavior });
    }
}

/** Where each name of the document leads, by the name without case and accents, as a link of Obsidian finds its page. */
export function documentLinks(document: AdventureDocument): DocumentLinks
{
    const addresses = new Map<string, string>();

    for (const chapter of document.chapters) {
        for (const entry of chapter.id === "secrets" ? [] : chapter.entries) {
            const address = chapter.id === "quests" ? sectionAddress("journal", "quests", entry.name) : chapter.id === "documents" ? sectionAddress("world", "documents", entry.name) : sectionAddress("world", "lore", entry.name);
            addresses.set(foldedText(entry.name), address);
        }
    }

    return (name) => addresses.get(foldedText(name));
}

/** What a chapter holds: its own lines of what lacks first, then its pages, or what fills it once they are written. */
export function ChapterBody({ document, chapter, links, ask }: { document: AdventureDocument; chapter: AdventureChapter; links: DocumentLinks; ask?: AskCoauthor | undefined; })
{
    const own = chapterLacks(document, chapter);
    const empty = chapter.entries.length === 0;
    return (
        <>
            {chapter.id === "opening" && <Opening document={document} />}
            {chapter.id === "places" && !empty && (
                <p class="adventure-tools">
                    <a class="button package-button" href={sectionAddress("world", "map")}>
                        <Icon name="world" />
                        {t("Show on the map")}
                    </a>
                </p>
            )}
            <Lacks lacks={own} ask={ask} />
            {empty && own.length === 0 && <p class="browse-none">{t("Nothing here yet: it fills as you and the co-author write.")}</p>}
            <Entries chapter={chapter} links={links} ask={ask} />
        </>
    );
}

/** The adventure's premise, in the story's serif, and the data for whoever runs it that are said. */
function Opening({ document }: { document: AdventureDocument; })
{
    const { data } = document;
    const levels = data.levels === undefined ? undefined : data.levels.from === data.levels.to ? numberText(data.levels.from) : `${numberText(data.levels.from)}–${numberText(data.levels.to)}`;
    const facts = [
        { name: t("Party"), value: data.party },
        { name: t("Levels"), value: levels },
        { name: t("Length"), value: data.length },
        { name: t("Strong themes"), value: data.content === undefined || data.content.length === 0 ? undefined : listText(data.content.map(isolated)) },
        { name: t("Author"), value: data.author },
        { name: t("Licence"), value: data.license },
        { name: t("Version"), value: data.version },
    ].filter((fact): fact is { name: string; value: string; } => fact.value !== undefined);
    return (
        <>
            {document.premise !== undefined && <p class="adventure-premise" dir="auto">{document.premise}</p>}
            {facts.length > 0 && (
                <dl class="adventure-data">
                    {facts.map((fact) => (
                        <div key={fact.name}>
                            <dt>{fact.name}</dt>
                            <dd dir="auto">{fact.value}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </>
    );
}

/** The chapter's pages, each as what it is. */
function Entries({ chapter, links, ask }: { chapter: AdventureChapter; links: DocumentLinks; ask?: AskCoauthor | undefined; })
{
    switch (chapter.id) {
        case "opening":
            return (
                <div class="adventure-entries">
                    {chapter.entries.map((entry) => (
                        <Entry key={entry.name} name={entry.name} href={links(entry.name)} kind={t("Opening page")} lacks={entry.gaps.map((gap) => [gap])} ask={ask}>
                            {entry.start !== undefined && (
                                <p class="adventure-facts">
                                    <span class="adventure-label">{t("Starts at")}</span> <NameLink name={entry.start} links={links} />
                                </p>
                            )}
                            <PageText entry={entry} links={links} />
                            {entry.readFirst.length > 0 && (
                                <p class="adventure-facts">
                                    <span class="adventure-label">{t("Read first")}</span> <NameList names={entry.readFirst} links={links} />
                                </p>
                            )}
                        </Entry>
                    ))}
                </div>
            );
        case "quests":
            return <div class="adventure-entries">{chapter.entries.map((quest) => <Quest key={quest.name} quest={quest} lacks={quest.gaps.map((gap) => [gap])} links={links} ask={ask} />)}</div>;
        case "places":
            return <Places entries={chapter.entries} links={links} ask={ask} />;
        case "documents":
            return (
                <div class="adventure-entries">
                    {chapter.entries.map((entry) => (
                        <Entry key={entry.name} name={entry.name} href={links(entry.name)} kind={documentLabel(entry.document)} lacks={entry.gaps.map((gap) => [gap])} ask={ask}>
                            <div class={`paper look-${documentLook(entry.document)}`}>
                                <span class="paper-mark" aria-hidden="true" />
                                {entry.picture !== undefined && <img class="paper-picture" src={pictureAddress(entry.picture)} alt={t("{name}, as drawn", { name: entry.name })} loading="lazy" />}
                                {entry.text.trim() !== "" && <Markdown text={entry.text} link={links} />}
                            </div>
                        </Entry>
                    ))}
                </div>
            );
        case "secrets":
            return (
                <ul class="adventure-secrets">
                    {chapter.entries.map((secret, index) => (
                        <li key={index} class="md-secret" data-entry={secret.page}>
                            <p class="adventure-secret-head" tabIndex={-1}>
                                <span class="eyebrow" dir="auto">{secret.name}</span>
                                <NameLink name={secret.page} links={links} />
                            </p>
                            <Markdown text={secret.text} link={links} />
                        </li>
                    ))}
                </ul>
            );
        default:
            return (
                <div class="adventure-entries">
                    {chapter.entries.map((entry) => (
                        <Entry key={entry.name} name={entry.name} href={links(entry.name)} kind={pageKind(entry)} picture={entry} lacks={entry.gaps.map((gap) => [gap])} ask={ask}>
                            {entry.voice !== undefined && (
                                <p class="adventure-voice">
                                    <span class="adventure-label">{t("How they speak")}</span> <q dir="auto">{entry.voice}</q>
                                </p>
                            )}
                            {entry.sheet.length > 0 && <SheetToRead name={entry.name} sheet={entry.sheet} version={0} open={false} place="adventure" />}
                            <PageText entry={entry} links={links} />
                            {entry.clock !== undefined && (
                                <div class="quest-measures">
                                    <MeasureBar label={entry.clock.name ?? t("Clock")} value={entry.clock.value} max={entry.clock.max} />
                                </div>
                            )}
                        </Entry>
                    ))}
                </div>
            );
    }
}

/** A page of the document: where it stands, small over its name, its name leading to its page, what it is, its parts, and what it still lacks. */
function Entry({ name, href, kind, badges, picture, where, lacks, ask, children }: {
    name: string;
    href?: string | undefined;
    kind?: string | undefined;
    badges?: ComponentChildren;
    picture?: PageEntry | PlaceEntry | undefined;
    /** The places that hold it, the outermost first. */
    where?: string[] | undefined;
    lacks: Lack[];
    ask?: AskCoauthor | undefined;
    children?: ComponentChildren;
})
{
    const id = useId();
    const hand = useHandContext();
    const editing = hand?.editing !== undefined && foldedText(hand.editing.name) === foldedText(name) ? hand.editing : undefined;
    const pencil = useRef<HTMLButtonElement>(null);

    // Back from the editor, the focus on the card's pencil, as the page now calls it.
    useEffect(() => {
        if (hand?.returning !== undefined && foldedText(hand.returning) === foldedText(name) && editing === undefined) {
            pencil.current?.focus();
            hand.returned();
        }
    }, [hand?.returning, editing]);

    return (
        <article class={editing === undefined ? "adventure-entry" : "adventure-entry editing"} aria-labelledby={id} data-entry={name}>
            <header class="adventure-entry-head">
                {where !== undefined && where.length > 0 && (
                    <p class="adventure-where">
                        <span class="visually-hidden">{t("Inside")}:</span>
                        {where.map((place, index) => (
                            <span key={index}>
                                {index > 0 && <span class="adventure-where-step" aria-hidden="true">›</span>}
                                <bdi>{place}</bdi>
                            </span>
                        ))}
                    </p>
                )}
                {picture !== undefined && <EntryPicture entry={picture} />}
                <h4 id={id} dir="auto" tabIndex={-1}>{href === undefined ? name : <a class="adventure-name" href={href}>{name}</a>}</h4>
                {kind !== undefined && <span class="adventure-kind">{kind}</span>}
                {badges}
                {hand !== undefined && editing === undefined && (
                    <button
                        ref={pencil}
                        type="button"
                        class="icon-button adventure-pencil tip-left"
                        aria-label={t("Edit {name}", { name })}
                        data-tip={t("Edit")}
                        onClick={() => hand.edit(name)}
                    >
                        <Icon name="pencil" />
                    </button>
                )}
            </header>
            {editing === undefined
                ? (
                    <>
                        {children}
                        <CheckLine name={name} />
                        <Lacks lacks={lacks} ask={ask} page={name} />
                    </>
                )
                : <HandEditor name={name} start={editing.start} />}
        </article>
    );
}

/** A page's picture beside its name: a person's or a creature's token, a place's picture small. */
function EntryPicture({ entry }: { entry: PageEntry | PlaceEntry; })
{
    if (entry.picture === undefined) {
        return null;
    }

    const type = "type" in entry ? entry.type : undefined;
    return type === "character" || type === "creature"
        ? <Token member={{ name: entry.name, image: entry.picture, role: "other" }} />
        : <img class="adventure-thumb" src={pictureAddress(entry.picture)} alt="" loading="lazy" />;
}

/** A page's text whole, its secrets in their box; a page with nothing written says so. */
function PageText({ entry, links }: { entry: PageEntry; links: DocumentLinks; })
{
    return entry.text.trim() === "" ? null : <Markdown text={entry.text} link={links} />;
}

/** A quest as the journal gives it, without its card: who gives it, where and by when; its text, its steps, its measures. */
function Quest({ quest, lacks, links, ask }: { quest: ShownQuest; lacks: Lack[]; links: DocumentLinks; ask?: AskCoauthor | undefined; })
{
    const parts = [
        quest.giver === undefined ? undefined : tParts("from {who}", { who: <NameLink name={quest.giver} links={links} /> }),
        quest.place === undefined ? undefined : tParts("at {place}", { place: <NameLink name={quest.place} links={links} /> }),
        quest.deadline === undefined ? undefined : [byDateLabel(quest.deadline.date)],
    ].filter((part) => part !== undefined);
    const badges = (
        <>
            {quest.main && <span class="adventure-badge">{t("Main")}</span>}
            {quest.status === "planned" && <span class="adventure-badge quiet">{t("Planned")}</span>}
        </>
    );
    return (
        <Entry name={quest.name} href={links(quest.name)} badges={badges} lacks={lacks} ask={ask}>
            {parts.length > 0 && <p class="adventure-facts">{parts.map((part, index) => <span key={index}>{index > 0 && " · "}{part}</span>)}</p>}
            {quest.text !== "" && <Markdown text={quest.text} link={links} />}
            {quest.goals.length > 0 && <Goals quest={quest} />}
            {(quest.counters.length > 0 || quest.clock !== undefined) && (
                <div class="quest-measures">
                    {quest.counters.map((counter) => <QuestBar key={counter.field} counter={counter} />)}
                    {quest.clock !== undefined && (
                        <span class="quest-clock">
                            <ClockFace clock={quest.clock} hidden />
                            <span>{quest.clock.name ?? t("Clock")} {quest.clock.value}/{quest.clock.max}</span>
                        </span>
                    )}
                </div>
            )}
        </Entry>
    );
}

/**
 * The places one after the other in the order of their tree, the branch the adventure starts in first, as the engine orders them: each with where it stands,
 * its text and its secrets, and the place it starts in marked; then the ways, with their stops and the km between them.
 */
function Places({ entries, links, ask }: { entries: (PlaceEntry | RoadEntry)[]; links: DocumentLinks; ask?: AskCoauthor | undefined; })
{
    const places = entries.filter((entry): entry is PlaceEntry => !("road" in entry));
    const roads = entries.filter((entry): entry is RoadEntry => "road" in entry);
    const tree = placeTree(places);
    const ordered: { place: PlaceEntry; where: string[]; }[] = [];

    const walk = (place: PlaceEntry, where: string[]): void => {
        ordered.push({ place, where });
        (tree.children.get(place.name) ?? []).forEach((child) => walk(child, [...where, place.name]));
    };

    tree.roots.forEach((root) => walk(root, []));

    return (
        <>
            {ordered.length > 0 && (
                <div class="adventure-entries">
                    {ordered.map(({ place, where }) => (
                        <Entry
                            key={place.name}
                            name={place.name}
                            href={links(place.name)}
                            kind={capitalized(placeKindLabel(place.kind) ?? t("Place"))}
                            picture={place}
                            where={where}
                            badges={place.start === true ? <span class="adventure-badge">{t("It starts here")}</span> : undefined}
                            lacks={place.gaps.map((gap) => [gap])}
                            ask={ask}
                        >
                            {place.text.trim() !== "" && <Markdown text={place.text} link={links} />}
                        </Entry>
                    ))}
                </div>
            )}
            {roads.length > 0 && (
                <section class="adventure-ways" aria-labelledby="adventure-ways">
                    <h4 class="eyebrow" id="adventure-ways">{t("Ways")}</h4>
                    <div class="adventure-entries">
                        {roads.map((road) => (
                            <Entry key={road.name} name={road.name} href={links(road.name)} kind={wayLabel(road.kind)} lacks={road.gaps.map((gap) => [gap])} ask={ask}>
                                <p class="adventure-route">
                                    {road.points.map((point, index) => (
                                        <span key={index}>
                                            {index > 0 && <span class="adventure-km num">{t("{count} km", { count: numberText(point.km) })}</span>}
                                            {point.name === undefined ? null : <NameLink name={point.name} links={links} />}
                                        </span>
                                    ))}
                                </p>
                            </Entry>
                        ))}
                    </div>
                </section>
            )}
        </>
    );
}

/**
 * The lines of what lacks: what is missing, a word where it stops the export, and the way to ask the co-author for it where the page has the chat, which a
 * click sends them unseen; while the chat cannot take it, the button says why.
 */
function Lacks({ lacks, ask, page }: { lacks: Lack[]; ask?: AskCoauthor | undefined; page?: string | undefined; })
{
    const id = useId();
    const hand = useHandContext();
    return (
        <>
            {lacks.map((lack, index) => (
                <p key={index} class="adventure-missing">
                    <span id={`${id}-${index}`}>{lackLine(lack)}</span>
                    {lack.some((gap) => gap.stops === true) && <span class="adventure-stops">{t("Needed to export")}</span>}
                    {ask !== undefined && (
                        <button
                            type="button"
                            class="icon-button adventure-ask"
                            aria-label={t("Ask the co-author")}
                            aria-describedby={`${id}-${index}`}
                            aria-disabled={ask.waits !== undefined}
                            data-tip={ask.waits ?? t("Ask the co-author")}
                            onClick={() => ask.waits === undefined && ask.send(lackPrompt(lack), lackNote(lack))}
                        >
                            <Icon name="chat" />
                        </button>
                    )}
                    {hand !== undefined && page !== undefined && handStart(lack, page) !== undefined && (
                        <button
                            type="button"
                            class="icon-button adventure-ask"
                            aria-label={t("Write it yourself")}
                            aria-describedby={`${id}-${index}`}
                            data-tip={t("Write it yourself")}
                            onClick={() => hand.edit(page, handStart(lack, page))}
                        >
                            <Icon name="pencil" />
                        </button>
                    )}
                </p>
            ))}
        </>
    );
}

/** A name of the document: a link to its page where it has one, else the name alone. */
function NameLink({ name, links }: { name: string; links: DocumentLinks; })
{
    return <InlineText text={`[[${name}]]`} link={links} />;
}

/** Names of the document as the page's language lists them, each a link where it has a page. */
function NameList({ names, links }: { names: string[]; links: DocumentLinks; })
{
    return <InlineText text={listText(names.map((name) => isolated(`[[${name}]]`)))} link={links} />;
}

/** What a page is, by its type: a person, a faction, an event…; a free page has none. */
function pageKind(entry: PageEntry): string | undefined
{
    return entry.type === undefined ? undefined : typeLabel(entry.type);
}
