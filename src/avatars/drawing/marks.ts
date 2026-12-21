// The marks of a living drawing (D-662): an id or a class that tells the page which part is a mood's, which blinks and which breathes. Figma writes a
// layer's name as its id and numbers the doubles, so a mark matches a name that is the mark, or the mark followed by _, - or . and anything.
import { type Mood, moods } from "../../core/mood.ts";

/** A mark of a living drawing: a mood's group, the part that blinks, the part that breathes. */
export type DrawingMark = `mood-${Mood}` | "blink" | "breathe";

/** Every mark, the moods' first. */
export const drawingMarks: DrawingMark[] = [...moods.map((mood): DrawingMark => `mood-${mood}`), "blink", "breathe"];

/** The marks an element carries by its id and its classes, each once, in the order of the list. */
export function marksOf(id: string | undefined, classes: string | undefined): DrawingMark[]
{
    const names = [...(id === undefined ? [] : [id]), ...(classes ?? "").split(/\s+/).filter((name) => name !== "")];
    return drawingMarks.filter((mark) => names.some((name) => matches(name, mark)));
}

function matches(name: string, mark: string): boolean
{
    return name === mark || (name.startsWith(mark) && "_-.".includes(name.charAt(mark.length)));
}
