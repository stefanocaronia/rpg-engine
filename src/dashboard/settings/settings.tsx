// The Settings section (D-341): the player's settings of the campaign in cards under three tabs, the game, the master and the campaign, each setting with what
// it is and its values, which the page changes as config does, the master hearing of it at their next call; in the last tab the page's own, the same on every
// device: the theme, the tokens' marks, the dice's sound, set and edges, the coins, and where the extensions stand on the page.
import { type ComponentChildren, Fragment } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress, sectionLabel } from "../address.ts";
import { changeSetting, readSettings, type SettingChange } from "../api.ts";
import { chatSide, dockFrom } from "../chat/dock.ts";
import { tokensShort } from "../chat/memory.tsx";
import { type MasterShown, moods, type PlayerSetting, type ShownAvatar, type ShownWidget, type WidgetPage, type WidgetSpot } from "../data.ts";
import { coinDesignPref, coinDesigns, coinLook, coinMetals, coinPref, diceEdgesPref, diceLook, diceSetPref, diceSets, texturePath } from "../dice/sets.ts";
import { writing } from "../kind.ts";
import { WidgetsContext } from "../packages/widgets.tsx";
import { CardHead, useMedia } from "../parts/card.tsx";
import { Confirm } from "../parts/confirm.tsx";
import { CoinFace } from "../parts/faces.tsx";
import { cardIcons, DieSwatch, Icon, type IconName, iconPath, ThemeSwatch } from "../parts/icons.tsx";
import { customLabel, itemLabel, leveledItemLabel, phraseLabel, rateParts, settingLabel, valueLabel } from "../parts/labels.ts";
import { moodLabel } from "../parts/mood.tsx";
import { type Option, Segmented } from "../parts/segmented.tsx";
import { ThemePicture } from "../parts/theme-picture.tsx";
import { AvatarView } from "../shell/avatar.tsx";
import { avatarValue, campaignAvatarPref, robotAvatarId, useAvatars } from "../shell/avatars.ts";
import { useSideEnd } from "../shell/frame.ts";
import { PageHead } from "../shell/pages.tsx";
import { byHandPref, chatSidePref, conditionsPref, fightTurnsPref, readChoice, soundPref, tokenSymbolsPref, useChoice, usePref, usePrefChange, writeChoice } from "../shell/prefs.ts";
import { defaultThemeName } from "../shell/product.ts";
import { applyGameStyle, campaignStylePref, gameStyle, installedStyle, sampleMode } from "../shell/system-style.ts";
import { tableSection } from "../shell/table.tsx";
import { PageTabs } from "../shell/tabs.tsx";
import { pickTheme, shownTheme } from "../shell/theme.ts";
import { pageDirection, t } from "../text.ts";
import { Command } from "./command.tsx";
import { ElevenLabsSetting } from "./elevenlabs.tsx";
import { GitHubSetting } from "./git.tsx";
import { LanguageChoice, languageLine } from "./language-choice.tsx";
import { PhoneSetting, usePhone } from "./phone.tsx";
import { type SettingsTab, settingsTab, settingsTabIcons, settingsTabLabel, shownSettingsTabs } from "./tabs.ts";

export { Command };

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
                        ...(group.system ? settings.filter((setting) => !known.has(setting.name)) : []),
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

// The value of who makes the pictures that leaves it to an image tool of the master's own, named in the chat (D-572).
const otherMaker = "other";

/** A card of settings, always open: its picture and its title, then its rows, a rule between them. */
function SettingsCard({ name, icon, title, children }: { name: string; icon: string; title: string; children: ComponentChildren; })
{
    const id = `settings-${name}`;
    return (
        <section class="card" aria-labelledby={id}>
            <CardHead icon={icon} title={<h3 id={id}>{title}</h3>} />
            <div class="card-body settings-body">{children}</div>
        </section>
    );
}

/**
 * What a value of a setting means, in the page's language; with more than one player character, checkpoint goes back when all die, or when one does and the
 * table chooses it (D-480 (2)), in place of the words for one.
 */
function meansText(setting: string, value: string, means: string, several: boolean): string
{
    return several && setting === "saves" && value === "checkpoint" ? t("if they all die, or if the table chooses it when one dies: back to the end of the last scene") : t(means);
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

/**
 * One setting: its name and what it is, its values to choose from, a list's items to add and take off, the player's own words, or the language; what the chosen
 * value means; why it counts for nothing now, its values still to choose.
 */
function SettingRow({ setting, named = true, off, line, several = false, parts, onChange }: {
    setting: PlayerSetting;
    named?: boolean;
    off?: string | undefined;
    line?: string | undefined;
    several?: boolean;
    parts?: PlayerSetting;
    onChange(change: SettingChange): Promise<string | undefined>;
})
{
    const said = useSaid();
    const id = `setting-${idOf(setting.name)}`;
    // The version of the rules changes the game's rules: it asks first (D-514 (2)).
    const [asking, setAsking] = useState<string>();
    const rules = setting.name === rulesetSetting;
    const row = useRef<HTMLDivElement>(null);
    // A choice the arrows left still resting goes when the section closes; never the rules without the player's yes.
    const { picked, setPicked, choose } = usePicked(setting, (choice) => send({ setting: setting.name, value: choice }), rules ? undefined : (choice) => void onChange({ setting: setting.name, value: choice }));
    const value = picked ?? setting.value;

    // The focus on the value chosen, once the dialog that asked is gone.
    const focusChosen = (): void => {
        requestAnimationFrame(() => row.current?.querySelector<HTMLElement>("[role=radio][aria-checked=true]")?.focus());
    };

    const send = (change: SettingChange): void => {
        // The arrows that rest back on the rules played change nothing, and ask nothing.
        if (rules && "value" in change) {
            if (change.value === setting.value) {
                setPicked(undefined);
            } else {
                setAsking(change.value);
            }

            return;
        }

        void onChange(change).then(said.show);
    };

    // Not changed after all: the rules played show again, with the focus.
    const keep = (): void => {
        setAsking(undefined);
        setPicked(undefined);
        focusChosen();
    };

    // A value written in the chat or by hand that the page does not offer, as a rate of its own: beside the others, chosen, and still there once another is.
    const unoffered = setting.value !== undefined && setting.choices?.some((choice) => choice.value === setting.value) === false ? setting.value : undefined;
    const [kept, setKept] = useState(unoffered);
    const written = unoffered ?? kept;

    useEffect(() => {
        if (unoffered !== undefined) {
            setKept(unoffered);
        }
    }, [unoffered]);

    const choices = setting.choices === undefined ? undefined : [...setting.choices, ...(written === undefined ? [] : [{ value: written }])];
    const label = (choice: { value: string; means?: string; }): string => (choice.value === written ? writtenLabel(setting.name, choice.value) : choiceLabel(setting.name, choice));
    const chosen = choices?.find((choice) => choice.value === value);
    const means = chosen === undefined ? undefined : chosen.value === written ? writtenMeans(setting.name, chosen.value) : chosen.means === undefined ? undefined : meansText(setting.name, chosen.value, chosen.means, several);
    const unset = setting.most === undefined && (choices === undefined ? setting.items === undefined && setting.value === undefined : chosen === undefined);
    // Omit the subtitle when it only repeats the setting's name, as in Italian outcomes.
    const about = phraseLabel(t(setting.about)).toLowerCase() === settingLabel(setting.name).toLowerCase() ? undefined : t(setting.about);
    const described = [...(about === undefined ? [] : [`${id}-about`]), ...(means === undefined || rules ? [] : [`${id}-means`]), ...(off === undefined ? [] : [`${id}-off`]), ...(line === undefined ? [] : [`${id}-line`])].join(
        " ",
    );
    return (
        <div ref={row} class={off === undefined ? "setting" : "setting off"}>
            <div class="setting-what">
                {/* In a card of its own, the card's title names it. */}
                <span class={named ? "setting-name" : "setting-name visually-hidden"} id={id}>{settingLabel(setting.name)}</span>
                {about !== undefined && <span class="setting-about" id={`${id}-about`}>{about}</span>}
            </div>
            {choices !== undefined
                ? (
                    <Segmented
                        label={id}
                        described={described}
                        options={choices.map((choice) => ({ value: choice.value, label: label(choice) }))}
                        value={value}
                        onPick={choose}
                    />
                )
                : setting.name === "language"
                ? <LanguageChoice value={value} labelledBy={id} describedBy={`${id}-about`} onPick={(code) => choose(code, false)} />
                : setting.most !== undefined && setting.items === undefined
                ? <TextSetting setting={setting} label={id} onChange={send} />
                : <ListSetting setting={setting} label={id} onChange={send} />}
            <div class="setting-after">
                {off !== undefined && <p class="setting-off" id={`${id}-off`}>{off}</p>}
                {chosen !== undefined && means !== undefined && !rules && (
                    <p class="setting-means" id={`${id}-means`}>
                        <strong>{label(chosen)}:</strong> {means}
                    </p>
                )}
                {line !== undefined && <p class="setting-off" id={`${id}-line`}>{line}</p>}
                {/* Who plays in the language, which a campaign for writing has no one to: what it is says enough there. */}
                {setting.name === "language" && value !== undefined && !writing() && <p class="setting-means">{languageLine(value)}</p>}
                {unset && <p class="setting-unset">{unsetWords(choices === undefined)}</p>}
                {setting.note !== undefined && <SettingNote note={setting.note} />}
                <p class={said.now?.problem ? "setting-said problem" : "setting-said"} role="status">{said.now?.text}</p>
            </div>
            {value === customValue && parts?.entries !== undefined && <LeveledParts setting={parts} labelledBy={id} onChange={onChange} />}
            {asking !== undefined && (
                <Confirm title={t("Play by {rules}?", { rules: choiceLabel(setting.name, setting.choices?.find((choice) => choice.value === asking) ?? { value: asking }, false) })} onClose={keep}>
                    <p>{t("The game follows these rules from the master's next move: the sheets are worked out with them, and the master reads them.")}</p>
                    <p class="confirm-note">{t("What is already in play stays as it is, and you can go back whenever you want.")}</p>
                    <div class="confirm-buttons">
                        <button type="button" class="button" autoFocus onClick={keep}>{t("Cancel")}</button>
                        <button
                            type="button"
                            class="button gold"
                            onClick={() => {
                                setAsking(undefined);
                                focusChosen();
                                void onChange({ setting: setting.name, value: asking }).then(said.show);
                            }}
                        >
                            {t("Change the rules")}
                        </button>
                    </div>
                </Confirm>
            )}
        </div>
    );
}

// The engine's setting of who rolls the player's dice, which the row of how they roll holds (D-648).
const diceSetting = "dice";

/**
 * How the player rolls what the master asks (D-648), in one row of two choices kept apart: the ready buttons or the sheet, the page's own, the same on every
 * device (D-605); or their own dice, the campaign's setting, where its game offers them. Choosing the page's buttons plays the dice digital again.
 */
function RollingRow({ dice, onChange }: { dice: PlayerSetting | undefined; onChange(change: SettingChange): Promise<string | undefined>; })
{
    const id = "setting-rolling";
    const said = useSaid();
    const [byHand, setByHand] = usePref(byHandPref);
    const physical = dice?.choices?.find((choice) => choice.value === physicalDice);

    const apply = (choice: string): Promise<string | undefined> => {
        if (choice !== physicalDice) {
            setByHand(choice === "sheet");
        }

        const wanted = choice === physicalDice ? physicalDice : "digital";
        return physical === undefined || dice?.value === wanted ? Promise.resolve(undefined) : onChange({ setting: diceSetting, value: wanted });
    };

    const { picked, choose } = usePicked(dice, (choice) => void apply(choice).then(said.show), (choice) => void apply(choice));
    // Not chosen yet where the game offers the player's own dice and the campaign has not said which: the master asks.
    const unset = physical !== undefined && dice?.value === undefined;
    const own = dice?.value === physicalDice ? physicalDice : unset ? undefined : byHand ? "sheet" : "ready";
    const options: Option[] = [
        { value: "ready", label: t("Ready buttons"), means: t("a button for each roll the master asks") },
        { value: "sheet", label: t("From the sheet"), means: t("you find the row on your sheet, or roll from the tray, as at the table") },
        ...(physical === undefined ? [] : [{ value: physicalDice, label: t("Real dice"), ...(physical.means === undefined ? {} : { means: t(physical.means) }) }]),
    ];
    const value = picked ?? own;
    const chosen = options.find((option) => option.value === value);
    const described = [`${id}-about`, ...(chosen?.means === undefined ? [] : [`${id}-means`])].join(" ");
    return (
        <div class="setting">
            <div class="setting-what">
                <span class="setting-name" id={id}>{t("How you roll")}</span>
                <span class="setting-about" id={`${id}-about`}>{t("the rolls the master asks of you")}</span>
            </div>
            <Segmented label={id} described={described} options={options} value={value} onPick={choose} />
            <div class="setting-after">
                {chosen?.means !== undefined && (
                    <p class="setting-means" id={`${id}-means`}>
                        <strong>{chosen.label}:</strong> {chosen.means}
                    </p>
                )}
                {chosen === undefined && unset && <p class="setting-unset">{unsetWords(false)}</p>}
                <p class={said.now?.problem ? "setting-said problem" : "setting-said"} role="status">{said.now?.text}</p>
            </div>
        </div>
    );
}

// The value of the dice setting by which the player rolls their own.
const physicalDice = "physical";

/** What a setting still unanswered says: who asks it, the master, or in a campaign for writing the co-author. */
function unsetWords(list: boolean): string
{
    if (writing()) {
        return list ? t("Not answered yet: add them here, or the co-author asks you.") : t("Not chosen yet: choose here, or the co-author asks you.");
    }

    return list ? t("Not answered yet: add them here, or the master asks you.") : t("Not chosen yet: choose here, or the master asks you.");
}

// The engine's setting of the version of a game system's rules, whatever the system (VER-1).
const rulesetSetting = "ruleset";

/**
 * A value of a setting on its button: a version of the rules by what it is to the player ("The 2014 rules"), as its name says little; any other by its label.
 * `capital` false keeps it as written, for inside a sentence.
 */
function choiceLabel(setting: string, choice: { value: string; means?: string; tokens?: number; }, capital = true): string
{
    // The master's memory says its size beside its name, as its meaning says what it costs (D-646).
    if (choice.tokens !== undefined) {
        return `${valueLabel(choice.value)} · ${tokensShort(choice.tokens)}`;
    }

    if (choice.value === customValue && customParts[setting] !== undefined) {
        return customLabel(setting);
    }

    if (setting !== rulesetSetting || choice.means === undefined) {
        return valueLabel(choice.value);
    }

    const means = t(choice.means);
    return capital ? phraseLabel(means) : means;
}

/** A value the page does not offer, on its button: a rate of the time between sessions in words, 2 hours every 1 day (D-133); any other as written. */
function writtenLabel(setting: string, value: string): string
{
    const rate = setting === "between-sessions" ? rateParts(value) : undefined;
    return rate === undefined ? valueLabel(value) : t("{game} every {real}", rate);
}

/**
 * What a value the page does not offer means: a rate of the time between sessions as the others say it, or that it reads as none (D-133); an image tool of
 * the master's that makes the pictures (D-572); undefined for another setting's.
 */
function writtenMeans(setting: string, value: string): string | undefined
{
    if (setting === "pictures-by") {
        return t("the master makes them with {tool}", { tool: value });
    }

    if (setting !== "between-sessions") {
        return undefined;
    }

    const rate = rateParts(value);
    return rate === undefined
        ? t("written in the campaign, but it reads as no time: the story's time stops until you choose one here")
        : t("{game} of the story for every {real} you are away: when you come back, at your first move the master lets it pass and tells what the world did meanwhile", rate);
}

// The value of difficulty and rigor whose parts each have a level of their own, and the setting that holds them, which shows under its row, never as one (T-132).
const customValue = "custom";
const customParts: Record<string, string> = { difficulty: "custom-difficulty", rigor: "custom-rigor" };

/**
 * A value chosen at once by a click, by the arrows once they rest on it, so that the game is changed once; the one picked shows until the setting is read
 * again (`read`), and one the arrows left resting goes with `leave` when the row does.
 */
function usePicked(read: unknown, send: (choice: string) => void, leave?: (choice: string) => void)
{
    const [picked, setPicked] = useState<string>();
    const resting = useRef<{ choice: string; timer: ReturnType<typeof setTimeout>; } | undefined>(undefined);

    useEffect(() => setPicked(undefined), [read]);

    useEffect(() => () => {
        if (resting.current !== undefined) {
            clearTimeout(resting.current.timer);
            leave?.(resting.current.choice);
        }
    }, []);

    const choose = (choice: string, byKey: boolean): void => {
        setPicked(choice);
        clearTimeout(resting.current?.timer);
        resting.current = undefined;

        if (!byKey) {
            send(choice);
            return;
        }

        const timer = setTimeout(() => {
            resting.current = undefined;
            send(choice);
        }, 700);
        resting.current = { choice, timer };
    };

    return { picked, setPicked, choose };
}

/** The parts of a custom difficulty or rigor under its row, each with its name, what it is and its levels, as the setting's own values (T-132). */
function LeveledParts({ setting, labelledBy, onChange }: { setting: PlayerSetting; labelledBy: string; onChange(change: SettingChange): Promise<string | undefined>; })
{
    const id = `setting-${idOf(setting.name)}`;
    return (
        <div class="setting-parts" role="group" aria-labelledby={`${labelledBy} ${id}`}>
            <span hidden id={id}>{t("part by part")}</span>
            {(setting.entries ?? []).map((entry) => <LeveledPart key={entry.name} setting={setting} part={entry} onChange={onChange} />)}
        </div>
    );
}

function LeveledPart({ setting, part, onChange }: { setting: PlayerSetting; part: { name: string; value: string; }; onChange(change: SettingChange): Promise<string | undefined>; })
{
    const said = useSaid();
    const id = `setting-${idOf(setting.name)}-${idOf(part.name)}`;
    const label = leveledItemLabel(part.name);
    const send = (level: string): Promise<string | undefined> => onChange({ setting: setting.name, value: `${part.name}: ${level}` });
    const { picked, choose } = usePicked(setting, (level) => void send(level).then(said.show), (level) => void send(level));
    return (
        <div class="setting-part">
            <div class="setting-what">
                <span class="setting-name" id={id}>{label?.name ?? itemLabel(part.name)}</span>
                <span class="setting-about" id={`${id}-about`}>{label?.about}</span>
            </div>
            <Segmented
                label={id}
                described={`${id}-about`}
                options={(setting.choices ?? []).map((choice) => ({ value: choice.value, label: valueLabel(choice.value) }))}
                value={picked ?? part.value}
                onPick={choose}
            />
            <p class={said.now?.problem ? "setting-said problem" : "setting-said"} role="status">{said.now?.text}</p>
        </div>
    );
}

/** What a change said, in its row: saved for a few seconds, what went wrong until the next change. */
function useSaid(): { now?: { problem: boolean; text: string; }; show(problem: string | undefined): void; }
{
    const [now, setNow] = useState<{ problem: boolean; text: string; }>();
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    const show = (problem: string | undefined): void => {
        clearTimeout(timer.current);
        setNow(problem === undefined ? { problem: false, text: `✓ ${t("Saved")}` } : { problem: true, text: problem });

        if (problem === undefined) {
            timer.current = setTimeout(() => setNow(undefined), 4000);
        }
    };

    return { now, show };
}

/** A list's items, each to take off, and a field to add one; the focus goes on to the next item when one is taken off. */
function ListSetting({ setting, label, onChange }: { setting: PlayerSetting; label: string; onChange(change: SettingChange): void; })
{
    const [item, setItem] = useState("");
    const [focusAt, setFocusAt] = useState<number>();
    const list = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (focusAt !== undefined) {
            const buttons = list.current?.querySelectorAll<HTMLElement>("li button") ?? [];
            (buttons[Math.min(focusAt, buttons.length - 1)] ?? list.current?.querySelector<HTMLElement>("input"))?.focus();
            setFocusAt(undefined);
        }
    }, [setting.items]);

    return (
        <div class="setting-list" ref={list}>
            <ul aria-labelledby={label}>
                {(setting.items ?? []).map((one, index) => (
                    <li key={one}>
                        {one}
                        <button
                            type="button"
                            class="icon-button"
                            aria-label={t("Take {item} off", { item: one })}
                            data-tip={t("Take off")}
                            onClick={() => {
                                setFocusAt(index);
                                onChange({ setting: setting.name, remove: one });
                            }}
                        >
                            <Icon name="close" />
                        </button>
                    </li>
                ))}
            </ul>
            <form
                onSubmit={(event) => {
                    event.preventDefault();

                    if (item.trim() !== "") {
                        onChange({ setting: setting.name, add: item.trim() });
                        setItem("");
                    }
                }}
            >
                <input
                    type="text"
                    value={item}
                    maxLength={setting.most ?? 200}
                    placeholder={exampleOf(setting.name) ?? t("Add…")}
                    aria-label={t("Add to {setting}", { setting: settingLabel(setting.name) })}
                    onInput={(event) => setItem(event.currentTarget.value)}
                />
                <button type="submit" class="button" disabled={item.trim() === ""}>{t("Add")}</button>
            </form>
        </div>
    );
}

/**
 * The player's own words, as the author the master writes like (D-395): sent with Enter or Save, back as they were with Escape, cleared with Clear or by
 * saving them empty; the focus stays in the field.
 */
function TextSetting({ setting, label, onChange }: { setting: PlayerSetting; label: string; onChange(change: SettingChange): void; })
{
    const saved = setting.value ?? "";
    const [text, setText] = useState(saved);
    const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
    const form = useRef<HTMLFormElement>(null);
    // As the engine keeps them: on one line, without spaces around.
    const said = text.replace(/\s+/g, " ").trim();

    useEffect(() => setText(saved), [saved]);

    const send = (words: string): void => {
        onChange({ setting: setting.name, value: words === "" ? "none" : words });
    };

    const keys = (event: KeyboardEvent): void => {
        if (event.key === "Escape" && text !== saved) {
            event.preventDefault();
            setText(saved);
        } else if (event.key === "Enter" && !event.isComposing && field.current instanceof HTMLTextAreaElement) {
            // A line break would be folded anyway: Enter sends, as in the field of one line; not while it picks a word of a script, as Japanese.
            event.preventDefault();
            form.current?.requestSubmit();
        }
    };

    const attributes = {
        ref: field,
        value: text,
        maxLength: setting.most,
        placeholder: exampleOf(setting.name),
        "aria-labelledby": label,
        "aria-describedby": `${label}-about`,
        onInput: (event: Event) => setText((event.currentTarget as HTMLInputElement).value),
        onKeyDown: keys,
    };
    return (
        <form
            class="setting-text"
            ref={form}
            onSubmit={(event) => {
                event.preventDefault();

                if (said !== saved) {
                    send(said);
                }
            }}
        >
            {(setting.most ?? 0) > 100 ? <textarea rows={2} {...attributes} /> : <input type="text" {...attributes} />}
            <span class="setting-text-buttons">
                <button type="submit" class="button" disabled={said === saved}>{t("Save")}</button>
                {saved !== "" && (
                    <button
                        type="button"
                        class="button"
                        aria-label={t("Clear {setting}", { setting: settingLabel(setting.name) })}
                        onClick={() => {
                            setText("");
                            send("");
                            field.current?.focus();
                        }}
                    >
                        {t("Clear")}
                    </button>
                )}
            </span>
        </form>
    );
}

/** What the player should know of a setting on this computer, as how to have pictures: its lines, its steps in order, the commands to copy, and a line after. */
function SettingNote({ note }: { note: NonNullable<PlayerSetting["note"]>; })
{
    const blocks = [...noteBlocks(t(note.text, note.values)), ...(note.also ?? []).map((line) => t(line, note.values))];
    return (
        <div class={note.fix ? "setting-note fix" : "setting-note"}>
            <Icon name="info" />
            <div class="setting-note-text">
                {blocks.map((block, index) =>
                    typeof block === "string" ? <p key={index}>{withCommands(block)}</p> : (
                        <ol key={index}>
                            {block.map((step) => <li key={step}>{withCommands(step)}</li>)}
                        </ol>
                    )
                )}
            </div>
        </div>
    );
}

/** A note's lines, those numbered as steps together. */
function noteBlocks(text: string): (string | string[])[]
{
    const blocks: (string | string[])[] = [];

    for (const line of text.split("\n")) {
        const step = /^\d+\.\s+(.+)$/.exec(line)?.[1];
        const last = blocks.at(-1);

        if (step === undefined) {
            blocks.push(line);
        } else if (Array.isArray(last)) {
            last.push(step);
        } else {
            blocks.push([step]);
        }
    }

    return blocks;
}

/** A line with its commands, written between backticks, as code with a button that copies them. */
function withCommands(line: string)
{
    return line.split(/(`[^`]+`)/).map((part, index) => part.startsWith("`") && part.endsWith("`") && part.length > 2 ? <Command key={index} text={part.slice(1, -1)} /> : part);
}

/**
 * The theme (D-574, D-639): the page's own look, Lantern, always first, then each installed theme by its name, kept for this campaign,
 * and the way to more in Packages; until the player chooses, the system's default theme where it is installed. Under it, the theme's variants of colours.
 * A theme's own style sheet goes with it always, but never in Settings.
 */
function gameStyleRows(): PageRow[]
{
    const style = gameStyle();

    if (style.system === undefined || style.campaign === undefined) {
        return [];
    }

    const choice = campaignStylePref(style.campaign);
    const about = t("the colours, faces and pictures: {name}, the default, or a theme you installed", { name: defaultThemeName });
    const variants = style.variants;
    // The samples in the mode shown, unless the variants are alike in it and differ in the other: then the other's, and a line that says so.
    const sampled = variants === undefined ? shownTheme() : sampleMode(variants.offered, shownTheme());
    const mode = sampled;
    // Each look as a tile of the gallery: its preview, or a page of its colours in the mode shown (D-640).
    const options: Option[] = [
        { value: "page", label: defaultThemeName, picture: <ThemePicture preview={style.lantern} sample="page" /> },
        ...style.themes.map((one) => ({ value: installedStyle(one.id), label: one.name, picture: <ThemePicture preview={one.preview} sample={one.sample} /> })),
    ];
    const elsewhere = sampled === shownTheme() ? {} : { note: sampled === "dark" ? t("These change the dark page alone.") : t("These change the light page alone.") };
    return [
        {
            key: "game-style",
            name: t("Theme"),
            about,
            options,
            value: readChoice(choice),
            pick: (value) => {
                writeChoice(choice, value);
                applyGameStyle();
            },
            // The gallery goes under the row's name, the width of the card.
            under: true,
            tiles: true,
            note: <a class="md-link" href={sectionAddress("packages", "add")}>{t("More themes in Packages")}</a>,
        },
        // The variants of colours of the theme shown, by the names its author gave them, each with a sample in the mode shown (D-601).
        ...(variants === undefined ? [] : [{
            key: "theme-colours",
            name: t("Colours"),
            about: t("one of the sets of colours this theme gives"),
            options: variants.offered.map((one) => ({ value: one.id, label: one.name, picture: <ThemeSwatch {...one.sample[mode]} /> })),
            value: readChoice(variants.choice),
            pick: (value: string) => {
                writeChoice(variants.choice, value);
                applyGameStyle();
            },
            under: true,
            ...elsewhere,
        }]),
    ];
}

/**
 * The master's avatar (D-662): the robot, always first, then each installed on this computer, kept for this campaign beside its theme; until the player
 * chooses, the one the system names where it is installed. Each shown alive; the one chosen, pressed again, shows its faces one after the other.
 */
function useAvatarRow(): PageRow | undefined
{
    const read = useAvatars();
    const [face, setFace] = useState<{ id: string; at: number; }>();
    const campaign = read.campaign;

    if (campaign === undefined || read.avatars.length === 0 || writing()) {
        return undefined;
    }

    const choice = campaignAvatarPref(campaign);
    const value = readChoice(choice);
    const chosen = read.avatars.find((one) => avatarValue(one.id) === value);
    const showing = face !== undefined && face.id === chosen?.id ? moods[face.at] : undefined;
    const options: Option[] = read.avatars.map((one) => {
        const about = avatarAbout(one);
        return {
            value: avatarValue(one.id),
            label: avatarName(one),
            picture: (
                <span class="avatar-stage">
                    <AvatarView avatar={one} mood={one.id === chosen?.id ? showing ?? "neutral" : "neutral"} className="avatar-tile" />
                </span>
            ),
            ...(about === undefined ? {} : { after: <span class="tile-about" dir="auto">{about}</span> }),
        };
    });
    return {
        key: "avatar",
        name: t("Avatar"),
        about: t("how the master looks on the page: the robot, or an avatar you installed"),
        options,
        value,
        pick: (picked) => {
            writeChoice(choice, picked);
            setFace(undefined);
        },
        // Each press of the one chosen, its next face, from the neutral one round again.
        again: () => chosen !== undefined && setFace((was) => ({ id: chosen.id, at: was?.id === chosen.id ? (was.at + 1) % moods.length : 1 })),
        under: true,
        tiles: true,
        note: (
            <>
                <span aria-live="polite">
                    {showing === undefined ? t("Press the one chosen again to see its faces.") : t("Its face: {mood}. Press it again for the next.", { mood: moodLabel(showing) })}
                </span>{" "}
                <a class="md-link" href={sectionAddress("packages", "add")}>{t("More avatars in Packages")}</a>
            </>
        ),
    };
}

/** An avatar's name as Settings shows it: the robot's in the page's language, as it is the engine's own; an installed one's as its author wrote it. */
function avatarName(avatar: ShownAvatar): string
{
    return avatar.id === robotAvatarId ? t("Robot") : avatar.name;
}

function avatarAbout(avatar: ShownAvatar): string | undefined
{
    return avatar.id === robotAvatarId ? t("A friendly robot game master, with its screen and a die") : avatar.description;
}

/**
 * Out of a phone, where the frame's parts stand, each choice with its picture in the window's own order, left or right as the player sees them: the
 * navigation bar, kept as the start or the end of the way the page is written, so that it follows the page into a language written the other way; the
 * chat, as its head's buttons place it (chat/panel.tsx), the same choice both ways, beside the page only in a window wide enough.
 */
function sideRows(end: boolean, setEnd: (end: boolean) => void, chatChosen: string, setChat: (side: string) => void, phone: boolean): PageRow[]
{
    if (phone) {
        return [];
    }

    const rtl = pageDirection() === "rtl";
    const placed = (order: Option[]): Option[] => rtl ? order.toReversed() : order;
    const docks = window.innerWidth >= dockFrom;
    const option = (value: string, label: string, icon: IconName, off = false): Option => ({
        value,
        label,
        picture: (
            <span class="choice-icon">
                <Icon name={icon} />
            </span>
        ),
        off,
    });
    return [
        {
            key: "side",
            name: t("Navigation bar"),
            about: t("the window's side the sections stand on"),
            options: placed([option("left", t("On the left"), "dockLeft"), option("right", t("On the right"), "dockRight")]),
            value: end === rtl ? "left" : "right",
            pick: (value) => setEnd((value === "right") !== rtl),
        },
        {
            key: "chat-side",
            name: t("Where the chat stands"),
            about: t("in its tab, or beside the page at a side of the window"),
            options: placed([option("tab", t("In its tab"), "dockTab"), option("left", t("On the left"), "dockLeft", !docks), option("right", t("On the right"), "dockRight", !docks)]),
            value: chatSide(chatChosen, pageDirection()),
            pick: setChat,
        },
    ];
}

/** A name as a part of an element's id, without spaces: "dice sound" is dice-sound. */
function idOf(name: string): string
{
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** A row of the page's own settings: its name, what it is, its values, the one chosen; a row with many values has them under its name. */
interface PageRow
{
    /** Its id in the page, the same in every language. */
    key: string;
    name: string;
    about: string;
    options: Option[];
    value: string;
    pick(value: string): void;
    /** What the chosen value does when it is pressed again. */
    again?(value: string): void;
    under?: boolean;
    /** Its values as a gallery of pictures, each with its name under it. */
    tiles?: boolean;
    /** A line under the choice, whatever is chosen. */
    note?: ComponentChildren;
}

/**
 * The page's own settings, the same on every device (D-605), grouped by whether they belong to this campaign (theme and colours, dice and coins, widgets on
 * the page) or to every campaign on this computer (look and screen sides, tokens, dice sound, others' turns in a fight). Rolling by hand is in the game's
 * tab (D-648).
 */
function PageSettings({ onChange }: { onChange(change: SettingChange): Promise<string | undefined>; })
{
    usePrefChange();
    const [sound, setSound] = usePref(soundPref);
    const [diceSet, setDiceSet] = useChoice(diceSetPref);
    const [edges, setEdges] = useChoice(diceEdgesPref);
    const [coin, setCoin] = useChoice(coinPref);
    const [design, setDesign] = useChoice(coinDesignPref);
    const [symbols, setSymbols] = usePref(tokenSymbolsPref);
    const [conditions, setConditions] = useChoice(conditionsPref);
    const [fightTurns, setFightTurns] = useChoice(fightTurnsPref);
    const [sideEnd, setSideEnd] = useSideEnd();
    const [chatChosen, setChatChosen] = useChoice(chatSidePref);
    const phone = useMedia(tableSection);
    const themeRows = gameStyleRows();
    const avatarRow = useAvatarRow();
    const hasWidgets = useContext(WidgetsContext).some((widget) => widget.own.place !== "person" && widget.own.place !== "card");
    const look: PageRow[] = [
        {
            key: "theme",
            name: t("Mode"),
            about: t("the page's colours, light or dark"),
            options: [{ value: "light", label: t("Light") }, { value: "dark", label: t("Dark") }],
            value: shownTheme(),
            pick: (value) => pickTheme(value === "dark" ? "dark" : "light"),
        },
        ...sideRows(sideEnd, setSideEnd, chatChosen, setChatChosen, phone),
    ];
    const tokens: PageRow[] = [
        {
            key: "token-symbols",
            name: t("Token symbols"),
            about: t("a mark on each token: you, your companions, your foes"),
            options: [{ value: "on", label: t("On") }, { value: "off", label: t("Off") }],
            value: symbols ? "on" : "off",
            pick: (value) => setSymbols(value === "on"),
        },
        {
            key: "conditions",
            name: t("Conditions on tokens"),
            about: t("a mark on each token: what is on them, who is down"),
            options: [{ value: "always", label: t("Always") }, { value: "hover", label: t("On hover") }, { value: "never", label: t("Never") }],
            value: conditions,
            pick: setConditions,
        },
    ];
    const dice: PageRow[] = [
        {
            key: "dice-set",
            name: t("Dice set"),
            about: t("what your dice are made of"),
            options: diceSets.map((set) => ({ value: set.value, label: diceSetLabel(set.value) ?? set.label, picture: <SetSwatch value={set.value} /> })),
            value: diceSet,
            pick: setDiceSet,
            under: true,
        },
        // Beside the dice, the coins: of the dice's material, the initial choice, which follows the set chosen, or of a metal (D-526 (1)).
        {
            key: "coins",
            name: t("Coins"),
            about: t("what your coins are made of"),
            options: [
                { value: "dice", label: t("Like the dice"), picture: <CoinFace side="heads" look={coinLook("dice")} /> },
                ...coinMetals.map((metal) => ({ value: metal.value, label: coinMetalLabel(metal.value) ?? metal.label, picture: <CoinFace side="heads" look={coinLook(metal.value)} /> })),
            ],
            value: coin,
            pick: setCoin,
            under: true,
        },
        // Under them, their design, heads and tails side by side, of the material chosen (D-526 (2)).
        {
            key: "coin-design",
            name: t("Coin design"),
            about: t("the pictures on your coins, heads first"),
            options: coinDesigns.map((one) => ({ value: one.value, label: coinDesignLabel(one.value) ?? one.label, picture: <CoinPair design={one.value} /> })),
            value: design,
            pick: setDesign,
            under: true,
        },
        {
            key: "dice-edges",
            name: t("Dice edges"),
            about: t("how the dice's edges are cut"),
            options: [{ value: "rounded", label: t("Rounded") }, { value: "sharp", label: t("Sharp") }],
            value: edges,
            pick: setEdges,
        },
    ];
    const soundRows: PageRow[] = [
        { key: "dice-sound", name: t("Dice sound"), about: t("the dice as they roll"), options: [{ value: "on", label: t("On") }, { value: "off", label: t("Off") }], value: sound ? "on" : "off", pick: (value) => setSound(value === "on") },
    ];
    const chat: PageRow[] = [
        {
            key: "fight-turns",
            name: t("Others' turns in a fight"),
            about: t("the turns of foes and companions that the master tells in one answer"),
            options: [
                { value: "all", label: t("All at once"), means: t("as the master writes them") },
                { value: "paced", label: t("One after another"), means: t("each once you had the time to read the one before") },
                { value: "button", label: t("One at a time, with Next"), means: t("each when you press Next") },
            ],
            value: fightTurns,
            pick: setFightTurns,
            under: true,
        },
    ];

    // A campaign for writing has the look and theme alone: no tokens, dice nor fights, and no table to play at from a phone (AUT-6).
    if (writing()) {
        return (
            <>
                <p class="settings-kept">{t("The same on every device of yours: the co-author hears nothing of them.")}</p>
                {(themeRows.length > 0 || hasWidgets) && (
                    <div class="settings-group" role="group" aria-labelledby="settings-scope-campaign">
                        <p class="eyebrow settings-scope" id="settings-scope-campaign">{t("This adventure")}</p>
                        {themeRows.length > 0 && (
                            <SettingsCard name="theme" icon={iconPath("theme")} title={t("Theme")}>
                                {themeRows.map((row) => <PageSetting key={row.key} row={row} />)}
                            </SettingsCard>
                        )}
                        <WidgetSettings onChange={onChange} />
                    </div>
                )}
                <div class="settings-group" role="group" aria-labelledby="settings-scope-all">
                    <p class="eyebrow settings-scope" id="settings-scope-all">{t("All campaigns")}</p>
                    <SettingsCard name="look" icon={iconPath("theme")} title={t("Look")}>
                        {look.map((row) => <PageSetting key={row.key} row={row} />)}
                    </SettingsCard>
                </div>
            </>
        );
    }

    return (
        <>
            <PhoneCard />
            <p class="settings-kept">{t("The same on every device of yours: the master hears nothing of them.")}</p>
            <div class="settings-group" role="group" aria-labelledby="settings-scope-campaign">
                <p class="eyebrow settings-scope" id="settings-scope-campaign">{t("This campaign")}</p>
                {themeRows.length > 0 && (
                    <SettingsCard name="theme" icon={iconPath("theme")} title={t("Theme")}>
                        {themeRows.map((row) => <PageSetting key={row.key} row={row} />)}
                    </SettingsCard>
                )}
                {avatarRow !== undefined && (
                    <SettingsCard name="avatar" icon={iconPath("avatar")} title={t("Avatar")}>
                        <PageSetting row={avatarRow} />
                    </SettingsCard>
                )}
                <SettingsCard name="dice-set" icon={iconPath("dice")} title={t("Dice and coins")}>
                    {dice.map((row) => <PageSetting key={row.key} row={row} />)}
                </SettingsCard>
                <WidgetSettings onChange={onChange} />
            </div>
            <div class="settings-group" role="group" aria-labelledby="settings-scope-all">
                <p class="eyebrow settings-scope" id="settings-scope-all">{t("All campaigns")}</p>
                <SettingsCard name="look" icon={iconPath("theme")} title={t("Look")}>
                    {look.map((row) => <PageSetting key={row.key} row={row} />)}
                </SettingsCard>
                <SettingsCard name="tokens" icon={iconPath("party")} title={t("Tokens")}>
                    {tokens.map((row) => <PageSetting key={row.key} row={row} />)}
                </SettingsCard>
                <SettingsCard name="sound" icon={iconPath("soundOn")} title={t("Sound")}>
                    {soundRows.map((row) => <PageSetting key={row.key} row={row} />)}
                </SettingsCard>
                <SettingsCard name="chat" icon={iconPath("chat")} title={t("Chat with the master")}>
                    {chat.map((row) => <PageSetting key={row.key} row={row} />)}
                </SettingsCard>
            </div>
        </>
    );
}

/**
 * Playing from a phone on the home network (T-317), first among the page's own as it is no setting of this browser: the way in, which this computer opens
 * and closes; none where the dashboard does not tell of it.
 */
function PhoneCard()
{
    const phone = usePhone();
    return phone.now === undefined ? null : (
        <SettingsCard name="phone" icon={iconPath("phone")} title={t("Play from your phone")}>
            <PhoneSetting phone={phone} />
        </SettingsCard>
    );
}

/** One of the page's own settings: its name and what it is, its values, what the chosen one means and the line under it. */
function PageSetting({ row }: { row: PageRow; })
{
    const id = `page-${row.key}`;
    const chosen = row.options.find((option) => option.value === row.value);
    const described = [`${id}-about`, ...(chosen?.means === undefined ? [] : [`${id}-means`]), ...(row.note === undefined ? [] : [`${id}-note`])].join(" ");
    return (
        <div class={row.under === true ? "setting under" : "setting"}>
            <div class="setting-what">
                <span class="setting-name" id={id}>{row.name}</span>
                <span class="setting-about" id={`${id}-about`}>{row.about}</span>
            </div>
            <Segmented label={id} described={described} options={row.options} value={row.value} onPick={row.pick} onAgain={row.again} tiles={row.tiles === true} />
            {(chosen?.means !== undefined || row.note !== undefined) && (
                <div class="setting-after">
                    {chosen?.means !== undefined && (
                        <p class="setting-means" id={`${id}-means`}>
                            <strong>{chosen.label}:</strong> {chosen.means}
                        </p>
                    )}
                    {row.note !== undefined && <p class="setting-means" id={`${id}-note`}>{row.note}</p>}
                </div>
            )}
        </div>
    );
}

/**
 * Where the page shows the extensions' widgets (D-502), kept in the campaign, in a card of the page's tab, as it is where the page shows things: each in the top, the table's column, a page, or
 * nowhere, and which page; the place its extension gives it sends it back there. None without a widget; never one on each of the party.
 */
function WidgetSettings({ onChange }: { onChange(change: SettingChange): Promise<string | undefined>; })
{
    // One on each of the party stands where its package puts it: there is nowhere else for it (D-514).
    const widgets = useContext(WidgetsContext).filter((widget) => widget.own.place !== "person" && widget.own.place !== "card");

    if (widgets.length === 0) {
        return null;
    }

    return (
        <SettingsCard name="widgets" icon={iconPath("packages")} title={t("Extensions on the page")}>
            {widgets.map((widget) => <WidgetRow key={widget.id} widget={widget} onChange={onChange} />)}
        </SettingsCard>
    );
}

// The pages a widget's card may stand in, in the order of the sections.
const widgetPages: WidgetPage[] = ["sheet", "scene", "journal", "world"];

function WidgetRow({ widget, onChange }: { widget: ShownWidget; onChange(change: SettingChange): Promise<string | undefined>; })
{
    const [picked, setPicked] = useState<WidgetSpot>();
    const said = useSaid();
    const spot = picked ?? widget;
    const id = `widget-setting-${idOf(widget.id)}`;

    useEffect(() => setPicked(undefined), [widget.place, widget.page]);

    // The extension's own place takes the campaign's away; another is written as a word: top, side, a page's name, off.
    const choose = (next: WidgetSpot): void => {
        setPicked(next);
        const own = next.place === widget.own.place && (next.place !== "page" || next.page === widget.own.page);
        const word = next.place === "page" ? next.page ?? "scene" : next.place;
        void onChange(own ? { setting: "widgets", remove: widget.id } : { setting: "widgets", value: `${widget.id}: ${word}` }).then((problem) => {
            // Already where its extension puts it: nothing to take away.
            said.show(own && problem !== undefined && /has no entry/.test(problem) ? undefined : problem);
        });
    };

    const moved = widget.own.place !== spot.place || (spot.place === "page" && widget.own.page !== spot.page);
    return (
        <div class="setting">
            <div class="setting-what">
                <span class="setting-name" id={id}>{widget.title}</span>
                <span class="setting-about" id={`${id}-about`}>{widget.from}</span>
            </div>
            <div class="widget-spot">
                <Segmented
                    label={id}
                    described={`${id}-about`}
                    options={[
                        { value: "top", label: t("Top bar") },
                        { value: "side", label: t("Column") },
                        { value: "page", label: t("A page") },
                        { value: "off", label: t("Hidden") },
                    ]}
                    value={spot.place}
                    onPick={(place) => choose({ place: place as WidgetSpot["place"], ...(place === "page" ? { page: spot.page ?? widget.own.page ?? "scene" } : {}), order: widget.order })}
                />
                <span class="visually-hidden" id={`${id}-which`}>{t("Which page")}</span>
                {spot.place === "page" && (
                    <Segmented
                        label={`${id} ${id}-which`}
                        described={`${id}-page`}
                        options={widgetPages.map((page) => ({ value: page, label: sectionLabel(page === "sheet" ? "party" : page) }))}
                        value={spot.page}
                        onPick={(page) => choose({ place: "page", page: page as WidgetPage, order: widget.order })}
                    />
                )}
            </div>
            <div class="setting-after">
                <p class="setting-means" id={`${id}-page`}>{moved ? t("Its extension puts it: {place}.", { place: spotLabel(widget.own) }) : t("Where its extension puts it.")}</p>
                <p class={said.now?.problem ? "setting-said problem" : "setting-said"} role="status">{said.now?.text}</p>
            </div>
        </div>
    );
}

/** Where a widget stands, in words: the top bar, the column, a page by its name, hidden. */
function spotLabel(spot: WidgetSpot): string
{
    return spot.place === "top"
        ? t("the top bar")
        : spot.place === "side"
        ? t("the column")
        : spot.place === "off"
        ? t("hidden")
        : sectionLabel(spot.page === "sheet" ? "party" : spot.page ?? "scene");
}

/** A set of dice's d20, in its colours or its grain. */
function SetSwatch({ value }: { value: string; })
{
    const look = diceLook(value);
    return <DieSwatch body={look.swatch ?? look.body} ink={look.ink} picture={look.finish.texture === undefined ? undefined : texturePath(look.finish.texture)} />;
}

/** What a list's field suggests, as an example. */
function exampleOf(name: string): string | undefined
{
    const examples: Record<string, string> = {
        lines: t("Add, e.g. spiders"),
        veils: t("Add, e.g. torture"),
        orders: t("Add, e.g. leave one alive"),
        learned: t("Add what you know, e.g. Initiative"),
        author: t("An author's name"),
        style: t("e.g. third person, past tense; more dialogue"),
    };
    return examples[name];
}

/** A design's heads and tails, one before the other, as the player's coins are. */
function CoinPair({ design }: { design: string; })
{
    return (
        <span class="coin-pair">
            <CoinFace side="heads" design={design} />
            <CoinFace side="tails" design={design} />
        </span>
    );
}

/** A coin's design by its name in the page's language; undefined for one the page does not name. */
function coinDesignLabel(value: string): string | undefined
{
    const labels: Record<string, string> = {
        sun: t("Sun and moon"),
        crown: t("Crown and tower"),
        rose: t("Rose and skull"),
        planet: t("Planet and comet"),
        gear: t("Gear and lightning"),
        eye: t("Eye and star"),
    };
    return labels[value];
}

/** A coin's metal by its name in the page's language; undefined for one the page does not name. */
function coinMetalLabel(value: string): string | undefined
{
    const labels: Record<string, string> = { gold: t("Gold"), silver: t("Silver"), copper: t("Copper"), bronze: t("Bronze"), iron: t("Burnished iron") };
    return labels[value];
}

/** A set of dice by its name in the page's language; undefined for one the page does not name. */
function diceSetLabel(value: string): string | undefined
{
    const labels: Record<string, string> = {
        theme: t("The theme's"),
        ivory: t("Ivory"),
        obsidian: t("Obsidian"),
        ruby: t("Ruby"),
        emerald: t("Emerald"),
        sapphire: t("Sapphire"),
        amethyst: t("Amethyst"),
        "ruby-crystal": t("Crystal ruby"),
        "sapphire-crystal": t("Crystal sapphire"),
        "amethyst-crystal": t("Crystal amethyst"),
        glass: t("Glass"),
        ice: t("Ice"),
        steel: t("Steel"),
        brass: t("Brass"),
        walnut: t("Walnut"),
        ash: t("Ash"),
        marble: t("Marble"),
        onyx: t("Onyx"),
        granite: t("Granite"),
    };
    return labels[value];
}
