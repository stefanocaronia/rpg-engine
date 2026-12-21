// The player's preferences of the page, the same on every device of theirs, the phone too (D-605): light or dark, the game's style and its colours, the dice,
// the coins, the tokens and the rest Settings offers, kept in their data folder on this computer, never in a campaign. Each browser keeps a copy; where the
// chat stands beside the page, and how wide, stays each screen's own, as what the page keeps of its cards and its rolls.
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { z } from "zod";
import { findCampaign } from "../../campaign/index.ts";
import { readDataFile, writeDataFile } from "../../core/data-file.ts";
import { realPath } from "../../core/files.ts";
import { readBody, send, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/** The preferences kept for every device, and the keys the page keeps them by: a whole key, or the start of keys when it ends with a dot. */
export interface SharedPrefs
{
    campaign?: string;
    shared: string[];
    prefs: Record<string, string>;
}

/** A campaign's id for its preferences, from its folder, the same however its path is written. */
export function campaignPrefId(root: string): string
{
    return createHash("sha256").update(realPath(root).replaceAll("\\", "/").toLowerCase()).digest("hex").slice(0, 16);
}

/** The preferences this computer keeps for every device, with the keys they may have; none kept without a data folder. */
export function sharedPrefs(served: Served): SharedPrefs
{
    const home = served.context.home;
    const root = findCampaign(served.context.folder);
    return {
        ...(root === undefined ? {} : { campaign: campaignPrefId(root) }),
        shared: sharedKeys,
        prefs: home === undefined ? {} : keptFrom(readDataFile(join(home, fileName))),
    };
}

/** Keeps one preference of the player's, { key, value }, and tells the pages open, so that each shows it. */
export async function changePref(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ key: z.string().refine(isShared), value: z.string().refine(isValue) }).strict().safeParse(await readBody(request));
    const home = served.context.home;

    if (!parsed.success) {
        sendJson(response, 400, { error: `Send a preference of the page's, { key, value }: a key of ${sharedKeys.join(", ")} (those that end with a dot, with a name after it), and a value of up to ${mostValue} characters.` });
        return;
    }

    if (home === undefined) {
        sendJson(response, 409, { error: "This server has no data folder of the player's: the preference stays in this browser." });
        return;
    }

    const file = join(home, fileName);
    const kept = keptFrom(readDataFile(file));

    if (kept[parsed.data.key] !== parsed.data.value) {
        writeDataFile(file, { ...kept, [parsed.data.key]: parsed.data.value });
        served.notify();
    }

    sendJson(response, 202, {});
}

/** The preferences as a script the page's head runs before its first drawing, so that a device shows the player's choices from its first frame. */
export function sendPrefsScript(response: ServerResponse, served: Served): void
{
    send(response, 200, "text/javascript; charset=utf-8", `window.rpgEnginePrefs = ${JSON.stringify(sharedPrefs(served))};\n`);
}

const fileName = "page-prefs.json";
// The page's keys of the preferences kept for every device: the whole key, or its start before a name, of a system, a theme or a campaign. Where the chat
// stands, the cards open, the free rolls and what the page keeps to show itself at once are each screen's own.
const sharedKeys = [
    "rpg-engine.theme",
    "rpg-engine.campaign-theme.",
    "rpg-engine.campaign-variant.",
    "rpg-engine.campaign-avatar.",
    "rpg-engine.dice-sound",
    "rpg-engine.rolls-by-hand.",
    "rpg-engine.token-symbols",
    "rpg-engine.token-conditions",
    "rpg-engine.fight-turns",
    "rpg-engine.dice-set.",
    "rpg-engine.dice-edges.",
    "rpg-engine.coin.",
    "rpg-engine.coin-design.",
    "rpg-engine.followed-quest.",
    "rpg-engine-newer-hidden",
];
const mostValue = 500;

/** Whether a key is one of a preference kept for every device. */
function isShared(key: unknown): boolean
{
    return typeof key === "string" && key.length <= 300 && !/[\p{Cc}]/u.test(key)
        && sharedKeys.some((shared) => (shared.endsWith(".") ? key.startsWith(shared) && key.length > shared.length : key === shared));
}

/** Whether a value is one a preference may have: a word, or a name, as the quest the player follows; empty once they chose none. */
function isValue(value: unknown): boolean
{
    return typeof value === "string" && value.length <= mostValue && !/[\p{Cc}]/u.test(value);
}

/** What the file says, as far as it reads: an entry that does not is left out, never the whole. */
function keptFrom(read: unknown): Record<string, string>
{
    const entries = typeof read === "object" && read !== null && !Array.isArray(read) ? Object.entries(read) : [];
    return Object.fromEntries(entries.filter((entry): entry is [string, string] => isShared(entry[0]) && isValue(entry[1])));
}
