// What holds in a place as the Scene shows it: an entry of its environment in the page's language, the states every game knows by their picture.
import { terrainLabel } from "../parts/game-words.ts";
import type { IconName } from "../parts/icons.tsx";
import { phraseLabel } from "../parts/labels.ts";
import { biomeLabel, fabricLabel } from "../parts/map-symbols.ts";
import { foldedText, t } from "../text.ts";

/** An entry as the page shows it: its picture where it has one, its name, which a picture's tooltip says, and its value; no name where the value says it. */
export interface EnvironmentEntry
{
    icon?: IconName;
    name: string;
    value: string;
}

/**
 * An entry of a place's environment in the page's language: the biome, the terrain and the town's fabric, which the engine reads; light, weather, temperature,
 * sound and crowds by their picture, written by the master in English or in the page's language; any other as the master wrote it.
 */
export function environmentEntry(name: string, value: string): EnvironmentEntry
{
    const known = foldedText(name.trim());
    const said = value.trim();

    if (known === "biome") {
        return { name: t("biome"), value: biomeLabel(said)?.toLowerCase() ?? said };
    }

    if (known === "terrain") {
        return { name: "", value: phraseLabel(terrainLabel(said)) };
    }

    const state = states().find((one) => one.names.includes(known));

    if (state === undefined) {
        return { name, value };
    }

    const own = state.values?.[foldedText(said)];
    return { icon: state.icon(foldedText(said)), name: state.name, value: own ?? said };
}

interface State
{
    names: string[];
    name: string;
    icon: (value: string) => IconName;
    values?: Record<string, string>;
}

// Each state by the names a master may give it: the engine's, in English, and the page's own word; the town's fabric by the engine's names of its kinds.
function states(): State[]
{
    const fabrics = ["dense", "sparse", "market", "docks", "industrial", "park", "ruins", "slum"];
    const list: State[] = [
        {
            names: ["light", "lighting"],
            name: t("light"),
            icon: (value) => (["dark", "darkness", foldedText(t("dark"))].includes(value) ? "moon" : "sun"),
            values: { bright: t("bright"), dim: t("dim"), dark: t("dark"), darkness: t("dark") },
        },
        { names: ["weather"], name: t("weather"), icon: () => "weather" },
        { names: ["temperature"], name: t("temperature"), icon: () => "temperature" },
        { names: ["sound", "sounds", "noise"], name: t("sound"), icon: () => "soundOn" },
        { names: ["crowd", "crowds"], name: t("crowd"), icon: () => "party" },
        { names: ["fabric"], name: t("kind of quarter"), icon: () => "town", values: Object.fromEntries(fabrics.map((fabric) => [fabric, fabricLabel(fabric) ?? fabric])) },
    ];
    return list.map((state) => ({ ...state, names: [...state.names, foldedText(state.name)] }));
}
