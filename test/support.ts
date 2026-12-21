import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Context } from "../src/core/context.ts";
import type { LogEntry } from "../src/core/log.ts";
import { squareKinds } from "../src/map/index.ts";
import { loadSystemCode } from "../src/systems/index.ts";

/**
 * The game systems the tests see: the one of the package, free, and the fake system of the core's tests, in test/systems/, never published (D-513 (1), (3));
 * the 5e and Ironsworn are in their own repositories.
 */
export const testSystemFolders = [fileURLToPath(new URL("../systems/", import.meta.url)), fileURLToPath(new URL("./systems/", import.meta.url))];

/** The code of the systems the tests see, loaded once for each test file, as an entry of the engine does (D-448). */
export const testSystemCode = await loadSystemCode(testSystemFolders);

/** The extensions the tests see: the test ones, made for them; ours have repositories of their own (D-506). */
export const testExtensionFolders = [fileURLToPath(new URL("./extensions/", import.meta.url))];

/**
 * A temporary folder of game systems with one a test makes, by its files' paths and texts, system.yaml first: a system without a sheet, or one whose fight has
 * no turns. Give it before the tests' own, in a context's systemFolders.
 */
export function madeSystem(name: string, files: Record<string, string>): string
{
    const systems = makeTempFolder();

    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(systems, name, path)), { recursive: true });
        writeFileSync(join(systems, name, path), text);
    }

    return systems;
}

/** How many pages a game system the tests see has, in a folder of its world if given: "The system fake has 22 more pages". */
export function systemPageCount(system: string, folder?: string): number
{
    const world = join(testSystemFolders.find((candidate) => readdirSync(candidate).includes(system)) ?? testSystemFolders[0], system, "world", folder ?? "");
    return readdirSync(world, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".md")).length;
}

/** A context with dice that always show 4, a fixed time and ids id1, id2…, working in `folder` as the master. */
export function testContext(folder: string): Context
{
    let idCount = 0;
    return {
        folder,
        random: () => 4,
        now: () => new Date("2026-10-02T10:00:00Z"),
        newId: () => `id${++idCount}`,
        newSalt: () => "salt",
        actor: "master",
        platform: "linux",
        systemFolders: testSystemFolders,
        systemCode: testSystemCode,
        extensionFolders: testExtensionFolders,
    };
}

// The temporary folders this test file made, which test/setup.ts removes when its tests end.
const made = new Set<string>();

export function makeTempFolder(): string
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-test-"));
    made.add(folder);
    return folder;
}

/** Removes every temporary folder the test file made and has not removed, even after a test that failed half way. */
export function removeMadeFolders(): void
{
    for (const folder of made) {
        removeFolder(folder);
    }

    made.clear();
}

export function removeFolder(folder: string): void
{
    rmSync(folder, { recursive: true, force: true });
}

export function readLogFile(folder: string): LogEntry[]
{
    return readFileSync(join(folder, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as LogEntry);
}

/** What scene open says about telling a fight: the core's part combat (D-139, D-121, D-238). */
export const fightGuidance = "As the fight starts, give the place two or three things that change it, such as a lantern, a ledge, a rotten rail; foes who know the place use them too, and first.\n\n"
    + "Give the fight a question beyond who wins, such as holding the gate or saving the child, and at least one choice that changes its outcome; "
    + "end it once the question is answered: foes flee, yield or bargain when their motive or the oracle says so, never to spare the party.\n\n"
    + "- Foes act by their intelligence and motives.\n"
    + "- Keep positions as places the player can picture (on the stairs, behind the cart, in the doorway), and say each move that changes who can reach, see or flank whom; a distance you tell is the map's, which the player sees too.\n"
    + "- The place can fight too: a hazard with its own clock, such as rising water or spreading fire, grows each round and acts on its own turn, shown a turn ahead; give its clock a `clock-name`, as the character sees it, when the player is to watch it fill.\n"
    + "- Give a hard fight a moment that asks for the right move, shown a turn ahead, such as a beam heaved or a bridge catching fire, so that what was saved for it pays there.\n"
    + "- When the player uses what they found out, such as a scout's word, a legend or a foe's tell, let it change the fight plainly: the ambush falls on empty ground, the wounds stop closing.\n"
    + "- A lone foe against a party falls fast: give it help, ground that shields it, or a change as it is hurt, such as calling the guards or taking to the air.\n"
    + "- When the party may lose, keep a loss short of death that is the party's, such as retreat, surrender, capture, a deal or a thing taken, never foes who are winning walking away; foes take it when their motives allow, and the loss moves the story on.\n\n"
    + "Set the fight's turns with `scene order` as it starts, rolling for them first if the game does. Everyone in the scene with a will at stake takes a turn, "
    + "companions and allies too, and whoever hides an intent plays it there; only who just watches or shelters stays out, until they choose to act. Tell every turn in order as a great game master tells it, "
    + "the player's character's too once their dice have spoken, each where `scene next` asks for it; where nothing shows whose turn it is, show the order in brackets once the threat is in sight. "
    + "Stop wherever the player can decide: their character's turn and what is left of it after a move, a reaction they can take, a choice; there, say in a few lines of story only what the turns above have not: "
    + "what threatens them nearest, who calls on them; never a list or a roll call, nor what someone else does that a roll decides, not even as color: it happens in their turn, with their roll. The foes' numbers are yours: the player hears how hurt "
    + "and how strong they look, never as a number, in brackets or in a question either, unless the table agreed otherwise. A fall or a death is a moment of its own, told in the story, never a line in brackets. "
    + "Each turn is as long as it needs: a plain blow in a sentence, a cry, a betrayal or a fall in full. "
    + "When the outcome is no longer in doubt and the player's choice repeats, "
    + "offer to tell the rest in one go, each turn still told on its own, stopping before a blow that could fell their character or cross a limit they set; "
    + "once they say yes, their character's dice are yours, with `roll`, never one `ask` after another.\n\n"
    + "Whoever attacks the party turns hostile the moment they do, never before: mark them with `scene hostile`, and with `scene calm` the one who surrenders, "
    + "flees or parleys. Mark it, never announce it: the story shows it. Once no one is hostile, the turns end by themselves.\n\n"
    + "In a turn of a foe or a companion, send its calls together: its rolls in one message; in the next, what they change, with `change`, then `scene next` with the turn told, "
    + "and the rolls of whoever acts next. Where the turn goes in `told`, write nothing between the player's roll and `scene next`: how their action ended goes there. "
    + "Never roll a later turn before the one before it is settled, in a run told in one go too: who falls or flees changes what comes after. "
    + "Mark a reaction, anyone's, with `scene use` before you resolve it.";

/** What scene open says about a place to explore: the core's part exploration (D-121, D-530). */
export const explorationGuidance = "A place worth exploring has more than one way in and through, and two or three things to touch, climb, break or use, given as the party arrives. "
    + "It also hides one thing a curious player can find, which rewards the looking, never the way on. "
    + "One you improvise can run entrance and guard, a puzzle or a talk, a setback, the climax, a reward or a twist.";

/** What scene open says about a journey: the core's part travel (D-121, D-530). */
export const travelGuidance = "On the road, each leg brings at most one event, from a table or the situation, aimed at what one of the party does on the way: guiding, scouting, hunting, "
    + "keeping watch. The road costs something: food, fatigue, time.";

/** What a turn of the player's character says after its name (D-139). */
export const playerTurn = ", the player's character";
export const playerStop = ": stop here and hand them the turn, unless they asked you to tell the rest in one go.";
/** What scene next adds when it hands the player's character `pc` the turn: each turn since already told, then where things stand (T-461, T-502, SCN-12). */
export const playerTold = (pc: string): string =>
    ` The player has already read in the chat each turn you told: tell none of it again. Now hand it over in a few lines of story, never a list or a roll call: what threatens ${pc} nearest, who calls on them; end on what asks them to act, never a bare question or a bare "your turn". If the player asked something off-game you have not answered, answer it first, in one *[OOC: …]* line.`;

/** The environment of the table's own chat, the only one that plays a campaign through MCP (D-658): a chat opened by hand hears where to play. */
export const tableChat: Record<string, string> = { RPG_TABLE_MASTER: "test-table" };

/** What the player's character `pc`'s turn reminds: their action told in scene next's told once done (SCN-12). */
export const pcTold = (pc: string): string => `Once ${pc}'s action is done, after any dice, tell what it did in scene next's told, as ${pc} lives it, never their words again.`;

/** What a scene opened with copies says of them: the player's page shows them at once, and one not seen yet comes in when it shows (T-565). */
export const shownAtOnceText = (copies: string[]): string =>
    `The player's page shows at once who is in the scene, on its map too: ${copies.join(", ")}. One the characters have not seen yet is not in it: take it out with scene leave, and bring it in with scene add once it shows.`;

/** What another's turn, `who`'s, reminds at its end: nothing written between calls, told in scene next's told, as the player's character `pc` sees and hears it (T-502, SCN-12, T-565). */
export const toldTurn = (who: string, pc: string): string =>
    `Write nothing between the calls of this turn: tell it in scene next's told, what ${who} does and how it ends, as ${pc} sees and hears it. What they try that can fail, an attack above all, is rolled before you tell it, whatever they aim at.`;

/**
 * Puts a campaign that init made in play, as after its setup and session zero (MOD-1): the settings the master follows in play that are not yet there take
 * their usual values, and the tests of play open scenes at once.
 */
export function inPlay(folder: string): void
{
    const state = join(folder, "state.yaml");
    writeFileSync(state, readFileSync(state, "utf8").replace(/^mode: setup$/m, "mode: play"));
    const settings = join(folder, "campaign.yaml");
    const written = readFileSync(settings, "utf8");
    const usual = ["saves: checkpoint", "rigor: smooth", "dice: digital", "units: metric"].filter((line) => !new RegExp(`^${line.split(":")[0]}:`, "m").test(written));
    writeFileSync(
        settings,
        `${written}${
            usual.map((line) =>
                `${line}
`
            ).join("")
        }`,
    );
}

/** The last line of the instructions, before the master's first words of an evening. */
export const openingLine = "Now read where the game stands, writing nothing.";

/**
 * Puts a campaign in another game system by hand, as the tests of one system do on a campaign made with another: config refuses it once there is a player
 * character (D-519).
 */
export function useSystem(folder: string, system: string): void
{
    const settings = join(folder, "campaign.yaml");
    const written = readFileSync(settings, "utf8");
    writeFileSync(settings, /^system:.*$/m.test(written) ? written.replace(/^system:.*$/m, `system: ${system}`) : `${written}system: ${system}\n`);
}

/** What scene open and the first order say of a fight's or an exploration's place with no map (D-606): the engine's kinds, a square of `side`, the fake system's. */
export function noMapText(place: string, side = "2 m"): string
{
    return `${place} has no map, and where everyone stands matters here: draw it first, then tell the scene, and only then the rest. Draw what the scene can reach now with write, in a new section of its page: a block that opens with \`\`\`map, one character a square, a square ${side} a side, # wall, . ground, + door, a space outside; inside the same block, after a blank line, one legend line for each other character, its name in the campaign's language then its kind, in English, one of ${
        squareKinds.join(", ")
    }: "r <its name, in the campaign's language>: rubble, difficult". Draw each thing as long and wide as it is. Draw no one on it: put each one in the scene on their square with move --at.`;
}
