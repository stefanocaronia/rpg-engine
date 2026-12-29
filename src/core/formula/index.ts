// The formulas of a game system (FOR-1–FOR-11, D-199): arithmetic on the fields of a page, read once and worked out on any page. They know no game: a system
// writes what a modifier or a bonus is, and the core only counts.
export { chosenDice, diceFields, parseRollFormula, type RollFormula } from "./dice.ts";
export { type Formula, formulaOf, parseFormula } from "./parse.ts";
export { fieldsNeeded, fieldsOpened, fieldsRead, listsOpened, tablesRead } from "./reads.ts";
export { type ComputedData, everyonesFields, type FormulaData, readFormulas, type SystemFormulas } from "./system.ts";
export { factorOf, listItemNames, listItems, numberOf, type Table, tableOf } from "./values.ts";
export { absentValue, contributingReads, type FormulaRead, type FormulaScope, type WorkedOut, workOut } from "./work-out.ts";
