// The game master's avatar the page shows (D-662): the engine's robot, or one installed on this computer, chosen by the player for each campaign as the theme is,
// the same on every device (D-605); until they choose, the one the campaign's system names where it is installed, else the robot. The co-author of a campaign
// for writing is always the robot (D-627). What the server last gave of the one shown is kept in this browser, so that a page read again shows it at once.
import { useEffect, useState } from "preact/hooks";
import type { ShownAvatar, ShownAvatars } from "../data.ts";
import { writing } from "../kind.ts";
import { type Choice, prefCampaign, readChoice } from "./prefs.ts";

/** The id of the engine's own avatar, the robot, always first among the avatars and the value of the choice that shows it. */
export const robotAvatarId = "robot";

/** The value of the choice that shows an avatar, by its id: robot, or avatar:<id> for one installed. */
export function avatarValue(id: string): string
{
    return id === robotAvatarId ? robotAvatarId : `avatar:${id}`;
}

/**
 * Which avatar the page shows, by campaign: the robot, or one installed while it is installed and passes its checks. Until the player chooses, and for a choice
 * no longer offered, the system's default where it is installed, else the robot.
 */
export function campaignAvatarPref(campaign: string): Choice
{
    const installed = avatars.avatars.filter((one) => one.id !== robotAvatarId).map((one) => avatarValue(one.id));
    const named = avatars.default === undefined ? undefined : avatarValue(avatars.default);
    return {
        key: `rpg-engine.campaign-avatar.${campaign}`,
        initial: named !== undefined && installed.includes(named) ? named : robotAvatarId,
        values: [robotAvatarId, ...installed],
    };
}

/** The avatars as last read: the campaign, its system's default and every avatar offered, the robot first. */
export function avatarsRead(): ShownAvatars
{
    return avatars;
}

/** The avatar the page shows now: the co-author's robot, else the one the player keeps for this campaign; undefined until the server said what there is. */
export function chosenAvatar(): ShownAvatar | undefined
{
    const owner = avatars.campaign ?? prefCampaign();

    if (writing() || owner === undefined) {
        return robotOf(avatars);
    }

    const value = readChoice(campaignAvatarPref(owner));
    return avatars.avatars.find((one) => avatarValue(one.id) === value);
}

/** The engine's robot as the server gave it; undefined until it did. */
export function robotAvatar(): ShownAvatar | undefined
{
    return robotOf(avatars);
}

/** Takes the avatars as read: what shows the master's avatar draws it again where it changed. */
export function takeAvatars(read: ShownAvatars): void
{
    if (JSON.stringify(read) === JSON.stringify(avatars)) {
        return;
    }

    avatars = read;
    announce();
}

/** At the page's start, the avatar this browser last showed for this campaign, until the server answers; nothing kept, nothing shown meanwhile. */
export function restoreAvatar(): void
{
    try {
        const kept = JSON.parse(localStorage.getItem(shownKey) ?? "null") as { campaign?: string; default?: string; avatar?: ShownAvatar; } | null;
        const current = prefCampaign();

        if (kept?.avatar === undefined || typeof kept.avatar !== "object" || (current !== undefined && kept.campaign !== current)) {
            return;
        }

        avatars = { ...(kept.campaign === undefined ? {} : { campaign: kept.campaign }), ...(kept.default === undefined ? {} : { default: kept.default }), avatars: [kept.avatar] };
        announce();
    } catch {
        // Nothing kept that reads: the avatar shows once the server answers.
    }
}

/** The avatars as last read, and the page drawn again when they or the player's choice change. */
export function useAvatars(): ShownAvatars
{
    const [, setChanges] = useState(0);

    useEffect(() => {
        const follow = (): void => setChanges((changes) => changes + 1);
        window.addEventListener(avatarsChanged, follow);
        window.addEventListener(prefChanged, follow);

        return () => {
            window.removeEventListener(avatarsChanged, follow);
            window.removeEventListener(prefChanged, follow);
        };
    }, []);

    return avatars;
}

/** The avatar the page shows now, drawn again when it changes; kept in this browser whenever it is another, for the next reading. */
export function useChosenAvatar(): ShownAvatar | undefined
{
    useAvatars();
    const shown = chosenAvatar();

    useEffect(() => {
        if (shown !== undefined && shown !== keptAvatar) {
            keepShown();
        }
    }, [shown]);

    return shown;
}

let avatars: ShownAvatars = { avatars: [] };
// The avatar last kept for the next reading, which is kept again only when another shows.
let keptAvatar: ShownAvatar | undefined;

// The events that tell the page the avatars changed, and that a preference did (shell/prefs.ts).
const avatarsChanged = "rpg-engine:avatars";
const prefChanged = "rpg-engine:pref";
// Where this browser keeps the avatar last shown, for the next reading of the page: this screen's own, never shared.
const shownKey = "rpg-engine.avatar-shown";

function robotOf(read: ShownAvatars): ShownAvatar | undefined
{
    return read.avatars.find((one) => one.id === robotAvatarId);
}

function announce(): void
{
    if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(avatarsChanged));
    }
}

/** Keeps the avatar shown, alone, for the next reading: a browser that keeps nothing, or has no room for it, waits for the server. */
function keepShown(): void
{
    const shown = chosenAvatar();
    keptAvatar = shown;

    try {
        localStorage.setItem(shownKey, JSON.stringify({ ...(avatars.campaign === undefined ? {} : { campaign: avatars.campaign }), ...(avatars.default === undefined ? {} : { default: avatars.default }), avatar: shown }));
    } catch {
        // No room, or no storage.
    }
}
