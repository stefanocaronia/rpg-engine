// What the dashboard's map draws (D-318, POS-7, CIT-1): a symbol for each kind of place, a colour and marks for each biome of a region, the look of each fabric
// of a built one; any other value is drawn neutral.

/** The kinds of place the map has a symbol for, the largest first. */
export const placeKinds = [
    "city",
    "town",
    "village",
    "castle",
    "tower",
    "ruin",
    "temple",
    "shrine",
    "inn",
    "farm",
    "mill",
    "port",
    "bridge",
    "ford",
    "crossroads",
    "cave",
    "mine",
    "peak",
    "camp",
    "gate",
    "square",
    "shop",
    "hall",
    "station",
    "house",
] as const;

/** The kinds of place a town has (POS-7): the last of the kinds above, named to who writes a place inside a built region. */
export const townKinds: readonly string[] = ["gate", "square", "shop", "hall", "station", "house"];

/**
 * The kinds of things a place's map draws, each its own way (D-325, GRD-2): walls and ground, ways and passages, water and rough ground, nature, furniture,
 * the town; any other is drawn neutral.
 */
export const squareKinds = [
    "wall",
    "rock",
    "floor",
    "ground",
    "road",
    "sidewalk",
    "asphalt",
    "crossing",
    "door",
    "open-door",
    "secret-door",
    "opening",
    "window",
    "low-wall",
    "hedge",
    "fence",
    "stairs",
    "ladder",
    "trapdoor",
    "pit",
    "cliff",
    "bridge",
    "shallow-water",
    "deep-water",
    "mud",
    "rubble",
    "brush",
    "tree",
    "rocks",
    "pillar",
    "statue",
    "fire",
    "hearth",
    "well",
    "fountain",
    "table",
    "seat",
    "counter",
    "bed",
    "shelf",
    "barrel",
    "crate",
    "altar",
    "machine",
    "vehicle",
    "car",
    "tent",
    "stall",
    "lamp",
    "post",
    "grate",
    "building",
    "hazard",
    "mark",
] as const;

/** The biomes the map colours a region with. */
export const biomes = ["forest", "swamp", "moor", "hills", "mountains", "plains", "desert", "snow", "water"] as const;

/** How a built region and what it holds can be made (CIT-1): the fabrics the map draws, as a town's blocks. */
export const fabrics = ["dense", "sparse", "market", "docks", "industrial", "park", "ruins", "slum"] as const;

/** The kinds of a town's ways the map draws (CIT-4): roads like the others, travelled as the game system says, else as a road. */
export const streetKinds = ["avenue", "street", "alley", "canal", "stairs"] as const;

/** The kinds of a passage between levels the page names and draws (LVL-3): roads like the others, travelled as the game system says, else as a road. */
export const levelPassageKinds = ["stairs", "staircase", "ladder", "lift", "elevator", "trapdoor", "hatch"] as const;

/**
 * The engine's ground and structures (GRD-7), closed: the page draws each by its neighbours, and a game never adds or redraws one; the other square kinds are
 * things, each a drawing in its own box.
 */
export const groundKinds: readonly string[] = [
    "wall",
    "rock",
    "floor",
    "ground",
    "road",
    "door",
    "open-door",
    "secret-door",
    "opening",
    "window",
    "shallow-water",
    "deep-water",
    "mud",
    "rubble",
    "brush",
    "sidewalk",
    "asphalt",
    "crossing",
];

/** The engine's things (GRD-7): the square kinds that are not ground or a structure. */
export const thingKinds: readonly string[] = squareKinds.filter((kind) => !groundKinds.includes(kind));

/** The size of the engine's things that have one (GRD-7), in metres: across, and along from its front at the top. */
export const thingSizes: Readonly<Record<string, { width: number; length: number; }>> = { car: { width: 2, length: 4.5 } };

/** The map's materials a stroke of a drawing names (GRD-7), never a colour: line is a stroke without a fill; bodywork, a car's paint, one of four from one thing to the next. */
export const drawMaterials = ["wood", "dark-wood", "stone", "metal", "cloth", "glass", "paint", "leaf", "water", "fire", "paper", "ink", "line", "bodywork"] as const;
