// The maps made ready for a printer. A page of the dashboard draws one map at a time, a book many: each gets names of its own for what its shapes point to.
// And a browser prints a shape filled with a pattern, or a group half seen through, as a picture, large and coarse, once for each: the pattern is drawn
// instead as its own lines, tiled over all the shapes that share it and cut to them, so that a map stays lines, sharp at any size.
const svgNames = "http://www.w3.org/2000/svg";

// How many drawings were made ready: a name for each, whichever of them come and go.
let inked = 0;

/** Makes every drawing of the book ready for paper; once, after it is drawn. */
export function inkMaps(book: HTMLElement): void
{
    // A key's squares take their patterns from the map they are the key of, before it gives them names of its own.
    for (const plan of book.querySelectorAll(".lm-plan")) {
        const map = plan.querySelector<SVGSVGElement>(".lm-svg");

        for (const swatch of plan.querySelectorAll<SVGSVGElement>(".lm-swatch")) {
            if (map !== null && map.dataset.inked === undefined && swatch.dataset.inked === undefined) {
                swatch.dataset.inked = "";
                drawPatterns(swatch, map);
                ownNames(swatch, `p${inked++}`);
            }
        }
    }

    for (const svg of book.querySelectorAll("svg")) {
        if (svg.dataset.inked === undefined && svg.querySelector("[id]") !== null) {
            svg.dataset.inked = "";
            drawPatterns(svg, svg);
            ownNames(svg, `p${inked++}`);
        }
    }
}

/** Gives what a drawing names, as its clips and its curves for words, a name of its own, and points to it there. */
function ownNames(svg: SVGSVGElement, suffix: string): void
{
    const names = new Set([...svg.querySelectorAll("[id]")].map((element) => element.id));
    const own = (name: string): string => `${name}-${suffix}`;

    for (const element of svg.querySelectorAll("*")) {
        for (const { name, value } of [...element.attributes]) {
            const pointed = name === "id"
                ? own(value)
                : value.replace(/url\(#([^)]+)\)/g, (whole, target: string) => (names.has(target) ? `url(#${own(target)})` : whole)).replace(/^#(.+)$/, (whole, target: string) => (names.has(target) ? `#${own(target)}` : whole));

            if (pointed !== value) {
                element.setAttribute(name, pointed);
            }
        }
    }
}

// Past these a pattern stays one, as its tiles would weigh more than its picture.
const mostTiles = 5000;

/** Draws each pattern of a drawing, one of those `source` holds, as its lines over the shapes it fills, after the last of them, and leaves those shapes empty. */
function drawPatterns(svg: SVGSVGElement, source: SVGSVGElement): void
{
    // Together the shapes of one pattern that stand in the same space, whose coordinates mean the same.
    const filled = new Map<string, { pattern: SVGPatternElement; shapes: SVGGraphicsElement[]; }>();

    for (const shape of svg.querySelectorAll<SVGGraphicsElement>("rect, path, polygon, circle, ellipse")) {
        const name = shape.closest("defs, pattern, clipPath, mask") === null ? /url\(["']?#([^"')]+)/.exec(getComputedStyle(shape).fill)?.[1] : undefined;
        const pattern = name === undefined ? null : source.querySelector<SVGPatternElement>(`pattern[id="${CSS.escape(name)}"]`);

        if (pattern !== null) {
            const { a, b, c, d, e, f } = (shape.parentElement as unknown as SVGGraphicsElement).getCTM() ?? new DOMMatrix();
            const key = [pattern.id, a, b, c, d, e, f].join(" ");
            const group = filled.get(key) ?? { pattern, shapes: [] };
            group.shapes.push(shape);
            filled.set(key, group);
        }
    }

    [...filled.values()].forEach(({ pattern, shapes }, index) => drawPattern(svg, pattern, shapes, `${pattern.id}-cut-${index}`));
}

function drawPattern(svg: SVGSVGElement, pattern: SVGPatternElement, shapes: SVGGraphicsElement[], clipName: string): void
{
    const [width, height] = [Number(pattern.getAttribute("width")), Number(pattern.getAttribute("height"))];
    const { left, top, right, bottom } = boxIn(pattern, shapes);
    const [firstColumn, lastColumn, firstRow, lastRow] = [Math.floor(left / width), Math.ceil(right / width), Math.floor(top / height), Math.ceil(bottom / height)];

    if (!((lastColumn - firstColumn) * (lastRow - firstRow) <= mostTiles)) {
        return;
    }

    const clip = make("clipPath", { id: clipName });
    // The pattern's own space and class within the shapes', which its lines take their look from.
    const lines = make("g", { class: pattern.getAttribute("class") ?? "", transform: pattern.getAttribute("patternTransform") ?? "" });

    for (let row = firstRow; row < lastRow; row++) {
        for (let column = firstColumn; column < lastColumn; column++) {
            const tile = make("g", { transform: `translate(${column * width} ${row * height})` });
            tile.append(...[...pattern.children].map((child) => child.cloneNode(true)));
            lines.append(tile);
        }
    }

    const cut = make("g", { "clip-path": `url(#${clipName})` });
    clip.append(...shapes.map(cutShape));
    svg.append(clip);
    cut.append(lines);
    shapes.at(-1)?.after(cut);
    lines.querySelectorAll<SVGElement>("*").forEach(seeThroughInk);
    shapes.forEach((shape) => void (shape.style.fill = "none"));
}

/** The box that holds the shapes, in the pattern's own space. */
function boxIn(pattern: SVGPatternElement, shapes: SVGGraphicsElement[]): { left: number; top: number; right: number; bottom: number; }
{
    const inverse = DOMMatrix.fromMatrix(pattern.patternTransform.baseVal.consolidate()?.matrix ?? new DOMMatrix()).inverse();
    const corners = shapes.map((shape) => shape.getBBox()).flatMap((box) =>
        [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]].map(([x, y]) => inverse.transformPoint({ x, y }))
    );
    const [xs, ys] = [corners.map((corner) => corner.x), corners.map((corner) => corner.y)];
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

/** A shape as a clip takes it: its outline alone. */
function cutShape(shape: SVGGraphicsElement): Node
{
    const copy = shape.cloneNode() as SVGGraphicsElement;
    copy.removeAttribute("class");
    copy.removeAttribute("fill");
    copy.setAttribute("clip-rule", getComputedStyle(shape).fillRule);
    return copy;
}

/** An element half seen through by its own ink rather than as a layer, which a printer gets as a picture. */
function seeThroughInk(element: SVGElement): void
{
    const { opacity } = getComputedStyle(element);

    if (opacity !== "1") {
        element.style.opacity = "1";
        element.style.strokeOpacity = opacity;
        element.style.fillOpacity = opacity;
    }
}

function make(name: string, attributes: Record<string, string>): SVGElement
{
    const element = document.createElementNS(svgNames, name);
    Object.entries(attributes).forEach(([attribute, value]) => element.setAttribute(attribute, value));
    return element;
}
