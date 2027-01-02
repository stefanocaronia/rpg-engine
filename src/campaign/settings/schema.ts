import { z } from "zod";
import { campaignKinds } from "../../core/campaign-kinds.ts";
import { unitSystems } from "../../core/length.ts";
import { customLevel, difficulties, difficultyItems, rigorItems, rigors } from "../levels.ts";
import { realServers } from "../servers.ts";
import { pairText } from "./items.ts";
import { styleTextLengths } from "./meanings.ts";
import { characterWays, companionWays, diceWays, gitIncludeWays, gitWays, lengths, lethalities, masterRollWays, memories, mentorWays, pictureWays, preparations, proseWays, saveModes, storyWays, voiceWays } from "./ways.ts";

/** What a setting of the engine that takes one of some values is, and those values, as config gives it for that setting alone; undefined for any other. */
export function settingDescription(name: string): string | undefined
{
    const shape: Record<string, z.ZodType | undefined> = settingsSchema.shape;
    const field = Object.hasOwn(shape, name) ? shape[name] : undefined;
    const inner = field instanceof z.ZodOptional ? field.unwrap() : field;
    return inner instanceof z.ZodEnum ? field?.description : undefined;
}

export type CampaignSettings = z.infer<typeof settingsSchema>;

export type SettingName = keyof typeof settingsSchema.shape;

/** The settings with a closed list of values, each with them: those a game system may offer only some of (DAT-16). */
export const closedSettings: Partial<Record<SettingName, readonly string[]>> = {
    difficulty: [...difficulties, customLevel],
    lethality: lethalities,
    saves: saveModes,
    rigor: [...rigors, customLevel],
    mentor: mentorWays,
    dice: diceWays,
    "master-rolls": masterRollWays,
    voices: voiceWays,
    units: unitSystems,
    pictures: pictureWays,
    memory: memories,
    companions: companionWays,
    preparation: preparations,
    length: lengths,
    character: characterWays,
    prose: proseWays,
    story: storyWays,
};

/** An item of a list setting. Written by hand without quotes, "Poisoned: la benda…" is YAML for a pair: it is read as the text it was meant to be (D-179). */
const listItem = z.preprocess((item) => pairText(item) ?? item, z.string().min(1));

/** The items of a list setting; an empty item written by hand, as - "", holds nothing and is left out, so that it never stops the game. */
const listItems = z.preprocess((items) => (Array.isArray(items) ? items.filter((item) => item !== null && String(item).trim() !== "") : items), z.array(listItem));

const listSetting = listItems.nullish();

/** The player's own words in a setting, on one line: a line break in them would be read as a heading of the instructions they go into (D-395). */
function oneLine(most: number)
{
    return z.preprocess((value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : value), z.string().min(1).max(most));
}

/** The settings of a campaign, kept in campaign.yaml. Other keys are kept: systems and extensions will add their own. */
export const settingsSchema = z.object({
    name: z.string().min(1).describe("name of the campaign"),
    kind: z.enum(campaignKinds).optional().describe(
        "what the folder is for: game (unset too), a campaign to play, or writing, an adventure to write with its author for others to play; chosen when it is made, with init, and never changed",
    ),
    language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "use a language code such as it, en or pt-BR").optional().describe("language of the game, as a code such as it or en"),
    system: z.string().min(1).optional().describe("game system of the campaign: one of those installed"),
    mentor: z.enum(mentorWays).optional().describe(
        "how much the master teaches the game, out of the story: off, hints or tutorial; asked as how well the player knows the game: never played (tutorial), a little (hints), well (off)",
    ),
    premise: z.string().min(1).optional().describe(
        "without a written campaign: the genre, the tone, a few elements of the world and what the player enjoys most in a game, such as fights, mysteries, talk or exploring, in the player's words",
    ),
    preparation: z.enum(preparations).optional().describe("without a written campaign: on the fly (the master makes the world just before it is needed) or all at the start"),
    length: z.enum(lengths).optional().describe(
        "without a written campaign: how long it plays, one evening, a few sessions or open; the master sizes each adventure to it, and at its end asks whether to go on",
    ),
    prose: z.enum(proseWays).optional().describe("how the master writes, as the player chose it: plain, literary, pulp or wry; the tone stays in the premise; an author takes its place"),
    story: z.enum(storyWays).optional().describe("how the master builds what they invent: situations, arcs, episodes or mystery; a written adventure keeps its own"),
    author: oneLine(styleTextLengths.author).optional().describe("an author the master writes like, as the player named them: their way, never their sentences, names or places"),
    style: oneLine(styleTextLengths.style).optional().describe("the player's own wishes for how the master writes, in a few words, such as third person, past tense"),
    difficulty: z.enum([...difficulties, customLevel]).optional().describe(`how hard the world plays: ${difficulties.join(", ")}, or custom, each item at its own level in custom-difficulty`),
    lethality: z.enum(lethalities).optional().describe("what a fall means: narrative (the character never dies), epic (only when it matters) or dice (the dice decide)"),
    saves: z.enum(saveModes).optional().describe(
        "when the game may go back: permadeath (never, but to the start, the campaign starting over), checkpoint (to the last end of a scene, once the player character dies) or free (to any save, and saves when the player asks)",
    ),
    rigor: z.enum([...rigors, customLevel]).optional().describe(
        "how closely travel, fatigue, food and the like follow the rules: smooth (the master glosses over them), rules (as written), simulation (beyond them), "
            + "or custom, each item at its own level in custom-rigor",
    ),
    // The levels of the items of a custom difficulty or rigor (T-132): read only while it is custom; an item not written takes the default.
    "custom-difficulty": z.partialRecord(z.enum(difficultyItems), z.enum(difficulties)).optional().describe(
        `the level of each item of the difficulty custom, by item: ${difficultyItems.join(", ")}, each ${difficulties.join(", ")}; an item not written plays normal`,
    ),
    "custom-rigor": z.partialRecord(z.enum(rigorItems), z.enum(rigors)).optional().describe(
        `the level of each item of the rigor custom, by item: ${rigorItems.join(", ")}, each ${rigors.join(", ")}; an item not written plays smooth`,
    ),
    dice: z.enum(diceWays).optional().describe("the player character's dice: digital (rpg rolls them) or physical (the player rolls their own and tells the values)"),
    "master-rolls": z.enum(masterRollWays).optional().describe(
        "the master's rolls for foes and anyone else outside the party: behind the screen (roll hides them, the master telling only the outcome) or in view (roll shows them); "
            + "the party's rolls are always shown; unset, behind the screen",
    ),
    units: z.enum(unitSystems).optional().describe("the units of measure of the story: metric or imperial"),
    voices: z.enum(voiceWays).optional().describe(
        "who voices the characters, from the master to the characters: master (the master, always), auto (when the player talks with one in earnest and at key moments, "
            + "the character speaks for themselves, knowing only what they know), important (always, for the companions and the characters with kind main), "
            + "always (for everyone); unset, auto",
    ),
    character: z.enum(characterWays).optional().describe(
        "how the player character comes in session zero: made with the player, made by the master from a few words of theirs, or the player's own, a character they bring, at the level it has",
    ),
    companions: z.enum(companionWays).optional().describe("how the companions come: none, made with the player or made by the master in session zero, or met in play"),
    // Checked by the time module against the calendar (TIM-8).
    "calendar-start": z.string().min(1).optional().describe("when the story starts: day 1 to count only the days, the day of the world's calendar that is day 1, such as 14 April 1491, or today, the real day"),
    // The rate is read by the time module, which status uses (D-133); written wrongly, the game time stops between sessions.
    "between-sessions": z.string().min(1).optional().describe(
        "whether the game time runs between sessions: stops (unset, the default), the game time that passes for a real time, such as 1d per 7d, or real, the player's own clock, during a session too",
    ),
    // new places and new places and quests, as campaigns wrote it before quests and then those met had pictures, are read as the value that took their place (D-388, D-420).
    pictures: z.preprocess((value) => (value === "new places" || value === "new places and quests" ? "new elements" : value), z.enum(pictureWays)).optional().describe(
        "the pictures of places, quests and those met, made as pictures-by says, on the player's plan with whoever makes them: none, on request (those the player asks for) "
            + "or new elements (one for each new place and quest, and for each character and kind of creature the character meets)",
    ),
    "pictures-by": z.string().trim().min(1).optional().describe(
        "who makes the pictures, the player's to choose: chat (the default: this chat by its own means), codex (Codex, from the player's ChatGPT plan, Plus or higher; "
            + "where it cannot, the player chooses on the dashboard), antigravity (Antigravity, from the player's Google plan, a paid one; where it cannot, the player chooses on the dashboard), elevenlabs (the engine, with ElevenLabs, on the player's sign-in: rpg sign-in elevenlabs; where it cannot, the player chooses on the dashboard), other (another tool of yours the player names: ask which; never in a chat the dashboard opened) or that tool's name",
    ),
    memory: z.enum(memories).optional().describe(
        "how much of the chat the master keeps in mind before the app sums it up, the player's to choose: normal (200K tokens, unset), long (400K) or very long (1M), at the table's chat in Claude Code and Codex, from the next chat",
    ),
    lines: listSetting.describe("what never appears in the game"),
    veils: listSetting.describe("what happens only off screen, without details"),
    orders: listSetting.describe("the player's standing orders to the companions, in their words, kept until they lift one"),
    table: listSetting.describe("the table's agreements: what the master promised about how the game is played"),
    precedents: listSetting.describe("the rulings made without the text, each starting with the name of the rule in the system's language: Poisoned: …"),
    learned: listSetting.describe("the game's mechanics the master has explained, by their names in the system's language: explained again only when the player gets one wrong"),
    library: listSetting.describe("the player's library (D-491): folders of their books, or books, by full path, which rules searches after the game system"),
    git: z.enum(gitWays).optional().describe(
        "what rpg does with git where the campaign's folder is a repository: off (unset, nothing), pull (only the changes of the copy online when the player gets them, never a commit), "
            + "commit (a commit at the start of each session, at each save and each end of a scene) "
            + "or push (a commit, then a push)",
    ),
    "git-saves": z.enum(gitIncludeWays).optional().describe("whether the saves' zips go into the campaign's repository: out (unset) or in"),
    "git-sessions": z.enum(gitIncludeWays).optional().describe("whether the chats kept as text, all the player wrote, go into the campaign's repository: out (unset) or in, for a private one"),
    // Written by hand as one map alone, or none, as well as a list (CIT-13).
    "street-maps": z.union([listItems, z.string().trim().min(1)]).nullish().describe(
        "where a real city's streets come from (CIT-13), tried in order, once each: the https address of a .pmtiles file, a .pmtiles file of this computer by its full path, "
            + `or a list of Protomaps's builds, of which the latest; unset or empty, ${realServers.streets.join(", ")}; none, never asked`,
    ),
    "place-server": z.string().regex(/^(https:\/\/\S+|off)$/, "give the https address of a Nominatim server, off, or none for the engine's own").optional().describe(
        `the Nominatim server that finds a real city and its places (CIT-13): unset, the one the project's site names, else ${realServers.places}; none unsets it; off, never asked`,
    ),
    // Checked by the money module (MON-1): coins written wrongly by hand must not stop the other settings from being read.
    coins: z.unknown().optional().describe("the coins, for a game with money: each with its value in the smallest coin, such as gp 100, sp 10, cp 1"),
    // Checked by the time module (TIM-8): a mistake there never stops the game, whose date stays day N.
    calendar: z.unknown().optional().describe("the months of the campaign's own calendar, in place of the real ones and an extension's: months: [{name: January, days: 31, season: winter}, ...]"),
    // What the campaign adds to its game system (CAM-1): checked by the systems module when it reads the system with them, so that a mistake there never hides the
    // other settings.
    fields: z.unknown().optional().describe("fields the campaign adds to its game system, by name with their kind, such as omens: rolls"),
    tables: z.unknown().optional().describe("tables the campaign adds to its game system, by name, such as bulwark-dice-by-level: {3: 4, 7: 5, 15: 6}"),
    computed: z.unknown().optional().describe(
        "formulas the campaign adds to its game system or puts in place of its own, as a house rule, by field; one that reads no field of who has it names one, as {needs: a field, formula: ...}",
    ),
    counters: z.unknown().optional().describe("counters the campaign adds to its game system or changes: their limits and what comes back with a rest, by name"),
    recipes: z.unknown().optional().describe("what the campaign adds to the rests of its game system, by recipe, such as rest: {set: {bulwark-dice: max}}"),
    "status-line": z.unknown().optional().describe("fields the campaign adds to the line of the player character and the companions, such as omens?"),
    travel: z.unknown().optional().describe("what the campaign adds to how its game system travels, by key: paces, hours, terrain and kinds of road, such as kinds: {canal: {}}"),
    values: z.unknown().optional().describe("names the campaign adds to the closed lists of its game system, by field, such as languages: [Lingua dei Guadi]"),
    "condition-icons": z.unknown().optional().describe("the drawings of effects on the dashboard by their names, over the game system's: the d of an SVG path on a grid of 24, such as Benedizione: M12 3v18"),
    "square-kinds": z.unknown().optional().describe(
        "things of the campaign's own on a place's map, by name in English, over the game system's: the engine's thing each stands as, its strokes, each with a material of the map, and its size, "
            + "such as gallows: {like: pillar, draw: [{d: M4 4h32v32h-32Z, material: wood}], size: {width: 2 m, length: 2 m}}; or an engine's thing by its name, with only its draw",
    ),
    // Checked by the adventures module when it is written and exported, as the coins by the money module (D-627).
    adventure: z.unknown().optional().describe(
        "while an adventure is written, what who will run the adventure needs to know, by entry: levels (1-3, or 5), party, length, content (a list of strong themes), setup (the settings answered for whoever plays it, so that they are never asked), suggests (extensions it is better with, by name, each with version, why, and settings), author, license, version",
    ),
    // Checked against the campaign's extensions when it is written (D-502): one written wrongly by hand leaves the extension's place.
    widgets: z.unknown().optional().describe("where the dashboard shows the extensions' widgets, by extension.widget: top, side, scene, sheet, world, journal or off, such as weather.today: side"),
}).loose();

/** The settings that the config command shows and changes. */
export const settingNames = Object.keys(settingsSchema.shape) as SettingName[];

/** The settings that hold a list, changed one item at a time; none of them is ever missing in play. */
export const listSettingNames: SettingName[] = ["lines", "veils", "orders", "table", "precedents", "learned", "library", "status-line", "street-maps"];

/** The most items a list setting takes, and the longest each may be, where it has a limit: the player's standing orders, always before the master (D-563). */
export const listLimits: Partial<Record<SettingName, { items: number; length: number; }>> = { orders: { items: 6, length: 120 } };

/** The settings that hold entries by name, what the campaign adds to its game system (CAM-1): given or removed one entry at a time. */
export const mapSettingNames: SettingName[] = ["fields", "tables", "computed", "counters", "recipes", "travel", "values", "condition-icons", "square-kinds"];

/** The settings that hold entries by name: what the campaign adds to its game system, where the dashboard shows the extensions' widgets (D-502), and the items of a custom difficulty or rigor (T-132). */
export const entrySettingNames: SettingName[] = [...mapSettingNames, "widgets", "custom-difficulty", "custom-rigor", "adventure"];

/**
 * What only the setup asks (D-241, MOD-3, D-347, D-287, D-557, D-572): how much the master teaches the game, whether the master's rolls are shown, how the
 * player character and the companions come, when the story starts, the pictures and who makes them, and the lines and veils, which "none" answers too.
 */
export const setupSettingNames: SettingName[] = ["mentor", "master-rolls", "character", "companions", "calendar-start", "pictures", "pictures-by", "lines", "veils"];

/** What the setup asks only of a campaign without a written world (D-79, D-80, D-558, MOD-3). */
export const premiseSettingNames: SettingName[] = ["premise", "preparation", "length"];

// Settings that only some games have, or that only the setup asks: never asked for in play when missing.
// The pictures: the setup asks them; in a campaign made before, status asks for them once, only where they can be made (D-308, D-572).
// How the master writes: the core's own until the player chooses (D-395).
const styleSettingNames: SettingName[] = ["prose", "story", "author", "style"];

export const optionalSettingNames: SettingName[] = [
    "kind",
    "coins",
    "pictures",
    "memory",
    "voices",
    "calendar",
    "calendar-start",
    "between-sessions",
    "git",
    "git-saves",
    "git-sessions",
    "place-server",
    ...entrySettingNames,
    ...setupSettingNames,
    ...premiseSettingNames,
    ...styleSettingNames,
];
