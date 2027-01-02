// What is installed, by kind: the game system, the adventures, the extensions, the themes, the avatars and the languages, a card each (D-574).
import type { ComponentChildren } from "preact";
import { sectionAddress } from "../address.ts";
import { CardHead } from "../parts/card.tsx";
import { iconPath } from "../parts/icons.tsx";
import { phraseLabel } from "../parts/labels.ts";
import { chosenAvatar } from "../shell/avatars.ts";
import { shownInstalledTheme } from "../shell/system-style.ts";
import { t } from "../text.ts";
import type { Catalog, CatalogEntry, PackagesView } from "./api.ts";
import type { Asking } from "./asking.tsx";
import { avatarEntryOf, entryOf, languageEntryOf, newerOf, newerVersion, themeEntryOf } from "./catalog.tsx";
import { AdventureRow, AvatarRow, ExtensionRow, LanguageRow, languageTitle, MissingRow, SystemRow, ThemeRow } from "./installed.tsx";
import { CardSaid, type RowState } from "./rows.tsx";
import { ShareCampaign } from "./share.tsx";
import type { Work } from "./work.ts";

/** What each card reads and does: what is here, the catalog, the work, a row's state by its key, and the change that asks first. */
export interface KindProps
{
    view: PackagesView;
    catalog: Catalog | undefined;
    work: Work;
    state(at: string): RowState;
    /** The words of an entry whose newer version needs a newer engine. */
    needs(newer: CatalogEntry["newer"]): ComponentChildren;
    onAsk(asking: Asking): void;
    /** What an extension the campaign's adventures suggest says before it is added, by any of its names; nothing for another. */
    suggestion(name: string): Suggestion | undefined;
}

/** An extension suggested: its words, whether it waits to be told or cannot be added, and what it is added by. */
export interface Suggestion
{
    words: ComponentChildren;
    off: boolean;
    source?: string | undefined;
}

/** `changes`: under the campaign's system, the pages of it the campaign changed (D-564). */
export function Systems({ view, catalog, work, state, needs, onAsk, changes }: KindProps & { changes: ComponentChildren; })
{
    return (
        <KindCard id="systems" icon="dice" title={t("Game system")} work={work}>
            <ul class="package-list">
                {(view.systems ?? []).map((system) => {
                    const at = `system:${system.name}`;
                    return (
                        <SystemRow
                            key={system.name}
                            system={system}
                            newer={system.package === undefined ? undefined : newerOf(system.package, "system", catalog)}
                            needs={system.package === undefined ? null : needs(entryOf(system.package, "system", catalog)?.newer)}
                            changes={system.used ? changes : undefined}
                            fresh={work.fresh.includes(at)}
                            state={state(at)}
                            onUpdate={(target) => work.change(at, "update", target, system.name)}
                            onUninstall={(target) => onAsk({ kind: "uninstall", what: "system", name: system.name, target, at })}
                        />
                    );
                })}
            </ul>
        </KindCard>
    );
}

export function Adventures({ view, work, state, onAsk }: KindProps)
{
    const adventures = view.adventures ?? [];
    return (
        <KindCard id="adventures" icon="world" title={t("Adventures")} note={countNote(adventures)} work={work} last={<ShareCampaign />}>
            {adventures.length === 0 ? <p class="package-note">{t("None yet: add one in Add, from the catalog, a .zip or a link.")}</p> : (
                <ul class="package-list">
                    {adventures.map(({ title }, index) => (
                        <AdventureRow
                            key={title}
                            adventure={adventures[index]}
                            fresh={work.fresh.includes(`adventure:${title}`)}
                            state={state(`adventure:${title}`)}
                            onTakeOut={() => onAsk({ kind: "adventure", title })}
                        />
                    ))}
                </ul>
            )}
        </KindCard>
    );
}

export function Extensions({ view, catalog, work, state, needs, onAsk, suggestion }: KindProps)
{
    const none = view.installed.length + view.missing.length === 0;
    // How many the campaign uses, those this computer lacks among them.
    const used = view.installed.filter((one) => !("broken" in one) && one.used).length + view.missing.length;
    return (
        <KindCard id="extensions" icon="packages" title={t("Extensions")} note={none ? undefined : t("{count} in use", { count: used })} work={work}>
            {none ? <p class="package-note">{t("None: an extension adds rules and tools to the game; you find them in Add, in the catalog.")}</p> : (
                <ul class="package-list">
                    {view.installed.map((extension) => {
                        const at = `extension:${extension.package}`;
                        const name = phraseLabel(extension.name);
                        const advice = "used" in extension && extension.used ? undefined : suggestion(extension.package);
                        return (
                            <ExtensionRow
                                key={extension.package}
                                extension={extension}
                                newer={newerOf(extension.package, "extension", catalog)}
                                needs={
                                    <>
                                        {needs(entryOf(extension.package, "extension", catalog)?.newer)}
                                        {advice?.words}
                                    </>
                                }
                                fresh={work.fresh.includes(at)}
                                state={advice?.off === true ? { ...state(at), busy: true } : state(at)}
                                onUse={(use) => use ? work.add(at, advice?.source ?? extension.package) : work.change(at, "remove", extension.package, name)}
                                onUpdate={() => work.change(at, "update", extension.package, name)}
                                onUninstall={() => onAsk({ kind: "uninstall", what: "extension", name, target: extension.package, at })}
                            />
                        );
                    })}
                    {view.missing.map((name) => <MissingRow key={name} name={name} state={state(`extension:${name}`)} onInstall={() => work.add(`extension:${name}`, name)} />)}
                </ul>
            )}
        </KindCard>
    );
}

export function Themes({ view, catalog, work, state, needs, onAsk }: KindProps)
{
    const themes = view.themes ?? [];
    const shown = shownInstalledTheme();
    return (
        <KindCard id="themes" icon="theme" title={t("Themes")} note={countNote(themes)} work={work}>
            {themes.length === 0 ? <p class="package-note">{t("None: a theme changes the page's colours, faces and pictures, in every campaign; you find them in Add, in the catalog.")}</p> : (
                <>
                    <ul class="package-list">
                        {themes.map((theme) => {
                            const at = `theme:${theme.id}`;
                            const entry = themeEntryOf(theme, catalog);
                            return (
                                <ThemeRow
                                    key={theme.id}
                                    theme={theme}
                                    newer={newerVersion(entry)}
                                    needs={needs(entry?.newer)}
                                    shown={theme.id === shown}
                                    fresh={work.fresh.includes(at)}
                                    state={state(at)}
                                    onUpdate={() => work.update(at, theme.id, theme.name, entry)}
                                    onUninstall={() => onAsk({ kind: "uninstall", what: "theme", name: theme.name, target: at, at })}
                                />
                            );
                        })}
                    </ul>
                    <ChosenInSettings words={t("You choose one in Settings, under Theme.")} />
                </>
            )}
        </KindCard>
    );
}

export function Avatars({ view, catalog, work, state, needs, onAsk }: KindProps)
{
    const avatars = view.avatars ?? [];
    const shown = chosenAvatar()?.id;
    return (
        <KindCard id="avatars" icon="avatar" title={t("Avatars")} note={countNote(avatars)} work={work}>
            {avatars.length === 0 ? <p class="package-note">{t("None: an avatar is how the master looks on the page, in every campaign; you find them in Add, in the catalog.")}</p> : (
                <>
                    <ul class="package-list">
                        {avatars.map((avatar) => {
                            const at = `avatar:${avatar.id}`;
                            const entry = avatarEntryOf(avatar, catalog);
                            return (
                                <AvatarRow
                                    key={avatar.id}
                                    avatar={avatar}
                                    newer={newerVersion(entry)}
                                    needs={needs(entry?.newer)}
                                    shown={avatar.id === shown}
                                    fresh={work.fresh.includes(at)}
                                    state={state(at)}
                                    onUpdate={() => work.update(at, avatar.id, avatar.name, entry)}
                                    onUninstall={() => onAsk({ kind: "uninstall", what: "avatar", name: avatar.name, target: at, at })}
                                />
                            );
                        })}
                    </ul>
                    <ChosenInSettings words={t("You choose one in Settings, under Avatar.")} />
                </>
            )}
        </KindCard>
    );
}

export function Languages({ view, catalog, work, state, needs, onAsk }: KindProps)
{
    const languages = view.languages ?? [];
    return (
        <KindCard id="languages" icon="language" title={t("Languages")} work={work}>
            {languages.length === 0 ? <p class="package-note">{t("None. The dashboard has its own languages; a language package takes the place of one with a translation made by hand.")}</p> : (
                <ul class="package-list">
                    {languages.map((language) => {
                        const at = `language:${language.code}`;
                        const name = languageTitle(language);
                        const entry = languageEntryOf(language, catalog);
                        return (
                            <LanguageRow
                                key={language.package}
                                language={language}
                                newer={newerVersion(entry)}
                                needs={needs(entry?.newer)}
                                fresh={work.fresh.includes(at)}
                                state={state(at)}
                                onUpdate={() => work.update(at, language.package, name, entry)}
                                onUninstall={() => onAsk({ kind: "uninstall", what: "language", name, target: language.unpacked === true ? at : language.package, at })}
                            />
                        );
                    })}
                </ul>
            )}
        </KindCard>
    );
}

/** A kind's card: its heading, which takes the focus (`cardOf`), its rows or why there are none, and what came of a work on the kind; `last` closes it. */
function KindCard({ id, icon, title, note, work, last, children }: {
    id: string;
    icon: Parameters<typeof iconPath>[0];
    title: string;
    note?: string | undefined;
    work: Work;
    last?: ComponentChildren;
    children: ComponentChildren;
})
{
    return (
        <section class="card" aria-labelledby={`packages-${id}`}>
            <CardHead icon={iconPath(icon)} title={<h3 id={`packages-${id}`} tabIndex={-1}>{title}</h3>} {...(note === undefined ? {} : { note })} />
            <div class="card-body package-body">
                {children}
                <CardSaid said={work.said} at={id} />
                {last}
            </div>
        </section>
    );
}

/** To the top of the page's own tab in Settings, where the game's style is: its card is far down. */
function ChosenInSettings({ words }: { words: string; })
{
    return (
        <p class="package-note">
            <a class="md-link" href={sectionAddress("settings", "page")}>{words}</a>
        </p>
    );
}

function countNote(rows: unknown[]): string | undefined
{
    return rows.length === 0 ? undefined : String(rows.length);
}
