// A theme as the player sees it before wearing it (D-640): its preview, or a page of its colours in miniature.
import { useState } from "preact/hooks";
import type { PreviewByMode, VariantSample } from "../data.ts";
import { usePrefChange } from "../shell/prefs.ts";
import { shownTheme } from "../shell/theme.ts";

/**
 * A theme's preview in the mode the page shows, else in the other, 16:10, cut to fill; where it gives none, or it does not load, a page drawn in its colours:
 * "page" draws it in the page's own, as for Lantern; nothing without a sample, as for a theme of the catalog.
 */
export function ThemePicture({ preview: previews, sample }: { preview?: PreviewByMode | undefined; sample?: Record<"light" | "dark", VariantSample> | "page" | undefined; })
{
    // Drawn again when the mode changes, wherever the picture stands.
    usePrefChange();
    const [failed, setFailed] = useState<string | undefined>(undefined);
    const mode = shownTheme();
    const preview = mode === "dark" ? previews?.dark ?? previews?.light : previews?.light ?? previews?.dark;
    return preview !== undefined && failed !== preview
        ? <img class="theme-picture" src={preview} alt="" loading="lazy" decoding="async" onError={() => setFailed(preview)} />
        : sample === undefined
        ? null
        : <ThemeSample sample={sample === "page" ? undefined : sample[mode]} />;
}

/**
 * A page in miniature, in a theme's four colours: its paper as the ground, a head with the name in the accent and a mark in gold, tabs, a card of lines with
 * a gold button and a column of rows beside it.
 */
function ThemeSample({ sample }: { sample?: VariantSample | undefined; })
{
    // Each shape names its colour as a class too, which the page fills from its own tokens where no sample is given.
    const paint = (colour: keyof VariantSample): { class: string; fill?: string; } => ({ class: colour, ...(sample === undefined ? {} : { fill: sample[colour] }) });
    const card = { class: "card", ...(sample === undefined ? {} : { fill: sample.ink, stroke: sample.ink }), "fill-opacity": 0.05, "stroke-opacity": 0.25, "stroke-width": 0.8 };
    const line = (x: number, y: number, width: number) => <rect {...paint("ink")} x={x} y={y} width={width} height="2.6" rx="1.3" opacity="0.5" />;
    return (
        <svg class={sample === undefined ? "theme-picture theme-sample own" : "theme-picture theme-sample"} viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <rect {...paint("paper")} width="160" height="100" />
            <circle {...paint("gold")} cx="15" cy="13" r="7" />
            <rect {...paint("accent")} x="27" y="7.5" width="46" height="6" rx="2" />
            {line(27, 16.5, 24)}
            <rect {...paint("accent")} x="8" y="27" width="18" height="2.6" rx="1.3" />
            {line(31, 27, 16)}
            {line(52, 27, 20)}
            <rect {...paint("ink")} y="33" width="160" height="0.8" opacity="0.2" />
            <rect {...card} x="8" y="40" width="94" height="52" rx="4" />
            <rect {...paint("accent")} x="14" y="47" width="38" height="5" rx="1.5" />
            {line(14, 57, 80)}
            {line(14, 63, 70)}
            {line(14, 69, 76)}
            <rect {...paint("gold")} x="14" y="78" width="28" height="8" rx="4" />
            <rect {...card} x="46" y="78" width="22" height="8" rx="4" />
            <rect {...card} x="108" y="40" width="44" height="52" rx="4" />
            <circle {...paint("accent")} cx="117" cy="50" r="4" />
            {line(124, 48.7, 22)}
            <circle {...paint("gold")} cx="117" cy="62" r="4" />
            {line(124, 60.7, 17)}
            <circle {...paint("ink")} cx="117" cy="74" r="4" opacity="0.35" />
            {line(124, 72.7, 20)}
            <rect {...paint("accent")} x="114" y="83" width="32" height="3" rx="1.5" />
        </svg>
    );
}
