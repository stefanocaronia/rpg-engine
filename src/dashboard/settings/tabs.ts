// The tabs of Settings: the game, the master and the campaign, whose settings are the campaign's, then the page's own, kept in this browser; each in the
// address, as #/settings/master.
import { writing } from "../kind.ts";
import { t } from "../text.ts";

/** The tabs, in the order the page shows them: the first one's address is the section's own, #/settings. */
export const settingsTabs = ["game", "master", "campaign", "page"] as const;

export type SettingsTab = (typeof settingsTabs)[number];

/** The tabs a campaign for writing has: nothing of the game nor of a master's style, as nothing is played there (AUT-6). */
const authorTabs: readonly SettingsTab[] = ["campaign", "page"];

/** The tabs the page shows, in their order. */
export function shownSettingsTabs(): readonly SettingsTab[]
{
    return writing() ? authorTabs : settingsTabs;
}

/** The tab an address names; the first for none, or for one Settings do not have. */
export function settingsTab(written: string | undefined): SettingsTab
{
    const shown = shownSettingsTabs();
    return shown.find((tab) => tab === written) ?? shown[0];
}

/** Each tab's icon: the game's dice, the master's robot, the campaign's folder or the adventure's page, the dashboard's window. */
export const settingsTabIcons = { game: "dice", master: "engine", campaign: "folder", page: "window" } as const;

/** A tab's name, in the page's language. */
export function settingsTabLabel(tab: SettingsTab): string
{
    const labels: Record<SettingsTab, string> = { game: t("Game"), master: t("Master"), campaign: writing() ? t("Adventure") : t("Campaign"), page: t("Dashboard") };
    return labels[tab];
}
