// Whether the d of a stroke reads as an SVG path (GRD-7): the page has the same, src/dashboard/place/drawn.tsx, and a test holds the two to one answer.
/** Whether a path's d reads whole, as SVG reads it: a move first, then each command with whole groups of its numbers, an arc's two flags a 0 or a 1. */
export function pathReads(d: string): boolean
{
    let at = 0;

    const take = (pattern: RegExp): string | undefined => {
        pattern.lastIndex = at;
        const found = pattern.exec(d)?.[0];
        at = found === undefined ? at : pattern.lastIndex;
        return found;
    };

    // One group of a command's numbers, each after its separators, if any.
    const group = (letter: string, count: number): boolean =>
        Array.from({ length: count }).every((_, index) => {
            take(separators);
            return take(letter === "a" && (index === 3 || index === 4) ? arcFlag : number) !== undefined;
        });

    take(separators);

    if (at === d.length || take(commandLetter)?.toLowerCase() !== "m") {
        return false;
    }

    for (let letter = "m";;) {
        const count = commandNumbers[letter];

        // At least one group of its numbers, then more while a number comes before the next command.
        if (count > 0 && !group(letter, count)) {
            return false;
        }

        for (;;) {
            take(separators);

            if (count === 0 || at === d.length || /[A-Za-z]/.test(d[at])) {
                break;
            }

            if (!group(letter, count)) {
                return false;
            }
        }

        if (at === d.length) {
            return true;
        }

        const next = take(commandLetter);

        if (next === undefined) {
            return false;
        }

        letter = next.toLowerCase();
    }
}

// The numbers each command of a path takes, in a group that may repeat.
const commandNumbers: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const separators = /[\s,]*/y;
const commandLetter = /[MmLlHhVvCcSsQqTtAaZz]/y;
const number = /[+-]?(?:\d+\.?\d*|\.\d+)/y;
const arcFlag = /[01]/y;
