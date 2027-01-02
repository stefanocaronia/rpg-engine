// A turn of the master's: the player's words that begin it, what the host tells while it runs, and how it ends.
import { hosts } from "../../../core/hosts.ts";
import { type EndCode, type MasterEvent, webLine } from "../../../master/index.ts";
import { markedUnseen, turnEnded } from "../../flow/index.ts";
import { backAtEnd } from "./back.ts";
import { changeRefused, changeTaken, tookEfforts } from "./model.ts";
import { forgetLostSession, remember } from "./open.ts";
import { pictureAsked, turnPicturesBegin, turnPicturesEnd } from "./pictures.ts";
import { add, keep, mostText, save, tableLine, turnKey, turnsMark, withoutTurnsMarks, write } from "./record.ts";
import { renewed, reopen } from "./renew.ts";
import { firstGoesOn, saidBefore } from "./repeated.ts";
import { type ChatState, shownTurn } from "./state.ts";
import type { Line, OpenChat, TableChat, Words } from "./types.ts";
import { closeVoices, stopVoice } from "./voices/chats.ts";
import { isWork } from "./work.ts";

// What the page says of a turn the master ended without a word, alone or with the tool it was refused in it; and of a turn that failed with no word of why.
const silentTurn = "The master ended its turn without writing anything. Write to it again.";

const silentLine = (refused: string | undefined): Line => {
    const tool = refused?.slice(0, 60);
    return tool === undefined
        ? { text: silentTurn, mark: { code: "turn-silent" } }
        : { text: `${silentTurn} It tried to use ${tool}, which the master may not use here.`, mark: { code: "turn-silent-tool", values: { tool } } };
};

// A turn that failed: the driver's words, with the code and values it gave them; with no word of why, the table's own.
const failedLine = (failed: { why?: string; code?: EndCode; values?: Record<string, string>; }): Line => {
    if (failed.why === undefined) {
        return { text: "The master's turn failed.", mark: { code: "turn-failed" } };
    }

    return { text: failed.why, mark: failed.code === undefined ? {} : { code: failed.code, ...(failed.values === undefined ? {} : { values: failed.values }) } };
};

// What the log's file keeps of a mark the page cannot show: that there was one, never the mark, which is the master's words.
const unreadMark = "The master wrote a mark in the story which stands for nothing the page can show: it shows nothing there.";
// What the table writes to the master, once in a turn of the player's, where the host ended a turn without a word after a tool it was refused: the web its
// host reads stays open, as the table always gives it (D-589).
const goOnLine = (name: string, web: string | undefined): string => `The table refused ${name.slice(0, 60)}: you cannot use it here. Go on with the game's commands, and answer the player.${webLine(web)}`;

/** The player's words to the master, as `TableChat.say` says. */
export function say(state: ChatState, words: string, shown?: string, files?: string[], quiet = false, note?: Line, speaker?: string): "sent" | "busy" | "closed"
{
    const current = state.chat;

    if (current === undefined || current.state === "ended") {
        return "closed";
    }

    // Where more than one character plays, the master reads who speaks as the game's instructions say, "Ettore: …", never typed by the player (T-273).
    const text = speaker === undefined || quiet ? words : `${speaker}: ${words}`;
    const who = quiet ? undefined : speaker;
    // A question of the master's waits that takes the player's own words: these answer it, as on the page's bar; the master's turn goes on.
    const answer = state.waiting?.answer;

    if (answer !== undefined) {
        add(state, "player", shown ?? words, true, files, who);
        answer(text);
        state.options.changed();
        return "sent";
    }

    if (current.state === "turn") {
        return "busy";
    }

    // The player's words and the turn first: a host that fails the turn at once tells it while it is sent. They go in the campaign once said. Quiet words,
    // the page's own sentence as a click on Begin sends, are the master's alone: the turn begins after the last message, with none of the player's.
    // What quiet words ask, noted by the page, stands where the player's words would: a line of the table's, kept once the turn begins.
    const said = quiet ? (note === undefined ? undefined : keep(state, { id: ++state.lastId, from: "table", text: note.text.slice(0, mostText), ...note.mark }, false)) : add(state, "player", shown ?? words, false, files, who);
    const from = said?.id ?? state.lastId;
    Object.assign(current, { state: "turn", reply: undefined, block: undefined, spoke: undefined, refused: undefined, nudged: undefined, noted: quiet && note?.mark.code === "picture-asked" ? true : undefined });
    const sent = { ended: false };
    state.sending = sent;
    // Whatever the player asked, a picture the master makes in the turn is said in the chat when it comes (T-243); before, as a host may end the turn at once.
    turnPicturesBegin(state);
    // Quiet words reach the master marked, so that a copy of the chat made by its app shows them as the chat did: the table's line, never their text.
    // In a game that runs in real time, what time it is goes with the words, marked as the table's: the chat shows the player's alone.
    const clock = state.options.clock?.(state.answeredAt);
    const accepted = current.master.send(quiet ? markedUnseen(text, note?.mark) : clock === undefined ? text : `${text}\n\n[From the table, not the player: ${clock}]`);
    state.sending = undefined;

    if (!accepted) {
        // The words just added, the last message: never said.
        if (said !== undefined) {
            state.messages.pop();
        }

        Object.assign(current, { state: "idle", noted: undefined });
        turnPicturesEnd(state);
        return "busy";
    }

    // A picture asked from the page: the table says when it comes, or why not.
    if (note?.mark.code === "picture-asked" && note.mark.values?.page !== undefined) {
        pictureAsked(state, note.mark.values.page);
    }

    // A new turn: the chat is no longer one cut short, nor one just taken up; the rolls of the turns before are no longer the master's to tell.
    state.cutShort = false;
    state.turnFrom = from;
    state.owedRolls.clear();
    state.untoldTimes.clear();
    state.unstoried = 0;
    // A turn of the fight the master told before the player spoke, never passed, stays told: only a pass begins the next.
    Object.assign(state.fightTurn, { from: state.fightTurn.from ?? from, untold: 0, next: false, sight: undefined });
    current.said = true;
    write(state, [...(said === undefined ? [] : [said]), ...(sent.ended ? [turnEnded] : [])]);
    state.options.changed();
    return "sent";
}

/** Stops the master's turn. */
export function stop(state: ChatState): void
{
    if (state.chat?.state === "turn") {
        stopVoice(state);
        state.chat.master.interrupt();
    }
}

/** What the host tells of the chat `opened`, heard only while it is the open one. */
export function heard(state: ChatState, opened: OpenChat, event: MasterEvent): void
{
    const options = state.options;

    if (state.chat !== opened) {
        return;
    }

    if (event.type === "session") {
        // The host's session, once a chat: its app's copy of the chat is the same chat, which the Journal lists once (D-652).
        if (!opened.sessionTold) {
            write(state, [{ session: event.session }]);
        }

        opened.sessionTold = true;

        // Another session than the one taken up, as where the host could not take it up: the context remembered was that one's.
        if (event.session !== state.last?.session) {
            delete opened.used;
            delete state.last?.used;
        }

        remember(state, { session: event.session });
        const pending = opened.pending;

        // The model chosen stays the choice; the host's own name for it is shown apart, and for a change not taken yet only once it is.
        if (pending === undefined) {
            opened.runs = event.model;
        } else {
            pending.runs = event.model;
        }

        if (event.efforts !== undefined) {
            tookEfforts(state, opened, event.efforts);
        }
    } else if (event.type === "changeRefused") {
        changeRefused(state, opened, event);
    } else if (event.type === "changeTaken") {
        changeTaken(state, opened);
    } else if (event.type === "turnStart") {
        // The host goes on by itself, as OpenCode tells a subagent's answer: what the master writes now is a new message, as after every turn's end.
        Object.assign(opened, { state: "turn", tool: undefined, toolKind: undefined, toolAction: undefined, spoke: undefined, refused: undefined, byHost: true });
        turnPicturesBegin(state);
    } else if (event.type === "context") {
        opened.used = event.used;
    } else if (event.type === "window") {
        // The model's window, kept for the next chat of the same model: its memory never asks more than it (D-646).
        if (opened.window !== event.tokens) {
            opened.window = event.tokens;
            remember(state, { window: event.tokens });
        }
    } else if (event.type === "text") {
        // The last turn before a new chat writes into the campaign: the page reads none of it. Words the host knows a call comes after are work at once.
        if (opened.renewing !== true && event.work === true) {
            callBegins(state, opened);
            prose(state, opened, event.block, event.text);
            callBegins(state, opened);
        } else if (opened.renewing !== true) {
            prose(state, opened, event.block, event.text);
        }
    } else if (event.type === "tool") {
        const started = event.state === "started";

        if (started && opened.renewing !== true) {
            callBegins(state, opened, event.name);
        }

        Object.assign(opened, { tool: started ? event.name : undefined, toolKind: started ? event.kind : undefined, toolAction: started ? event.action : undefined });
    } else if (event.type === "permission") {
        if (!event.allowed) {
            options.log?.(`The master asked for ${event.name} (${event.kind}), which the table does not give it.`);
            opened.refused = event.name;
        }

        return;
    } else if (event.type === "turnEnd" && opened.renewing === true) {
        renewed(state, opened, event);
        return;
    } else if (event.type === "turnEnd") {
        turnEnd(state, opened, event);
        return;
    } else {
        replyDone(state, opened);
        turnPicturesEnd(state);
        const coded = event.code === undefined ? {} : { code: event.code, ...(event.values === undefined ? {} : { values: event.values }) };
        Object.assign(opened, { state: "ended", why: event.why, tool: undefined, toolKind: undefined, toolAction: undefined, ...coded });
        options.log?.(`The table's chat with ${hosts[opened.host].name} ended: ${event.why}`);

        // The player is no longer signed in: the page reads the hosts' accounts anew, to offer the sign-in.
        if (event.code === "signin") {
            state.access?.lookAgain(opened.host);
        }

        closeVoices(state);
        forgetLostSession(state, opened);
        options.left?.(opened.token);
        options.switched?.();

        // Its last turn ended with the host: the new chat opens all the same.
        if (opened.renewing === true) {
            renewed(state, opened, undefined);
            return;
        }
    }

    options.changed();
}

/** The master's message of this turn is complete: its marks resolved, it is kept in the campaign, and what they write after it starts a new one. */
export function replyDone(state: ChatState, opened: OpenChat): void
{
    const reply = opened.reply;

    // What the master already said in this turn, as the turn told in a call, they say once (T-518).
    if (reply !== undefined) {
        saidBefore(state, reply);
    }

    if (reply !== undefined && !worded(reply.text)) {
        // A message with no word, as a lone dash a model writes when told to say nothing: neither the page nor the campaign keeps it.
        const at = state.messages.indexOf(reply);

        if (at >= 0) {
            state.messages.splice(at, 1);
            firstGoesOn(state, reply);
        }
    } else if (reply !== undefined) {
        resolveMarks(state, reply);
        save(state, reply, opened.replyAt);
    }

    Object.assign(opened, { reply: undefined, block: undefined, storyAt: undefined });
}

/** What the engine tells comes between the master's words: their reply in course closes, and what they write after it starts a new message. */
export function between(state: ChatState): void
{
    if (state.chat !== undefined) {
        replyDone(state, state.chat);
    }
}

/** A roll the player may see, kept in the chat between the master's words, as `TableChat.rolled` says. */
export function rolled(state: ChatState, text: string, roll: Parameters<TableChat["rolled"]>[1]): void
{
    if (!shownTurn(state)) {
        return;
    }

    between(state);
    keep(state, { id: ++state.lastId, from: "roll", text: text.slice(0, mostText), roll });
    state.options.changed();
}

// The turn of the player's words ended.
function turnEnd(state: ChatState, opened: OpenChat, event: Extract<MasterEvent, { type: "turnEnd"; }>): void
{
    state.answeredAt = state.now();
    const options = state.options;
    // A turn the host began by itself answers no words of the player's: it is never followed, nor said empty.
    const byHost = opened.byHost === true;

    if (!byHost && opened.back === undefined && goOn(state, opened, event)) {
        return;
    }

    replyDone(state, opened);
    Object.assign(opened, { state: "idle", tool: undefined, toolKind: undefined, toolAction: undefined });
    turnPicturesEnd(state);

    // The context at the turn's end is kept for the next table that takes the session up.
    if (opened.used !== undefined && opened.used !== state.last?.used) {
        remember(state, { used: opened.used });
    }

    if (event.reason === "failed") {
        tableLine(state, failedLine(event));
        options.log?.(`A turn of the master failed in ${hosts[opened.host].name}: ${event.why ?? "the host did not say why."}`);
    } else if (event.reason === "done" && (opened.spoke !== true || onlyWork(state)) && !byHost && !(opened.noted === true && opened.refused === undefined)) {
        // A turn that ends with nothing for the player to read, their work aside, as some hosts end one after a tool they were refused: the page says so. Not where the page
        // asked for what shows on it, as a picture, and the master did it without a word, as told.
        tableLine(state, silentLine(opened.refused));
    }

    Object.assign(opened, { spoke: undefined, noted: undefined, refused: undefined, nudged: undefined, byHost: undefined, changed: undefined, pending: undefined });
    options.answered?.();

    // The turn's end follows the player's words that began it, in the file too.
    if (state.sending === undefined) {
        write(state, [turnEnded]);
    } else {
        state.sending.ended = true;
    }

    // The game went back in this turn, or elsewhere meanwhile: the chat gives way to a new one, which begins from the save (T-512). Never while the player's
    // words are being sent, as a turn that fails at once: the next turn's end sees to it.
    const back = state.sending === undefined ? backAtEnd(state, opened) : undefined;

    if (back !== undefined) {
        reopen(state, opened, back);
        return;
    }

    options.changed();
    options.idle();
}

// What the marks of a complete message stand for, kept in it; a mark that stands for nothing is logged, and the page shows nothing there.
function resolveMarks(state: ChatState, reply: Words): void
{
    try {
        // The first message of a fight's turn after it passed, as the hand-back to the player, opens with the line of whose turn begins (SCN-12).
        const lined = reply.fightTurn === true ? `${turnsMark}\n\n${withoutTurnsMarks(reply.text)}` : reply.text;
        const resolved = state.options.marks?.(lined);
        // The line of whose turn it is the table writes itself (SCN-12): one the master writes draws nothing, nor is logged.
        const marks = { ...resolved?.marks };

        if (reply.fightTurn === true && marks.turns !== undefined) {
            reply.text = lined;
            state.fightTurn.lined = turnKey(marks.turns);
        } else {
            delete marks.turns;
        }

        if (Object.keys(marks).length > 0) {
            reply.marks = marks;
        }

        for (const mark of (resolved?.unresolved ?? []).filter((one) => one !== "[turns]")) {
            // The mark is the master's own words: the terminal reads it, the log's file only that there was one.
            state.options.log?.(`The master wrote ${mark} in the story, which stands for nothing the page can show: it shows nothing there.`, unreadMark);
        }
    } catch (error) {
        state.options.log?.(`The table could not read the marks of a message of its chat: ${error instanceof Error ? error.message : String(error)}`);
    }
}

// A turn the host ended without a word after a tool the table refused, as Antigravity ends one by itself: once in the player's turn, the table writes
// to the master to go on, and the player's turn goes on with the master's next; their page shows nothing of it.
function goOn(state: ChatState, opened: OpenChat, end: Extract<MasterEvent, { type: "turnEnd"; }>): boolean
{
    if (end.reason !== "done" || opened.spoke === true || opened.refused === undefined || opened.nudged === true) {
        return false;
    }

    opened.nudged = true;
    Object.assign(opened, { tool: undefined, toolKind: undefined, toolAction: undefined });
    const sent = opened.master.send(goOnLine(opened.refused, state.driverOf(opened.host)?.web));

    if (sent) {
        state.options.changed();
    }

    return sent;
}

// A piece of the master's prose joins their message of this turn; a new block of text, a new paragraph.
function prose(state: ChatState, opened: OpenChat, block: number, text: string): void
{
    // A picture asked from the page is no turn of the story: the table says when it is ready or why not, and what the master writes all the same, as a
    // story going on, is neither shown nor kept.
    if (opened.noted === true) {
        return;
    }

    // Only words count as the master's: punctuation alone is no answer.
    opened.spoke = opened.spoke === true || worded(text);

    if (opened.reply === undefined) {
        opened.reply = add(state, "master", text, false);
        opened.replyAt = state.now();
        opened.storyAt = 0;
    } else {
        const joined = opened.block === block ? text : `\n\n${text}`;
        opened.reply.text = `${opened.reply.text}${joined}`.slice(0, mostText);
    }

    opened.block = block;
}

/**
 * A call of the master's begins, `tool` where named: the words of their message in course since the last call are their work, unless they are story (T-511).
 * Where the whole message is, it becomes their work, and gives back the first place of a fight's turn it held; else those words leave it, a message apart.
 */
function callBegins(state: ChatState, opened: OpenChat, tool?: string): void
{
    const reply = opened.reply;
    const at = opened.storyAt ?? 0;

    if (reply === undefined || !isWork(reply.text.slice(at), tool, () => state.options.writing?.() === true)) {
        opened.storyAt = reply?.text.length;
        return;
    }

    const words = reply.text.slice(at).trim();

    if (reply.text.slice(0, at).trim() === "") {
        reply.text = words;
        reply.work = true;
        notFirstOfTurn(state, reply);
        replyDone(state, opened);
        return;
    }

    reply.text = reply.text.slice(0, at).trimEnd();
    replyDone(state, opened);
    keep(state, { id: ++state.lastId, from: "master", text: words, work: true });
}

// Work never opens a fight's turn: the place goes back to the story the master tells next, with the player's view kept for it.
function notFirstOfTurn(state: ChatState, message: Words): void
{
    if (message.fightTurn === true) {
        Object.assign(state.fightTurn, { next: true, sight: message.sight });
        delete message.fightTurn;
        delete message.sight;
    }
}

// Whether all the master wrote since the player's last words is their work, which the page keeps closed.
function onlyWork(state: ChatState): boolean
{
    const said = state.messages.filter((message): message is Words => message.id > (state.turnFrom ?? 0) && message.from === "master");
    return said.length > 0 && said.every((message) => message.work === true);
}

// Whether text holds a word: a letter or a digit of any script.
function worded(text: string): boolean
{
    return /[\p{L}\p{N}]/u.test(text);
}
