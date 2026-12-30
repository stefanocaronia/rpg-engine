// Where the page is (D-276, D-309): a section by its address, as #/scene, and for the sheet whom it shows, as #/party/Ettore; the sheet when the address says
// nothing. #/character/Ettore, the sheet's first address, still leads there (D-310), and #/combat to the Scene, which shows the turns now (D-444). The page
// never changes section by itself.
import { writing } from "./kind.ts";
import { t } from "./text.ts";

/** The sections, in the order the page shows them. */
export const sections = ["party", "scene", "journal", "world"] as const;

/** The pages at the row's end, as icons, in the menu on a phone: the saves, played with, then what is read, as Help and the settings are, and the packages (D-356, D-409, D-475). */
export const menuPages = ["saves", "help", "settings", "packages", "about"] as const;

/** A package's own page, as #/pkg/<package>/<name>, reached from its row in Packages and by its address (D-511); for one of the party, as #/pkg/<package>/<name>/Ettore. */
export const packagePages = "pkg" as const;

/** The choices the master prepared for one of the party, as #/choices/Bruna, with an option's page open, as #/choices/Bruna/Sonno (D-556): the Party's own. */
const choicesPage = "choices" as const;

/** The chat with the master, as #/chat: a section after the others, there only where the campaign's table keeps the chat (D-582). */
export const chatPage = "chat" as const;

/** The decks of cards, as #/decks, or one by its mark, #/decks/3f2a… (D-670): a section once there are some for the player to see. */
export const decksPage = "decks" as const;

/** The table on a phone, as #/table: the turns, the quests followed, the rolls and the dice, which a wider window keeps beside the page. */
const tablePage = "table" as const;

/** The adventure's document, as #/adventure/people (D-630): a campaign for writing's own section, by its chapters. */
export const adventurePage = "adventure" as const;

/** A tab of the sections' row: a section, the chat's, the table's or the adventure's. */
export type SectionTab = (typeof sections)[number] | typeof chatPage | typeof tablePage | typeof decksPage | typeof adventurePage;

/** The sections of a campaign for writing (D-625, D-630): the adventure's document first, then the chat with the co-author, the world and the journal, its quests and sessions; nothing of play. */
const authorTabs = [adventurePage, "world", "journal"] as const;

/** The pages at the row's end in a campaign for writing: the saves are play's. */
const authorPages = menuPages.filter((page) => page !== "saves");

/**
 * The sections' tabs in their order: the chat's, where the page has it as a section, right after the party's, never last; the table's, on a phone, after the
 * Scene's; the decks' last, once there are some. In a campaign for writing the adventure's first, then the chat's, the world's and the journal's.
 */
export function sectionTabs(chat: boolean, table = false, decks = false): SectionTab[]
{
    if (writing()) {
        const [adventure, ...rest] = authorTabs;
        return [adventure, ...(chat ? [chatPage] : []), ...rest];
    }

    const [party, scene, ...rest] = sections;
    return [party, ...(chat ? [chatPage] : []), scene, ...(table ? [tablePage] : []), ...rest, ...(decks ? [decksPage] : [])];
}

/** The pages at the row's end, as menuPages, the saves left out in a campaign for writing. */
export function shownMenuPages(): readonly (typeof menuPages)[number][]
{
    return writing() ? authorPages : menuPages;
}

/** The section the page starts at, and the robot and the campaign's name lead back to: the party's, or the adventure's in a campaign for writing. */
export function homeSection(): Section
{
    return writing() ? adventurePage : "party";
}

/** Whether the page shows a section: in a campaign for writing, none of play's (D-625); in one to play, no adventure's document (D-630). */
export function sectionShown(section: Section): boolean
{
    if (!writing()) {
        return section !== adventurePage;
    }

    return ![...sections, tablePage, choicesPage, decksPage, "saves"].includes(section) || (authorTabs as readonly Section[]).includes(section);
}

export type Section = (typeof sections)[number] | (typeof menuPages)[number] | typeof packagePages | typeof choicesPage | typeof chatPage | typeof tablePage | typeof decksPage | typeof adventurePage;

/**
 * A place in the page: its section, for the sheet whom it shows, a page's tab, as #/packages/add, and what is open in the tab, as #/world/lore/Bertoldo; on a
 * package's own page, whom it is asked for, as #/pkg/weather/forecast/Ettore.
 */
export interface Address
{
    section: Section;
    name?: string;
    tab?: string;
    who?: string;
}

/** The address a hash says, as #/party/Ettore; the sheet for none or one the page does not know. */
export function readAddress(hash: string): Address
{
    const [, written = "", ...rest] = hash.replace(/^#/, "").split("/");
    const first = written === "combat" ? "scene" : written;
    const section = [...sections, ...menuPages, packagePages, choicesPage, chatPage, tablePage, decksPage, adventurePage].find((candidate) => candidate === first) ?? "party";
    const sheet = first === "party" || first === "character";
    const known = section === first;
    const tab = sheet || !known ? "" : decoded(rest[0] ?? "");
    const own = section === packagePages && tab !== "";
    const name = sheet ? decoded(rest.join("/")) : tab === "" ? "" : decoded(own ? rest[1] ?? "" : rest.slice(1).join("/"));
    const who = own && name !== "" ? decoded(rest.slice(2).join("/")) : "";
    return { section, ...(name === "" ? {} : { name }), ...(tab === "" ? {} : { tab }), ...(who === "" ? {} : { who }) };
}

/** A section's address, as #/scene, one of its tabs', as #/packages/add, or what is open in a tab, as #/world/lore/Bertoldo. */
export function sectionAddress(section: Section, tab?: string, name?: string): string
{
    return [`#/${section}`, ...(tab === undefined ? [] : [encodeURIComponent(tab)]), ...(tab === undefined || name === undefined ? [] : [encodeURIComponent(name)])].join("/");
}

/** A package's own page, as #/pkg/weather/forecast, or the same asked for one of the party, as #/pkg/weather/forecast/Ettore. */
export function packagePageAddress(owner: string, page: string, who?: string): string
{
    return [sectionAddress(packagePages, owner, page), ...(who === undefined ? [] : [encodeURIComponent(who)])].join("/");
}

/** The address of someone's choices, as #/choices/Bruna, or of an option's page among them, as #/choices/Bruna/Sonno: whose they are in the tab's place. */
export function choicesAddress(who: string, page?: string): string
{
    return sectionAddress(choicesPage, who, page);
}

/** A section's name as the page writes it, in its language: Scene. */
export function sectionLabel(section: Section): string
{
    const labels: Record<Section, string> = {
        party: t("Party"),
        scene: t("Scene"),
        journal: t("Journal"),
        world: t("World"),
        help: t("Help"),
        saves: t("Saves"),
        settings: t("Settings"),
        packages: t("Packages"),
        about: t("About"),
        pkg: t("Packages"),
        choices: t("Party"),
        chat: writing() ? t("Writing") : t("Roleplay"),
        table: t("Table"),
        decks: t("Decks"),
        adventure: t("Adventure"),
    };
    return labels[section];
}

/** Writes the Scene's address over Combat's old one, without a step in the history. */
export function redirectCombat(): void
{
    if (/^#\/combat(\/|$)/.test(window.location.hash)) {
        history.replaceState(null, "", sectionAddress("scene"));
    }
}

/** A part of an address as written, nothing when it is not well encoded. */
function decoded(part: string): string
{
    try {
        return decodeURIComponent(part);
    } catch {
        return "";
    }
}
