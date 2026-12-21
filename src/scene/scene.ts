import { z } from "zod";
import { comparableText } from "../core/text.ts";

/** The kinds of scene, so that the master can see the variety of the game (D-39, D-111). */
export const sceneTypes = ["combat", "social", "exploration", "travel", "rest", "challenge", "other"] as const;

/** A numbered copy of a creature in the scene, such as Annegato 1: the creature it copies, and only what it changed (D-110, INH-14). */
export type SceneCopy = { creature: string; } & Record<string, unknown>;

/** The open scene (D-113): who is in it, the copies of creatures, and the order of turns when the game has one. */
export interface Scene
{
    title: string;
    type: string;
    /** A link to the place, such as [[Ossario]]. */
    place?: string;
    /** The game date the scene opened. */
    opened?: string;
    /** What is happening now, in one line as the player sees it, for their dashboard (SCN-11). */
    now?: string;
    /** Links to the characters in the scene. */
    with: string[];
    copies: Record<string, SceneCopy>;
    /** The place each copy that move took down into a place inside the scene's stands in, such as a deck below: by the copy's name, a link (CON-3). */
    within?: Record<string, string>;
    /** The places a fight with turns went out of, with the party, where its copies stay on their squares, as links (CON-3, CON-6). */
    behind?: string[];
    order?: string[];
    round?: number;
    turn?: string;
    /** Who has had their turn in this round, before the one whose turn it is: a new order in the middle of a round keeps them done (SCN-6, T-564). */
    acted?: string[];
    /** Who left the scene: their names are never given again to a copy in it, and the log keeps them. */
    left?: string[];
    /** The copies that left, as they were when they left: what overcoming them gives counts when the scene closes (DAT-11). */
    gone?: Record<string, SceneCopy>;
    /** How many squares of a map the one whose turn it is has moved in it (GRD-5): it counts only for that round and turn. */
    moved?: { round: number; turn: string; squares: number; };
    /** What each one used of their turn since it last came back, as the master marks it (TRN-1): action, attack, reaction. */
    used?: Record<string, string[]>;
    /** Who attacks the party, as the master marks them, characters or copies by name (D-415): the player's dashboard shows it in a fight. */
    hostile?: string[];
    /**
     * What the player character sees of someone, by the character's or the creature's name, such as brigante incappucciato (D-416): the player is given it
     * instead of the name, known or not, while the scene keeps them (D-568).
     */
    seen?: Record<string, string>;
}

// Loose: keys written by hand in the scene stay.
const sceneSchema = z.looseObject({
    title: z.string().min(1),
    type: z.enum(sceneTypes),
    place: z.string().optional(),
    opened: z.string().optional(),
    now: z.string().optional(),
    with: z.array(z.string()).default([]),
    copies: z.record(z.string(), z.looseObject({ creature: z.string() })).default({}),
    within: z.record(z.string(), z.string()).optional(),
    behind: z.array(z.string()).optional(),
    order: z.array(z.string()).min(1).optional(),
    round: z.number().int().positive().optional(),
    turn: z.string().optional(),
    left: z.array(z.string()).optional(),
    gone: z.record(z.string(), z.looseObject({ creature: z.string() })).optional(),
    // Written by hand, who is hostile may be one text, a list of one, and what is seen a number, as a text.
    hostile: z.union([z.array(z.string()), z.string().transform((one) => [one])]).optional(),
    seen: z.record(z.string(), z.union([z.string(), z.number().transform(String)])).optional(),
    // What the engine counts, never the master: written wrongly by hand it is forgotten, never a scene that cannot be read.
    moved: z.object({ round: z.number().int().positive(), turn: z.string(), squares: z.number().nonnegative() }).optional().catch(undefined),
    used: z.record(z.string(), z.array(z.string())).optional().catch(undefined),
    acted: z.array(z.string()).optional().catch(undefined),
});

/** The open scene, checked; a scene written wrongly by hand fails with what is wrong. */
export function readScene(value: unknown): Scene
{
    const parsed = sceneSchema.safeParse(value);

    if (!parsed.success) {
        throw new Error(`${parsed.error.issues.map((issue) => `${issue.path.join(".") || "scene"}: ${issue.message}`).join("; ")}.`);
    }

    return parsed.data as Scene;
}

/** Names for `count` new copies of a creature, numbered after the copies of it that `taken` already holds: Annegato 3, Annegato 4. */
export function copyNames(creature: string, count: number, taken: string[]): string[]
{
    const prefix = `${comparableText(creature)} `;
    const used = taken.map(comparableText).filter((name) => name.startsWith(prefix)).map((name) => Number(name.slice(prefix.length))).filter(Number.isSafeInteger);
    const last = Math.max(0, ...used);
    return Array.from({ length: count }, (_, index) => `${creature} ${last + index + 1}`);
}

/**
 * The turn after the current one, and the round: the first of the order who has not acted in the round, nor has the turn now (SCN-6, T-564); when none is
 * left, the first, in the next round.
 */
export function nextTurn(order: string[], turn: string | undefined, round: number, acted?: string[]): { turn: string; round: number; }
{
    const done = actedInRound(order, turn, acted).map(comparableText);
    const next = order.find((name) => (turn === undefined || comparableText(name) !== comparableText(turn)) && !done.includes(comparableText(name)));
    return next === undefined ? { turn: order[0], round: round + 1 } : { turn: next, round };
}

/** Who has acted in the round: as the scene keeps it, or, where it keeps none, as in a scene saved before it did, those before the one whose turn it is. */
export function actedInRound(order: string[], turn: string | undefined, acted: string[] | undefined): string[]
{
    const index = turn === undefined ? -1 : order.findIndex((name) => comparableText(name) === comparableText(turn));
    return acted ?? order.slice(0, Math.max(0, index));
}
