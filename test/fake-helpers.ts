// Codex and Claude Code as a test drives them: how each stands, its look held until the test answers it, and its sign-in and installation ended when the test says.
import type { AppName, AppVersion, HelperFailure, HelperLogin, HelperName, Helpers, HelperState } from "../src/core/context.ts";
import type { HostId } from "../src/core/hosts.ts";

/** Fake programs and their controls: what was asked, the looks waiting, and the ends of the sign-ins and installations under way. */
export interface DrivenHelpers extends Helpers
{
    /** What each host's program says of its version, none where not given. */
    versions: Partial<Record<HostId, AppVersion>>;
    /** The hosts another window of the engine is updating. */
    updatedElsewhere: Set<HostId>;
    /** Whether another window is installing or updating an app, whichever it is. */
    workElsewhere: { now: boolean; };
    /** Why another window's last update of a host failed, none where it was done. */
    failedElsewhere: Partial<Record<HostId, HelperFailure>>;
    /** Ends the update of a host's program under way: undefined once done, else why not. */
    endUpdate(host: HostId, failed: HelperFailure | undefined): void;
    states: Partial<Record<HelperName, HelperState>>;
    asked: string[];
    /** Answers every look waiting, as the programs stand now. */
    answerLooks(): void;
    /** Ends the sign-in of a program under way, as the player finishes it or it fails. */
    endLogin(name: HelperName, login: HelperLogin): void;
    /** Ends the installation of a program under way: undefined once it is there, else why not, in words alone or with their code and values. */
    endInstall(name: AppName, why: string | HelperFailure | undefined): void;
}

/** Programs that stand as `states` say, whose looks wait for the test unless `answerAtOnce`; their status asked the blocking way throws, as a server must never ask it. */
export function drivenHelpers(states: Partial<Record<HelperName, HelperState>> = {}, answerAtOnce = false): DrivenHelpers
{
    const asked: string[] = [];
    const looks: (() => void)[] = [];
    const logins = new Map<HelperName, (login: HelperLogin) => void>();
    const installs = new Map<AppName, (failed: HelperFailure | undefined) => void>();
    const updates = new Map<HostId, (failed: HelperFailure | undefined) => void>();
    const versions: Partial<Record<HostId, AppVersion>> = {};
    const updatedElsewhere = new Set<HostId>();
    const workElsewhere = { now: false };
    const failedElsewhere: Partial<Record<HostId, HelperFailure>> = {};

    const tryInstall = (name: AppName): Promise<HelperFailure | undefined> => {
        asked.push(`install ${name}`);
        return new Promise((done) => installs.set(name, done));
    };

    return {
        states,
        versions,
        updatedElsewhere,
        failedElsewhere,
        workElsewhere,
        asked,
        appVersion: (host) => {
            asked.push(`version ${host}`);
            return Promise.resolve(versions[host]);
        },
        updateApp: (host) => {
            asked.push(`update ${host}`);
            return new Promise((done) => updates.set(host, done));
        },
        updatingApp: (host) => updatedElsewhere.has(host),
        workingOnApps: () => workElsewhere.now || updatedElsewhere.size > 0,
        updateFailed: (host) => failedElsewhere[host],
        endUpdate: (host, failed) => updates.get(host)?.(failed),
        state: () => {
            throw new Error("the blocking status was asked");
        },
        look: (name) => {
            asked.push(`look ${name}`);
            return new Promise((done) => {
                const answer = (): void => done(states[name] ?? "missing");

                if (answerAtOnce) {
                    answer();
                } else {
                    looks.push(answer);
                }
            });
        },
        install: async (name) => (await tryInstall(name))?.why,
        tryInstall,
        login: (name, ended) => {
            asked.push(`login ${name}`);
            logins.set(name, (login) => ended?.(login));
            return Promise.resolve({ state: "waiting", link: `https://auth.example/${name}` });
        },
        cancel: (name) => void asked.push(`cancel ${name}`),
        answerLooks: () => looks.splice(0).forEach((answer) => answer()),
        endLogin: (name, login) => logins.get(name)?.(login),
        endInstall: (name, why) => installs.get(name)?.(typeof why === "string" ? { why } : why),
    };
}
