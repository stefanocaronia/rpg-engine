// The loading screen, written into the served page so that it shows at the first drawing, before the page's code: the robot of the page's top, and on the
// master's screen in front of it the master's die of the chat, spinning. No words, as the page's language is not known yet; a screen reader is told the page
// is busy. The page's style sheet draws it (parts/loading.css), the page's code takes it away (shell/loading.ts).
import { join } from "node:path";
import { files } from "../../core/store.ts";

/** The loading screen of the built page in `built`, its pictures inline; nothing where they are missing, as before a build. */
export function loadingHtml(built: string): string
{
    const robot = files().text(join(built, "assets", "master.svg"));
    const die = files().text(join(built, "assets", "loading-die.svg"));

    if (robot === undefined || die === undefined) {
        return "";
    }

    return `<div id="loading" class="loading" aria-hidden="true"><div class="loading-art">\n${robot.trim()}\n<div class="loading-die">\n${die.trim()}\n</div></div></div>`;
}
