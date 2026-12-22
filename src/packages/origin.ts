// Whose a package is, as the dashboard's Packages page says it: one answer for every kind of package, from npm, from a link or from this computer.
import { getRepository } from "../core/version.ts";
import { gitHubPlace, isVerified } from "./npm.ts";

// Control characters and those that turn the order of a text, which in a name could hide or turn the words after it.
const hiding = /[\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu;
const longestAuthor = 60;

/** RPG Engine's own; the community's, by someone else on npm or behind a link; or local, from a folder or a file of the player's computer. */
export type PackageFrom = "engine" | "community" | "local";

/** Whose a package is, and who made it, when known. */
export interface PackageOrigin
{
    from: PackageFrom;
    author?: string;
}

/**
 * How a package came: shipped with the engine; npm's, by its name, with whether npm installed it from a folder or a .tgz; or of data alone, by the link or the
 * path it was added from. The author is as its own files write it, a package.json's in any of its forms.
 */
export type PackageCame =
    | { by: "engine"; }
    | { by: "npm"; name: string; linked: boolean; author?: unknown; }
    | { by: "data"; source: string | undefined; author?: unknown; };

/**
 * Whose a package is. What npm gives is ours by our scope alone; data alone, which runs no code, is ours when it comes from a GitHub repository of the owner
 * of the engine's own. It only names whose it is: when the player is asked before code runs stays with isVerified.
 */
export function packageOrigin(came: PackageCame): PackageOrigin
{
    if (came.by === "engine") {
        return { from: "engine" };
    }

    if (came.by === "npm") {
        return { from: came.linked ? "local" : isVerified(came.name, false) ? "engine" : "community", ...authorField(came.author) };
    }

    // Anything but a link is the path of a folder or a .zip, or the name of a file given on the page.
    if (came.source !== undefined && !/^https?:\/\//i.test(came.source)) {
        return { from: "local", ...authorField(came.author) };
    }

    const owner = came.source === undefined ? undefined : gitHubPlace(came.source.replace(/(\/tree\/|[?#]).*$/, ""))?.owner;
    // One commit by its hash may be a fork's, which GitHub serves under the repository it was forked from: never ours by the owner alone.
    const commit = came.source !== undefined && /\/tree\/[0-9a-f]{7,40}\/?(?:[#?].*)?$/i.test(came.source);
    const ours = owner !== undefined && !commit && owner.toLowerCase() === engineOwner()?.toLowerCase();
    return { from: ours ? "engine" : "community", ...authorField(authorName(came.author) ?? owner) };
}

/** Who made a package as a field; none when it is not known. */
function authorField(author: unknown): { author?: string; }
{
    const name = authorName(author);
    return name === undefined ? {} : { author: name };
}

/** An author's name alone, in one short line, without the email and the site a package.json may write after it; undefined when that leaves nothing. */
function authorName(author: unknown): string | undefined
{
    const written = typeof author === "object" && author !== null ? (author as { name?: unknown; }).name : author;
    const name = typeof written === "string" ? written.replace(/\s*[<(].*$/s, "").replace(hiding, " ").trim() : "";
    return name === "" ? undefined : name.length <= longestAuthor ? name : `${name.slice(0, longestAuthor - 1)}…`;
}

/** The owner on GitHub of the engine's own repository, by its package.json. */
function engineOwner(): string | undefined
{
    return gitHubPlace(getRepository())?.owner;
}
