// What a change of the Packages page came to, in the player's words: what went wrong, what was added or done, what uninstalling does.
import type { EngineOutcome, PackageAction, PackageKind, PackageOutcome, PackageWork } from "../api.ts";
import { writing } from "../kind.ts";
import { defaultThemeName } from "../shell/product.ts";
import { t } from "../text.ts";
import type { Said } from "./rows.tsx";

/** What went wrong, in the page's words, with the engine's under them: the no, a computer with no window for the yes, the work of another package. */
export function failure(at: string, action: PackageWork["action"], name: string, outcome: Extract<PackageOutcome, { done: false; }>): Said
{
    if (outcome.code === "declined") {
        return { at, problem: true, text: t("You said no: nothing changed.") };
    }

    if (outcome.code === "no-window") {
        const command = action === "library" ? `rpg config library --add "${name}"` : `rpg package install ${/\s/.test(name) ? `"${name}"` : name}`;
        return {
            at,
            problem: true,
            text: writing()
                ? t("No window for your yes opens on this computer: add it from your terminal, in the adventure's folder.")
                : t("No window for your yes opens on this computer: add it from your terminal, in the campaign's folder."),
            command,
        };
    }

    if (outcome.code === "busy") {
        return { at, problem: true, text: action === "library" ? t("One change at a time: wait for the one under way, then try again.") : t("One package at a time: wait for the one under way, then try again.") };
    }

    return { at, problem: true, text: action === "add" ? t("Nothing was added.") : t("Nothing changed."), why: outcome.error };
}

/**
 * Why RPG Engine was not updated (T-219), in the page's words: the no, another package's work; where no window for the yes opens or npm failed, with the
 * command that updates it from a terminal.
 */
export function engineFailure(outcome: Extract<EngineOutcome, { done: false; }>): Pick<Said, "text" | "why" | "command">
{
    const command = "npm install -g rpg-engine";

    if (outcome.code === "declined") {
        return { text: t("You said no: nothing changed.") };
    }

    if (outcome.code === "busy") {
        return { text: t("One package at a time: wait for the one under way, then try again.") };
    }

    if (outcome.code === "no-window") {
        return { text: t("No window for your yes opens on this computer: update RPG Engine from a terminal."), command };
    }

    return { text: t("RPG Engine was not updated."), why: outcome.error, ...(outcome.code === "engine-failed" ? { command } : {}) };
}

/** What an addition did, by the kind the engine recognized. */
export function addedText(kind: PackageKind | undefined): string
{
    const texts: Record<PackageKind, string> = {
        adventure: writing() ? t("Its pages are in your adventure now: the co-author can build on them.") : t("The adventure is in the campaign: the master brings it into the story when you want it."),
        extension: writing() ? t("The extension is in the adventure: it counts from now on.") : t("The extension is in the campaign: it counts from now on."),
        system: t("The game system is on this computer, for a new campaign."),
        language: t("The language is on this computer, for every campaign."),
        theme: t("The theme is on this computer, for every campaign: choose it in Settings, under Theme."),
        avatar: t("The avatar is on this computer, for every campaign: choose it in Settings, under Avatar."),
    };
    return kind === undefined ? t("Done.") : texts[kind];
}

/** What a change did, once done. */
export function doneText(action: PackageAction, name: string): string
{
    const texts: Record<PackageAction, string> = {
        update: t("{name} is updated.", { name }),
        remove: writing() ? t("{name} is out of the adventure: it stays on this computer.", { name }) : t("{name} is out of the campaign: it stays on this computer.", { name }),
        uninstall: t("{name} is off this computer.", { name }),
    };
    return texts[action];
}

/** What uninstalling does, by kind. */
export function uninstallText(what: "system" | "extension" | "language" | "theme" | "avatar")
{
    if (what === "avatar") {
        return <p>{t("It goes off this computer: where you chose it, the master goes back to the robot.")}</p>;
    }

    if (what === "theme") {
        return <p>{t("It goes off this computer: where you chose it, the page goes back to {name}.", { name: defaultThemeName })}</p>;
    }

    if (what === "system") {
        return (
            <p>
                {writing()
                    ? t("It goes off this computer: a new campaign or adventure can no longer choose it. This adventure does not change.")
                    : t("It goes off this computer: a new campaign can no longer choose it. This campaign does not change.")}
            </p>
        );
    }

    if (what === "language") {
        return <p>{t("It goes off this computer: the dashboard goes back to its own words in this language.")}</p>;
    }

    return (
        <>
            <p>
                {writing()
                    ? t("It goes off this computer, and out of this adventure. Another campaign or adventure that uses it asks to install it again.")
                    : t("It goes off this computer, and out of this campaign. Another campaign that uses it asks to install it again.")}
            </p>
            <p class="confirm-note">{writing() ? t("What it wrote in the adventure stays, and comes back if you install it again.") : t("What it wrote in the campaign stays, and comes back if you install it again.")}</p>
        </>
    );
}
