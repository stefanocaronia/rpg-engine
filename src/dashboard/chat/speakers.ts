// Who speaks in the chat where more than one player character plays (T-273): the choice beside the player's words, whose name the table puts in front of
// them for the master, and the small token in their bubble. With one character none of it shows, and the chat is as it always was.
import type { Member } from "../data.ts";

/** Who the player picked to speak, and who the page called to speak then: once that one changes, as a fight's turn passes, the pick lapses. */
export interface PickedSpeaker
{
    name: string;
    over: string | undefined;
}

/** Who may speak in the chat, who speaks now, by name, and what picks another. */
export interface Speakers
{
    list: readonly Member[];
    speaking: string | undefined;
    onPick(name: string): void;
}

/** The player characters who may speak: the living ones, where more than one plays; none with one. */
export function speakersOf(party: readonly Member[]): Member[]
{
    const living = party.filter((member) => member.role === "pc" && !member.dead);
    return living.length > 1 ? living : [];
}

/**
 * Who speaks now: the one picked while the page still calls the same one; else the one called, whose turn it is in a fight or the one in the foreground;
 * else the first. None where no choice shows.
 */
export function speakerNow(speakers: readonly Member[], picked: PickedSpeaker | undefined, called: string | undefined): Member | undefined
{
    const named = (name: string | undefined): Member | undefined => speakers.find((member) => member.name === name);
    const kept = picked !== undefined && picked.over === called ? named(picked.name) : undefined;
    return kept ?? named(called) ?? speakers[0];
}
