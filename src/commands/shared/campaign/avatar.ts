// The default avatar of the game master the campaign's game system names (D-662): an avatar's repository, found among those installed on this computer by
// where it came from; the engine's robot where it is not installed.
import type { InstalledAvatar } from "../../../avatars/index.ts";
import type { Context } from "../../../core/context.ts";
import { avatarsHere, isSameSource, unpackedSource } from "../packages/unpacked.ts";
import { campaignSystem } from "./world.ts";

/** The installed avatar the campaign's game system names as its default, when it passes its checks; undefined when it names none or it is not here. */
export function systemDefaultAvatar(root: string, context: Context): InstalledAvatar | undefined
{
    const link = campaignSystem(root, context)?.avatar;
    return link === undefined ? undefined : avatarsHere(context).find((one) => one.avatar !== undefined && isSameSource(unpackedSource(one.entry), link));
}
