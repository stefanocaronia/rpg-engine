// The places an import wrote, put on the map (POS-2): the helper writes a position as the document tells it, 8 km NW of [[Ponte]], and the engine works out the
// point, as write does for the master, whatever the order the pages were written in.
import { changeFields, formatPosition, isEmptyField, joinPageFile, mapOf, type Page, pageFromText, pageNamedQuietly, parsePageReference, readPosition, splitPageFile, type World, worldFolderName } from "../../../pages/index.ts";
import { positionFromWrite } from "../places/index.ts";

/** The pages placed, each file's text by its path from the campaign's folder, and why a position could not be worked out, which stays as it was written. */
export interface PlacesPut
{
    files: Record<string, string>;
    problems: string[];
}

/**
 * Turns the relations of an adventure's places into points, each after the places it starts from, among its own pages alone: on a map of its own, so that they
 * never lie over the places of the campaign it is installed in (POS-8).
 */
export function putPlaces(world: World, written: Record<string, Uint8Array>): PlacesPut
{
    const files: Record<string, string> = {};
    const problems: string[] = [];
    const texts = Object.entries(written).filter(([path]) => path.startsWith(`${worldFolderName}/`) && path.endsWith(".md")).map(([path, bytes]) => [path, new TextDecoder().decode(bytes)] as const);
    let now: World = { ...world, pages: texts.map(([path, text]) => pageFromText(path, text)) };
    let waiting = now.pages.filter((page) => page.type === "place" && !isEmptyField(page.fields.position) && readPosition(page.fields.position) === undefined);

    const put = (page: Page, position: string): void => {
        const file = splitPageFile(files[page.path] ?? new TextDecoder().decode(written[page.path]));
        files[page.path] = joinPageFile({ ...file, frontmatter: changeFields(file.frontmatter, { set: { position } }, page.path) });
        now = { ...now, pages: now.pages.map((other) => (other.path === page.path ? { ...page, fields: { ...page.fields, position } } : other)) };
    };

    while (waiting.length > 0) {
        // One whose places wait for no other, else the first: places that start from each other are told apart by what positionFromWrite says of them.
        const next = waiting.find((page) => !startsFrom(now, page).some((place) => waiting.includes(place))) ?? waiting[0];
        waiting = waiting.filter((page) => page !== next);

        if (mapOf(now, next).root === undefined) {
            problems.push(`${next.path}: its position is on no map of the adventure: write map: own on the place that holds all those with a position, and put it in`);
            continue;
        }

        try {
            const { position, origin } = positionFromWrite(now, next.fields.position, next.name);

            if (origin !== undefined) {
                put(origin, "0 km E, 0 km N");
            }

            put(next, formatPosition(position));
        } catch (error) {
            problems.push(`${next.path}: ${(error as Error).message.replace(" Nothing changed.", "")}`);
        }
    }

    return { files, problems };
}

/** The places a position's relations start from, those that are pages. */
function startsFrom(world: World, page: Page): Page[]
{
    const relations = Array.isArray(page.fields.position) ? page.fields.position : [page.fields.position];
    return relations.flatMap((relation) => {
        const link = /\[\[[^\]]+\]\]/.exec(String(relation))?.[0];
        const place = link === undefined ? undefined : pageNamedQuietly(world, parsePageReference(link).name);
        return place === undefined ? [] : [place];
    });
}
