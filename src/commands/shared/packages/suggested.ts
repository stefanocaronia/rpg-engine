// The extensions an adventure suggests, told to the player before they take one (ADV-11, D-682): the author's why, and what the package itself says it does and
// what comes of the settings it is given, read from the package before it is installed. One that cannot be read is never offered: why, in its place.
import { join } from "node:path";
import type { SuggestedExtension } from "../../../adventures/index.ts";
import type { Context, PackageInfo } from "../../../core/context.ts";
import { apiProblem } from "../../../core/packages/declarations.ts";
import { files } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { isNewerVersion } from "../../../core/version.ts";
import { type DeclaredExtension, declaredFiles, declaredIn, installedExtensions, readExtension, shortName, wordIn } from "../../../extensions/index.ts";
import { isPackageName, isVerified, type PackageOrigin, packageOrigin, verifiedScope } from "../../../packages/index.ts";

/** Why a suggested extension is not offered: npm does not answer, or has none of that name; what it has is older than asked, needs a newer engine, or does not say what it does. */
export type SuggestedProblem = { code: "away" | "missing" | "engine" | "unread"; } | { code: "old"; version: string; has: string; };

/** A suggested extension as the player reads it before taking it. */
export interface SuggestedTold extends Partial<PackageOrigin>
{
    /** The extension's name without whose it is, in the reader's words where it has them. */
    title: string;
    /** Its name as the adventure gives it. */
    name: string;
    why: string;
    /** What its author adds to know first. */
    note?: string;
    /** What package install takes, at the version told here: never another that says something else. */
    source?: string;
    /** What it does, in the package's words. */
    about?: string;
    /** The game system it is for, when it is for one. */
    system?: string;
    /** Whether the player's yes is asked in a window of their computer, as it is not ours. */
    asks?: true;
    /** How it comes set: each setting with its value, as the reader reads it; one it has not, or a value it does not take, is none of them. */
    sets: { setting: string; value: string; shown: string; }[];
    /** What the package says to the player of each of those values, as what it sends out of their computer. */
    says: string[];
    problem?: SuggestedProblem;
}

/** The extensions an adventure suggests, each told in a language, read side by side. */
export async function suggestedTold(suggests: Record<string, SuggestedExtension>, context: Context, language: string): Promise<SuggestedTold[]>
{
    return await Promise.all(Object.entries(suggests).map(([name, suggestion]) => told(name, suggestion, context, language)));
}

async function told(name: string, { version, why, note, settings = {} }: SuggestedExtension, context: Context, language: string): Promise<SuggestedTold>
{
    const shown = { title: shortName(name), name, why, ...(note === undefined ? {} : { note }), sets: [], says: [] };
    const found = await onNpm(name, context);

    if (!("name" in found)) {
        return { ...shown, problem: found };
    }

    const origin = packageOrigin({ by: "npm", name: found.name, linked: false, author: found.author });
    const known = { ...shown, ...origin, ...(found.system === undefined ? {} : { system: found.system }) };
    const problem = versionProblem(found, version);

    if (problem !== undefined) {
        return { ...known, problem };
    }

    const texts = await textsOf(found, context, language);
    const declared = texts === undefined ? undefined : declaredIn(texts, language);

    if (declared === undefined) {
        return { ...known, problem: { code: texts === undefined ? "away" : "unread" } };
    }

    const { words, about, needs } = declared;
    const values = presets(declared, shortName(found.name), settings);
    return {
        ...known,
        title: wordIn(words, shortName(found.name)),
        about: words?.about ?? about,
        source: `${found.name}@${found.version}`,
        ...(needs.system === undefined ? {} : { system: needs.system }),
        ...(isVerified(found.name, false) ? {} : { asks: true as const }),
        sets: values.map(({ setting, value, own }) => ({ setting, value, shown: own ? value : wordIn(words, value) })),
        says: values.flatMap(({ player }) => (player === undefined ? [] : [wordIn(words, player)])),
    };
}

/** The package of this name npm has: one by its name alone is ours where npm has ours, else another's, never taken for ours. */
async function onNpm(name: string, context: Context): Promise<PackageInfo | SuggestedProblem>
{
    if (!isPackageName(name)) {
        return { code: "missing" };
    }

    for (const one of name.startsWith("@") ? [name] : [`${verifiedScope}${name}`, name]) {
        const found = await context.packages?.describe(one) ?? { failed: "npm is not asked here" };

        if (!("failed" in found)) {
            return found.kind === "extension" ? found : { code: "missing" };
        }

        if (found.missing !== true) {
            return { code: "away" };
        }
    }

    return { code: "missing" };
}

/** Why the version this engine would install is not the one suggested. */
function versionProblem(found: PackageInfo, lowest: string): SuggestedProblem | undefined
{
    if (apiProblem(found.api, "extension") !== undefined) {
        return { code: "engine" };
    }

    if (!isNewerVersion(lowest, found.version)) {
        return undefined;
    }

    // A later version is there, made for a newer engine than this.
    return found.newer !== undefined && !isNewerVersion(lowest, found.newer.version) ? { code: "engine" } : { code: "old", version: lowest, has: found.version };
}

/** The texts a package says what it does in: from the copy of that version npm put on this computer, else from npm, nothing installed; undefined where they cannot be read. */
async function textsOf({ name, version }: PackageInfo, context: Context, language: string): Promise<Record<string, string> | undefined>
{
    const here = installedExtensions(context.extensionFolders ?? []).find((one) => one.package === name);
    const wanted = declaredFiles(language);

    try {
        const copy = here === undefined ? undefined : readExtension(here.folder);

        if (copy !== undefined && copy.version === version && !copy.linked) {
            const paths = ["extension.yaml", ...files().files(join(copy.folder, "words"), () => true).map((path) => `words/${path.split(/[\\/]/).at(-1) ?? ""}`)].filter(wanted);
            return Object.fromEntries(paths.map((path) => [path, files().text(join(copy.folder, ...path.split("/"))) ?? ""]));
        }
    } catch {
        // A copy that does not read is installed anew: npm's own says it.
    }

    const read = await context.packages?.texts?.(name, version, wanted);
    return read === undefined || "failed" in read ? undefined : read.texts;
}

/** A setting as it comes set: what the package says to the player of its value; `own`, words of the author's that no language changes, as a town's name. */
interface Preset
{
    setting: string;
    value: string;
    player?: string;
    own: boolean;
}

/** The settings suggested that the extension has and takes. */
function presets({ settings }: DeclaredExtension, name: string, suggested: Record<string, string>): Preset[]
{
    const same = (one: string, other: string): boolean => comparableText(one) === comparableText(other);
    return Object.entries(suggested).filter(([setting]) => comparableText(setting).startsWith(`${comparableText(name)}-`)).flatMap(([setting, value]): Preset[] => {
        const declared = Object.entries(settings).find(([one]) => same(one, setting))?.[1];

        if (typeof declared?.text === "number") {
            return value.length <= declared.text ? [{ setting, value, own: true }] : [];
        }

        const [, meaning] = Object.entries(declared ?? {}).find(([one, means]) => typeof means === "object" && means !== null && same(one, value)) ?? [];
        const player = (meaning as { player?: unknown; } | undefined)?.player;
        return meaning === undefined ? [] : [{ setting, value, own: false, ...(typeof player === "string" ? { player } : {}) }];
    });
}
