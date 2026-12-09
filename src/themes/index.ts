// The dashboard's themes (D-527, D-528, D-639): packages of their own installed on this computer, copied or linked for their author, read and checked here,
// their CSS of custom properties written here; and a new theme's template.
export { contrast } from "./contrast.ts";
export { themeCss } from "./css.ts";
export { type InstalledTheme, installedTheme, installedThemes, isThemeId, themeId } from "./installed.ts";
export { folderPrint, linkedThemeFolders, linkFileName } from "./linked.ts";
export { themeTemplate } from "./template.ts";
export {
    drawnOrnament,
    drawnTexture,
    isPreviewPicture,
    pageMixes,
    previewMapped,
    readTheme,
    type Theme,
    themeFile,
    themeFileName,
    themeFilesNamed,
    themeIconNames,
    themeKeys,
    type ThemePreview,
    type ThemeReading,
    type ThemeVariant,
} from "./theme.ts";
