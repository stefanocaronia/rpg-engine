// The measures of the story (D-262): lengths in the player's units, the campaign's, with the game's own mile and foot; times of travel in hours and minutes.
import { readTextSetting, unitSystems } from "../../../../campaign/index.ts";
import { formatLength, type ImperialUnits, trueImperialUnits, type UnitSystem } from "../../../../core/length.ts";
import { comparableText } from "../../../../core/text.ts";
import type { GameSystem } from "../../../../systems/index.ts";

/** How the story measures (D-262): the campaign's units, and what the game's mile and foot are worth. */
export interface Measures
{
    units: UnitSystem;
    imperial: ImperialUnits;
}

/** The measures of the story (D-262): the campaign's units, metric when it has none, with the system's mile and foot, else the true ones. */
export function measuresOf(root: string, system: GameSystem | undefined): Measures
{
    const written = readTextSetting(root, "units");
    const units = unitSystems.find((name) => written !== undefined && comparableText(name) === comparableText(written)) ?? "metric";
    return { units, imperial: system?.imperial ?? trueImperialUnits };
}

/** A length in metres, in the story's units. */
export function lengthText(metres: number, measures: Measures): string
{
    return formatLength(metres, measures.units, measures.imperial);
}

/** A time in hours and minutes, never days, as travel counts it: 24h 40m, 45m. */
export function hoursText(minutes: number): string
{
    const whole = Math.round(minutes);

    if (minutes > 0 && whole === 0) {
        return "under a minute";
    }

    const [hours, rest] = [Math.floor(whole / 60), whole % 60];
    return [hours > 0 ? `${hours}h` : "", rest > 0 || hours === 0 ? `${rest}m` : ""].filter((part) => part !== "").join(" ");
}
