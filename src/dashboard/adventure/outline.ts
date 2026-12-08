// What a chapter of the adventure's document holds, as its index unfolds it under the chapter's row: each entry by name in the order the reader shows them,
// the places under what holds them, how many lines of what lacks it shows; the secrets by the page they are in, one item for its secrets together.
import type { AdventureChapter, Gap, PlaceEntry } from "../data.ts";
import { placeTree } from "./tree.ts";

/** An entry of a chapter's index: the name the reader's entry is found by, how many lines it lacks, the entries under it; `way` for a way, after the places. */
export interface OutlineItem
{
    name: string;
    lacks: number;
    children: OutlineItem[];
    way?: true;
}

/** The index of a chapter, in the reader's order. */
export function chapterOutline(chapter: AdventureChapter): OutlineItem[]
{
    switch (chapter.id) {
        case "places": {
            const places = chapter.entries.filter((entry): entry is PlaceEntry => !("road" in entry));
            const roads = chapter.entries.filter((entry) => "road" in entry);
            const tree = placeTree(places);
            const branch = (place: PlaceEntry): OutlineItem => ({ ...item(place), children: (tree.children.get(place.name) ?? []).map(branch) });
            return [...tree.roots.map(branch), ...roads.map((road) => ({ ...item(road), way: true as const }))];
        }

        case "secrets": {
            const pages = new Map<string, OutlineItem>();

            for (const secret of chapter.entries) {
                const known = pages.get(secret.page);
                pages.set(secret.page, { name: secret.page, lacks: (known?.lacks ?? 0) + secret.gaps.length, children: [] });
            }

            return [...pages.values()];
        }

        default:
            return (chapter.entries as { name: string; gaps: Gap[]; }[]).map(item);
    }
}

/** An entry with nothing under it. */
function item(entry: { name: string; gaps: Gap[]; }): OutlineItem
{
    return { name: entry.name, lacks: entry.gaps.length, children: [] };
}
