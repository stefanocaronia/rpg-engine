// RPG Engine itself on the Packages page: its card, how a new chat takes the version installed, and what a package's latest needs of it; and the page's
// notice of a newer one (T-219).
import { useEffect, useRef } from "preact/hooks";
import { type Section, sectionAddress } from "../address.ts";
import type { EngineView } from "../api.ts";
import { writing } from "../kind.ts";
import { CardHead } from "../parts/card.tsx";
import { Icon, iconPath } from "../parts/icons.tsx";
import type { Notice } from "../shell/notices.tsx";
import { useKeptText } from "../shell/prefs.ts";
import { t } from "../text.ts";
import { PackageRow, type RowState, SaidNote, UpdateButton, UpdateOffer, VersionMeta, WorkNote } from "./rows.tsx";

/** RPG Engine installed from the page, and how the chat comes to use it; `now` when it was installed since this page was drawn. */
export interface EngineUpdated
{
    from: string;
    to: string;
    restart: "chat" | "app";
    now?: boolean;
}

// The engine's own name, never translated.
export const engineName = "RPG Engine";
// Where the engine installed from this page is kept while the chat goes on with the one before it: in this tab, through a reload.
const updatedKey = "rpg-engine-updated";
// The newer version whose notice the player hid, on every device (D-605): the next one is said again.
const hiddenKey = "rpg-engine-newer-hidden";

/**
 * The page's notice of a newer RPG Engine on npm (T-219), as the server knows it today, read once as the page opens (`usePackageUpdates`); with the way to
 * the Packages page, where its card updates it, and a cross that hides it until a newer one. None on that page, for a development link, or once installed.
 */
export function useEngineNotice(section: Section, engine: EngineView | undefined): Notice[]
{
    const [hidden, setHidden] = useKeptText(hiddenKey);
    const newer = engine?.update === true && engine.install !== "link" ? engine.latest : undefined;

    if (newer === undefined || newer === hidden || newer === keptUpdate()?.to || section === "packages") {
        return [];
    }

    const hide = (): void => setHidden(newer);

    return [{
        kind: "info",
        key: "engine-newer",
        text: t("RPG Engine {version} is out.", { version: newer }),
        link: { href: sectionAddress("packages"), text: t("Update it in Packages") },
        hide: { label: t("Hide until the next version"), onHide: hide },
    }];
}

/** The engine installed from this page in this tab, if any. */
export function keptUpdate(): EngineUpdated | undefined
{
    try {
        const kept = JSON.parse(sessionStorage.getItem(updatedKey) ?? "null") as EngineUpdated | null;
        return kept !== null && typeof kept.to === "string" && typeof kept.from === "string" ? { from: kept.from, to: kept.to, restart: kept.restart === "app" ? "app" : "chat" } : undefined;
    } catch {
        return undefined;
    }
}

export function keepUpdate(updated: EngineUpdated | undefined): void
{
    try {
        if (updated === undefined) {
            sessionStorage.removeItem(updatedKey);
        } else {
            sessionStorage.setItem(updatedKey, JSON.stringify(updated));
        }
    } catch {
        // A browser that keeps nothing says it until the page is drawn again.
    }
}

// Asked from outside the Packages page, as the game's stop screen: the focus goes to the engine's card once the page shows it.
let engineWished = false;

/** Asks the Packages page, about to open, for the focus on the engine's card. */
export function wishEngine(): void
{
    engineWished = true;
}

/** Whether the focus on the engine's card was asked from outside: once. */
export function takeEngineWish(): boolean
{
    const wished = engineWished;
    engineWished = false;
    return wished;
}

/** The focus to the engine's card: its Update, else its title. */
export function focusEngine(): void
{
    const target = document.getElementById("engine-update") ?? document.getElementById("packages-engine");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
}

/**
 * RPG Engine itself (D-515 (3)), first among the installed: its version and npm's newer one, with Update when npm installed it globally; installed another way,
 * why the page does not update it; once updated, how the campaign opened again (`table`), or a new chat, brings it, as the chat and this page go on with this one.
 */
export function EngineCard({ engine, updated, newer, state, table, onUpdate }: {
    engine: EngineView | undefined;
    updated: EngineUpdated | undefined;
    newer: string | undefined;
    state: RowState;
    table: boolean;
    onUpdate(): void;
})
{
    const folder = engine?.folder ?? "";
    const why = engine === undefined
        ? t("Checking for a newer version…")
        : engine.install === "link"
        ? t("A development copy, linked with npm link from {folder}: to update it, run git pull and then npm run build in that folder.", { folder })
        : engine.install === "other"
        ? t("This copy runs from the folder {folder}, not from npm, so this page cannot update it. If it is a copy of the code, run git pull and then npm run build in that folder.", { folder })
        : engine.failed !== undefined
        ? t("Cannot check for a newer version now: check your internet connection and try again later.")
        : undefined;
    // A newer one this page does not install is still said, in words, without Update.
    const shownNewer = newer === undefined && updated === undefined && engine?.update === true ? engine.latest : undefined;
    return (
        <section class="card" aria-labelledby="packages-engine">
            <CardHead icon={iconPath("engine")} title={<h3 id="packages-engine" tabIndex={-1}>{t("Engine")}</h3>} />
            <div class="card-body package-body">
                <ul class="package-list">
                    <PackageRow
                        tile="engine"
                        name={engineName}
                        about={writing()
                            ? t("The program you write the adventure with: it keeps its pages and the accounts for the co-author.")
                            : t("The program you play with: it remembers the world, rolls the dice and keeps the accounts for the master.")}
                        meta={engine !== undefined && <VersionMeta version={engine.version} />}
                        needs={why === undefined ? undefined : <span class="package-needs">{why}</span>}
                        actions={newer !== undefined
                            ? <UpdateButton id="engine-update" name={engineName} version={newer} busy={state.busy} onClick={onUpdate} />
                            : shownNewer !== undefined
                            ? <UpdateOffer version={shownNewer} />
                            : engine?.update === false && engine.install === "global" && updated === undefined && (
                                <span class="package-here">
                                    <Icon name="check" />
                                    {t("Up to date")}
                                </span>
                            )}
                    >
                        <WorkNote work={state.work} />
                        <SaidNote said={state.said} />
                        {updated !== undefined && <RestartNote updated={updated} table={table} />}
                    </PackageRow>
                </ul>
            </div>
        </section>
    );
}

/**
 * What a package's latest needs of the engine (D-515 (2)), under its meta: which version of it, and the way to the engine's card, to update it first; the
 * version offered meanwhile is the newest this engine reads.
 */
export function NeedsEngine({ newer, canUpdate, onGo }: { newer: { version: string; engine?: string; }; canUpdate: boolean; onGo(): void; })
{
    const { version, engine } = newer;
    return (
        <span class="package-needs">
            <span>
                {engine === undefined ? t("Version {version} needs a newer RPG Engine.", { version }) : t("Version {version} needs RPG Engine {engine}.", { version, engine })}
            </span>
            <button type="button" class="package-see" onClick={onGo}>
                {canUpdate ? t("Update RPG Engine first") : t("See RPG Engine")}
                <Icon name="fold" />
            </button>
        </span>
    );
}

/**
 * The engine installed, and how the master comes to use it, in the player's words. At the dashboard's chat (`table`) this page and its chat go on with the
 * one their game started with, until the window closes and the game ends: the campaign opened again from RPG Engine takes the new one (D-658). A chat opened
 * by hand, for development, goes on with the one it started with; a new chat, or the app opened again, takes the new one, and this page is read again after
 * it, never by itself, as the running game would serve it the new one's files.
 */
function RestartNote({ updated, table }: { updated: EngineUpdated; table: boolean; })
{
    const note = useRef<HTMLDivElement>(null);

    // Just updated, the focus Update had comes here; kept from before a reload, it stays where the page puts it.
    useEffect(() => {
        if (updated.now) {
            note.current?.focus({ preventScroll: true });
            note.current?.scrollIntoView({ block: "nearest" });
        }
    }, []);

    const steps = table
        ? [
            t("Close the dashboard's window."),
            writing() ? t("After a few seconds, open RPG Engine from its icon and click the adventure.") : t("After a few seconds, open RPG Engine from its icon and click the campaign."),
        ]
        : updated.restart === "app"
        ? [
            t("Quit the app you play in completely, not just its window, then open it again."),
            writing() ? t("Start a new chat in the adventure, as you always do.") : t("Start a new chat in the campaign, as you always do."),
            t("Reload this page."),
        ]
        : [t("Close this chat."), writing() ? t("Start a new chat in the adventure, as you always do.") : t("Start a new chat in the campaign, as you always do."), t("Reload this page.")];
    return (
        <div ref={note} class="package-said package-restart" role="status" tabIndex={-1}>
            <p>{`✓ ${t("RPG Engine {version} is installed.", { version: updated.to })}`}</p>
            <p>
                {table
                    ? t("This page and its chat go on with {version}. To play with {next}:", { version: updated.from, next: updated.to })
                    : t("The master goes on with {version} in this chat. To play with {next}:", { version: updated.from, next: updated.to })}
            </p>
            <ol>
                {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
        </div>
    );
}
