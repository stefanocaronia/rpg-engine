import type { FieldKind } from "../../core/field-kind.ts";
import type { Formula, SystemFormulas } from "../../core/formula/index.ts";
import type { ProgressionRule } from "../../core/progression-rule.ts";
import type { LayerMark } from "../layers.ts";
import type { PageType } from "../types.ts";

/** A page of the world: one thing with a name. It describes only itself; who has it or knows it is written on their own pages. */
export interface Page
{
    /** The file name without .md: unique in the campaign, and the target of links such as [[Name]]. */
    name: string;
    /** Given by the page's folder; undefined for a free page outside the folders of the types. */
    type?: PageType;
    /** Path from the campaign folder, with forward slashes. */
    path: string;
    /** The frontmatter. */
    fields: Record<string, unknown>;
    /** The markdown text. */
    body: string;
    /** The game system the page comes from, such as 5e: read-only, and nowhere (SYS-2). Undefined for the campaign's own pages. */
    system?: string;
    /** A system page's name in the campaign's language, from the system's translation (D-542), as Palla di fuoco for Fireball; links still use its name. */
    title?: string;
    /** A system page's other names in the campaign's language, from its translation's aliases, as Zaino da esploratore: found whole, as its title is (SYS-13). */
    titleAliases?: string[];
    /** A system page's text in the campaign's language, for who reads it (D-542); `body` stays the system's, which the sheet's features are read from. */
    translated?: string;
    /** For a system page the campaign changes with a layer, what the layer changed (SYS-11): the page stays the system's. */
    layer?: LayerMark;
}

/** Every page of a campaign, read from its world folder, and the pages of its game system. */
export interface World
{
    /** The campaign folder. */
    root: string;
    pages: Page[];
    /** Why some files could not be read as pages: the other pages still work. */
    problems: string[];
    /** The campaign's game system, when one is installed (SYS-1): its pages are found after the campaign's own. */
    system?: SystemPages;
    /** The language the campaign is played in, as a code such as it, when campaign.yaml says it. */
    language?: string;
    /** The game system's words in that language, by their English names, as Prone: Prono: an effect named with one is the system's (D-403). */
    words?: Record<string, string>;
    /** The game system campaign.yaml names when it is not installed: none of its pages can be found (SYS-1). */
    missingSystem?: string;
    /** Whether campaign.yaml names no game system yet (D-167): a link may be to a page of the one it will name. */
    noSystem?: boolean;
    /** The campaign's rigor, which formulas read as rigor (FOR-2, SPD-3). */
    rigor?: string;
    /** The campaign's layers that lie over no page of its system, from the campaign folder, as after a change of the rules' version (SYS-11). */
    strayLayers?: string[];
}

/** What a game system says of itself, as the world reads it (SYS-1, SYS-8). */
export interface SystemInfo
{
    /** The name the campaign gives it, such as 5e. */
    name: string;
    /** What it is, for messages: "the fifth edition, from the SRD 5.1". */
    title: string;
    /** The language it names its pages in, such as en. */
    language: string;
    /** The kind of each field it declares, by the name it gives (SYS-8). */
    fields: Record<string, FieldKind>;
    /** What it works out from the fields of a page (D-199, FOR-1). */
    formulas?: SystemFormulas;
    /** How the classes of a character give the rows of their tables and their features (D-219, PRO-1–PRO-3). */
    progression?: ProgressionRule;
    /** By list, the fields whose value on each item's page is a formula worked out on who lists it (PRO-5). */
    itemFormulas?: Record<string, string[]>;
    /** By list of item-formulas, the fields of each item's own page its row of the sheet shows too. */
    itemColumns?: Record<string, string[]>;
    /** By list of entries without pages, the formula each entry gives, where the list's name reads as the entry's number. */
    entryFormulas?: Record<string, Formula>;
    /** By list, the pages every character who keeps the sheet has in it without writing them, as the unarmed strike in equipped (DAT-13, D-235). */
    alwaysIn?: Record<string, string[]>;
    /** The counters that come back with a rest, by name or by a name ending in *: a page has them full until it spends them (DAT-9). */
    uses?: string[];
    /** The fields the line of the player character and the companions shows, in order (DAT-2). */
    statusLine?: { field: string; whenSet: boolean; }[];
    /** How it weighs what a character carries, which its formulas read as load (LOAD-1). */
    load?: { field: string; limit: Formula; coins?: number; weightless?: string; bundle?: string; };
    /** The unit its computed lengths are in, as ft (SPD-1). */
    lengthUnit?: string;
    /** The lists whose pages give their bonus fields to who lists them, as attuned items and feats (D-449). */
    bonusLists?: string[];
    /** By bonus list, the list its pages must be in too, as an attuned ring worn (BND-4). */
    bonusWhile?: Record<string, string>;
    /** By list whose entries are pages, the type of its pages, or section for the sections of a page (SYS-14). */
    pageLists?: Record<string, string>;
    /** The page lists of items the formulas read through the containers (SYS-15). */
    deepLists?: string[];
    /** By list of things, what a container holds, a formula on its fields, and the field of what each thing takes (LIM-3). */
    capacity?: Record<string, { most: Formula; each: string; }>;
    /** The lists that halve, ignore and double damage, which add up what the page, its bonus pages and its effects give (DMG-4). */
    damage?: { halves: string; ignores: string; doubles: string; };
    /** When one is down, at a counter's value; with forms, an effect that gives that counter with its maximum is a form (DIE-8), and what it takes from a creature's page (DIE-9). */
    down?: { field: string; value: number; forms?: "carry"; takes?: string[]; best?: string[]; };
}

/** The pages of the campaign's game system, read-only (SYS-2). */
export interface SystemPages extends SystemInfo
{
    pages: Page[];
}

export interface PageMatch
{
    page: Page;
    /** The line or the field where the text was found, if not in the name. */
    excerpt?: string;
}

export interface Backlink
{
    page: Page;
    /** The fields that link to the page, and "text" when the text does. */
    places: string[];
}
