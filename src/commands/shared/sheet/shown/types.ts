import type { CounterFigureData } from "../../../../core/packages/api.ts";
import type { Counter } from "../../../../counters/index.ts";
import type { NotationPart } from "../../../../dice/index.ts";
import type { LevelNeed } from "../experience.ts";

/**
 * A group of a character's sheet as data: its values, or for a group that the items of one list give, each item with its values, as the attacks (PRO-5); for what a
 * character carries, each thing with how many, how deep inside another it is, and whether it is equipped (D-431).
 */
export interface SheetGroupData
{
    name: string;
    /** Its icon on the dashboard, when the system gives one (D-284). */
    icon?: string;
    values: SheetValue[];
    items?: SheetItem[];
}

/** An item of a group: its name and values; for what is carried, how deep inside another thing, and whether it is equipped (D-431). */
export interface SheetItem
{
    item: string;
    values: SheetValue[];
    depth?: number;
    /** The thing it is inside, for what the screen reader says of a row a step in. */
    inside?: string;
    /** The page it is, or the kind it is counted by, whose icon the row shows (D-431). */
    page?: string;
    /** That icon, as the dashboard reads a picture; none for text, or a page without one. */
    image?: { file: string; version: number; };
    /** The icon the system gives the value of a field of its page (value-icons), the first of its fields that has one: the d of a path on a grid of 24. */
    icon?: string;
    equipped?: boolean;
    /** The lists of bonds it is in, as attuned (BND-1). */
    bonds?: string[];
    /** Its page, or one it derives from, is a page of the game system the campaign changed with a layer (SYS-11): the view says so. */
    layered?: true;
    /** It is a document, as a letter, read again among the World's documents (D-573). */
    document?: true;
    /** For a thing carried, the counters of its own page with their most, as a vehicle's structure or a magazine's rounds, read through what it derives from. */
    counters?: SheetValue[];
}

/** A value of a character's sheet as data, which the dashboard draws (D-272), with the text the chat gives it. */
export interface SheetValue
{
    field: string;
    /** As the game system declares the field, such as modifier, counter or list; undefined when it does not. */
    kind?: string;
    /** As the sheet shows it: "+3", "18/24", "Cleric 3". */
    text: string;
    /** A counter's value, with its limits as the field writes them or the system works them out (FOR-6). */
    counter?: Counter;
    /** How the system says the dashboard draws the counter, whatever its size: as marks, or as a bar. */
    look?: "marks" | "bar";
    /**
     * For a counter of an item's row the system draws with one of its figures (counters' figure), in a column of item-columns: the figure's name in the system's
     * page module, and the data it gets, the counter with the fields of the item's page. Its text stays what a screen reader says.
     */
    figure?: { name: string; data: CounterFigureData; };
    /** The names of a list, links read as their names. */
    items?: string[];
    /** For a list of things, the icon each one's page has by value-icons, in the items' order, "" for none; none when no item has one. */
    icons?: string[];
    /** The icon the system gives this value of a text field, as for an alignment (D-643): the d of a path on a grid of 24. */
    icon?: string;
    /** For a list of pages of the system (SYS-14), where each item leads, as Fighter#Second Wind, or "" for one that leads nowhere. */
    pages?: string[];
    /**
     * For a list the system works out entry by entry, as languages [Streetslang 2] (PRO-8): each entry with its number, the value its formula gives, what that
     * value comes from (FOR-8), as [int 5, Streetslang 2 in languages], and its free roll.
     */
    entries?: { item: string; number?: number; value: number; text: string; from: string[]; roll?: SheetRoll; }[];
    /** What the parts of the character add to a list, apart and not counted with it, such as a domain's spells (PRO-7); in a list of pages, the page of each. */
    always?: { from: string[]; items: string[]; pages?: string[]; };
    /** How many marks it earns: one for each list of the system's marks it reads, as a proficiency (D-217). */
    marks: number;
    /** For money, its coins from the largest, each with its metal when the game names it, as the dashboard draws them (D-431). */
    coins?: { coin: string; count: number; metal?: string; }[];
    /** What the sheet shows beside it, such as +2 by str, or how many points the next level needs (PRO-6). */
    beside?: string;
    /** The field shown beside it, such as str-mod by str: a check that names it is rolled from this value too (ASK-12). */
    besideField?: string;
    /** The free roll the dashboard offers in its explanation, when the system rolls it, or what is beside it, with dice (D-280). */
    roll?: SheetRoll;
    /** How far it has come from one mark to the next, as the experience between its level's points and the next level's (PRO-6): a bar on the dashboard. */
    progress?: Progress;
    /** Beside the points, what they say of the levels, as data the dashboard writes in its language (PRO-6). */
    levelNeed?: LevelNeed;
    /** For a list of bonds, as the attuned items, the most it may hold (BND-1). */
    most?: number;
    /** For the load, what is carried and its limit, in the system's unit, and the heaviest of the system's stages it reaches, such as Encumbered (LOAD-2). */
    load?: { value: number; limit?: number; stage?: string; };
    /** For the counter a fight follows, of one of the party: the values where a rule of the system's thresholds starts, with its rule, as 13 Seriously Wounded (DAT-3). */
    thresholds?: { value: number; rule: string; }[];
    /** For the counter a fight follows, of one of the party: how it stands in the system's words (combat in-words), as hurt; low past their half, down at the last. */
    state?: { word: string; wound?: "low" | "down"; };
}

/** A number between two marks: where it is, where it started from, where it goes. */
export interface Progress
{
    value: number;
    from: number;
    to: number;
}

/** A free roll of a number of the sheet (D-280): the dice, by their sides, the number added to them, and both as a notation, such as 1d20+5. */
export interface SheetRoll
{
    notation: string;
    dice: number[];
    modifier: number;
    /** Why the system makes it better or worse, in its words, as Poisoned, even when the two cancel out (D-445). */
    odds?: { better: string[]; worse: string[]; };
    /** What its dice do past rolling, as keep the highest or explode once, for the page that throws them (D-292); none for dice that are only dice. */
    words?: NotationPart[];
}
