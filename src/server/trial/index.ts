// The trials of an adventure on this computer (D-638): where their copies are played, the models the AI apps offer for them, and a trial started apart, as
// `rpg --trial <folder>`, which outlives the chat that started it.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type AppAccount, packagesFolder, type TrialRunner } from "../../core/context.ts";
import { type HostId, hostIds } from "../../core/hosts.ts";
import { childrenEnded } from "../../core/process.ts";
import { files, FileStore, withFiles } from "../../core/store.ts";
import { hostCommand, hostHelper, lookAtHelper, playerWriter } from "../../helpers/index.ts";

/** The argument of the command line that plays a trial, as cli.ts takes it: not a command, only what trial start starts. */
export const trialArgument = "--trial";

// This engine's own command line, the file beside this module: never the script that started this process, which may be another program's.
const engineScript = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "../../cli/cli.ts" : "../../cli/cli.js", import.meta.url));

// How long the apps the table started have to end by themselves once the trial ended, before this process's exit stops them.
const programsWait = 30_000;

/** The trials of this computer, in the engine's local data beside its packages: never a folder a profile syncs, never a repository. */
export function trialRunner(environment: NodeJS.ProcessEnv = process.env): TrialRunner
{
    const folder = join(dirname(packagesFolder()), "trials");
    return {
        folder,
        models: async () => {
            // Each app asked in the folder of the trials, a campaign's of none: they answer together. The drivers load only when asked.
            const { askModels } = await import("../../master/index.ts");
            withFiles(new FileStore(), () => files().makeFolder(folder));
            const places = { environment, platform: process.platform, userHome: homedir(), npmProgram: (host: HostId) => hostCommand(host, environment), folder };
            return Promise.all(hostIds.map(async (host) => {
                // An app signed out, or not here, is never asked its models: it would fail, or answer for an account the trial cannot use.
                const account = await accountOf(host, environment);
                const models = account === "out" || account === "missing" ? [] : await askModels(host, places);
                return { host, models, account: account === "missing" ? "unknown" : account };
            }));
        },
        account: async (host) => {
            const account = await accountOf(host, environment);
            return account === "missing" ? "unknown" : account;
        },
        playerReady: (host, model) => {
            try {
                return playerWriter(host, model)?.ready() === true;
            } catch {
                return false;
            }
        },
        start: (trial) => {
            // What runs inside a helper's run starts no trial (D-579 (1)): a master of a copy, or a helper, never starts one more.
            if (environment.RPG_HELPER === "1") {
                return { failed: "this is a run of RPG Engine's own helper, which starts no trial" };
            }

            const child = spawn(process.execPath, [engineScript, trialArgument, trial], { cwd: folder, detached: true, stdio: "ignore", windowsHide: true, env: trialEnvironment(environment) });
            child.on("error", () => undefined);
            child.unref();
            return child.pid === undefined ? { failed: "its process could not start" } : { pid: child.pid };
        },
    };
}

/** `rpg --trial <folder>`: plays the trial, then waits for the apps its table started to end by themselves. Its exit code: 0, or 2 inside a helper's run. */
export async function runTrialHere(folder: string): Promise<number>
{
    if (process.env.RPG_HELPER === "1") {
        process.stderr.write("rpg --trial: not started, this is a run of RPG Engine's own helper (RPG_HELPER=1).\n");
        return 2;
    }

    // The table and the commands load only for a trial.
    const { runTrial } = await import("./run.ts");
    await runTrial(folder);
    await childrenEnded("the trial", programsWait, () => undefined);
    return 0;
}

// How an app's account stands, as its program's own status says it, or missing where its program is not here; unknown for an app whose status the engine
// does not read, or where it said nothing.
async function accountOf(host: HostId, environment: NodeJS.ProcessEnv): Promise<AppAccount | "missing">
{
    const helper = hostHelper[host];

    if (helper === undefined) {
        return "unknown";
    }

    try {
        const state = await lookAtHelper(helper, undefined, environment);
        return state === "missing" ? "missing" : state === "logged out" ? "out" : "in";
    } catch {
        return "unknown";
    }
}

// The environment of a trial's process: the chat's own, without the engine's variables of that chat, as the table's token, which the trial's table gives anew.
function trialEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv
{
    return Object.fromEntries(Object.entries(environment).filter(([name]) => !/^RPG_/i.test(name)));
}
