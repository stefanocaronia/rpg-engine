// A package's code loaded anew while the engine runs. Node keeps each module by its address until the process ends: a package installed again under a new
// address would run its new entry over the other files of its first load. A hook gives the entry's query to every file of its folder the entry imports.
import { realpathSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

// The folders whose files take the query of the file of theirs that imports them, by their addresses ending in a slash.
const folders = new Set<string>();
let hooked = false;

/**
 * Imports the module at `address`, a file of `folder` whose query makes its address new, with every file of `folder` it imports, however deep, under the
 * same query: a new query loads the whole package anew.
 */
export function importAnew(address: string, folder: string): Promise<{ default?: unknown; }>
{
    hookOnce();
    // Node resolves a file by its real path (macOS keeps its temporary folders under a link), so the folder counts by both.
    folders.add(folderAddress(folder));
    folders.add(folderAddress(realpathSync(folder)));
    return import(address) as Promise<{ default?: unknown; }>;
}

function hookOnce(): void
{
    if (hooked) {
        return;
    }

    hooked = true;
    registerHooks({
        resolve: (specifier, context, nextResolve) => {
            const resolved = nextResolve(specifier, context);
            const parent = context.parentURL;
            const query = parent === undefined ? "" : new URL(parent).search;

            if (parent === undefined || query === "" || !resolved.url.startsWith("file:") || resolved.url.includes("?")) {
                return resolved;
            }

            const inside = [...folders].some((folder) => parent.startsWith(folder) && resolved.url.startsWith(folder));
            return inside ? { ...resolved, url: `${resolved.url}${query}` } : resolved;
        },
    });
}

function folderAddress(folder: string): string
{
    const address = pathToFileURL(folder).href;
    return address.endsWith("/") ? address : `${address}/`;
}
