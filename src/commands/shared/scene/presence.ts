// When a character was there to hear what was said (D-681), in real time, as the log tells it: in the open scene, from when they were in it until they left;
// with no scene open, since the last one ended, where they are with the player's characters.
import { readLog } from "../../../core/log.ts";
import { isInParty, livingPlayers, locate, type Page, pagesWithNameOrAlias, parsePageReference, type World } from "../../../pages/index.ts";
import { textList } from "../characters/knowledge.ts";
import { readOpenScene } from "./scene.ts";

/** A stretch of real time, in milliseconds; one that goes on has no end. `began`, as the scene opened, which the master does once the player spoke, `after` one without them ended, or as they came into it. */
export interface Stretch
{
    from: number;
    to?: number;
    began?: "scene" | "entry";
    after?: number;
}

/** When `page` was there, in the order of the log; none where they are in no scene that is open, nor beside the player's characters with none. */
export function presenceOf(root: string, world: World, page: Page): Stretch[]
{
    const log = readLog(root);
    const named = (names: unknown): boolean => textList(names).some((name) => pagesWithNameOrAlias(world, parsePageReference(name).name)[0] === page);
    const { scene } = readOpenScene(root);

    if (scene === undefined) {
        const ended = log.findLast((entry) => entry.type === "scene-closed");
        return withPlayers(world, page) ? [{ from: ended === undefined ? 0 : Date.parse(ended.at) }] : [];
    }

    const opened = log.findLastIndex((entry) => entry.type === "scene-opened");
    const ended = log.slice(0, Math.max(opened, 0)).findLast((entry) => entry.type === "scene-closed");
    // Who was in the scene before too heard the words it ended on.
    const withScene = { began: "scene" as const, ...(ended === undefined || named(ended.data.with) ? {} : { after: Date.parse(ended.at) }) };
    const stretches: Stretch[] = [];
    let there: Stretch | undefined;

    for (const entry of opened < 0 ? [] : log.slice(opened)) {
        const at = Date.parse(entry.at);

        if (there === undefined && (entry.type === "scene-opened" ? named(entry.data.with) : entry.type === "scene-changed" && named(entry.data.added))) {
            there = { from: at, ...(entry.type === "scene-opened" ? withScene : { began: "entry" as const }) };
        } else if (there !== undefined && entry.type === "scene-changed" && named(entry.data.left)) {
            stretches.push({ ...there, to: at });
            there = undefined;
        }
    }

    // In the scene as it stands, and in no line of the log, as one written by hand: there since the scene opened.
    if (there === undefined && stretches.length === 0 && named(scene.with)) {
        there = opened < 0 ? { from: 0 } : { from: Date.parse(log[opened].at), ...withScene };
    }

    return there === undefined ? stretches : [...stretches, there];
}

/** Whether a character is beside a living player character: of their party, or in the same place. */
function withPlayers(world: World, page: Page): boolean
{
    const place = locate(world, page).chain[0];
    return isInParty(page) || (place !== undefined && livingPlayers(world).some((player) => locate(world, player).chain[0] === place));
}
