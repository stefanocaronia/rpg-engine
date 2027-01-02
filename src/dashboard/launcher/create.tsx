// A new campaign to play, or a new adventure to write (D-632), as its button asked: its name, its language, its game system and where its folder goes; made for
// an adventure (T-735), what it is first, and what it decides said as decided. The AI app and its model are chosen in the campaign's chat, once inside; the
// master, or the co-author, makes the rest with the player.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Suggested } from "../packages/suggested.tsx";
import { Segmented } from "../parts/segmented.tsx";
import { asksForCode, WindowNote } from "../parts/window-note.tsx";
import { languageName } from "../settings/languages.ts";
import { browserLanguage, pageLocale, t } from "../text.ts";
import { AdventureSummary, gameName, systemTitle } from "./adventure.tsx";
import type { AdventureShown, CampaignWish, ExtensionsOffered, LauncherNow } from "./api.ts";
import { type CampaignKind, firstForm, fittingExtensions, inUsualFolder, mostName, playableLanguages, playableSystems, wishOf, withSystem } from "./campaigns.ts";
import { Extras } from "./extras.tsx";
import { Suggestions } from "./suggestions.tsx";

export function NewCampaignForm({ launcher, kind, adventure, extensions, suggested, busy, stopping, stopped, problem, onExtensions, onSuggested, onStop, onCreate, onBack, onPick }: {
    launcher: LauncherNow;
    /** A game to play, or an adventure to write: its heading and its chat's words say which. */
    kind: CampaignKind;
    /** The adventure it is made for; none for a story of its own. */
    adventure?: AdventureShown | undefined;
    /** What npm offers to add to a game; nothing while it is asked. */
    extensions: ExtensionsOffered | undefined;
    /** What the adventure suggests, told; nothing while it is read. */
    suggested: Suggested[] | undefined;
    /** What is said while the campaign is made; nothing while it is not. */
    busy: string | undefined;
    /** The player asked to stop it, and what was made is being undone. */
    stopping: boolean;
    /** They stopped it, and nothing of it is left. */
    stopped: boolean;
    problem: string | undefined;
    /** Asks npm what it offers, as a game's form opens. */
    onExtensions(): void;
    /** Reads again what the adventure suggests. */
    onSuggested(): void;
    /** Stops the campaign being made. */
    onStop(): void;
    onCreate(wish: CampaignWish): void;
    onBack(): void;
    /** Has the player choose a folder in a window titled with these words: the folder, or none. */
    onPick(words: string): Promise<string | undefined>;
})
{
    const [form, setForm] = useState(() => firstForm(launcher, browserLanguage() ?? "en", kind, adventure));
    const author = kind === "writing";
    const [picking, setPicking] = useState(false);
    // The extensions taken off as the game system changed, said until another is ticked.
    const [dropped, setDropped] = useState<string[]>([]);
    const name = useRef<HTMLInputElement>(null);
    const title = useRef<HTMLHeadingElement>(null);
    const wish = wishOf(form);
    const ready = wish !== undefined && busy === undefined && !picking;
    const systems = playableSystems(launcher.systems, adventure);
    const system = adventure?.system ?? systems.find((one) => one.name === form.system);

    // An adventure is read first, from the top; a new story starts from its name.
    useEffect(() => {
        (adventure === undefined ? name : title).current?.focus();

        // An adventure being written is no game: what it needs, its author adds as they write it.
        if (!author) {
            onExtensions();
        }
    }, []);

    // Made and opening, it is stopped no more.
    const stops = busy !== undefined && !stopping && launcher.opening !== true;

    const back = (): void => {
        if (stops) {
            onStop();
        } else if (busy === undefined) {
            onBack();
        }
    };

    const chooseSystem = (value: string): void => {
        const next = withSystem(form, value, [...(extensions?.entries ?? []), ...(suggested ?? [])]);
        setForm(next.form);
        setDropped(next.dropped);
    };

    const pick = async (): Promise<void> => {
        setPicking(true);
        const folder = await onPick(t("Choose another folder…"));
        setPicking(false);

        if (folder !== undefined) {
            setForm((before) => ({ ...before, folder }));
        }
    };

    return (
        <form
            class={author ? "launcher-form" : "launcher-form filling"}
            aria-labelledby="launcher-new"
            onSubmit={(event) => {
                event.preventDefault();

                if (ready) {
                    onCreate(wish);
                }
            }}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    back();
                }
            }}
        >
            <h2 id="launcher-new" ref={title} tabIndex={-1}>{author ? t("Create an adventure") : t("New campaign")}</h2>
            <div class="launcher-body">
                {adventure !== undefined && <AdventureSummary adventure={adventure} />}
                {adventure !== undefined && adventure.suggests.length > 0 && (
                    <Suggestions
                        suggests={adventure.suggests}
                        told={suggested}
                        system={form.system}
                        chosen={form.extensions}
                        waits={busy !== undefined}
                        onChoose={(chosen) => setForm({ ...form, extensions: chosen })}
                        onAgain={onSuggested}
                    />
                )}
                <div class="launcher-fields">
                    <label for="launcher-name" class="launcher-label">{t("Name")}</label>
                    <input
                        ref={name}
                        id="launcher-name"
                        class="launcher-field"
                        type="text"
                        dir="auto"
                        value={form.name}
                        maxLength={mostName}
                        autocomplete="off"
                        spellcheck={false}
                        onInput={(event) => setForm({ ...form, name: event.currentTarget.value })}
                    />
                    <label for="launcher-language" class="launcher-label">{t("Language")}</label>
                    <div class="launcher-choice">
                        <select
                            id="launcher-language"
                            class="launcher-field"
                            value={form.language}
                            aria-describedby={adventure === undefined ? undefined : "launcher-language-is"}
                            onChange={(event) => setForm({ ...form, language: event.currentTarget.value })}
                        >
                            {playableLanguages(launcher.languages, adventure).map((code) => <option key={code} value={code} lang={code}>{ownName(code)}</option>)}
                        </select>
                        {adventure !== undefined && (
                            <p id="launcher-language-is" class="launcher-hint" aria-live="polite">
                                {form.language === adventure.language
                                    ? t("The adventure's own language: you can choose another.")
                                    : t("The master speaks this language with you. The adventure's names, and what the page says of them, stay in {language}.", {
                                        language: languageName(adventure.language, pageLocale()) ?? adventure.language,
                                    })}
                            </p>
                        )}
                    </div>
                    <span id="launcher-system" class="launcher-label">{t("Game system")}</span>
                    <div class="launcher-choice">
                        {adventure?.system === undefined
                            ? (
                                <Segmented
                                    label="launcher-system"
                                    described="launcher-system-is"
                                    options={systems.map((one) => ({ value: one.name, label: gameName(one.name) }))}
                                    value={form.system}
                                    onPick={chooseSystem}
                                />
                            )
                            : (
                                <p class="launcher-decided">
                                    <strong>
                                        <bdi>{gameName(adventure.system.name)}</bdi>
                                    </strong>
                                    {t("The adventure decides it.")}
                                </p>
                            )}
                        <p id="launcher-system-is" class="launcher-hint">
                            {system === undefined
                                ? ""
                                : system.name === "free"
                                ? t("No rules to learn: the story, one die or the coins decide what happens.")
                                : <bdi>{systemTitle(launcher.systems.find((one) => one.name === system.name) ?? system)}</bdi>}
                            {system?.install === true && <span class="launcher-install">{t("Not on this computer yet: it is downloaded when you press Create.")}</span>}
                        </p>
                    </div>
                    <span id="launcher-folder" class="launcher-label">{t("Folder")}</span>
                    <div class="launcher-choice">
                        <p class="launcher-hint" aria-live="polite">
                            {form.folder === undefined
                                ? t("It goes in {folder}, in a folder with its name.", { folder: author ? launcher.adventures : launcher.folder })
                                : t("It goes in {folder}, which must be empty.", { folder: form.folder })}
                        </p>
                        <div class="launcher-folder-buttons">
                            <button type="button" class="button quiet" aria-describedby="launcher-folder" aria-disabled={picking || busy !== undefined} onClick={() => !picking && busy === undefined && void pick()}>
                                {t("Choose another folder…")}
                            </button>
                            {form.folder !== undefined && <button type="button" class="button quiet" onClick={() => setForm(inUsualFolder)}>{t("Use the usual folder")}</button>}
                        </div>
                    </div>
                    {!author && (
                        <Extras
                            offered={extensions === undefined ? undefined : { ...extensions, entries: fittingExtensions(extensions.entries, form.system) }}
                            needed={adventure?.extensions ?? []}
                            suggested={adventure?.suggests ?? []}
                            chosen={form.extensions}
                            dropped={dropped}
                            waits={busy !== undefined}
                            onChoose={(chosen) => {
                                setForm({ ...form, extensions: chosen });
                                setDropped([]);
                            }}
                        />
                    )}
                </div>
            </div>
            <div class="launcher-foot">
                {problem !== undefined && <p class="launcher-problem" role="alert" dir="auto">{problem}</p>}
                {busy !== undefined && launcher.asking === true && <WindowNote asks={asksForCode()} />}
                <p class="launcher-busy" role="status">
                    {busy === undefined
                        ? (stopped ? t("Stopped: nothing was created.") : "")
                        : stopping
                        ? t("Stopping: what is being downloaded ends first…")
                        : launcher.opening === true
                        ? t("{name} is ready: its page opens…", { name: form.name.trim() })
                        : busy}
                </p>
                <div class="launcher-buttons">
                    <button type="button" class="button" aria-disabled={busy !== undefined && !stops} onClick={back}>{busy === undefined ? t("Back") : t("Cancel")}</button>
                    <button type="submit" class="button gold" aria-disabled={!ready} aria-busy={busy !== undefined}>{t("Create")}</button>
                </div>
            </div>
        </form>
    );
}

/** A language in its own words, its first letter a capital as a list writes it; its code where the browser cannot name it. */
function ownName(code: string): string
{
    const name = languageName(code, code);
    return name === undefined ? code : name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}
