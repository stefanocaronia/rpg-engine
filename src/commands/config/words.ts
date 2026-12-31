// What each player setting and setup question is, in the player's words
import {
    characterWays,
    companionWays,
    customLevel,
    diceWays,
    difficulties,
    gitIncludeWays,
    gitWays,
    lengths,
    lethalities,
    listLimits,
    masterRollWays,
    memories,
    mentorWays,
    pictureMakers,
    pictureWays,
    preparations,
    proseWays,
    rigors,
    saveModes,
    storyWays,
    styleTextLengths,
    unitSystems,
    voiceWays,
} from "../../campaign/index.ts";

export const styleSettingNames = ["prose", "story", "author", "style"];

// The game time between sessions the dashboard offers (D-133): stopped, a day of the game for each real week, or as real time.
export const betweenSessionsWays = ["stops", "1d per 7d", "1d per 1d", "real"] as const;

/** The settings the player changes on the dashboard (D-341): how the game plays for them; the master's own, as house rules, coins and precedents, stay in the chat. */
export const playerSettingNames = [
    "difficulty",
    "custom-difficulty",
    "lethality",
    "saves",
    "rigor",
    "custom-rigor",
    "between-sessions",
    "mentor",
    "learned",
    "prose",
    "story",
    "author",
    "style",
    "dice",
    "master-rolls",
    "units",
    "voices",
    "pictures",
    "pictures-by",
    "memory",
    "lines",
    "veils",
    "orders",
    "language",
    "git",
    "git-saves",
    "git-sessions",
] as const;

/** The settings of git (D-576), which count, and which the dashboard shows, only where the campaign's folder is a git repository. */
export const gitSettingNames: string[] = ["git", "git-saves", "git-sessions"];

// What each of the player's settings is, and what its values mean to the player, in their words rather than the master's.
export const playerWords: Record<(typeof playerSettingNames)[number], PlayerWords> = {
    difficulty: {
        about: "how hard the world plays",
        values: [...difficulties, customLevel],
        means: {
            story: "fights low, foes naive, clues obvious, resources plentiful",
            easy: "fights low to moderate, simple foes, resources generous",
            normal: "fights moderate to high, sensible foes, resources standard",
            hard: "fights high, smart and tenacious foes, resources scarce",
            brutal: "fights far beyond, optimized and fanatical foes, resources very scarce",
            custom: "each part at its own level, chosen below",
        },
    },
    "custom-difficulty": { about: "how hard each part of the world plays", values: difficulties },
    lethality: { about: "what a fall means", values: lethalities, means: { narrative: "your character never dies", epic: "your character dies only when it matters", dice: "the dice decide" } },
    saves: {
        about: "when the game may go back",
        values: saveModes,
        means: { permadeath: "never: what happens stays; only starting the campaign over", checkpoint: "only when all is lost: back to the end of the last scene", free: "back to any save, and a save whenever you ask" },
    },
    rigor: {
        about: "how closely food, light, fatigue and the like follow the rules",
        values: [...rigors, customLevel],
        means: {
            smooth: "only when the story turns on them",
            rules: "as written: food and water each day, light as it burns, fatigue and encumbrance",
            simulation: "as written, and beyond: wear, spoilage, weather",
            custom: "each part at its own level, chosen below",
        },
    },
    "custom-rigor": { about: "how closely each part follows the rules", values: rigors },
    // The few rates the dashboard offers (D-133); one written in the chat or by hand shows as it is, beside them.
    "between-sessions": {
        about: "whether the story's time runs while you are away, from one session to the next",
        values: betweenSessionsWays,
        means: {
            stops: "the world waits for you: the story picks up at the moment you left it",
            "1d per 7d": "a day of the story for each week you are away: when you come back, at your first move the master lets it pass and tells what the world did meanwhile",
            "1d per 1d": "a day of the story for each day you are away: when you come back, at your first move the master lets it pass and tells what the world did meanwhile",
            real: "the story's clock is yours: it is always the day and the hour it is for you, and whoever you meet knows how long you were away",
        },
        unset: "stops",
    },
    mentor: {
        about: "how much the master teaches the game, out of the story",
        values: mentorWays,
        means: {
            off: "only the story; whenever you want to ask out of the game, write it in square brackets, [OOC: …], or use Out of the game in the chat",
            hints: "a short note before big choices and when a rule slips by",
            tutorial: "each rule explained the first time, the numbers shown, a short review after fights",
        },
        // Unset, the master is given no mentor's part: it plays as off (D-347).
        unset: "off",
    },
    learned: {
        about: "what the master has explained: take one off to have it explained again",
        added: "they know it already: no need to explain it",
        takenOff: "explain it again the next time it comes up",
    },
    prose: {
        about: "how the master writes",
        values: proseWays,
        unset: "plain",
        means: {
            plain: "short sentences, one concrete detail at a time",
            literary: "more room at the high points, images and subtext",
            pulp: "tense action, strong colours, each message ending on a threat or a hook",
            wry: "a narrator with a half smile at the world, never at your character",
        },
    },
    story: {
        about: "how the master builds the stories they invent; a written adventure keeps its own",
        values: storyWays,
        unset: "situations",
        means: {
            situations: "factions, threats and places with secrets, no main plot: you choose where to go",
            arcs: "a central threat that advances by stages, your character's own story woven in",
            episodes: "a story that closes each session, with a thread that comes back",
            mystery: "every story an investigation, its truth decided before you start",
        },
    },
    author: {
        about: "an author the master writes like: their way of telling, never their sentences, names or places",
        most: styleTextLengths.author,
        cleared: "write as the prose setting says again",
    },
    style: {
        about: "your own wishes for how the master writes, in a few words, such as third person, past tense",
        most: styleTextLengths.style,
        cleared: "their own words on how you write no longer hold",
    },
    dice: { about: "who rolls your character's dice", values: diceWays, means: { digital: "rolled in the game, on the dashboard", physical: "you roll your own and tell the values" } },
    "master-rolls": {
        about: "the master's rolls for foes and the characters you meet; yours and your companions' are always in view",
        values: masterRollWays,
        means: { "behind the screen": "hidden: the master tells you only what comes of them", "in view": "shown among the rolls, beside yours" },
        unset: "behind the screen",
    },
    units: { about: "the units of the story", values: unitSystems, means: { metric: "metres and kilometres", imperial: "feet and miles" } },
    voices: {
        about: "who speaks for the characters you meet",
        values: voiceWays,
        means: {
            master: "the master, always",
            auto: "at key moments, as the master chooses, the character themselves, knowing only what they know, where your AI app can",
            important: "always the character themselves for your companions and the main characters, the others only at key moments: slower answers, and more of your plan",
            always: "always the character themselves, for everyone: much slower answers, and much more of your plan",
        },
        unset: "auto",
    },
    pictures: {
        about: "the pictures of places, quests and those you meet",
        values: pictureWays,
        means: { none: "no pictures", "on request": "those you ask for", "new elements": "one for each new place and quest, and for each one you meet" },
    },
    // Any other value names an image tool of the master's, which the page shows as written (D-572).
    "pictures-by": {
        about: "who makes the pictures",
        values: pictureMakers,
        means: {
            chat: "the master's app, the one chosen beside the chat, by its own means and from your plan",
            codex: "Codex paints them on this computer, from your ChatGPT plan (Plus or higher)",
            antigravity: "Antigravity paints them on this computer, from your Google plan (a paid one: on the free plan its image tool fails)",
            elevenlabs: "RPG Engine makes them with ElevenLabs, from your ElevenLabs plan, once you connect it below",
            other: "another image tool connected to your AI app: the master asks you which in the chat",
        },
        unset: "chat",
    },
    // The size in tokens and what it costs, said in full (D-646).
    memory: {
        about: "how much of the chat the master keeps in mind before summing it up, from the next chat",
        values: memories,
        means: {
            normal: "200,000 tokens: the master sums up the chat sooner, and each turn costs the least of your plan",
            long: "400,000 tokens: the master remembers the recent story more faithfully, and each turn costs more of your plan",
            "very long": "1,000,000 tokens: the master remembers the recent story most faithfully, and each turn costs much more of your plan",
        },
        unset: "normal",
    },
    lines: { about: "what must never appear in the game" },
    veils: { about: "what happens only off screen, without details" },
    // The standing orders, always before the master: their longest item, which the page's field keeps to (D-563).
    orders: {
        about: "the orders you give your companions, kept until you lift one",
        added: "the companions keep it from now on, as their pages allow",
        takenOff: "the companions no longer keep it",
        most: listLimits.orders?.length,
    },
    language: { about: "the language the master plays in, and the page's too when it is translated" },
    git: {
        about: "what the engine does with git, as this campaign's folder is a git repository",
        values: gitWays,
        means: {
            off: "nothing: you keep the repository yourself",
            pull: "only the changes of the copy online, when you get them; never a commit or a push, as for a copy you only look at",
            commit: "a commit at the start of each session, at each save and at each end of a scene",
            push: "a commit at the start of each session, at each save and at each end of a scene, then a push",
        },
        unset: "off",
    },
    "git-saves": {
        about: "whether the saves go into the repository",
        values: gitIncludeWays,
        means: { out: "the repository keeps the story without them", in: "each save's zip too, which makes the repository grow quickly" },
        unset: "out",
    },
    "git-sessions": {
        about: "whether your chats with the master go into the repository",
        values: gitIncludeWays,
        means: { out: "they stay on this computer", in: "everything you wrote to the master: keep the repository private" },
        unset: "out",
    },
};

/**
 * What a setting of the player's is to them, its values and what each means; what the master does when an item is added to a list or taken off it, or a text
 * cleared; the value shown while it is unset, the core's own; the longest text of the player's own words, or of each item of a list.
 */
export interface PlayerWords
{
    about: string;
    means?: Record<string, string>;
    values?: readonly string[];
    added?: string;
    takenOff?: string;
    cleared?: string;
    unset?: string;
    most?: number;
}

// What the setup asks besides the player's settings (D-370): how the player character and the companions come, how far ahead a world is made and how long it
// plays, the campaign's name.
export const setupWords: Record<string, { about: string; values?: readonly string[]; means?: Record<string, string>; labels?: Record<string, string>; }> = {
    companions: {
        about: "how companions come to your side",
        values: companionWays,
        means: {
            none: "you play alone",
            "made with the player": "you make them with the master in session zero",
            "made by the master": "the master makes them in session zero",
            "met in play": "you meet them in the story",
        },
    },
    preparation: {
        about: "how far ahead the master makes the world",
        values: preparations,
        means: { "on the fly": "just before it is needed, so the story can go anywhere", "all at the start": "all of it before the first scene" },
    },
    length: {
        about: "how long the story you play lasts; at its end you can always go on",
        values: lengths,
        means: {
            "one evening": "one adventure that begins and ends in an evening",
            "a few sessions": "an adventure of three to five evenings",
            open: "a campaign with no set end, one adventure after another",
        },
    },
    character: {
        about: "how your character is made in session zero",
        values: characterWays,
        means: {
            "made with the player": "you make it with the master, choice by choice",
            "made by the master": "the master makes it from a few words of yours",
            "the player's own": "you bring one you already have, as a sheet, a file or a description, at its level",
        },
        labels: { "made with the player": "With the master", "made by the master": "The master makes it", "the player's own": "I already have one" },
    },
    name: { about: "the campaign's name" },
};

/** What a setting of the player's is to them and to the master, by its name; undefined for one of the game system. */
export function wordsOf(name: string): (typeof playerWords)[keyof typeof playerWords] | undefined
{
    return Object.hasOwn(playerWords, name) ? playerWords[name as keyof typeof playerWords] : undefined;
}
