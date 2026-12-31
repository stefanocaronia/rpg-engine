// The table's chat with the master as the page reads it (D-582): what its place shows, what it offers and says, what is told as it changes, and
// when its list follows what comes. No drawing here: the page's parts draw what these say.
import type { ChatAsked, ChatChoice, ChatMessage, ChatSaid, MasterShown, ShownRoll } from "../data.ts";
import { writing } from "../kind.ts";
import { rollText, shownNotation } from "../parts/labels.ts";
import { failureText, tableLineText } from "../parts/refusals.ts";
import { numberText, percentText, t } from "../text.ts";
import { modelOf } from "./choice.ts";

/** What the chat's place shows: where a chat is opened, a chat opened by hand in its place, the open chat, or one whose program ended. */
export type ChatView = "start" | "elsewhere" | "open" | "ended";

/**
 * Where the chat stands: its own section, from the page's top; beside the setup's questions, in sight as they scroll; under them, far down the page; or in
 * its panel beside the page, which gives it its room.
 */
export type ChatPlace = "section" | "beside" | "under" | "dock";

/** How far from its end, in pixels, a list still counts as showing it: a line or so. */
const endSlack = 32;

/** What the chat's place shows now. A chat that ended leaves its place to start another, unless one opened by hand plays meanwhile. */
export function chatView(shown: MasterShown): ChatView
{
    if (shown.chat !== undefined && shown.chat.state !== "ended") {
        return "open";
    }

    if (shown.elsewhere) {
        return "elsewhere";
    }

    return shown.chat === undefined ? "start" : "ended";
}

// How far a message's own length counts in the mark of what was heard: under a million characters, as the table keeps far fewer.
const mostLength = 1_000_000;

/**
 * How far what the master or the table said has come, as one number that only grows: the last message that is not the player's own, by its number, and
 * within it by how long it is, as the master's message grows while they answer; their work, which stays closed, is nothing said; 0 with none.
 */
export function lastHeard(shown: MasterShown | undefined): number
{
    const last = shown?.messages.findLast((message) => message.from !== "player" && (message.from !== "master" || message.work !== true));
    return last === undefined ? 0 : last.id * mostLength + Math.min(last.text.length, mostLength - 1);
}

/**
 * Whether the master said something the player has not seen: more than they had said when the player last saw the chat. The messages there when the
 * page is opened count as seen, and so does everything when their numbers start again, as with a table started anew.
 */
export function unseenWords(seen: number | undefined, heard: number, inChat: boolean): { seen: number; unseen: boolean; }
{
    return seen === undefined || inChat || heard < seen ? { seen: heard, unseen: false } : { seen, unseen: heard > seen };
}

/**
 * What the open chat offers the player in place of writing: to pick up a story cut as the game was closed, to take up one the master remembers, or to
 * begin a new one.
 */
export type ChatOffer = "pick-up" | "take-up" | "begin";

/**
 * What the chat offers now: only while it is open and still, never in a turn nor once it ended. To pick up, where the chat taken up was cut short; to
 * take up, where the master remembers a story the page cannot show, the player saying nothing yet; to begin, where nothing was said at all. With the
 * story on the page the player just writes: nothing.
 */
export function chatOffer(shown: Pick<MasterShown, "chat" | "messages">): ChatOffer | undefined
{
    const chat = shown.chat;

    if (chat?.state !== "idle") {
        return undefined;
    }

    if (chat.cutShort === true) {
        return "pick-up";
    }

    if (shown.messages.length > 0) {
        return undefined;
    }

    return chat.takenUp === true ? "take-up" : "begin";
}

/**
 * A roll the player may see, in one line of the chat: for whom and what it is, as "Ettore · Athletics", an oracle's as the oracle when the master named it
 * not; its result, the total unless its faces say something else, as an extension's words or a toss's coins (`toss`, in words); an oracle's answer, in the
 * page's words; and the whole of it, for a tooltip and a screen reader.
 */
export function rollLine(roll: Pick<ShownRoll, "check" | "total" | "says" | "text" | "notation" | "oracle">, name: string, toss?: string): { what: string; result: string; detail: string; answer?: string; }
{
    const what = [name, roll.check ?? (roll.oracle === undefined ? "" : t("Oracle"))].filter((part) => part !== "").join(" · ");
    const result = toss ?? roll.says ?? String(roll.total);

    if (roll.oracle === undefined || toss !== undefined) {
        return { what, result, detail: toss ?? rollText(roll.text) };
    }

    // The engine's text of an oracle is in English: the page says it in its own words.
    const answer = oracleAnswer(roll.oracle);
    return { what, result, detail: [`${shownNotation(roll.notation)} = ${numberText(roll.total)}`, percentText(roll.oracle.chance), answer].join(", "), answer };
}

/** An oracle's answer in the page's words: yes or no, and more or worse when a double made it extreme. */
function oracleAnswer(oracle: NonNullable<ShownRoll["oracle"]>): string
{
    if (oracle.extreme === true) {
        return oracle.yes ? t("Yes, and more") : t("No, and worse");
    }

    return oracle.yes ? t("Yes") : t("No");
}

/** The master's question that waits in the chat: one at a time, the last asked. */
export function waitingQuestion(messages: ChatMessage[]): ChatAsked | undefined
{
    const last = messages.findLast((message) => message.from === "asked");
    return last?.from === "asked" && last.state === "waiting" ? last : undefined;
}

/** Where the page shows the question that waits: over the page as a bar or a card, in the chat with its buttons, or as a notice that leads to the chat. */
export type QuestionPlace = "page" | "chat" | "notice";

/**
 * Where the question that waits is answered, in one place alone. On the page, as ever, with no chat of the table's that keeps it (`kept`), as when a chat
 * opened by hand asks, and when the question has a place of its own (`own`): the dice of a rest, a package's card, a square of the map. Else in the chat
 * when it is in sight; when it is in its tab and another section shows, a notice leads there; and on the page where nothing leads to the chat.
 */
export function questionPlace(question: { own: boolean; kept: boolean; }, chat: "shown" | "tab" | "away"): QuestionPlace
{
    if (question.own || !question.kept || chat === "away") {
        return "page";
    }

    return chat === "shown" ? "chat" : "notice";
}

/**
 * The answer a question of the chat shows once it has one: none when the player's own words are the answer and stand right after it, as their message says
 * them already.
 */
export function answerShown(messages: ChatMessage[], index: number): string | undefined
{
    const asked = messages[index];
    const next = messages[index + 1];

    if (asked?.from !== "asked" || asked.state !== "answered" || asked.answer === undefined) {
        return undefined;
    }

    return next?.from === "player" && next.text.trim() === asked.answer.trim() ? undefined : asked.answer;
}

/** Whose words a message is, for whoever cannot see where it stands. */
export function speaker(from: ChatSaid["from"]): string
{
    return from === "player" ? t("You") : from === "master" ? (writing() ? t("The co-author") : t("The master")) : t("The table");
}

/**
 * A word of the table's as the page says it, by its code: a line about the master's model, a turn that ended without a word or that failed, with why; one
 * with no code, or whose code the page does not know, as the table wrote it. `app`, the name of the chat's app, which the page's words name.
 */
export function tableWords(message: ChatSaid, app: string | undefined): string
{
    const model = message.model;

    if (message.code === "model" && model !== undefined) {
        return writing() ? coAuthorModelWords(model, message.effort, message.dropped === true) : masterModelWords(model, message.effort, message.dropped === true);
    }

    if (message.code === "model-kept" && model !== undefined && message.asked !== undefined && app !== undefined) {
        const values = { name: app, asked: message.asked, model };
        return writing() ? t("{name} did not take {asked}: the co-author goes on with {model}.", values) : t("{name} did not take {asked}: the master goes on with {model}.", values);
    }

    return tableLineText(message.code, message.values, app) ?? message.text;
}

/** That the master plays with another model from now on, with the level of thinking it took or kept, or that the app chooses its own. */
function masterModelWords(model: string, effort: string | undefined, dropped: boolean): string
{
    if (dropped) {
        return effort === undefined
            ? t("From now on the master plays with {model}, which does not take the level of thinking chosen: the app chooses its own.", { model })
            : t("From now on the master plays with {model}, which did not take the level of thinking chosen: it stays {effort}.", { model, effort });
    }

    return effort === undefined ? t("From now on the master plays with {model}.", { model }) : t("From now on the master plays with {model}, thinking {effort}.", { model, effort });
}

/** The same for the co-author of a campaign for writing (AUT-6). */
function coAuthorModelWords(model: string, effort: string | undefined, dropped: boolean): string
{
    if (dropped) {
        return effort === undefined
            ? t("From now on the co-author writes with {model}, which does not take the level of thinking chosen: the app chooses its own.", { model })
            : t("From now on the co-author writes with {model}, which did not take the level of thinking chosen: it stays {effort}.", { model, effort });
    }

    return effort === undefined ? t("From now on the co-author writes with {model}.", { model }) : t("From now on the co-author writes with {model}, thinking {effort}.", { model, effort });
}

/** Whether a word of the table's is no trouble, drawn quietly: what became of the master's model, or what the page asked of them, as a picture. */
export function aboutModel(message: ChatSaid): boolean
{
    return message.from === "table" && (message.code === "model" || message.code === "model-kept" || message.code === "picture-asked" || message.code === "picture-ready" || message.code === "lack-asked" || message.code === "check-asked");
}

/** The name of the app the chat plays in, open or ended; none before a chat. */
export function chatApp(shown: Pick<MasterShown, "hosts" | "chat">): string | undefined
{
    const host = shown.chat?.host;
    return host === undefined ? undefined : (shown.hosts.find((one) => one.id === host)?.name ?? host);
}

/**
 * The app, model and effort of a chat in one line, as its foot says them: the model by the name its app lists it with; with none in the list, by the
 * app's own name for the one it runs (`runs`), once it said it; else as it was chosen.
 */
export function choiceLine(shown: MasterShown, choice: ChatChoice & { runs?: string; }): string
{
    const host = shown.hosts.find((one) => one.id === choice.host);
    const model = (host === undefined ? undefined : modelOf(host, choice.model)?.name) ?? choice.runs ?? choice.model;
    return [host?.name ?? choice.host, model, ...(choice.effort === undefined ? [] : [choice.effort])].join(" · ");
}

/**
 * What a screen reader hears as the chat changes, once: that the master answers, then that they answered, or the table's word when the turn failed, or that
 * the chat ended; nothing while the master's words only grow.
 */
export function chatNews(before: MasterShown | undefined, now: MasterShown): string | undefined
{
    const was = before?.chat?.state;
    const state = now.chat?.state;

    if (state === "ended" && was !== "ended") {
        return endedWords(now);
    }

    if (state === "turn" && was !== "turn") {
        return writing() ? t("The co-author is answering…") : t("The master is answering…");
    }

    if (was === "turn" && state === "idle") {
        const seen = Math.max(0, ...(before?.messages ?? []).map((message) => message.id));
        const told = now.messages.findLast((message) => message.from === "table" && message.id > seen);

        if (told?.from === "table") {
            return tableWords(told, chatApp(now));
        }

        // A turn that ended without a word, as one that made a picture the page asked for, answered nothing.
        return !spokeLast(now.messages) ? undefined : writing() ? t("The co-author answered.") : t("The master answered.");
    }

    return undefined;
}

/** Whether text holds a word, a letter or a digit of any script: a master's message of punctuation alone, as a lone dash, says nothing. */
export function worded(text: string): boolean
{
    return /[\p{L}\p{N}]/u.test(text);
}

// Whether the master wrote words since the turn's start: the player's last words, or the page's last request.
function spokeLast(messages: ChatMessage[]): boolean
{
    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i]!;

        if (message.from === "player" || (message.from === "table" && (message.code === "picture-asked" || message.code === "lack-asked" || message.code === "check-asked"))) {
            return false;
        }

        if (message.from === "master" && message.work !== true && worded(message.text)) {
            return true;
        }
    }

    return false;
}

/**
 * That the chat ended, with why when the table says it: in the page's words by its code, else as the table wrote it; where the app's sign-in ran out, what
 * to do in the page's own words.
 */
export function endedWords(shown: Pick<MasterShown, "hosts" | "chat">): string
{
    const expired = expiredHost(shown);

    if (expired !== undefined) {
        return expiredWords(expired);
    }

    const chat = shown.chat;
    const why = failureText(chat?.code, chat?.values, chatApp(shown)) ?? chat?.why;
    return why === undefined || why.trim() === "" ? t("The chat ended.") : t("The chat ended: {why}", { why });
}

/**
 * The file of the table's log to name with a chat that ended, for who reports it: where the table keeps one and the chat ended by something that went wrong,
 * never as the app's sign-in ran out, which the player sets right from the page.
 */
export function endedLog(shown: Pick<MasterShown, "chat" | "log">): string | undefined
{
    return shown.chat?.state === "ended" && shown.chat.code !== "signin" ? shown.log : undefined;
}

/** That an app's sign-in ran out, and what to do. */
function expiredWords(name: string): string
{
    return t("Your access to {name} has expired: sign in again to continue.", { name });
}

/** The name of the app whose sign-in ended the chat; none for a chat that ended otherwise. */
export function expiredHost(shown: Pick<MasterShown, "hosts" | "chat">): string | undefined
{
    const chat = shown.chat;
    return chat?.code === "signin" ? shown.hosts.find((one) => one.id === chat.host)?.name ?? chat.host : undefined;
}

/**
 * Whether the master is in the first turn of a chat with nothing of theirs said yet, their work aside: the app is still starting and setting the scene,
 * which can take a couple of minutes, and the page says that it is normal.
 */
export function firstAnswerDue(shown: Pick<MasterShown, "chat" | "messages">): boolean
{
    return shown.chat?.state === "turn" && !shown.messages.some((message) => message.from === "master" && message.work !== true);
}

/** Whether a list scrolled so shows its end, within a line or so: then it follows what comes; farther up the player is reading, and it stays where it is. */
export function atEnd(list: { scrollTop: number; clientHeight: number; scrollHeight: number; }, slack = endSlack): boolean
{
    return list.scrollHeight - list.scrollTop - list.clientHeight <= slack;
}
