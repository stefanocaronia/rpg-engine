// What the character knows and the documents it found (D-276), each as a list and a reader, as a video game's codex: the list to browse by kind and to search,
// the page open beside it on a wide screen, in its place on a phone, in the address so that Back returns to it. Every page and text as the character knows it
// (VIEW-3, VIEW-11): a link of a text leads only to a page the character knows; the others stay words.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { pictureAddress, readView, type WorldView } from "../api.ts";
import type { KnownEntry, Member, PersonKnown, PlaceKnown, SheetGroup, ShownDocument, ThingKnown } from "../data.ts";
import { writing } from "../kind.ts";
import { PackageCards } from "../packages/widgets.tsx";
import { useMedia } from "../parts/card.tsx";
import { ChangedLine } from "../parts/changed.tsx";
import { Icon } from "../parts/icons.tsx";
import { placeKindLabel, placeKinds } from "../parts/map-symbols.ts";
import { knowersOf, type LinkTo, Markdown, plainLine } from "../parts/markdown.tsx";
import { PictureButton, PicturePlace, PictureSpot, useDrawn } from "../parts/picture.tsx";
import { Token } from "../sheet/party.tsx";
import { SheetToRead } from "../sheet/sheet.tsx";
import { arrowStep, capitalized, foldedText, t } from "../text.ts";
import { documentLook, foundLore, groupedLore, knownTo, type LoreEntry, type LoreGroup, loreGroupOf, strangerEntries } from "./known.ts";
import { PersonPage } from "./reader/person.tsx";
import { PlacePage } from "./reader/place.tsx";
import { StrangerPage, StrangerToken } from "./reader/stranger.tsx";
import { ThingPage } from "./reader/thing.tsx";

// From this width the reader stands beside the list.
const wide = "(min-width: 900px)";

/**
 * The pages the character knows: the list by kind with its search, and the one open, read again as the game changes (`version`). `onMap` is the address of a
 * place on the world map, or of the nearest that holds it. With more than one player character (`players`), a chip for each among the kinds shows what that
 * one knows (D-480 (7)).
 */
export function LoreTab({ world, version, open, onMap, players = [], kinds = new Map() }: {
    world: WorldView;
    version: number;
    open?: string | undefined;
    onMap: (places: string[]) => string | undefined;
    players?: Member[];
    /** What a region or a way of the map is, by its name, as the map's list says it: Region · Hills (D-548). */
    kinds?: ReadonlyMap<string, string>;
})
{
    const [search, setSearch] = useState("");
    // A kind of page, or a player character's name after "@".
    const [filter, setFilter] = useState<string>();
    const besides = useMedia(wide);
    // Those known only by sight after the people the character knows, each under its id (T-505).
    const rows: LoreEntry[] = [...world.known, ...strangerEntries(world.strangers ?? [])];
    const found = foundLore(rows, search);
    const kept = (entry: KnownEntry, key: string | undefined): boolean => key === undefined || (key.startsWith("@") ? knownTo(entry, key.slice(1)) : loreGroupOf(entry) === key);
    const shownFilter = filter !== undefined && found.some((entry) => kept(entry, filter)) ? filter : undefined;
    const listed = found.filter((entry) => kept(entry, shownFilter));
    const groups = groupedLore(listed);
    const each = players.length > 1 ? players : [];
    // A name the address gives that the character does not know: said so over the list.
    const asked = rows.find((one) => one.name === open);
    const entry = asked ?? (besides ? groups[0]?.entries[0] : undefined);
    const link = linksOf(world);

    // The author knows every page (AUT-6): the words speak of the pages, never of a character.
    const author = writing();

    if (rows.length === 0) {
        return (
            <p class="browse-none">
                {author
                    ? t("No pages yet: the people, places and things you write with the co-author come here.")
                    : t("Your character knows no one and nothing yet: whom they meet and what they learn comes here, as the master writes it.")}
            </p>
        );
    }

    return (
        <Browse open={entry?.name} explicit={asked !== undefined} back={sectionAddress("world", "lore")} backLabel={author ? t("All the pages") : t("All you know")}>
            <div class="browse-list">
                {open !== undefined && asked === undefined && <p class="browse-none" role="status">{author ? t("No page is called “{name}”.", { name: open }) : t("Your character knows nothing called “{name}”.", { name: open })}</p>}
                <div class="browse-find">
                    <span class="search">
                        <Icon name="search" />
                        <input
                            type="search"
                            value={search}
                            placeholder={t("Search")}
                            aria-label={author ? t("Search the pages") : t("Search what your character knows")}
                            onInput={(event) => setSearch(event.currentTarget.value)}
                        />
                    </span>
                </div>
                {(groupedLore(rows).length > 1 || each.length > 0) && (
                    <FilterChips
                        label={t("Kinds")}
                        chosen={shownFilter}
                        onChoose={setFilter}
                        all={found.length}
                        options={[
                            ...groupedLore(found).map((part) => ({ key: part.group, name: groupLabel(part.group), count: part.entries.length })),
                            ...each.map((member) => ({ key: `@${member.name}`, name: member.name, count: found.filter((entry) => knownTo(entry, member.name)).length, member })),
                        ]}
                    />
                )}
                {found.length === 0 && (
                    <p class="browse-none" role="status">
                        {author ? t("No page matches “{search}”.", { search }) : t("Nothing your character knows matches “{search}”.", { search })}{" "}
                        <button type="button" class="button quiet" onClick={() => setSearch("")}>{t("Clear the search")}</button>
                    </p>
                )}
                {groups.map((part) => (
                    <section key={part.group} class="browse-group" aria-labelledby={`lore-${part.group}`}>
                        <h3 class="eyebrow" id={`lore-${part.group}`}>
                            {groupLabel(part.group)}
                            <span class="browse-count num">{part.entries.length}</span>
                        </h3>
                        <ul class="browse-rows">
                            {part.entries.map((one, index) => (
                                <li key={one.name} class="picture-host">
                                    <a
                                        class={one.stranger === undefined ? "browse-row list-row" : "browse-row list-row by-sight"}
                                        href={sectionAddress("world", "lore", one.name)}
                                        aria-current={one.name === entry?.name ? "true" : undefined}
                                        aria-labelledby={`lore-name-${part.group}-${index}`}
                                        aria-describedby={`lore-${part.group}-${index}`}
                                        data-name={one.name}
                                    >
                                        {one.stranger === undefined ? <LoreThumb entry={one} /> : <StrangerToken stranger={one.stranger} />}
                                        <span class="browse-words">
                                            <span class="browse-name" id={`lore-name-${part.group}-${index}`}>{one.stranger?.label ?? one.name}</span>
                                            <span class="browse-meta" id={`lore-${part.group}-${index}`}>
                                                {one.stranger === undefined
                                                    ? <MetaLine kind={entryKind(one, kinds)} text={plainLine(one.summary) ?? one.within?.[0]} />
                                                    // Where they were first seen tells two with the same words apart.
                                                    : <MetaLine kind={t("Only by sight")} text={one.stranger.scenes[0]?.title} />}
                                            </span>
                                        </span>
                                    </a>
                                    {one.stranger === undefined && <PictureButton page={one.name} has={one.picture !== undefined} icon row />}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            {entry?.stranger !== undefined && <StrangerReader key={entry.name} stranger={entry.stranger} version={version} focus={asked !== undefined} />}
            {entry !== undefined && entry.stranger === undefined && (
                <LoreReader
                    key={entry.name}
                    entry={entry}
                    version={version}
                    link={link}
                    several={each.length > 0}
                    kinds={kinds}
                    onMap={entry.type === "place" ? onMap([entry.name, ...entry.within ?? []]) : undefined}
                    focus={asked !== undefined}
                    entryOf={(name) => world.known.find((one) => one.name === name)}
                />
            )}
        </Browse>
    );
}

/**
 * The documents the character has or read: those it carries, then the others; the one open on its paper, as what it is. With more than one player character
 * (`players`), a group for each who carries some, by name (D-480 (7)).
 */
export function DocumentsTab({ world, open, players = [] }: { world: WorldView; open?: string | undefined; players?: Member[]; })
{
    const besides = useMedia(wide);
    const asked = world.documents.find((one) => one.name === open);
    const document = asked ?? (besides ? world.documents[0] : undefined);
    const link = linksOf(world);

    // The author's documents are in the world, never carried (AUT-6): one group, with no one's hands in its name.
    const author = writing();

    if (world.documents.length === 0) {
        return (
            <p class="browse-none">
                {author ? t("No documents yet: the letters, notices and pages you write come here.") : t("No documents yet: the letters, notices and pages your character finds or reads come here, to read again.")}
            </p>
        );
    }

    const several = players.length > 1;
    const carriers = several ? players.map((member) => member.name) : [];
    const parts = author ? [{ key: "read", name: t("Documents"), documents: world.documents }] : [
        ...carriers.map((name, index) => ({ key: `carried-${index}`, name: t("With {name}", { name }), documents: world.documents.filter((one) => one.carried && one.carrier === name) })),
        { key: "carried", name: t("With you"), documents: world.documents.filter((one) => one.carried && (one.carrier === undefined || !carriers.includes(one.carrier))) },
        { key: "read", name: t("Read elsewhere"), documents: world.documents.filter((one) => !one.carried) },
    ].filter((part) => part.documents.length > 0);
    return (
        <Browse open={document?.name} explicit={asked !== undefined} back={sectionAddress("world", "documents")} backLabel={t("All documents")}>
            <div class="browse-list">
                {open !== undefined && asked === undefined && <p class="browse-none" role="status">{author ? t("No document is called “{name}”.", { name: open }) : t("Your character has no document called “{name}”.", { name: open })}</p>}
                {parts.map((part) => (
                    <section key={part.key} class="browse-group" aria-labelledby={`documents-${part.key}`}>
                        <h3 class="eyebrow" id={`documents-${part.key}`}>
                            {part.name}
                            <span class="browse-count num">{part.documents.length}</span>
                        </h3>
                        <ul class="browse-rows">
                            {part.documents.map((one, index) => (
                                <li key={one.name}>
                                    <a
                                        class="browse-row list-row"
                                        href={sectionAddress("world", "documents", one.name)}
                                        aria-current={one.name === document?.name ? "true" : undefined}
                                        aria-labelledby={`documents-name-${part.key}-${index}`}
                                        aria-describedby={`documents-${part.key}-${index}`}
                                        data-name={one.name}
                                    >
                                        <span class={`browse-thumb paper-thumb look-${documentLook(one.document)}`} aria-hidden="true">
                                            <DocumentGlyph look={documentLook(one.document)} />
                                        </span>
                                        <span class="browse-words">
                                            <span class="browse-name" id={`documents-name-${part.key}-${index}`}>{one.name}</span>
                                            <span class="browse-meta" id={`documents-${part.key}-${index}`}>
                                                <MetaLine kind={documentLabel(one.document)} text={plainLine(one.text)} />
                                            </span>
                                        </span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            {document !== undefined && <DocumentReader key={document.name} document={document} link={link} focus={asked !== undefined} several={several} />}
        </Browse>
    );
}

/** Whether a document is carried, in words: by the player's character, or with more than one by the one named, as its group says; nothing of one read elsewhere. */
function carriedWords(document: ShownDocument, several: boolean): string | undefined
{
    if (writing()) {
        return undefined;
    }

    if (!several) {
        return document.carried ? t("You carry it") : t("You read it");
    }

    return document.carried && document.carrier !== undefined ? t("With {name}", { name: document.carrier }) : undefined;
}

/** A document in the page's language, by what it is: Letter; one the page does not know as its own word. */
export function documentLabel(document: string): string
{
    const labels: Record<string, string> = {
        letter: t("Letter"),
        note: t("Note"),
        notice: t("Notice"),
        page: t("Page"),
        book: t("Book"),
        tome: t("Book"),
        diary: t("Diary"),
        journal: t("Diary"),
        map: t("Map"),
        scroll: t("Scroll"),
        inscription: t("Inscription"),
    };
    const word = document.trim();
    // A kind the page has no word for, as a poster, by the look it shares: a poster is a notice.
    return labels[word.toLowerCase()] ?? labels[documentLook(word)] ?? capitalized(word);
}

/**
 * The list and its reader: side by side on a wide screen; under it the reader in the list's place once a page is open, with the way back at its top. Back from
 * a page, the focus goes to its row.
 */
export function Browse({ open, explicit, back, backLabel, children }: { open?: string | undefined; explicit: boolean; back: string; backLabel: string; children: ComponentChildren; })
{
    const box = useRef<HTMLDivElement>(null);
    const last = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (explicit) {
            last.current = open;
            return;
        }

        const row = last.current === undefined ? undefined : [...box.current?.querySelectorAll<HTMLElement>(".browse-row") ?? []].find((one) => one.dataset.name === last.current);
        last.current = undefined;

        if (row !== undefined) {
            row.focus({ preventScroll: true });
            row.scrollIntoView({ block: "center" });
        }
    }, [open, explicit]);

    return (
        <div class={explicit ? "browse open" : "browse"} ref={box}>
            {explicit && (
                <a class="browse-back button quiet" href={back}>
                    <Icon name="fold" />
                    {backLabel}
                </a>
            )}
            {children}
        </div>
    );
}

/**
 * A page the character knows, read whole as it knows it: its picture, what it is and where, its text with its links, and where it leads on the page; someone
 * outside the party as what the character knows of them (T-505).
 */
function LoreReader({ entry, version, link, onMap, focus, several, kinds, entryOf }: {
    entry: KnownEntry;
    version: number;
    link: LinkTo;
    onMap?: string | undefined;
    focus: boolean;
    several: boolean;
    kinds: ReadonlyMap<string, string>;
    entryOf: (name: string) => KnownEntry | undefined;
})
{
    const [text, setText] = useState<string>();
    // Who knows each secret, when not all the player characters do: said after its title, the one place the page names them (D-480 (7)).
    const [knowers, setKnowers] = useState<{ secret: string; who: string[]; }[]>([]);
    // Whether the campaign changed it, or the page of the game system it derives from (D-564).
    const [changed, setChanged] = useState(false);
    const [problem, setProblem] = useState(false);
    // A character's or a creature's numbers, which the author reads with the page (AUT-6).
    const [sheet, setSheet] = useState<SheetGroup[]>([]);
    // Of someone outside the party, what the character knows of them (T-505): their page drawn as that.
    const [known, setKnown] = useState<PersonKnown>();
    const [place, setPlace] = useState<PlaceKnown>();
    const [thing, setThing] = useState<ThingKnown>();
    const reads = useRef(0);
    const title = useRef<HTMLHeadingElement>(null);

    // Its whole text, read when it opens and again as the game changes, the last reading alone; the opening the list has until then.
    useEffect(() => {
        const reading = ++reads.current;
        readView(entry.name).then(
            (page) => {
                if (reading === reads.current) {
                    setText(page.kind === "page" ? page.text : "");
                    setKnowers(page.kind === "page" ? page.knownBy ?? [] : []);
                    setChanged(page.kind === "page" && page.layered === true);
                    setSheet(page.kind === "page" && writing() ? page.sheet : []);
                    setKnown(page.kind === "page" && !writing() ? page.person : undefined);
                    setPlace(page.kind === "page" && !writing() ? page.place : undefined);
                    setThing(page.kind === "page" && !writing() ? page.thing : undefined);
                    setProblem(false);
                }
            },
            () => reading === reads.current && text === undefined && setProblem(true),
        );
    }, [entry.name, version]);

    useOpened(title, focus);
    const drawn = useDrawn(entry.name);
    const person = entry.type === "character" || entry.type === "creature";
    // While the master draws a page with none, the banner's place shows it coming, which the picture then takes.
    const banner = (entry.picture !== undefined || drawn) && !person && (
        <div class="picture-host">
            {entry.picture === undefined ? <PicturePlace class="reader-banner" /> : <img class="reader-banner" src={pictureAddress(entry.picture)} alt="" />}
            <PictureButton page={entry.name} has={entry.picture !== undefined} icon />
        </div>
    );
    const where = entry.within !== undefined && (
        <p class="reader-where">
            <Icon name="place" />
            <span class="reader-path">
                {entry.within.toReversed().map((place, index) => (
                    <span key={place}>
                        {index > 0 && <span class="reader-step" aria-hidden="true" />}
                        <a class="md-link" href={sectionAddress("world", "lore", place)}>{place}</a>
                    </span>
                ))}
            </span>
        </p>
    );
    const actions = (
        <p class="reader-actions">
            {onMap !== undefined && (
                <a class="button package-button" href={onMap}>
                    <Icon name="world" />
                    {t("Show on the map")}
                </a>
            )}
            {entry.companion && (
                <a class="button package-button" href={`#/party/${encodeURIComponent(entry.name)}`}>
                    <Icon name="party" />
                    {t("Open the sheet")}
                </a>
            )}
            <PictureButton page={entry.name} has={entry.picture !== undefined} />
        </p>
    );
    const token = person && (
        <PictureSpot page={entry.name} has={entry.picture !== undefined}>
            <Token
                member={{ name: entry.name, image: entry.picture, role: entry.companion ? "companion" : "other", ...(known?.death === undefined ? {} : { dead: true }) }}
                large
                {...(entry.companion ? { side: "ally" as const } : {})}
            />
        </PictureSpot>
    );

    const pageOf = { kind: entryKind(entry, kinds), link, knowers: several ? knowersOf(knowers) : undefined, version, changed: changed && <ChangedLine />, title };

    if (place !== undefined) {
        return (
            <article class="browse-reader known-page" aria-labelledby="reader-title">
                <PlacePage name={entry.name} place={place} banner={banner} where={where} actions={actions} entryOf={entryOf} {...pageOf} />
            </article>
        );
    }

    if (thing !== undefined) {
        return (
            <article class="browse-reader known-page" aria-labelledby="reader-title">
                <ThingPage name={entry.name} thing={thing} banner={banner} actions={actions} {...pageOf} />
                {/* The packages' cards about the thing, at the page's end, as a system's of what a piece of cyberware would cost (API 23). */}
                <PackageCards page="item" who={entry.name} view={thing} />
            </article>
        );
    }

    if (known !== undefined) {
        return (
            <article class="browse-reader known-page" aria-labelledby="reader-title">
                <PersonPage
                    name={entry.name}
                    kind={entryKind(entry, kinds)}
                    token={token}
                    person={known}
                    link={link}
                    knowers={several ? knowersOf(knowers) : undefined}
                    version={version}
                    companion={entry.companion === true}
                    changed={changed && <ChangedLine />}
                    title={title}
                />
            </article>
        );
    }

    return (
        <article class="browse-reader" aria-labelledby="reader-title">
            {banner}
            <header class="reader-head">
                {token}
                <div>
                    <p class="eyebrow">{entryKind(entry, kinds)}</p>
                    <h3 id="reader-title" tabIndex={-1} ref={title}>{entry.name}</h3>
                    {where}
                    {changed && <ChangedLine />}
                </div>
            </header>
            {actions}
            {sheet.length > 0 && <SheetToRead name={entry.name} sheet={sheet} version={version} place="world" />}
            <div class="reader-text">
                {text === undefined && !problem && entry.summary !== "" && <Markdown text={entry.summary} link={link} />}
                {text !== undefined && text.trim() !== "" && <Markdown text={text} link={link} secretKnowers={several ? knowersOf(knowers) : undefined} />}
                {((text !== undefined && text.trim() === "") || (text === undefined && entry.summary === "")) && !problem && (
                    <p class="browse-none">{text === undefined ? t("Reading…") : writing() ? t("Nothing written yet: only its name.") : t("Your character knows its name, and nothing more yet.")}</p>
                )}
                {problem && <p class="browse-none">{t("This page could not be read now: try again in a moment.")}</p>}
            </div>
        </article>
    );
}

/** Someone the character knows only by sight (T-505): all their page shows came with the list, so nothing more to read. */
function StrangerReader({ stranger, version, focus }: { stranger: NonNullable<LoreEntry["stranger"]>; version: number; focus: boolean; })
{
    const title = useRef<HTMLHeadingElement>(null);
    useOpened(title, focus);
    return (
        <article class="browse-reader known-page" aria-labelledby="reader-title">
            <StrangerPage stranger={stranger} version={version} title={title} />
        </article>
    );
}

/** A document on its paper, as what it is: a letter, a notice, a torn page; its picture first, larger at a click, for a map above all. */
function DocumentReader({ document, link, focus, several }: { document: ShownDocument; link: LinkTo; focus: boolean; several: boolean; })
{
    const title = useRef<HTMLHeadingElement>(null);
    const look = documentLook(document.document);
    const drawn = useDrawn(document.name);
    useOpened(title, focus);
    return (
        <article class="browse-reader" aria-labelledby="reader-title">
            <header class="reader-head">
                <div>
                    <p class="eyebrow">{[documentLabel(document.document), carriedWords(document, several)].filter((part) => part !== undefined).join(" · ")}</p>
                    <h3 id="reader-title" tabIndex={-1} ref={title}>{document.name}</h3>
                </div>
            </header>
            <p class="reader-actions">
                <PictureButton page={document.name} has={document.picture !== undefined} />
            </p>
            <div class={`paper look-${look}`}>
                <span class="paper-mark" aria-hidden="true" />
                {document.picture !== undefined && (
                    <div class="picture-host">
                        <a class="paper-picture" href={pictureAddress(document.picture)} target="_blank" rel="noreferrer">
                            <img src={pictureAddress(document.picture)} alt={t("{name}, as drawn", { name: document.name })} />
                        </a>
                        <PictureButton page={document.name} has icon />
                    </div>
                )}
                {document.picture === undefined && drawn && (
                    <div class="picture-host">
                        <PicturePlace class="paper-picture" />
                        <PictureButton page={document.name} has={false} icon />
                    </div>
                )}
                {document.text.trim() !== "" && <Markdown text={document.text} link={link} />}
            </div>
        </article>
    );
}

/** A row of filter chips: All, then each option with its count; one stop of Tab, the arrows along it. */
function FilterChips<Key extends string>(
    { label, options, chosen, all, onChoose }: {
        label: string;
        options: { key: Key; name: string; count: number; member?: Member; }[];
        chosen: Key | undefined;
        all: number;
        onChoose: (key: Key | undefined) => void;
    },
)
{
    const row = useRef<HTMLDivElement>(null);

    const move = (event: KeyboardEvent): void => {
        const buttons = [...row.current?.querySelectorAll("button") ?? []];
        const at = buttons.indexOf(event.target as HTMLButtonElement);
        const step = arrowStep(event.key, true);
        const to = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : step === 0 ? -1 : (at + step + buttons.length) % buttons.length;

        if (to >= 0) {
            event.preventDefault();
            buttons[to]?.focus();
            buttons[to]?.click();
        }
    };

    const chip = (key: Key | undefined, name: string, count: number, member?: Member) => (
        <button
            type="button"
            key={key ?? ""}
            class={member === undefined ? undefined : "with-token"}
            aria-pressed={chosen === key}
            tabIndex={chosen === key ? 0 : -1}
            onClick={() => onChoose(key)}
        >
            {member !== undefined && <Token member={member} />}
            {name}
            <span class="package-count">{count}</span>
        </button>
    );

    return (
        <div class="filter-chips" role="group" aria-label={label} ref={row} onKeyDown={move}>
            {chip(undefined, t("All"), all)}
            {options.map((option) => chip(option.key, option.name, option.count, option.member))}
        </div>
    );
}

/** A page's small picture in its row: a person's token, a place's picture or the mark of its kind, else the first letter of its name. */
function LoreThumb({ entry }: { entry: KnownEntry; })
{
    if (entry.type === "character" || entry.type === "creature") {
        return <Token member={{ name: entry.name, image: entry.picture, role: entry.companion ? "companion" : "other" }} {...(entry.companion ? { side: "ally" as const } : {})} />;
    }

    if (entry.picture !== undefined) {
        return (
            <span class="browse-thumb" aria-hidden="true">
                <img src={pictureAddress(entry.picture)} alt="" loading="lazy" />
            </span>
        );
    }

    const kind = entry.kind === undefined ? undefined : placeKinds[entry.kind];
    return (
        <span class="browse-thumb" aria-hidden="true">
            {kind === undefined ? <span class="browse-letter">{[...entry.name][0]?.toUpperCase()}</span> : (
                <svg viewBox="0 0 24 24">
                    <path d={kind.glyph} />
                </svg>
            )}
        </span>
    );
}

/** A document's drawing in its row: an envelope, a nailed sheet, an open book, a map… */
function DocumentGlyph({ look }: { look: string; })
{
    const glyphs: Record<string, string> = {
        letter: "M3.5 6.5h17v11h-17Z M3.5 6.5 12 13l8.5-6.5",
        note: "M6 3.5h8.5L18 7v13.5H6Z M14.5 3.5V7H18 M9 11h6 M9 14.5h6 M9 18h3.5",
        notice: "M5.5 6h13v14.5h-13Z M12 3v5 M8.5 11.5h7 M8.5 14.5h7 M8.5 17.5h4.5",
        page: "M12 6.5C10 5 7 4.5 3.5 5v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z M12 6.5V20",
        diary: "M6.5 3.5h11v17h-11Z M9.5 3.5v17 M14 3.5v6l1.5-1.2 1.5 1.2v-6",
        map: "M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2Z M9 4.5v13 M15 6.5v13",
        scroll: "M7 4.5h10.5a2 2 0 0 1 0 4H7 M7 4.5a2 2 0 0 0 0 4v9.5a2 2 0 0 0 2 2h10 M17.5 8.5v11.5 M10 12h5 M10 15.5h5",
        inscription: "M6 20.5V9a6 6 0 0 1 12 0v11.5Z M9 11h6 M9 14h6 M9 17h4",
        plain: "M6 3.5h12v17H6Z M9 8h6 M9 12h6 M9 16h4",
    };
    return (
        <svg viewBox="0 0 24 24">
            <path d={glyphs[look] ?? glyphs.plain} />
        </svg>
    );
}

/** The opened page's title takes the focus when the player opened it, so that a screen reader reads it; on a phone the page goes back to its top. */
export function useOpened(title: { current: HTMLHeadingElement | null; }, focus: boolean): void
{
    useEffect(() => {
        if (!focus) {
            return;
        }

        title.current?.focus({ preventScroll: true });

        if (!matchMedia(wide).matches) {
            title.current?.closest(".browse")?.scrollIntoView({ block: "start" });
        }
    }, [focus]);
}

/** Where a link of a text leads: a page the character knows to its reader, a document to its paper; any other stays words. */
function linksOf(world: WorldView): LinkTo
{
    // By the name without case and accents, as a link of Obsidian finds its page.
    const known = new Map(world.known.map((entry) => [foldedText(entry.name), entry.name]));
    const documents = new Map(world.documents.map((document) => [foldedText(document.name), document.name]));

    return (name) => {
        const page = known.get(foldedText(name));
        const document = documents.get(foldedText(name));
        return page !== undefined ? sectionAddress("world", "lore", page) : document !== undefined ? sectionAddress("world", "documents", document) : undefined;
    };
}

/** What a page is, in the reader's eyebrow: a companion, a person, the kind of a place, a faction… */
function entryKind(entry: KnownEntry, kinds: ReadonlyMap<string, string>): string
{
    if (entry.companion) {
        return t("Companion");
    }

    if (entry.opening) {
        return t("Opening page");
    }

    const types: Record<string, string> = { character: t("Person"), faction: t("Faction"), creature: t("Creature"), item: t("Item"), event: t("Event"), topic: t("Topic") };
    return entry.type === "place" ? kinds.get(entry.name) ?? placeKindLabel(entry.kind) ?? t("Place") : types[entry.type] ?? capitalized(entry.type);
}

/** A row's meta: what it is in the page's language, then its own words isolated in their direction, as Italian words in an Arabic page. */
function MetaLine({ kind, text }: { kind: string | undefined; text: string | undefined; })
{
    const words = text === undefined || text === "" ? undefined : <bdi>{text}</bdi>;
    return kind === undefined ? (words ?? null) : <>{kind}{words && <>{" · "}{words}</>}</>;
}

/** A group of the list in the page's language. */
function groupLabel(group: LoreGroup): string
{
    const labels: Record<LoreGroup, string> = {
        people: t("People"),
        places: t("Places"),
        factions: t("Factions"),
        creatures: t("Creatures"),
        items: t("Items"),
        tales: t("Tales and events"),
        other: t("Other"),
    };
    return labels[group];
}
