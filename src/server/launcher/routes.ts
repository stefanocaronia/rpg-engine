// What the launcher answers at each address: first the gate, which lets in only its own page at its own address; then its API, a table by path, whose writes
// come only from the page itself; then its page and the page's files.
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import type { Catalog, GithubRead } from "../../commands/shared/packages/catalog.ts";
import type { ChosenFolder, FolderAsked } from "../../confirm/index.ts";
import { type CampaignKind, campaignKinds } from "../../core/campaign-kinds.ts";
import type { Context } from "../../core/context.ts";
import { type HostId, hostIds, hosts } from "../../core/hosts.ts";
import { objectOf } from "../../core/objects.ts";
import { ourSystems } from "../../core/packages/declarations.ts";
import { samePath } from "../../core/paths.ts";
import { type RefusalBody, refusalWords } from "../../core/refusal.ts";
import { files, FileStore, withFiles } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { type FolderApp, heldMark, heldTitle, pageTitle, type WindowOpener } from "../../desktop/index.ts";
import type { AccessKeeper, HostAccess } from "../../helpers/index.ts";
import { type ImageExtension, readImage } from "../../images/index.ts";
import type { HostOffered } from "../../master/index.ts";
import { isLocalSpec, isPackageName } from "../../packages/index.ts";
import { readableSystems, systemWords } from "../../systems/index.ts";
import { decoded, fromOwnPage, launcherHtml, pageFile, pagePolicy, pageWrites, picturePolicy, readBody, readBytes, refusedAt, securityHeaders, send, sendFile, sendJson, sendTagged, vendorModule } from "../page/index.ts";
import { type AdventureGiven, type AdventureRead, plainName, readAdventure } from "./adventure.ts";
import { adventuresFolder, campaignsFolder, type CampaignShown, forgetCampaign, holdsCampaign, portraitsAddress, rememberCampaign } from "./campaigns.ts";
import { type CampaignWish, makeCampaign, type MakeWhere, windowsNameProblem } from "./make.ts";
import { openCampaign } from "./open.ts";

/** What the launcher keeps while it runs, shared by its routes. */
export interface LauncherServed
{
    port: number;
    version: string;
    /** The folder of the built page. */
    page: string;
    /** The place's token, which alone asks the launcher to quit. */
    token: string;
    userHome: string;
    /** The engine's data folder, where the list of campaigns is. */
    home: string;
    /** The pages open, which wait for notices. */
    pages: Set<ServerResponse>;
    campaigns(): Promise<CampaignShown[]>;
    /** The portraits of the campaigns listed, by the names their addresses give them: the files they stand for. */
    portraits: Map<string, string>;
    hosts(): HostShown[];
    /** Each host's account, its sign-in and its installation; none where the launcher was given no programs to ask. */
    access?: AccessKeeper;
    /** The system's window that chooses a folder, with the page's title and the folder it opens in. */
    pick(asked: FolderAsked): Promise<ChosenFolder>;
    /** Whether the window to choose a folder is open now: one at a time. */
    picking: boolean;
    /** Whether the launcher looked for one started beside it and kept its place: until then, who looks for the launcher reads that it is starting. */
    settled: boolean;
    making: MakeWhere;
    /** What stops the campaign being made, as its page closes or the launcher quits; none while none is: the launcher never ends by itself meanwhile. */
    stopMaking?: AbortController;
    /** Whether a window of the computer asks the player's yes to an extension of that campaign. */
    asking: boolean;
    /** Whether that campaign is made, and its page opens: it can no longer be stopped. */
    opening: boolean;
    /** The last adventure read, which its page plays. */
    adventure?: AdventureRead;
    /** The adventures GitHub offered when last asked. */
    catalog?: { at: number; catalog: Catalog; github: GithubRead; };
    /** The extensions npm offered when last asked. */
    extensions?: { at: number; catalog: Catalog; };
    /** Opens a campaign's page in an application window of its own, once its table answers: whether one opened, else the page goes there itself. */
    openWindow: WindowOpener;
    /** Opens a campaign's folder in the file manager or in VS Code: whether the program started. */
    openFolder(folder: string, app: FolderApp): Promise<boolean>;
    /** Whether VS Code is on this computer, for the page to offer it. */
    vsCode(): boolean;
    /** Tells the pages that the list changed. */
    notify(): void;
    quit(): void;
}

/** A host as the page offers it: with its account, and how its sign-in and installation are reached, where the launcher knows them. */
export type HostShown = HostOffered & Partial<HostAccess>;

/** What an address of the launcher's API does when read, and when its page writes to it. */
interface Route
{
    get?: (request: IncomingMessage, response: ServerResponse, served: LauncherServed) => Promise<void> | void;
    post?: (request: IncomingMessage, response: ServerResponse, served: LauncherServed) => Promise<void> | void;
}

// The largest .zip the page sends of an adventure, as a campaign's page takes it, and how long the catalog is kept before GitHub is asked again.
const largestUpload = 100 * 1024 * 1024;
const catalogLife = 10 * 60 * 1000;

// Where the page names an adventure another window read over.
const adventureAgain = refusalWords("That adventure is no longer the one read last: choose it again.", "adventure-again");

// The launcher's API by exact path: the campaigns and what the page asks of them; and the launcher's engine alone, from memory, which reads no disk, for
// whoever looks for the launcher to tell one that is there from one that is gone; a 503 while it is starting, as it may still give way to another.
// The page of a window held out of the screens until it is drawn: its title says it is not yet, and the page takes its own once it is.
const heldHtml = launcherHtml.replace(`<title>${pageTitle}</title>`, `<title>${heldTitle}</title>`);

const routes: Record<string, Route> = {
    "/api/launcher": { get: async (request, response, served) => sendJson(response, 200, await launcherNow(served, asked(request, served).language)), post: changeLauncher },
    // The adventures GitHub offers; and one the player gives, by its link or as a file, read and told before it is played.
    "/api/adventures": { get: sendCatalog, post: takeAdventure },
    // The extensions npm offers a new campaign.
    "/api/extensions": { get: sendExtensions },
    // Those the adventure read last suggests, each told before it is taken.
    "/api/suggested": { get: sendSuggested },
    "/api/ping": {
        // With how many of its pages are open: `rpg open` brings the one there forward rather than opening another.
        get: (request, response, served) => sendJson(response, served.settled ? 200 : 503, { launcher: true, version: served.version, pages: served.pages.size, ...(served.settled ? {} : { starting: true }) }),
    },
};

/** The launcher's API by exact path, with what each takes. */
export const launcherRoutes: readonly { path: string; get: boolean; post: boolean; }[] = Object.entries(routes).map(([path, route]) => ({
    path,
    get: route.get !== undefined,
    post: route.post !== undefined,
}));

/** Answers a request to the launcher: refused unless it comes from its own page at its own address; then by its API, else by its page's files. */
export async function answerLauncher(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const base = `http://127.0.0.1:${served.port}`;
    const url = URL.parse(request.url ?? "/", base) ?? new URL("/404", base);
    const path = url.pathname;
    const reads = request.method === "GET" || request.method === "HEAD";
    const route = routes[path];

    if (!fromOwnPage(request, path, served.port)) {
        send(response, 403, "text/plain; charset=utf-8", refusedAt("The launcher", served.port));
    } else if (pageWrites(request) && route?.post !== undefined) {
        await route.post(request, response, served);
    } else if (reads && route?.get !== undefined) {
        await route.get(request, response, served);
    } else if (!reads) {
        send(response, 405, "text/plain; charset=utf-8", "The launcher only gives the campaigns of this computer, and takes what its own page asks.");
    } else if (path === "/") {
        send(response, 200, "text/html; charset=utf-8", url.searchParams.has(heldMark) ? heldHtml : launcherHtml, pagePolicy);
    } else if (path === "/favicon.ico") {
        response.writeHead(204, securityHeaders).end();
    } else if (path === "/events") {
        listen(response, served);
    } else if (path.startsWith(portraitsAddress)) {
        sendPortrait(path.slice(portraitsAddress.length), request, response, served);
    } else if (path.startsWith("/vendor/")) {
        sendFile(vendorModule(path.slice("/vendor/".length)), path, request, response);
    } else {
        sendFile(pageFile(served.page, path), path, request, response);
    }
}

// A folder the page names: a whole path, of a reasonable length, in one form however it is written, so that the list, the tables' places and their keys see
// the same folder. Any such path opens, adds or forgets a campaign, so that whatever is in the list can be opened and taken off it.
// What is wrong with what the player wrote travels with its code and values, as the issue's own: the page says it in its language. What only a page that
// does not work could send, as a host it does not list, has words alone.
const longestPath = 1000;
const folderPath = z.string()
    .refine((path) => path.length <= longestPath, { message: `The folder's path is too long: give one of at most ${longestPath} characters.`, params: { code: "path-too-long", values: { most: String(longestPath) } } })
    .transform((path, context) => {
        if (path.includes("\0") || !isAbsolute(path)) {
            context.addIssue({ code: "custom", message: "Give the folder's whole path, from the root of its disk.", params: { code: "not-full-path", values: { name: path.replaceAll("\0", "") } } });
            return z.NEVER;
        }

        return resolve(path);
    });
// The folder a campaign is made in: on Windows, one that Windows can use as written.
const newFolder = folderPath
    .transform((folder, context) => {
        const problem = process.platform === "win32" ? windowsNameProblem(folder) : undefined;

        if (problem !== undefined) {
            context.addIssue({ code: "custom", message: problem.error, params: { code: problem.code, values: problem.values } });
            return z.NEVER;
        }

        return folder;
    });
const word = (what: string): z.ZodType<string> => z.string().refine((text) => text.length >= 1 && text.length <= 200, `Give ${what} in 1 to 200 characters.`);

// A language by its code, such as en or pt-BR.
const languageCode = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

// A campaign's name as the player writes it.
const campaignName = z.string()
    .trim()
    .refine((name) => name.length >= 1 && name.length <= 80, { message: "Give the campaign a name of 1 to 80 characters.", params: { code: "campaign-name-length", values: { most: "80" } } })
    .refine((name) => !/[\u0000-\u001f\u007f]/.test(name), {
        message: "Give the campaign a name on one line, without tabs or other control characters.",
        params: { code: "campaign-name-line" },
    });

// What a new campaign is for, of the kinds the engine knows: only a page that does not work sends another.
const kindAsked = z.custom<CampaignKind>(
    (kind) => typeof kind === "string" && (campaignKinds as readonly string[]).includes(kind),
    "Choose what the campaign is for: game, to play it, or writing, to write an adventure for others to play.",
);

const openAsked = z.object({ root: folderPath }).strict();
const createAsked = z.object({
    name: campaignName,
    folder: newFolder.optional(),
    language: z.string().refine((code) => languageCode.test(code), "Give the campaign's language by its code, such as en or pt-BR."),
    system: word("the game system's name"),
    adventure: z.string().max(100).optional(),
    // By their names on npm, as the catalog gives them, one suggested with the version told: never a folder or a link.
    extensions: z.array(z.string().refine((name) => isPackageName(name.replace(/^npm:/, "").replace(/(?<=.)@\d[0-9A-Za-z.+-]*$/, "")) && !isLocalSpec(name.replace(/^npm:/, "")), "Give each extension by its name on npm, such as weather."))
        .max(30).optional(),
    kind: kindAsked.optional(),
    host: word("the host's name").optional(),
    model: word("the model's name").optional(),
    effort: word("the effort").optional(),
}).strict();
const showAsked = z.object({ root: folderPath, app: z.enum(["files", "code"]) }).strict();
const quitAsked = z.object({ token: z.string().max(200) }).strict();
// The folder window: its title, in the page's words, and the folder it opens in; or true, the system's own of both.
const windowAsked = z.object({
    title: z.string()
        .refine((title) => title.length >= 1 && title.length <= 120, "Give the window's title in 1 to 120 characters.")
        .refine((title) => !/[\u0000-\u001f\u007f]/.test(title), "Give the window's title on one line, without tabs or other control characters.")
        .optional(),
    start: folderPath.optional(),
}).strict();
const pickAsked = z.union([z.literal(true), windowAsked]);
// A host the engine knows, by its id.
const hostAsked = z.custom<HostId>((host) => typeof host === "string" && (hostIds as string[]).includes(host), `Give a host the launcher knows: ${hostIds.join(", ")}.`);
const signInAsked = z.object({ host: hostAsked, cancel: z.literal(true).optional() }).strict();
const installAsked = z.object({ host: hostAsked }).strict();
const updateAsked = z.object({ host: hostAsked }).strict();

const wishAsked = z.union([
    z.object({ open: openAsked }).strict(),
    z.object({ create: createAsked }).strict(),
    z.object({ stop: z.literal(true) }).strict(),
    z.object({ add: openAsked }).strict(),
    z.object({ pick: pickAsked }).strict(),
    z.object({ forget: openAsked }).strict(),
    z.object({ show: showAsked }).strict(),
    z.object({ quit: quitAsked }).strict(),
    z.object({ close: quitAsked }).strict(),
    z.object({ signIn: signInAsked }).strict(),
    z.object({ install: installAsked }).strict(),
    z.object({ update: updateAsked }).strict(),
    z.object({ hosts: z.literal(true) }).strict(),
]);

// Each part a body may have, to say what is wrong in one of the right shape.
const parts: Record<string, z.ZodType> = {
    open: openAsked,
    create: createAsked,
    add: openAsked,
    pick: windowAsked,
    forget: openAsked,
    show: showAsked,
    quit: quitAsked,
    close: quitAsked,
    signIn: signInAsked,
    install: installAsked,
    update: updateAsked,
};

const shapes = "Send one of { open: { root } }, { create: { name, folder?, language, system, adventure?, extensions?, kind?, host?, model?, effort? } }, { stop: true }, { add: { root } }, { pick: true | { title?, start? } }, "
    + "{ forget: { root } }, { show: { root, app: files | code } }, { quit: { token } }, { close: { token } }, { signIn: { host, cancel? } }, { install: { host } }, { update: { host } } or { hosts: true }.";

// What the page reads where the launcher was given no programs to ask, as a launcher started by a test.
const noAccess = refusalWords("This launcher cannot sign in to or install the AI apps: close it, start it again with rpg launcher, then try again.", "no-access-launcher");

/** What the page shows: the launcher's engine, the folder of new campaigns, the campaigns, and what a new one may be made with. */
async function launcherNow(served: LauncherServed, language: string): Promise<object>
{
    return {
        launcher: true,
        version: served.version,
        folder: campaignsFolder(served.userHome),
        adventures: adventuresFolder(served.userHome),
        campaigns: await served.campaigns(),
        hosts: served.hosts(),
        vsCode: served.vsCode(),
        systems: offeredSystems(served.making.context, language),
        languages: pageLanguages(served.page),
        ...(served.asking ? { asking: true } : {}),
        ...(served.opening ? { opening: true } : {}),
    };
}

/** What the page asks of the launcher: a campaign opened, made, added, forgotten or shown in its folder, a folder chosen, the launcher's end, or what the AI apps need. */
async function changeLauncher(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const body = await readBody(request, 16_000);
    const parsed = wishAsked.safeParse(body);

    if (!parsed.success) {
        sendJson(response, 400, refusal(body));
        return;
    }

    const wish = parsed.data;

    if ("open" in wish) {
        const opened = await openCampaign(wish.open.root, served.making.tables);

        if (!("url" in opened)) {
            sendJson(response, 409, opened);
            return;
        }

        rememberCampaign(served.home, wish.open.root, served.making.now());
        served.notify();
        sendJson(response, 200, { url: opened.url, window: await served.openWindow(opened.url, "campaign") });
    } else if ("create" in wish) {
        await create(wish.create, response, served);
    } else if ("stop" in wish) {
        // What was being made answers for itself, once nothing of it is left.
        served.stopMaking?.abort();
        sendJson(response, 200, {});
    } else if ("add" in wish) {
        await addCampaign(wish.add.root, response, served);
    } else if ("pick" in wish) {
        await pickFolder(wish.pick === true ? {} : wish.pick, response, served);
    } else if ("forget" in wish) {
        forgetCampaign(served.home, wish.forget.root);
        served.notify();
        sendJson(response, 200, { campaigns: await served.campaigns() });
    } else if ("show" in wish) {
        await showFolder(wish.show.root, wish.show.app, response, served);
    } else if ("quit" in wish) {
        if (wish.quit.token === served.token) {
            sendJson(response, 200, {});
            served.quit();
        } else {
            sendJson(response, 403, { error: "Only who reads the launcher's place may ask it to quit." });
        }
    } else if ("close" in wish) {
        // The pages open close themselves, as another window of the launcher takes their place: one launcher window at a time.
        if (wish.close.token === served.token) {
            const closed = served.pages.size;
            served.pages.forEach((page) => page.write("event: close\ndata: {}\n\n"));
            sendJson(response, 200, { closed });
        } else {
            sendJson(response, 403, { error: "Only who reads the launcher's place may close its pages." });
        }
    } else {
        changeAccess(wish, response, served);
    }
}

/**
 * A new campaign as its form asks it, alone or for the adventure read last, listed and opened in its window; a game never takes the name of another of the list.
 * One at a time, undone where its page closes first, the player's yes to an extension asked in a window of the computer.
 */
async function create(wish: CampaignWish, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const adventure = wish.adventure === undefined ? undefined : served.adventure;
    const taken = wish.kind !== "writing" && (await served.campaigns()).some((campaign) => campaign.kind === undefined && comparableText(campaign.name) === comparableText(wish.name));
    // What is being made is looked at last, with nothing waited for before this one takes its place.
    const refused = taken
        ? refusalWords(`There is a campaign named ${wish.name} already: give this one another name.`, "campaign-name-taken", { name: wish.name })
        : adventure?.shown.id !== wish.adventure
        ? adventureAgain
        : served.stopMaking !== undefined
        ? refusalWords("A campaign is being made already: wait for it, then try again.", "making-busy")
        : undefined;

    if (refused !== undefined) {
        sendJson(response, 409, refused);
        return;
    }

    const extensions = asTold(wish.extensions, adventure);

    if (!Array.isArray(extensions)) {
        sendJson(response, 409, extensions);
        return;
    }

    const stop = new AbortController();
    served.stopMaking = stop;
    // The player closed the page, or loaded it again, before the campaign was there: nothing is made; as where they stop it there.
    response.on("close", () => stop.abort());

    try {
        const made = await makeCampaign({ ...wish, extensions }, { ...served.making, context: askingContext(served) }, {
            ...(adventure === undefined ? {} : { adventure }),
            signal: stop.signal,
            onMade: () => {
                served.opening = true;
                served.notify();
            },
        });

        if (made.root !== undefined) {
            served.notify();

            // In its campaign now: its files are no longer kept in memory.
            if (served.adventure === adventure) {
                delete served.adventure;
            }
        }

        sendJson(response, "url" in made ? 200 : 409, "url" in made ? { ...made, window: await served.openWindow(made.url, "campaign") } : made);
    } finally {
        delete served.stopMaking;
        served.opening = false;
    }
}

/** The extensions asked, one the adventure suggests at the version the player was told of; refused where it was not told, as what it does is always said first. */
function asTold(extensions: string[] = [], adventure: AdventureRead | undefined): string[] | RefusalBody
{
    const taken: string[] = [];

    for (const name of extensions) {
        const suggested = Object.keys(adventure?.suggests ?? {}).some((one) => plainName(one) === plainName(name));
        const source = suggested ? adventure?.told.find((one) => plainName(one.name) === plainName(name) && one.problem === undefined)?.source : name;

        if (source === undefined) {
            return refusalWords(`What ${name} does was not told yet: read it first, then choose it. Nothing was created.`, "extension-untold", { name });
        }

        taken.push(source);
    }

    return taken;
}

/** What the adventure read last suggests, each told in the page's language; what npm did not say is asked again. */
async function sendSuggested(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const { making: { context } } = served;
    const query = asked(request, served);
    // Another window may have read another since.
    const adventure = served.adventure?.shown.id === query.adventure ? served.adventure : undefined;
    const { suggestedTold } = await import("../../commands/shared/packages/suggested.ts");
    const told = adventure === undefined ? [] : await withFiles(new FileStore(context.systemFolders), () => suggestedTold(adventure.suggests, context, query.language));

    if (adventure === undefined) {
        sendJson(response, 409, adventureAgain);
        return;
    }

    adventure.told = told;
    sendJson(response, 200, { suggested: told });
}

/** The context a campaign is made with, which tells the pages while a window of the computer asks the player's yes. */
function askingContext(served: LauncherServed): Context
{
    const { confirm } = served.making.context;

    const asks = (asking: boolean): void => {
        served.asking = asking;
        served.notify();
    };

    return {
        ...served.making.context,
        ...(confirm === undefined ? {} : {
            confirm: {
                ask: async (title, text, signal, answers) => {
                    asks(true);
                    return await confirm.ask(title, text, signal, answers).finally(() => asks(false));
                },
            },
        }),
    };
}

/** An adventure the player gives, { link } or a .zip as the request's body named by its X-File-Name: read and kept, and what it is told to the page. */
async function takeAdventure(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const given = await adventureGiven(request);

    if ("error" in given) {
        sendJson(response, 400, given);
        return;
    }

    const read = await readAdventure(given, served.making.context);

    if ("error" in read) {
        sendJson(response, 409, read);
        return;
    }

    served.adventure = read;
    sendJson(response, 200, read.shown);
}

/** What the page sends of an adventure: its link, or its file's bytes and name; or why neither. */
async function adventureGiven(request: IncomingMessage): Promise<AdventureGiven | RefusalBody>
{
    if (/^application\/json/i.test(String(request.headers["content-type"] ?? ""))) {
        const link = z.object({ link: z.string().trim().min(1).max(2000) }).strict().safeParse(await readBody(request));
        return link.success ? link.data : { error: "Send an adventure as { link }, or its .zip as the body, named by X-File-Name." };
    }

    const header = String(request.headers["x-file-name"] ?? "adventure.zip");
    const file = (decoded(header) ?? header).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").slice(0, 120) || "adventure.zip";
    const bytes = await readBytes(request, largestUpload);
    const most = String(largestUpload / 1024 / 1024);
    return bytes === undefined ? refusalWords(`The file is more than ${most} MB: no adventure is that big.`, "file-big", { size: most }) : { file, bytes };
}

/** The adventures GitHub offers, asked at most every ten minutes, or when the page asks anew. */
async function sendCatalog(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const { context, now } = served.making;
    const kept = served.catalog;
    const { fresh } = asked(request, served);

    if (kept !== undefined && !fresh && now().getTime() - kept.at < catalogLife) {
        sendJson(response, 200, kept.catalog);
        return;
    }

    const { adventureCatalog } = await import("../../commands/shared/packages/catalog.ts");
    const read = await withFiles(new FileStore(context.systemFolders), () => adventureCatalog(context, kept?.github));
    served.catalog = { at: now().getTime(), ...read };
    sendJson(response, 200, read.catalog);
}

/** The extensions npm offers, asked as the adventures are, each in the page's language where this computer has its words. */
async function sendExtensions(request: IncomingMessage, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const { context, now } = served.making;
    const { fresh, language } = asked(request, served);
    const { extensionCatalog, extensionsInLanguage } = await import("../../commands/shared/packages/catalog.ts");
    const kept = served.extensions;
    const isKept = kept !== undefined && !fresh && now().getTime() - kept.at < catalogLife;

    await withFiles(new FileStore(context.systemFolders), async () => {
        const catalog = isKept ? kept.catalog : await extensionCatalog(context);

        // One that did not answer is asked again the next time.
        if (catalog.failed.npm === undefined) {
            served.extensions = { at: isKept ? kept.at : now().getTime(), catalog };
        }

        sendJson(response, 200, { ...catalog, entries: extensionsInLanguage(catalog.entries, context, language) });
    });
}

/** What the page asks of an address it reads: the answer anew, its own language, English where it gives none that reads, and the adventure it shows, by its id. */
function asked(request: IncomingMessage, served: LauncherServed): { fresh: boolean; language: string; adventure: string; }
{
    const query = URL.parse(request.url ?? "/", `http://127.0.0.1:${served.port}`)?.searchParams;
    const language = query?.get("language") ?? "";
    return { fresh: query?.get("fresh") === "true", language: languageCode.test(language) ? language : "en", adventure: query?.get("adventure") ?? "" };
}

/**
 * What the page asks of the AI apps: a sign-in started or cancelled, an installation, an update, or a look again at each one's account. Each answers at once with the
 * hosts as they stand; how it goes on reaches the pages as a notice.
 */
function changeAccess(wish: { signIn: z.infer<typeof signInAsked>; } | { install: z.infer<typeof installAsked>; } | { update: z.infer<typeof updateAsked>; } | { hosts: true; }, response: ServerResponse, served: LauncherServed): void
{
    const access = served.access;

    if (access === undefined) {
        sendJson(response, 409, noAccess);
        return;
    }

    let refused: RefusalBody | undefined;

    if ("signIn" in wish) {
        refused = wish.signIn.cancel === true ? access.tryCancelSignIn(wish.signIn.host) : access.trySignIn(wish.signIn.host);
    } else if ("install" in wish) {
        const host = wish.install.host;
        const name = hosts[host].name;
        const there = served.hosts().find((one) => one.id === host)?.found === true;
        refused = there ? refusalWords(`${name} is on this computer already: choose it for a campaign, and play.`, "app-here", { host: name }) : access.tryInstall(host);
    } else if ("update" in wish) {
        refused = access.tryUpdate(wish.update.host);
    } else {
        access.lookAgain();
    }

    sendJson(response, refused === undefined ? 200 : 409, refused ?? { hosts: served.hosts() });
}

/**
 * Why a body was refused: what is wrong with a part of the right shape, with the code and values its issue carries, where it says something the player
 * wrote; else the shapes, which only a page that does not work is told.
 */
function refusal(body: unknown): RefusalBody
{
    const keys = Object.keys(objectOf(body));
    const part = keys.length === 1 ? parts[keys[0] ?? ""] : undefined;
    const issue = part?.safeParse((body as Record<string, unknown>)[keys[0] ?? ""]).error?.issues[0];

    if (issue?.code !== "custom") {
        return { error: shapes };
    }

    const { code, values } = (issue.params ?? {}) as { code?: string; values?: Record<string, string>; };
    return code === undefined ? { error: issue.message } : refusalWords(issue.message, code, values);
}

/** A folder the player names as a campaign of theirs: remembered when it holds one, refused when not, or when it cannot be read now. */
async function addCampaign(root: string, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const holds = holdsCampaign(root);

    if (holds !== true) {
        const words = `${root} is no campaign: a campaign's folder holds its campaign.yaml. Choose that folder, or make a new campaign.`;
        sendJson(response, 409, holds === false ? refusalWords(words, "not-a-campaign", { root }) : holds.unreadable);
        return;
    }

    rememberCampaign(served.home, root);
    served.notify();
    sendJson(response, 200, { campaigns: await served.campaigns() });
}

/**
 * A listed campaign's folder opened in the file manager or in VS Code, for the player to see or edit its files; only a folder of the list, and only a
 * folder: the file manager runs a program it is given.
 */
async function showFolder(root: string, app: FolderApp, response: ServerResponse, served: LauncherServed): Promise<void>
{
    const listed = (await served.campaigns()).some((campaign) => samePath(campaign.root, root));

    // A campaign's folder holds its campaign.yaml: a path that is a file holds none.
    if (!listed || !withFiles(new FileStore(), () => files().exists(join(root, "campaign.yaml")))) {
        sendJson(response, 409, refusalWords(`${root} is no folder of a campaign in the list: only those open from here.`, "not-listed-folder", { root }));
        return;
    }

    const opened = await served.openFolder(root, app);
    const program = app === "code" ? "VS Code" : "the file manager";
    sendJson(response, opened ? 200 : 409, opened ? {} : refusalWords(`${program} did not start: open ${root} from there yourself.`, `${app}-not-started`, { root }));
}

/** The system's window to choose a folder, one at a time: the folder chosen, a cancel, or why there is no window. */
async function pickFolder(asked: FolderAsked, response: ServerResponse, served: LauncherServed): Promise<void>
{
    if (served.picking) {
        sendJson(response, 409, refusalWords("The window to choose a folder is open already: choose the folder there, or close it first.", "folder-window-open"));
        return;
    }

    served.picking = true;

    try {
        const chosen = await served.pick(asked);

        if (chosen !== undefined && typeof chosen === "object") {
            const { refused, code, values } = chosen;
            sendJson(response, 409, { error: refused, ...(code === undefined ? {} : { code }), ...(values === undefined ? {} : { values }) });
        } else {
            sendJson(response, 200, chosen === undefined ? { cancelled: true } : { folder: chosen });
        }
    } finally {
        served.picking = false;
    }
}

/**
 * The portrait of a listed campaign's player character, by the name its address gives it: only a file the list named, read as a picture by what its bytes
 * are, and running nothing, even an SVG opened by itself.
 */
function sendPortrait(name: string, request: IncomingMessage, response: ServerResponse, served: LauncherServed): void
{
    const file = served.portraits.get(name);
    const picture = file === undefined ? undefined : withFiles(new FileStore(), () => readImage(file));

    if (picture === undefined || "problem" in picture) {
        send(response, 404, "text/plain; charset=utf-8", "There is no such portrait: the list names the portraits of its campaigns.");
        return;
    }

    sendTagged(request, response, Buffer.from(picture.bytes), { "Content-Type": pictureTypes[picture.extension], "Content-Security-Policy": picturePolicy });
}

const pictureTypes: Record<ImageExtension, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

/** A page that listens for the list's changes, until it closes. */
function listen(response: ServerResponse, served: LauncherServed): void
{
    response.writeHead(200, { ...securityHeaders, "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    response.write(": listening\n\n");
    served.pages.add(response);
    response.on("close", () => served.pages.delete(response));
}

/** The game systems a new campaign may play: those on this computer, then ours it lacks, which making the campaign installs where npm is there to do it (D-513 (1)). */
function offeredSystems(context: Context, language: string): { name: string; title: string; install?: true; levelless?: true; }[]
{
    const here = withFiles(
        new FileStore(),
        () => readableSystems(context.systemFolders).map((system) => ({ name: system.name, title: systemTitle(system, language), ...(system.progression?.level === undefined ? { levelless: true as const } : {}) })),
    );
    const lacking = context.packages === undefined ? [] : ourSystems.filter((ours) => !here.some((system) => comparableText(system.name) === comparableText(ours.name)));
    return [...here, ...lacking.map((ours) => ({ name: ours.name, title: ours.title, install: true as const }))];
}

/** What a game system is, in the page's language where its words say it. */
function systemTitle({ folder, title }: { folder: string; title: string; }, language: string): string
{
    try {
        return systemWords(folder, language)?.words[title] ?? title;
    } catch {
        return title;
    }
}

/** The languages the page is written in: English, and each its built page ships. */
function pageLanguages(page: string): string[]
{
    const shipped = withFiles(new FileStore(), () => files().entries(join(page, "i18n")).filter((entry) => !entry.isFolder && entry.name.endsWith(".json")).map((entry) => entry.name.slice(0, -".json".length)));
    return ["en", ...shipped.filter((code) => code !== "en").sort()];
}
