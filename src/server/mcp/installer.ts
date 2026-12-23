import { installCampaignSystem } from "../../commands/package/install.ts";
import type { Context } from "../../core/context.ts";
import type { Told } from "./outside.ts";

/** The campaign's system installed by itself, and whether an install is under way or waited for. */
export interface Installer extends Told
{
    install(): Promise<void>;
    busy(): boolean;
}

/**
 * The campaign's game system installed by itself when it is one of ours not on this computer (SYS-10, D-514 (3)): tried once for each system a campaign of
 * the server's folder names, before a call; its line, that it was installed or why not, for the call that answers.
 */
export function systemInstaller(context: Context): Installer
{
    const tried = new Set<string>();
    let untold: string[] = [];
    let installing = Promise.resolve();
    let waiting = 0;

    return {
        // One at a time: two calls at once wait for the same install.
        install: () => {
            waiting++;
            installing = installing.then(async () => {
                // A campaign that does not read installs nothing: the call says why.
                const line = await installCampaignSystem(context, tried).catch(() => undefined);
                untold = line === undefined ? untold : [...untold, line];
            }).finally(() => waiting--);
            return installing;
        },
        busy: () => waiting > 0,
        take: () => {
            const lines = untold;
            untold = [];
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}
