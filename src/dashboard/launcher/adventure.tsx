// The adventure a new campaign is made for (T-735): which one, of those on GitHub, by its link or from a file; then, over the campaign's form, what it is
// and whom it is for.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { CatalogEntry } from "../packages/api.ts";
import { matchesQuery, NothingMatches, SearchField, shownNarrow, ShowOthers } from "../packages/find.tsx";
import { givenLink } from "../parts/given-link.ts";
import { Icon } from "../parts/icons.tsx";
import { phraseLabel, systemNameLabel } from "../parts/labels.ts";
import { OutLink } from "../parts/out-link.tsx";
import { languageName } from "../settings/languages.ts";
import { isolated, pageLocale, t, tParts } from "../text.ts";
import type { AdventureShown, AdventuresOffered } from "./api.ts";
import { AdventureBook } from "./book.tsx";
import { offeredFirst } from "./campaigns.ts";
import { moveAlongRows } from "./list.tsx";

/** What the player was looking for in the list of adventures, kept while they look at one and come back. */
export interface Looking
{
    query: string;
    /** Whether they asked for the rows left out. */
    all: boolean;
    /** The link of the one they looked at last. */
    last?: string;
}

/** Which adventure to play: those published on GitHub, each a card that opens it, then a link or a file of the player's own. */
export function ChooseAdventure({ offered, looking, busy, reading, problem, onLooking, onLook, onGive, onBack }: {
    /** What GitHub offers; nothing while it is asked. */
    offered: AdventuresOffered | undefined;
    looking: Looking;
    /** What is said while one is read; nothing while none is. */
    busy: string | undefined;
    /** The link of the one being read from the list. */
    reading: string | undefined;
    problem: string | undefined;
    onLooking(looking: Looking): void;
    /** Asks GitHub, `fresh` for the player's Try again. */
    onLook(fresh: boolean): void;
    onGive(given: string | File): void;
    onBack(): void;
})
{
    const [link, setLink] = useState("");
    const picker = useRef<HTMLInputElement>(null);
    const title = useRef<HTMLHeadingElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const waits = busy !== undefined;
    const entries = offeredFirst(offered?.entries ?? [], pageLocale());
    const found = entries.filter((entry) => matchesQuery(entry, looking.query, shownWords(entry)));
    const visible = looking.all ? found : found.slice(0, shownNarrow);
    const row = (at: number): HTMLElement | null | undefined => list.current?.children[at]?.querySelector<HTMLElement>("button");

    useEffect(() => {
        onLook(false);
        // Back from an adventure, the focus goes to its card.
        const at = visible.findIndex((entry) => entry.source === looking.last);
        (row(at) ?? title.current)?.focus();
    }, []);

    // The rows asked for come after those shown: the focus goes to the first of them.
    const showOthers = (): void => {
        onLooking({ ...looking, all: true });
        requestAnimationFrame(() => row(shownNarrow)?.focus());
    };

    return (
        <form
            class="launcher-form choosing"
            aria-labelledby="launcher-new"
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                const given = givenLink(link);

                if (!waits && given !== "") {
                    onGive(given);
                }
            }}
            onKeyDown={(event) => event.key === "Escape" && onBack()}
        >
            <h2 id="launcher-new" ref={title} tabIndex={-1}>{t("Choose the adventure")}</h2>
            <section class="launcher-choose" aria-labelledby="launcher-offered">
                <div class="launcher-offered">
                    <h3 id="launcher-offered" class="eyebrow">{t("Adventures on GitHub")}</h3>
                    {entries.length > shownNarrow && <SearchField query={looking.query} label={t("Search the adventures")} onQuery={(query) => onLooking({ ...looking, query })} />}
                </div>
                <p class="launcher-hint">
                    {tParts("Whoever writes one publishes it there, with the tag {tag}: this list finds them by itself.", { tag: <OutLink href="https://github.com/topics/rpg-engine-adventure" address>rpg-engine-adventure</OutLink> })}
                </p>
                {offered === undefined && <p class="launcher-hint" role="status">{t("Looking for adventures…")}</p>}
                {offered?.away !== undefined && <GitHubAway wait={offered.away === "wait"} onRetry={() => onLook(true)} />}
                {offered !== undefined && offered.away === undefined && entries.length === 0 && <p class="launcher-hint">{t("There are none for now.")}</p>}
                {entries.length > 0 && found.length === 0 && <NothingMatches query={looking.query} />}
                {visible.length > 0 && (
                    <ul class="launcher-rows" ref={list} onKeyDown={moveAlongRows}>
                        {visible.map((entry) => <OfferedAdventure key={entry.source} entry={entry} reading={reading === entry.source} waits={waits} onChoose={() => onGive(entry.source)} />)}
                    </ul>
                )}
                {found.length > visible.length && <ShowOthers count={found.length - visible.length} onShow={showOthers} />}
            </section>
            <section class="launcher-choose" aria-labelledby="launcher-own">
                <h3 id="launcher-own" class="eyebrow">{t("From a link or a file")}</h3>
                <div class="package-add-line">
                    <input
                        class="launcher-field"
                        type="text"
                        inputMode="url"
                        enterKeyHint="go"
                        dir="auto"
                        autocomplete="off"
                        spellcheck={false}
                        maxLength={2000}
                        aria-label={t("The adventure's link")}
                        placeholder={t("github.com/someone/an-adventure")}
                        value={link}
                        readOnly={waits}
                        onInput={(event) => setLink(event.currentTarget.value)}
                    />
                    <button type="submit" class="button" aria-disabled={waits || givenLink(link) === ""}>{t("Continue")}</button>
                    <button type="button" class="button" aria-disabled={waits} onClick={() => !waits && picker.current?.click()}>
                        <Icon name="file" />
                        {t("From a file…")}
                    </button>
                    <input
                        ref={picker}
                        type="file"
                        accept=".zip,application/zip"
                        hidden
                        onChange={(event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";

                            if (file !== undefined) {
                                onGive(file);
                            }
                        }}
                    />
                </div>
            </section>
            {problem !== undefined && <p class="launcher-problem" role="alert" dir="auto">{problem}</p>}
            <p class="launcher-busy" role="status">{busy ?? ""}</p>
            <div class="launcher-buttons">
                <button type="button" class="button" onClick={onBack}>{t("Back")}</button>
            </div>
        </form>
    );
}

/** An adventure of the list, as a card: its book, its title, what it is, then its game, its length, its language and who wrote it. */
function OfferedAdventure({ entry, reading, waits, onChoose }: { entry: CatalogEntry; reading: boolean; waits: boolean; onChoose(): void; })
{
    const facts = [levelsText(entry.levels), entry.length, entry.language === undefined ? undefined : spoken(entry.language), entry.author].filter((fact) => fact !== undefined);
    return (
        <li class="launcher-item launcher-card">
            <button type="button" class="launcher-row offered" aria-busy={reading} aria-disabled={waits} onClick={() => !waits && onChoose()}>
                <AdventureBook />
                <span class="launcher-name">
                    <bdi>{entry.title}</bdi>
                </span>
                {entry.description !== undefined && (
                    <span class="launcher-with">
                        <bdi>{entry.description}</bdi>
                    </span>
                )}
                <span class="launcher-meta">
                    {entry.system !== undefined && <bdi class="launcher-chip">{gameName(entry.system)}</bdi>}
                    <span>{facts.map(isolated).join(" · ")}</span>
                </span>
            </button>
        </li>
    );
}

/** The words of an adventure's card that are no part of its entry as written: its game and its language, in the page's. */
function shownWords(entry: CatalogEntry): string[]
{
    return [entry.system === undefined ? "" : gameName(entry.system), entry.language === undefined ? "" : spoken(entry.language)];
}

/** GitHub away, or asking to wait: a link or a file is played all the same. */
function GitHubAway({ wait, onRetry }: { wait: boolean; onRetry(): void; })
{
    return (
        <div class="package-offline" role="status">
            <Icon name={wait ? "update" : "offline"} />
            <div>
                <p>
                    <strong>{wait ? t("GitHub asks to wait a minute.") : t("GitHub does not answer.")}</strong>{" "}
                    {wait ? t("Meanwhile you can play one from a link or a file.") : t("Check that this computer is online, or play one from a file.")}
                </p>
                <button type="button" class="button" onClick={onRetry}>{t("Try again")}</button>
            </div>
        </div>
    );
}

/** What the adventure chosen is, over the form of its campaign: what its author says of it, and for whom it is. */
export function AdventureSummary({ adventure }: { adventure: AdventureShown; })
{
    const facts: [string, ComponentChildren][] = [
        ...(adventure.levels === undefined ? [] : [[t("Levels"), <bdi dir="ltr">{adventure.levels.replace("-", "–")}</bdi>] as [string, ComponentChildren]]),
        ...(adventure.length === undefined ? [] : [[t("Length"), <bdi>{adventure.length}</bdi>] as [string, ComponentChildren]]),
        ...(adventure.party === undefined ? [] : [[t("Characters"), <bdi>{adventure.party}</bdi>] as [string, ComponentChildren]]),
        ...(adventure.content.length === 0 ? [] : [[t("It touches on"), <bdi>{adventure.content.join(", ")}</bdi>] as [string, ComponentChildren]]),
    ];
    return (
        <section class="launcher-chosen" aria-labelledby="launcher-adventure">
            <header class="launcher-adventure">
                <AdventureBook />
                <h3 id="launcher-adventure">
                    <bdi>{adventure.title}</bdi>
                </h3>
                <p>
                    <bdi>{adventure.about}</bdi>
                </p>
                <p class="launcher-hint">
                    {[adventure.author, t("Version {version}", { version: adventure.version })].filter((one) => one !== undefined).map(isolated).join(" · ")}
                </p>
            </header>
            {facts.length > 0 && (
                <dl class="launcher-facts">
                    {facts.map(([label, value]) => (
                        <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </section>
    );
}

/** A game system by its name; free play, which the engine ships, in the page's words. */
export function gameName(name: string): string
{
    return name === "free" ? t("Free play") : systemNameLabel(name);
}

/**
 * What a game system is, as its words say it in the page's language; one of ours this computer has not yet is as the engine's list titles it
 * (core/packages/declarations.ts), its words still in its package.
 */
export function systemTitle({ title }: { title: string; }): string
{
    return title === "compatible with fifth edition, from the SRD" ? t("Compatible with fifth edition, from the SRD") : phraseLabel(title);
}

function levelsText(levels: string | undefined): string | undefined
{
    return levels === undefined ? undefined : levels.includes("-") ? t("levels {levels}", { levels: levels.replace("-", "–") }) : t("level {level}", { level: levels });
}

/** A language's name in the page's words. */
function spoken(code: string): string
{
    return phraseLabel(languageName(code, pageLocale()) ?? code);
}
