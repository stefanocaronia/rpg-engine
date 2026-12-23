import { type CountedByGame, levelMeaning } from "../levels.ts";
import { mentorWays, pictureMakers } from "./ways.ts";

/**
 * What the chosen difficulty, rigor or mentor means, as status and config give it, the rigor with what the game counts itself, a custom one with the levels of
 * its items as custom-difficulty or custom-rigor writes them (T-132); undefined for another setting or a value it does not take.
 */
export function settingMeaning(name: string, value: unknown, counted?: CountedByGame, custom?: unknown): string | undefined
{
    if ((name === "difficulty" || name === "rigor") && typeof value === "string") {
        return levelMeaning(name, value, counted, custom);
    }

    const meanings: Record<string, Record<string, string> | undefined> = { mentor: mentorMeanings, "pictures-by": pictureMakerMeanings, ...styleMeanings };
    const own = Object.hasOwn(meanings, name) ? meanings[name] : undefined;
    return typeof value === "string" && own !== undefined && Object.hasOwn(own, value) ? own[value] : undefined;
}

/** What each way of the mentor means to the master, which config gives for the chosen one, and the player's change of it on the dashboard (D-347). */
const mentorMeanings: Record<(typeof mentorWays)[number], string> = {
    off: "the story alone: no tips or explanations of yours, only your answers to what the player asks in [OOC: …]",
    hints: "a tip of a sentence or two, in [OOC: …], before a choice that matters and when a rule slips by, as the mentor's part of your instructions says; no lessons",
    tutorial: "each mechanic explained the first time it comes up, the whole sum of a roll shown, a debrief after fights and at the end of a session, "
        + "as the mentor's part of your instructions says",
};

/** What each way of making the pictures means to the master, which config gives for the chosen one, and the player's change of it on the dashboard (D-572). */
const pictureMakerMeanings: Record<(typeof pictureMakers)[number], string> = {
    chat: "you make them by this chat's own means, as image gives them",
    codex: "Codex makes them on this computer; where it cannot, the player chooses on the dashboard what to do",
    antigravity: "Antigravity paints them on this computer, started apart from its own chats, from the player's Google plan; where it cannot, the player chooses on the dashboard what to do",
    elevenlabs: "the engine makes them with ElevenLabs, on the player's sign-in; where it cannot, the player chooses on the dashboard what to do",
    other: "another image tool of yours, not named yet, never in a chat the dashboard opened: ask the player which, then set its name with config pictures-by",
};

/** What each way of writing and of building the story means to the master, which config gives for the chosen one (D-395). */
const styleMeanings: Record<string, Record<string, string>> = {
    prose: {
        plain: "short sentences, one concrete detail a thing, as your instructions write",
        literary: "more room at the high points, images and subtext, as the prose part of your instructions says",
        pulp: "tense action, strong colours, every message ending on a threat or a hook, as the prose part of your instructions says",
        wry: "a narrator with a half smile at the world, never at the character, as the prose part of your instructions says",
    },
    story: {
        situations: "a world of factions, threats with their clocks and places with secrets, no main plot, as your instructions write",
        arcs: "a central threat that advances by stages, the party's own arcs woven in, as the story part of your instructions says",
        episodes: "a story that closes each session, with a thread that comes back, as the story part of your instructions says",
        mystery: "every story an investigation, its truth written first in the secrets, as the story part of your instructions says",
    },
};

/** The longest text the player's own words of how the master writes may be, by setting (D-395). */
export const styleTextLengths = { author: 80, style: 300 } as const;
