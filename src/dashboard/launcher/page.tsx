// The launcher's page (D-582): the campaigns of this computer on one side, a click or Enter opens one, and apart the adventures being written (D-632); on the
// other the robot, the product and what starts one: a new campaign, a new adventure, or a folder that holds one. Small and centred in its window, as a chooser. A campaign opens in a window of its own, which the
// launcher opens, and this one closes; where the launcher could open none, this window goes to its page, which sizes it. The launcher's own words are the
// browser's language, where the page ships it.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostWish } from "../api.ts";
import { HostRows, Independent } from "../chat/apps.tsx";
import { anyHostUsable } from "../chat/choice.ts";
import { useLookAgain } from "../chat/start.tsx";
import { Confirm } from "../parts/confirm.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { useDrawnTitle, useLoadingGone } from "../shell/loading.ts";
import { Master } from "../shell/master.tsx";
import { productName } from "../shell/product.ts";
import { ThemeCorner } from "../shell/theme-switch.tsx";
import { t } from "../text.ts";
import type { LauncherNow, ListedCampaign } from "./api.ts";
import { BookDrawing } from "./book.tsx";
import { campaignGroups, type CampaignKind } from "./campaigns.ts";
import { NewCampaignForm } from "./create.tsx";
import { DieDrawing } from "./die.tsx";
import { LauncherGroup } from "./group.tsx";
import { CampaignList } from "./list.tsx";
import { useLauncherWork } from "./work.ts";

/** The launcher's page; `asked` is the campaign its address asked to open at once, by its folder. */
export function Launcher({ asked, held = false }: { asked?: string | undefined; held?: boolean; })
{
    const work = useLauncherWork(asked);
    const { launcher, away, view, setView, doing, problem, setProblem } = work;
    const [removing, setRemoving] = useState<ListedCampaign>();
    // Each group's heading, or the button in it that folds it.
    const heading = useRef<HTMLElement>(null);
    const adventuresHeading = useRef<HTMLElement>(null);
    const opener = { game: useRef<HTMLButtonElement>(null), writing: useRef<HTMLButtonElement>(null) };
    const viewed = useRef(view);
    // The served page's loading screen stays until the campaigns were read, or the launcher did not answer.
    const shown = launcher !== undefined || away !== undefined;
    useLoadingGone(shown);
    useDrawnTitle(held && shown, productName);

    // Back from the form, the focus goes to what opened it.
    useEffect(() => {
        if (viewed.current !== "list" && view === "list") {
            opener[viewed.current].current?.focus();
        }

        viewed.current = view;
    }, [view]);

    const forget = async (campaign: ListedCampaign): Promise<void> => {
        const gone = await work.forget(campaign);
        setRemoving(undefined);

        if (gone) {
            // The row that had the focus is gone with the question: its group's heading takes it, once both have left the page; the other group's where its
            // own went with it.
            const [own, other] = campaign.kind === "writing" ? [adventuresHeading, heading] : [heading, adventuresHeading];
            requestAnimationFrame(() => (own.current ?? other.current)?.focus());
        }
    };

    const hosts = launcher?.hosts ?? [];
    useLookAgain((asked) => void work.wish(asked));
    // Until an app is there the master cannot play: the apps come first, in the gold of what the player does next.
    const appsFirst = launcher !== undefined && hosts.length > 0 && !anyHostUsable(hosts);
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
            opening: doing?.what === "opening" ? doing.root : undefined,
            busy,
            problem: problem?.root === undefined ? undefined : { ...problem, root: problem.root },
        },
        now: new Date(),
        onOpen: (campaign: ListedCampaign) => void work.open(campaign.root, campaign.name),
        vsCode: launcher?.vsCode === true,
        onShow: (campaign: ListedCampaign, app: "files" | "code") => void work.show(campaign, app),
        onRemove: setRemoving,
    };
    return (
        <main class="launcher">
            <p class="visually-hidden" role="status">{work.told}</p>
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
                            onCreate={(wish) => void work.create(wish)}
                            onBack={() => {
                                setProblem(undefined);
                                setView("list");
                            }}
                            onPick={work.pick}
                        />
                    )
                    : (
                        <LauncherHome
                            launcher={launcher}
                            appsFirst={appsFirst}
                            busy={busy}
                            adding={doing?.what === "adding"}
                            problem={aside}
                            opener={opener}
                            onNew={(kind) => {
                                setProblem(undefined);
                                setView(kind);
                            }}
                            onFolder={() => void work.openFolder()}
                            onWish={(asked) => void work.wish(asked)}
                        />
                    )}
            </section>
            <ThemeCorner />
            {removing !== undefined && <RemoveQuestion campaign={removing} onClose={() => setRemoving(undefined)} onRemove={() => void forget(removing)} />}
        </main>
    );
}

/** The launcher itself, while no form is open: the robot, the product, the AI apps first where none is ready, and what starts a campaign. */
function LauncherHome({ launcher, appsFirst, busy, adding, problem, opener, onNew, onFolder, onWish }: {
    launcher: LauncherNow | undefined;
    appsFirst: boolean;
    /** Something is being opened, made or added: the buttons wait; `adding`, the folder chosen now. */
    busy: boolean;
    adding: boolean;
    problem: { text: string; log?: string; } | undefined;
    /** The buttons of the two forms, which take the focus back from them. */
    opener: Record<CampaignKind, RefObject<HTMLButtonElement | null>>;
    onNew(kind: CampaignKind): void;
    onFolder(): void;
    onWish(asked: HostWish): void;
})
{
    const waits = busy || launcher === undefined;
    return (
        <div class="launcher-home">
            <div class="launcher-robot">
                <Master own />
            </div>
            <h1 id="launcher-title">{productName}</h1>
            {launcher !== undefined && <p class="launcher-version" dir="ltr">{launcher.version}</p>}
            {launcher !== undefined && appsFirst && (
                <section class="launcher-apps" aria-labelledby="launcher-apps-title">
                    <h2 id="launcher-apps-title">{t("First you need an AI app")}</h2>
                    <p>{t("The master is an AI that plays in an app on your computer, with your account. RPG Engine works with these:")}</p>
                    <HostRows hosts={launcher.hosts} onWish={onWish} />
                    <Independent />
                </section>
            )}
            <div class="launcher-actions">
                <button ref={opener.game} type="button" class={appsFirst ? "button" : "button gold"} aria-describedby="launcher-create-is" aria-disabled={waits} onClick={() => !waits && onNew("game")}>
                    {t("New campaign")}
                </button>
                <p id="launcher-create-is" class="launcher-hint">{t("You play it, with an AI as your master.")}</p>
                <button ref={opener.writing} type="button" class="button" aria-describedby="launcher-write-is" aria-disabled={waits} onClick={() => !waits && onNew("writing")}>
                    {t("Create an adventure")}
                </button>
                <p id="launcher-write-is" class="launcher-hint">{t("You write an adventure with an AI, for others to play.")}</p>
                <button type="button" class="button" aria-describedby="launcher-folder-is" aria-disabled={waits} aria-busy={adding} onClick={() => !waits && onFolder()}>
                    {t("Open a folder…")}
                </button>
                <p id="launcher-folder-is" class="launcher-hint">{t("A campaign or an adventure you already have on this computer.")}</p>
            </div>
            {problem !== undefined && <p class="launcher-problem" role="alert" dir="auto">{problem.text}</p>}
            {problem?.log !== undefined && <LogFile file={problem.log} />}
        </div>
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
