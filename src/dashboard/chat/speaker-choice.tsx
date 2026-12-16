// Who speaks, beside the player's words, where more than one player character plays (T-273): each character's small token, then the player themself, out
// of the game, with the dashed bubble that sends words out of it. One stop of Tab; the arrows move among them and choose, as a radio group does.
import type { Member } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { Token } from "../sheet/party.tsx";
import { arrowStep, t } from "../text.ts";

export function SpeakerChoice({ speakers, speaking, offGame, onSpeaker, onOffGame, onMouseDown }: {
    speakers: readonly Member[];
    /** The character who speaks now, by name. */
    speaking: string | undefined;
    /** The player speaks themself, out of the game. */
    offGame: boolean;
    /** A character chosen; `byKey`, with the arrows, where the focus stays on the choice. */
    onSpeaker(name: string, byKey: boolean): void;
    onOffGame(byKey: boolean): void;
    /** What a touch on a phone does first, so that the keyboard stays. */
    onMouseDown(event: MouseEvent): void;
})
{
    // The player, last: a step of the arrows past them comes back to the first character.
    const count = speakers.length + 1;
    const at = offGame ? speakers.length : Math.max(0, speakers.findIndex((member) => member.name === speaking));

    const choose = (index: number, byKey: boolean): void => {
        const member = speakers[index];

        if (member === undefined) {
            onOffGame(byKey);
        } else {
            onSpeaker(member.name, byKey);
        }
    };

    const move = (event: KeyboardEvent): void => {
        const step = arrowStep(event.key);

        if (step === 0) {
            return;
        }

        event.preventDefault();
        const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
        const from = buttons.indexOf(event.target as HTMLElement);
        const next = ((from >= 0 ? from : at) + step + count) % count;
        choose(next, true);
        buttons[next]?.focus();
    };

    const player = t("You, out of the game");
    return (
        <span class="chat-speakers" role="radiogroup" aria-label={t("Who speaks")} onKeyDown={move}>
            {speakers.map((member, index) => (
                <button
                    key={member.name}
                    type="button"
                    role="radio"
                    class="icon-button chat-speaker"
                    aria-checked={index === at}
                    aria-label={member.name}
                    data-tip={member.name}
                    tabIndex={index === at ? 0 : -1}
                    onMouseDown={onMouseDown}
                    onClick={() => choose(index, false)}
                >
                    <Token member={member} />
                </button>
            ))}
            <button
                type="button"
                role="radio"
                class="icon-button chat-speaker chat-off-game"
                aria-checked={offGame}
                aria-label={player}
                data-tip={player}
                tabIndex={offGame ? 0 : -1}
                onMouseDown={onMouseDown}
                onClick={() => choose(speakers.length, false)}
            >
                <Icon name="offGame" />
            </button>
        </span>
    );
}
