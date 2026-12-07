// The trials of an adventure being written (D-628, D-638): where each is kept and how it stands, the one a computer plays at a time, the turns played between
// the master of a copy and a simulated player, what is said to each, and the report of one that ended. Depends on nothing else in rpg-engine.
export { type MasterTurn, playTrial, type TrialPlay, type TrialPlayer, type TrialTable } from "./play.ts";
export { reportCap, trialReport } from "./report.ts";
export {
    addToTranscript,
    askToStop,
    clearCopy,
    copyFolder,
    keepTrialLog,
    lastTrial,
    mostTurns,
    newTrial,
    noteRunning,
    readTrial,
    reserveTrial,
    runningTrial,
    stopAsked,
    transcriptFile,
    type Trial,
    trialAlive,
    type TrialEnd,
    trialLogFile,
    trialsFolderName,
    type TrialSide,
    type TrialState,
    writeTrial,
} from "./state.ts";
export { choiceText, openingText, playerBrief, playerText, reportText } from "./words.ts";
