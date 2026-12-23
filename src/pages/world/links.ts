import { comparableText } from "../../core/text.ts";
import { linkedPages } from "../markdown.ts";
import type { Backlink, Page, World } from "./types.ts";

/** The pages that a field's value links to. */
export function linksIn(value: unknown): string[]
{
    return textsIn(value).flatMap(linkedPages);
}

/** Every text in a field value: the value itself, or the texts in a list or a map. */
export function textsIn(value: unknown): string[]
{
    if (typeof value === "string") {
        return [value];
    }

    if (Array.isArray(value)) {
        return value.flatMap(textsIn);
    }

    if (value !== null && typeof value === "object") {
        return Object.values(value).flatMap(textsIn);
    }

    return [];
}

/** The other pages that link to `page`, and where. */
export function backlinks(world: World, page: Page): Backlink[]
{
    const target = comparableText(page.name);
    const pointsHere = (name: string): boolean => comparableText(name) === target;
    const found: Backlink[] = [];

    for (const other of world.pages.filter((candidate) => candidate !== page)) {
        const places = Object.entries(other.fields).filter(([, value]) => linksIn(value).some(pointsHere)).map(([name]) => name);

        if (linkedPages(other.body).some(pointsHere)) {
            places.push("text");
        }

        if (places.length > 0) {
            found.push({ page: other, places });
        }
    }

    return found;
}
