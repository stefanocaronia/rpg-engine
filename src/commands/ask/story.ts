import type { Context, Player } from "../../core/context.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { refuseSeenNamed } from "../shared/scene/seen.ts";

/** What leads to the question, told (ASK-17), at the table's own chat only: refused when it names one known only by sight; nothing elsewhere or when empty. */
export function toldAtTable(root: string, context: Context, told: string | undefined): string | undefined
{
    if (told === undefined || told.trim() === "" || context.chat?.atTable !== true) {
        return undefined;
    }

    // Who the player knows only by sight is told so, never by name (D-657, T-533).
    refuseSeenNamed(campaignWorld(root, context), readOpenScene(root).scene, told);
    return told;
}

/**
 * The context the question is asked in, whose page shows `told` right before the first question it shows (ASK-17); `tell` shows it where none was shown,
 * as for physical dice. Nothing is shown when the call is refused first.
 */
export function tellingFirst(context: Context, told: string | undefined): { context: Context; tell: () => void; }
{
    const page = context.page;

    if (told === undefined || page === undefined) {
        return { context, tell: () => undefined };
    }

    let shown = false;

    const tell = (): void => {
        if (!shown) {
            shown = true;
            page.askTold?.(told);
        }
    };

    const square = page.chooseSquare?.bind(page);
    const cards = page.chooseCards?.bind(page);
    const dice = page.spendDice?.bind(page);
    const showing: Partial<Player> = {
        choose: (...given) => {
            tell();
            return page.choose(...given);
        },
        ...(square === undefined ? {} : {
            chooseSquare: (...given) => {
                tell();
                return square(...given);
            },
        }),
        ...(cards === undefined ? {} : {
            chooseCards: (...given) => {
                tell();
                return cards(...given);
            },
        }),
        ...(dice === undefined ? {} : {
            spendDice: (...given) => {
                tell();
                return dice(...given);
            },
        }),
    };
    // The page as it is, but for the ways it shows a question.
    return { context: { ...context, page: Object.assign(Object.create(page) as Player, showing) }, tell };
}

/** Refused where the page knows no story was told since the player's words, in messages or in told: the player would answer what they were never shown. */
export function refuseWithoutStory(context: Context, told: string | undefined): void
{
    if (context.page?.storyTold?.(told) === false) {
        throw new Error(
            "Not asked. Nothing the player has read since their words tells the story yet: give it in told, what their character sees and hears that leads to "
                + "this question, as a great game master tells it. The player reads told and nothing of your thinking. Call ask again with it.",
        );
    }
}

/** Refused while a roll of the player's waits for the master to tell it, where the page knows: a new question would leave it untold. */
export function refuseWhileUntold(context: Context, told: string | undefined): void
{
    const untold = context.page?.untold?.(told);

    if (untold === undefined) {
        return;
    }

    const what = untold.check === undefined ? "what their last roll decided" : `what ${untold.check} decided`;
    // Told without its mark, the player read it: only the mark is missing, never the story again (T-286).
    throw new Error(
        `Not asked. Nothing the player has read holds [roll ${untold.id}] yet. `
            + `If you already told ${what}, give in told one short sentence of the story that holds [roll ${untold.id}], without telling it again; `
            + `else tell it in told, with [roll ${untold.id}] right after the moment it decides. Then make this call again.`,
    );
}
