// Adventures as packages of content (D-372, D-483): their manifest, a .zip or a folder read and checked whole (ADV-1), where their files go (ADV-3), and the
// .zip an export writes (ADV-7), and what a campaign for writing keeps for its manifest (D-627).
export { type AdventureData, adventureDataFix, adventureDataNames, adventureDataProblems, checkAdventureData, readAdventureData } from "./data.ts";
export { type AdventureManifest, manifestFileName, manifestLine, readManifest, readSuggests, type SuggestedExtension } from "./manifest.ts";
export { adventureFolderName, adventureTarget } from "./placement.ts";
export { type AdventureFiles, adventureFolders, isAdventureFolder, largestAdventure, packAdventure, readAdventureEntries, readAdventureFolder, readAdventureZip } from "./source.ts";
