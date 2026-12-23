// A number of the sheet rolled for fun, from its explanation (D-280), by the page's sheets and by the packages' drawings alike.
import { useState } from "preact/hooks";
import type { SheetRoll } from "../data.ts";
import { setSheetThrower } from "../packages/page-code.tsx";

/** The roll, the number's label, whose sheet it is, and which throw it is: each a throw of its own, even of the same number. */
export interface SheetThrow
{
    number: number;
    roll: SheetRoll;
    label: string;
    who?: string;
}

/** The last throw asked, and what asks one. */
export function useSheetThrow(): [SheetThrow | undefined, (roll: SheetRoll, label: string, who?: string) => void]
{
    const [thrown, setThrown] = useState<SheetThrow>();
    const throwIt = (roll: SheetRoll, label: string, who?: string): void => setThrown((before) => ({ number: (before?.number ?? 0) + 1, roll, label, ...(who === undefined ? {} : { who }) }));
    // The packages' page code throws a number of the sheet as a click on it does.
    setSheetThrower(throwIt);
    return [thrown, throwIt];
}
