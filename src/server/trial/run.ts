// A trial played apart (D-638): `rpg --trial <folder>`, which the trial command starts outliving the chat. It opens the copy's table in this process, the
// master's chat in it in the app chosen, and plays the turns with the simulated player; then ends the table and keeps the copy's log beside the dialogue.
import { dirname } from "node:path";
import { readSettings } from "../../campaign/index.ts";
import { copyLog } from "../../commands/trial/copy.ts";
import { languageName, partyLine, tableLine } from "../../commands/trial/party.ts";
import { type Context, defaultContext, userDataFolder } from "../../core/context.ts";
import { type HostId, hostName } from "../../core/hosts.ts";
import { dropProof, proveAlive } from "../../core/process-mark.ts";
import { type RefusalBody, refusalBody, refusalWords } from "../../core/refusal.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import { getVersion } from "../../core/version.ts";
import { playerWriter } from "../../helpers/index.ts";
import { loadSystemCode } from "../../systems/index.ts";
import { keepTrialLog, playTrial, readTrial, stateFile, stopAsked, type TrialPlayer, type TrialSide, type TrialState, whyFailed, writeTrial } from "../../trial/index.ts";
import { openTable, tableLog, type TableOptions } from "../table/index.ts";
import { trialTable } from "./table.ts";

/** What a trial's run takes from outside, the tests' own: the copy's table, the player, the context its pages are read with, the clock and the waits. */
export interface TrialRunOptions
{
    /** The engine's data folder, where the copy's table writes its place and log. */
    home?: string;
    table?: Partial<TableOptions>;
    player?: (side: TrialSide) => TrialPlayer | undefined;
    context?: Context;
    now?: () => Date;
    /** How often the master's turn is looked at, how long it may take, and how long the app's models may take to come, in ms. */
    every?: number;
    masterWait?: number;
    modelsWait?: number;
}

// A master's turn may take long, as one that makes the party and opens the scene: past this it is stopped.
const masterWait = 15 * 60 * 1000;
const modelsWait = 30_000;
const every = 800;

/** Plays the trial of `folder`, .trials/<number> of an adventure, to its end: how it stands then; nothing where it is not one to play. */
export async function runTrial(folder: string, options: TrialRunOptions = {}): Promise<TrialState | undefined>
{
    const given = readTrial(folder);

    if (given === undefined || given.phase === "done") {
        return given;
    }

    // This process plays it now: its life is the trial's, for the next one to wait.
    proveAlive(stateFile(folder));

    try {
        return await playHere(folder, given, options);
    } finally {
        dropProof(stateFile(folder));
    }
}

async function playHere(folder: string, given: TrialState, options: TrialRunOptions): Promise<TrialState>
{
    const now = options.now ?? (() => new Date());
    let state: TrialState = { ...given, phase: "play", pid: process.pid };
    writeTrial(folder, state);

    const ended = (end: "failed" | "stopped", why?: RefusalBody): TrialState => {
        state = { ...state, phase: "done", end, ended: now().toISOString(), ...(why === undefined ? {} : whyFailed(why)) };
        writeTrial(folder, state);
        return state;
    };

    if (stopAsked(folder)) {
        return ended("stopped");
    }

    let player: TrialPlayer | undefined;

    try {
        player = (options.player ?? playerOf)(state.player);
    } catch (error) {
        return ended("failed", refusalBody(error));
    }

    if (player === undefined) {
        const host = hostName(state.player.host);
        return ended("failed", refusalWords(`${host} cannot play the party on this computer: it is not here, or not signed in`, "trial-player-missing", { host }));
    }

    const home = options.home ?? userDataFolder();
    const log = tableLog(home, state.copy);
    const opened = await openTable({ folder: state.copy, home, platform: process.platform, version: getVersion(), log: (line) => log(line), master: {}, ...options.table });

    if (!("place" in opened)) {
        const { refused, code, values } = "running" in opened ? { refused: `a table of its copy already runs, at ${opened.running}`, code: "trial-table-runs", values: { url: opened.running } } : opened;
        return ended("failed", { error: refused, ...(code === undefined ? {} : { code }), ...(values === undefined ? {} : { values }) });
    }

    const context = options.context ?? await copyContext(state.copy);
    const root = dirname(dirname(folder));
    const table = trialTable(opened.url, state.copy, state.master, {
        every: options.every ?? every,
        masterWait: options.masterWait ?? masterWait,
        modelsWait: options.modelsWait ?? modelsWait,
        stopped: () => stopAsked(folder),
        characters: () => party(state.copy, context),
    });

    try {
        const refused = await table.open();

        if (refused !== undefined) {
            return ended("failed", { ...refused, error: `the master's chat did not open: ${refused.error}` });
        }

        const language = languageName(withFiles(new FileStore(), () => readSettings(root).language));
        state = await playTrial({ folder, state, table, player, language, tableLine: withFiles(new FileStore(), () => tableLine(root)), now });
        return state;
    } catch (error) {
        return ended("failed", refusalBody(error));
    } finally {
        await table.close();
        await opened.end("its trial ended");
        keepTrialLog(folder, copyLog(state.copy));
    }
}

// The simulated player, an app of this computer with the model chosen, ready to answer now.
function playerOf(side: TrialSide): TrialPlayer | undefined
{
    const writer = playerWriter(side.host as HostId, side.model);
    return writer?.ready() === true ? writer : undefined;
}

// The context the copy's pages are read with, its game systems' code loaded.
async function copyContext(copy: string): Promise<Context>
{
    const context = defaultContext(copy);
    context.systemCode = await loadSystemCode(context.systemFolders);
    return context;
}

// The party as the copy has it now; a page that does not read leaves it unsaid.
function party(copy: string, context: Context): string
{
    try {
        return withFiles(new FileStore(context.systemFolders), () => partyLine(copy, context));
    } catch {
        return "as the master told them";
    }
}
