// The launcher's page (D-582): the campaigns of this computer on one side, a click or Enter opens one, and apart the adventures being written (D-632); on the
// other the robot, the product and what starts one: a new campaign, a new adventure, or a folder that holds one. Small and centred in its window, as a chooser. A campaign opens in a window of its own, which the
// launcher opens, and this one closes; where the launcher could open none, this window goes to its page, which sizes it. The launcher's own words are the
// browser's language, where the page ships it.
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostWish } from "../api.ts";
import { HostRows, Independent } from "../chat/apps.tsx";
import { anyHostReady } from "../chat/chat.ts";
import { useLookAgain } from "../chat/start.tsx";
import { Confirm } from "../parts/confirm.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { useLoadingGone } from "../shell/loading.ts";
import { Master } from "../shell/master.tsx";
import { productName } from "../shell/product.ts";
import { ThemeCorner } from "../shell/theme-switch.tsx";
import { markedAddress } from "../shell/window.ts";
import { t } from "../text.ts";
import { addCampaign, type CampaignWish, changeHost, createCampaign, forgetCampaign, type LauncherNow, type ListedCampaign, openCampaign, pickFolder, readLauncher, showFolder } from "./api.ts";
import { BookDrawing } from "./book.tsx";
import { campaignGroups, type CampaignKind, folderName, listedAt } from "./campaigns.ts";
import { NewCampaignForm } from "./create.tsx";
import { DieDrawing } from "./die.tsx";
import { LauncherGroup } from "./group.tsx";
import { CampaignList } from "./list.tsx";

/** What the page is doing: a campaign being opened, by its folder, or one being made or added; with the words that say so. */
interface Doing
{
    what: "opening" | "creating" | "adding";
    root?: string;
    words: string;
}

// How long a window that asked to close itself waits before it takes it that the browser keeps it open.
const closeWait = 300;

/** The launcher's page; `asked` is the campaign its address asked to open at once, by its folder. */
export function Launcher({ asked }: { asked?: string | undefined; })
{
    const [launcher, setLauncher] = useState<LauncherNow>();
    // The launcher does not answer: said in place of the list.
    const [away, setAway] = useState<string>();
    // The list, or the form of a new campaign or of a new adventure.
    const [view, setView] = useState<"list" | CampaignKind>("list");
    const [doing, setDoing] = useState<Doing>();
    // What went wrong: with a campaign of the list, by its folder; else with what the page was asked beside it. With the file of the table's log, where
    // a table did not start.
    const [problem, setProblem] = useState<{ root?: string; text: string; log?: string; }>();
    const [removing, setRemoving] = useState<ListedCampaign>();
    // What a screen reader is told, once, as something starts.
    const [told, setTold] = useState("");
    const reads = useRef(0);
    const askedOnce = useRef(asked);
    // Each group's heading, or the button in it that folds it.
    const heading = useRef<HTMLElement>(null);
    const adventuresHeading = useRef<HTMLElement>(null);
    const creates = useRef<HTMLButtonElement>(null);
    const writes = useRef<HTMLButtonElement>(null);
    const viewed = useRef(view);
    // The served page's loading screen stays until the campaigns were read, or the launcher did not answer.
    useLoadingGone(launcher !== undefined || away !== undefined);

    const read = (): void => {
        const reading = ++reads.current;
        void readLauncher().then((now) => {
            if (reading === reads.current) {
                setLauncher(now);
                setAway(undefined);
            }
        }, (error: unknown) => reading === reads.current && setAway(error instanceof Error ? error.message : String(error)));
    };

    useEffect(() => {
        const events = new EventSource("/events");
        events.addEventListener("changed", read);
        // Another window of the launcher is opening in this one's place: one at a time. A browser's tab the page did not open stays, as the browser keeps it.
        events.addEventListener("close", () => window.close());
        events.onopen = read;
        read();

        // The player came back with the browser's Back from a campaign's page: nothing is being opened any more, and the list may have changed.
        const back = (event: PageTransitionEvent): void => {
            if (event.persisted) {
                setDoing(undefined);
                read();
            }
        };

        window.addEventListener("pageshow", back);

        return () => {
            events.close();
            window.removeEventListener("pageshow", back);
        };
    }, []);

    useEffect(() => {
        document.title = productName;
    }, []);

    // Back from the form, the focus goes to what opened it.
    useEffect(() => {
        if (viewed.current !== "list" && view === "list") {
            (viewed.current === "writing" ? writes : creates).current?.focus();
        }

        viewed.current = view;
    }, [view]);

    const start = (next: Doing): void => {
        setProblem(undefined);
        setDoing(next);
        setTold(next.words);
    };

    /**
     * Leaves for a campaign's page: this window closes where the launcher opened that page in a window of its own, and stays, the list read again, where the
     * browser keeps it open; else it goes there, sized as a campaign's unless the window was the campaign's already, as when it is opened again.
     */
    const leave = (opened: { url: string; window?: boolean; }, sized: boolean): void => {
        if (opened.window !== true) {
            // The page leaves: the row waits until it has.
            window.location.assign(sized ? markedAddress(opened.url) : opened.url);
            return;
        }

        window.close();
        window.setTimeout(() => {
            setDoing(undefined);
            setView("list");
            read();
        }, closeWait);
    };

    /** Opens a campaign, then leaves for its page. */
    const open = async (root: string, name: string, sized = true): Promise<void> => {
        start({ what: "opening", root, words: t("Opening {name}: it can take a few seconds…", { name }) });
        const opened = await openCampaign(root);

        if ("url" in opened) {
            leave(opened, sized);
        } else {
            setDoing(undefined);
            setProblem({ root, text: opened.error, ...(opened.log === undefined ? {} : { log: opened.log }) });
        }
    };

    // The campaign the address asked for, once, and only one of the list: a page that lost its table sends its window here to have it opened again. Any
    // other folder is left to the player, who sees the list.
    useEffect(() => {
        const root = askedOnce.current;

        if (root !== undefined && launcher !== undefined) {
            askedOnce.current = undefined;
            const campaign = listedAt(launcher.campaigns, root);

            if (campaign !== undefined) {
                void open(campaign.root, campaign.name, false);
            }
        }
    }, [launcher !== undefined]);

    /** A folder the player chooses in the system's window, titled with `words`; none when they chose none, or it could not be asked, which is said. */
    const pick = async (words: string): Promise<string | undefined> => {
        const picked = await pickFolder(words, launcher?.folder);

        if ("error" in picked) {
            setProblem({ text: picked.error });
        }

        return "folder" in picked ? picked.folder : undefined;
    };

    /** A folder that holds a campaign: chosen, listed, then opened. */
    const openFolder = async (): Promise<void> => {
        start({ what: "adding", words: "" });
        const folder = await pick(t("Open a folder…"));
        const added = folder === undefined ? undefined : await addCampaign(folder);

        if (folder === undefined || added === undefined) {
            setDoing(undefined);
        } else if ("error" in added) {
            setDoing(undefined);
            setProblem({ text: added.error });
        } else {
            setLauncher((before) => (before === undefined ? before : { ...before, campaigns: added.campaigns }));
            const listed = added.campaigns.find((campaign) => campaign.root === folder);
            await open(listed?.root ?? folder, listed?.name ?? folderName(folder));
        }
    };

    const create = async (wish: CampaignWish): Promise<void> => {
        start({ what: "creating", words: t("Creating {name}: it can take a few seconds…", { name: wish.name }) });
        const made = await createCampaign(wish);

        if ("url" in made) {
            leave(made, true);
            return;
        }

        setDoing(undefined);
        setProblem({ ...(made.root === undefined ? {} : { root: made.root }), text: made.error, ...(made.log === undefined ? {} : { log: made.log }) });

        // Made, but its page did not open: it is in the list now, where what went wrong is said under it.
        if (made.root !== undefined) {
            read();
            setView("list");
        }
    };

    const forget = async (campaign: ListedCampaign): Promise<void> => {
        const left = await forgetCampaign(campaign.root);
        setRemoving(undefined);

        if ("error" in left) {
            setProblem({ root: campaign.root, text: left.error });
        } else {
            setProblem(undefined);
            setLauncher((before) => (before === undefined ? before : { ...before, campaigns: left.campaigns }));
            // The row that had the focus is gone with the question: its group's heading takes it, once both have left the page; the other group's where its
            // own went with it.
            const [own, other] = campaign.kind === "writing" ? [adventuresHeading, heading] : [heading, adventuresHeading];
            requestAnimationFrame(() => (own.current ?? other.current)?.focus());
        }
    };

    /** Opens a campaign's folder outside the game: what went wrong said under it. */
    const show = async (campaign: ListedCampaign, app: "files" | "code"): Promise<void> => {
        const shown = await showFolder(campaign.root, app);
        setProblem("error" in shown ? { root: campaign.root, text: shown.error } : undefined);
    };

    /** What the player asks of an AI app: the apps as the launcher says them after, else read again; what went wrong said beside. */
    const wish = async (asked: HostWish): Promise<void> => {
        const answer = await changeHost(asked);

        if ("error" in answer) {
            setProblem({ text: answer.error });
        } else if (answer.hosts === undefined) {
            read();
        } else {
            const hosts = answer.hosts;
            setLauncher((before) => (before === undefined ? before : { ...before, hosts }));
        }
    };

    const hosts = launcher?.hosts ?? [];
    useLookAgain((asked) => void wish(asked));
    // Until an app is ready the master cannot play: the apps come first, in the gold of what the player does next.
    const appsFirst = launcher !== undefined && hosts.length > 0 && !anyHostReady(hosts);
    const campaigns = launcher?.campaigns ?? [];
    const { games, adventures } = campaignGroups(campaigns);
    const listed = (root: string | undefined): boolean => root !== undefined && campaigns.some((campaign) => campaign.root === root);
    // Whether a group holds the row being opened, or the one something went wrong with: a folded group opens to show it.
    const shows = (group: ListedCampaign[]): boolean => group.some((campaign) => campaign.root === problem?.root || (doing?.what === "opening" && campaign.root === doing.root));
    const busy = doing !== undefined;
    // What went wrong with no campaign of the list: said beside what was asked.
    const aside = problem !== undefined && !listed(problem.root) ? problem : undefined;
    // What both groups' rows share: what the page is doing with one, and what they do.
    const rows = {
        standing: {
            opening: doing?.what === "opening" && doing.root !== undefined ? { root: doing.root, words: doing.words } : undefined,
            busy,
            problem: problem?.root === undefined ? undefined : { ...problem, root: problem.root },
        },
        now: new Date(),
        onOpen: (campaign: ListedCampaign) => void open(campaign.root, campaign.name),
        vsCode: launcher?.vsCode === true,
        onShow: (campaign: ListedCampaign, app: "files" | "code") => void show(campaign, app),
        onRemove: setRemoving,
    };
    return (
        <main class="launcher">
            <p class="visually-hidden" role="status">{told}</p>
            <div class="launcher-list">
                {/* The campaigns, the list's first group: said empty only when no adventure is listed either, else left out. */}
                {(games.length > 0 || adventures.length === 0) && (
                    <LauncherGroup
                        id="launcher-campaigns"
                        title={t("Campaigns")}
                        sign={<DieDrawing />}
                        count={games.length > 0 ? games.length : undefined}
                        reveal={shows(games)}
                        focus={heading}
                    >
                        {doing?.what === "opening" && !listed(doing.root) && <p class="launcher-busy">{doing.words}</p>}
                        {away !== undefined && launcher === undefined && <p class="launcher-problem" role="alert">{away}</p>}
                        {launcher !== undefined && campaigns.length === 0 && <p class="launcher-empty">{t("No campaigns yet: create your first one.")}</p>}
                        {games.length > 0 && <CampaignList group="launcher-campaign" campaigns={games} {...rows} />}
                    </LauncherGroup>
                )}
                {/* The adventures being written, a group of their own, which is no game to play (D-632): only when there is one. */}
                {adventures.length > 0 && (
                    <LauncherGroup
                        id="launcher-adventures"
                        title={t("Adventures being written")}
                        sign={<BookDrawing />}
                        count={adventures.length}
                        reveal={shows(adventures)}
                        focus={adventuresHeading}
                    >
                        {games.length === 0 && doing?.what === "opening" && !listed(doing.root) && <p class="launcher-busy">{doing.words}</p>}
                        <CampaignList group="launcher-adventure" campaigns={adventures} {...rows} />
                    </LauncherGroup>
                )}
            </div>
            <section class="launcher-side" aria-labelledby={view === "list" ? "launcher-title" : "launcher-new"}>
                {view !== "list" && launcher !== undefined
                    ? (
                        <NewCampaignForm
                            key={view}
                            launcher={launcher}
                            kind={view}
                            busy={doing?.what === "creating" ? doing.words : undefined}
                            problem={aside?.text}
                            onCreate={(wish) => void create(wish)}
                            onBack={() => {
                                setProblem(undefined);
                                setView("list");
                            }}
                            onPick={pick}
                        />
                    )
                    : (
                        <div class="launcher-home">
                            <div class="launcher-robot">
                                <Master />
                            </div>
                            <h1 id="launcher-title">{productName}</h1>
                            {launcher !== undefined && <p class="launcher-version" dir="ltr">{launcher.version}</p>}
                            {appsFirst && (
                                <section class="launcher-apps" aria-labelledby="launcher-apps-title">
                                    <h2 id="launcher-apps-title">{t("First you need an AI app")}</h2>
                                    <p>{t("The master is an AI that plays in an app on your computer, with your account. RPG Engine works with these:")}</p>
                                    <HostRows hosts={hosts} onWish={(asked) => void wish(asked)} />
                                    <Independent />
                                </section>
                            )}
                            <div class="launcher-actions">
                                <button
                                    ref={creates}
                                    type="button"
                                    class={appsFirst ? "button" : "button gold"}
                                    aria-describedby="launcher-create-is"
                                    aria-disabled={busy || launcher === undefined}
                                    onClick={() => {
                                        if (!busy && launcher !== undefined) {
                                            setProblem(undefined);
                                            setView("game");
                                        }
                                    }}
                                >
                                    {t("New campaign")}
                                </button>
                                <p id="launcher-create-is" class="launcher-hint">{t("You play it, with an AI as your master.")}</p>
                                <button
                                    ref={writes}
                                    type="button"
                                    class="button"
                                    aria-describedby="launcher-write-is"
                                    aria-disabled={busy || launcher === undefined}
                                    onClick={() => {
                                        if (!busy && launcher !== undefined) {
                                            setProblem(undefined);
                                            setView("writing");
                                        }
                                    }}
                                >
                                    {t("Create an adventure")}
                                </button>
                                <p id="launcher-write-is" class="launcher-hint">{t("You write an adventure with an AI, for others to play.")}</p>
                                <button
                                    type="button"
                                    class="button"
                                    aria-describedby="launcher-folder-is"
                                    aria-disabled={busy || launcher === undefined}
                                    aria-busy={doing?.what === "adding"}
                                    onClick={() => !busy && launcher !== undefined && void openFolder()}
                                >
                                    {t("Open a folder…")}
                                </button>
                                <p id="launcher-folder-is" class="launcher-hint">{t("A campaign or an adventure you already have on this computer.")}</p>
                            </div>
                            {aside !== undefined && <p class="launcher-problem" role="alert" dir="auto">{aside.text}</p>}
                            {aside?.log !== undefined && <LogFile file={aside.log} />}
                        </div>
                    )}
            </section>
            <ThemeCorner />
            {removing !== undefined && <RemoveQuestion campaign={removing} onClose={() => setRemoving(undefined)} onRemove={() => void forget(removing)} />}
        </main>
    );
}

/** Asks before a campaign leaves the list: its files stay, and it can be listed again. Cancel has the focus. */
function RemoveQuestion({ campaign, onClose, onRemove }: { campaign: ListedCampaign; onClose(): void; onRemove(): void; })
{
    return (
        <Confirm title={t("Remove {name} from the list?", { name: campaign.name })} onClose={onClose}>
            <p>{t("Its files stay where they are: you can add it again with Open a folder.")}</p>
            <p class="confirm-note launcher-where">
                <bdi dir="ltr">{campaign.root}</bdi>
            </p>
            <div class="confirm-buttons">
                <button type="button" class="button" onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{t("Cancel")}</button>
                <button type="button" class="button" onClick={onRemove}>{t("Remove from the list")}</button>
            </div>
        </Confirm>
    );
}
