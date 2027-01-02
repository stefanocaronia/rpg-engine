// How a long list of packages is found in: a search, the first rows, then the others on asking; on the Packages page and where a new campaign chooses its
// adventure.
import { Icon } from "../parts/icons.tsx";
import { foldedText, t } from "../text.ts";
import type { CatalogEntry } from "./api.ts";

/** The rows shown before the others are asked for: fewer on a phone, and where other things come under the list. */
export const shownWide = 5;
export const shownNarrow = 3;

/** Whether an entry matches what the player searched: by its title, what it is, who wrote it or the other words its row shows, case and accents aside. */
export function matchesQuery(entry: CatalogEntry, query: string, shown: string[] = []): boolean
{
    const wanted = foldedText(query.trim());
    return wanted === "" || [entry.title, entry.description ?? "", entry.author ?? "", ...shown].some((text) => foldedText(text).includes(wanted));
}

/** The field that searches a list, named by `label`. */
export function SearchField({ query, label, onQuery }: { query: string; label: string; onQuery(query: string): void; })
{
    return (
        <span class="search">
            <Icon name="search" />
            <input type="search" value={query} placeholder={t("Search")} aria-label={label} onInput={(event) => onQuery(event.currentTarget.value)} />
        </span>
    );
}

/** That nothing matches what was searched. */
export function NothingMatches({ query }: { query: string; })
{
    return <p class="package-note" role="status">{t("Nothing matches “{query}”.", { query: query.trim() })}</p>;
}

/** Shows the rows left out, by how many they are. */
export function ShowOthers({ count, onShow }: { count: number; onShow(): void; })
{
    return (
        <button type="button" class="package-show" onClick={onShow}>
            {t("Show the other {count}", { count })}
            <Icon name="more" />
        </button>
    );
}

/**
 * A package's name without whose it is, nor its version, by which an adventure names it and the catalog adds it: weather of
 * @rpgengine/weather@0.9.0, npm:weather and weather.
 */
export function plainName(name: string): string
{
    return (name.replace(/^npm:/, "").replace(/(?<=.)@[^@/]*$/, "").split("/").at(-1) ?? name).toLowerCase();
}
