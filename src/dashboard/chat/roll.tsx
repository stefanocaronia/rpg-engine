// A roll the player may see, in one line of the chat (D-582): who rolled, small, the player's character by their portrait, the master by the robot; the
// die; for whom and what; and the result in a pill, the total in evidence. The dice one by one are in its tooltip and for a screen reader: the roll's
// card is the Rolls section's alone. Success or failure only when the roll had a target (ASK-16): its mark after the result, its signs after the check when the
// player may see the number; else no colour of either, the engine does not know it. An oracle's answer after its number, in the page's words.
import type { Member, ShownRoll } from "../data.ts";
import { tossWords } from "../parts/faces.tsx";
import { OutcomeMark, outcomeWords, seenTarget, targetSigns, targetWords } from "../parts/target.tsx";
import { rollWho } from "../play/rolls.tsx";
import { Token } from "../sheet/party.tsx";
import { SmallRobot } from "../shell/master.tsx";
import { capitalized, t } from "../text.ts";
import { rollLine } from "./chat.ts";
import { FirstDie } from "./drawn-marks.tsx";

export function ChatRollLine({ roll, party, several }: { roll: ShownRoll; party: Member[]; several: boolean; })
{
    const who = rollWho(roll, party, several);
    const player = roll.by === "player";
    const line = rollLine(roll, who.name, roll.toss === undefined ? undefined : capitalized(tossWords(roll.toss)));
    const seen = seenTarget(roll.target);
    const reached = roll.target === undefined ? undefined : [outcomeWords(roll.target), seen === undefined ? undefined : targetWords(seen)].filter((part) => part !== undefined).join(", ");
    const detail = [line.detail, reached].filter((part) => part !== undefined).join(", ");
    return (
        <li class={player ? "chat-message from-roll by-player" : "chat-message from-roll by-master"} title={detail}>
            {/* The master's own token for every roll of theirs, whomever it is for: who rolled, not for whom. */}
            {!player || who.token === undefined || who.token === "die" ? <SmallRobot className="chat-roll-robot" /> : <Token member={who.token} />}
            {roll.toss === undefined && <FirstDie notation={roll.notation} />}
            <span class="chat-roll-what" dir="auto">
                <span class="visually-hidden">{`${player ? (several ? t("The players' roll:") : t("Your roll:")) : t("The master's roll:")} `}</span>
                {line.what}
                {seen !== undefined && <span class="chat-roll-target" dir="ltr">{targetSigns(seen)}</span>}
            </span>
            <b class="chat-roll-result">{line.result}</b>
            {roll.target !== undefined && <OutcomeMark target={roll.target} className="outcome chat-roll-outcome" />}
            {line.answer !== undefined && <span class="chat-roll-answer" aria-hidden="true">{line.answer}</span>}
            <span class="visually-hidden">{detail}</span>
        </li>
    );
}
