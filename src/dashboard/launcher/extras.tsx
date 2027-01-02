// The extensions a new campaign may start with (T-735): those of the catalog for the game it plays, folded under a button that says which there are, each to tick,
// none at first; those its adventure needs, in it already. Where npm does not answer the campaign is made all the same, and they are added later.
import { useState } from "preact/hooks";
import type { CatalogEntry } from "../packages/api.ts";
import { matchesQuery, NothingMatches, plainName, SearchField, shownNarrow, ShowOthers } from "../packages/find.tsx";
import { Origin } from "../packages/rows.tsx";
import { Chevron } from "../parts/chevron.tsx";
import { phraseLabel } from "../parts/labels.ts";
import { isolated, t } from "../text.ts";
import type { AdventureShown, ExtensionsOffered } from "./api.ts";

export function Extras({ offered, needed, suggested, chosen, dropped, waits, onChoose }: {
    /** The extensions for the game chosen; nothing while npm is asked. */
    offered: ExtensionsOffered | undefined;
    /** Those the adventure needs. */
    needed: AdventureShown["extensions"];
    /** Those the adventure suggests, which have their own switches. */
    suggested: AdventureShown["suggests"];
    /** Those ticked, by what the catalog adds them by. */
    chosen: string[];
    /** The names of those taken off as the game system changed. */
    dropped: string[];
    waits: boolean;
    onChoose(chosen: string[]): void;
})
{
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [all, setAll] = useState(false);
    const isElsewhere = (entry: CatalogEntry): boolean => [...needed, ...suggested].some((one) => plainName(one.name) === plainName(entry.source));
    const entries = (offered?.entries ?? []).filter((entry) => !isElsewhere(entry));
    const found = entries.filter((entry) => matchesQuery(entry, query));
    // One ticked stays in sight, wherever it is.
    const visible = all ? found : found.filter((entry, index) => index < shownNarrow || chosen.includes(entry.source));
    const own = offered?.entries ?? [];
    const names = (listed: CatalogEntry[]): string => listed.map((entry) => isolated(extensionName(entry.title))).join(", ");
    const ticked = entries.filter((entry) => chosen.includes(entry.source));
    const left = dropped.length === 0 ? "" : t("Left out, as they are for another game system: {names}.", { names: dropped.map((name) => isolated(extensionName(name))).join(", ") });
    // What the button that opens the list holds: what it is for while it is open; folded, what was ticked, else what there is.
    const holds = open ? t("Each adds something to the game. You can add them later too, in Packages.") : ticked.length > 0
        ? t("Chosen: {names}.", { names: names(ticked) })
        : `${names(entries.slice(0, shownNarrow))}${entries.length > shownNarrow ? "…" : ""}`;
    const said = offered === undefined
        ? t("Looking for extensions…")
        : offered.away === true
        ? t("Their list does not answer: you can create the campaign all the same, and add them later, in Packages.")
        : [left, entries.length > 0 ? holds : needed.length + suggested.length > 0 ? "" : t("There are none for this game for now.")].filter((one) => one !== "").join(" ");

    // All there is for this game has its switch over the form: no line of its own.
    if (needed.length === 0 && entries.length === 0 && said === "") {
        return null;
    }

    return (
        <>
            <span id="launcher-extensions" class="launcher-label">{t("Extensions")}</span>
            <div class="launcher-choice launcher-extras">
                {needed.length > 0 && (
                    <ul>
                        {needed.map((one) => {
                            const entry = own.find((other) => plainName(other.source) === plainName(one.name));
                            return <Extra key={one.name} id={one.name} name={entry?.title ?? one.name} about={entry?.description} entry={entry} asks={one.asks} needed />;
                        })}
                    </ul>
                )}
                {entries.length > 0 && (
                    <button type="button" class="launcher-more" aria-expanded={open} aria-controls="launcher-extensions-list" aria-describedby="launcher-extensions-are" onClick={() => setOpen(!open)}>
                        {t("Add something to the game")}
                        <Chevron open={open} />
                    </button>
                )}
                <p id="launcher-extensions-are" class="launcher-hint" role="status">{said}</p>
                {open && entries.length > 0 && (
                    <div id="launcher-extensions-list" class="launcher-choice launcher-extras" role="group" aria-labelledby="launcher-extensions">
                        {entries.length > shownNarrow && <SearchField query={query} label={t("Search the extensions")} onQuery={setQuery} />}
                        <ul>
                            {visible.map((entry) => (
                                <Extra
                                    key={entry.source}
                                    id={plainName(entry.source)}
                                    name={entry.title}
                                    about={entry.description}
                                    entry={entry}
                                    asks={entry.from !== "engine"}
                                    ticked={chosen.includes(entry.source)}
                                    waits={waits}
                                    onTick={(on) => onChoose(on ? [...chosen, entry.source] : chosen.filter((one) => one !== entry.source))}
                                />
                            ))}
                        </ul>
                        {found.length === 0 && <NothingMatches query={query} />}
                        {found.length > visible.length && <ShowOthers count={found.length - visible.length} onShow={() => setAll(true)} />}
                    </div>
                )}
            </div>
        </>
    );
}

/** An extension's name as npm writes it, in words. */
export function extensionName(name: string): string
{
    return phraseLabel(name.replaceAll("-", " "));
}

/** An extension to tick: its name, whose it is, and what it does; one the adventure needs is ticked, and stays. */
function Extra({ id, name, about, entry, asks, needed = false, ticked = false, waits = false, onTick }: {
    id: string;
    name: string;
    about: string | undefined;
    entry: CatalogEntry | undefined;
    asks: boolean;
    needed?: boolean;
    ticked?: boolean;
    waits?: boolean;
    onTick?(ticked: boolean): void;
})
{
    const described = `launcher-extension-${id.replace(/[^\w-]/g, "-")}`;
    return (
        <li>
            <label class={needed ? "launcher-extra needed" : "launcher-extra"}>
                <input
                    type="checkbox"
                    checked={needed || ticked}
                    aria-disabled={needed || waits}
                    aria-labelledby={`${described}-name`}
                    aria-describedby={described}
                    onClick={(event) => (needed || waits) && event.preventDefault()}
                    onChange={(event) => onTick?.(event.currentTarget.checked)}
                />
                <span class="launcher-extra-name">
                    <strong id={`${described}-name`}>
                        <bdi>{extensionName(name)}</bdi>
                    </strong>
                    {entry !== undefined && <Origin from={entry.from} author={entry.author} />}
                </span>
                <span id={described} class="launcher-hint">
                    {needed && <span>{t("The adventure needs it.")}</span>}
                    {about !== undefined && (
                        <span>
                            <bdi>{phraseLabel(about)}</bdi>
                        </span>
                    )}
                    {asks && <span>{t("RPG Engine did not publish it: a window of your computer asks for your yes first.")}</span>}
                </span>
            </label>
        </li>
    );
}
