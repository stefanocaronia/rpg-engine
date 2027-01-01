// The page's own messages, not the master's (D-298): over the page, under its top, each in its kind's colour and with its icon: a problem, the game away, a
// word to know. The master's questions keep the robot.
import type { ShownImport } from "../data.ts";
import type { Shown } from "../game/shown.ts";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { languageName } from "../settings/languages.ts";
import { pageLocale, pageTranslation, t } from "../text.ts";

/**
 * A message of the page: a problem, the game away from the page, or a word to know; one that stays while it changes, as an import's, has its own key, and a
 * count beside it with a bar under it, which a screen reader reads where it is without hearing it at every step.
 */
export interface Notice
{
    kind: "problem" | "away" | "info";
    text: string;
    key?: string;
    count?: { done: number; of: number; };
    /** Where to do something about it, as a link after its words. */
    link?: { href: string; text: string; };
    /** Hides it, with what its cross says. */
    hide?: { label: string; onHide(): void; };
}

export function Notices({ notices }: { notices: Notice[]; })
{
    return notices.length === 0 ? null : (
        <div class="notices">
            {notices.map((notice) => {
                // The role on the words alone, always the same node: a count beside them is read where it is, never heard at each step.
                return (
                    <p key={notice.key ?? notice.text} class={`notice ${notice.kind}`}>
                        <Icon name={notice.kind === "info" ? "info" : "alert"} />
                        <span class="notice-words">
                            <span role={notice.kind === "problem" ? "alert" : "status"}>{notice.text}</span>
                            {notice.link !== undefined && <a class="notice-link" href={notice.link.href}>{notice.link.text}</a>}
                        </span>
                        {notice.count !== undefined && (
                            <>
                                <span class="count" dir="ltr">{`${notice.count.done}/${notice.count.of}`}</span>
                                <span class="bar" aria-hidden="true" style={{ "--done": `${Math.round((100 * notice.count.done) / Math.max(notice.count.of, 1))}%` }} />
                            </>
                        )}
                        {notice.hide !== undefined && (
                            <button type="button" class="icon-button notice-hide tip-left" aria-label={notice.hide.label} data-tip={notice.hide.label} onClick={notice.hide.onHide}>
                                <Icon name="close" />
                            </button>
                        )}
                    </p>
                );
            })}
        </div>
    );
}

/** What the page says over everything: what went wrong, the game away and the way to have it back, and that no character is there yet, out of the setup. */
export function pageNotices(shown: Shown, live: boolean, reopen: string | undefined, inSetup: boolean): Notice[]
{
    const author = shown.writing === true;
    const time = shown.readAt?.toLocaleTimeString(pageLocale(), { hour: "2-digit", minute: "2-digit" });
    return [
        ...(shown.problem === undefined ? [] : [{ kind: "problem" as const, text: shown.problem }]),
        ...(live || time === undefined ? [] : [{
            kind: "away" as const,
            key: "away",
            text: author
                ? t("Not connected: the adventure as of {time}. It comes back when RPG Engine answers again.", { time })
                : t("Not connected: the sheet as of {time}. It comes back when the game does.", { time }),
            // A table that ended does not come back by itself: the launcher opens the campaign again.
            ...(reopen === undefined ? {} : { link: { href: reopen, text: author ? t("Reopen the adventure") : t("Reopen the campaign") } }),
        }]),
        ...(shown.noCharacter === true && !inSetup ? [{ kind: "info" as const, text: t("There is no player character yet: the sheet comes when the master writes one.") }] : []),
    ];
}

/** What the page says of an import under way (D-491 (11)): what it is doing, and how far; nothing without one. */
export function importNotices(importing: ShownImport | undefined): Notice[]
{
    if (importing === undefined) {
        return [];
    }

    const words = { title: importing.title };
    const texts: Record<ShownImport["step"], string> = {
        opening: t("Importing “{title}”: opening the document", words),
        pictures: t("Importing “{title}”: reading its pages from their pictures", words),
        reading: t("Importing “{title}”: reading its parts", words),
        chat: t("Importing “{title}” in the chat", words),
        choosing: writing() ? t("“{title}” is read: the co-author asks you where to start", words) : t("“{title}” is read: the master asks you where to start", words),
        writing: t("Importing “{title}”: writing the world", words),
        waiting: writing() ? t("The import of “{title}” is paused: the co-author takes it up again", words) : t("The import of “{title}” is paused: the master takes it up again", words),
        stopped: writing() ? t("The import of “{title}” stopped: the co-author can try it again", words) : t("The import of “{title}” stopped: the master can try it again", words),
    };
    const count = importing.done !== undefined && importing.of !== undefined && importing.of > 0 ? { count: { done: importing.done, of: importing.of } } : {};
    return [{ kind: importing.step === "stopped" ? "problem" : "info", text: texts[importing.step], key: "import", ...count }];
}

/**
 * What the page has to say of the game: the campaign's files that do not read, which the master fixes; the page being translated, or out of reach (D-406); the
 * game system's pages being translated (D-539).
 */
export function gameNotices(problems: number | undefined, textsTranslating?: string): Notice[]
{
    const translation = pageTranslation();
    const language = translation === undefined ? "" : languageName(translation.language, pageLocale()) ?? translation.language;
    const textsLanguage = textsTranslating === undefined ? "" : languageName(textsTranslating, pageLocale()) ?? textsTranslating;
    return [
        ...(problems === undefined || problems === 0
            ? []
            : [{
                kind: "problem" as const,
                text: writing()
                    ? problems === 1 ? t("The adventure has a problem in its files: the co-author sees it and fixes it.") : t("The adventure has {count} problems in its files: the co-author sees them and fixes them.", { count: problems })
                    : problems === 1
                    ? t("The campaign has a problem in its files: the master sees it and fixes it.")
                    : t("The campaign has {count} problems in its files: the master sees them and fixes them.", { count: problems }),
            }]),
        ...(translation?.state === "translating" ? [{ kind: "info" as const, text: t("This computer is translating the page into {language}: until then it stays in English.", { language }) }] : []),
        ...(translation?.state === "unable" ? [{ kind: "info" as const, text: t("The page stays in English: your AI app would translate it into {language} on this computer, but none can now.", { language }) }] : []),
        ...(textsTranslating !== undefined
            ? [{ kind: "info" as const, text: t("With your account, your AI app is translating the game's rules into {language}: until then they stay in English.", { language: textsLanguage }) }]
            : []),
    ];
}
