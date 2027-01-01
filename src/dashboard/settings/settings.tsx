// The Settings section (D-341): the player's settings of the campaign in cards under three tabs, the game, the master and the campaign, each setting with what
// it is and its values, which the page changes as config does, the master hearing of it at their next call; in the last tab the page's own, the same on every
// device: the theme, the tokens' marks, the dice's sound, set and edges, the coins, and where the extensions stand on the page.
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { changeSetting, readSettings, type SettingChange } from "../api.ts";
import type { MasterShown, PlayerSetting } from "../data.ts";
import { writing } from "../kind.ts";
import { cardIcons, Icon, iconPath } from "../parts/icons.tsx";
import { phraseLabel, settingLabel, valueLabel } from "../parts/labels.ts";
import { PageHead } from "../shell/pages.tsx";
import { PageTabs } from "../shell/tabs.tsx";
import { t } from "../text.ts";
import { SettingsCard } from "./card.tsx";
import { ElevenLabsSetting } from "./elevenlabs.tsx";
import { GitHubSetting } from "./git.tsx";
import { PageSettings } from "./page-settings.tsx";
import { customParts, diceSetting, otherMaker, RollingRow, SettingRow } from "./row.tsx";
import { type SettingsTab, settingsTab, settingsTabIcons, settingsTabLabel, shownSettingsTabs } from "./tabs.ts";

// The cards of the campaign's settings, each in its tab, with its picture, its title and its settings in order. The game holds how it plays, the companions'
// orders too; the master how they tell and work; the campaign the campaign itself, its language first. A setting the game system adds goes with the dice, as
// whether the master's rolls are shown (D-287); how the player rolls leads them, one row for the dice and the page's buttons (D-648).
const groups: SettingsGroup[] = [
    { tab: "game", key: "rules", icon: () => iconPath("combat"), names: ["ruleset", "difficulty", "lethality", "saves", "rigor", "between-sessions"], title: () => t("Rules and difficulty") },
    { tab: "game", key: "dice", icon: () => iconPath("dice"), names: ["master-rolls", "units"], system: true, title: () => t("Dice and measures") },
    { tab: "game", key: "learning", icon: () => iconPath("help"), names: ["mentor", "learned"], title: () => t("Learning the game") },
    { tab: "game", key: "companions", icon: () => cardIcons.here, names: ["orders"], title: () => t("Your companions") },
    { tab: "master", key: "style", icon: () => cardIcons.backstory, names: ["prose", "story", "author", "style", "voices", "memory"], title: () => t("The master's style") },
    { tab: "master", key: "limits", icon: () => iconPath("hand"), names: ["lines", "veils"], title: () => t("Limits") },
    { tab: "campaign", key: "language", icon: () => iconPath("language"), names: ["language"], title: () => t("Language"), single: true },
    { tab: "campaign", key: "pictures", icon: () => iconPath("picture"), names: ["pictures", "pictures-by"], title: () => t("Pictures") },
    // Its settings only where the campaign's folder is a git repository (D-576); GitHub, to make one, always (D-598).
    // What a public repository would show of the player (D-576).
    {
        tab: "campaign",
        key: "git",
        icon: () => iconPath("branch"),
        names: ["git", "git-saves", "git-sessions"],
        title: () => t("Git"),
        note: () => t("Keep the repository private. It holds the log of your sessions and your user's name on this computer; with the chats in, everything you wrote to the master too."),
    },
];

/**
 * The cards of a campaign for writing (AUT-6): the language, the pictures and git; nothing of the game, of the master's style nor of the companions, as
 * nothing is played there.
 */
const authorGroups: SettingsGroup[] = [
    { tab: "campaign", key: "language", icon: () => iconPath("language"), names: ["language"], title: () => t("Language"), single: true },
    { tab: "campaign", key: "pictures", icon: () => iconPath("picture"), names: ["pictures", "pictures-by"], title: () => t("Pictures") },
    {
        tab: "campaign",
        key: "git",
        icon: () => iconPath("branch"),
        names: ["git", "git-saves", "git-sessions"],
        title: () => t("Git"),
        note: () => t("Keep the repository private. It holds your user's name on this computer; with the chats in, everything you wrote to the co-author too."),
    },
];

/**
 * A card of the campaign's settings: its tab, its key, its picture, its settings in order, its title, and a note at its top; `single` for a card of one
 * setting, whose title names it.
 */
interface SettingsGroup
{
    tab: SettingsTab;
    key: string;
    icon(): string;
    names: string[];
    title(): string;
    system?: true;
    single?: true;
    note?: () => string;
}

/**
 * The Settings section, on the tab its address names; with `several` player characters, what a value means says so where it speaks of one character
 * (D-480 (2)).
 */
export function SettingsView({ version, tab, several = false, master }: { version: number; tab?: string | undefined; several?: boolean; master?: ShownMaster; })
{
    const shownTab = settingsTab(tab);
    const [settings, setSettings] = useState<PlayerSetting[]>();
    const [problem, setProblem] = useState<string>();
    const reads = useRef(0);

    // Only the last reading counts, as after quick changes.
    const read = (): void => {
        const reading = ++reads.current;
        void readSettings().then(
            (read) => {
                if (reading === reads.current) {
                    setSettings(read);
                    setProblem(undefined);
                }
            },
            (error: unknown) => reading === reads.current && setProblem(error instanceof Error ? error.message : String(error)),
        );
    };

    // Read again whenever the campaign changes, as after a change made here or by the master.
    useEffect(read, [version]);

    // While a setting says how to have what this computer lacks, as pictures without Codex, read again each minute: the engine asks again.
    const waiting = settings?.some((setting) => setting.note?.fix === true) === true;

    useEffect(() => {
        const timer = waiting ? setInterval(read, 60_000) : undefined;
        return () => clearInterval(timer);
    }, [waiting]);

    const change = async (body: SettingChange): Promise<string | undefined> => {
        const said = await changeSetting(body);
        read();
        return said;
    };

    // The dice are in the row of how the player rolls, never among the system's own.
    const known = new Set([...groups.flatMap((group) => group.names), ...Object.values(customParts), diceSetting]);
    const author = writing();
    const offered = settings === undefined ? [] : makersOffered(memoryOffered(settings, master), master);
    return (
        <section class="page-stack settings" aria-labelledby="settings-title">
            <PageHead section="settings" id="settings-title" />
            {problem !== undefined && <p class="settings-problem" role="alert">{problem}</p>}
            <PageTabs section="settings" label={t("Settings")} chosen={shownTab} tabs={shownSettingsTabs().map((key) => ({ key, name: settingsTabLabel(key), icon: settingsTabIcons[key] }))} />
            <div class="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${shownTab}`}>
                {settings !== undefined && (author ? authorGroups : groups).map((group) => {
                    const shown = [
                        ...group.names.flatMap((name) => offered.filter((setting) => setting.name === name)),
                        ...(group.system ? settings.filter((setting) => !known.has(setting.name) && setting.from === undefined) : []),
                    ];

                    // Git's card has GitHub, to make a repository, and the dice's how the player rolls, whatever else they hold.
                    if (group.tab !== shownTab || (shown.length === 0 && group.key !== "git" && group.key !== "dice")) {
                        return null;
                    }

                    return (
                        <SettingsCard key={group.key} name={group.key} icon={group.icon()} title={group.title()}>
                            {group.note !== undefined && (
                                <div class="settings-card-note setting-note fix">
                                    <Icon name="lock" />
                                    <p>{group.note()}</p>
                                </div>
                            )}
                            {group.key === "git" && <GitHubSetting version={version} onDone={read} />}
                            {group.key === "dice" && <RollingRow dice={settings.find((setting) => setting.name === diceSetting)} onChange={change} />}
                            {shown.map((setting) => (
                                <Fragment key={setting.name}>
                                    <SettingRow
                                        setting={setting}
                                        named={group.single !== true}
                                        off={offBy(setting, settings)}
                                        line={lineBy(setting, settings)}
                                        several={several}
                                        parts={settings.find((one) => one.name === customParts[setting.name])}
                                        onChange={change}
                                    />
                                    {/* ElevenLabs is called by the engine itself, with the player's sign-in on this computer (D-645). */}
                                    {setting.name === "pictures-by" && setting.value === "elevenlabs" && <ElevenLabsSetting version={version} onChange={read} />}
                                </Fragment>
                            ))}
                        </SettingsCard>
                    );
                })}
                {/* What an extension lets the player choose, a card each under the game's (DAT-19). */}
                {settings !== undefined && !author && shownTab === "game"
                    && [...new Set(settings.flatMap((setting) => setting.from ?? []))].map((extension) => (
                        <SettingsCard key={`extension-${extension}`} name={`extension-${extension}`} icon={iconPath("packages")} title={settingLabel(phraseLabel(extension))}>
                            {settings.filter((setting) =>
                                setting.from === extension
                            ).map((setting) => <SettingRow key={setting.name} setting={setting} several={several} onChange={change} />)}
                        </SettingsCard>
                    ))}
                {shownTab === "page" && <PageSettings onChange={change} />}
            </div>
        </section>
    );
}

/** What Settings read of the table's chat: its apps, the chat and the last choice, and whether a chat opened by hand sits at it; none where no table keeps one. */
type ShownMaster = Pick<MasterShown, "hosts" | "chat" | "last" | "elsewhere">;

/**
 * The master's memory as the campaign's chat can take it (D-646): gone where its app sums up the chat by its own measure, and only the sizes its model
 * holds, as its app said them, the chosen one and normal always kept.
 */
function memoryOffered(settings: PlayerSetting[], master: ShownMaster | undefined): PlayerSetting[]
{
    const id = master?.chat?.host ?? master?.last?.host;
    const host = master?.hosts.find((one) => one.id === id);
    const window = master?.last?.window;
    return settings.flatMap((setting) => {
        if (setting.name !== "memory") {
            return [setting];
        }

        if (host !== undefined && host.memory !== true) {
            return [];
        }

        const held = (choice: { value: string; tokens?: number; }): boolean => window === undefined || choice.tokens === undefined || choice.tokens <= window || choice.value === "normal" || choice.value === setting.value;
        return [{ ...setting, ...(setting.choices === undefined ? {} : { choices: setting.choices.filter(held) }) }];
    });
}

/**
 * Who makes the pictures as the campaign's chat can: no image tool of the master's own where the table's chat plays, which never uses one (D-645); a chat
 * opened by hand keeps it, and a campaign that chose one sees it chosen, with the note that says what to choose instead.
 */
function makersOffered(settings: PlayerSetting[], master: ShownMaster | undefined): PlayerSetting[]
{
    if (master === undefined || master.elsewhere) {
        return settings;
    }

    return settings.map((setting) => setting.name !== "pictures-by" || setting.choices === undefined ? setting : { ...setting, choices: setting.choices.filter((choice) => choice.value !== otherMaker || choice.value === setting.value) });
}

/**
 * Why a setting counts for nothing now, as the prose while an author is written (D-395), or what goes into the repository while the engine commits nothing
 * (D-576); undefined for one that counts. Its values stay to choose, for when it counts again.
 */
function offBy(setting: PlayerSetting, settings: PlayerSetting[]): string | undefined
{
    const valueOf = (name: string): string | undefined => settings.find((one) => one.name === name)?.value;

    if (setting.name === "prose" && valueOf("author") !== undefined) {
        return t("The author you wrote takes its place: this counts again once you clear the author.");
    }

    if ((setting.name === "git-saves" || setting.name === "git-sessions") && (valueOf("git") === "off" || valueOf("git") === "pull")) {
        return t("Counts only with automatic commits: while they are off, the engine puts nothing into the repository.");
    }

    // The master keeps what they explained only while they explain each rule (D-347).
    if (setting.name === "learned" && valueOf("mentor") !== "tutorial") {
        return t("Counts only with {mentor} on {tutorial}: only then does the master explain each rule and keep this list.", { mentor: settingLabel("mentor"), tutorial: valueLabel("tutorial") });
    }

    if (setting.name === "pictures-by" && valueOf("pictures") === "none") {
        return t("Counts only with pictures: while they are {none}, no one makes any.", { none: valueLabel("none") });
    }

    return undefined;
}

/** What a setting's value comes to with another's, where it still counts but plays as another value would: undefined where it plays as it says. */
function lineBy(setting: PlayerSetting, settings: PlayerSetting[]): string | undefined
{
    const valueOf = (name: string): string | undefined => settings.find((one) => one.name === name)?.value;

    // A character who never dies never loses all: the checkpoint is never used (D-55).
    if (setting.name === "saves" && setting.value === "checkpoint" && valueOf("lethality") === "narrative") {
        return t("{lethality} is {narrative}: your character never dies, so {checkpoint} plays as {permadeath}.", {
            lethality: settingLabel("lethality"),
            narrative: valueLabel("narrative"),
            checkpoint: valueLabel("checkpoint"),
            permadeath: valueLabel("permadeath"),
        });
    }

    return undefined;
}
