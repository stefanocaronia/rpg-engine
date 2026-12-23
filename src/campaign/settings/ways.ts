/** What a fall means (D-13, D-141): the character never dies, dies only when it matters, or as the dice say. */
export const lethalities = ["narrative", "epic", "dice"] as const;

/** When the game may go back (D-55): never, to the last end of a scene once the player character dies, or to any save, which the player may also ask for. */
export const saveModes = ["permadeath", "checkpoint", "free"] as const;

/**
 * What the engine does with git in a campaign that is a repository (D-576): nothing; only the changes of the copy online, at the player's asking, never a
 * commit, as in a copy kept to look at; a commit at each session's start, save and end of a scene; or a push too.
 */
export const gitWays = ["off", "pull", "commit", "push"] as const;

/** Whether the saves or the chats go into the campaign's repository (D-576): left out, as when unset, or in. */
export const gitIncludeWays = ["out", "in"] as const;

/** How much the master teaches the game, out of the story (D-347): the story alone, a hint now and then, or each rule as it first comes up. */
export const mentorWays = ["off", "hints", "tutorial"] as const;

/** Who rolls the player character's dice (D-241): rpg, or the player with their own, telling the values; the master's are always rolled by rpg. */
export const diceWays = ["digital", "physical"] as const;

/** Whether the master's rolls for anyone outside the party are hidden (D-287): behind the screen, unset too, or in view; the party's are always shown. */
export const masterRollWays = ["behind the screen", "in view"] as const;

/**
 * Who voices the characters (D-490), where the AI app has subagents: a character as a subagent of its own at key moments, the master chooses (auto); the master
 * always; always for the companions and the main characters; always for everyone.
 */
export const voiceWays = ["master", "auto", "important", "always"] as const;

export { unitSystems } from "../../core/length.ts";

/** Which pictures the engine has made, where it can (D-308, D-388, D-420): none, only those the player asks for, or one for each new place, quest and one met. */
export const pictureWays = ["none", "on request", "new elements"] as const;

/**
 * Who makes the pictures (D-572): the chat in use by its own means, as when unset, Codex, Antigravity (T-251), ElevenLabs, which the engine calls itself
 * (D-645), or another tool the player names in the chat; any other value is that tool's name.
 */
export const pictureMakers = ["chat", "codex", "antigravity", "elevenlabs", "other"] as const;

/** How much of the chat the master keeps in mind before the host sums it up, by the player's choice, in tokens (D-646); normal when unset. */
export const memorySizes = { normal: 200_000, long: 400_000, "very long": 1_000_000 } as const;

export const memories = Object.keys(memorySizes) as (keyof typeof memorySizes)[];

/** How the companions come (D-76, D-221): none, made in session zero with the player or by the master, or met in play. */
export const companionWays = ["none", "made with the player", "made by the master", "met in play"] as const;

/** How far ahead a world without a written campaign is made (D-80): as it is needed, or all at the start. */
export const preparations = ["on the fly", "all at the start"] as const;

/** How long a campaign without a written world plays (D-558): one evening, a few sessions, or open, its adventures one after another. */
export const lengths = ["one evening", "a few sessions", "open"] as const;

/** How the player character comes (D-557): made with the player, made by the master, or the player's own, a character they already have. */
export const characterWays = ["made with the player", "made by the master", "the player's own"] as const;

/** How the master writes (D-395): plain, the core's own, literary, pulp or wry; the tone stays in the premise, and an author takes its place. */
export const proseWays = ["plain", "literary", "pulp", "wry"] as const;

/** How the master builds what they invent (D-395): situations, the core's own, arcs, episodes or a mystery; a written adventure keeps its own. */
export const storyWays = ["situations", "arcs", "episodes", "mystery"] as const;
