// The lines of the strip of the levels (LVL-4, D-641), from the top down: the levels the character knows, the passages it knows between them, and a «?» only
// where a known passage leads to a level it has not seen, one for each gap, never a count. The view draws them (place/levels.tsx); a system draws its own.
import type { ShownLevels, ShownPassage } from "../data.ts";
import type { IconName } from "../parts/icons.tsx";
import { foldedText, numberText, t } from "../text.ts";

/** A level of the strip, as the engine gives it. */
export type StripLevel = ShownLevels["levels"][number];

/** One line of the strip: a level, a passage (`open` when it leads to a level unseen), the «?» where those lead, or a gap where no passage is known. */
export type StripLine =
    | { kind: "level"; level: StripLevel; }
    | { kind: "passage"; passage: ShownPassage; open: boolean; }
    | { kind: "unknown"; }
    | { kind: "gap"; };

/**
 * The strip's lines from the top: over each level the «?» its passages up to the unseen lead to, under it the passages down to the next known level, then
 * those down to the unseen and those up from the next, with their «?» between them, or a gap when no passage between the two is known.
 */
export function stripLines(strip: ShownLevels): StripLine[]
{
    const { levels, passages } = strip;
    const open = (passage: ShownPassage): StripLine => ({ kind: "passage", passage, open: true });
    const lines: StripLine[] = [];
    const above = passages.filter((passage) => passage.upper === undefined && passage.lower === levels[0]?.name);

    if (above.length > 0) {
        lines.push({ kind: "unknown" }, ...above.map(open));
    }

    levels.forEach((level, index) => {
        const next = levels[index + 1];
        const across = passages.filter((passage) => passage.upper === level.name && passage.lower !== undefined);
        const down = passages.filter((passage) => passage.upper === level.name && passage.lower === undefined);
        const up = next === undefined ? [] : passages.filter((passage) => passage.lower === next.name && passage.upper === undefined);
        lines.push({ kind: "level", level }, ...across.map((passage): StripLine => ({ kind: "passage", passage, open: false })));

        if (down.length > 0 || up.length > 0) {
            lines.push(...down.map(open), { kind: "unknown" }, ...up.map(open));
        } else if (next !== undefined && across.length === 0) {
            lines.push({ kind: "gap" });
        }
    });

    return lines;
}

/**
 * On a phone, the lines round the level where the character stands: it and the known levels next to it; every passage that touches one of them, with the «?»
 * it leads to; a gap between two of them. The levels farther away, and the passages among them alone, are left out; all of it when none is here.
 */
export function nearLines(lines: StripLine[]): StripLine[]
{
    const levels = lines.flatMap((line) => (line.kind === "level" ? [line.level] : []));
    const here = levels.findIndex((level) => level.here === true);

    if (here === -1) {
        return lines;
    }

    const shown = new Set(levels.slice(Math.max(0, here - 1), here + 2).map((level) => level.name));
    const touches = (line: StripLine | undefined): boolean => line?.kind === "passage" && [line.passage.upper, line.passage.lower].some((name) => name !== undefined && shown.has(name));
    const named = (line: StripLine | undefined): boolean => line?.kind === "level" && shown.has(line.level.name);
    return lines.filter((line, index) => {
        switch (line.kind) {
            case "level":
                return named(line);
            case "passage":
                return touches(line);
            case "unknown":
                return touches(lines[index - 1]) || touches(lines[index + 1]);
            case "gap":
                return named(lines[index - 1]) && named(lines[index + 1]);
        }
    });
}

/** A level's mark, its number with its sign, as +1, 0, −1: kept left to right in every language by the one who shows it. */
export function levelMark(number: number): string
{
    return number > 0 ? `+${numberText(number)}` : number < 0 ? `−${numberText(-number)}` : numberText(0);
}

/** A passage's kind as the page says it, with its icon: the usual ones in the page's language, any other as the master wrote it; none for a plain road. */
export function passageKind(passage: ShownPassage): { label?: string; icon?: IconName; }
{
    const kind = foldedText(passage.kind.trim());
    const known: Record<string, { label: string; icon: IconName; }> = {
        stairs: { label: t("staircase"), icon: "stairs" },
        staircase: { label: t("staircase"), icon: "stairs" },
        ladder: { label: t("ladder"), icon: "ladder" },
        lift: { label: t("lift"), icon: "lift" },
        elevator: { label: t("lift"), icon: "lift" },
        trapdoor: { label: t("trapdoor"), icon: "trapdoor" },
        hatch: { label: t("trapdoor"), icon: "trapdoor" },
    };
    const found = Object.hasOwn(known, kind) ? known[kind] : undefined;
    const label = found?.label ?? (kind === "road" || kind === "" ? undefined : passage.kind.trim());
    // Its name says it already, as Scalone says a staircase: the word is left out.
    const said = label !== undefined && foldedText(passage.road).includes(foldedText(label));
    return { ...(label === undefined || said ? {} : { label }), ...(found === undefined ? {} : { icon: found.icon }) };
}
