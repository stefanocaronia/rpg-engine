// Dice for any game: notation, digital or physical faces, proofs for hidden rolls, random tables, a yes/no oracle, coins, a target to reach. Depends on nothing else in rpg-engine.
export { type CoinSide, coinSides, type CoinToss, mostCoins, tossCoins } from "./coins.ts";
export { DiceError, diceProblem, parseNotation } from "./notation.ts";
export { askOracle, type OracleAnswer, oracleResult, type OracleYes } from "./oracle.ts";
export { createProof, fingerprint, sha256 } from "./proof.ts";
export { type DiceRoll, type FaceSource, rollDice, type ThrownDie } from "./roll-dice.ts";
export { type RandomTable, readRandomTable, rollOnTable, type TableRoll, type TableRow } from "./tables.ts";
export { checkTargetDice, outcomeText, readTarget, type Target, type TargetOutcome, targetOutcome, targetText } from "./target.ts";
export { type NotationPart, notationParts } from "./words.ts";
