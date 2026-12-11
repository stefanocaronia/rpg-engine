// The dice the tray throws by itself (D-284, D-337): as a notation, which of a kind count, and as the chat writes them; the dice of the sheet's numbers, and
// those the player rolls with their own. Pure, for the tray and its tests.
import type { DiceCondition, NotationPart, SheetRoll, ShownRoll, ThrownDie } from "../data.ts";

/** Which dice of a kind count (D-337, D-397): the highest one alone or the lowest one alone, however many were thrown, as advantage keeps one of two. */
export type Keep = "highest" | "lowest";

// The dice of the tray, by their sides, from the top of its column: 100 is the d%, thrown as its tens and its units; the d20, the most thrown, is the nearest
// to the button.
export const trayDice = [100, 4, 6, 8, 10, 12, 20];

/** Whether a roll shown, not one the player answered, flies in the tray: as the master says, or else a toss and never dice (VIEW-13). */
export function flies(roll: Pick<ShownRoll, "tray" | "toss">): boolean
{
    return roll.tray ?? roll.toss !== undefined;
}

/** A coin among the tray's dice, as the d2 it is (D-524 (1)): at most as many as the dice, never thrown with dice (COIN-1). */
export const trayCoin = 2;
export const mostCoins = 20;

/** The dice chosen with one more of these sides: a coin to the coins alone, at most mostCoins; a die to the dice alone. */
export function withAdded(pool: number[], sides: number): number[]
{
    const kept = pool.filter((chosen) => (chosen === trayCoin) === (sides === trayCoin));
    return sides === trayCoin && kept.length >= mostCoins ? kept : [...kept, sides];
}

/** Whether the tray can throw these dice by itself: kinds it has, all counting or with the highest or the lowest one alone kept, as one of two dropped, and a
 * number; never a reroll, an explosion or more dice kept or dropped, which the engine alone makes, so that a check asking one keeps its button by hand (D-339,
 * D-380, D-397). */
export function trayThrows(dice: string): boolean
{
    const terms = dice.toLowerCase().replace(/\s+/g, "").replaceAll("−", "-").match(/[+-]?[^+-]+/g) ?? [];
    return terms.some((term) => term.includes("d")) && terms.every((term) => {
        const die = /^\+?(\d*)d(\d+|%)(k[hl]1?|d[hl]1?)?$/.exec(term);
        const kept = die?.[3] === undefined || die[3].startsWith("k") || die[1] === "2";
        return /^[+-]?\d+$/.test(term) || (die !== null && kept && trayDice.includes(die[2] === "%" ? 100 : Number(die[2])));
    });
}

/** A die's name, as the tray shows it: d20, and d% for the percentile. */
export function dieName(sides: number): string
{
    return sides === 100 ? "d%" : `d${sides}`;
}

/** The kinds' choices of which count, for those of two dice or more alone, but the d%. */
export function keptOf(pool: number[], keeps: Partial<Record<number, Keep>>): Partial<Record<number, Keep>>
{
    return Object.fromEntries(Object.entries(keeps).filter(([sides, keep]) => keep !== undefined && Number(sides) !== 100 && pool.filter((chosen) => chosen === Number(sides)).length >= 2));
}

/** The dice chosen as a notation, the biggest first, with which count and the modifier: 2d20kh1+1d6+3, 4d6dl1. */
export function notation(pool: number[], modifier: number, keeps: Partial<Record<number, Keep>>): string
{
    const kinds = [...new Set(pool)].sort((first, second) => second - first);
    const dice = kinds.map((sides) => {
        const count = pool.filter((chosen) => chosen === sides).length;
        const keep = keeps[sides];
        const kept = keep === undefined ? "" : keep === "highest" ? "kh1" : "kl1";
        return `${count}${dieName(sides)}${kept}`;
    }).join("+");
    return modifier === 0 ? dice : `${dice}${modifier > 0 ? "+" : "-"}${Math.abs(modifier)}`;
}

/** The dice thrown with the one that does not count dropped, for each kind whose highest or lowest count: the lowest or the highest of its faces. */
export function withDropped(dice: ThrownDie[], keeps: Partial<Record<number, Keep>>): ThrownDie[]
{
    const dropped = new Set(
        Object.entries(keeps).flatMap(([sides, keep]) => {
            const ofKind = dice.map((die, index) => ({ die, index })).filter(({ die }) => die.sides === Number(sides));
            const sorted = ofKind.toSorted((first, second) => (keep === "highest" ? first.die.value - second.die.value : second.die.value - first.die.value));
            // All but the last, the highest for the highest kept, the lowest for the lowest.
            return sorted.length < 2 ? [] : sorted.slice(0, -1).map(({ index }) => index);
        }),
    );
    return dice.map((die, index) => (dropped.has(index) ? { ...die, dropped: true } : die));
}

/**
 * The dice thrown with those a notation does not count dropped, as the system writes a better or a worse roll: 2d20kl1 keeps the lowest d20, 2d20dl1 drops it,
 * 4d6kh3 keeps the three highest; a kind it says nothing of counts whole.
 */
export function droppedBy(dice: ThrownDie[], written: string): ThrownDie[]
{
    const dropped = new Set(
        [...written.toLowerCase().matchAll(/\d*d(\d+)([kd])([hl])(\d*)/g)].flatMap(([, sides, rule, which, count]) => {
            const ofKind = dice.map((die, index) => ({ die, index })).filter(({ die }) => die.sides === Number(sides)).toSorted((first, second) => first.die.value - second.die.value);
            const many = Math.min(ofKind.length, count === "" ? 1 : Number(count));
            // From the lowest up: keeping the highest drops all but the top ones, dropping the lowest drops the bottom ones.
            const gone = rule === "k" ? (which === "h" ? ofKind.slice(0, ofKind.length - many) : ofKind.slice(many)) : which === "l" ? ofKind.slice(0, many) : ofKind.slice(ofKind.length - many);
            return gone.map(({ index }) => index);
        }),
    );
    return dice.map((die, index) => (dropped.has(index) ? { ...die, dropped: true } : die));
}

/**
 * The dice of a number of the sheet thrown by the page, as the engine throws them (D-280): each die its face, rerolled once, exploded or imploded as its words
 * say, a die thrown more drawn with `face` each time; then those its notation does not count dropped. A die imploded keeps both faces, the second taken away.
 */
export function sheetDice(roll: Pick<SheetRoll, "dice" | "notation" | "words">, face: (sides: number) => number): ThrownDie[]
{
    if (roll.words === undefined) {
        return droppedBy(roll.dice.map((sides) => ({ sides, value: face(sides) })), roll.notation);
    }

    // Each part of dice takes as many of the roll's dice as it counts, in their order, and keeps or drops among its own.
    let next = 0;
    return roll.words.flatMap((part) => {
        if ("add" in part) {
            return [];
        }

        const count = Number(/^−?(\d*)d/.exec(part.dice)?.[1] || 1);
        const dice = roll.dice.slice(next, next + count).flatMap((sides) => thrownWith(sides, part, face));
        next += count;
        const kept = keptBy(dice, part.keep ?? part.drop, part.keep === undefined ? "drop" : "keep");
        // A part that counts successes, as 6d10>=8, marks each die it keeps: the total is how many succeed, not their faces (T-367).
        const success = part.success;
        return success === undefined ? kept : kept.map((die) => (die.dropped === true ? die : { ...die, success: matches(success, die.value) }));
    });
}

/**
 * A die the player rolls with their own dice, in the order the engine reads their faces: its sides, the faces on which it is rolled again once, and those on
 * which one more is added or taken away once.
 */
export interface HandDie
{
    sides: number | "F";
    rerolls?: DiceCondition;
    adds?: DiceCondition;
    takes?: DiceCondition;
}

/**
 * The dice of a notation the player rolls with their own, each as many times as it counts, in the order of the notation, as the engine reads their faces:
 * 1d10!oio+2 is a d10 that adds one more on 10 and takes one more away on 1. At most ten of each part.
 */
export function handDice(notation: string): HandDie[]
{
    return [...notation.replace(/\s+/g, "").matchAll(/(\d*)d(\d+|%|F)([^+\-−]*)/gi)].flatMap(([, count, written, rules]) => {
        const sides = written === "%" ? 100 : written.toUpperCase() === "F" ? "F" : Number(written);
        const adds = typeof sides === "number" ? onceRule(/!o(?:(<=|>=|<|>|=)(\d+))?/i.exec(rules), sides) : undefined;
        const takes = typeof sides === "number" ? onceRule(/io(?:(<=|>=|<|>|=)(\d+))?/i.exec(rules), 1) : undefined;
        const again = /ro(<=|>=|<|>|=)?(\d+)/i.exec(rules);
        const rerolls: DiceCondition | undefined = again === null ? undefined : { operator: (again[1] ?? "=") as DiceCondition["operator"], value: Number(again[2]) };
        const die: HandDie = { sides, ...(rerolls === undefined ? {} : { rerolls }), ...(adds === undefined ? {} : { adds }), ...(takes === undefined ? {} : { takes }) };
        return Array.from({ length: Math.min(count === "" ? 1 : Number(count), 10) }, () => die);
    });
}

/** Whether the face a player rolled of a die asks one more: to roll it again in its place, to add or to take away; the engine rerolls first. */
export function handMore(die: HandDie, face: number): "rerolls" | "adds" | "takes" | undefined
{
    return die.rerolls !== undefined && matches(die.rerolls, face) ? "rerolls" : die.takes !== undefined && matches(die.takes, face) ? "takes" : die.adds !== undefined && matches(die.adds, face) ? "adds" : undefined;
}

/** The total of dice thrown: the faces that count, or one for each success where a die counts successes, the dropped ones left out, and the number added. */
export function keptTotal(dice: ThrownDie[], modifier: number): number
{
    return dice.reduce((sum, die) => sum + (die.dropped === true ? 0 : die.success === undefined ? die.value : die.success ? 1 : 0), modifier);
}

/** The dice doubled, as a critical hit's damage: each die twice, never the number added. */
export function doubled(pool: number[]): number[]
{
    return pool.flatMap((sides) => [sides, sides]);
}

/**
 * The dice thrown as the chat writes them: each kind's faces in brackets, a dropped one in parentheses, an exploded one's faces added and an imploded one's taken
 * away, the biggest first, then the modifier.
 */
export function diceText(dice: ThrownDie[], modifier: number): string
{
    const kinds = [...new Set(dice.map((die) => die.sides))].sort((first, second) => Number(second) - Number(first));
    const faces = kinds.map((sides) => `[${dice.filter((die) => die.sides === sides).map((die) => (die.dropped === true ? `(${dieText(die)})` : dieText(die))).join(", ")}]`).join(" + ");
    return modifier === 0 ? faces : `${faces} ${modifier > 0 ? "+" : "−"} ${Math.abs(modifier)}`;
}

/** A die as the chat writes it: its face; an exploded one's faces added, 10+7; an imploded one's second face taken away, 1−7. */
export function dieText(die: ThrownDie): string
{
    const [first, second] = die.faces ?? [];
    return die.imploded === true && first !== undefined && second !== undefined ? `${first}−${second}` : (die.faces?.length ?? 1) > 1 ? (die.faces ?? []).join("+") : String(die.value);
}

/** A rule of a die once, as !o or io read: on the face given, or on the one its own condition says; none when it is not written. */
function onceRule(read: RegExpExecArray | null, face: number): DiceCondition | undefined
{
    return read === null ? undefined : read[1] === undefined ? { operator: "=", value: face } : { operator: read[1] as DiceCondition["operator"], value: Number(read[2]) };
}

// At most so many dice thrown more for a die that explodes, as the engine allows a roll.
const mostExplosions = 100;

/** The rules of a part of dice: rerolled, exploded or imploded on some faces. */
type DiceRules = Pick<Extract<NotationPart, { dice: string; }>, "rerollOnce" | "explode" | "implodeOnce">;

/** A die thrown with its rules, as the engine throws it: rerolled once, then imploded once, or exploded; a die thrown more is a die of its own unless it adds to the same. */
function thrownWith(sides: number, rules: DiceRules, face: (sides: number) => number): ThrownDie[]
{
    const first = face(sides);
    const rerolled = rules.rerollOnce !== undefined && matches(rules.rerollOnce, first);
    const shown = rerolled ? face(sides) : first;
    const die: ThrownDie = { sides, value: shown, ...(rerolled ? { rerolledFrom: first } : {}) };

    if (rules.implodeOnce !== undefined && matches(rules.implodeOnce, shown)) {
        const taken = face(sides);
        return [{ ...die, value: shown - taken, faces: [shown, taken], imploded: true }];
    }

    const explode = rules.explode;

    if (explode === undefined) {
        return [die];
    }

    const faces = [shown];
    const more: ThrownDie[] = [];
    let last = shown;

    while (matches(explode.condition, last) && faces.length + more.length <= mostExplosions) {
        last = face(sides);

        if (explode.compound) {
            faces.push(last);
        } else {
            more.push({ sides, value: last });
        }

        if (explode.once === true) {
            break;
        }
    }

    return [faces.length > 1 ? { ...die, value: faces.reduce((sum, one) => sum + one, 0), faces } : die, ...more];
}

/** The dice of a part with those it does not count dropped, as the engine drops them: by their value, the first thrown first among equal ones. */
function keptBy(dice: ThrownDie[], rule: { which: "highest" | "lowest"; count: number; } | undefined, mode: "keep" | "drop"): ThrownDie[]
{
    if (rule === undefined) {
        return dice;
    }

    const byValue = dice.map((_, index) => index).sort((first, second) => dice[first].value - dice[second].value || first - second);
    const count = Math.min(rule.count, dice.length);
    const dropped = new Set(
        mode === "keep"
            ? rule.which === "highest" ? byValue.slice(0, dice.length - count) : byValue.slice(count)
            : rule.which === "lowest"
            ? byValue.slice(0, count)
            : byValue.slice(dice.length - count),
    );
    return dice.map((die, index) => (dropped.has(index) ? { ...die, dropped: true } : die));
}

/** Whether a face is one a rule of the dice takes. */
function matches({ operator, value }: DiceCondition, face: number): boolean
{
    return operator === "=" ? face === value : operator === "<" ? face < value : operator === "<=" ? face <= value : operator === ">" ? face > value : face >= value;
}
