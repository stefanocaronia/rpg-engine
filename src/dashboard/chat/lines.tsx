// The lines between the messages and the player's words: what the master does, the turns of a fight held back, a new chat offered or asked, a first answer that
// takes long.
import { useEffect, useState } from "preact/hooks";
import type { MasterShown } from "../data.ts";
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { firstAnswerDue, waitingQuestion } from "./chat.ts";
import { MasterDie } from "./die/die.tsx";
import { type Draft, useDraft } from "./draft.ts";
import { MemoryFigure } from "./memory.tsx";
import type { HeldTurns } from "./sending.ts";
import { drawsNow, type HeldLine, heldLine, turnDoing, type TurnMotion, turnMotion, turnWords } from "./turn.ts";

/**
 * What the master does in their turn, with their die, which moves by it; waiting for the player it hops, and rests while they write. `drawing`, a picture asked
 * from the page is being drawn: in the turn that answers it, whatever the master's tool, and after it until it comes, a line of its own. `away`, another line
 * stands in its place.
 */
export function TurnLine({ shown, drawing, away, draft }: { shown: MasterShown; drawing: { answering: boolean; } | undefined; away: boolean; draft: Draft; })
{
    const waiting = waitingQuestion(shown.messages) !== undefined;
    const waits = turnDoing(shown.chat, waiting) === "asks";
    const draws = drawsNow(shown.chat, waiting, drawing);
    // Each line stands its time before the next.
    const turn = useHeldLine(
        draws
            ? (writing() ? t("The co-author is drawing…") : t("The master is drawing…"))
            : shown.chat?.renewing === true
            ? (writing() ? t("The co-author is preparing the new chat…") : t("The master is preparing the new chat…"))
            : turnWords(shown.chat, waiting),
    );
    return away || turn === undefined ? null : (
        <p class={waits ? "chat-turn waits" : "chat-turn"}>
            <TurnDie motion={draws ? "draw" : (turnMotion(shown.chat, waiting) ?? "think")} waits={waits} draft={draft} />
            <span class="chat-turn-words">{turn}</span>
        </p>
    );
}

/** The turns of a fight the chat holds back: why the player's words wait, in place of what the master does, and what lets the turns through (T-402). */
export function HeldTurnsLine({ held }: { held: HeldTurns; })
{
    return (
        <div class="chat-turn chat-held">
            <Icon name="combat" />
            <span class="chat-turn-words">{t("The others' turns…")}</span>
            <span class="chat-held-buttons">
                {held.byHand && <button type="button" class="button gold chat-next" onClick={held.next}>{t("Next")}</button>}
                <button type="button" class="button quiet chat-all" onClick={held.all}>{t("Show all")}</button>
            </span>
        </div>
    );
}

/** The master's memory almost full, at a turn's end: what lets the story go on in a new chat, in place of what the master does (D-618). */
export function RenewLine({ share, sending, onRenew }: { share: number; sending: boolean; onRenew(): void; })
{
    return (
        <div class="chat-turn chat-renew">
            <MemoryFigure share={share} />
            <span class="chat-turn-words">
                {writing()
                    ? t("The chat is nearly at its limit: the work goes on in a new chat, and the co-author starts again from the adventure.")
                    : t("The chat is nearly at its limit: the story goes on in a new chat, and the master starts again from the campaign.")}
            </span>
            <span class="chat-held-buttons">
                <button type="button" class="button gold chat-renew-button" aria-disabled={sending} onClick={() => !sending && onRenew()}>{t("New chat")}</button>
            </span>
        </div>
    );
}

/** /new asks first (T-421): the chat goes on in a new one, where the master starts again from the campaign, once they wrote down what is open. */
export function AskNewLine({ sending, onNew, onCancel }: { sending: boolean; onNew(): void; onCancel(): void; })
{
    return (
        <div class="chat-turn chat-renew">
            <span class="chat-turn-words">
                {writing()
                    ? t("Start a new chat? The co-author first writes into the adventure what is open, then starts again from it.")
                    : t("Start a new chat? The master first writes into the campaign what is open, then starts again from it.")}
            </span>
            <span class="chat-held-buttons">
                <button type="button" class="button" onClick={onCancel}>{t("Cancel")}</button>
                <button type="button" class="button gold chat-renew-button" aria-disabled={sending} onClick={() => !sending && onNew()}>{t("New chat")}</button>
            </span>
        </div>
    );
}

// How long the master's first answer takes before the page says that a long one is normal.
const firstAnswerWait = 8000;

/** The line of what the master does that the chat shows: the one wanted, once the one shown has stood its time (heldLine). */
function useHeldLine(wanted: string | undefined): string | undefined
{
    const [line, setLine] = useState<HeldLine>();
    const next = heldLine(line, wanted, performance.now());

    useEffect(() => {
        if (next.line !== line) {
            setLine(next.line);
        }

        // Shown before its time is up: looked at once more when it is, for the last line wanted then.
        if (next.again === undefined) {
            return undefined;
        }

        const timer = setTimeout(() => setLine((now) => heldLine(now, wanted, performance.now()).line), next.again);
        return () => clearTimeout(timer);
    }, [wanted, line]);

    return next.line?.words;
}

/**
 * While the master's first answer of a chat is due: after some seconds, a quiet line that says a long wait is normal, as the app starts and the master sets
 * the scene. No count, no bar: the turn's line says the master is at work.
 */
export function FirstAnswer({ shown }: { shown: MasterShown; })
{
    const due = firstAnswerDue(shown) && turnDoing(shown.chat, waitingQuestion(shown.messages) !== undefined) !== "asks";
    const [long, setLong] = useState(false);

    useEffect(() => {
        setLong(false);

        if (!due) {
            return;
        }

        const timer = setTimeout(() => setLong(true), firstAnswerWait);
        return () => clearTimeout(timer);
    }, [due]);

    return due && long
        ? <p class="chat-turn-note">{writing() ? t("The co-author is reading the adventure: the first answer can take a couple of minutes.") : t("The master is setting the scene: the first answer can take a couple of minutes.")}</p>
        : null;
}

/** The die of the master's turn: waiting for the player, quiet while they write. */
function TurnDie({ motion, waits, draft }: { motion: TurnMotion; waits: boolean; draft: Draft; })
{
    const written = useDraft(draft, (words) => words.trim() !== "");
    return <MasterDie motion={motion} quiet={waits && written} />;
}
