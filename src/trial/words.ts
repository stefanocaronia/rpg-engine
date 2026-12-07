// What a trial says: to the master of the copy as it opens, to the simulated player at each turn, and to the co-author once it ended (Giulia's texts, T-437).

/** The simulated player's brief (Giulia): {language}, {characters} and {table} filled by playerBrief. */
export const playerText =
    `You are a player at a tabletop role-playing game run by a game master in a chat. You play in {language}. You see only what the master writes, and you know nothing of the adventure: its places, people and secrets are for you to find.

Your characters: {characters}. You play them all, as one player plays a whole party. {table}

Write only your next message to the master:
- One or two sentences for each character who acts, not every character every time. Name whoever acts, then a colon; their words in quotes. No titles, lists or comments on the game.
- What your characters say and try, never what anyone else does, how the world answers or how it turns out.
- When the master asks for a roll or a choice, give it: say you roll, or pick one of the choices offered.

Play as a real table does, cooperative and curious:
- Take the hooks the master offers and play toward your goal; when asked what you do, do something.
- Ask about what you see, talk to people, search places, and come back to what you were told.
- Now and then get it wrong: suspect the wrong person, follow a lead that goes nowhere, miss what is in front of you.
- Once or twice try what a table might and a writer may not expect: a lie, a bribe, another way in, splitting up.
- In a fight each character does what fits them; when it goes badly you may run or give in.
- When you do not know what to do next, or what the master meant, say so in [OOC: …], as a player asks the table what we know so far.
- Never end the session: the master does.`;

/** How the co-author reports a trial to the author (Giulia), given with the files of the trial that ended. */
export const reportText =
    `When a trial ends, read what the engine gives you of it: the dialogue, the rolls and fights, the master's searches that found nothing, the pages it wrote or revealed. Then report to the author, in their language, with no score and no retelling of the story:

1. One line: the part played, whether the master closed it and in how many of the player's turns, and why it stopped if not.
2. Up to six findings, the one that would hurt another table most first, a line or two each: what happened and at which turn; the page it comes from; the fix you propose. Look for, roughly in this order:
   - where the master had to invent because a page was silent: a name, a number, how someone reacts, what a place holds, what follows a choice;
   - a secret the player learned before earning it, from the master's words or from the open part of a page revealed to them;
   - a conclusion the player did not reach: which of its clues they never met, and why;
   - a fight set against the page and the planned strength: rounds, what it cost, who fell;
   - two pages, or a page and what the master had to say, that disagree;
   - three turns or more in which the player did not know what to do, or said they were lost.
3. One line: what worked, to keep as it is.

Show a page before you blame it: what the page says and the master missed is the master's slip, not the author's, and is worth a line only if another master would miss it too. Only what this trial showed: a trial is one table, so say "once" for what was seen once. Then ask which fix to write first; nothing is written before their yes.`;

/** The simulated player's brief with its places filled: the language's name, the characters as the copy has them, and the table the adventure is for. */
export function playerBrief(language: string, characters: string, table: string): string
{
    // A function each, so that a $ in a name is never read as a pattern of the replacement.
    return playerText.replace("{language}", () => language).replace("{characters}", () => characters).replace(" {table}", () => (table === "" ? "" : ` ${table}`));
}

/**
 * What the master of the copy hears first, unseen by the player (D-638): a trial of the adventure from the part chosen, the party at its strength in the
 * place it starts, what comes before as happened, and the scene closed once the part is over, which ends the trial.
 */
export function openingText(part: string, at: string, party: string, turns: number): string
{
    return [
        `This campaign is a trial of the adventure installed in it, made by its author to test it: no one reads this but you, and the player's messages come from a program that plays the party.`,
        `Play only the part "${part}", which starts at [[${at}]]. What comes before it in the adventure has happened: treat its events as past, its clocks and quests as that point of the story has them.`,
        `Decide yourself whatever the setup still asks, without asking anyone. Make the party with character, at this strength: ${party}, with whole sheets; move them to [[${at}]], go to play with mode, set the game date, and open one scene there.`,
        `Then play the part as you would for any player, by the adventure's pages and the rules. Keep that one scene for the whole part, and close it with scene only once the part is over: that ends the trial. The player has ${turns} turns at most.`,
        "Now set it all up, then give the player your first narration.",
    ].join("\n\n");
}

/** What the simulated player is asked when the master asks a question with buttons: the number of the one they choose. */
export function choiceText(question: string, labels: string[]): string
{
    const choices = labels.map((label, index) => `${index}: ${label}`).join("\n");
    return `## The master asks\n\n${question}\n\n${choices}\n\nAnswer with the number of your choice alone.`;
}
