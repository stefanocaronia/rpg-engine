// The master's die of the page's loading screen, as a picture the server writes into the page: the frames of the chat's die, spinning, drawn by its own
// code. A test checks that the picture is still that die; when the die changes, write it again:
//   node --experimental-strip-types test/demo/loading-die.ts
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spinFrames } from "../../src/dashboard/chat/die/motion.ts";

/** Where the picture is, among the page's own. */
export const loadingDiePath = fileURLToPath(new URL("../../src/dashboard/assets/loading-die.svg", import.meta.url));

/** The frames, a fifth of a turn of the die in a column, which the page's style sheet steps through. */
export const loadingDieFrames = 24;

/** The picture, as the file holds it. */
export function loadingDie(): string
{
    return [
        `<svg class="loading-frames" xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 ${String(24 * loadingDieFrames)}" aria-hidden="true">`,
        spinFrames(loadingDieFrames),
        "</svg>",
        "",
    ].join("\n");
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
    writeFileSync(loadingDiePath, loadingDie());
}
