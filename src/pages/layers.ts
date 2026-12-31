// The campaign's layers over the pages of its game system (SYS-11, D-564): a file at the page's path under layers/<system>/, holding only what changes.
import { join } from "node:path";
import type { FieldKind } from "../core/field-kind.ts";
import { frozen } from "../core/frozen.ts";
import { comparableText, sameName } from "../core/text.ts";
import { isNeverInherited } from "./inheritance.ts";
import { introductionText, partContent, readSection, sectionAbove, sectionTitles, textParts, trimBlankLines, writeText } from "./markdown.ts";
import { kindIn } from "./system-pages.ts";
import { translatedTitles } from "./translated-titles.ts";
import type { Page } from "./world/index.ts";

/** The folder of a campaign that holds its layers, one folder for each game system. */
export const layersFolderName = "layers";

/** What a campaign's layer changed on a page of its game system (SYS-11), for show and validate. */
export interface LayerMark
{
    /** The layer's file, from the campaign folder, such as layers/5e/world/creatures/Goblin.md. */
    path: string;
    /** The fields the layer gives the page, as it names them. */
    fields: string[];
    /** The sections and secrets the layer writes, replaced or added. */
    sections: string[];
    /** Whether the layer writes the introduction. */
    introduction: boolean;
    /** Fields written by hand that a layer cannot change, which the page reads from the system all the same: the type, the name, those never inherited (INH-8) and a kind's counters (STK-1). */
    ignored: string[];
}

/** The folder of the layers a campaign in `root` writes over the pages of a game system. */
export function layerFolder(root: string, system: string): string
{
    return join(root, layersFolderName, system);
}

/**
 * The pages of a game system with the campaign's layers over them (SYS-11), and the layers that lie over no page. `layers` are read from the layers' folder of the
 * system, with their paths from it, the same as the pages' from the system's; `prefix` is that folder from the campaign, for the mark. A page without a layer stays
 * the very object it was. `words` are the system's in the campaign's language, which name the sections of a translation.
 */
export function layeredPages(pages: Page[], layers: Page[], prefix: string, declared?: Record<string, FieldKind>, words?: Record<string, string>): { pages: Page[]; stray: string[]; }
{
    const byPath = new Map(layers.map((layer) => [comparableText(layer.path), layer]));
    const used = new Set<Page>();
    const merged = pages.map((page) => {
        const layer = byPath.get(comparableText(page.path));

        if (layer === undefined) {
            return page;
        }

        used.add(layer);
        return layeredPage(page, layer, `${prefix}/${layer.path}`, declared, words);
    });
    const stray = layers.filter((layer) => !used.has(layer)).map((layer) => `${prefix}/${layer.path}`);
    return { pages: merged, stray };
}

/**
 * A page of the game system with a layer over it: the layer's fields take the place of the page's, the text of a section of the layer that of the section with its name,
 * at any level, or the section is added, inside the one the layer writes it under when the page has that one; and its introduction, when it has one, that of the
 * page's. A heading with no text of its own takes nothing away. The translated text changes the same way, a section known by its title in either language, and a
 * text of the layer that begins with the system's in one language goes on from the system's in the other; only where the translation has no section for one the
 * layer replaces does it go, so that the campaign's text is never hidden. The page stays the system's.
 */
export function layeredPage(
    page: Page,
    layer: { fields: Record<string, unknown>; body: string; },
    path: string,
    declared?: Record<string, FieldKind>,
    words?: Record<string, string>,
): Page
{
    const ignored = Object.entries(layer.fields).filter(([field, value]) => !layerTakes(page, field, value, declared)).map(([field]) => field);
    const given = Object.entries(layer.fields).filter(([field]) => !ignored.includes(field));
    const fields = { ...page.fields };

    for (const [field, value] of given) {
        // Under the name the system gives the field, as INH-5 compares names.
        const key = sameName(Object.keys(page.fields), field) ?? field;
        fields[key] = value;
    }

    const parts = layerParts(layer.body);
    const introduction = introductionText(layer.body);
    const titles = translatedTitles(page, words);
    const titleOf = layerTitles(page, titles, layer.body);
    let body = page.body;
    let translated = page.translated;

    for (const part of parts) {
        // A secret keeps its name: one called as a section of the page is never that section's text, which anyone reads.
        const name = part.secret ? part.name : titleOf(part.name);
        const there = partContent(body, name)?.secret === part.secret;

        // A heading without text only says where the sections under it go: the page's text under that name stays, and with nothing under it it is no section.
        if (part.content === "" && (there || !parts.some((other) => comparableText(other.under ?? "") === comparableText(part.name)))) {
            continue;
        }

        const inLanguage = part.secret ? name : titleInLanguage(titles, name);
        const system = { own: partContent(page.body, name)?.content ?? "", translated: partContent(page.translated ?? "", inLanguage)?.content ?? "" };
        const texts = inBoth(part.content, system);
        const under = part.under === undefined ? undefined : titleOf(part.under);
        const put = (text: string, content: string, section: string, above: string | undefined): string =>
            part.secret && partContent(text, section)?.secret === false
                ? `${text}\n\n${readSection(layer.body, part.name) ?? ""}`
                : writeText(text, content, { section, mode: "replace", secret: part.secret && partContent(text, section) === undefined, under: above });
        body = put(body, texts.own, name, under);

        if (translated !== undefined) {
            translated = there && partContent(translated, inLanguage) === undefined ? undefined : put(translated, texts.translated, inLanguage, under === undefined ? undefined : titleInLanguage(titles, under));
        }
    }

    if (introduction !== "") {
        const texts = inBoth(introduction, { own: introductionText(page.body), translated: introductionText(page.translated ?? "") });
        body = writeText(body, texts.own, { mode: "replace" });
        translated = translated === undefined ? undefined : writeText(translated, texts.translated, { mode: "replace" });
    }

    const sections = parts.filter((part) => part.content !== "").map((part) => (part.secret ? part.name : titleOf(part.name)));
    const layered: LayerMark = { path, fields: given.map(([field]) => field), sections, introduction: introduction !== "", ignored };
    const merged: Page = { ...page, fields, body, translated, layer: layered };

    // A translation the layer could not follow goes, so that the campaign's text is never hidden.
    if (translated === undefined) {
        delete merged.translated;
    }

    originals.set(merged, page);
    return frozen(merged);
}

/** The title a section of a page has in the page's own text, by that or by its title in the campaign's language among `titles`; the name as given, for one the page lacks. */
export function ownTitle(page: Page, titles: [string, string][], name: string): string
{
    return partContent(page.body, name) === undefined ? titles.find(([title]) => comparableText(title) === comparableText(name))?.[1] ?? name : name;
}

/**
 * The title in the page's own text of each section a layer's text names; one the layer writes by both its titles, as those written before a layer knew the two
 * were one, keeps the title it has, so that neither text takes the place of the other.
 */
export function layerTitles(page: Page, titles: [string, string][], body: string): (name: string) => string
{
    const held = new Set(sectionTitles(body).map(comparableText));

    return (name) => {
        const own = ownTitle(page, titles, name);
        return held.has(comparableText(name)) && held.has(comparableText(own)) ? name : own;
    };
}

/** The title a section of a page has in its translation, by its own; the same for one only the layer writes. */
export function titleInLanguage(titles: [string, string][], own: string): string
{
    return titles.find(([, title]) => comparableText(title) === comparableText(own))?.[0] ?? own;
}

/**
 * What a layer's text gives a part of the page in its own text and in the translation: the same words, but where they begin with the system's in one of the two, as
 * a line added after them, each begins with its own.
 */
export function inBoth(content: string, system: { own: string; translated: string; }): { own: string; translated: string; }
{
    const start = [system.own, system.translated].find((text) => text !== "" && (content === text || content.startsWith(`${text}\n`)));
    // What was added comes as it was written, as a row under a table.
    const after = (text: string): string => trimBlankLines(`${text}${content.slice(start?.length ?? 0)}`);
    return start === undefined ? { own: content, translated: content } : { own: after(system.own), translated: after(system.translated) };
}

/** The page of the game system as the system writes it, under the campaign's layer; the page itself when it has none. */
export function systemOriginal(page: Page): Page
{
    return originals.get(page) ?? page;
}

/**
 * Whether a layer may give a page of the game system this field (SYS-11): never its name or type, a field never inherited (INH-8), which would put it somewhere or
 * make it known, nor a counter of uses to an item that has none, which would make a kind no kind (STK-1); a field the system `declared` uncounted is no counter.
 */
export function layerTakes(page: Page, field: string, value: unknown, declared?: Record<string, FieldKind>): boolean
{
    if (["name", "type"].includes(comparableText(field)) || isNeverInherited(field)) {
        return false;
    }

    const counted = (name: string, given: unknown): boolean => isUses(given) && [undefined, "counter"].includes(kindIn(declared, name));
    return page.type !== "item" || !counted(field, value) || Object.entries(page.fields).some(([name, given]) => counted(name, given));
}

/** The sections and secrets of a layer's text, in order: each with its own text, none for a heading that only holds others, whether it is a secret, and the section it is written under. */
export function layerParts(body: string): { name: string; content: string; secret: boolean; under?: string; }[]
{
    return textParts(body).filter((part) => part.name !== "").flatMap((part) => {
        const own = partContent(body, part.name);
        const under = own === undefined || own.secret ? undefined : sectionAbove(body, part.name);
        return own === undefined ? [] : [{ name: part.name, ...own, ...(under === undefined ? {} : { under }) }];
    });
}

const originals = new WeakMap<Page, Page>();

// A counter with a maximum, as uses: 3/3, which an item that is a kind never has (STK-1).
const usesPattern = /^\s*-?\d+\s*\/\s*\d+\s*$/;

function isUses(value: unknown): boolean
{
    return typeof value === "string" && usesPattern.test(value);
}
