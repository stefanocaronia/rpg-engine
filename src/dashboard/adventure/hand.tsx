// The author's own hand on the adventure's document (D-642): a page's text and name written in its card, over the text the engine has, never the co-author's
// words lost; then the way to have the co-author check it, until it is asked. Only text and names: fields, and pages still to make, stay the co-author's.
import { createContext } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { type HandText, readHandText, renameByHand, writeHandText } from "../api.ts";
import { Icon } from "../parts/icons.tsx";
import { Markdown } from "../parts/markdown.tsx";
import { foldedText, t } from "../text.ts";
import { type AskCoauthor, checkPrompt } from "./gaps.ts";

// Where the page keeps, while its tab lives, the pages written by hand that the co-author has not checked yet.
const writtenKey = "rpg-engine.hand-written";

/** The author's hand on the document: the page being edited, if any, and the pages written by hand that wait for the co-author's check. */
export interface Hand
{
    /** The page being edited, by its name, with what the editor adds at its end to start. */
    editing?: { name: string; start?: string | undefined; } | undefined;
    edit(name: string, start?: string): void;
    /** The editor closed: the focus goes back to the page `name` leads to, as it is called now. */
    close(name: string): void;
    /** The page whose card takes the focus back, once it shows. */
    returning?: string | undefined;
    returned(): void;
    written(name: string): boolean;
    /** The page `from` was written by hand, and is called `name` now. */
    wrote(name: string, from: string): void;
    /** How the co-author is asked, where the page has the chat. */
    ask?: AskCoauthor | undefined;
    /** Sends the co-author the check of a page written by hand, which then no longer waits for it. */
    check(name: string): void;
}

/** The author's hand, for the cards of the document. */
export const HandContext = createContext<Hand | undefined>(undefined);

/** The hand the document's cards use; none outside it. */
export function useHandContext(): Hand | undefined
{
    return useContext(HandContext);
}

/** The author's hand on the document, the pages waiting for a check kept while the tab lives. */
export function useHand(ask: AskCoauthor | undefined): Hand
{
    const [editing, setEditing] = useState<Hand["editing"]>();
    const [returning, setReturning] = useState<string>();
    const [written, setWritten] = useState<string[]>(readWritten);

    const keep = (names: string[]): void => {
        setWritten(names);

        try {
            sessionStorage.setItem(writtenKey, JSON.stringify(names));
        } catch {
            // A tab that keeps nothing still shows the check until it reloads.
        }
    };

    const without = (names: string[], name: string): string[] => names.filter((one) => foldedText(one) !== foldedText(name));
    return {
        editing,
        edit: (name, start) => setEditing({ name, start }),
        close: (name) => {
            setEditing(undefined);
            setReturning(name);
        },
        returning,
        returned: () => setReturning(undefined),
        written: (name) => written.some((one) => foldedText(one) === foldedText(name)),
        wrote: (name, from) => keep([...without(without(written, from), name), name]),
        ask,
        check: (name) => {
            if (ask === undefined || ask.waits !== undefined) {
                return;
            }

            ask.send(checkPrompt(name), { code: "check-asked", page: name });
            keep(without(written, name));
        },
    };
}

/**
 * A page's text and name in its card, to write by hand: the text as the page holds it, its fields aside, read anew; saved over the text read, so that a
 * change of the co-author's meanwhile is shown, never lost, and a second save writes over it.
 */
export function HandEditor({ name, start }: { name: string; start?: string | undefined; })
{
    const hand = useHandContext();
    const [read, setRead] = useState<HandText>();
    const [called, setCalled] = useState(name);
    const [title, setTitle] = useState(name);
    const [text, setText] = useState("");
    const [problem, setProblem] = useState<string>();
    const [now, setNow] = useState<HandText>();
    const [saving, setSaving] = useState(false);
    const field = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        void readHandText(name).then((outcome) => {
            if ("error" in outcome) {
                setProblem(outcome.error);
                return;
            }

            setRead(outcome.done);
            setText(started(outcome.done.body, start));
        });
    }, [name]);

    // The text read, the cursor at its end, where a line of what lacks asks to write.
    useEffect(() => {
        const box = field.current;

        if (read !== undefined && box !== null) {
            box.focus();
            box.setSelectionRange(box.value.length, box.value.length);
        }
    }, [read]);

    const changed = read !== undefined && (text !== read.body || title.trim() !== called);
    const close = (as: string): void => hand?.close(as);

    const save = async (): Promise<void> => {
        if (read === undefined || saving) {
            return;
        }

        const to = title.trim();

        if (to === "") {
            setProblem(t("Give the page a name."));
            return;
        }

        setSaving(true);
        setProblem(undefined);
        let base = read;

        // The name first, so that the text is written on the page as it is called; a rename done stays done if the text is then refused.
        if (to !== called) {
            const renamed = await renameByHand(called, to);

            if ("error" in renamed) {
                setSaving(false);
                setProblem(renamed.error);
                return;
            }

            base = renamed.done;
            setCalled(base.name);
            setRead({ ...base, body: read.body });
            hand?.wrote(base.name, called);
        }

        if (text === read.body) {
            setSaving(false);
            close(base.name);
            return;
        }

        const written = await writeHandText(base.name, text, base.version);
        setSaving(false);

        if ("error" in written) {
            setProblem(written.error);

            // Written on meanwhile: its text now is shown, and a second save writes over it.
            if (written.now !== undefined) {
                setNow(written.now);
                setRead(written.now);
            }

            return;
        }

        hand?.wrote(written.done.name, called);
        close(written.done.name);
    };

    const keys = (event: KeyboardEvent): void => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void save();
        } else if (event.key === "Escape" && !changed) {
            event.preventDefault();
            close(called);
        }
    };

    if (read === undefined) {
        return (
            <div class="adventure-edit">
                <p class={problem === undefined ? "browse-none" : "adventure-edit-problem"} role={problem === undefined ? undefined : "alert"}>{problem ?? t("Reading…")}</p>
                {problem !== undefined && <button type="button" class="button" onClick={() => close(name)}>{t("Close")}</button>}
            </div>
        );
    }

    return (
        <form
            class="adventure-edit"
            onKeyDown={keys}
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <label class="adventure-edit-field">
                <span class="adventure-label">{t("Name")}</span>
                <input class="adventure-edit-name" type="text" value={title} maxLength={200} dir="auto" onInput={(event) => setTitle(event.currentTarget.value)} />
            </label>
            <label class="adventure-edit-field">
                <span class="adventure-label">{t("Text")}</span>
                <textarea ref={field} class="adventure-edit-text" value={text} rows={12} dir="auto" onInput={(event) => setText(event.currentTarget.value)} />
            </label>
            <p class="adventure-edit-hint">{t("As the page is written: ## starts a section, > [!secret] a secret, [[Name]] links a page.")}</p>
            {problem !== undefined && <p class="adventure-edit-problem" role="alert">{problem}</p>}
            {now !== undefined && (
                <section class="adventure-edit-now" aria-label={t("Its text now")}>
                    <p class="eyebrow">{t("Its text now")}</p>
                    <Markdown text={now.body} />
                </section>
            )}
            <div class="adventure-edit-actions">
                <button type="submit" class="button gold" disabled={saving}>
                    <Icon name="check" />
                    {t("Save")}
                </button>
                <button type="button" class="button" onClick={() => close(called)}>{t("Cancel")}</button>
            </div>
        </form>
    );
}

/** The way to have the co-author check a page written by hand, under its card until it is asked; while the chat cannot take it, why. */
export function CheckLine({ name }: { name: string; })
{
    const hand = useHandContext();
    const ask = hand?.ask;

    if (hand === undefined || ask === undefined || !hand.written(name)) {
        return null;
    }

    return (
        <p class="adventure-check">
            <span>{t("You wrote it by hand.")}</span>
            <button type="button" class="button" aria-disabled={ask.waits !== undefined} data-tip={ask.waits} onClick={() => hand.check(name)}>
                <Icon name="chat" />
                {t("Have the co-author check it")}
            </button>
        </p>
    );
}

/** The text the editor starts from: the page's, with what a line of what lacks asks added at its end. */
function started(body: string, start: string | undefined): string
{
    if (start === undefined) {
        return body;
    }

    return body.trim() === "" ? start : `${body.replace(/\s+$/, "")}\n\n${start}`;
}

function readWritten(): string[]
{
    try {
        const kept = JSON.parse(sessionStorage.getItem(writtenKey) ?? "[]") as unknown;
        return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === "string") : [];
    } catch {
        return [];
    }
}
