import { readTextSetting } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { valueNamed } from "../../core/text.ts";
import type { GameSystem } from "../../systems/index.ts";
import { systemWordsOf } from "../shared/campaign/world.ts";
import { nonBlank } from "../shared/dice/input.ts";
import { packagesRollName } from "../shared/packages/hooks.ts";

/**
 * What a roll of the master's the player sees is for their page, as check: given, or the name the engine works out; refused when nothing names it, as their page
 * never shows why, and whose alone leaves a bare number, as "Lucia 19". The player's own dice, or a hidden roll, need none.
 */
export function shownCheck(check: string | undefined, unseen: boolean, named: () => string | undefined): string | undefined
{
    if (unseen || nonBlank(check)) {
        return check;
    }

    const name = named();

    if (name === undefined) {
        throw new Error("A roll the player sees needs check, what it is in the player's words beside the result: their page never shows why, and who alone leaves them a bare number. Nothing rolled.");
    }

    return name;
}

/**
 * The name the engine gives a roll without check: the packages' code that knows it, as the 5e's death save; else the first field of the sheet it reads, as the
 * player's sheet names it.
 */
export function engineCheck(root: string, context: Context, system: GameSystem | undefined, who: string | undefined, notation: string, fields: string[]): string | undefined
{
    const known = who === undefined ? undefined : packagesRollName(root, context, who, notation);

    if (known !== undefined || fields.length === 0) {
        return known;
    }

    const language = readTextSetting(root, "language") ?? system?.language ?? "en";
    const words = system === undefined ? undefined : systemWordsOf(root, system, language, context)?.fields;
    const named = words === undefined ? undefined : valueNamed(words, fields[0]);
    return typeof named === "string" && named.trim() !== "" ? named : fields[0];
}
