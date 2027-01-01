// The code of the campaign's packages, its game system's and its extensions', with one contract (D-63, D-428, D-436, D-514): their commands, what they do
// when time passes, and the game they reach it through.
export { loadCampaignCode, loadNewSystemCode, packageCodeProblems, packageCommandNames, packageCommands } from "./commands.ts";
export { type AskedInCommand, gameOf } from "./game.ts";
export { codeRefused, extensionCodeRefusal, loadedCode, packageCode, packagesInstalled } from "./load.ts";
export { campaignPackages, campaignSystemPackage, firstLine, packageLabel } from "./package.ts";
export { askedName, cappedLines, toldOf } from "./texts.ts";
export { extensionNowLines, timePassedLines } from "./time.ts";
export { gameViewOf } from "./view.ts";
