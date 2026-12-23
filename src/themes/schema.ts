import { z } from "zod";

/** The two looks of the page; a theme gives both. */
export const themeModes = ["light", "dark"] as const;

/** One of the two looks of the page. */
export type ThemeModeName = (typeof themeModes)[number];

/** The colours each mode must give: the page's ground, the cards', lines, text, softer text, the accent, the strong colour and its text, friends and danger. */
export const requiredColours = ["paper", "panel", "rule", "ink", "muted", "accent", "gold", "on-gold", "ally", "low"] as const;

/**
 * The colours a mode may give, else the page derives them from the others: the main action's button and the player's dice, with their words, are the strong
 * colour's unless a theme gives them apart.
 */
const optionalColours = ["panel-2", "float", "gold-ink", "warn", "on-low", "action", "on-action", "dice", "on-dice"] as const;

export type ColourName = (typeof requiredColours)[number] | (typeof optionalColours)[number];

/** The master robot's colours a mode may give, each the page's hook of its name: its body, trim, face's screen and face, and the screen it holds and its shade. */
export const robotColours = ["robot-body", "robot-trim", "robot-display", "robot-face", "robot-screen", "robot-screen-shade"] as const;

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, { error: "write it as #rrggbb" }).transform((value) => value.toLowerCase());

const fileName = z.string().min(1);

const texture = z.object({ picture: fileName, fit: z.enum(["tile", "cover"]).optional() }).strict();

// The keys of a mode that are a colour and that it may leave out: those the page derives, and those of the hooks.
const optionalColourKeys = {
    ...Object.fromEntries(optionalColours.map((name) => [name, colour.optional()])) as Record<(typeof optionalColours)[number], z.ZodOptional<typeof colour>>,
    "title-glow": z.union([z.literal("none"), colour]).optional(),
    "card-edge": colour.optional(),
    "bar-edge": z.union([z.literal("none"), colour]).optional(),
    "card-grain": colour.optional(),
    shadow: colour.optional(),
    "portrait-frame": colour.optional(),
    bar: colour.optional(),
    // The inks its pictures are drawn in, where they are SVGs that draw in currentColor: the page's texture, the top's, and the head's picture, which may
    // draw in a second one, written var(--ink-2).
    "page-ink": colour.optional(),
    "bar-ink": colour.optional(),
    "head-ink": colour.optional(),
    "head-ink-2": colour.optional(),
    // The master's robot, in every picture of it.
    ...Object.fromEntries(robotColours.map((name) => [name, colour.optional()])) as Record<(typeof robotColours)[number], z.ZodOptional<typeof colour>>,
};

// The colours a mode gives its maps (D-603): the paper and the ink, and those worked out of them unless it gives them.
const mapsSchema = z.object({ paper: colour, ink: colour, floor: colour.optional(), things: colour.optional(), water: colour.optional(), land: colour.optional(), roads: colour.optional() }).strict();

const modeSchema = z.object({
    ...Object.fromEntries(requiredColours.map((name) => [name, colour])) as Record<(typeof requiredColours)[number], typeof colour>,
    ...optionalColourKeys,
    maps: mapsSchema.optional(),
    "page-texture": texture.optional(),
    "bar-texture": texture.optional(),
    "head-picture": texture.optional(),
}).strict();

// What a variant gives over a mode: any of its colours, and nothing else, so that it changes no picture, face or shape.
const variantModeSchema = z.object({
    ...Object.fromEntries(requiredColours.map((name) => [name, colour.optional()])) as Record<(typeof requiredColours)[number], z.ZodOptional<typeof colour>>,
    ...optionalColourKeys,
    maps: mapsSchema.partial().optional(),
}).strict();

const shapes = ["rounded", "square", "pill", "cut"] as const;

export const themeSchema = z.object({
    name: z.string().min(1),
    version: z.union([z.string().min(1), z.number()]).transform(String).optional(),
    // The lowest rpg-engine that reads it, such as "0.22": checked as it is installed.
    engine: z.string({ error: 'engine is written in quotes, as engine: "0.22": without them YAML reads 0.30 as the number 0.3' }).regex(/^\d+(\.\d+){0,2}$/, 'engine is the lowest rpg-engine version, such as "0.22", not a range').optional(),
    fonts: z.array(
        z.object({
            family: z.string().regex(/^[\p{L}\p{N} _-]+$/u, { error: "letters, numbers, spaces and hyphens alone" }),
            file: fileName,
            weight: z.union([z.number().int().min(1).max(1000), z.string().regex(/^\d{1,4}( \d{1,4})?$/, { error: "a weight, or two for a variable face, such as 100 900" })]).optional(),
            license: fileName,
        }).strict(),
    ).optional(),
    "text-font": z.string().min(1).optional(),
    "title-font": z.string().min(1).optional(),
    "story-font": z.string().min(1).optional(),
    // The size of the story's letters, in the chat, the scene's line and the book, as a share of the page's own: 1 is the page's.
    "story-size": z.number().min(0.85, { error: "the story's letters as a share of the page's own, from 0.85 to 1.4" }).max(1.4, { error: "the story's letters as a share of the page's own, from 0.85 to 1.4" }).optional(),
    "number-font": z.enum(["text", "title"]).optional(),
    corners: z.number().min(0).max(16, { error: "a card's corner in pixels, from 0 to 16" }).optional(),
    titles: z.object({ case: z.enum(["as-written", "capitals", "small-capitals"]).optional(), spacing: z.number().min(-0.02).max(0.15).optional() }).strict().optional(),
    cards: z.object({
        "inner-line": z.enum(["none", "solid", "dashed", "dotted"]).optional(),
        ornament: fileName.optional(),
        corner: z.enum(["round", "cut", "notch", "scoop"]).optional(),
        texture: texture.optional(),
    }).strict().optional(),
    buttons: z.object({ shape: z.enum(shapes).optional() }).strict().optional(),
    tabs: z.object({ shape: z.enum(["underline", ...shapes]).optional() }).strict().optional(),
    bars: z.object({ shape: z.enum(["rounded", "square", "slanted"]).optional() }).strict().optional(),
    pips: z.object({ shape: z.enum(["round", "square", "slanted"]).optional() }).strict().optional(),
    shadows: z.enum(["soft", "sharp", "none", "glow"]).optional(),
    papers: z.object({ maps: colour.optional(), documents: colour.optional() }).strict().optional(),
    portraits: z.object({ shape: z.enum(["round", "rounded", "square", "cut"]).optional(), frame: z.enum(["none", "thin", "thick", "double"]).optional() }).strict().optional(),
    style: fileName.optional(),
    // A file alone is the picture of both modes; one for each, either may be missing.
    preview: z.union([
        fileName,
        z.object({ light: fileName.optional(), dark: fileName.optional() }).strict().refine((given) => given.light !== undefined || given.dark !== undefined, {
            error: "give the picture of one mode at least, as preview: { dark: preview-dark.png, light: preview-light.png }",
        }),
    ]).optional(),
    icons: z.record(z.string(), fileName).optional(),
    light: modeSchema,
    dark: modeSchema,
    variants: z.array(z.object({ name: z.string().trim().min(1), light: variantModeSchema.optional(), dark: variantModeSchema.optional() }).strict()).optional(),
}).strict();

/** The colours of a mode as written: its own, or a variant's over them. */
export type ThemeData = z.infer<typeof themeSchema>;

export type ModeColours = Omit<z.infer<typeof modeSchema>, "page-texture" | "bar-texture" | "head-picture">;

/** Every key a theme.yaml may give, by its path, as cards.texture.fit or light.paper: what a theme's template must show. */
export function themeKeys(): string[]
{
    return keysOf(themeSchema, "");
}

/** A zod issue of theme.yaml as a line: where, and what to write. */
export function issueText(issue: z.core.$ZodIssue): string
{
    const place = issue.path.map(String).join(".");
    const keys = issue.code === "unrecognized_keys" ? issue.keys : [];

    if (keys.length > 0) {
        const unknown = `${place === "" ? "" : `${place}: `}unknown ${keys.length === 1 ? "key" : "keys"} ${keys.map((key) => `"${key}"`).join(", ")}`;
        return /^variants\.\d+\./.test(place) ? `${unknown}; a variant gives colours of the mode alone, never a picture, a face or a shape` : `${unknown}; see what a theme gives in the game systems' guide`;
    }

    const missing = issue.code === "invalid_type" && /received undefined/.test(issue.message);
    const said = missing ? themeModes.includes(place as ThemeModeName) ? "missing; a theme gives both the light and the dark page" : "missing" : issue.message;
    return `${place}: ${said}`;
}

/** The keys of a part of the schema and of the parts inside it, each written from the top. */
function keysOf(schema: z.ZodType, before: string): string[]
{
    const inner = schema instanceof z.ZodOptional ? schema.unwrap() : schema;
    const object = inner instanceof z.ZodArray ? inner.element : inner;
    return object instanceof z.ZodObject ? Object.entries(object.shape as Record<string, z.ZodType>).flatMap(([key, value]) => [`${before}${key}`, ...keysOf(value, `${before}${key}.`)]) : [];
}
