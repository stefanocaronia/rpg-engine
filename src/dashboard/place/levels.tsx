// The strip of the levels (LVL-4, D-641), beside the place's map in the Scene: the levels the character knows of the structure it stands in, from the top down,
// with who of the party and of the scene is on each and the passages it knows between them, a «?» where one leads to a level unseen (place/strip.ts). A level is a button that
// shows its map; the strip is one Tab stop, the arrows go from level to level. On a phone the level where the character is and its neighbours, the rest in a sheet.
import { useEffect, useRef, useState } from "preact/hooks";
import { useShades } from "../chat/shades.ts";
import type { Member, ShownCopy, ShownLevels, ShownPassage } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { strangerLabel } from "../parts/labels.ts";
import { PhoneSheet } from "../parts/phone-sheet.tsx";
import { Token } from "../sheet/party.tsx";
import { arrowStep, capitalized, listText, t } from "../text.ts";
import { levelMark, nearLines, passageKind, type StripLevel, type StripLine, stripLines } from "./strip.ts";

/** The id of the strip, one on the page: where the focus goes back to the level shown, when the strip moves from card to card. */
export const levelStripId = "level-strip";

/**
 * The strip: `shown` is the level whose map the card shows, `onShow` what a level touched does; `party` the party's members, for their tokens; `phone` cuts it
 * to the level where the character is and its neighbours, with a button for the whole of it in a sheet; `labelledBy` the heading that names it, when the
 * card's own does, else its own eyebrow.
 */
export function LevelStrip({ strip, shown, party, phone, labelledBy, onShow }: {
    strip: ShownLevels;
    shown: string;
    party: Member[];
    phone: boolean;
    labelledBy?: string;
    onShow(level: string): void;
})
{
    const [whole, setWhole] = useState(false);
    const opener = useRef<HTMLButtonElement>(null);
    const lines = stripLines(strip);
    // On a phone the levels round the character's, with every passage from them; the button for the rest only when there is a rest.
    const near = phone ? nearLines(lines) : lines;

    // A level chosen in the sheet: the sheet goes, the focus back to what opened it.
    const fromSheet = (level: string): void => {
        setWhole(false);
        onShow(level);
        requestAnimationFrame(() => opener.current?.focus());
    };

    return (
        <nav id={levelStripId} class="level-strip" aria-labelledby={labelledBy ?? "level-strip-title"}>
            {labelledBy === undefined && (
                <p id="level-strip-title" class="eyebrow">
                    <Icon name="levels" />
                    {t("Levels of {structure}", { structure: strip.structure })}
                </p>
            )}
            <LevelList lines={near} shown={shown} party={party} onShow={onShow} />
            {near.length < lines.length && (
                <button ref={opener} type="button" class="button quiet level-whole" aria-haspopup="dialog" onClick={() => setWhole(true)}>
                    <Icon name="levels" />
                    {t("Known levels")}
                </button>
            )}
            {whole && (
                <PhoneSheet title={t("Levels of {structure}", { structure: strip.structure })} kind="levels-sheet" onClose={() => setWhole(false)}>
                    <div class="levels-sheet-body">
                        <LevelList lines={lines} shown={shown} party={party} onShow={fromSheet} />
                    </div>
                </PhoneSheet>
            )}
        </nav>
    );
}

/** The strip's lines as a list that scrolls when long, with no bar, the level shown kept in sight; one Tab stop, the arrows, Home and End inside. */
function LevelList({ lines, shown, party, onShow }: { lines: StripLine[]; shown: string; party: Member[]; onShow(level: string): void; })
{
    const list = useRef<HTMLOListElement>(null);
    const shades = useShades(list, lines.length);
    const levels = lines.flatMap((line) => (line.kind === "level" ? [line.level.name] : []));
    const stop = levels.includes(shown) ? shown : levels[0];

    // The level shown in sight, as it changes, inside the list alone: the page does not scroll.
    useEffect(() => {
        const box = list.current;
        const row = box?.querySelector<HTMLElement>(".level-row[aria-pressed='true']");

        if (box === null || box === undefined || row === null || row === undefined) {
            return;
        }

        const [top, bottom] = [row.offsetTop - 8, row.offsetTop + row.offsetHeight + 8];
        box.scrollTop = top < box.scrollTop ? top : bottom > box.scrollTop + box.clientHeight ? bottom - box.clientHeight : box.scrollTop;
    }, [shown]);

    const onKeyDown = (event: KeyboardEvent): void => {
        const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>("button.level-row") ?? [])];
        const at = rows.indexOf(document.activeElement as HTMLButtonElement);
        const step = arrowStep(event.key);
        const to = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : at === -1 || step === 0 ? undefined : Math.min(rows.length - 1, Math.max(0, at + step));

        if (to !== undefined) {
            event.preventDefault();
            rows[to]?.focus();
        }
    };

    return (
        <ol ref={list} class={["level-list", shades].filter((name) => name !== "").join(" ")} onKeyDown={onKeyDown}>
            {lines.map((line, index) => {
                switch (line.kind) {
                    case "level":
                        return <LevelLine key={`level ${line.level.name}`} level={line.level} shown={line.level.name === shown} stop={line.level.name === stop} party={party} onShow={onShow} />;
                    case "passage":
                        return <PassageLine key={`passage ${index}`} passage={line.passage} open={line.open} />;
                    case "unknown":
                        return (
                            <li key={`unknown ${index}`} class="level-line unknown">
                                <span class="level-row">
                                    <span class="level-mark" aria-hidden="true">?</span>
                                    <span class="level-name">{capitalized(t("somewhere"))}</span>
                                </span>
                            </li>
                        );
                    case "gap":
                        return <li key={`gap ${index}`} class="level-gap" aria-hidden="true" />;
                }
            })}
        </ol>
    );
}

/**
 * A level the character knows: its mark and name and, under the name, who is there, the party's tokens, then smaller the others of the scene, those with a page
 * and the copies, those still in the fight first; all said by name to a screen reader; where it stands, its location.
 */
function LevelLine({ level, shown, stop, party, onShow }: { level: StripLevel; shown: boolean; stop: boolean; party: Member[]; onShow(level: string): void; })
{
    const members = (level.party ?? []).map((name) => party.find((member) => member.name === name) ?? { name, role: "companion" as const });
    const scene = [...(level.others ?? []).map((one) => ({ one, page: true })), ...(level.copies ?? []).map((one) => ({ one, page: false }))];
    const figures = [...scene.filter(({ one }) => one.out !== true), ...scene.filter(({ one }) => one.out === true)];
    const friends = figures.filter(({ one }) => one.hostile !== true).map(figureSaid);
    const foes = figures.filter(({ one }) => one.hostile === true).map(figureSaid);
    const said = [
        `${levelMark(level.number)} ${level.name}`,
        ...[members.map((member) => member.name), friends].filter((names) => names.length > 0).map(listText),
        ...(foes.length === 0 ? [] : [`${t("Foes")}: ${listText(foes)}`]),
    ];
    return (
        <li class="level-line">
            <button
                type="button"
                class="level-row"
                aria-pressed={shown}
                aria-current={level.here === true ? "location" : undefined}
                tabIndex={stop ? 0 : -1}
                aria-label={said.join(", ")}
                onClick={() => onShow(level.name)}
            >
                <span class="level-mark num" dir="ltr">{levelMark(level.number)}</span>
                {/* Who is there under the name, so that the name keeps the row's width however many they are: beside it, four of the party left it a letter wide. */}
                <span class="level-words">
                    <span class="level-name" dir="auto">{level.name}</span>
                    {members.length + figures.length > 0 && (
                        <span class="level-who" aria-hidden="true">
                            {members.map((member) => <Token key={member.name} member={member} />)}
                            {figures.map(({ one, page }, index) => page ? <OtherToken key={`page ${one.name} ${index}`} one={one} /> : <CopyToken key={`copy ${one.name} ${index}`} copy={one} />)}
                        </span>
                    )}
                </span>
                {/* Where the character stands: a pin, as where the page says the party is, for the eye; aria-current for a screen reader. */}
                {level.here === true && (
                    <span class="level-here">
                        <Icon name="place" />
                    </span>
                )}
            </button>
        </li>
    );
}

/**
 * A copy of the scene as a stranger's coin, as in Turns and on the map: its number, or the hood, on the dark disc; a foe the master marked ringed in red (D-415);
 * one out of the fight grey and faded.
 */
function CopyToken({ copy }: { copy: ShownCopy; })
{
    const number = /[A-Z]?\d+$/.exec(copy.name)?.[0];
    return (
        <span class={["token stranger", number === undefined ? "" : "numbered", copy.hostile === true ? "hostile" : "", copy.out === true ? "out" : ""].filter((name) => name !== "").join(" ")}>
            {number ?? <Icon name="stranger" />}
        </span>
    );
}

/**
 * One of the scene with a page, as on the map: their picture, or their initials when the character knows them, else the hood; a foe ringed in red, one out of
 * the fight grey and faded.
 */
function OtherToken({ one }: { one: ShownCopy; })
{
    if (one.stranger === true && one.image === undefined) {
        return <CopyToken copy={{ ...one, name: "" }} />;
    }

    return (
        <span class={one.out === true ? "level-other out" : "level-other"}>
            <Token member={{ name: one.name, role: "other", ...(one.image === undefined ? {} : { image: one.image }) }} hostile={one.hostile === true} />
        </span>
    );
}

/** One of the scene as a screen reader hears them on a level: by the name the page shows, a known page's as written, with whether they can still act. */
function figureSaid({ one, page }: { one: ShownCopy; page: boolean; }): string
{
    const name = page && one.stranger !== true ? one.name : strangerLabel(one.name);
    return one.out === true ? `${name} (${t("Can't act")})` : name;
}

/** A passage between two levels: the icon of its kind, its name, and its kind in words where the name does not say it; dashed toward a level unseen. */
function PassageLine({ passage, open }: { passage: ShownPassage; open: boolean; })
{
    const kind = passageKind(passage);
    return (
        <li class={open ? "level-pass open" : "level-pass"}>
            <span class="level-pass-mark">{kind.icon !== undefined && <Icon name={kind.icon} />}</span>
            <span class="level-pass-words">
                <bdi>{passage.road}</bdi>
                {kind.label !== undefined && <span class="level-pass-kind">{` · ${kind.label}`}</span>}
            </span>
        </li>
    );
}
