// The launcher's page (D-582): the campaigns of this computer on one side, a click or Enter opens one, and apart the adventures being written (D-632); on the
// other the robot, the product and what brings one: a new campaign, whose first question is whether an adventure is there already (T-735), one the
// player has in a folder, or an adventure to write. Small and centred in its window, as a chooser. A campaign opens in a window of its own, which the
// launcher opens, and this one closes; where the launcher could open none, this window goes to its page, which sizes it. The launcher's own words are the
// browser's language, where the page ships it.
import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { HostWish } from "../api.ts";
import { HostRows, Independent } from "../chat/apps.tsx";
import { anyHostUsable } from "../chat/choice.ts";
import { useLookAgain } from "../chat/start.tsx";
import { Confirm } from "../parts/confirm.tsx";
import { Icon, type IconName } from "../parts/icons.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { useDrawnTitle, useLoadingGone } from "../shell/loading.ts";
import { Master } from "../shell/master.tsx";
import { productName } from "../shell/product.ts";
import { ThemeCorner } from "../shell/theme-switch.tsx";
import { t } from "../text.ts";
import { ChooseAdventure, type Looking } from "./adventure.tsx";
import type { LauncherNow, ListedCampaign } from "./api.ts";
import { AskStory } from "./ask.tsx";
import { BookDrawing } from "./book.tsx";
import { campaignGroups, type CampaignKind } from "./campaigns.ts";
import { NewCampaignForm } from "./create.tsx";
import { DieDrawing } from "./die.tsx";
import { LauncherGroup } from "./group.tsx";
import { CampaignList } from "./list.tsx";
import { useLauncherWork, type View } from "./work.ts";

/** The launcher's page; `asked` is the campaign its address asked to open at once, by its folder. */
export function Launcher({ asked, held = false }: { asked?: string | undefined; held?: boolean; })
{
    const work = useLauncherWork(asked);
    const { launcher, away, view, from, doing, problem } = work;
    const [looking, setLooking] = useState<Looking>({ query: "", all: false });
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
            opener[viewed.current === "writing" ? "writing" : "game"].current?.focus();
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
        onShow: (campaign: ListedCampaign, app: "files" | "code") => void work.openOutside(campaign, app),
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
                {launcher !== undefined && view === "ask"
                    ? (
                        <AskStory
                            back={from === "game" ? "new" : from === "choose" ? "written" : undefined}
                            onNew={() => work.show("game")}
                            onWritten={() => {
                                setLooking({ query: "", all: false });
                                work.show("choose");
                            }}
                            onBack={() => work.show("list")}
                        />
                    )
                    : launcher !== undefined && view === "choose"
                    ? (
                        <ChooseAdventure
                            offered={work.offered}
                            looking={looking}
                            busy={doing?.what === "reading" ? doing.words : undefined}
                            reading={doing?.link}
                            problem={aside?.text}
                            onLooking={setLooking}
                            onLook={(fresh) => void work.look(fresh)}
                            onGive={(given) => {
                                setLooking({ ...looking, last: typeof given === "string" ? given : undefined });
                                void work.give(given);
                            }}
                            onBack={() => work.show("ask")}
                        />
                    )
                    : launcher !== undefined && (view === "game" || view === "writing")
                    ? (
                        <NewCampaignForm
                            key={`${view} ${work.adventure?.id ?? ""}`}
                            launcher={launcher}
                            kind={view}
                            adventure={work.adventure}
                            extensions={work.extensions}
                            suggested={work.suggested}
                            stopping={work.stopping}
                            stopped={work.stopped}
                            onSuggested={() => work.adventure !== undefined && work.lookSuggested(work.adventure)}
                            onStop={work.stop}
                            onExtensions={() => void work.lookExtensions()}
                            busy={doing?.what === "creating" ? doing.words : undefined}
                            problem={aside?.text}
                            onCreate={(wish) => void work.create(wish)}
                            onBack={() => work.show(view === "writing" ? "list" : work.adventure === undefined ? "ask" : "choose")}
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
                            onView={work.show}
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
function LauncherHome({ launcher, appsFirst, busy, adding, problem, opener, onView, onFolder, onWish }: {
    launcher: LauncherNow | undefined;
    appsFirst: boolean;
    /** Something is being opened, made or added: the buttons wait; `adding`, the folder chosen now. */
    busy: boolean;
    adding: boolean;
    problem: { text: string; log?: string; } | undefined;
    /** The buttons of a new campaign and of a new adventure, which take the focus back from what they opened. */
    opener: Record<CampaignKind, RefObject<HTMLButtonElement | null>>;
    onView(view: View): void;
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
                <Action
                    id="launcher-create"
                    button={opener.game}
                    gold={!appsFirst}
                    waits={waits}
                    about={t("You start a new game, with an AI as your master: a story to make up together, or an adventure someone wrote.")}
                    onPress={() => onView("ask")}
                >
                    {t("New campaign")}
                </Action>
                <Action
                    id="launcher-add"
                    icon="plus"
                    waits={waits}
                    busy={adding}
                    about={t("You have it already, in a folder of this computer: choose the folder, and the campaign joins this list and opens. So does an adventure you are writing. Nothing new is created.")}
                    onPress={onFolder}
                >
                    {t("Add an existing campaign…")}
                </Action>
                <Action
                    id="launcher-write"
                    button={opener.writing}
                    icon="wand"
                    waits={waits}
                    about={t("You write it, with an AI as your co-author: places, people and secrets, for you or others to play later. Nothing is played here.")}
                    onPress={() => onView("writing")}
                >
                    {t("Create an adventure")}
                </Action>
            </div>
            {problem !== undefined && <p class="launcher-problem" role="alert" dir="auto">{problem.text}</p>}
            {problem?.log !== undefined && <LogFile file={problem.log} />}
        </div>
    );
}

/** One of the launcher's three ways: its name enough by itself, what it does in its tooltip, beside the buttons, and told to a screen reader after the name. */
function Action({ id, button, icon, gold = false, waits, busy, about, onPress, children }: {
    id: string;
    button?: RefObject<HTMLButtonElement | null>;
    icon?: IconName;
    gold?: boolean;
    waits: boolean;
    busy?: boolean;
    about: string;
    onPress(): void;
    children: ComponentChildren;
})
{
    return (
        <>
            <button
                ref={button}
                type="button"
                class={gold ? "button gold tip-left" : "button tip-left"}
                data-tip={about}
                aria-describedby={`${id}-is`}
                aria-disabled={waits}
                aria-busy={busy}
                onClick={() => !waits && onPress()}
            >
                {icon !== undefined && <Icon name={icon} />}
                {children}
            </button>
            {/* Out of the page's flow: heard once, with its button. */}
            <span id={`${id}-is`} hidden>{about}</span>
        </>
    );
}

/** Asks before a campaign leaves the list: its files stay, and it can be listed again. Cancel has the focus. */
function RemoveQuestion({ campaign, onClose, onRemove }: { campaign: ListedCampaign; onClose(): void; onRemove(): void; })
{
    return (
        <Confirm title={t("Remove {name} from the list?", { name: campaign.name })} onClose={onClose}>
            <p>{t("Its files stay where they are: you can add it again with Add an existing campaign.")}</p>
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
