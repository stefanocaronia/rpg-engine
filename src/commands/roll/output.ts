import type { LoggedTarget } from "../shared/dice/target.ts";

export type RollOutput =
    | {
        kind: "roll";
        id: string;
        text: string;
        total: number;
        /** How the roll went against the target given (ASK-16). */
        target?: LoggedTarget;
        why?: string;
        who?: string;
        check?: string;
        physical: boolean;
        hidden: boolean;
        screened?: true;
        stranger?: true;
        fingerprint?: string;
        note?: string;
        kept?: string;
        real?: string;
        /** Rolled in the table's own chat, whose page draws a shown roll where the master marks it. */
        atTable?: true;
    }
    | { kind: "reveal"; id: string; text: string; proof: string; sha256: string; fingerprint: string; };
