// The copy a trial is played in (D-638 (3)): a new campaign to play, out of the adventure's folder and of any repository, with the adventure exported and
// installed as a player installs it, and the settings of its setup given, so that the master only makes the party and plays.
import { join } from "node:path";
import { readSettings } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { files, FileStore, withOwnFiles } from "../../core/store.ts";
import { clearCopy } from "../../trial/index.ts";
import { config } from "../config/config.ts";
import { init } from "../init.ts";
import { installDataPackage, readDataSpec } from "../package/data.ts";
import { exportAdventureTo } from "../shared/books/adventures.ts";

// The setup's answers for every trial: the rules as written, the dice and the falls theirs, the master making the party and no one else, nothing drawn.
const trialSettings: [string, string][] = [
    ["mentor", "off"],
    ["difficulty", "normal"],
    ["lethality", "dice"],
    ["saves", "checkpoint"],
    ["rigor", "rules"],
    ["dice", "digital"],
    ["master-rolls", "behind the screen"],
    ["character", "made by the master"],
    ["companions", "none"],
    ["calendar-start", "day 1"],
    ["pictures", "none"],
    ["pictures-by", "chat"],
    ["lines", "none"],
    ["veils", "none"],
];

/**
 * The adventure at `root` exported into a file beside the copies: the export's own check, which refuses an adventure that cannot be played yet (D-629). Its
 * file, which makeCopy installs and takes away.
 */
export function exportForTrial(root: string, context: Context, copy: string): string
{
    const zip = `${copy}.adventure.zip`;
    withOwnFiles(new FileStore(context.systemFolders), () => exportAdventureTo(root, context, {}, zip));
    return zip;
}

/**
 * Makes the copy anew in `copy`, of this computer's folder of trials: the campaign, its settings, and the adventure of `zip` installed; the zip goes after.
 * Through a store of its own, as the trial before was played there by another process: the session's store still knows the copy as it made it.
 */
export async function makeCopy(root: string, context: Context, trials: string, copy: string, zip: string): Promise<void>
{
    const settings = readSettings(root);
    // The copy's own: no player to ask, no window, no page; its own folder.
    const own: Context = { ...context, folder: copy, actor: "master", player: undefined, page: undefined, confirm: undefined, terminal: undefined, files: undefined, chat: undefined };

    try {
        clearCopy(trials, copy);
        await withOwnFiles(new FileStore(context.systemFolders), async () => {
            init.run(init.input.parse({ folder: copy, name: settings.name, language: settings.language, system: settings.system, kind: "game" }), own);
            const units = settings.units === undefined ? [] : [["units", settings.units] as [string, string]];

            for (const [setting, value] of [...trialSettings, ...units]) {
                await config.run(config.input.parse({ setting, value }), own);
            }

            await installDataPackage(copy, own, await readDataSpec(zip, own), zip);
        });
    } finally {
        dropExport(zip);
    }
}

/** Takes away the adventure exported for a trial. */
export function dropExport(zip: string): void
{
    withOwnFiles(new FileStore(), () => files().remove(zip));
}

/** The log of the copy, which a trial keeps once it ended. */
export function copyLog(copy: string): string
{
    return join(copy, "log.jsonl");
}
