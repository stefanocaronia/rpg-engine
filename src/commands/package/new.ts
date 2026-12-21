// package new: a theme of the dashboard or an avatar of the game master, made and linked at once, or the skeleton of a game system or an extension, an npm package in TypeScript that its
// author builds, tests, installs in a campaign and publishes.
import { join, resolve } from "node:path";
import { type AvatarForm, avatarId } from "../../avatars/index.ts";
import type { Context } from "../../core/context.ts";
import { ourSystems } from "../../core/packages/declarations.ts";
import type { NewPackage } from "../../core/packages/skeleton.ts";
import { Refusal } from "../../core/refusal.ts";
import { files } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { getVersion } from "../../core/version.ts";
import { extensionTemplate, shortName } from "../../extensions/index.ts";
import { readableSystems, systemTemplate } from "../../systems/index.ts";
import { themeId } from "../../themes/index.ts";
import { avatarMade } from "./avatar.ts";
import type { PackageResult } from "./result.ts";
import { themeMade } from "./theme.ts";

/** What package new makes. */
export const newKinds = ["theme", "avatar", "system", "extension"] as const;

export type NewKind = (typeof newKinds)[number];

// An npm package's name, scoped or not; and the name its commands start with.
const npmName = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const commandPrefix = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Makes a new package of this kind, by a title or an npm name, in an empty folder: by default the folder of its name in the one the command runs from. An
 * avatar is a living drawing, or a picture for each mood in `form` pictures.
 */
export async function packageMade(root: string | undefined, context: Context, kind: NewKind, given: string, folder: string | undefined, form: AvatarForm = "drawing"): Promise<PackageResult>
{
    if (kind === "theme") {
        const target = emptyFolder(context, folder ?? themeId(given));
        return themeMade(root, context, given, target);
    }

    if (kind === "avatar") {
        const target = emptyFolder(context, folder ?? avatarId(given));
        return avatarMade(root, context, given, form, target);
    }

    const made = newPackage(kind, given);
    await refuseTaken(context, made);
    const target = emptyFolder(context, folder ?? shortName(made.package));
    const written = kind === "system" ? systemTemplate(made, getVersion()) : extensionTemplate(made, getVersion());

    for (const [path, text] of written) {
        files().write(join(target, ...path.split("/")), text);
    }

    return { kind: "package-made", made: kind, title: made.title, package: made.package, name: made.name, folder: target };
}

/** What package new says it made, and the steps that follow. */
export function madeText(result: Extract<PackageResult, { kind: "package-made"; }>): string
{
    const { folder, name } = result;
    const next = "Next, in that folder: npm install, then npm test, which builds it and runs its tests.";

    if (result.made === "system") {
        return [
            `Made the game system ${result.title} in ${folder}: ${result.package} on npm, played as ${name}.`,
            next,
            `Then, in a campaign's folder, rpg package install "${folder}" puts it on this computer for a new campaign: its setup offers it, or rpg init <folder> --system ${name} makes one that plays it.`,
        ].join("\n");
    }

    return [
        `Made the extension ${result.title} in ${folder}: ${result.package} on npm, its commands ${name} and ${name}-advance.`,
        next,
        `Then, in a campaign's folder, rpg package install "${folder}" adds it to the campaign, its code from the dist/ the build made.`,
    ].join("\n");
}

/** A new system's or extension's names from what the author gave: an npm name, kept, or a title, whose name is made from it. */
function newPackage(kind: "system" | "extension", given: string): NewPackage
{
    // A system's npm name says system-: a bare word in lowercase, as starforged, is its title.
    const looksNpm = given.startsWith("@") || (!/[A-Z\s]/.test(given) && npmName.test(given) && (kind === "extension" || given.startsWith("system-")));
    return looksNpm ? fromNpmName(kind, given) : fromTitle(kind, given);
}

function fromNpmName(kind: "system" | "extension", given: string): NewPackage
{
    const example = kind === "system" ? "@me/system-starforged or system-starforged" : "@me/tide-clock or tide-clock";

    if (!npmName.test(given) || given.length > 214) {
        throw new Refusal(`${given} is no npm package name: give one in lowercase, as ${example}, or a title, as "Tide Clock". Nothing changed.`, "bad-name", { name: given });
    }

    const bare = shortName(given);

    if (kind === "system" && !bare.startsWith("system-")) {
        throw new Refusal(
            `A game system's npm name ends in system- and its name, as ${given.slice(0, given.length - bare.length)}system-${bare}: the engine plays it by what follows system-. Give that, or a title. Nothing changed.`,
            "bad-name",
            { name: given },
        );
    }

    const name = kind === "system" ? bare.slice("system-".length) : bare;

    if (name === "") {
        throw new Refusal(`${given} has no name after system-: give one, as system-starforged, or a title. Nothing changed.`, "bad-name", { name: given });
    }

    if (!commandPrefix.test(name)) {
        throw new Refusal(
            `${name} cannot name ${
                kind === "system" ? "a game system" : "an extension"
            }, as its commands start with it: use lowercase letters and digits in words joined by single hyphens, starting with a letter, as ${example}. Nothing changed.`,
            "bad-name",
            { name: given },
        );
    }

    return { kind, title: name.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" "), package: given, name };
}

function fromTitle(kind: "system" | "extension", given: string): NewPackage
{
    const name = given.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

    if (!commandPrefix.test(name)) {
        throw new Refusal(
            `"${given}" gives no name its commands can start with: give a title with Latin letters, starting with one, or an npm name, as ${kind === "system" ? "system-starforged" : "tide-clock"}. Nothing changed.`,
            "bad-name",
            { name: given },
        );
    }

    // On one line: the title goes into comments and YAML.
    return { kind, title: given.trim().replace(/\s+/g, " "), package: kind === "system" ? `system-${name}` : name, name };
}

/**
 * Refuses a name the engine would refuse once the package is installed: a game system's name taken by one on this computer or by one of ours; an extension
 * whose commands would take an engine's command; rpg-engine itself, which its package depends on.
 */
async function refuseTaken(context: Context, made: NewPackage): Promise<void>
{
    const refuse = (why: string): never => {
        throw new Refusal(`${why}: give package new another title or name. Nothing changed.`, "name-taken", { name: made.name });
    };

    if (made.package === "rpg-engine" || made.name === "rpg-engine") {
        refuse("rpg-engine is the engine's own name, and the new package depends on it");
    }

    if (made.kind === "system") {
        const taken = [...readableSystems(context.systemFolders).map((one) => one.name), ...ourSystems.map((one) => one.name)];

        if (taken.some((name) => comparableText(name) === comparableText(made.name))) {
            refuse(`There is already a game system named ${made.name}, on this computer or among RPG Engine's own`);
        }

        return;
    }

    // The list of commands holds this module: read when needed, as the packages' loader reads it.
    const engine = (await import("../index.ts")).commands.map((command) => command.name);
    const clash = [made.name, `${made.name}-advance`].find((name) => engine.includes(name));

    if (clash !== undefined) {
        refuse(`${clash} is one of the engine's commands, and an extension's commands start with its name`);
    }
}

/** The folder a new package is made in, refused when it holds anything or is a file. */
function emptyFolder(context: Context, folder: string): string
{
    const target = resolve(context.folder, folder);

    if (files().size(target) !== undefined) {
        throw new Refusal(`${target} is a file: give package new a folder that is empty or not there yet. Nothing changed.`, "folder-not-empty", { name: target });
    }

    if (files().entries(target).length > 0 || files().links(target).length > 0) {
        throw new Refusal(`${target} is not empty: give package new another name, or a folder that is empty or not there yet. Nothing changed.`, "folder-not-empty", { name: target });
    }

    return target;
}
