// A file of a package of data alone, as its file at the top names it: only one of its folder, by real paths, written with its case as on disk, so that a
// package made on Windows or macOS reads the same on Linux.
import { join } from "node:path";
import { realPath } from "../files.ts";
import { files, isInside } from "../store.ts";

/** The real path of a file of a package's folder, only when it is one, inside it, links resolved, and written as the disk writes it; else undefined. */
export function packageFile(folder: string, name: string): string | undefined
{
    const parts = name.split(/[\\/]/).filter((part) => part !== "" && part !== ".");

    if (parts.length === 0 || parts.includes("..") || !writtenAsIs(folder, parts)) {
        return undefined;
    }

    const inside = realPath(folder);
    const path = realPath(join(folder, ...parts));
    return isInside(inside, path) && files().size(path) !== undefined ? path : undefined;
}

/** Whether each part of a name is a name in its folder as written, its case too. */
function writtenAsIs(folder: string, parts: string[]): boolean
{
    let at = folder;

    for (const part of parts) {
        if (!files().entries(at).some((entry) => entry.name === part)) {
            return false;
        }

        at = join(at, part);
    }

    return true;
}
