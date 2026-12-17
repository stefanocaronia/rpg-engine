// The campaigns of this computer, as cards: each one a button the card's size that opens it, its d20 in its colours with its player character's portrait
// (an adventure being written its book, on a ground of the book's violet),
// its name in the serif, with whom it is played, its game system as a chip and when it was last opened, then where it is; the one whose table answers says
// so; the one being opened under a veil with the master's die turning. One whose folder is gone, or that does not read, is greyed, says why and can only be taken off the list.
import { MasterDie } from "../chat/die/die.tsx";
import { Icon } from "../parts/icons.tsx";
import { LogFile } from "../parts/log-file.tsx";
import { campaignWhy } from "../parts/refusals.ts";
import { pageLocale, t } from "../text.ts";
import type { ListedCampaign } from "./api.ts";
import { AdventureBook } from "./book.tsx";
import { campaignState, openedLabel, opens } from "./campaigns.ts";
import { CampaignDie } from "./die.tsx";

/** What the list is doing with a campaign, and what went wrong with one, each by its folder; with the file of the table's log, where a table did not start. */
export interface ListStanding
{
    /** The folder of the campaign being opened. */
    opening?: string | undefined;
    /** Something is on its way: nothing else starts meanwhile. */
    busy: boolean;
    problem?: { root: string; text: string; log?: string; } | undefined;
}

export function CampaignList({ group, campaigns, standing, now, vsCode, onOpen, onShow, onRemove }: {
    /** What starts the ids of its rows' parts, one for each list of the page. */
    group: string;
    campaigns: ListedCampaign[];
    standing: ListStanding;
    now: Date;
    /** Whether VS Code is on this computer, to open a folder in. */
    vsCode: boolean;
    onOpen(campaign: ListedCampaign): void;
    onShow(campaign: ListedCampaign, app: "files" | "code"): void;
    onRemove(campaign: ListedCampaign): void;
})
{
    // The arrows move along the rows that open, Home and End to the ends; Tab reaches each row too, and what takes it off the list.
    const move = (event: KeyboardEvent): void => {
        const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        const rows = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button.launcher-row")];
        const at = rows.indexOf(event.target as HTMLElement);

        if (at < 0 || (step === 0 && event.key !== "Home" && event.key !== "End")) {
            return;
        }

        event.preventDefault();
        rows[event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + step))]?.focus();
    };

    return (
        <ul class="launcher-rows" onKeyDown={move}>
            {campaigns.map((campaign, index) => (
                <CampaignRow
                    key={campaign.root}
                    id={`${group}-${index}`}
                    campaign={campaign}
                    opened={openedLabel(campaign.opened, now, pageLocale())}
                    opening={standing.opening === campaign.root}
                    busy={standing.busy}
                    problem={standing.problem?.root === campaign.root ? standing.problem : undefined}
                    vsCode={vsCode}
                    onOpen={() => onOpen(campaign)}
                    onShow={(app) => onShow(campaign, app)}
                    onRemove={() => onRemove(campaign)}
                />
            ))}
        </ul>
    );
}

function CampaignRow({ id, campaign, opened, opening, busy, problem, vsCode, onOpen, onShow, onRemove }: {
    id: string;
    campaign: ListedCampaign;
    opened: string | undefined;
    opening: boolean;
    busy: boolean;
    problem: { text: string; log?: string; } | undefined;
    vsCode: boolean;
    onOpen(): void;
    onShow(app: "files" | "code"): void;
    onRemove(): void;
})
{
    const state = campaignState(campaign);
    const remove = t("Remove {name} from the list…", { name: campaign.name });
    const folder = t("Open {name}'s folder", { name: campaign.name });
    const code = t("Open {name} in VS Code", { name: campaign.name });
    const character = campaign.character;
    const writing = campaign.kind === "writing";
    const words = (
        <>
            {writing ? <AdventureBook /> : <CampaignDie campaign={campaign} />}
            <span class="launcher-name">
                <bdi id={`${id}-name`}>{campaign.name}</bdi>
                {state === "open" && (
                    <span id={`${id}-open`} class="launcher-open">
                        <span class="launcher-dot" aria-hidden="true" />
                        {t("Open now")}
                    </span>
                )}
            </span>
            {character !== undefined && opens(campaign) && <span id={`${id}-with`} class="launcher-with">{t("Playing {name}", { name: character.name })}</span>}
            <span id={`${id}-meta`} class="launcher-meta">
                {state === "missing" && <Icon name="alert" />}
                {state === "unreadable" && <Icon name="alert" />}
                {state === "missing"
                    ? t("Folder not found")
                    : state === "unreadable"
                    ? t("Cannot be read: {why}", { why: campaignWhy(campaign.problemCode, campaign.problemValues) ?? campaign.problem ?? "" })
                    : (
                        <>
                            {campaign.system !== undefined && campaign.system !== "" && <bdi class="launcher-chip">{campaign.system}</bdi>}
                            {opened !== undefined && <span class="launcher-opened">{opened}</span>}
                        </>
                    )}
            </span>
            <span id={`${id}-where`} class="launcher-where">
                <bdi dir="ltr">{campaign.root}</bdi>
            </span>
        </>
    );
    return (
        <li class={`launcher-item launcher-card state-${state}${writing ? " writing" : ""}`}>
            {opens(campaign)
                ? (
                    <button
                        type="button"
                        class="launcher-row"
                        aria-labelledby={state === "open" ? `${id}-name ${id}-open` : `${id}-name`}
                        aria-describedby={`${character === undefined ? "" : `${id}-with `}${id}-meta ${id}-where`}
                        aria-busy={opening}
                        aria-disabled={busy}
                        onClick={() => !busy && onOpen()}
                    >
                        {words}
                        {opening && (
                            <span class="launcher-opening">
                                <MasterDie motion="think" />
                            </span>
                        )}
                    </button>
                )
                : <div class="launcher-row unusable">{words}</div>}
            <span class="launcher-tools">
                <button type="button" class="icon-button tip-left" aria-label={remove} data-tip={remove} aria-disabled={busy} onClick={() => !busy && onRemove()}>
                    <Icon name="close" />
                </button>
                {/* Its files, to see or edit outside the game: only where its folder is there. */}
                {state !== "missing" && (
                    <button type="button" class="icon-button tip-left" aria-label={folder} data-tip={folder} onClick={() => onShow("files")}>
                        <Icon name="folder" />
                    </button>
                )}
                {state !== "missing" && vsCode && (
                    <button type="button" class="icon-button tip-left" aria-label={code} data-tip={code} onClick={() => onShow("code")}>
                        <Icon name="code" />
                    </button>
                )}
            </span>
            {problem !== undefined && <p class="launcher-problem" role="alert" dir="auto">{problem.text}</p>}
            {problem?.log !== undefined && <LogFile file={problem.log} />}
        </li>
    );
}
