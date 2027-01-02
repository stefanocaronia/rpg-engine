import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { z } from "zod";
import { readTextSetting, requireCampaign } from "../../../campaign/index.ts";
import { installDataPackage, zipDataPackage } from "../../../commands/package/data.ts";
import { isInstalledPackage } from "../../../commands/package/here.ts";
import { adventureText, packageCommand } from "../../../commands/package/package.ts";
import { installedAdventures, sameExtension } from "../../../commands/shared/books/adventures.ts";
import { campaignSystem } from "../../../commands/shared/campaign/world.ts";
import { catalog } from "../../../commands/shared/packages/catalog.ts";
import { listedExtensions } from "../../../commands/shared/packages/extensions.ts";
import { suggestedTold } from "../../../commands/shared/packages/suggested.ts";
import { newerPackages } from "../../../commands/shared/packages/updates.ts";
import { packagesFolder } from "../../../core/context.ts";
import { files, withFiles } from "../../../core/store.ts";
import { extensionWords, findExtension } from "../../../extensions/index.ts";
import { readableSystems } from "../../../systems/index.ts";
import { decoded, readBody, readBytes, sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";
import { packageWork } from "./work.ts";

// How long the catalog is kept before npm and GitHub are asked again.
const catalogLife = 10 * 60 * 1000;

// The largest .zip the page sends for an adventure: far more than one holds, far less than the engine reads of a package.
const largestUpload = 100 * 1024 * 1024;

/**
 * The packages as the page shows them (D-475): the game system, those on this computer with whether the campaign uses them, those it lists and lacks, what npm
 * has when asked, and the one the player is working on now.
 */
export async function packagesNow(response: ServerResponse, served: Served, npm: boolean): Promise<void>
{
    try {
        await served.session.ready();
        const shown = await withFiles(served.session, async () => {
            const root = requireCampaign(served.context.folder);
            const system = campaignSystem(root, served.context);
            const list = await packageCommand.run(packageCommand.input.parse({ action: "list" }), served.context);
            const available = npm ? await packageCommand.run(packageCommand.input.parse({ action: "available" }), served.context) : undefined;
            return {
                system: system === undefined ? null : { name: system.name, title: system.title },
                // The other systems of this computer, for a new campaign: a campaign's own is chosen in its setup (D-475).
                otherSystems: readableSystems(served.context.systemFolders).filter((other) => other.name !== system?.name).map((other) => ({ name: other.name, title: other.title })),
                ...(list.kind === "list"
                    ? {
                        installed: inLanguage(list.installed, served, readTextSetting(root, "language")),
                        missing: list.missing,
                        adventures: list.adventures,
                        systems: list.systems,
                        languages: list.languages,
                        themes: list.themes,
                        avatars: list.avatars,
                    }
                    : {}),
                ...(available?.kind === "available" ? { available: available.packages, ...(available.failed === undefined ? {} : { failed: available.failed }) } : {}),
                ...(served.packageWork === undefined ? {} : { working: served.packageWork }),
            };
        });
        sendJson(response, 200, shown);
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/**
 * A package the player updates, takes out of the campaign or off this computer on the page (D-475, D-485), as package does with the player as who did it; the
 * master hears of it at the head of their next call. One not ours is updated with the player's yes in a window of their computer, never the page's click (D-478).
 */
export async function changePackage(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ action: z.enum(["update", "remove", "uninstall"]), name: z.string().trim().min(1).max(214) }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send what to do with which package: { action: update, remove or uninstall, name }." });
        return;
    }

    const { action, name } = parsed.data;

    // The page updates or takes away only what this computer has: it never brings a package new to it, nor its window, by these (D-510).
    if (!isInstalledPackage(served.context, name)) {
        sendJson(response, 400, { error: `${name} is not installed on this computer: add a package from the Packages page, where you choose it.`, code: "not-here", values: { name } });
        return;
    }

    const done = action === "update" ? "updated" : action === "remove" ? "took out of the campaign" : "uninstalled";
    await packageWork(response, served, name, action, async (context) => {
        const result = await packageCommand.run(packageCommand.input.parse({ action: action === "update" ? "install" : action, name }), context);
        return { kind: result.kind, news: `The player, on the dashboard, ${done} ${name}: ${packageCommand.format(result)}` };
    });
}

/**
 * Something the player adds on the page (D-485 (1)): a .zip or a .tgz as the request's body, named by its X-File-Name, or { source }: a link, an npm name or a
 * folder of this computer. The engine tells the kind by what it holds; a .zip, an adventure, a theme, an avatar or a language, is read in memory, a .tgz kept in the
 * player's data folder while npm installs it.
 */
export async function addPackage(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const json = /^application\/json/i.test(String(request.headers["content-type"] ?? ""));
    const given = json ? z.object({ source: z.string().trim().min(1).max(2000) }).strict().safeParse(await readBody(request)) : undefined;
    const file = fileName(String(request.headers["x-file-name"] ?? "package.zip")).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").slice(0, 120) || "package.zip";
    const bytes = json ? undefined : await readBytes(request, largestUpload);

    if (given?.success === false) {
        sendJson(response, 400, { error: "Send what to add: { source }, a link, an npm name or a folder of this computer; or a .zip or a .tgz as the body." });
        return;
    }

    if (!json && bytes === undefined) {
        sendJson(response, 413, { error: `The file is more than ${largestUpload / 1024 / 1024} MB: no package is that big.`, code: "file-big", values: { size: String(largestUpload / 1024 / 1024) } });
        return;
    }

    if (bytes !== undefined && !/\.(zip|tgz|tar\.gz)$/i.test(file)) {
        sendJson(response, 400, {
            error: `${file} is neither a .zip nor a .tgz: an adventure, a theme, an avatar or a language comes as a .zip; an extension, a game system or a language from npm as a .tgz.`,
            code: "file-kind",
            values: { name: file },
        });
        return;
    }

    const source = given?.success === true ? given.data.source : file;
    await packageWork(response, served, source, "add", async (context) => {
        if (bytes !== undefined && /\.zip$/i.test(file)) {
            const result = await installDataPackage(requireCampaign(context.folder), context, zipDataPackage(bytes, file, file), file);
            const said = result.kind === "adventure-installed" ? `an adventure: ${adventureText(result)}` : `${file}: ${packageCommand.format(result)}`;
            return { kind: kindOf(result.kind), news: `The player, on the dashboard, added ${said}` };
        }

        const kept = bytes === undefined ? undefined : join(served.context.home ?? packagesFolder(), "uploads", file);

        try {
            if (kept !== undefined && bytes !== undefined) {
                files().writeBytes(kept, bytes);
            }

            const result = await packageCommand.run(packageCommand.input.parse({ action: "install", name: kept ?? source }), context);
            // How an adventure of the campaign had it set, for the page to say.
            const suggested = result.kind === "installed" && result.suggested !== undefined ? { answer: { suggested: { by: result.suggested.by, set: result.suggested.set } } } : {};
            return { kind: kindOf(result.kind), news: `The player, on the dashboard, added ${bytes === undefined ? source : file}: ${packageCommand.format(result)}`, ...suggested };
        } finally {
            if (kept !== undefined) {
                files().remove(kept);
            }
        }
    });
}

/** What the page may add (D-485, D-486), from npm and GitHub, read again at most every ten minutes, or when the page asks it fresh. */
export async function catalogNow(response: ServerResponse, served: Served, fresh: boolean): Promise<void>
{
    const kept = served.catalog;

    if (kept !== undefined && !fresh && served.context.now().getTime() - kept.at < catalogLife) {
        sendJson(response, 200, kept.catalog);
        return;
    }

    try {
        await served.session.ready();
        const read = await withFiles(served.session, () => catalog(requireCampaign(served.context.folder), served.context, kept?.github));
        served.catalog = { at: served.context.now().getTime(), ...read };
        sendJson(response, 200, read.catalog);
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/** The extensions the campaign's adventures suggest and it has not, each told before the player adds it (ADV-11), with who suggests it; kept until the campaign has others. */
export async function suggestedNow(response: ServerResponse, served: Served): Promise<void>
{
    try {
        await served.session.ready();
        const suggested = await withFiles(served.session, async () => {
            const root = requireCampaign(served.context.folder);
            const listed = Object.keys(listedExtensions(root));
            const asked = installedAdventures(root).map(({ title, suggests }) => ({ by: title, suggests: Object.fromEntries(Object.entries(suggests ?? {}).filter(([name]) => !listed.some((one) => sameExtension(one, name)))) }));
            const language = readTextSetting(root, "language") ?? "en";
            const key = JSON.stringify([asked, language]);

            if (served.suggested?.key === key) {
                return served.suggested.told;
            }

            const told = (await Promise.all(asked.map(async ({ by, suggests }) => (await suggestedTold(suggests, served.context, language)).map((one) => ({ ...one, by }))))).flat();

            // What npm did not say is asked again the next time.
            if (!told.some((one) => one.problem?.code === "away")) {
                served.suggested = { key, told };
            }

            return told;
        });
        sendJson(response, 200, { suggested });
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/** The campaign's packages npm has a newer version of, for the dot on Packages: npm asked at most once a day, as for the master (D-569), the versions here read now. */
export async function packageUpdatesNow(response: ServerResponse, served: Served): Promise<void>
{
    try {
        await served.session.ready();
        const newer = await withFiles(served.session, () => newerPackages(requireCampaign(served.context.folder), served.context));
        sendJson(response, 200, { newer: newer.map((one) => one.name) });
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/** The extensions on this computer with their title and about in the campaign's language, where their words give them (D-502). */
function inLanguage<Installed extends { package: string; title?: string; about?: string; }>(installed: Installed[], served: Served, language: string | undefined): Installed[]
{
    return installed.map((one) => {
        if (language === undefined || one.title === undefined) {
            return one;
        }

        try {
            const extension = findExtension(served.context.extensionFolders ?? [], one.package);
            const words = extension === undefined || extension.language.split("-")[0] === language.split("-")[0] ? undefined : extensionWords(extension.folder, language);
            return { ...one, ...(words?.title === undefined ? {} : { title: words.title }), ...(words?.about === undefined ? {} : { about: words.about }) };
        } catch {
            return one;
        }
    });
}

/** The kind of package a result of package install says it installed. */
function kindOf(result: string): string
{
    const kinds: Record<string, string> = { "adventure-installed": "adventure", "system-installed": "system", "language-installed": "language", "theme-installed": "theme", "avatar-installed": "avatar" };
    return kinds[result] ?? "extension";
}

/** A file's name as the page sends it, encoded for a header; as it is when it does not decode. */
function fileName(header: string): string
{
    return decoded(header) ?? header;
}
