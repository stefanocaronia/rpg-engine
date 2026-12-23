// What the table holds (D-654): the order of the turns while a fight is open, the quests the player follows, the packages' cards at its side, and the rolls.
import type { Game } from "../game/game.ts";
import { FollowedQuests, QuestEndings } from "../journal/journal.tsx";
import { WidgetCards } from "../packages/widgets.tsx";
import type { FreeRolls } from "./free-rolls.ts";
import { RollLog } from "./rolls.tsx";
import { TurnsCard } from "./turns.tsx";

/** The table whole, beside the page or in its section on a phone. */
export function TableCards({ game, free }: { game: Game; free: FreeRolls; })
{
    const { shown, cast } = game;
    return (
        <>
            {cast.fight && <TurnsCard scene={shown.openScene} party={shown.party} several={cast.several} beside />}
            <QuestEndings version={shown.version} campaign={shown.campaign} beside />
            <FollowedQuests version={shown.version} campaign={shown.campaign} beside />
            <WidgetCards place="side" />
            <Rolls game={game} free={free} />
        </>
    );
}

/** The table under the page, where the column has no room: the turns too, but in the Scene, which draws them there. */
export function TableUnder({ game, free }: { game: Game; free: FreeRolls; })
{
    const { shown, cast } = game;
    return (
        <div class="table-under">
            {cast.fight && game.address.section !== "scene" && <TurnsCard scene={shown.openScene} party={shown.party} several={cast.several} beside />}
            <FollowedQuests version={shown.version} campaign={shown.campaign} beside />
            <WidgetCards place="side" />
            <Rolls game={game} free={free} />
        </div>
    );
}

/** The rolls, those whose dice are in the air left out. Each campaign's as the player cleared them there: the list starts again when the campaign is known. */
function Rolls({ game: { shown, cast, rolls, moreRolls }, free }: { game: Game; free: FreeRolls; })
{
    return (
        <RollLog
            key={shown.campaign}
            rolls={shown.rolls.filter((roll) => !rolls.waits(roll))}
            free={free.kept}
            unread={shown.rollsTotal > shown.rolls.length}
            campaign={shown.campaign}
            party={shown.party}
            several={cast.several}
            fresh={rolls.fresh}
            onMore={moreRolls}
            onClearFree={free.clear}
        />
    );
}
