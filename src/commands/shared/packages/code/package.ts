import type { Context } from "../../../../core/context.ts";
import { installedFromFolder } from "../../../../core/files.ts";
import { getVersion } from "../../../../core/version.ts";
import type { CodePackage, Extension } from "../../../../extensions/index.ts";
import { type GameSystem, systemPackage, systemPageModule } from "../../../../systems/index.ts";
import { campaignSystem } from "../../campaign/world.ts";
import { campaignExtensions } from "../extensions.ts";

/** The packages that bring code to the campaign (D-514): its game system first, then its extensions in the order campaign.yaml lists them. */
export function campaignPackages(root: string, context: Context): CodePackage[]
{
    const system = campaignSystemPackage(root, context);
    return [...(system === undefined ? [] : [system]), ...campaignExtensions(root, context).extensions];
}

/** The campaign's game system as a package of the campaign (D-514): its package.json's name and version, or, for one that is data alone, its name and the engine's version. */
export function campaignSystemPackage(root: string, context: Context): CodePackage | undefined
{
    const system = campaignSystem(root, context);
    return system === undefined ? undefined : systemCodePackage(system);
}

/** A package as messages name it: the game system 5e, the extension weather. */
export function packageLabel(code: CodePackage): string
{
    return `${code.kind === "system" ? "game system" : "extension"} ${code.name}`;
}

/** The first line of what went wrong, without its last stop, for a line among others. */
export function firstLine(error: unknown): string
{
    return (error instanceof Error ? error.message : String(error)).split("\n")[0].replace(/[:.]$/, "");
}

/** A package that is an extension. */
export function isExtension(code: CodePackage): code is Extension
{
    return code.kind === "extension";
}

function systemCodePackage(system: GameSystem): CodePackage
{
    const own = systemPackage(system.folder);
    const page = systemPageModule(system.folder);
    return {
        kind: "system",
        package: own === undefined || own.package === "" ? system.name : own.package,
        name: system.name,
        version: own?.version ?? getVersion(),
        folder: system.folder,
        title: system.title,
        language: system.language,
        icons: system.icons,
        widgets: system.widgets,
        figures: system.figures,
        ...(page === undefined ? {} : { page: page.file }),
        linked: installedFromFolder(system.folder),
    };
}
