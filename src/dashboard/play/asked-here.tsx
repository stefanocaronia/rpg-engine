// The master's question where it is asked over the page: in a package's card, as the dice of a rest, or in the banner.
import type { Game } from "../game/game.ts";
import { playerNamed } from "../game/shown.ts";
import { focusAfterCard } from "../packages/answering.ts";
import { AskCard } from "../packages/ask-card.tsx";
import { inCard } from "../packages/card.ts";
import { AskedDice } from "./asked-dice.tsx";
import { AskedBanner } from "./asked.tsx";
import type { Question } from "./question.ts";
import { CardsWay } from "./ways.tsx";

/** The question over the page, or nothing: none waits here, or a package's question waits for its card, which comes a moment after it (D-507). */
export function AskedHere({ game, question }: { game: Game; question: Question; })
{
    const { shown, cast, card } = game;
    const { asked, pack } = shown;

    if (pack !== undefined) {
        const who = cast.several ? playerNamed(shown.party, pack.asked?.who) : undefined;
        return (
            <AskCard
                key={pack.key}
                card={pack}
                name={who?.name ?? cast.turnName}
                widget={game.packages.widgets.find((widget) => widget.id === pack.widget)}
                ownWords={!question.wordsInChat}
                onAnswer={(index) => void card.press(index)}
                onWords={card.say}
                onClose={card.close}
            />
        );
    }

    if (asked === undefined || inCard(asked)) {
        return null;
    }

    // The dice of a rest asked with no card of a package: a button for each counter of dice, and the one that ends it (ASK-14).
    if (asked.spend !== undefined) {
        return (
            <AskedDice
                key={asked.id}
                asked={asked}
                spend={asked.spend}
                flying={game.holding}
                onSpend={(field) => card.spend(asked.id, { spend: field })}
                onDone={async (focused) => {
                    const taken = await card.spend(asked.id, 0);

                    if (taken && focused) {
                        focusAfterCard();
                    }

                    return taken;
                }}
            />
        );
    }

    // The cards of a deck are touched on its page (ASK-19): from another section, the way there.
    if (asked.pick !== undefined) {
        return game.address.section === "decks" ? null : <CardsWay asked={asked} pick={asked.pick} />;
    }

    return question.at === "page"
        ? (
            <AskedBanner
                asked={asked}
                yourTurn={cast.turnOf !== undefined && (cast.asker === undefined || cast.asker.name === cast.turnOf.name)}
                who={cast.asker}
                turnName={cast.turnName}
                map={shown.place?.map}
                place={shown.place?.name}
                answered={game.answering === asked.id}
                ownWords={!question.wordsInChat}
                onAnswered={() => void game.read()}
            />
        )
        : null;
}
