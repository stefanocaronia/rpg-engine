// Where the adventure of a campaign for writing stands (D-627), as status gives it: short, with no game in it; what its setup lacks is mode.ts's.
import { type AdventureData, manifestLine } from "../../../adventures/index.ts";
import { readSettings } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { pageTypes } from "../../../core/page-types.ts";
import type { World } from "../../../pages/index.ts";
import { houseRulesLine } from "../books/rules.ts";
import { importLine } from "../imports/progress.ts";
import { installableSystemsLine } from "../packages/catalog.ts";
import { packageCodeProblems } from "../packages/code/index.ts";
import { extensionsLine } from "../packages/extensions.ts";
import { packageUpdates } from "../packages/updates.ts";
import { adventureData, adventureGaps, type Gap, type GapCode, openingOf, takesLevels } from "./gaps.ts";
import { inboxLine } from "./inbox.ts";
import { writingSetupLine } from "./mode.ts";
import { firstInChat } from "./parts.ts";
import { campaignProblems, problemsLine } from "./problems.ts";
import { campaignWorld, systemInStatus } from "./world.ts";

// What whoever runs the adventure is still to be told, in groups, each asked at its own time.
const unsaidGroups = [
    { items: ["party", "levels", "length"], when: "ask with the experience it gives, never in your first message" },
    { items: ["content"], when: "when a strong theme comes in" },
    { items: ["author", "license"], when: "before the export" },
] as const;
// The opening's own gaps, which the co-author writes last (AUT-7).
const openingCodes = new Set<GapCode>(["no-opening", "opening-no-start", "start-not-a-place", "two-openings", "opening-no-text", "opening-no-links", "opening-no-secret"]);

/** Where the adventure stands, line by line, only those with something to say; it throws when the campaign does not read. */
export async function writingStatus(root: string, context: Context): Promise<string[]>
{
    const settings = readSettings(root);
    const world = campaignWorld(root, context);
    const data = adventureData(root);
    const levels = takesLevels(root, context);
    // The data not yet given has its own line above: the gaps' line says the rest of what D-629 counts.
    const gaps = adventureGaps(root, context, world).filter((gap) => gap.certain === true && gap.code !== "unsaid");
    // The packages' updates once in a chat, at every status on the command line (D-569).
    const updates = firstInChat(context, "opening") || context.told === undefined ? await packageUpdates(root, context) : undefined;
    const problems = campaignProblems(root, world, context).length + (await packageCodeProblems(root, context)).length;
    return [
        `Adventure in writing: ${[settings.name, settings.language, systemInStatus(root, context)].filter((part) => part !== undefined).join(" · ")}`,
        writingSetupLine(root, context),
        settings.system === undefined ? await installableSystemsLine(context, "writing") ?? "" : "",
        settings.premise === undefined ? "" : `Premise: ${settings.premise}`,
        listLine("Agreed with the author", settings.table),
        listLine("Rulings for this adventure", settings.precedents),
        givenLine(data, levels ? undefined : settings.system),
        unsaidLine(data, levels),
        gapsLine(gaps),
        exportLine(gaps, settings.name),
        pagesLine(world),
        openingLine(world),
        extensionsLine(root, context),
        updates ?? "",
        houseRulesLine(root),
        importLine(root),
        inboxLine(root) ?? "",
        problemsLine(problems, "the adventure"),
    ].filter((line) => line !== "");
}

/** What the author and the co-author settled, kept in a setting that is a list, for a chat that begins without it; empty while nothing is. */
function listLine(title: string, items: string[] | null | undefined): string
{
    return (items ?? []).length === 0 ? "" : `${title}: ${items?.join("; ")}`;
}

/** "For whoever runs it: levels 1-3 · party 4 characters · …", the data given, the levels said left out for a game system without them; empty while none is. */
function givenLine(data: AdventureData, withoutLevels: string | undefined): string
{
    const levels = data.levels === undefined ? undefined : data.levels.from === data.levels.to ? `${data.levels.from}` : `${data.levels.from}-${data.levels.to}`;
    const given = [
        levels === undefined ? "" : `levels ${levels}${withoutLevels === undefined ? "" : ` (left out of the export: ${withoutLevels} has no levels)`}`,
        data.party === undefined ? "" : `party ${data.party}`,
        data.length === undefined ? "" : `length ${data.length}`,
        data.content === undefined ? "" : `content: ${data.content.join(", ")}`,
        data.author === undefined ? "" : `by ${data.author}`,
        data.license === undefined ? "" : `license ${data.license}`,
    ].filter((part) => part !== "");
    return given.length === 0 ? "" : `For whoever runs it: ${given.join(" · ")}`;
}

/** The data not yet given, each group with when to ask it, a group with none left out; levels only for a game system that has them. */
function unsaidLine(data: AdventureData, levels: boolean): string
{
    const groups = unsaidGroups.flatMap((group) => {
        const items = group.items.filter((item) => data[item] === undefined && (item !== "levels" || levels));
        return items.length === 0 ? [] : [`${items.join(", ")} (${group.when})`];
    });
    return groups.length === 0 ? "" : `Not yet said for whoever runs it: ${groups.join("; ")}. Save each with config adventure, one at a time.`;
}

/**
 * "Still to write, as the author chooses it: a quest, …; last, an opening page, …": what the adventure lacks, the opening's last, since the co-author writes it
 * last (AUT-7); empty with none.
 */
function gapsLine(gaps: Gap[]): string
{
    const opening = gaps.filter((gap) => openingCodes.has(gap.code));
    const texts = [...gaps.filter((gap) => !openingCodes.has(gap.code)).map((gap) => gap.text), ...opening.map((gap, index) => (index === 0 ? `last, ${gap.text}` : gap.text))];
    return texts.length === 0 ? "" : `Still to write, as the author chooses it: ${texts.join("; ")}.`;
}

/**
 * "Nothing stops the export: it goes out titled …", or what it waits for, the opening and its starting place, without which the adventure cannot be played;
 * the title the campaign's name gives the manifest, so that the author sees it before the export.
 */
function exportLine(gaps: Gap[], name: string): string
{
    const stoppers = gaps.filter((gap) => gap.stops === true);
    const title = `titled "${manifestLine(name, "title")}"`;
    return stoppers.length === 0 ? `Nothing stops the export: it goes out ${title}.` : `The export waits for: ${stoppers.map((gap) => gap.text).join("; ")}; it will go out ${title}.`;
}

/** "Pages: 3 places, 5 characters, 1 quest": the campaign's own pages by type, never the game system's; empty while it has none. */
function pagesLine(world: World): string
{
    const counts = new Map<string, number>();

    for (const page of world.pages.filter((one) => one.system === undefined)) {
        counts.set(page.type ?? "other page", (counts.get(page.type ?? "other page") ?? 0) + 1);
    }

    const plural = (type: string): string => (Object.hasOwn(pageTypes, type) ? pageTypes[type as keyof typeof pageTypes] : `${type}s`);
    // The places first, where an adventure starts, then the core's types in their order, then any other.
    const order = ["place", ...Object.keys(pageTypes).filter((type) => type !== "place")];
    const rank = (type: string): number => (order.includes(type) ? order.indexOf(type) : order.length);
    const listed = [...counts].sort((first, second) => rank(first[0]) - rank(second[0])).map(([type, count]) => `${count} ${count === 1 ? type : plural(type)}`);
    return listed.length === 0 ? "" : `Pages: ${listed.join(", ")}`;
}

/** "Opening: Il pozzo, starting in Guado": the page tagged opening, with the place its start names, as an export finds them (ADV-7); empty while none is. */
function openingLine(world: World): string
{
    const opening = openingOf(world);
    return opening === undefined ? "" : `Opening: ${opening.page.name}${opening.start === undefined ? "" : `, starting in ${opening.start}`}`;
}
