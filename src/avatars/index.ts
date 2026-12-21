// The game master's avatars (D-662): packages of data alone installed on this computer, copied or linked for their author, read and checked here; a living
// drawing held to an allow-list and sent to the page as data, never as markup; the engine's own robot; a new avatar's template.
export { type Avatar, avatarFileName, avatarFilesNamed, avatarFilesServed, type AvatarReading, type LivingAvatar, type PicturesAvatar, readAvatar } from "./avatar.ts";
export { animationTags, type Drawing, drawingAttributes, type DrawingChild, type DrawingMark, drawingMarks, type DrawingNode, type DrawingReading, drawingSent, drawingTags, readDrawing, sentAttributes, styleKey } from "./drawing/index.ts";
export { avatarId, type InstalledAvatar, installedAvatar, installedAvatars, isAvatarId, robotAvatar, robotFolder, robotId } from "./installed.ts";
export { pictureSize } from "./pictures.ts";
export { type AvatarForm, avatarTemplate } from "./template.ts";
