// The notices that lead where the player is waited for, seen from another section: the page never goes there by itself.
import { sectionAddress } from "../address.ts";
import type { Asked, CardsAsked, ShownScene } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { turnWords } from "./turns.tsx";

/** The player's turn (D-315, D-444): to the Scene. */
export function TurnWay({ scene, name }: { scene: ShownScene | undefined; name: string | undefined; })
{
    return (
        <a class="turn-notice" href={sectionAddress("scene")}>
            <Icon name="combat" />
            <span>
                {turnWords(name)}
                {/* The round whole, never broken from its number. */}
                {scene?.round !== undefined && <span class="turn-notice-round">{` · ${t("Round {round}", { round: scene.round })}`}</span>}
            </span>
            <span class="turn-notice-go">{t("Go to the scene")}</span>
        </a>
    );
}

/** The cards the master asks for (ASK-19): to their deck's page. */
export function CardsWay({ asked, pick }: { asked: Asked; pick: CardsAsked; })
{
    return (
        <a class="turn-notice asked-notice" href={sectionAddress("decks", pick.id)}>
            <Icon name="decks" />
            <span>
                {t("The master asks you")}
                <span class="asked-notice-question" dir="auto">{` · ${asked.question}`}</span>
            </span>
            <span class="turn-notice-go">{t("Go to the cards")}</span>
        </a>
    );
}

/** The master's question, the chat in its tab (D-582): to the chat, never the bar. */
export function QuestionWay({ asked, author }: { asked: Asked; author: boolean; })
{
    return (
        <a class="turn-notice asked-notice" href={sectionAddress("chat")}>
            <Icon name="chat" />
            <span>
                {author ? t("The co-author asks you") : t("The master asks you")}
                <span class="asked-notice-question" dir="auto">{` · ${asked.question}`}</span>
            </span>
            <span class="turn-notice-go">{t("Go to the chat")}</span>
        </a>
    );
}
