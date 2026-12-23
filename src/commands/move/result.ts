/** What move did, as its output tells it (CON-8, ENV-5). */
export interface MoveResult
{
    moved: string[];
    /** Those that were already only there. */
    already: string[];
    to: string;
    /** The destination and what holds it, nearest first. */
    chain: string[];
    /** The other characters right in the destination. */
    there: string[];
    /** What changes around the characters who moved. */
    here: string[];
    noLonger: string[];
    notes: string[];
    problems: string[];
    /** Who stands on a square of the place's map now (GRD-3), and the place; how far they went, and from where, when the game counts it (GRD-5). */
    placed?: { who: string; square: string; place: string; distance?: string; from?: string; already?: boolean; };
}
