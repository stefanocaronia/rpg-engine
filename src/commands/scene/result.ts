// What scene takes and gives back: the actions, its input as read, each action's result

export const actions = ["open", "add", "leave", "order", "next", "use", "now", "hostile", "calm", "close"] as const;

export type Action = (typeof actions)[number];

export interface SceneInput
{
    action: Action;
    title?: string;
    type?: string;
    place?: string;
    with?: string[];
    creatures?: string[] | Record<string, number>;
    who?: string[];
    order?: string[];
    uses?: string;
    by?: string;
    now?: string;
    summary?: string;
    seen?: string[] | Record<string, string>;
    told?: string;
}

export type SceneResult =
    | ({ action: "open"; title: string; type: string; opened?: string; place?: string; members: Member[]; around: string; part: string; seen?: Record<string, string>; } & Brought)
    | ({ action: "add"; title: string; place?: string; members: Member[]; ordered: boolean; seen?: Record<string, string>; seenAs?: SeenAs; } & Brought)
    | { action: "leave"; left: Member[]; turns?: Turns; noTurns: boolean; ended: string[]; cards?: string[]; acting?: string; fightOver?: true; unacted?: Unacted; }
    | ({ action: "order" | "next"; noTurn: string[]; ended: string[]; acting?: string; part?: string; atTable?: true; started?: true; noMap?: string; unmarked?: string[]; } & Turns)
    | { action: "order-ended"; title: string; hostile: string[]; ended: string[]; unacted?: Unacted; }
    | { action: "no-turns"; title: string; inScene: string; }
    | { action: "told-after"; title: string; }
    | { action: "now"; title: string; now?: string; type?: string; members: string[]; }
    | { action: "use"; line: string; }
    | { action: "hostile" | "calm"; title: string; marked: string[]; hostile: string[]; turns?: true; map?: string; fightOver?: true; ended?: string[]; unmarked?: string[]; }
    | ({
        action: "close";
        title?: string;
        rounds?: number;
        copies: Member[];
        gone?: Member[];
        unreadable?: string;
        ended: string[];
        endless: string[];
        rewards?: string[];
        fallen?: string;
        /** The cards the copies held, now in the discards (CRD-3). */
        cards?: string[];
        afterPeak?: string;
        quests: string[];
        unacted?: Unacted;
        chapter?: number;
        craft?: string;
    } & Saved);

/** The order of turns, where the scene has one, and whether the turn is the player's character's. */
export interface Turns
{
    order: string[];
    round: number;
    turn: string;
    player: boolean;
    /** Who has had their turn in the round, skipped as the turns go on (T-564). */
    acted?: string[];
    /** More than one living player character, each handed their turn by name (D-480 (5)). */
    several?: true;
}

/** The foes of a round whose turn never came, as the turns ended or they left (T-564). */
export interface Unacted
{
    names: string[];
    round: number;
}

/** Someone in the scene, with their counters. */
export interface Member
{
    name: string;
    counters: Record<string, unknown>;
    /** A character's effects with their end, such as "Poisoned until day 1, 19:00". */
    effects?: string[];
}

/** Copies that entered with no words of their own while their creature has some: they show by those, "brigante con l'accetta" as Brigante. */
export interface SeenAs
{
    copies: string[];
    creature: string;
    words: string;
}

/** Who of the party a scene brought into its place, and what that set off (CON-6). */
export interface Brought
{
    moved: string[];
    notes: string[];
}

/** The save the end of a scene made, or why it made none (SAV-3). */
export interface Saved
{
    saved?: string;
    unsaved?: string;
}
