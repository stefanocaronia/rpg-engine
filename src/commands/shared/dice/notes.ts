/** The stake stated before the player's roll, which holds whatever the master rolls after it: echoed where an asked roll comes back, said where physical dice do. */
export function stakeNote(stake?: string): string
{
    const holds = "nothing you tell later undoes it, and a later roll of yours decides only what it leaves open.";
    return stake === undefined
        ? `The stake you stated before this roll holds once the outcome is known: ${holds}`
        : `The stake you stated: «${stake}». Once the outcome is known it holds as stated: ${holds}`;
}

/** At the table, what the master writes for a roll the player sees: its mark, where the page draws it. */
export function rollMarkNote(id: string): string
{
    return `In the story write [roll ${id}] where it decides: the page shows the roll there, so never write its numbers yourself.`;
}
