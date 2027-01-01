// What the campaign is for, as the page last read it (D-627): a game to play, or an adventure its author writes with the co-author, whose page shows the
// world, the map and the quests in the clear and nothing of play (D-625, AUT-6).
let writingNow = false;

/** Whether the campaign is for writing an adventure. */
export function writing(): boolean
{
    return writingNow;
}

/** What `say` says where a game is spoken of on an author's page, as the trial's: with its master, not the co-author. */
export function asPlayed<Said>(say: () => Said): Said
{
    const was = writingNow;
    writingNow = false;

    try {
        return say();
    } finally {
        writingNow = was;
    }
}

/** Sets what the campaign is for, from a reading of view; whether it changed. */
export function setWriting(next: boolean): boolean
{
    const changed = next !== writingNow;
    writingNow = next;
    return changed;
}
