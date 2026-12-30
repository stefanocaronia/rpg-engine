import type { LoggedTarget } from "../dice/target.ts";

/** What the player answered, or the question to ask them in words; told where no page shows it (ASK-17). */
export type AskResult = Asked;

type Asked =
    | { kind: "roll"; id: string; who: string; check: string; stake: string; text: string; total: number; faces: number[]; target?: LoggedTarget; knowledge?: string; notes?: string[]; atTable?: true; }
    | { kind: "changed"; }
    | { kind: "chose"; answer: string; }
    // An author's answer while an adventure is written, already in the co-author's words (D-632).
    | { kind: "authored"; text: string; }
    | { kind: "said"; words: string; }
    | { kind: "moved"; text: string; }
    | { kind: "stays"; }
    // The cards the player picked, moved, as the master may know them; or none moved (ASK-19).
    | { kind: "picked"; text: string; }
    | { kind: "no cards"; }
    | { kind: "spent"; text: string; }
    | InWords;

// What the call asked, for the master to ask it again in words: the player has not seen it.
type InWords = { kind: "unanswered" | "unavailable" | "absent" | "physical" | "dice in words"; asked: string; };

/** One button: a check with its dice and the field of the sheet it rolls, when it names one; or an answer. */
export interface Option
{
    label: string;
    notation?: string;
    field?: string;
}
