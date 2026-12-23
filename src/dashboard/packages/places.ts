// The places of the Packages page, by the key each row, card and field goes by: where a work shows and what came of it, and in which tab.
import type { Catalog, PackageKind, PackagesView, PackageWork } from "../api.ts";

/** The page's three tabs (D-488, D-491 (13)): what is here, first, what can be added, and the campaign's library. */
export type PackagesTab = "installed" | "add" | "library";

/** The tab of a place of the page: the field and the catalog are Add's, the library's field and folders the Library's, the rest Installed's. */
export function tabOf(at: string): PackagesTab
{
    return at === "add" || at.startsWith("catalog:") ? "add" : at === "library" || at.startsWith("library:") ? "library" : "installed";
}

// The card of each kind among the installed, by its heading's id.
export const cardOf: Record<PackageKind, string> = {
    system: "packages-systems",
    adventure: "packages-adventures",
    extension: "packages-extensions",
    theme: "packages-themes",
    avatar: "packages-avatars",
    language: "packages-languages",
};

/** The rows among the installed by their keys, as the page names where a change was made. */
export function rowKeys(view: PackagesView): string[]
{
    return [
        ...(view.systems ?? []).map((one) => `system:${one.name}`),
        ...(view.adventures ?? []).map((one) => `adventure:${one.title}`),
        ...view.installed.map((one) => `extension:${one.package}`),
        ...(view.themes ?? []).map((one) => `theme:${one.id}`),
        ...(view.avatars ?? []).map((one) => `avatar:${one.id}`),
        ...(view.languages ?? []).map((one) => `language:${one.code}`),
    ];
}

/** Where the server's work shows when this page did not start it, as after a reload: on its row, else under the field. */
export function workPlace(work: PackageWork, view: PackagesView, catalog: Catalog | undefined): string
{
    const name = work.name.toLowerCase();
    const same = (...names: (string | undefined)[]): boolean => names.some((one) => one?.toLowerCase() === name);
    const extension = [...view.installed.map((one) => one.package), ...view.missing].find((one) => same(one, one.replace(/^@rpgengine\//, "")));
    const adventure = view.adventures?.find((one) => same(one.title));
    const system = view.systems?.find((one) => same(one.name, one.package));
    const language = view.languages?.find((one) => same(one.code, one.package));
    const theme = view.themes?.find((one) => same(one.id, one.name));
    const avatar = view.avatars?.find((one) => same(one.id, one.name, `avatar:${one.id}`));
    const entry = catalog?.entries.find((one) => same(one.source));

    if (work.action === "library" || work.action === "engine") {
        return work.action;
    }

    if (work.action === "add") {
        return entry !== undefined ? `catalog:${entry.source}` : extension !== undefined ? `extension:${extension}` : "add";
    }

    return extension !== undefined
        ? `extension:${extension}`
        : adventure !== undefined
        ? `adventure:${adventure.title}`
        : system !== undefined
        ? `system:${system.name}`
        : language !== undefined
        ? `language:${language.code}`
        : theme !== undefined
        ? `theme:${theme.id}`
        : avatar !== undefined
        ? `avatar:${avatar.id}`
        : entry !== undefined
        ? `catalog:${entry.source}`
        : "add";
}
