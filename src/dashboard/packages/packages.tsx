// The Packages section (D-485, D-486, D-488), in three tabs: Installed first, what is here by kind: the game system, with the pages of it the campaign changed
// under the one it plays (D-564), the campaign's adventures with its own export last, the extensions with whether the campaign uses each, the themes and the
// languages of every campaign (D-574); its tab counts the updates and marks what the campaign lacks. Then Add: one card to add a package: the catalog of what npm and GitHub offer first, always open,
// then a link, an npm name, a folder or a file. Then Library: the folders of the player's books for this campaign alone (D-491 (13)). One work at a time; one
// not ours with code, or a folder added to the library, waits for the player's yes in a window of their computer, said in every tab.
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import type { ShownLayer } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { useAvatars } from "../shell/avatars.ts";
import { PageHead } from "../shell/pages.tsx";
import { PageTabs } from "../shell/tabs.tsx";
import { t } from "../text.ts";
import type { Catalog, CatalogEntry, PackageKind } from "./api.ts";
import { AskFirst, type Asking } from "./asking.tsx";
import { AddField, CatalogList, entryTitle, updateCount } from "./catalog.tsx";
import { ChangedPages } from "./changes.tsx";
import { EngineCard, engineName, focusEngine, NeedsEngine, takeEngineWish } from "./engine.tsx";
import { plainName } from "./find.tsx";
import { Adventures, Avatars, Extensions, type KindProps, Languages, type Suggestion, Systems, Themes } from "./kinds.tsx";
import { LibraryTab } from "./library.tsx";
import { cardOf, type PackagesTab, tabOf } from "./places.ts";
import { useReadings } from "./readings.ts";
import { type RowState, SaidNote, WorkNote } from "./rows.tsx";
import { SuggestedNote, suggestedProblem } from "./suggested.tsx";
import { type Sending, usePackageWork } from "./work.ts";

/**
 * The page as the game last changed (`version`), at the tab the address names and what it names in it (`item`); with the pages of the game system the
 * campaign changed, as the overview gives them (D-564), whether a scene is being played, when none is put back, and what reads the game again once one is;
 * `table` at the dashboard's chat, where an engine installed comes with the campaign opened again.
 */
export function PackagesPage({ version, tab, item, layers = [], sceneOpen = false, table = false, onChanged, onUpdates }: {
    version: number;
    tab?: string | undefined;
    item?: string | undefined;
    layers?: ShownLayer[] | undefined;
    sceneOpen?: boolean;
    table?: boolean;
    onChanged(): void;
    /** How many updates the Installed tab counts, once it knows: for the dot on Packages in the side bar. */
    onUpdates?(count: number): void;
})
{
    const readings = useReadings(version);
    const work = usePackageWork(readings);
    // The extensions suggested while this page is open, added since or not.
    const advisedOnce = useRef(new Set<string>());
    const { view, catalog, library, engine, updated } = readings;
    const { now, said, fresh } = work;
    // The avatars as the page draws them, for their rows' pictures.
    useAvatars();
    const [asking, setAsking] = useState<Asking>();
    const seeing = useRef<PackageKind | undefined>(undefined);
    // Asked from a row whose package needs a newer engine: the focus goes to the engine's card once Installed shows.
    const toEngine = useRef(false);
    const shownTab: PackagesTab = tab === "add" || tab === "library" ? tab : "installed";

    // Come from the game's stop screen to update RPG Engine: the focus on its card, once it is read.
    useEffect(() => {
        if (!engine.asking && takeEngineWish()) {
            window.setTimeout(focusEngine);
        }
    }, [engine.asking]);

    // Seen from Add, what was added gets the focus among the installed: its new row, else its card.
    useEffect(() => {
        const kind = seeing.current;

        if (shownTab === "installed" && toEngine.current) {
            toEngine.current = false;
            focusEngine();
            return;
        }

        if (shownTab !== "installed" || kind === undefined) {
            return;
        }

        seeing.current = undefined;
        const row = fresh.find((key) => key.startsWith(`${kind}:`));
        const target = (row === undefined ? null : document.querySelector<HTMLElement>(`[data-row="${CSS.escape(row)}"]`)) ?? document.getElementById(cardOf[kind]);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "center" });
    }, [shownTab]);

    // The tab stays as the player chose it, the work's own included: one in the other tab is said at the top of this one.
    const choose = (chosen: PackagesTab): void => location.replace(sectionAddress("packages", chosen === "installed" ? undefined : chosen));

    const see = (kind: PackageKind): void => {
        seeing.current = kind;
        choose("installed");
    };

    // From a package that needs a newer engine, to the engine's card, in Installed.
    const goEngine = (): void => {
        if (shownTab === "installed") {
            focusEngine();
            return;
        }

        toEngine.current = true;
        choose("installed");
    };

    const state = (at: string): RowState => ({ ...(now?.at === at ? { work: now } : {}), ...(said?.at === at ? { said } : {}), busy: now !== undefined, ...(tabOf(at) === "add" ? { onSee: see } : {}) });

    // The engine npm has that this page may install: one more update on the Installed tab, and the way for a package that needs it.
    const engineNew = engine.read?.update === true && engine.read.install === "global" && updated === undefined ? engine.read.latest : undefined;
    const updates = (view === undefined ? 0 : updateCount(view, catalog.read)) + (engineNew === undefined ? 0 : 1);
    const counted = view !== undefined && !catalog.asking && !engine.asking;

    useEffect(() => {
        if (counted) {
            onUpdates?.(updates);
        }
    }, [counted, updates]);

    const needs = (newer: CatalogEntry["newer"]) => newer === undefined ? null : <NeedsEngine newer={newer} canUpdate={engineNew !== undefined} onGo={goEngine} />;

    // What an adventure of the campaign suggests is told before it is added (ADV-11): meanwhile no extension is.
    const suggestion = (name: string): Suggestion | undefined => {
        const told = readings.suggested?.find((one) => plainName(one.name) === plainName(name));
        const plays = view?.system?.name;
        return readings.suggested === undefined
            ? { words: null, off: true }
            : told === undefined
            ? undefined
            : { words: <SuggestedNote told={told} plays={plays} />, off: told.source === undefined || suggestedProblem(told, plays) !== undefined, source: told.source };
    };

    const adviceOf = (entry: CatalogEntry): Suggestion | undefined => (entry.kind === "extension" ? suggestion(entry.source) : undefined);

    // Those suggested first: past the rows shown at once no one would read them; one just added stays where it was.
    const suggestedFirst = ({ entries, ...rest }: Catalog): Catalog => {
        entries.filter((entry) => adviceOf(entry)?.words != null).forEach((entry) => advisedOnce.current.add(entry.source));
        const advised = entries.filter((entry) => advisedOnce.current.has(entry.source));
        return { ...rest, entries: [...advised, ...entries.filter((entry) => !advised.includes(entry))] };
    };

    const missing = view?.missing.length ?? 0;
    const away = library?.entries.filter((entry) => !entry.onComputer).length ?? 0;
    const elsewhere = now !== undefined && tabOf(now.at) !== shownTab ? now : undefined;
    const saidElsewhere = said !== undefined && tabOf(said.at) !== shownTab ? said : undefined;
    const kind: KindProps | undefined = view === undefined ? undefined : { view, catalog: catalog.read, work, state, needs, onAsk: setAsking, suggestion };
    return (
        <section class="page-stack packages" aria-labelledby="packages-title">
            <PageHead section="packages" id="packages-title" />
            {readings.problem !== undefined && <p class="saves-said problem" role="alert">{readings.problem}</p>}
            <PageTabs
                section="packages"
                label={t("Packages")}
                chosen={shownTab}
                tabs={[
                    { key: "installed", name: t("Installed"), icon: "packages", label: [t("Installed"), ...marksText(updates, missing)].join(", "), marks: <TabMarks updates={updates} missing={missing} /> },
                    { key: "add", name: t("Add"), icon: "download" },
                    { key: "library", name: t("Library"), icon: "library", label: [t("Library"), ...marksText(0, away)].join(", "), marks: <TabMarks updates={0} missing={away} /> },
                ]}
            />
            {kind !== undefined && (
                <div class="package-panel" id="packages-panel" role="tabpanel" aria-label={shownTab === "add" ? t("Add") : shownTab === "library" ? t("Library") : t("Installed")}>
                    {elsewhere !== undefined && <WorkNote work={elsewhere} whose={workTitle(elsewhere, catalog.read)} />}
                    {saidElsewhere !== undefined && <SaidNote said={saidElsewhere} />}
                    {shownTab === "library" && (
                        <LibraryTab
                            view={library}
                            problem={readings.libraryProblem}
                            state={state}
                            onAdd={work.addToLibrary}
                            onUse={work.useInCampaign}
                            onForget={(path, name) => setAsking({ kind: "library", path, name })}
                        />
                    )}
                    {shownTab === "add" && (
                        <section class="card" aria-label={t("Add")}>
                            <div class="card-body package-body">
                                {/* The catalog first, for whoever picks with a click; a link, an npm name, a folder or a file after it, for whoever knows what they want (D-488). */}
                                <CatalogList
                                    catalog={catalog.read === undefined ? catalog : { ...catalog, read: suggestedFirst(catalog.read) }}
                                    view={kind.view}
                                    state={(entry) => ({ ...state(`catalog:${entry.source}`), ...(adviceOf(entry)?.off === true ? { busy: true } : {}) })}
                                    needs={(entry) => (
                                        <>
                                            {needs(entry.newer)}
                                            {adviceOf(entry)?.words}
                                        </>
                                    )}
                                    onAdd={(entry) => work.add(`catalog:${entry.source}`, adviceOf(entry)?.source ?? entry.source)}
                                    onUpdate={(entry) => work.update(`catalog:${entry.source}`, entry.source, entryTitle(entry), entry)}
                                    onRetry={() => readings.askCatalog(true)}
                                />
                                <AddField state={state("add")} onAdd={(source) => work.add("add", source)} onFile={work.addTheFile} />
                            </div>
                        </section>
                    )}
                    {shownTab === "installed" && (
                        <>
                            {!engine.hidden && <EngineCard engine={engine.read} updated={updated} newer={engineNew} state={state("engine")} table={table} onUpdate={work.updateTheEngine} />}
                            <Systems {...kind} changes={<ChangedPages layers={layers} sceneOpen={sceneOpen} open={item} onChanged={onChanged} />} />
                            <Adventures {...kind} />
                            <Extensions {...kind} />
                            <Themes {...kind} />
                            <Avatars {...kind} />
                            <Languages {...kind} />
                        </>
                    )}
                </div>
            )}
            {asking !== undefined && (
                <AskFirst
                    asking={asking}
                    onClose={() => setAsking(undefined)}
                    onYes={() => {
                        setAsking(undefined);
                        work.confirmed(asking);
                    }}
                />
            )}
        </section>
    );
}

/** On the Installed tab, what asks for the player: the updates npm has, with their count, and a mark when the campaign lists what this computer lacks. */
function TabMarks({ updates, missing }: { updates: number; missing: number; })
{
    const [updatesText, missingText] = [updates > 0 ? marksText(updates, 0)[0] : "", missing > 0 ? marksText(0, missing)[0] : ""];
    return (
        <>
            {updates > 0 && (
                <span class="tab-mark" data-tip={updatesText} aria-hidden="true">
                    <Icon name="update" />
                    {updates}
                </span>
            )}
            {missing > 0 && (
                <span class="tab-mark missing" data-tip={missingText} aria-hidden="true">
                    <Icon name="alert" />
                </span>
            )}
        </>
    );
}

/** The marks of the Installed tab in words, for its tips and its name. */
function marksText(updates: number, missing: number): string[]
{
    return [
        updates === 0 ? "" : updates === 1 ? t("1 update") : t("{count} updates", { count: updates }),
        missing === 0 ? "" : missing === 1 ? t("1 missing on this computer") : t("{count} missing on this computer", { count: missing }),
    ].filter((one) => one !== "");
}

/** Whose a work is, said away from its row: a catalog's package by its title, else as it was asked. */
function workTitle(work: Sending, catalog: Catalog | undefined): string
{
    const entry = catalog?.entries.find((one) => `catalog:${one.source}` === work.at);
    return work.action === "engine" ? engineName : entry === undefined ? work.name.replace(/^npm:/, "") : entryTitle(entry);
}
