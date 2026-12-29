// The page that prints an adventure, an entry of its own beside the dashboard's (T-439): it opens from the adventure's row in Settings, in a tab of its own, for
// a campaign for writing alone. It reads the adventure once, and again while the game system's pages are being translated.
import { render } from "preact";
import { readMap, readPrint, readStreets, readView } from "../api.ts";
import { setWriting } from "../kind.ts";
import { startTooltips } from "../shell/tooltip.ts";
import { pageDirection, setLanguage, setSystemWords, t } from "../text.ts";
import { realCity } from "../world/town/real/city.ts";
import type { World } from "./maps.tsx";
import { PrintPage } from "./page.tsx";

// How long before the adventure is read again while its game system is being translated, in milliseconds.
const translatedAgain = 5000;

const root = document.getElementById("app");
setWriting(true);
startTooltips();
// Paper is white.
document.documentElement.dataset.theme = "light";

if (root !== null) {
    await show(root).catch((error: unknown) => {
        document.getElementById("loading")?.remove();
        render(<p class="print-problem" role="alert">{error instanceof Error ? error.message : String(error)}</p>, root);
    });
}

/** Reads what the book is made of and draws it, in the campaign's language. */
async function show(place: HTMLElement): Promise<void>
{
    const overview = await readView();

    if (overview.kind !== "overview" && overview.kind !== "none") {
        throw new Error(t("Only an adventure being written can be printed."));
    }

    await setLanguage(overview.language);
    setSystemWords(overview.words);
    document.documentElement.lang = overview.language ?? "en";
    document.documentElement.dir = pageDirection();
    const world = await readWorld();

    let drawn = "";

    const draw = async (): Promise<void> => {
        const print = await readPrint();
        const read = JSON.stringify(print);

        if (read !== drawn) {
            drawn = read;
            // The name of the file, once saved as a PDF.
            document.title = print.title;
            render(<PrintPage print={print} world={world} />, place);
        }

        if (print.translating !== undefined) {
            drawAgain();
        }
    };

    // A reading that fails, as while the server starts anew, is made again.
    const drawAgain = (): void => void setTimeout(() => void draw().catch(drawAgain), translatedAgain);

    await draw();
}

/** The world map with the streets of its real cities, all here before the book is laid. */
async function readWorld(): Promise<World>
{
    const map = await readMap();
    const cities = await Promise.all((map.real ?? []).map(async ({ town }) => ({ town, streets: await readStreets(town) })));
    return { map, real: new Map(cities.flatMap(({ town, streets }) => (streets === undefined ? [] : [[town, realCity(streets)] as const]))) };
}
