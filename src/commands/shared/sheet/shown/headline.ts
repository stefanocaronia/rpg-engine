import { listItemNames } from "../../../../core/formula/index.ts";
import { valueNamed } from "../../../../core/text.ts";
import { declaredKind, isEmptyField, type Page, type World } from "../../../../pages/index.ts";
import type { GameSystem, SystemWords } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import { hasSheet } from "../system-fields.ts";
import { valueText } from "./values.ts";

/** A piece of the line under a character's name: its words, and before them the icon of the value it shows, when the system gives one (D-643). */
export interface HeadlinePart
{
    text: string;
    icon?: string;
}

/**
 * The line under a character's name on the dashboard (D-288): the system's headline, each field in braces as the sheet shows it and a list as the names of its
 * items, as Level 3 Cleric, in the campaign's language when the system has its words (D-403); none when the system has none, or when its fields are all empty.
 */
export function sheetHeadline(world: World, system: GameSystem | undefined, page: Page, words?: SystemWords): string | undefined
{
    return sheetHeadlineParts(world, system, page, words)?.map((part) => part.text).join("");
}

/** The same line in pieces, each value with its icon when the system gives one (D-643); none as above. */
export function sheetHeadlineParts(world: World, system: GameSystem | undefined, page: Page, words?: SystemWords): HeadlinePart[] | undefined
{
    const headline = words?.headline ?? system?.sheetHeadline;

    if (headline === undefined || !hasSheet(world, page)) {
        return undefined;
    }

    const fields = effectiveFields(world, page);

    const shown = (field: string): string => {
        const value = valueNamed(fields, field);
        const said = (name: string): string => words?.words[name] ?? name;
        return isEmptyField(value) ? "" : declaredKind(world, field) === "list" ? listItemNames(value).map(said).join(" / ") : said(valueText(world, field, value));
    };

    const named = [...headline.matchAll(/\{([^{}]+)\}/g)].map((match) => shown(match[1]));

    if (named.every((text) => text === "")) {
        return undefined;
    }

    // Its parts between commas or spaced middle dots, each kept with the comma before it unless it names fields all empty: "{calling}, rank {level}" without a
    // calling is rank 3.
    const parts = headline.split(/(\s*[,;،、，]\s*|\s+·\s+)/);
    const kept = parts.flatMap((part, at) => {
        const fields = [...part.matchAll(/\{([^{}]+)\}/g)].map((match) => shown(match[1]));
        return at % 2 === 1 || (fields.length > 0 && fields.every((text) => text === "")) ? [] : [{ part, before: parts[at - 1] ?? "" }];
    });
    const pieces = kept.flatMap(({ part, before }, at) => [{ text: at === 0 ? "" : before }, ...part.split(/(\{[^{}]+\})/).map((piece) => headlinePiece(piece, shown, fields, system))]);
    return joinedPieces(pieces);
}

/** The icon the system gives a value of a text field (D-643), by the value as the file writes it; none for another field or value. */
export function valueIcon(system: GameSystem | undefined, field: string, value: unknown): string | undefined
{
    const icons = valueNamed(system?.valueIcons, field);
    return icons === undefined || typeof value !== "string" ? undefined : valueNamed(icons, value);
}

/** A piece of a headline: words as they are, or a field in braces as the sheet shows it, with the icon of its value. */
function headlinePiece(piece: string, shown: (field: string) => string, fields: Record<string, unknown>, system: GameSystem | undefined): HeadlinePart
{
    const field = /^\{([^{}]+)\}$/.exec(piece)?.[1];

    if (field === undefined) {
        return { text: piece };
    }

    const icon = valueIcon(system, field, valueNamed(fields, field));
    return { text: shown(field), ...(icon === undefined ? {} : { icon }) };
}

/** The pieces with their spaces made one and the ends trimmed, those of plain words joined into one. */
function joinedPieces(pieces: HeadlinePart[]): HeadlinePart[]
{
    const joined = pieces.reduce<HeadlinePart[]>((all, piece) => {
        const last = all.at(-1);
        return piece.icon === undefined && last !== undefined && last.icon === undefined ? [...all.slice(0, -1), { text: last.text + piece.text }] : [...all, piece];
    }, []);
    const spaced = joined.map((piece) => ({ ...piece, text: piece.text.replace(/\s+/g, " ") }));
    const first = spaced[0];
    const last = spaced.at(-1);

    if (first !== undefined) {
        first.text = first.text.trimStart();
    }

    if (last !== undefined) {
        last.text = last.text.trimEnd();
    }

    return spaced.filter((piece) => piece.text !== "");
}
