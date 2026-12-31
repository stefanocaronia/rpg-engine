// What an adventure answers of the setup (ADV-9): the settings its author chose for whoever plays it, taken while the campaign is still in its setup.
import type { AdventureManifest } from "../../adventures/index.ts";
import { readOneSetting } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { config } from "../config/config.ts";
import { blockingMode, campaignMode, missingText } from "../shared/campaign/mode.ts";
import { campaignWorld } from "../shared/campaign/world.ts";

/** What became of the settings an adventure answers: those set, those that could not be, each with why, and what the campaign still lacks before play. */
export interface SetupAnswered
{
    set: string[];
    refused: string[];
    missing?: string;
}

/**
 * Sets what the adventure answers and the player has not, in its order, as config does: never over an answer of theirs, and only in the setup; undefined where
 * the adventure answers nothing or the setup is over.
 */
export async function answerSetup(root: string, context: Context, manifest: AdventureManifest): Promise<SetupAnswered | undefined>
{
    if (manifest.setup === undefined || campaignMode(root, campaignWorld(root, context)) !== "setup") {
        return undefined;
    }

    const answered: SetupAnswered = { set: [], refused: [] };

    for (const [setting, value] of Object.entries(manifest.setup).filter(([name]) => readOneSetting(root, name) === undefined)) {
        try {
            await config.run(config.input.parse({ setting, value }), context);
            answered.set.push(`${setting} ${value}`);
        } catch (error) {
            // Why, in a line: how to write it is its author's to read, not the player's.
            const why = (error instanceof Error ? error.message : String(error)).split("\n")[0].replace(/[.:]?(\s*Nothing changed\.)?$/, "");
            answered.refused.push(`${setting} ${value} (${why})`);
        }
    }

    const blocked = blockingMode("play", root, context, campaignWorld(root, context), true);
    return blocked === undefined ? answered : { ...answered, missing: missingText(blocked) };
}
