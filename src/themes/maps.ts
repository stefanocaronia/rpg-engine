// The colours of a theme's maps (D-603): the few a mode names, the paper and the ink first, and every colour of the place's map and of the world's worked out
// of them, as the page's own maps are all of one paper and one ink. Shapes stay the page's: its hatching, its strokes, its letters.
import { contrast, isLight, mix, reading } from "./contrast.ts";

/** The colours a mode names for its maps: the paper and the ink, required, and those that default to something made of them. */
export const mapColourNames = ["paper", "ink", "floor", "things", "water", "land", "roads"] as const;

/** A mode's maps as theme.yaml writes them. */
export type MapColours = { paper: string; ink: string; } & Partial<Record<(typeof mapColourNames)[number], string>>;

/** The colours of the mode itself the maps take: what marks a foe, a danger, what is chosen and the focus. */
type ModeOwn = Record<"low" | "on-low" | "warn" | "gold" | "gold-ink" | "accent" | "ally", string>;

// The page's own colours of the biomes, whose hue a theme's land keeps a little of, so that a forest still tells from a moor.
const biomes = { forest: "#bcd3a8", swamp: "#b3c9b4", moor: "#d9c4d7", hills: "#e3d7a8", mountains: "#cdc5ba", plains: "#e6ebc2", desert: "#f0dfb0", snow: "#f2f5f8", water: "#b5d1ea" };
// The page's own colours of a town's fabrics (CIT-1), each kept a little on a theme's land as the biomes are, and of its trees.
const fabrics = {
    neutral: "#dad2c2",
    dense: "#d7c6a2",
    sparse: "#dfe3bb",
    market: "#e9cf98",
    docks: "#cdc5b6",
    industrial: "#c8bcae",
    park: "#bcd3a8",
    ruins: "#d9ceb8",
    slum: "#d6b996",
};
const tree = "#7d9a68";

// The blue the water has where a theme names none, into its floor; the reds, greens and golds of the page's own maps, for a mark that the mode's does not let read.
const blue = "#5b9bd5";
const reds = ["#b8321f", "#ff9580"];
const greens = ["#1b6b45", "#7cc99a"];
const golds = ["#8a5a00", "#f5c63e"];

/**
 * Every custom property the maps read, by its name without the dashes, worked out of a mode's maps and of its own colours: the floor a little off the paper,
 * what stands on the map in tones of `things`, water in tones of `water`, the land's biomes each a breath of its hue; what marks a foe, a danger or a choice
 * in the mode's colour where it reads on the map, else in the page's own.
 */
export function mapTokens(given: MapColours, own: ModeOwn): Record<string, string>
{
    const { paper, ink } = given;
    const floor = given.floor ?? (isLight(paper) ? mix("#ffffff", paper, 0.3) : mix(ink, paper, 0.08));
    const land = given.land ?? paper;
    const things = given.things ?? mix(ink, floor, 0.3);
    const water = given.water ?? mix(blue, floor, 0.35);
    const roads = given.roads ?? ink;
    // A dark map, of light lines on a dark paper: a veil or a hole is made of the paper, the darker, as on a light map of the ink.
    const night = contrast(paper, "#ffffff") > contrast(ink, "#ffffff");
    const dark = night ? paper : ink;
    const foe = reading(floor, [own.low, ...reds], 3);
    // On a dark map a breath of a biome's pastel hue is a warm stain: half of it there.
    const lands = Object.fromEntries(Object.entries(biomes).map(([biome, hue]) => [biome, mix(hue, land, night ? 0.15 : 0.3)]));
    const street = night ? mix(ink, land, 0.12) : mix("#ffffff", land, 0.6);
    const streetEdge = mix(ink, land, 0.6);
    return {
        // The place's map.
        "map-paper": paper,
        "map-floor": floor,
        "map-grid": mix(ink, floor, 0.2),
        "map-ink": ink,
        "map-wood": things,
        "map-wood-dark": mix(ink, things, 0.3),
        "map-stone": mix(floor, things, 0.5),
        "map-cloth": mix(floor, things, 0.65),
        "map-metal": mix(floor, things, 0.4),
        "map-canopy": mix(floor, things, 0.55),
        "map-mud": mix(floor, things, 0.6),
        "map-water": water,
        "map-deep": mix(ink, water, 0.25),
        "map-wave": mix(ink, water, 0.6),
        "map-glass": mix(floor, water, 0.7),
        "map-pit": mix(dark, floor, 0.6),
        "map-pit-deep": mix(dark, floor, 0.9),
        "map-tuft": mix(ink, floor, 0.55),
        "map-look-swamp": mix(water, floor, 0.18),
        "map-look-moor": mix(things, floor, 0.12),
        "map-look-desert": mix(things, floor, 0.25),
        "map-look-snow": floor,
        "map-look-water": mix(water, floor, 0.4),
        "map-paving": mix(things, floor, 0.15),
        "map-cobble": mix(things, floor, 0.07),
        "map-cobble-edge": mix(ink, floor, 0.3),
        "map-meadow": mix(things, floor, 0.1),
        "map-rock": mix(things, floor, 0.08),
        "map-road": mix(things, floor, 0.35),
        "map-rut": mix(ink, floor, 0.45),
        "map-roof": mix(ink, things, 0.15),
        "map-roof-1": mix(floor, things, 0.75),
        "map-roof-2": mix(ink, things, 0.3),
        "map-awning": mix(floor, things, 0.8),
        "map-wall-under": mix(ink, paper, 0.1),
        "map-shade": mix(ink, paper, 0.4),
        "map-veil": dark,
        // A street's asphalt darker than the floor, the paint on it lighter: on a dark map toward the paper and the ink, as on a light one the other way.
        "map-asphalt": mix(dark, floor, night ? 0.55 : 0.32),
        "map-paint": night ? mix(ink, floor, 0.7) : mix("#ffffff", floor, 0.65),
        // On a dark map the veil hardly dims a floor barely off the paper: the edge of the player's move is drawn in the accent there, the walls' hatching
        // quieter, as a light line on black glares.
        ...(night ? { "map-reach-edge": reading(floor, [own.accent, ink], 3), "map-hatch": mix(ink, paper, 0.55) } : {}),
        // A danger under the ink of its mark: the mode's warning where the ink reads on it, else dimmed into the paper.
        "map-hazard": contrast(ink, own.warn) >= 3 ? own.warn : mix(own.warn, paper, 0.4),
        "map-flame": foe,
        "map-foe": foe,
        "map-on-foe": reading(foe, ["#ffffff", own["on-low"], ink, paper]),
        "map-foe-ring": foe,
        // A package's good mark on a square (API 21), as the mode's friends where it reads on the floor.
        "map-good": reading(floor, [own.ally, ...greens], 3),
        // The map's gold, a lamp's light, the ring of the player's pip, a choice: a mode's dark gold, which reads as words on a light page, is a brown stain on
        // a light map, so lit toward the page's gold there; its edge dark where it must read.
        "map-gold": night || isLight(own.gold) ? own.gold : mix(own.gold, golds[1], 0.3),
        "map-gold-edge": reading(floor, [own["gold-ink"], ...golds], 3),
        "map-accent": reading(floor, [own.accent, ink], 3),
        // The world's map, and wherever the land is named: a chip of the journal, a save, a document's plan.
        "m-land": land,
        "m-ink": ink,
        "m-mark": mix(ink, land, 0.7),
        "map-region": mix(ink, land, 0.85),
        "map-halo": land,
        // The fog a little of the ink on a light map; on a dark one the land a little lit, as a warm ink over black turns brown.
        "map-fog": night ? mix("#ffffff", land, 0.08) : mix(ink, land, 0.15),
        "map-age": mix(dark, land, 0.5),
        "map-way": roads,
        "map-river": mix(ink, water, 0.6),
        "map-river-edge": mix(ink, water, 0.8),
        "map-trail": reading(land, [own.low, ...reds, ink], 3),
        "map-passage": reading(land, [own.accent, ink], 3),
        ...Object.fromEntries(Object.entries(lands).map(([biome, colour]) => [`bio-${biome}`, colour])),
        ...Object.fromEntries(["forest", "swamp", "hills", "mountains", "water"].map((biome) => [`map-edge-${biome}`, mix(ink, lands[biome], 0.6)])),
        // A town's: its fabrics, the ground between its blocks and their edge, the paving of its streets between their edges, a park's trees.
        ...Object.fromEntries(Object.entries(fabrics).map(([fabric, hue]) => [`map-fabric-${fabric}`, mix(hue, land, night ? 0.25 : 0.7)])),
        "map-town-ground": mix(things, land, 0.12),
        "map-block-edge": mix(ink, land, 0.7),
        "map-street": street,
        "map-street-edge": streetEdge,
        // A real town's railway from afar: a pale band with a faint edge, between the paving and its edge.
        "map-rail": mix(streetEdge, street, 0.15),
        "map-rail-edge": mix(streetEdge, street, 0.55),
        "map-tree": mix(tree, land, night ? 0.5 : 0.9),
    };
}
