import { adventureDataFix, adventureDataProblems } from "../../../adventures/index.ts";
import { campaignFileName, campaignKind, checkSettings, readOneSetting } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { checkLog } from "../../../core/log.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText } from "../../../core/text.ts";
import { checkWorld, levelProblems, mapProblems, missingLinks, type World } from "../../../pages/index.ts";
import { campaignExtensions } from "../packages/extensions.ts";
import { extensionWordsProblems } from "../packages/widgets.ts";
import { gridProblems, levelMapProblems, passageProblems, roadProblems, shortRoadProblems, squareKindProblems, unmeasuredProblems } from "../places/index.ts";
import { effectProblems } from "../scene/effects.ts";
import { readOpenScene, sceneProblems } from "../scene/scene.ts";
import { bondProblems } from "../sheet/bonds.ts";
import { capacityProblems } from "../sheet/capacity.ts";
import { experienceProblems } from "../sheet/experience.ts";
import { unwrittenCounterProblems, workedOutProblems } from "../sheet/formula-problems.ts";
import { limitProblems } from "../sheet/limits.ts";
import { listValueProblems } from "../sheet/list-values.ts";
import { eventProblems } from "../time/events.ts";
import { readPresent, timeProblems } from "../time/time.ts";
import { deckProblems } from "./decks.ts";
import { imageProblems } from "./images.ts";
import { modeProblems } from "./mode.ts";
import { moneyProblems } from "./money.ts";
import { questProblems } from "./quests.ts";
import { campaignSystem, systemOccasions, systemProblems, systemSettingProblems } from "./world.ts";

/** The line of status that counts the campaign's problems, for validate to list, `where` naming it; empty when it has none. */
export function problemsLine(count: number, where = "the campaign"): string
{
    return count === 0 ? "" : `${count} ${count === 1 ? "problem" : "problems"} in ${where}: validate lists them, with how to fix each.`;
}

/** The line of validate in a campaign for writing that counts the names cited without a page (AUT-7), which are work to do and no problem; empty with none. */
export function unwrittenNamesLine(root: string, world: World): string
{
    const count = campaignKind(root) === "writing" ? new Set(missingLinks(world).map((link) => comparableText(link.name))).size : 0;
    return count === 0 ? "" : `${count} ${count === 1 ? "name is" : "names are"} cited without a page yet: status lists them, as pages still to write.`;
}

/**
 * Every problem in a campaign: its settings, its game system and coins, its log, its world, its pictures, its roads, its game time, its planned events, its effects
 * and its open scene. In a campaign for writing a link to a page not written yet is a gap of the adventure, not a problem (AUT-7).
 */
export function campaignProblems(root: string, world: World, context: Context): Problem[]
{
    const system = systemProblems(root, context);
    return [
        ...checkSettings(root),
        ...adventureProblems(root),
        ...system,
        ...systemSettingProblems(root, context),
        ...moneyProblems(root, context),
        ...checkLog(root),
        ...checkWorld(world, { missingPages: campaignKind(root) !== "writing" }),
        // While what campaign.yaml adds does not read, what the pages hold is not judged by the system alone: that fix comes first (CAM-3).
        ...(system.length === 0 ? [...workedOutProblems(world), ...unwrittenCounterProblems(world, campaignSystem(root, context))] : []),
        ...listValueProblems(world, campaignSystem(root, context)),
        ...bondProblems(world, campaignSystem(root, context)),
        ...limitProblems(world, campaignSystem(root, context)),
        ...capacityProblems(world),
        ...experienceProblems(world),
        ...imageProblems(root, context, world),
        ...deckProblems(root, world, context),
        ...roadProblems(world, campaignSystem(root, context)),
        ...passageProblems(world, campaignSystem(root, context)),
        ...mapProblems(world),
        ...levelProblems(world),
        ...levelMapProblems(world),
        ...gridProblems(world, readOpenScene(root).scene),
        ...squareKindProblems(campaignSystem(root, context)),
        ...shortRoadProblems(world),
        ...unmeasuredProblems(world),
        ...timeProblems(root, context),
        ...campaignExtensions(root, context).problems,
        ...extensionWordsProblems(root, context),
        ...modeProblems(root),
        ...eventProblems(world),
        ...questProblems(world),
        ...effectProblems(world, readOpenScene(root).scene, readPresent(root).date, systemOccasions(root, context)),
        ...sceneProblems(root, world),
    ];
}

/** The entries of adventure written wrongly by hand (D-627), which the export leaves out; a campaign.yaml that does not read is checkSettings' to say. */
function adventureProblems(root: string): Problem[]
{
    let value: unknown;

    try {
        value = readOneSetting(root, "adventure");
    } catch {
        return [];
    }

    return adventureDataProblems(value).map((message) => ({ path: campaignFileName, message, fix: adventureDataFix }));
}
