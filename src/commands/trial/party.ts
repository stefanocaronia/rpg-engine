// What a trial's simulated player is told (D-638): the party as the copy has it, the table the adventure is written for, and the adventure's language; and
// the strength the master makes the party at, where the author names none.
import { readAdventureData } from "../../adventures/index.ts";
import { readOneSetting } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { firstSentence } from "../../core/text.ts";
import { introductionText, isPlayerCharacter, withLinksAsWords } from "../../pages/index.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { sheetHeadline } from "../shared/sheet/shown/index.ts";

/** The player characters of the copy, each with the line under their name and the first sentence of their page's open part; a line saying none yet without them. */
export function partyLine(copy: string, context: Context): string
{
    const world = campaignWorld(copy, context);
    const system = campaignSystem(copy, context);
    const party = world.pages.filter((page) => page.system === undefined && isPlayerCharacter(page)).map((page) => {
        const who = sheetHeadline(world, system, page);
        const about = firstSentence(withLinksAsWords(introductionText(page.body), () => false).replace(/\s+/g, " ").trim());
        return `${page.name}${who === undefined ? "" : ` (${who})`}${about === "" ? "" : `, ${about.replace(/\.$/, "")}`}`;
    });
    return party.length === 0 ? "none yet, as the master makes them while the game starts" : party.join("; ");
}

/** The table the adventure is written for, as the author said it (D-627): its party and levels; empty where it says neither. */
export function tableLine(root: string): string
{
    const strength = adventureStrength(root);
    return strength === undefined ? "" : `The adventure is written for ${strength}.`;
}

/** The party and the levels the adventure is written for, in words; none where the author said neither. */
export function adventureStrength(root: string): string | undefined
{
    const data = readAdventureData(readOneSetting(root, "adventure"));
    const levels = data.levels === undefined ? undefined : data.levels.from === data.levels.to ? `level ${data.levels.from}` : `levels ${data.levels.from} to ${data.levels.to}`;
    const party = data.party === undefined ? undefined : `a party of ${data.party}`;
    const said = [party, levels].filter((part) => part !== undefined);
    return said.length === 0 ? undefined : said.join(", ");
}

/** A language's name in English, as the player's brief says it, from its code; the code itself where it has none. */
export function languageName(code: string | undefined): string
{
    const given = code ?? "en";

    try {
        return new Intl.DisplayNames(["en"], { type: "language" }).of(given) ?? given;
    } catch {
        return given;
    }
}
