// The player's desktop: the engine's pages opened in application windows of their own, sized and placed for their kind, and RPG Engine's icon on the
// desktop and in the system's menu, which opens the launcher with a double click; on Windows, macOS and Linux.
export { appBrowser, type BrowserOpened, type BrowserOpening, type BrowserSystem, openedAddress, openInBrowser, openOutside, openWindow, realSystem } from "./browser.ts";
export { type FolderApp, openFolder, vsCodeProgram } from "./folder.ts";
export { bringToFront } from "./front.ts";
export { type IconCommand, iconCommand, type IconPlaces, iconSettled, iconToRemake, keptIconImage, makeIcons, noteIconMade, noteIconSettled, removeIcons, type WindowsIdentity, windowsIdentity } from "./icon/index.ts";
export { showSplash, type Splash, splashCommand, type SplashPictures } from "./splash/index.ts";
export {
    heldMark,
    heldTitle,
    type HeldWindow,
    oneWindowAtATime,
    pageTitle,
    type PlaceCommand,
    placeCommand,
    readPlaced,
    readStuck,
    type ScreenRoom,
    stuckCommand,
    type StuckProfile,
    type WindowKind,
    type WindowOpener,
    type WindowPlace,
    windowPlace,
    type WindowSize,
    windowSizes,
    type WindowTitles,
    windowTitles,
} from "./window/index.ts";
