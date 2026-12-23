// The dice's sets and the coins as the settings show them: a swatch each, and their names.
import { diceLook, texturePath } from "../dice/sets.ts";
import { CoinFace } from "../parts/faces.tsx";
import { DieSwatch } from "../parts/icons.tsx";
import { t } from "../text.ts";

/** A set of dice's d20, in its colours or its grain. */
export function SetSwatch({ value }: { value: string; })
{
    const look = diceLook(value);
    return <DieSwatch body={look.swatch ?? look.body} ink={look.ink} picture={look.finish.texture === undefined ? undefined : texturePath(look.finish.texture)} />;
}

/** What a list's field suggests, as an example. */
export function exampleOf(name: string): string | undefined
{
    const examples: Record<string, string> = {
        lines: t("Add, e.g. spiders"),
        veils: t("Add, e.g. torture"),
        orders: t("Add, e.g. leave one alive"),
        learned: t("Add what you know, e.g. Initiative"),
        author: t("An author's name"),
        style: t("e.g. third person, past tense; more dialogue"),
    };
    return examples[name];
}

/** A design's heads and tails, one before the other, as the player's coins are. */
export function CoinPair({ design }: { design: string; })
{
    return (
        <span class="coin-pair">
            <CoinFace side="heads" design={design} />
            <CoinFace side="tails" design={design} />
        </span>
    );
}

/** A coin's design by its name in the page's language; undefined for one the page does not name. */
export function coinDesignLabel(value: string): string | undefined
{
    const labels: Record<string, string> = {
        sun: t("Sun and moon"),
        crown: t("Crown and tower"),
        rose: t("Rose and skull"),
        planet: t("Planet and comet"),
        gear: t("Gear and lightning"),
        eye: t("Eye and star"),
    };
    return labels[value];
}

/** A coin's metal by its name in the page's language; undefined for one the page does not name. */
export function coinMetalLabel(value: string): string | undefined
{
    const labels: Record<string, string> = { gold: t("Gold"), silver: t("Silver"), copper: t("Copper"), bronze: t("Bronze"), iron: t("Burnished iron") };
    return labels[value];
}

/** A set of dice by its name in the page's language; undefined for one the page does not name. */
export function diceSetLabel(value: string): string | undefined
{
    const labels: Record<string, string> = {
        theme: t("The theme's"),
        ivory: t("Ivory"),
        obsidian: t("Obsidian"),
        ruby: t("Ruby"),
        emerald: t("Emerald"),
        sapphire: t("Sapphire"),
        amethyst: t("Amethyst"),
        "ruby-crystal": t("Crystal ruby"),
        "sapphire-crystal": t("Crystal sapphire"),
        "amethyst-crystal": t("Crystal amethyst"),
        glass: t("Glass"),
        ice: t("Ice"),
        steel: t("Steel"),
        brass: t("Brass"),
        walnut: t("Walnut"),
        ash: t("Ash"),
        marble: t("Marble"),
        onyx: t("Onyx"),
        granite: t("Granite"),
    };
    return labels[value];
}
