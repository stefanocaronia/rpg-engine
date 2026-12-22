// The loading screen, written into the served page so that it shows at the first drawing, before the page's code: the robot of the page's top, and on the
// master's screen in front of it the master's die of the chat, spinning. No words, as the page's language is not known yet; a screen reader is told the page
// is busy. The page's style sheet draws it (parts/loading.css), the page's code takes it away (shell/loading.ts). A campaign whose master is another avatar
// (D-662) shows its neutral picture over the die, or, for a living drawing, which only the page's code builds, the die alone: never the robot that then changes.
import { join } from "node:path";
import { files } from "../../core/store.ts";

/** What the loading screen shows of an avatar other than the robot: a picture the server serves, or the die alone. */
export type LoadingAvatar = { picture: string; } | "die";

/** The loading screen of the built page in `built`, its pictures inline; nothing where they are missing, as before a build. */
export function loadingHtml(built: string, avatar?: LoadingAvatar): string
{
    const pictures = loadingPictures(built);

    if (pictures === undefined) {
        return "";
    }

    const { robot, die } = pictures;
    const spinning = `<div class="loading-die">\n${die.trim()}\n</div>`;
    const art = avatar === undefined
        ? `<div class="loading-art">\n${robot.trim()}\n${spinning}</div>`
        : avatar === "die"
        ? `<div class="loading-art alone">\n${spinning}</div>`
        : `<div class="loading-art picture"><img class="loading-avatar" src="${attribute(avatar.picture)}" alt="">\n${spinning}</div>`;
    return `<div id="loading" class="loading" aria-hidden="true">${art}</div>`;
}

/** The two pictures of the loading screen, the robot's and the die's, as SVG, from the built page; undefined where one is missing. */
export function loadingPictures(built: string): { robot: string; die: string; } | undefined
{
    const robot = files().text(join(built, "assets", "master.svg"));
    const die = files().text(join(built, "assets", "loading-die.svg"));
    return robot === undefined || die === undefined ? undefined : { robot, die };
}

/** A text as an attribute's value between double quotes. */
function attribute(text: string): string
{
    return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
