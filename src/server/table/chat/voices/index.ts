// The characters who speak for themselves at the table (D-681): what each heard is given to their own chat, and what they answer goes to the page as they
// write it, as words of the story, and to the master, who tells the rest.
import { undoneStretches } from "../../../../commands/shared/campaign/chats.ts";
import type { CharacterVoices, VoiceAnswer, VoiceAsked } from "../../../../core/context.ts";
import type { PageMessage } from "../../../dashboard/index.ts";
import { flowsSince, writeFlow } from "../../../flow/index.ts";
import { mostText, save } from "../record.ts";
import { firstGoesOn } from "../repeated.ts";
import { type ChatState, shownTurn } from "../state.ts";
import { askTold, beginMessage } from "../told.ts";
import { between } from "../turn.ts";
import type { Words } from "../types.ts";
import { chatOf, closeVoices, spoken, type VoiceChat } from "./chats.ts";
import { beginsWithin, type Dated, heardText, holds, isSaid, keyOf, lastWords, mostHeard, noOne, saidInEarnest, saidWhileThere } from "./heard.ts";
import { readPassage, shownSoFar, underLabel } from "./passage.ts";

// What is written to a character whose answer has no line of dashes between its two parts.
const writeParted = "No one heard that: without the line of three dashes, no one can tell what you keep from what you say. Write the same answer again, in its two parts.";

/** The characters' voices of a table's chat. */
export function characterVoices(state: ChatState): CharacterVoices
{
    return {
        ready: () => state.chat !== undefined && state.chat.state !== "ended" && state.chat.renewing !== true,
        answer: (asked, signal) => {
            const master = state.chat;
            return inTurn(state, () => alone(state, asked.name, async () => (signal?.aborted === true || state.chat !== master ? { failed: "the call was stopped" } : answer(state, asked, signal))));
        },
        writes: (asked, signal) => alone(state, asked.name, async () => (signal?.aborted === true ? undefined : writes(state, asked, signal))),
        spoke: (since) => spokeSince(state, since),
    };
}

function spokeSince(state: ChatState, since: number): { name: string; at: number; }[]
{
    const undone = undoneStretches(state.options.root);
    const last = new Map<string, number>();

    for (const { at, message } of flowsSince(state.options.root, since)) {
        if (message.from === "master" && message.voice?.page !== undefined && !undone.some((span) => at >= Date.parse(span.from) && at <= Date.parse(span.to))) {
            last.set(message.voice.page, at);
        }
    }

    if (state.voices.speaking !== undefined) {
        last.set(state.voices.speaking.name, state.now());
    }

    return [...last].map(([name, at]) => ({ name, at }));
}

/** One character at a time, in the order asked: each hears who spoke before. */
function inTurn<T>(state: ChatState, work: () => Promise<T>): Promise<T>
{
    const next = state.voices.last.then(work, work);
    state.voices.last = next.catch(() => undefined);
    return next;
}

/** One thing at a time asked of a character, their diary too, which no one else waits for. */
function alone<T>(state: ChatState, name: string, work: () => Promise<T>): Promise<T>
{
    const next = (state.voices.asked.get(name) ?? Promise.resolve()).then(work, work);
    state.voices.asked.set(name, next.catch(() => undefined));
    return next;
}

async function answer(state: ChatState, asked: VoiceAsked, signal?: AbortSignal): Promise<VoiceAnswer>
{
    const showing = shownTurn(state) && state.chat?.state === "turn";

    // What the master wrote before the call the player has read already: it is said, and the character hears it.
    if (showing) {
        between(state);
    }

    const notSaid = missed(state, asked);

    if (notSaid.length > 0) {
        return { notSaid };
    }

    const unsure = missedByOthers(state, asked);

    if (unsure.length > 0) {
        return { unsure };
    }

    const earnest = inEarnest(state, asked);

    if (earnest.length > 0) {
        return { earnest };
    }

    const before = saidAsTheyCame(state, asked);

    if (before !== undefined) {
        return { before };
    }

    if (asked.told !== undefined) {
        askTold(state, asked.told);
    }

    markMissed(state, asked);
    const ready = chatOf(state, asked.name, asked.role);

    if ("failed" in ready) {
        return ready;
    }

    const { chat, fresh } = ready;
    const words = momentWords(state, chat, asked, fresh);
    let message: Words | undefined;
    // The line of the fight's turn these words open, where they do.
    let above = "";

    const show = (text: string): void => {
        if (!showing || text === "" || `${above}${text}` === message?.text) {
            return;
        }

        if (message === undefined) {
            message = beginMessage(state, text);
            message.voice = { page: asked.name, ...(asked.shown === undefined ? {} : { shown: asked.shown }) };
            above = message.text.slice(0, message.text.length - text.length);

            // The player has read something of this turn, were these its only words.
            if (state.chat !== undefined) {
                state.chat.spoke = true;
            }
        } else {
            message.text = `${above}${text}`.slice(0, mostText);
        }

        state.options.changed();
    };

    state.voices.speaking = { name: asked.name, ...(asked.shown === undefined ? {} : { shown: asked.shown }), chat };
    state.options.changed();
    const began = state.now();
    let first: number | undefined;
    const ask = (what: string): ReturnType<typeof spoken> =>
        spoken(state, chat, what, (text) => {
            show(shownSoFar(text, asked.name));
            first ??= message === undefined ? undefined : state.now();
        }, signal);
    let said = await ask(words);

    // Nothing of it was shown, and nothing says where what they keep ends: asked once more.
    if ("text" in said && said.stopped !== true && "unparted" in readPassage(said.text, asked.name)) {
        said = await ask(writeParted);
    }

    delete state.voices.speaking;

    if ("failed" in said) {
        state.options.log?.(`A character could not speak for themselves: ${said.failed}`);
        drop(state, message);
        return said;
    }

    const read = readPassage(said.text, asked.name);

    if ("unparted" in read && said.stopped !== true) {
        state.options.log?.("A character could not speak for themselves: what they keep was not parted from what they say.");
        return { failed: "what they keep was not parted from what they say" };
    }

    if ("aside" in read) {
        drop(state, message);
        forNoOne(state);
        // Their chat heard them: it closes, and the next opens without.
        closeVoices(state, [asked.name]);
        state.options.changed();
        return read;
    }

    const keeps = "unparted" in read ? undefined : read.keeps;
    // Stopped in the middle, what came before the passage may look like one: only what may be shown while it comes.
    const passage = said.stopped === true || "unparted" in read ? shownSoFar(said.text, asked.name) : read.passage;
    show(passage);
    const seconds = (to: number): string => String(Math.round((to - began) / 1000));
    state.options.log?.(`A character spoke for themselves${fresh ? ", in a chat just opened" : ""}: shown after ${seconds(first ?? state.now())} s, whole after ${seconds(state.now())} s${keeps === undefined ? ", with nothing kept" : ""}.`);

    if (message !== undefined) {
        message.voice = { ...message.voice, ...(keeps === undefined ? {} : { keeps }) };
        save(state, message, first);
    }

    state.options.changed();
    return passage === "" && keeps === undefined && said.stopped !== true ? { failed: "they wrote nothing" } : { passage, ...(keeps === undefined ? {} : { keeps }), shown: message !== undefined };
}

/** What a character writes for themselves: asked as any moment, shown to no one. */
async function writes(state: ChatState, asked: Omit<VoiceAsked, "told">, signal?: AbortSignal): Promise<string | undefined>
{
    const ready = chatOf(state, asked.name, asked.role);

    if ("failed" in ready) {
        return undefined;
    }

    state.voices.writing++;
    const said = await spoken(state, ready.chat, momentWords(state, ready.chat, asked, ready.fresh), undefined, signal).finally(() => state.voices.writing--);
    const written = "failed" in said || said.stopped === true ? "" : underLabel(said.text);
    return written === "" ? undefined : written;
}

/** What is written to a character: what they heard since they last did, what they know now and did not, and the moment. */
function momentWords(state: ChatState, chat: VoiceChat, asked: Omit<VoiceAsked, "told">, fresh: boolean): string
{
    const said = messagesOf(state, asked).filter((one) => !chat.heard.has(keyOf(one)));
    said.forEach((one) => chat.heard.add(keyOf(one)));
    const heard = latest(said.map((one) => heardText(underNameNow(one.message, asked), asked.name, asked.caller, fresh)).filter((text) => text !== ""));
    const before = new Set(chat.knows?.split("\n"));
    const learned = fresh ? [] : asked.knows.split("\n").filter((line) => line.trim() !== "" && !before.has(line));
    chat.knows = asked.knows;
    return [
        heard === "" ? "" : `${fresh ? "The scene so far, as you lived it:" : "Since you last spoke:"}\n\n${heard}`,
        learned.length === 0 ? "" : `What you know now, and did not before:\n${learned.join("\n")}`,
        `Now${asked.moment === undefined || asked.moment.trim() === "" ? ", it is for you to answer." : `: ${asked.moment.trim()}`}`,
    ].filter((part) => part !== "").join("\n\n---\n\n");
}

/** A message kept when the character's page had another name, now among its aliases: their words and what they did not hear are still theirs. */
function underNameNow(message: PageMessage, { name, aliases = [] }: Pick<VoiceAsked, "name" | "aliases">): PageMessage
{
    if (aliases.length === 0 || !isSaid(message)) {
        return message;
    }

    const missed = [name, ...aliases].flatMap((one) => message.unheard?.[one] ?? []);
    return {
        ...message,
        ...(message.voice?.page !== undefined && aliases.includes(message.voice.page) ? { voice: { ...message.voice, page: name } } : {}),
        ...(missed.length === 0 ? {} : { unheard: { ...message.unheard, [name]: missed } }),
    };
}

/** The last of what was heard, whole messages, as much as a chat that opens takes. */
function latest(texts: string[]): string
{
    let size = 0;
    const from = texts.findLastIndex((text) => (size += text.length) > mostHeard);
    return texts.slice(from + 1).join("\n\n");
}

/** The messages said while they were there; with those for the master alone, `all`, which no character hears. */
function messagesOf(state: ChatState, asked: Pick<VoiceAsked, "there">, all = false): Dated[]
{
    const undone = undoneStretches(state.options.root).map((span) => ({ from: Date.parse(span.from), to: Date.parse(span.to) }));
    return asked.there.length === 0 ? [] : saidWhileThere(flowsSince(state.options.root, Math.min(...asked.there.map((span) => span.from)) - beginsWithin), asked.there, undone, all);
}

/** The passages given as not heard that nothing said holds: the master quotes them wrong, and the character would hear them. One said before they came in is none. */
function missed(state: ChatState, asked: VoiceAsked): string[]
{
    const texts = [...messagesOf(state, asked, true).map((one) => one.message.text), ...state.messages.map((message) => message.text ?? ""), asked.told ?? ""];
    return (asked.unheard ?? []).filter((passage) => !texts.some((text) => holds(text, passage)));
}

/** What others did not hear and this character is about to, with no word of it from the master; each asked of once. */
function missedByOthers(state: ChatState, asked: VoiceAsked): { passage: string; by: string; }[]
{
    const heard = state.voices.open.get(asked.name)?.heard;
    return messagesOf(state, asked).filter((one) => heard?.has(keyOf(one)) !== true).flatMap(({ message }) => {
        const all = "unheard" in message ? message.unheard ?? {} : {};
        const own = [asked.name, ...(asked.aliases ?? []), noOne];
        const told = [...(asked.unheard ?? []), ...own.flatMap((name) => all[name] ?? [])];
        return Object.entries(all).filter(([by]) => !own.includes(by)).flatMap(([by, passages]) => passages.map((passage) => ({ passage, by }))).filter(({ passage }) => {
            const key = `${asked.name}\n${passage}`;
            const known = state.voices.unsure.has(key) || told.some((one) => holds(one, passage) || holds(passage, one));
            state.voices.unsure.add(key);
            return !known;
        });
    });
}

/** What was said out of the story with no mark of it, which this character is about to hear, where the master says nothing of it; each asked of once. */
function inEarnest(state: ChatState, asked: VoiceAsked): string[]
{
    const heard = state.voices.open.get(asked.name)?.heard;
    return saidInEarnest(messagesOf(state, asked).filter((one) => heard?.has(keyOf(one)) !== true)).filter((passage) => {
        const key = `${asked.name}\n${passage}`;
        const known = state.voices.unsure.has(key) || (asked.unheard ?? []).some((one) => holds(one, passage) || holds(passage, one));
        state.voices.unsure.add(key);
        return !known;
    });
}

/** The player's words just before this character came in, or said in the scene before the one they are in, which they did not hear, where the master says nothing of them; asked of once. */
function saidAsTheyCame(state: ChatState, asked: VoiceAsked): string | undefined
{
    const came = asked.there.at(-1);

    if (came?.began === undefined || state.voices.unsure.has(`${asked.name}\n${String(came.from)}`)) {
        return undefined;
    }

    state.voices.unsure.add(`${asked.name}\n${String(came.from)}`);
    const last = lastWords(flowsSince(state.options.root, came.from - beginsWithin).filter((one) => isSaid(one.message)), came.from);
    const text = last === undefined || (came.began === "scene" && last.at > (came.after ?? 0)) || state.voices.open.get(asked.name)?.heard.has(keyOf(last)) === true
        ? ""
        : heardText(last.message, asked.name, () => "", false).replace(/^: /, "");
    const given = [asked.moment, asked.told, ...(asked.unheard ?? [])].join("\n");
    const pieces = text.split(/[\n.!?…«»“”"]+/).filter((piece) => (piece.match(/[\p{L}\p{N}]+/gu) ?? []).length > 2);
    return text === "" || pieces.some((piece) => holds(given, piece)) ? undefined : text;
}

/** Keeps with each message what of it the character did not hear, for this chat of theirs and any after. */
function markMissed(state: ChatState, asked: VoiceAsked): void
{
    for (const { flow, message } of (asked.unheard ?? []).length === 0 ? [] : messagesOf(state, asked)) {
        const passages = (asked.unheard ?? []).filter((passage) => holds(message.text, passage));
        const kept = flow === state.flow ? state.messages.find((one) => one.id === message.id) ?? message : message;

        if (passages.length === 0 || !("unheard" in kept || kept.from === "player" || kept.from === "master")) {
            continue;
        }

        const words = kept as Words;
        words.unheard = { ...words.unheard, [asked.name]: [...new Set([...(words.unheard?.[asked.name] ?? []), ...passages])] };

        if (flow === state.flow) {
            save(state, words);
        } else {
            writeFlow(state.options.root, flow, [words], state.now());
        }
    }
}

/** The player's last words were not for a character: none hears them, now nor in any chat that opens after. */
function forNoOne(state: ChatState): void
{
    const last = state.messages.findLast((message): message is Words => message.from === "player");

    if (last !== undefined) {
        last.unheard = { ...last.unheard, [noOne]: [last.text] };
        save(state, last);
    }
}

function drop(state: ChatState, message: Words | undefined): void
{
    const at = message === undefined ? -1 : state.messages.indexOf(message);

    if (message !== undefined && at >= 0) {
        state.messages.splice(at, 1);
        // The line of the fight's turn it opened goes to the words that tell it instead.
        firstGoesOn(state, message);
        Object.assign(state.fightTurn, message.marks?.turns === undefined ? {} : { lined: undefined });
        state.options.changed();
    }
}
