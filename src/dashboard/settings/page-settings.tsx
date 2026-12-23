// The page's own settings, the same on every device: the theme, the avatar, the tokens' marks, the dice's sound, set and edges, the coins, where the chat and the
// extensions stand; and the phone's card.
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { sectionAddress, sectionLabel } from "../address.ts";
import type { SettingChange } from "../api.ts";
import { chatSide, dockFrom } from "../chat/dock.ts";
import { moods, type ShownAvatar, type ShownWidget, type WidgetPage, type WidgetSpot } from "../data.ts";
import { coinDesignPref, coinDesigns, coinLook, coinMetals, coinPref, diceEdgesPref, diceSetPref, diceSets } from "../dice/sets.ts";
import { writing } from "../kind.ts";
import { WidgetsContext } from "../packages/widgets.tsx";
import { useMedia } from "../parts/card.tsx";
import { CoinFace } from "../parts/faces.tsx";
import { Icon, type IconName, iconPath, ThemeSwatch } from "../parts/icons.tsx";
import { moodLabel } from "../parts/mood.tsx";
import { type Option, Segmented } from "../parts/segmented.tsx";
import { ThemePicture } from "../parts/theme-picture.tsx";
import { AvatarView } from "../shell/avatar.tsx";
import { avatarValue, campaignAvatarPref, robotAvatarId, useAvatars } from "../shell/avatars.ts";
import { useSideEnd } from "../shell/frame.ts";
import { chatSidePref, conditionsPref, fightTurnsPref, readChoice, soundPref, tokenSymbolsPref, useChoice, usePref, usePrefChange, writeChoice } from "../shell/prefs.ts";
import { defaultThemeName } from "../shell/product.ts";
import { applyGameStyle, campaignStylePref, gameStyle, installedStyle, sampleMode } from "../shell/system-style.ts";
import { tableSection } from "../shell/table.tsx";
import { pickTheme, shownTheme } from "../shell/theme.ts";
import { pageDirection, t } from "../text.ts";
import { idOf, SettingsCard } from "./card.tsx";
import { coinDesignLabel, coinMetalLabel, CoinPair, diceSetLabel, SetSwatch } from "./dice-choices.tsx";
import { PhoneSetting, usePhone } from "./phone.tsx";
import { useSaid } from "./row.tsx";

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
export function PageSettings({ onChange }: { onChange(change: SettingChange): Promise<string | undefined>; })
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
