import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import type { Context } from "../../../../core/context.ts";
import { realPath } from "../../../../core/files.ts";
import type { PackageCode, PackageEntry } from "../../../../core/packages/api.ts";
import { importAnew } from "../../../../core/reload.ts";
import { files } from "../../../../core/store.ts";
import type { CodePackage, Extension } from "../../../../extensions/index.ts";
import { givenCode, systemHasCode } from "../../../../systems/index.ts";
import { runsCode } from "../extensions.ts";
import { isExtension } from "./package.ts";

/** Tells the loader npm has just installed: code installed again at the same version is read anew. */
export function packagesInstalled(): void
{
    installs += 1;
}

/**
 * The code of a package, when it may run (D-441, D-514): an extension's module's default export, given the kit, loaded as it is first needed; a game system's
 * as the engine loaded it when it started. It throws why a system's code is not there.
 */
export async function packageCode(code: CodePackage, context: Context): Promise<PackageCode | undefined>
{
    if (isExtension(code)) {
        return await extensionCode(code);
    }

    const loaded = context.systemCode?.[code.name];

    // What broke it, without the fix the master reads after a change: the problem says its own.
    if (loaded !== undefined && "problem" in loaded) {
        throw new Error(loaded.problem);
    }

    const state = systemCode(code, context);

    if (typeof state === "string") {
        throw new Error(`it ${state}`);
    }

    return state;
}

/**
 * A package's code as loaded already, for the hooks the commands call at once (D-448, D-514): its code, or why it is not there; undefined where it brings none
 * or does not run. An extension's is there once its import has ended, as an entry starts or as its commands were read; one whose commands are refused is not.
 */
export function loadedCode(code: CodePackage, context: Context): PackageCode | string | undefined
{
    if (!isExtension(code)) {
        return systemCode(code, context);
    }

    const url = extensionAddress(code);
    const left = refused.get(codeKey(code));

    if (url === undefined) {
        return undefined;
    }

    return left !== undefined ? `is left out (${left}): validate says how to fix it` : ready.get(url) ?? `is not loaded yet: ${loadAgain(context)}`;
}

/** Whether a package's code is refused, as another's without the player's yes, one made for another API or with commands refused: said once, not at each call. */
export function codeRefused(code: CodePackage, context: Context): boolean
{
    const loaded = context.systemCode?.[code.name];
    return isExtension(code) ? refused.has(codeKey(code)) : loaded !== undefined && "refused" in loaded;
}

/** Why an extension's code is left out, its commands refused or its import failed, once it was loaded; undefined when it is not, or not loaded yet. */
export function extensionCodeRefusal(extension: Extension): string | undefined
{
    return refused.get(codeKey(extension));
}

/** Leaves a package's code out, its hooks too, for this reason; without one, takes it back in. */
export function leaveOut(code: CodePackage, why: string | undefined): void
{
    if (why === undefined) {
        refused.delete(codeKey(code));
    } else {
        refused.set(codeKey(code), why);
    }
}

// The code of each extension, by its file and version, loaded once for the process: an import is never undone, a new version is another. What each gave,
// once loaded, is kept apart too, for the hooks the commands call at once.
const loaded = new Map<string, Promise<PackageCode | undefined>>();

const ready = new Map<string, PackageCode>();

// Why the code of a package at a version and its installs is left out, as its commands are refused: its hooks are not called.
const refused = new Map<string, string>();

let installs = 0;

/** A package at its version and the installs so far, as what is kept of its code is keyed. */
export function codeKey(code: CodePackage): string
{
    return `${code.package}@${code.version}#${installs}`;
}

/** An extension's code, when it may run (D-441): its module's default export, given the kit; where the engine runs from its source, as in the tests, from its own. */
function extensionCode(extension: Extension): Promise<PackageCode | undefined>
{
    const url = extensionAddress(extension);

    if (url === undefined) {
        return Promise.resolve(undefined);
    }

    const code = loaded.get(url) ?? importAnew(url, realPath(extension.folder)).then((module: { default?: unknown; }) => {
        if (typeof module.default !== "function") {
            throw new Error(`its code, ${url.replace(/\?.*$/, "")}, has no default export that gives its commands`);
        }

        const given = givenCode((module.default as PackageEntry)({ z }), fileURLToPath(url.replace(/\?.*$/, "")));
        ready.set(url, given);
        return given;
    });
    loaded.set(url, code);
    return code;
}

/**
 * A system's code as the engine loaded it, or why it is not there: not loaded, loaded at another version than the one installed now, refused or broken; undefined
 * when it brings none.
 */
function systemCode(code: CodePackage, context: Context): PackageCode | string | undefined
{
    if (!systemHasCode(code.folder)) {
        return undefined;
    }

    const loaded = context.systemCode?.[code.name];

    if (loaded === undefined) {
        return `is not loaded: ${loadAgain(context)}`;
    }

    if (loaded.version !== undefined && loaded.version !== code.version) {
        return `is loaded at version ${loaded.version}, and ${code.version} is installed now: ${loadAgain(context)}`;
    }

    if ("refused" in loaded) {
        return loaded.refused;
    }

    if (!("problem" in loaded)) {
        return loaded.code as PackageCode;
    }

    // A table does not end for code that cannot load: started again before the fix, it would end again.
    const again = context.codeOutdated === undefined ? "start the MCP server again" : "start the campaign's table again once it ended, as it does after a while with no chat and no page";
    return `cannot load (${loaded.problem}): install it again with package install ${code.name}, or run npm run build in its repository, then ${again}`;
}

/**
 * What loads a package's code again, the code on disk being another than the one this process loaded: a new server, as for a new chat; at a campaign's table,
 * which keeps its code for every chat, the table started again, which it is told so that it ends once no call runs (D-582).
 */
function loadAgain(context: Context): string
{
    if (context.codeOutdated === undefined) {
        return "start the MCP server again (/mcp in Claude Code), or open a new chat";
    }

    context.codeOutdated();
    // The dashboard's chat sends the player nowhere: the page offers to open the campaign again once its table ended (D-658).
    return "the campaign's table ends by itself once no call is running, and its page then offers the player to open the campaign again, which loads it: "
        + "tell them so in one line out of the game, naming no command";
}

/** The address an extension's code is imported from, for its version and the installs so far; undefined when its code does not run. */
function extensionAddress(extension: Extension): string | undefined
{
    const source = join(extension.folder, "src", "index.ts");
    const entry = !runsCode(extension) ? undefined : import.meta.url.endsWith(".ts") && files().exists(source) ? source : extension.code;
    // By its real path, as Node would resolve it: a package linked from a folder of the player's is read from that folder, its own settings beside it.
    return entry === undefined ? undefined : `${pathToFileURL(realPath(entry)).href}?v=${encodeURIComponent(extension.version)}&installs=${installs}`;
}
