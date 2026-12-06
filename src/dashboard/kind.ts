// What the campaign is for, as the page last read it (D-627): a game to play, or an adventure its author writes with the co-author, whose page shows the
// world, the map and the quests in the clear and nothing of play (D-625, AUT-6).
let writingNow = false;

/** Whether the campaign is for writing an adventure. */
export function writing(): boolean
{
    return writingNow;
}

/** Sets what the campaign is for, from a reading of view; whether it changed. */
export function setWriting(next: boolean): boolean
{
    const changed = next !== writingNow;
    writingNow = next;
    return changed;
}
