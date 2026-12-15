// How much of the open chat the master keeps in mind (D-618, T-277): a ring that fills towards the limit the table renews the chat at, named Memory, its
// numbers in its tooltip at a hover, the focus or a touch. Almost full at 80%, in the alert's colour and with the ring nearly closed, so that colour never
// speaks alone; then, at a turn's end, the line over the words offers a new chat. No ring where the table has no numbers, as before the first turn.
import type { MasterShown } from "../data.ts";
import { writing } from "../kind.ts";
import { pageLocale, t } from "../text.ts";
import { waitingQuestion } from "./chat.ts";

/** How full the memory is, from 0 to 1, where it is almost full. */
export const memoryAlmostFull = 0.8;

/** The master's memory as the page shows it: how full, in a whole percent, and whether almost full; none without numbers. */
export interface MemoryShown
{
    used: number;
    limit: number;
    share: number;
    full: boolean;
}

/** The memory of the open chat, as the table gives it: none where it gives none, or a limit that is no number of tokens. */
export function memoryOf(chat: MasterShown["chat"]): MemoryShown | undefined
{
    const memory = chat?.memory;

    if (memory === undefined || !(memory.limit > 0) || !(memory.used >= 0)) {
        return undefined;
    }

    const filled = Math.min(1, memory.used / memory.limit);
    return { used: memory.used, limit: memory.limit, share: Math.round(filled * 100), full: filled >= memoryAlmostFull };
}

/** Whether the line over the words offers a new chat: the memory almost full, the master's turn over, nothing asked of the player, no new chat on its way. */
export function renewDue(shown: MasterShown): boolean
{
    return memoryOf(shown.chat)?.full === true && shown.chat?.renewing !== true && shown.chat?.state === "idle" && waitingQuestion(shown.messages) === undefined;
}

/** A count of tokens, short: thousands as K, millions as M, as AI apps say them. */
export function tokensShort(count: number): string
{
    const number = (value: number, digits: number): string => new Intl.NumberFormat(pageLocale(), { numberingSystem: "latn", maximumFractionDigits: digits }).format(value);

    if (count >= 1_000_000) {
        return t("{count}M", { count: number(count / 1_000_000, 1) });
    }

    return count >= 1000 ? t("{count}K", { count: number(count / 1000, 0) }) : number(count, 0);
}

/** What the ring's tooltip says: how much of the chat the master has in front of them, of how much, and that past it they summarize it. */
export function memoryTip(memory: MemoryShown): string
{
    const values = { used: tokensShort(memory.used), limit: tokensShort(memory.limit), share: memory.share };

    if (writing()) {
        return memory.full
            ? t("The chat is nearly at its limit: {used} of {limit} tokens ({share}%); the co-author will summarize it soon.", values)
            : t("How much chat the co-author has in front of them: {used} of {limit} tokens ({share}%). Past that, they summarize it.", values);
    }

    return memory.full
        ? t("The chat is nearly at its limit: {used} of {limit} tokens ({share}%); the master will summarize it soon.", values)
        : t("How much chat the master has in front of them: {used} of {limit} tokens ({share}%). Past that, they summarize it.", values);
}

/**
 * The ring, the word Memory beside it: one stop of the keyboard, read as a meter, its numbers in its tooltip. `written`, as in the phone's sheet, where a
 * tooltip is no way to read: the numbers in words beside it, and no stop of its own.
 */
export function MemoryRing({ memory, written = false }: { memory: MemoryShown; written?: boolean; })
{
    const tip = memoryTip(memory);
    return (
        <span
            class={[memory.full ? "chat-memory full" : "chat-memory", written ? "written" : ""].join(" ").trim()}
            {...(written ? {} : { tabIndex: 0, "data-tip": tip })}
            role="meter"
            aria-label={writing() ? t("The co-author's memory") : t("The master's memory")}
            aria-valuemin={0}
            aria-valuemax={memory.limit}
            aria-valuenow={Math.min(memory.used, memory.limit)}
            aria-valuetext={memory.full ? t("{share}%, almost full", { share: memory.share }) : `${memory.share}%`}
        >
            <MemoryFigure share={memory.share} />
            <span class="chat-memory-word">{written ? tip : t("Memory")}</span>
        </span>
    );
}

/** The ring alone, filled clockwise from the top by the share: also the mark of the line that offers a new chat. */
export function MemoryFigure({ share }: { share: number; })
{
    const length = 2 * Math.PI * ringRadius;
    return (
        <svg class="memory-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="memory-track" cx="12" cy="12" r={ringRadius} />
            {share > 0 && <circle class="memory-fill" cx="12" cy="12" r={ringRadius} stroke-dasharray={`${(length * share) / 100} ${length}`} />}
        </svg>
    );
}

const ringRadius = 7;
