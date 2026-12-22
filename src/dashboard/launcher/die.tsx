// A campaign's sign in the launcher's list: a d20 drawn flat, as an icon, in the strong colour of its theme, else in the page's gold; on its bottom corner,
// small and round, the portrait of its player character, where they have one, as an avatar on a group. Seen, never heard: the card says both.
import { useState } from "preact/hooks";
import { MasterDie } from "../chat/die/die.tsx";
import type { ListedCampaign } from "./api.ts";

export function CampaignDie({ campaign, rolling = false }: { campaign: ListedCampaign; rolling?: boolean; })
{
    const [lost, setLost] = useState<string | undefined>(undefined);
    const portrait = campaign.character?.portrait;
    const theme = campaign.colours;
    const colour = theme === undefined ? undefined : { "--die-body": `light-dark(${theme.light.body}, ${theme.dark.body})` };
    return (
        <span class="launcher-die" style={colour} aria-hidden="true">
            {rolling ? <MasterDie motion="think" /> : <DieDrawing />}
            {portrait !== undefined && portrait !== lost && <img class="launcher-portrait" src={portrait} alt="" onError={() => setLost(portrait)} />}
        </span>
    );
}

/** The sign of what is being opened, rolling in its place while the words beside it stay: the campaign's d20, or one of the book's violet for an adventure. */
export function RollingDie({ campaign }: { campaign: ListedCampaign; })
{
    return campaign.kind === "writing"
        ? (
            <span class="launcher-die launcher-book" aria-hidden="true">
                <MasterDie motion="think" />
            </span>
        )
        : <CampaignDie campaign={campaign} rolling />;
}

/** The d20 alone, as the campaigns' heading shows it too. */
export function DieDrawing()
{
    return (
        <svg viewBox="0 0 100 100" focusable="false" aria-hidden="true">
            <polygon class="die-body" points={outline} />
            <path class="die-lines" d={lines} />
        </svg>
    );
}

// The d20 seen face on: a hexagon, the face of the 20 in its middle, and the edges from its corners to the hexagon's.
const outline = "50,4 90,27 90,73 50,96 10,73 10,27";
const lines = "M50 26L27 66H73Z M50 4V26 M10 27L50 26L90 27 M10 73L27 66 M90 73L73 66 M27 66L50 96L73 66";
