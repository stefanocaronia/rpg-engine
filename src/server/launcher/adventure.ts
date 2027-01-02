// An adventure read from the launcher, whole, from a link or a .zip, and told to the player before a campaign is made for it: its title, its game and what it
// installs. The commands load only then: the launcher starts without them.
import { randomUUID } from "node:crypto";
import { type AdventureManifest, readAdventureEntries, type SuggestedExtension } from "../../adventures/index.ts";
import type { DataPackage } from "../../commands/package/data.ts";
import type { SuggestedTold } from "../../commands/shared/packages/suggested.ts";
import type { Context } from "../../core/context.ts";
import { ourSystems } from "../../core/packages/declarations.ts";
import { Refusal, type RefusalBody } from "../../core/refusal.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { shortName } from "../../extensions/index.ts";
import { isLocalSpec, isPackageName, isVerified, verifiedScope } from "../../packages/index.ts";
import { readableSystems } from "../../systems/index.ts";
import { whyNot } from "./refused.ts";

/** An adventure as the launcher's page shows it before it is played: what its author says of it, and what playing it needs. */
export interface AdventureShown
{
    /** What the page plays it by: the launcher keeps the last one read. */
    id: string;
    title: string;
    about: string;
    language: string;
    version: string;
    author?: string;
    levels?: string;
    length?: string;
    party?: string;
    content: string[];
    /** The game system it is played with, `install` where this computer lacks it and npm gives it; none where its player chooses one. */
    system?: { name: string; title: string; install?: true; };
    /** The extensions it needs, `asks` for one not ours, which the player says yes to in a window of their computer. */
    extensions: { name: string; asks: boolean; }[];
    /** The extensions its author suggests, each with why (ADV-11): what they do is told apart, as it takes npm some time. */
    suggests: { name: string; why: string; note?: string; }[];
}

/** An adventure read and kept until the player plays it: what was shown is what is installed. */
export interface AdventureRead
{
    shown: AdventureShown;
    data: DataPackage;
    /** Where it came from, as the campaign's log keeps it. */
    from: string;
    /** The extensions it needs, as package install takes them. */
    extensions: string[];
    suggests: Record<string, SuggestedExtension>;
    /** What was told of each it suggests, the last time it was asked: only one of these is installed, and as it was told. */
    told: SuggestedTold[];
}

/** What the page gives of an adventure: its link, or a file's bytes with its name. */
export type AdventureGiven = { link: string; } | { file: string; bytes: Uint8Array; };

/** Reads the adventure given, whole and checked, and what it needs here; a refusal where it is none, does not read, or cannot be played on this computer. */
export async function readAdventure(given: AdventureGiven, context: Context): Promise<AdventureRead | RefusalBody>
{
    const name = "link" in given ? given.link : given.file;

    try {
        return await withFiles(new FileStore(context.systemFolders), async () => {
            const { checkEngine, isDataSpec, readDataSpec, zipDataPackage } = await import("../../commands/package/data.ts");

            // A document says it is one first.
            if (!isDataSpec(name) || ("link" in given && !/^https:\/\//i.test(name))) {
                throw new Refusal(`${name} is neither a link, which starts with https://, nor an adventure's .zip. Nothing was created.`, "no-adventure", { name });
            }

            const data = "link" in given ? await readDataSpec(given.link, context) : zipDataPackage(given.bytes, given.file, given.file);

            if (data.kind !== "adventure") {
                throw new Refusal(`${name} is a package of another kind, ${data.kind}, not an adventure: it is added on a campaign's Packages page. Nothing was created.`, "other-than-adventure", { name });
            }

            checkEngine(data);
            const { manifest } = readAdventureEntries(data.label, data.entries);
            const system = neededSystem(manifest, context);
            const extensions = await Promise.all(Object.keys(manifest.needs.extensions).map((one) => packageOf(one, context)));
            // One it needs is there already: nothing to suggest.
            const suggests = Object.fromEntries(Object.entries(manifest.suggests ?? {}).filter(([one]) => !Object.keys(manifest.needs.extensions).some((other) => plainName(one) === plainName(other))));
            const { levels } = manifest;
            const shown: AdventureShown = {
                id: randomUUID(),
                title: manifest.title,
                about: manifest.about,
                language: manifest.language,
                version: manifest.version,
                ...(manifest.author === undefined ? {} : { author: manifest.author }),
                ...(levels === undefined ? {} : { levels: levels.from === levels.to ? String(levels.from) : `${levels.from}-${levels.to}` }),
                ...(manifest.length === undefined ? {} : { length: manifest.length }),
                ...(manifest.party === undefined ? {} : { party: manifest.party }),
                content: manifest.content,
                ...(system === undefined ? {} : { system }),
                extensions: extensions.map((one) => ({ name: shortName(one.replace(/^npm:/, "")), asks: !isVerified(one, false) })),
                suggests: Object.entries(suggests).map(([name, { why, note }]) => ({ name, why, ...(note === undefined ? {} : { note }) })),
            };
            return { shown, data, from: "link" in given ? data.source : given.file, extensions, suggests, told: [] };
        });
    } catch (error) {
        return whyNot(error, name, "reading");
    }
}

/**
 * The game system an adventure is played with: the one it needs, or the one its author answers the setup with where it is here or ours; refused where it needs
 * one that neither this computer nor the engine's list has.
 */
function neededSystem(manifest: AdventureManifest, context: Context): AdventureShown["system"]
{
    const name = manifest.needs.system ?? manifest.setup?.system;

    if (name === undefined) {
        return undefined;
    }

    const isIt = (one: { name: string; }): boolean => comparableText(one.name) === comparableText(name);
    const here = readableSystems(context.systemFolders).find(isIt);
    const ours = ourSystems.find(isIt);

    if (here !== undefined) {
        return { name: here.name, title: here.title };
    }

    if (ours !== undefined) {
        return { name: ours.name, title: ours.title, install: true };
    }

    if (manifest.needs.system === undefined) {
        return undefined;
    }

    throw new Refusal(
        `${manifest.title} is for the game system ${name}, which is not on this computer: install it first, on a campaign's Packages page. Nothing was created.`,
        "adventure-system",
        { name: manifest.title, system: name },
    );
}

/**
 * An extension an adventure needs, as package install takes it: an export writes its npm name; one written by hand with its name alone is ours where npm has
 * ours of that name, else another's, which is never taken for ours. Never a file, a folder or a link.
 */
async function packageOf(name: string, context: Context): Promise<string>
{
    if (!isPackageName(name) || isLocalSpec(name)) {
        throw new Error(`needs.extensions names ${name}, which is no name of a package on npm, such as @someone/weather. Its author mends it in adventure.yaml.`);
    }

    if (name.startsWith("@") || context.packages === undefined) {
        return name;
    }

    const ours = await context.packages.describe(`${verifiedScope}${name}`);
    return "failed" in ours && ours.missing === true ? `npm:${name}` : `${verifiedScope}${name}`;
}

/** A package's name without whose it is or its version, by which one is known however it is named: weather of @rpgengine/weather@0.9.0, npm:weather and weather. */
export function plainName(name: string): string
{
    return comparableText(shortName(name.replace(/^npm:/, "").replace(/(?<=.)@[^@/]*$/, "")));
}
