// The master: a chat with the AI host's own program, driven by its protocol so that the table can show it.
import { type HostId, hostIds, hosts } from "../core/hosts.ts";
import { antigravity } from "./antigravity/index.ts";
import { type Failure, type MasterChat, type MasterDriver, type MasterModel, type MasterOptions, withoutTrace } from "./chat.ts";
import { claudeCode } from "./claude-code/index.ts";
import { codex } from "./codex/index.ts";
import { effortNone, effortNotOfModel, effortUnknown } from "./failures.ts";
import { openCode } from "./opencode/index.ts";

export { refusalBefore, type TableLimits, tableLimits } from "./antigravity/index.ts";
export { isHostName, traceVariable, withoutTrace } from "./chat.ts";
export type { EndCode, Failure, MasterChat, MasterDriver, MasterEvent, MasterModel, MasterOptions, ModelsOptions, ToolKind } from "./chat.ts";
export { type ModelKeeper, modelKeeper } from "./keeper.ts";
export { webLine } from "./web.ts";

/** A host's program on this computer: the command, and the arguments before the host's own. */
export interface HostProgram
{
    command: string;
    args: string[];
}

/** Where a host's program is looked for: the environment, the platform and the player's home; and npm's install, which a driver does not look in. */
export interface ProgramPlaces
{
    environment: NodeJS.ProcessEnv;
    platform: string;
    userHome: string;
    npmProgram?: (host: HostId) => HostProgram | undefined;
}

/**
 * A host the engine knows, as the page offers it: its name, whether the table has a driver for it (`ready`) and its program is on this computer (`found`),
 * the model a new chat proposes, the efforts the driver knows, and the models the host said it offers, once asked.
 */
export interface HostOffered
{
    id: HostId;
    name: string;
    ready: boolean;
    found: boolean;
    model: string;
    efforts: string[];
    models: MasterModel[];
    /** The player's memory counts in its chat (D-646). */
    memory?: true;
}

// The hosts that have a driver, in the registry's order.
const drivers: Partial<Record<HostId, MasterDriver>> = { claudeCode, codex, antigravity, openCode };

/** Opens a chat with the master in a host, or takes one up again; undefined for a host that has no driver yet. */
export function openMaster(host: HostId, options: MasterOptions): MasterChat | undefined
{
    return drivers[host]?.open(options);
}

/** The driver of a host: its program, environment, model and efforts; undefined for a host that has none yet. */
export function masterDriver(host: HostId): MasterDriver | undefined
{
    return drivers[host];
}

/** The hosts that have a driver. */
export function masterHosts(): HostId[]
{
    return Object.keys(drivers) as HostId[];
}

/** A host's program on this computer, as its driver finds it, else as npm installed it; undefined where neither has it. */
export function hostProgram(host: HostId, places: ProgramPlaces, driverOf: (host: HostId) => MasterDriver | undefined = masterDriver): HostProgram | undefined
{
    return driverOf(host)?.program(places.environment, places.platform, places.userHome) ?? places.npmProgram?.(host);
}

/**
 * Every host the engine knows, in the registry's order: `found` is asked only of a host with a driver, and `models` gives the models known of a host found,
 * none for the others.
 */
export function hostsOffered(
    found: (host: HostId) => boolean,
    driverOf: (host: HostId) => MasterDriver | undefined = masterDriver,
    models: (host: HostId) => MasterModel[] = () => [],
): HostOffered[]
{
    return hostIds.map((id) => {
        const driver = driverOf(id);
        const there = driver !== undefined && found(id);
        return {
            id,
            name: hosts[id].name,
            ready: driver !== undefined,
            found: there,
            model: driver?.model ?? "",
            efforts: driver?.efforts ?? [],
            models: there ? models(id) : [],
            ...(driver?.memory === true ? { memory: true as const } : {}),
        };
    });
}

/**
 * The model a chat opens with where the player named none: the one the host advises, else the first of its list as the driver orders it, never one paid
 * apart for each answer; else the driver's own.
 */
export function proposedModel(driver: MasterDriver, models: MasterModel[]): string
{
    const free = models.filter((model) => model.metered !== true);
    return (free.find((model) => model.advised === true) ?? free.at(0))?.id ?? driver.model;
}

/**
 * Asks a host its models, its program running in `folder`; none for a host without a driver or a program on this computer. A session it opens to list them
 * starts no rpg server, which would knock at the campaign's table. The log says, with the time and the host's name, when its program started and how it ended.
 */
export function askModels(
    host: HostId,
    places: ProgramPlaces & { folder: string; log?: (line: string) => void; },
    driverOf: (host: HostId) => MasterDriver | undefined = masterDriver,
): Promise<MasterModel[]>
{
    const driver = driverOf(host);
    const program = hostProgram(host, places, driverOf);
    const said = places.log;
    const log = said === undefined ? {} : { log: (line: string) => said(`${new Date().toISOString()} ${hosts[host].name} ${line}`) };
    return driver === undefined || program === undefined
        ? Promise.resolve([])
        : driver.models({ folder: places.folder, program, environment: { ...withoutTrace(driver.environment(places.environment)), RPG_HELPER: "1" }, ...log });
}

/**
 * Why an effort cannot go with a model of a host, in words that name the efforts it may take; undefined where it can. A model the host listed takes its own
 * efforts; any other, one the host added since or the player typed, those of the driver.
 */
export function effortRefused(host: HostId, driver: MasterDriver, known: MasterModel[], model: string, effort: string | undefined): string | undefined
{
    return effortFailure(host, driver, known, model, effort)?.why;
}

/** Why an effort cannot go with a model of a host, as effortRefused says it, with the code and values of the words beside them. */
export function effortFailure(host: HostId, driver: MasterDriver, known: MasterModel[], model: string, effort: string | undefined): Failure | undefined
{
    const listed = known.find((one) => one.id === model);
    const efforts = listed?.efforts ?? driver.efforts;
    // Not known until the model is chosen: the driver sets the effort only where that model takes it. So too where the host's models have not come yet and
    // the driver has no efforts of its own: there are none to name (T-458).
    const notKnown = (driver.effortsOnceChosen === true && listed !== undefined && listed.efforts.length === 0) || (listed === undefined && efforts.length === 0);

    if (effort === undefined || notKnown || efforts.includes(effort)) {
        return undefined;
    }

    const name = hosts[host].name;

    if (listed === undefined) {
        return effortUnknown(name, effort, efforts);
    }

    return efforts.length === 0 ? effortNone(listed.name, name) : effortNotOfModel(listed.name, effort, name, efforts);
}
