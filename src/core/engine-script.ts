// How the engine starts itself again apart, as the launcher, a table, an import: by its own command line, never by the script that started this process,
// which may be another program's that only imports the engine, and would then start itself again, and again from there.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** This engine's own command line, the file beside this module. */
export const engineScript = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "../cli/cli.ts" : "../cli/cli.js", import.meta.url));

/** What Node takes to run one of the engine's commands as a process of its own: Node's own options, where this process is the engine's, the script, the words. */
export function engineArguments(...words: string[]): string[]
{
    return [...nodeOptions(), engineScript, ...words];
}

/** As engineArguments, for what outlives this version, as the icon: the script by the path it was started with, which npm keeps when Node or the engine changes. */
export function lastingEngineArguments(...words: string[]): string[]
{
    return [...nodeOptions(), startedAsEngine() ? process.argv[1] : engineScript, ...words];
}

/** Node's options of this process: none where another program's script started it, as they may hold that script's own code, given with -e. */
function nodeOptions(): string[]
{
    return startedAsEngine() ? process.execArgv : [];
}

/** Whether this process was started by the engine's own command line, a link to it followed, as npm makes one. */
function startedAsEngine(): boolean
{
    try {
        return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(engineScript);
    } catch {
        return false;
    }
}
