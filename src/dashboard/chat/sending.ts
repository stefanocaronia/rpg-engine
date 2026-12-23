// The table's chat with the master as the page holds it (D-582): read again whenever the server says something changed, and what the player asks of it,
// each answered with the chat as it is after; an answer that comes after a newer one is left out.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { attachFile, changeMaster, type HostWish, type MasterWish, readMaster, type SayNote } from "../api.ts";
import type { ChatChoice, MasterNow, MasterShown, TurnSight } from "../data.ts";
import { writing } from "../kind.ts";
import { fightTurnsPref, useChoice } from "../shell/prefs.ts";
import { t } from "../text.ts";
import { attachable, attachableFolder, type Attached, type AttachedFile, type FolderFile, mostAttached } from "./attach.ts";
import { hostState } from "./chat.ts";
import { allTurns, asksHeld, heldTurns, letThrough, pacedWait, rollsIn, sightOf, turnInSight } from "./fight-turns.ts";
import type { PickedSpeaker } from "./speakers.ts";

/** The chat as the page shows it, and what the page does with it; its functions never change what they do, for a read() that lives as long as the page. */
export interface MasterChat
{
    /** Whether a table keeps a chat: undefined until the page has read it once. */
    table: boolean | undefined;
    /** The chat, where a table keeps one: its messages but the turns of a fight held back (T-402). */
    shown: MasterShown | undefined;
    /** The turns of a fight the chat holds back, and what lets them through: none while nothing is held. */
    held: HeldTurns | undefined;
    /** The player's view the rest of the page shows in place of what it reads while the chat holds turns of a fight, or the master goes on to one (T-408). */
    sight: TurnSight | undefined;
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
    /** Attaches folders whole, as one each among the files attached, while an adventure is written; in a game, refuses them. */
    attachFolders(folders: { name: string; files: FolderFile[]; }[]): void;
    detach(id: number): void;
    read(): Promise<void>;
    /** Lets go of what went wrong, as when the chat has moved on. */
    forget(): void;
    /** Each true when the table took it. */
    open(choice: ChatChoice, fresh: boolean): Promise<boolean>;
    /**
     * The player's words, with the files attached: each sent to the campaign's inbox first, then the words that name them. `quiet`, the page's own sentence,
     * as Begin sends: to the master alone, never in the chat, and without the files; with it, `note`, what it asks, which the chat shows as the table's line.
     * `speaker`, the player character who speaks them, where more than one plays: the table names them to the master (T-273).
     */
    say(text: string, quiet?: boolean, note?: SayNote, speaker?: string): Promise<boolean>;
    /** Who the player picked to speak in the chat, where more than one character plays, kept while the chat changes place in the page (T-273). */
    picked: PickedSpeaker | undefined;
    pick(picked: PickedSpeaker): void;
    stop(): Promise<boolean>;
    close(): Promise<boolean>;
    /** A new chat in the same app, as the master's memory is almost full (D-618): the master closes this one with a last turn first. */
    renew(): Promise<boolean>;
    /** Another model, or another level of thinking, for the open chat, between two turns. */
    switchModel(model: string, effort: string | undefined): Promise<boolean>;
    /** What the player asks of an app: to install it, to sign in to it, to look at the apps again. */
    wish(wish: HostWish): Promise<boolean>;
}

/** The turns of a fight the chat holds back (T-402), and what lets them through. */
export interface HeldTurns
{
    /** Whether the player lets each through with Next; else they come by themselves, one after the other. */
    byHand: boolean;
    /** Whether the master's question that waits is among them: the page asks it only once its turn shows. */
    asks: boolean;
    /** The rolls held, by id (T-406). */
    rolls: string[];
    next(): void;
    all(): void;
}

/** Whether the master can be asked something now: not while the chat is closed, nor while they answer. */
export function chatStanding(master: MasterChat): "closed" | "busy" | "free"
{
    const chat = master.shown?.chat;
    return chat === undefined || chat.state === "ended" ? "closed" : chat.state === "turn" || master.sending ? "busy" : "free";
}

export function useMasterChat(): MasterChat
{
    const [now, setNow] = useState<MasterNow>();
    const [problem, setProblem] = useState<string>();
    const [sending, setSending] = useState(false);
    const [draft, setDraft] = useState("");
    const [picked, setPicked] = useState<PickedSpeaker>();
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

    const turns = useFightTurns(now?.table === true ? now : undefined);

    return {
        table: now?.table,
        shown: turns.shown,
        held: turns.held,
        sight: turns.sight,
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
        attachFolders: (folders) => {
            setProblem(undefined);

            // A folder of material is for writing an adventure; in a game it would only fill the master's memory.
            if (!writing()) {
                setProblem(t("{name} cannot be attached: attach a picture or a document, such as a PDF.", { name: folders.map((folder) => folder.name).join(", ") }));
                return;
            }

            const ready = folders.map((folder) => attachableFolder(folder.name, folder.files, ++nextFile.current));
            const taken = ready.filter((one) => typeof one !== "string");
            const room = Math.max(0, mostAttached - files.current.length);
            keepFiles([...files.current, ...taken.slice(0, room)]);
            setProblem(ready.find((one) => typeof one === "string") ?? (taken.length > room ? t("At most {count} files go with one message.", { count: String(mostAttached) }) : undefined));
        },
        detach: (id) => {
            setProblem(undefined);
            thumbOf(files.current.find((one) => one.id === id))?.close();
            keepFiles(files.current.filter((one) => one.id !== id));
        },
        picked,
        pick: setPicked,
        say: async (text, quiet = false, note, speaker) => {
            const going = files.current;
            const who = speaker === undefined ? {} : { speaker };

            if (quiet) {
                return ask({ say: text, quiet: true, ...(note === undefined ? {} : { note }) });
            }

            if (going.length === 0) {
                return ask({ say: text, ...who });
            }

            setProblem(undefined);
            setSending(true);
            const names: string[] = [];

            // One after the other, as a book takes time: the first refused stops them, nothing said, the files kept to send again.
            for (const one of going) {
                const sent = one.kind === "folder" ? await sendFolder(one.name, one.files) : await attachFile(one.file, one.name);

                if ("error" in sent) {
                    setSending(false);
                    setProblem(sent.error);
                    return false;
                }

                names.push(sent.file);
            }

            const done = await ask({ say: text, files: names, ...who });

            if (done) {
                going.forEach((one) => thumbOf(one)?.close());
                keepFiles(files.current.filter((one) => !going.includes(one)));
            }

            return done;
        },
        stop: () => ask({ stop: true }),
        close: () => ask({ close: true }),
        renew: () => ask({ renew: true }),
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
 * The chat as the player sees it, the turns of a fight that come live held as they chose (T-402): all at once, the next once the one in sight has stood its
 * reading time, or at each Next. The same chat as read while nothing is held.
 */
function useFightTurns(read: MasterShown | undefined): { shown: MasterShown | undefined; held: HeldTurns | undefined; sight: TurnSight | undefined; }
{
    const [pace] = useChoice(fightTurnsPref);
    // The last turn let through, by its first message: undefined until the chat is first read, which lets it all through.
    const [kept, setKept] = useState<number>();
    const messages = read?.messages;
    const through = messages === undefined ? kept : pace === "all" ? allTurns(messages) : letThrough(messages, kept);
    const view = useMemo(() => (messages === undefined || through === undefined ? undefined : heldTurns(messages, through)), [messages, through]);
    const first = view?.held[0]?.id;
    // The turn in sight, by its first message, and since when: the pace counts its reading from there. Kept as the chat is drawn, before the timer reads it.
    const sight = useRef<{ from: number | undefined; since: number; }>({ from: undefined, since: 0 });
    const inSight = view === undefined ? undefined : turnInSight(view.shown)[0]?.id;

    if (inSight !== sight.current.from) {
        sight.current = { from: inSight, since: performance.now() };
    }

    useEffect(() => {
        if (through !== kept) {
            setKept(through);
        }
    }, [through]);

    // At its pace, the next turn comes once the one in sight has stood its time.
    useEffect(() => {
        if (pace !== "paced" || first === undefined || messages === undefined || through === undefined) {
            return undefined;
        }

        const timer = setTimeout(() => setKept(first), pacedWait(messages, through, sight.current.since, performance.now()) ?? 0);
        return () => clearTimeout(timer);
    }, [pace, first, inSight]);

    const shown = useMemo(() => (read === undefined || view === undefined || view.held.length === 0 ? read : { ...read, messages: view.shown }), [read, view]);
    const held = useMemo(() => {
        return first === undefined || messages === undefined || view === undefined ? undefined : {
            byHand: pace === "button",
            asks: asksHeld(view.held),
            rolls: rollsIn(view.held),
            next: () => setKept(first),
            all: () => setKept(allTurns(messages)),
        };
    }, [view, pace]);
    return { shown, held, sight: sightOf(read, view?.held ?? [], pace === "all") };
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

/** A picture's small copy, where what is attached has one. */
function thumbOf(attached: Attached | undefined): ImageBitmap | undefined
{
    return attached?.kind === "folder" ? undefined : attached?.thumb;
}

/**
 * A folder's files sent to the inbox one after the other, each made ready as a file attached alone, under its path in the folder: its name in the inbox, as
 * inbox/Gemma, from the first file kept; the first refused stops them.
 */
async function sendFolder(name: string, files: FolderFile[]): Promise<{ file: string; } | { error: string; }>
{
    let kept: string | undefined;

    for (const [index, one] of files.entries()) {
        const ready: AttachedFile | string = await attachable(one.file, index);

        if (typeof ready === "string") {
            return { error: ready };
        }

        const within = one.path.includes("/") ? one.path.slice(0, one.path.lastIndexOf("/") + 1) : "";
        const sent = await attachFile(ready.file, `${name}/${within}${ready.name}`);
        ready.thumb?.close();

        if ("error" in sent) {
            return sent;
        }

        kept ??= sent.file.split("/").slice(0, 2).join("/");
    }

    return kept === undefined ? { error: t("{name} holds no picture or document to attach.", { name }) } : { file: kept };
}
