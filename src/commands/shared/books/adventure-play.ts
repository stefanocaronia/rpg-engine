// What the master hears of an adventure the campaign began with (T-735, ADV-10): installed before any chat, as from the launcher, it told no master which page to
// start from; and one with no quest, as a single place to visit, has none to go by once it is played.
import type { Context } from "../../../core/context.ts";
import { readLog } from "../../../core/log.ts";
import type { World } from "../../../pages/index.ts";
import { taggedOpening } from "../campaign/gaps.ts";
import { blockingMode, campaignMode } from "../campaign/mode.ts";
import { adventureUnderWay } from "../campaign/quests.ts";
import { type InstalledAdventure, installedAdventures } from "./adventures.ts";

/** What the master does with an adventure that left nothing to ask, as package install and status say it. */
export const beginsAtOnce = "Nothing is left to ask: call mode, to play, at once, never asking the player, then open the first scene.";

/** What status says of the adventures the campaign began with, and whether it leaves nothing to ask: that line then takes the place of the setup's. */
export function adventuresBegun(root: string, context: Context, world: World): { lines: string[]; atOnce: boolean; }
{
    const { began, sceneOpened } = adventuresAtStart(root);

    if (sceneOpened) {
        return { lines: questless(began, world).map((one) => `The campaign plays ${one.title}, which has no quest to follow: ${readFirst(one, world)} before you narrate.`), atOnce: false };
    }

    const atOnce = began.length > 0 && campaignMode(root, world) === "setup" && blockingMode("play", root, context, world) === undefined;
    return {
        lines: began.map((one) =>
            atOnce
                ? `Its adventure, ${one.title} ${one.version}, is all this campaign plays: ${readFirst(one, world)}. ${beginsAtOnce}`
                : [
                    `This campaign starts with the adventure ${one.title} ${one.version}, which stands for its premise: never ask for one, only for what is missing.`,
                    `${capital(readFirst(one, world))} before you narrate, and open the first scene on its hook.`,
                    writtenFor(one.levels),
                    contentLine(one.content ?? ""),
                ].filter((line) => line !== "").join(" ")
        ),
        atOnce,
    };
}

/** Whether the next adventure is the master's to build (D-530 (8)): no quest is open or planned, and the campaign did not begin with an adventure that has none. */
export function adventureToBuild(root: string, world: World): boolean
{
    return !adventureUnderWay(world) && questless(adventuresAtStart(root).began, world).length === 0;
}

/** "It is written for levels 3-5: adapt it to the party's."; empty where its author gives none. */
export function writtenFor(levels: string | undefined): string
{
    return levels === undefined ? "" : `It is written for ${levels}: adapt it to the party's.`;
}

/** "Its content: grief, migration; keep to the player's lines and veils."; empty with none. */
export function contentLine(content: string): string
{
    return content === "" ? "" : `Its content: ${content}; keep to the player's lines and veils.`;
}

/** The adventures installed before the first scene opened, and whether one did. */
function adventuresAtStart(root: string): { began: InstalledAdventure[]; sceneOpened: boolean; }
{
    const log = readLog(root);
    const first = log.findIndex((entry) => entry.type === "scene-opened");
    const before = new Set((first === -1 ? log : log.slice(0, first)).map((entry) => entry.id));
    return { began: installedAdventures(root).filter((one) => before.has(one.entry)), sceneOpened: first !== -1 };
}

/** Those with an opening page and no quest among their pages. */
function questless(adventures: InstalledAdventure[], world: World): InstalledAdventure[]
{
    return adventures.filter((one) => {
        const pages = pagesOf(one, world);
        return taggedOpening(pages).length > 0 && !pages.some((page) => page.type === "quest");
    });
}

function readFirst(adventure: InstalledAdventure, world: World): string
{
    const opening = taggedOpening(pagesOf(adventure, world))[0];
    return opening === undefined ? "read its places and quests" : `show [[${opening.name}]] and the pages it says to read first`;
}

function pagesOf(adventure: InstalledAdventure, world: World)
{
    return world.pages.filter((page) => adventure.files.includes(page.path));
}

function capital(text: string): string
{
    return text.charAt(0).toUpperCase() + text.slice(1);
}
