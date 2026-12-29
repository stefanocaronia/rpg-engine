// The shapes of what view shows of a place and its scene: the people, the place, its map, the fighters, and what they are worked out from.
import type { Context } from "../../../core/context.ts";
import type { EffectEnd } from "../../../effects/index.ts";
import type { KindLook } from "../../../map/index.ts";
import type { Page, World } from "../../../pages/index.ts";
import type { Knowledge } from "../../shared/characters/knowledge.ts";
import type { SeenEffect } from "../../shared/scene/effects.ts";
import type { TurnMark } from "../../shared/sheet/turn-uses.ts";
import type { ShownLevels } from "../levels.ts";

/** Someone at the place or in the scene as the player sees them: a name, or someone; their role and picture; for copies of a creature, how many. */
export interface ShownPerson
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415). */
    hostile?: true;
    /** Someone the character does not know, shown without a name. */
    stranger?: true;
    /** How many copies of a creature, in the open scene. */
    count?: number;
    /** What is on them (D-419): the party's effects with their end, of others only the conditions anyone sees (D-314). */
    effects?: SeenEffect[];
    /** A condition keeps them from acting (D-314). */
    inactive?: true;
    /** At 0, as Combat tells it (D-314): one of the party at the system's down point, another when a foe's counter in words says down. */
    down?: true;
    /** When down, for one the system hears in other words (`combat.in-words-for`), as a construct: their down mark's word, the last of them, and its drawing. */
    downMark?: DownMark;
    dead?: true;
}

/** The down mark of one the system hears in other words than its own (`combat.in-words-for`): the last of them, as broken, and its drawing if the system gives one. */
export interface DownMark
{
    word: string;
    icon?: string;
}

/** Where the player character is, as it knows it (VIEW-6). */
export interface ShownPlace
{
    name: string;
    image?: { file: string; version: number; };
    /** The places that hold it, the outermost first, of those the character knows. */
    within: string[];
    /** What holds there, nearest first: the environment's entries, then the places' effects with their end; each with its place, when the character knows it. */
    around: ({ name: string; value: string; place?: string; } | { effect: string; end?: EffectEnd; place?: string; })[];
    /** Its text as the character knows it (VIEW-3). */
    text: string;
    /** Its secrets in that text that only some of the player characters discovered, each with who (VIEW-12). */
    knownBy?: { secret: string; who: string[]; }[];
    /** The party and the characters the character knows who are there; never someone it does not know, who would give themselves away. */
    here: ShownPerson[];
    /** Its map, when it has one (GRD-6). */
    map?: ShownGrid;
    /** On a level of a structure, the levels the character knows of it and the passages between them (LVL-4). */
    levels?: ShownLevels;
}

/**
 * The map of the place where the party is (GRD-6, D-323): its squares as written, its legend, where its squares lead, the places the character does not know
 * left unnamed, and who stands where as the scene and VIEW-4 name them.
 */
export interface ShownGrid
{
    columns: number;
    rows: number;
    lines: string[];
    /**
     * Each symbol of the map, those every map has too, by the kind it is drawn as; never one not found yet, but to the author, marked `hidden`. A thing with a size takes `footprint` squares,
     * across and along; a game's own kind stands as the engine's thing `like`; a kind the game draws has its strokes in `draw`, and any kind of the game's own its `box`, 20 to a metre, and in `drawers`
     * the packages whose page code may draw it, the nearest to the campaign first (GRD-7).
     */
    legend: ({ symbol: string; name: string; kind: string; blocks?: true; difficult?: true; hidden?: true; drawers?: string[]; } & KindLook)[];
    /** How its ground looks (D-325): floor, cave, paving, a biome, or plain. */
    ground: string;
    /** Where its ground is a floor and the legend names a ground, how that looks: cave, paving, a biome, or plain (GRD-2). */
    openGround?: string;
    exits: { square: string; to?: string; }[];
    /** Who stands where: the side of what they fill, when more than a square, and how far from the player character, in the player's units (GRD-4, D-328). */
    at: (ShownPerson & { square: string; side?: number; distance?: string; })[];
    /** On the player character's turn in a fight, the squares it can still reach with what is left of its speed (D-328). */
    reach?: string[];
}

/**
 * Someone in a fight as the player sees them (D-314): their counter, the party's as numbers and a foe's in words, or none; what is on them, the party's as their
 * line gives it, with its end, for others only the conditions anyone sees, by name; whether they cannot act; what they keep alive; whether down.
 */
export interface Fighter
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415). */
    hostile?: true;
    stranger?: true;
    /** Whose turn it is: the one of two strangers seen alike, as two hooded men, whom the turn's name alone cannot tell. */
    acting?: true;
    /** Who comes next as the engine works it out (SCN-6): after an order set again in the middle of a round, the first who has not acted, not the one after. */
    next?: true;
    health?: string;
    /** How hard a foe heard in words is hit: low in the lower half of the system's words, down at the last. */
    wound?: "low" | "down";
    effects: SeenEffect[];
    inactive?: true;
    keeps?: string[];
    /** One of the party at the system's down point (D-516). */
    down?: true;
    /** When down, one of the party or a foe whose counter says down, for one the system hears in other words, as a construct: their down mark. */
    downMark?: DownMark;
}

/** The open scene as the player sees it (VIEW-6): who is in it as in VIEW-4, and the order of the turns. */
export interface ShownScene
{
    title: string;
    type: string;
    /** The game date it opened. */
    since?: string;
    /** What is happening now, as the master wrote it for the player (SCN-11). */
    now?: string;
    place?: string;
    who: ShownPerson[];
    order?: string[];
    turn?: string;
    round?: number;
    /** What who acts has used of the turn (TRN-4). */
    marks?: TurnMark[];
    /** In a fight, each one in it, in the order of the turns when there is one (D-314). */
    fighters?: Fighter[];
}

/** What the view reads to show the place and the scene: the campaign, the world, what the character knows, and who the party are. */
export interface PlaceSight
{
    root: string;
    context: Context;
    world: World;
    knowledge: Knowledge;
    party: Page[];
    /** The game system's words in the campaign's language, by their English (D-403): effects named in it are its conditions too. */
    words?: Record<string, string>;
    /** Whose place the view shows, when not the player character's in the foreground (D-651): one of the party, or where the one acting stands; standOf gives it. */
    stand?: Page;
}

/** One place where some of the living party stands, as the player character knows it, with who is there, the player characters first (D-651). */
export interface PartyPlace
{
    place: string;
    who: string[];
}
