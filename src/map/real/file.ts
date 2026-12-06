// The file of a real region (CIT-10, CIT-11): what OpenStreetMap gave for it and nothing else. For a city, the place searched for its centre and where it is,
// the answers of the geocoder by what was searched, those that found nothing too; for a city or a quarter, its extract. Compact: a line of the file for each line
// of the map, its points flat.
import { z } from "zod";
import { type Extract, realKinds } from "./extract.ts";
import { cleanName } from "./names.ts";
import type { LatLon } from "./projection.ts";
import type { Found } from "./requests.ts";

/** What the file of a real region holds. */
export interface RealFile
{
    /** For a city, the place its `real` names, as searched for its centre. */
    real?: string;
    /** For a city, its centre, where the metres of its lines start; for a quarter, its city's. */
    anchor?: LatLon;
    /** What the geocoder answered, by the text searched in comparable letters; an empty list when it found nothing. */
    searches: Record<string, Found[]>;
    extract?: Extract;
}

/** The text of a real region's file: JSON, the lines of its extract one to a row, their points flat. */
export function realFileText(file: RealFile): string
{
    const { extract, ...head } = file;
    const { lines, ...about } = extract ?? { lines: [] };
    const top = JSON.stringify({ format: 1, ...head, ...(extract === undefined ? {} : { extract: about }) }, null, 2);
    const rows = lines.map((line) =>
        JSON.stringify({
            kind: line.kind,
            ...(line.name === undefined ? {} : { name: line.name }),
            ...(line.id === undefined ? {} : { id: line.id }),
            ...(line.closed ? { closed: true } : {}),
            ...(line.hole === true ? { hole: true } : {}),
            points: line.points.flatMap((point) => [point.east, point.north]),
        })
    );
    return extract === undefined ? `${top}\n` : `${top.slice(0, -2)},\n  "lines": [\n${rows.map((row) => `    ${row}`).join(",\n")}\n  ]\n}\n`;
}

/** A real region's file as its text reads; throws, saying what is wrong, when it is not one. */
export function readRealFile(text: string): RealFile
{
    const read = fileSchema.safeParse(JSON.parse(text));

    if (!read.success) {
        throw new Error(`it is not the file of a real region: ${z.prettifyError(read.error)}`);
    }

    const { extract, lines, searches, real, anchor } = read.data;
    const clean = Object.fromEntries(
        Object.entries(searches).map(([key, places]) => [key, places.map(({ name, kind, at, ...rest }): Found => ({ name, kind, at, ...givenParts(rest) }))]),
    );
    const file: RealFile = { searches: clean, ...(real === undefined ? {} : { real }), ...(anchor === undefined ? {} : { anchor }) };
    return extract === undefined ? file : {
        ...file,
        extract: {
            ...extract,
            lines: (lines ?? []).map((line) => ({
                kind: line.kind,
                ...(line.name === undefined ? {} : { name: line.name }),
                ...(line.id === undefined ? {} : { id: line.id }),
                closed: line.closed === true,
                ...(line.hole === true ? { hole: true } : {}),
                points: Array.from({ length: line.points.length / 2 }, (_, index) => ({ east: line.points[2 * index], north: line.points[2 * index + 1] })),
            })),
        },
    };
}

/** The parts of a place found that the file gives, without those it leaves out. */
function givenParts(parts: Record<string, string | undefined>): Record<string, string>
{
    return Object.fromEntries(Object.entries(parts).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

const latLon = z.object({ lat: z.number(), lon: z.number() });
const point = z.object({ east: z.number(), north: z.number() });
// Names read back clean too, as a file may be changed by hand.
const placeName = z.string().transform((value) => cleanName(value) ?? "?");
const optionalName = z.string().optional().transform(cleanName);
const found = z.object({ name: placeName, kind: placeName, street: optionalName, number: optionalName, at: latLon, level: optionalName, within: optionalName });

const fileSchema = z.object({
    format: z.literal(1),
    real: z.string().optional(),
    anchor: latLon.optional(),
    searches: z.record(z.string(), z.array(found)).default({}),
    extract: z.object({
        credit: z.string(),
        license: z.string(),
        link: z.string(),
        source: z.string(),
        build: z.string(),
        schema: z.string(),
        built: z.string(),
        date: z.string(),
        anchor: latLon,
        around: point,
        radius: z.number().positive(),
        detail: z.enum(["all", "main"]),
        bounds: z.object({ south: z.number(), west: z.number(), north: z.number(), east: z.number() }),
        zoom: z.number().int(),
    }).optional(),
    lines: z.array(z.object({
        kind: z.enum(realKinds),
        name: optionalName,
        id: z.number().optional(),
        closed: z.boolean().optional(),
        hole: z.boolean().optional(),
        points: z.array(z.number()).refine((numbers) => numbers.length >= 4 && numbers.length % 2 === 0, "a line has two points or more, each east and north"),
    })).optional(),
});
