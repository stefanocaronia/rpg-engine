// A setting of the campaign as a row: what it is, its values, chosen, listed or written, and what the change said.
import { useEffect, useRef, useState } from "preact/hooks";
import type { SettingChange } from "../api.ts";
import { tokensShort } from "../chat/memory.tsx";
import type { PlayerSetting } from "../data.ts";
import { writing } from "../kind.ts";
import { Confirm } from "../parts/confirm.tsx";
import { Icon } from "../parts/icons.tsx";
import { customLabel, itemLabel, leveledItemLabel, phraseLabel, rateParts, settingLabel, valueLabel } from "../parts/labels.ts";
import { type Option, Segmented } from "../parts/segmented.tsx";
import { byHandPref, usePref } from "../shell/prefs.ts";
import { t } from "../text.ts";
import { idOf } from "./card.tsx";
import { Command } from "./command.tsx";
import { exampleOf } from "./dice-choices.tsx";
import { LanguageChoice, languageLine } from "./language-choice.tsx";

// The value of who makes the pictures that leaves it to an image tool of the master's own, named in the chat (D-572).
export const otherMaker = "other";

/**
 * What a value of a setting means, in the page's language; with more than one player character, checkpoint goes back when all die, or when one does and the
 * table chooses it (D-480 (2)), in place of the words for one.
 */
function meansText(setting: string, value: string, means: string, several: boolean): string
{
    return several && setting === "saves" && value === "checkpoint" ? t("if they all die, or if the table chooses it when one dies: back to the end of the last scene") : t(means);
}

/**
 * One setting: its name and what it is, its values to choose from, a list's items to add and take off, the player's own words, or the language; what the chosen
 * value means; why it counts for nothing now, its values still to choose.
 */
export function SettingRow({ setting, named = true, off, line, several = false, parts, onChange }: {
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
export const diceSetting = "dice";

/**
 * How the player rolls what the master asks (D-648), in one row of two choices kept apart: the ready buttons or the sheet, the page's own, the same on every
 * device (D-605); or their own dice, the campaign's setting, where its game offers them. Choosing the page's buttons plays the dice digital again.
 */
export function RollingRow({ dice, onChange }: { dice: PlayerSetting | undefined; onChange(change: SettingChange): Promise<string | undefined>; })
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

export const customParts: Record<string, string> = { difficulty: "custom-difficulty", rigor: "custom-rigor" };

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
export function useSaid(): { now?: { problem: boolean; text: string; }; show(problem: string | undefined): void; }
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
