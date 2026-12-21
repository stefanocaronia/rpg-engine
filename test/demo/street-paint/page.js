// The demo's street paint (GRD-7): its page code draws the campaign's scooter on the place map, over the campaign's strokes, each scooter in one of the
// map's four car paints by its tone. With broken-paint in the page's address it throws, to look at what the map draws in its place.
import { h } from "preact";

/** A scooter from above, front up, on its box of 16 by 36: the wheels, the body in its paint, the seat, the handlebar, the light. */
function Scooter({ material })
{
    if (new URLSearchParams(location.search).has("broken-paint")) {
        throw new Error("the demo's scooter broke on purpose");
    }

    return h(
        "g",
        null,
        h("path", { class: material("ink"), d: "M6 0h4v9h-4zM6 27h4v9h-4z" }),
        h("path", { class: material("bodywork"), d: "M3 10c0 -4 10 -4 10 0v16c0 4 -10 4 -10 0z" }),
        h("path", { class: material("cloth"), d: "M5 16h6v9h-6z" }),
        h("path", { class: material("line"), d: "M1 8h14" }),
        h("path", { class: material("paint"), d: "M6.5 8h3v2h-3z" }),
    );
}

export default { squares: { scooter: Scooter } };
