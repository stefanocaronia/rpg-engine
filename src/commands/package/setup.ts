// What an adventure answers of the setup (ADV-9): the settings its author chose for whoever plays it, taken while the campaign is still in its setup.
import type { AdventureManifest } from "../../adventures/index.ts";
import { readOneSetting } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { comparableText } from "../../core/text.ts";
import { isNewerVersion } from "../../core/version.ts";
import { shortName } from "../../extensions/index.ts";
import { config } from "../config/config.ts";
import { installedAdventures, sameExtension } from "../shared/books/adventures.ts";
import { blockingMode, campaignMode, missingText } from "../shared/campaign/mode.ts";
import { heldSystemSettings, settingOwner } from "../shared/campaign/offers.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { listedExtensions } from "../shared/packages/extensions.ts";

/** What became of the settings an adventure answers: those set, those that could not be, each with why, and what the campaign still lacks before play. */
export interface SetupAnswered
{
    set: string[];
    refused: string[];
    missing?: string;
}

/**
 * Sets what the adventure answers and the player has not, in its order, as config does, then the settings of each extension it suggests that the campaign has
 * (ADV-11): never over an answer of theirs, and only in the setup; undefined where the adventure answers nothing or the setup is over.
 */
export async function answerSetup(root: string, context: Context, manifest: AdventureManifest): Promise<SetupAnswered | undefined>
{
    const suggested = suggestedSettings(root, manifest);

    if ((manifest.setup === undefined && suggested.length === 0) || campaignMode(root, campaignWorld(root, context)) !== "setup") {
        return undefined;
    }

    // An extension's own settings come with what it suggests alone, where the player is told what they do before it is taken.
    const settings = Object.entries(manifest.setup ?? {});
    const ofExtensions = settings.filter(([setting]) => settingOwner(root, context, setting) !== undefined);
    const answered: SetupAnswered = await chosenFor(root, context, [...settings.filter((one) => !ofExtensions.includes(one)), ...suggested]);
    answered.refused.push(...ofExtensions.map(([setting, value]) => `${setting} ${value} (an extension's setting goes in suggests)`));
    const blocked = blockingMode("play", root, context, campaignWorld(root, context), true);
    return blocked === undefined ? answered : { ...answered, missing: missingText(blocked) };
}

/** What became of the settings an adventure of the campaign suggests for an extension that comes after it (ADV-11): undefined where none does. */
export interface SuggestedAnswers
{
    /** The adventure, and what the extension says to the player of each value set, as what it sends out of their computer. */
    by: string;
    set: string[];
    refused: string[];
    says: string[];
}

/** Sets an extension that has just come to the campaign as its adventures suggest, in the setup and in play, never over the player's choice (ADV-11). */
export async function answerSuggested(root: string, context: Context, extension: string): Promise<SuggestedAnswers | undefined>
{
    for (const { title, suggests } of installedAdventures(root)) {
        const settings = suggestedSettings(root, { suggests: Object.fromEntries(Object.entries(suggests ?? {}).filter(([name]) => sameExtension(name, extension))) });

        if (settings.length > 0) {
            const answered = await chosenFor(root, context, settings);
            const held = heldSystemSettings(root, context);
            const says = settings.flatMap(([name, value]) => held.find((one) => comparableText(one.name) === comparableText(name))?.values.find((one) => comparableText(one.value) === comparableText(value))?.player ?? []);
            return { by: title, ...answered, says };
        }
    }

    return undefined;
}

/** Sets each the player has not chosen, as config does; those config refuses, each with why. */
async function chosenFor(root: string, context: Context, settings: [string, string][]): Promise<{ set: string[]; refused: string[]; }>
{
    const answered: { set: string[]; refused: string[]; } = { set: [], refused: [] };

    for (const [setting, value] of settings.filter(([name]) => readOneSetting(root, name) === undefined)) {
        try {
            await config.run(config.input.parse({ setting, value }), context);
            answered.set.push(`${setting} ${value}`);
        } catch (error) {
            // Why, in a line: how to write it is its author's to read, not the player's.
            const why = (error instanceof Error ? error.message : String(error)).split("\n")[0].replace(/[.:]?(\s*Nothing changed\.)?$/, "");
            answered.refused.push(`${setting} ${value} (${why})`);
        }
    }

    return answered;
}

/** The settings of the extensions it suggests that the campaign has, new enough; only the extension's own, whose names begin with its own (DAT-19). */
function suggestedSettings(root: string, { suggests }: Pick<AdventureManifest, "suggests">): [string, string][]
{
    const listed = Object.entries(listedExtensions(root));
    return Object.entries(suggests ?? {})
        .filter(([name, { version }]) => listed.some(([one, has]) => sameExtension(one, name) && !isNewerVersion(version, has)))
        .flatMap(([name, { settings }]) => Object.entries(settings ?? {}).filter(([setting]) => comparableText(setting).startsWith(`${comparableText(shortName(name))}-`)));
}
