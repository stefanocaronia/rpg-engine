// What went wrong reading an adventure or making a campaign, as the launcher's page says it: the system's errors told plainly, and the engine's refusals with a
// code of the launcher's own where its page has other things to do than a campaign's.
import { type RefusalBody, refusalBody, refusalWords } from "../../core/refusal.ts";

/**
 * What went wrong making a campaign, in words that say what to do: the engine's own refusals as they are, with their code where they have one; the system's
 * errors told plainly, never in its own words, each with its code.
 */
export function inWords(error: unknown, folder: string): RefusalBody
{
    const failed = error as NodeJS.ErrnoException | undefined;

    if (typeof failed?.syscall !== "string") {
        return refusalBody(error);
    }

    const [code, why] = failed.code === "ENOTDIR" || failed.code === "EEXIST"
        ? ["make-path-file", "a part of that path is a file, not a folder"] as const
        : failed.code === "EACCES" || failed.code === "EPERM"
        ? ["make-not-allowed", "this computer does not let RPG Engine write there"] as const
        : failed.code === "ENOSPC"
        ? ["make-disk-full", "its disk is full"] as const
        : failed.code === "EROFS"
        ? ["make-read-only", "its disk cannot be written"] as const
        : failed.code === "ENAMETOOLONG"
        ? ["make-path-long", "its path is too long for this computer"] as const
        : failed.code === "ENOENT"
        ? ["make-disk-gone", "its disk is not there"] as const
        : ["make-away", "its disk or its network share does not answer"] as const;
    return refusalWords(`The campaign could not be made in ${folder}: ${why}. Choose another folder, such as one in your home.`, code, { folder });
}

/** What a refusal is about: an adventure being read, then played; an extension the adventure needs, or one the player chose; or the campaign itself. */
export type Part = "reading" | "adventure" | "needed" | "chosen" | "campaign";

// The engine's refusals with a code of the launcher's own.
const ownCodes: Record<string, string> = {
    "not-package": "no-adventure",
    "not-adventure": "no-adventure",
    "archive-unread": "no-adventure",
    "document": "adventure-document",
    "engine-too-old": "part-engine",
    "npm-failed": "part-away",
    // In a campaign with nothing else in it, what its pages get wrong is its author's to mend.
    "adventure-names": "adventure-unplayable",
    "adventure-things": "adventure-unplayable",
    "adventure-layers": "adventure-unplayable",
};

// Those of the player's yes to an extension, which they may leave out only where they chose it.
const yesCodes: Record<"needed" | "chosen", Record<string, string>> = {
    needed: { "declined": "adventure-declined", "no-window": "adventure-no-window" },
    chosen: { "declined": "extension-declined", "no-window": "extension-no-window" },
};

// A refusal without a code of the engine's, which only the author of the part can mend; the campaign's own stays as it came.
const unmendable: Partial<Record<Part, string>> = { reading: "adventure-unread", adventure: "adventure-unplayable", needed: "extension-unusable", chosen: "extension-unusable" };

/** Why a part, by its name, kept a campaign from being made in `root`, or an adventure from being read. */
export function whyNot(error: unknown, name: string, part: Part, root?: string): RefusalBody
{
    if (error instanceof Error && error.name === "AbortError") {
        return refusalWords("It was stopped before the campaign was made: nothing was created.", "making-stopped");
    }

    if (root !== undefined && typeof (error as NodeJS.ErrnoException | undefined)?.syscall === "string") {
        return inWords(error, root);
    }

    const { error: words, code, values } = refusalBody(error);
    const yes = part === "needed" || part === "chosen" ? yesCodes[part] : {};
    const own = code === undefined ? unmendable[part] : yes[code] ?? ownCodes[code] ?? code;
    return own === undefined ? { error: words } : refusalWords(words, own, { name, why: words.replace(/\s*Nothing changed\.$/, ""), ...values });
}
