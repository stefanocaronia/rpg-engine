// The table's chat with the master as the page holds it (D-582): read again whenever the server says something changed, and what the player asks of it,
// each answered with the chat as it is after; an answer that comes after a newer one is left out.
import { useRef, useState } from "preact/hooks";
import { attachFile, changeMaster, type HostWish, type MasterWish, readMaster } from "../api.ts";
import type { ChatChoice, MasterNow, MasterShown } from "../data.ts";
import { t } from "../text.ts";
import { attachable, type Attached, mostAttached } from "./attach.ts";
import { hostState } from "./chat.ts";

/** The chat as the page shows it, and what the page does with it; its functions never change what they do, for a read() that lives as long as the page. */
export interface MasterChat
{
    /** Whether a table keeps a chat: undefined until the page has read it once. */
    table: boolean | undefined;
    /** The chat, where a table keeps one. */
    shown: MasterShown | undefined;
    /** What went wrong with the last thing the player asked here: in the page's words where the table gave its code, else in the table's. */
    problem: string | undefined;
    /** Something the player asked is on its way. */
    sending: boolean;
    /** The player's words as they write them, kept while the chat changes place in the page. */
    draft: string;
    setDraft(text: string): void;
    /** The files the player attached to their words, kept as the words are, and sent with them (D-589 (4)). */
    attached: Attached[];
    /** Attaches the files the player chose, dropped or pasted; one the page refuses, or past the most, is said as what went wrong. */
    attach(files: File[]): Promise<void>;
    detach(id: number): void;
    read(): Promise<void>;
    /** Lets go of what went wrong, as when the chat has moved on. */
    forget(): void;
    /** Each true when the table took it. */
    open(choice: ChatChoice, fresh: boolean): Promise<boolean>;
    /** The player's words, with the files attached: each sent to the campaign's inbox first, then the words that name them. */
    say(text: string): Promise<boolean>;
    stop(): Promise<boolean>;
    close(): Promise<boolean>;
    /** Another model, or another level of thinking, for the open chat, between two turns. */
    switchModel(model: string, effort: string | undefined): Promise<boolean>;
    /** What the player asks of an app: to install it, to sign in to it, to look at the apps again. */
    wish(wish: HostWish): Promise<boolean>;
}

export function useMasterChat(): MasterChat
{
    const [now, setNow] = useState<MasterNow>();
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    const [draft, setDraft] = useState("");
    const [attached, setAttached] = useState<Attached[]>([]);
    // The files as the last change left them, for what reads them between two drawings; and the id of the next one.
    const files = useRef<Attached[]>([]);
    const nextFile = useRef(0);

    const keepFiles = (next: Attached[]): void => {
        files.current = next;
        setAttached(next);
    };

    // The readings and the requests in the order they left: an answer older than the one shown says nothing new.
    const order = useRef({ asked: 0, shown: 0 });

    const take = (number: number, read: MasterNow | undefined): void => {
        if (read !== undefined && number > order.current.shown) {
            order.current.shown = number;
            // The same chat read again, as at every change of the campaign, draws nothing anew.
            setNow((before) => (JSON.stringify(before) === JSON.stringify(read) ? before : read));
        }
    };

    const ask = async (wish: MasterWish): Promise<boolean> => {
        const number = ++order.current.asked;
        setProblem(undefined);
        setSending(true);
        const answer = await changeMaster(wish);
        setSending(false);
        take(number, answer.shown);
        setProblem(answer.code === "signin" ? signInProblem(wish, answer.shown) : answer.error);
        return answer.error === undefined;
    };

    return {
        table: now?.table,
        shown: now?.table === true ? now : undefined,
        problem,
        sending,
        draft,
        setDraft,
        read: async () => {
            const number = ++order.current.asked;
            take(number, await readMaster().catch(() => undefined));
        },
        forget: () => setProblem(undefined),
        open: (choice, fresh) => ask({ open: { ...choice, fresh } }),
        attached,
        attach: async (chosen) => {
            setProblem(undefined);
            const ready = await Promise.all(chosen.map((file) => attachable(file, ++nextFile.current)));
            const taken = ready.filter((one) => typeof one !== "string");
            const room = Math.max(0, mostAttached - files.current.length);
            const refused = ready.find((one) => typeof one === "string");
            keepFiles([...files.current, ...taken.slice(0, room)]);
            setProblem(refused ?? (taken.length > room ? t("At most {count} files go with one message.", { count: String(mostAttached) }) : undefined));
        },
        detach: (id) => {
            setProblem(undefined);
            files.current.find((one) => one.id === id)?.thumb?.close();
            keepFiles(files.current.filter((one) => one.id !== id));
        },
        say: async (text) => {
            const going = files.current;

            if (going.length === 0) {
                return ask({ say: text });
            }

            setProblem(undefined);
            setSending(true);
            const names: string[] = [];

            // One after the other, as a book takes time: the first refused stops them, nothing said, the files kept to send again.
            for (const one of going) {
                const sent = await attachFile(one.file, one.name);

                if ("error" in sent) {
                    setSending(false);
                    setProblem(sent.error);
                    return false;
                }

                names.push(sent.file);
            }

            const done = await ask({ say: text, files: names });

            if (done) {
                going.forEach((one) => one.thumb?.close());
                keepFiles(files.current.filter((one) => !going.includes(one)));
            }

            return done;
        },
        stop: () => ask({ stop: true }),
        close: () => ask({ close: true }),
        switchModel: (model, effort) => ask({ model: { model, ...(effort === undefined ? {} : { effort }) } }),
        // Looking at the apps again is no request of the player's: what went wrong stays said, and nothing waits on it.
        wish: async (wish) => {
            if (!("hosts" in wish)) {
                return ask(wish);
            }

            const number = ++order.current.asked;
            const answer = await changeMaster(wish);
            take(number, answer.shown);
            return answer.error === undefined;
        },
    };
}

/**
 * A chat that did not open as the player is not signed in to its app: nothing over the words where the app to set up shows in the model's place, as it
 * says so itself; else that, in the page's words, never the table's.
 */
function signInProblem(wish: MasterWish, shown: MasterNow | undefined): string | undefined
{
    const id = "open" in wish ? wish.open.host : undefined;
    const host = shown?.table === true ? shown.hosts.find((one) => one.id === id) : undefined;
    const state = host === undefined ? undefined : hostState(host);
    return state === "signIn" || state === "signingIn" ? undefined : t("{name} asks you to sign in first.", { name: host?.name ?? id ?? "" });
}
