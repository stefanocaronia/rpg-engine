// The plate under the dice: what was rolled, its dice one by one and the total, and what of it goes on to the rolls.
import type { Member, NotationPart, RollTarget, ShownRoll, ThrownDie, Tone } from "../data.ts";
import { CoinFaces, type CoinSide, DiceFaces, tossWords } from "../parts/faces.tsx";
import { rollModifier, rollText, shownText } from "../parts/labels.ts";
import { OutcomeMark, outcomeWords, seenTarget, targetSigns, targetWords } from "../parts/target.tsx";
import type { PageRoll } from "../play/free-rolls.ts";
import { Token } from "../sheet/party.tsx";
import { capitalized, t } from "../text.ts";
import { type RareFace, rareFace } from "./models.ts";
import { diceText, keptTotal } from "./pool.ts";
import { coinOf, type DiceLook } from "./sets.ts";
import type { SheetThrow } from "./sheet-throw.ts";

/** What the plate under the dice says: the check or the dice of a free throw, the notation, the dice one by one, the total, and its dice as the chat writes them. */
export interface Plate
{
    free: boolean;
    title: string;
    /** The notation under the title, when the title is not already the notation. */
    notation?: string;
    dice: ThrownDie[];
    modifier: number;
    total: number;
    /** What the faces mean, in place of the total, when a package's roll says it; and how each die turned out (D-507). */
    says?: string;
    tones?: (Tone | null)[];
    /** The coins of a toss, each its face, thrown in place of dice. */
    toss?: CoinSide[];
    text: string;
    shown: boolean;
    /** Whose roll the master asked: their token beside the title. */
    member?: Member;
    /** The roll of the log it shows, whose line of the rolls it flies into. */
    roll?: string;
    /** The rare face of a die that counts, and its words, as natural 20 (D-281); with a target, as the outcome went (ASK-16). */
    rare?: { face: RareFace; words: string; };
    /** How a roll the master asked went against its target, the number when the player may see it (ASK-16). */
    target?: RollTarget;
    /** Whose sheet a free roll of a number is from. */
    who?: string;
    /** The master's dice, for one of theirs, whose material their coins are too (D-526 (3)). */
    look?: DiceLook;
    /** What a free roll's dice do past rolling, as exploding once, which its line of the rolls says in words (D-292). */
    words?: NotationPart[];
}

/** What a throw says, before its dice land. */
export type GivenPlate = Omit<Plate, "shown" | "rare">;

/** What a roll of the log says, whose dice land on the numbers the engine rolled. */
export function loggedPlate(roll: ShownRoll, party: Member[]): GivenPlate
{
    const toss = roll.toss;
    // The master's notation may name a field, as 1d20+stealth: in the system's words.
    const written = rollText(roll.notation);
    const title = roll.check ?? (toss === undefined ? written : t("Coins"));
    // A check's is the player's character's when it names no one; the master's own is no one's.
    const member = party.find((candidate) => candidate.name === roll.who) ?? (roll.by === "player" && toss === undefined ? party.find((candidate) => candidate.role === "pc") : undefined);
    return {
        free: false,
        title,
        ...(title === written || toss !== undefined ? {} : { notation: written }),
        dice: roll.dice,
        modifier: rollModifier(roll),
        total: roll.total,
        ...(roll.says === undefined ? {} : { says: roll.says }),
        ...(roll.tones === undefined ? {} : { tones: roll.tones }),
        ...(roll.target === undefined ? {} : { target: roll.target }),
        ...(toss === undefined ? {} : { toss, says: capitalized(tossWords(toss)) }),
        text: toss === undefined ? rollText(roll.text) : tossWords(toss),
        ...(member === undefined ? {} : { member }),
        roll: roll.id,
    };
}

/** What a number of the sheet rolled for fun says, with its dice as they fell. */
export function sheetPlate({ roll, label, who }: SheetThrow, dice: ThrownDie[]): GivenPlate
{
    return {
        free: true,
        title: label,
        notation: roll.notation,
        dice,
        modifier: roll.modifier,
        total: keptTotal(dice, roll.modifier),
        text: diceText(dice, roll.modifier),
        ...(who === undefined ? {} : { who }),
        ...(roll.words === undefined ? {} : { words: roll.words }),
    };
}

/**
 * What the plate says: whose roll and which, the dice one by one with the modifier, the total large, a rare face's words, and for a screen reader the chat's
 * text. With a target (ASK-16), the outcome where a rare face's words were, the target's signs beside the total when the player may see the number.
 */
export function PlateContent({ plate }: { plate: Plate; })
{
    const seen = seenTarget(plate.target);
    const reached = plate.target === undefined ? undefined : [outcomeWords(plate.target), seen === undefined ? undefined : targetWords(seen)].filter((part) => part !== undefined).join(", ");
    return (
        <>
            <div class="plate-head">
                {plate.member && <Token member={plate.member} />}
                <span class="plate-what">
                    <span class="plate-title">{plate.title}</span>
                    {/* The dice say themselves as pictures, never as their notation. */}
                    {plate.free && (
                        <span class="plate-under">
                            <span class="plate-tag">{t("Free roll · not logged")}</span>
                        </span>
                    )}
                </span>
            </div>
            {plate.toss === undefined
                ? <DiceFaces dice={plate.dice} modifier={plate.modifier} className="plate-dice" tones={plate.tones} target={plate.target} />
                : <CoinFaces toss={plate.toss} className="plate-dice" look={coinOf(plate.look).look} />}
            {plate.says === undefined
                ? <span class="plate-total num">{shownText(String(plate.total))}</span>
                : <span class={plate.toss === undefined ? "plate-total plate-says" : "plate-total plate-says plate-toss"}>{plate.says}</span>}
            {plate.target === undefined ? plate.rare && <p class="plate-rare">{plate.rare.words}</p> : (
                <p class={plate.target.met ? "plate-outcome met" : "plate-outcome missed"} aria-hidden="true">
                    <OutcomeMark target={plate.target} />
                    {plate.target.natural !== undefined && <span class="plate-natural">{t("natural {value}", { value: plate.target.natural })}</span>}
                    {seen !== undefined && <span class="plate-target" dir="ltr">{targetSigns(seen)}</span>}
                </p>
            )}
            <span class="visually-hidden">{[plate.free ? t("{dice}, free roll, not logged", { dice: plate.text }) : plate.text, reached].filter((part) => part !== undefined).join(". ")}</span>
        </>
    );
}

/** A free throw as this browser's rolls keep it (D-330 (4)): whose sheet it is from, the number's label as its check, its dice and total. */
export function pageRoll(plate: Omit<Plate, "shown">, number: number): PageRoll
{
    return {
        id: `free-${Date.now()}-${number}`,
        at: new Date().toISOString(),
        by: "player",
        // A number of the sheet keeps its label as its check; the tray's dice have none.
        ...(plate.who === undefined ? {} : { who: plate.who, check: plate.title }),
        notation: (plate.notation ?? plate.title).replaceAll("−", "-"),
        total: plate.total,
        ...(plate.toss === undefined ? {} : { toss: plate.toss }),
        ...(plate.words === undefined ? {} : { words: plate.words }),
        text: plate.text,
        dice: plate.dice,
        free: true,
    };
}

/** The rare face of the dice that count, the highest first, with its words: natural 20, natural 1 (D-281); with a target, as the outcome went (ASK-16). */
export function rareOf(dice: ThrownDie[], target?: RollTarget): Pick<Plate, "rare">
{
    const rare = dice.flatMap((die) => {
        const face = rareFace(die, target);
        return face === undefined ? [] : [{ face, words: t("natural {value}", { value: die.faces?.[0] ?? die.value }) }];
    }).sort((first, second) => (first.face === second.face ? 0 : first.face === "highest" ? -1 : 1))[0];
    return rare === undefined ? {} : { rare };
}
