// A campaign made from the launcher, as `rpg init` makes one for a player, to play or to write an adventure: in the folder given, else in a folder of its own named after it in the folder of
// new campaigns; with the host, model and effort the player chose for its first chat, which its page then proposes; remembered, then opened. The commands
// load only when a campaign is made: the launcher starts without them.
import { join, win32 } from "node:path";
import type { CampaignKind } from "../../core/campaign-kinds.ts";
import type { Context } from "../../core/context.ts";
import { type HostId, hostIds, hosts } from "../../core/hosts.ts";
import { ourSystems } from "../../core/packages/declarations.ts";
import { Refusal, type RefusalBody, refusalWords } from "../../core/refusal.ts";
import { files, FileStore, withFiles } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { effortFailure, isHostName, type MasterDriver, masterDriver, type MasterModel, proposedModel } from "../../master/index.ts";
import { readableSystems } from "../../systems/index.ts";
import { writeLastChat } from "../table/index.ts";
import { type AdventureRead, plainName } from "./adventure.ts";
import { adventuresFolder, campaignsFolder, rememberCampaign } from "./campaigns.ts";
import { openCampaign, type TableStarter } from "./open.ts";
import { inWords, type Part, whyNot } from "./refused.ts";
import { beginUnfinished, endUnfinished, undoUnfinished } from "./unfinished.ts";

// The code of a folder that holds something already, which a new campaign never touches.
const campaignThere = "folder-not-empty";

/** What the player asks for a new campaign. */
export interface CampaignWish
{
    name: string;
    folder?: string;
    language: string;
    system: string;
    /** The adventure it is made for, by the id the launcher read it with. */
    adventure?: string;
    /** The extensions the player starts it with, as package install takes them. */
    extensions?: string[];
    /** What the campaign is for; a game where left out. */
    kind?: CampaignKind;
    host?: string;
    model?: string;
    effort?: string;
}

/** What making a campaign takes: where new ones go, the context `rpg init` runs with, the clock, the hosts' drivers and the models known of each, and how its table starts. */
export interface MakeWhere
{
    userHome: string;
    context: Context;
    now: () => Date;
    driver?: (host: HostId) => MasterDriver | undefined;
    models?: (host: HostId) => MasterModel[];
    tables: TableStarter;
}

/** A campaign made: its page's link and its folder; or a refusal, with its folder where it was made and its page did not open, and the file of its table's log where the table is what failed. */
export type Made = { url: string; root: string; } | (RefusalBody & { root?: string; log?: string; });

/** What a campaign is made with besides its wish: the adventure it is for, and what stops it, as the page closing first. */
export interface MakeWith
{
    adventure?: AdventureRead;
    signal?: AbortSignal;
    /** Called once it is whole, as its page starts to open: nothing stops it from there. */
    onMade?: () => void;
}

/**
 * Makes the campaign, remembers it and opens it: its folder as `rpg init` makes one, its game system, the extensions it starts with, each with the yes it always
 * asks, then its adventure; whole, or not at all. Where anything fails, or `signal` stops it, what was made goes and nothing is left.
 */
export async function makeCampaign(wish: CampaignWish, where: MakeWhere, { adventure, signal = new AbortController().signal, onMade }: MakeWith = {}): Promise<Made>
{
    const chat = chatOf(wish, where.driver ?? masterDriver, where.models ?? (() => []));

    if (chat !== undefined && "error" in chat) {
        return chat;
    }

    const home = where.tables.home;
    const root = newRoot(wish, where.userHome);

    if (typeof root !== "string") {
        return root;
    }

    try {
        // A folder that was there before is the player's: it stays, as it was, if the campaign is not made.
        beginUnfinished(home, root, withFiles(new FileStore(), () => files().modified(root)) !== undefined);
    } catch (error) {
        return inWords(error, root);
    }

    const refused = await madeWith(wish, { ...where.context, folder: root, actor: "player", signal }, signal, adventure);

    if (refused !== undefined) {
        try {
            // A campaign that came there meanwhile, as another launcher's, is not this one: nothing of it is taken away.
            if (refused.code === campaignThere) {
                endUnfinished(home, root);
            } else {
                undoUnfinished(home, root);
            }
        } catch {
            // A file another program holds: the list leaves it out, and the next launcher takes it away.
        }

        return refused;
    }

    endUnfinished(home, root);

    if (chat !== undefined) {
        writeLastChat(home, root, { root, ...chat });
    }

    rememberCampaign(home, root, where.now());
    onMade?.();
    return { ...await openCampaign(root, where.tables), root };
}

/** The campaign of the context's folder made part by part; why not, with the part that kept it from being made. */
async function madeWith(wish: CampaignWish, context: Context, signal: AbortSignal, adventure: AdventureRead | undefined): Promise<RefusalBody | undefined>
{
    const root = context.folder;
    // Its language is the player's, whatever the adventure is written in; its system too, where the adventure leaves it free.
    const system = adventure?.shown.system?.name ?? wish.system;

    const steps: { name: string; part: Part; run: () => Promise<unknown>; }[] = [
        { name: wish.name, part: "campaign", run: () => madeFolder({ ...wish, system }, context) },
        ...extensionsOf(wish, adventure).map(({ name, part }) => ({
            name: plainName(name),
            part,
            run: async () => (await import("../../commands/package/install.ts")).installed(root, context, name),
        })),
        ...(adventure === undefined ? [] : [{
            name: adventure.shown.title,
            part: "adventure" as const,
            run: async () => (await import("../../commands/package/data.ts")).installDataPackage(root, context, adventure.data, adventure.from),
        }]),
    ];

    for (const { name, part, run } of steps) {
        try {
            signal.throwIfAborted();
            await withFiles(new FileStore(context.systemFolders), run);
            signal.throwIfAborted();
        } catch (error) {
            return whyNot(error, name, part, root);
        }
    }

    return undefined;
}

/** The extensions a campaign starts with, those its adventure needs first, then those the player chose, each once. */
function extensionsOf(wish: CampaignWish, adventure: AdventureRead | undefined): { name: string; part: "needed" | "chosen"; }[]
{
    const needed = adventure?.extensions ?? [];
    const chosen = [...new Set(wish.extensions ?? [])].filter((name) => !needed.some((one) => plainName(one) === plainName(name)));
    return [...needed.map((name) => ({ name, part: "needed" as const })), ...chosen.map((name) => ({ name, part: "chosen" as const }))];
}

/** The folder a new campaign goes in: the one given, which must be empty, else one of its own, named after it, where new ones of its kind go; why not, where it cannot. */
function newRoot(wish: Pick<CampaignWish, "name" | "folder" | "kind">, userHome: string): string | RefusalBody
{
    const { folder } = wish;

    try {
        if (folder === undefined) {
            return freeFolder(wish.kind === "writing" ? adventuresFolder(userHome) : campaignsFolder(userHome), folderName(wish.name));
        }

        return withFiles(new FileStore(), () => holdsFiles(folder)) ? notEmpty(folder) : folder;
    } catch (error) {
        return inWords(error, folder ?? campaignsFolder(userHome));
    }
}

/** Whether a folder holds anything, a link too, which the player put there. */
function holdsFiles(folder: string): boolean
{
    return files().entries(folder).length > 0 || files().links(folder).length > 0;
}

function notEmpty(folder: string): RefusalBody
{
    return refusalWords(`${folder} already holds files: choose an empty folder, or a new one.`, campaignThere, { folder });
}

/**
 * Makes a campaign's folder as `rpg init` makes one for a player, with its game system, installed where it is one of ours this computer lacks: the campaign
 * first, then npm installs the system and the campaign takes it, as its setup would (D-513 (1)).
 */
async function madeFolder(wish: Pick<CampaignWish, "name" | "language" | "system" | "kind">, context: Context): Promise<void>
{
    const lacking = lackingSystem(wish.system, context);
    const { init } = await import("../../commands/init.ts");
    // Made as the player makes it, as the page's own writes run their commands.
    const { already } = await init.run(init.input.parse({ folder: context.folder, name: wish.name, language: wish.language, system: lacking === undefined ? wish.system : undefined, kind: wish.kind }), context);

    if (already) {
        throw new Refusal(notEmpty(context.folder).error, campaignThere, { folder: context.folder });
    }

    if (lacking !== undefined) {
        const { installed } = await import("../../commands/package/install.ts");
        const { config } = await import("../../commands/config/config.ts");
        await installed(context.folder, context, lacking);
        await config.run(config.input.parse({ setting: "system", value: lacking }), context);
    }
}

/** The name of our game system a campaign asks for, where this computer lacks it and npm is there to install it; undefined for any other. */
function lackingSystem(name: string, context: Context): string | undefined
{
    const ours = ourSystems.find((one) => comparableText(one.name) === comparableText(name.trim()));
    const here = withFiles(new FileStore(), () => readableSystems(context.systemFolders).some((system) => comparableText(system.name) === comparableText(name.trim())));
    return ours === undefined || here || context.packages === undefined ? undefined : ours.name;
}

/** The first chat's host, model and effort, after the checks its table makes as it opens one; none where no host is asked; a refusal where it cannot be. */
function chatOf(
    wish: CampaignWish,
    driverOf: (host: HostId) => MasterDriver | undefined,
    models: (host: HostId) => MasterModel[],
): { host: HostId; model: string; effort?: string; } | RefusalBody | undefined
{
    if (wish.host === undefined) {
        return wish.model === undefined && wish.effort === undefined ? undefined : refusalWords("Choose the host first, then its model and effort.", "host-first");
    }

    const host = hostIds.find((id) => id === wish.host);
    const driver = host === undefined ? undefined : driverOf(host);

    if (host === undefined || driver === undefined) {
        // The host by its name for the player, where the engine knows it; else as the page wrote it.
        const name = host === undefined ? wish.host : hosts[host].name;
        return refusalWords(`A chat with the master cannot open in ${wish.host} yet: choose another host, or none, and open the chat from the campaign's page later.`, "host-not-yet-new", { host: name });
    }

    const model = wish.model ?? proposedModel(driver, models(host));

    if (!isHostName(model)) {
        const name = hosts[host].name;
        return refusalWords(`That is no name of a model: ${model}. Choose one of the models the page lists for ${name}, or leave it to the host.`, "model-no-name", { model, host: name });
    }

    const refused = effortFailure(host, driver, models(host), model, wish.effort);

    if (refused !== undefined) {
        return refusalWords(refused.why, refused.code, refused.values);
    }

    return { host, model, ...(wish.effort === undefined ? {} : { effort: wish.effort }) };
}

// A name Windows keeps for a device, alone or with an extension after a dot: one rule for the folder a campaign's name gives and for the folder the page gives.
const deviceName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** A folder's name from a campaign's: what no system takes out, and never a name Windows keeps for a device, so that Windows always takes it. */
export function folderName(name: string): string
{
    const plain = name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80).trim().replace(/[. ]+$/, "");
    return plain === "" || deviceName.test(plain) ? "Campaign" : plain;
}

/**
 * What keeps Windows from using a folder's path as written, in a sentence that says which part and why, with its code and values: a part that ends with a
 * dot or a space, which Windows takes off, or a name it keeps for a device; none where it can. Node writes such a folder all the same, and then no program
 * starts in it.
 */
export function windowsNameProblem(folder: string): RefusalBody | undefined
{
    const parts = folder.slice(win32.parse(folder).root.length).split(/[\\/]/).filter((part) => part !== "");

    for (const part of parts) {
        if (/[. ]$/.test(part)) {
            const dot = part.endsWith(".");
            const words = `${folder}: the folder "${part}" ends with a ${dot ? "dot" : "space"}, which Windows takes off a folder's name. Choose a name without it.`;
            return refusalWords(words, dot ? "folder-ends-dot" : "folder-ends-space", { folder, part });
        }

        if (deviceName.test(part)) {
            return refusalWords(`${folder}: "${part}" is a name Windows keeps for a device, never a folder's. Choose another name.`, "folder-device-name", { folder, part });
        }
    }

    return undefined;
}

/** The folder named so in `parent`, else with -2, -3… after it: never one that holds files already. */
function freeFolder(parent: string, name: string): string
{
    return withFiles(new FileStore(), () => {
        const there = files().entries(parent);
        const links = files().links(parent);
        // A file or a link of that name takes it too, wherever the link leads; and a name that differs only by case, which some systems take for the same.
        const isIt = (candidate: string, name: string): boolean => name.toLowerCase() === candidate.toLowerCase();
        const taken = (candidate: string): boolean => links.some((name) => isIt(candidate, name)) || there.some((entry) => isIt(candidate, entry.name) && (!entry.isFolder || holdsFiles(join(parent, entry.name))));
        let chosen = name;

        for (let count = 2; taken(chosen); count++) {
            chosen = `${name}-${count}`;
        }

        return join(parent, chosen);
    });
}
