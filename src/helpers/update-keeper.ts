// What the page knows of the version of each AI host's program, and its update at the player's click: read in the background, once until the program changes
// or an hour passes, beside an open chat too, as whoever goes back to the same chat each time would never be told; updated never beside one.
import type { AppProgram, AppVersion, HelperFailure, Helpers } from "../core/context.ts";
import { fileStamp } from "../core/files.ts";
import { type HostId, hostIds, hosts } from "../core/hosts.ts";
import { type RefusalBody, refusalWords } from "../core/refusal.ts";
import type { UpdateCode } from "./updates.ts";

/** The version of a host's program as the page shows it, and how an update of it under way or failed stands. */
export interface AppUpdate
{
    /** The version on this computer, once the program said it. */
    version?: string;
    /** The newer one there is, and who brings it: the engine at a click, the desktop app by itself, or the player by hand, with the command where known. */
    newer?: string;
    update?: { by: "engine" | "app" | "hand"; command?: string; };
    updating?: true;
    /** Why the last update failed, in English, with its code and the code's values; with `elsewhere`, it did not fail: another window is at work. */
    updateWhy?: string;
    updateCode?: UpdateCode;
    updateValues?: Record<string, string>;
}

export interface UpdateOptions
{
    helpers: Helpers;
    /** A host's program on this computer, the one its chat starts; without it no version is known. */
    program?: (host: HostId) => AppProgram | undefined;
    /** Whether a chat of the host is open here; and the folder of another campaign with one open on this computer. */
    busy?: (host: HostId) => boolean;
    playedIn?: (host: HostId) => string | undefined;
    /** What the page shows changed; and a program was updated, or another window's update of it ended however it went, told before it. */
    changed(): void;
    updated(host: HostId): void;
    now: () => number;
}

export interface UpdateKeeper
{
    /** What is known of a host's program, starting nothing. */
    shown(host: HostId): AppUpdate;
    /** Reads a host's version again in the background, where its program changed since or an hour passed. */
    look(host: HostId): void;
    /** Sees the updates another window of the engine, or one closed since, started or ended: what a server does each second while a page is open. */
    follow(): void;
    /** Whether a host's program is being updated, here or in another window of the engine. */
    updating(host: HostId): boolean;
    /** Starts an update, once however often it is asked: why not, else undefined. */
    tryUpdate(host: HostId): RefusalBody | undefined;
}

// The least time between two looks at the file of a program, and between two questions to one that did not change.
const lookedEvery = 5000;
const askedEvery = 60 * 60 * 1000;

/** A keeper that asks each program its version at most once at a time. */
export function updateKeeper(options: UpdateOptions): UpdateKeeper
{
    const { helpers, now } = options;
    const kept = new Map<HostId, Kept>();
    const busy = (host: HostId): boolean => options.busy?.(host) === true;
    const updating = (host: HostId): boolean => kept.get(host)?.updating !== undefined || helpers.updatingApp?.(host) === true;

    const entry = (host: HostId): Kept => {
        const found = kept.get(host) ?? { asking: false };
        kept.set(host, found);
        return found;
    };

    const change = (host: HostId, how: (one: Kept) => unknown): void => {
        const one = entry(host);
        const before = JSON.stringify(shownOf(one));
        how(one);

        if (JSON.stringify(shownOf(one)) !== before) {
            options.changed();
        }
    };

    const ended = (host: HostId, failed: HelperFailure | undefined): void => {
        // While another window updated it, its models were not asked here: they are now, even where it failed.
        if (failed === undefined || entry(host).updating === "elsewhere") {
            options.updated(host);
        }

        // Its version is asked again at the page's next look, which this change brings.
        change(host, (them) => {
            delete them.updating;
            delete them.looked;
            delete them.asked;

            if (failed === undefined) {
                delete them.known;
            } else {
                them.failed = failed;
            }
        });
    };

    const followOne = (host: HostId): void => {
        const one = entry(host);

        if (one.updating === "here") {
            return;
        }

        const there = helpers.updatingApp?.(host) === true;

        if (there && one.updating === undefined) {
            change(host, (them) => {
                them.updating = "elsewhere";
                delete them.failed;
            });
        } else if (!there && one.updating === "elsewhere") {
            ended(host, helpers.updateFailed?.(host));
        } else if (one.failed?.code === "elsewhere" && helpers.workingOnApps?.() === false) {
            // Refused as another app was at work, which is done: it may be tried again, and nothing is left to say.
            change(host, (them) => delete them.failed);
        }
    };

    const look = (host: HostId): void => {
        followOne(host);
        const one = entry(host);

        if (helpers.appVersion === undefined || options.program === undefined || one.asking || (one.looked !== undefined && now() - one.looked < lookedEvery) || updating(host)) {
            return;
        }

        one.looked = now();
        const program = options.program(host);
        const stamp = program === undefined ? undefined : programStamp(program);

        // Gone: the page reads now, and is told nothing of it.
        if (program === undefined || stamp === undefined) {
            kept.set(host, { asking: false, looked: now() });
            return;
        }

        if (stamp === one.stamp && one.asked !== undefined && now() - one.asked < askedEvery) {
            return;
        }

        one.asking = true;
        one.asked = now();
        one.stamp = stamp;

        const heard = (known: AppVersion | undefined): void =>
            change(host, (them) => {
                them.asking = false;

                // Updated since, here or elsewhere: why it failed before says nothing more. One not known before tells no update.
                if (known !== undefined && them.known !== undefined && known.version !== them.known.version) {
                    delete them.failed;
                }

                them.known = known;
            });
        helpers.appVersion(host, program).then(heard, () => heard(undefined));
    };

    const tryUpdate = (host: HostId): RefusalBody | undefined => {
        const app = hosts[host].name;
        followOne(host);
        const one = entry(host);

        if (one.updating !== undefined) {
            return undefined;
        }

        const program = options.program?.(host);

        if (helpers.updateApp === undefined || program === undefined || one.known?.by !== "engine") {
            return refusalWords(`There is no newer ${app} to install from here.`, "update-none", { host: app });
        }

        if (busy(host)) {
            return refusalWords(`A chat with the master is open in ${app}: close it, then update.`, "update-chat-open", { host: app });
        }

        const folder = options.playedIn?.(host);

        if (folder !== undefined) {
            return refusalWords(`A chat with the master is open in ${app} in another campaign, ${folder}: close it, then update.`, "update-chat-elsewhere", { host: app, folder });
        }

        change(host, (them) => {
            them.updating = "here";
            delete them.failed;
        });
        helpers.updateApp(host, program).then((failed) => ended(host, failed), (error: unknown) => ended(host, { why: error instanceof Error ? error.message : String(error) }));
        return undefined;
    };

    return { shown: (host) => shownOf(kept.get(host) ?? { asking: false }), look, follow: () => hostIds.forEach(followOne), updating, tryUpdate };
}

/** What the keeper holds of a host's program: its version, the file it was read from, and its update under way or failed. */
interface Kept
{
    known?: AppVersion;
    stamp?: string;
    /** When the program's file was last looked at, and when the program was last asked its version. */
    looked?: number;
    asked?: number;
    asking: boolean;
    /** By this process, or by another window of the engine. */
    updating?: "here" | "elsewhere";
    failed?: HelperFailure;
}

/** A program's file as it is now, which an update changes; undefined where it is not there. */
export function programStamp(program: AppProgram): string | undefined
{
    return fileStamp(program.args[0] ?? program.command);
}

/** What the page sees of a program. */
function shownOf(one: Kept): AppUpdate
{
    const { known, failed } = one;
    return {
        ...(known === undefined ? {} : { version: known.version }),
        ...(known?.newer === undefined || known.by === undefined ? {} : { newer: known.newer, update: { by: known.by, ...(known.command === undefined ? {} : { command: known.command }) } }),
        ...(one.updating !== undefined ? { updating: true } : {}),
        ...(failed === undefined
            ? {}
            : {
                updateWhy: failed.why,
                updateCode: (failed.code ?? "update-failed") as UpdateCode,
                ...(failed.code === undefined ? { updateValues: { why: failed.why } } : failed.values === undefined ? {} : { updateValues: failed.values }),
            }),
    };
}
