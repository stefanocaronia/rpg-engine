// The splash's drawings as Windows draws them: the robot and the turning die of the page's loading screen, their SVG written as XAML, so that both are drawn
// from the same files. Only what those two hold is read: shapes filled with a colour, in groups that may give it or hide them.

/** The robot, the same with its eyes shut for a blink, and each frame of the die, each a XAML drawing on a square of `side`, where the SVG's own coordinates hold. */
export interface SplashDrawings
{
    robot: string;
    blinking: string;
    frames: string[];
}

// The side of the robot's drawing, and of a frame of the die, whose centre is at its origin.
const robotSide = 512;
const dieSide = 24;

// How tall an eye is as it shuts, of its own height, as the page's robot blinks (style/parts/top.css).
const shutEye = 0.1;

// The die's colours on the splash, which is of no theme: the loading screen's, as the page of the wait writes them (server/launcher/waiting.ts).
const dieColours = { shade: "#6E4C0C", face: "#F5C63E", edge: "#4268B2", edgeWidth: 0.45 };

/** The drawings of the splash from the loading screen's two files, the robot's and the die's; undefined where one does not read as they are written. */
export function splashDrawings(robot: string, die: string): SplashDrawings | undefined
{
    const shapes = shapesOf(robot, 1);
    const frames = [...die.matchAll(/<g transform="translate\(0 \d+\)">(.*?)<\/g>/gs)].map((found) => frameOf(found[1]));
    return shapes === "" || frames.length === 0 || frames.includes("")
        ? undefined
        : { robot: drawing(0, robotSide, shapes), blinking: drawing(0, robotSide, shapesOf(robot, shutEye)), frames: frames.map((frame) => drawing(-dieSide / 2, dieSide, frame)) };
}

// A drawing keeps its place in its square: a clear ground as large as it, as Windows cuts a drawing to what it paints.
function drawing(from: number, side: number, shapes: string): string
{
    return `<DrawingGroup xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"><GeometryDrawing Brush="Transparent" Geometry="M${from},${from}h${side}v${side}h-${side}Z"/>${shapes}</DrawingGroup>`;
}

// The robot's shapes that show, in their order: a group's colour holds for the shapes in it, and a hidden group hides them; its own die leaves its place to
// the one that turns. Its eyes are `open` as much of their height.
function shapesOf(svg: string, open: number): string
{
    const groups: { fill: string | undefined; hidden: boolean; eyes: boolean; }[] = [{ fill: undefined, hidden: false, eyes: false }];
    let shapes = "";

    for (const [, closing, name, written] of svg.matchAll(/<(\/?)([a-z]+)\b([^>]*)>/g)) {
        const given = attributesOf(written);
        const group = groups.at(-1) ?? { fill: undefined, hidden: true, eyes: false };
        const fill = given.fill ?? group.fill;

        if (name === "g" && closing !== "") {
            groups.pop();
        } else if (name === "g") {
            groups.push({ fill, hidden: group.hidden || given.display === "none", eyes: group.eyes || given.class?.split(" ").includes("robot-eyes") === true });
        } else if (!group.hidden && given.class !== "robot-die" && fill !== undefined && /^#[0-9a-f]{6}$/i.test(fill)) {
            const geometry = geometryOf(name, given, group.eyes ? open : 1);
            shapes += geometry === undefined ? "" : `<GeometryDrawing Brush="${fill}">${`<GeometryDrawing.Geometry>${geometry}</GeometryDrawing.Geometry>`}</GeometryDrawing>`;
        }
    }

    return shapes;
}

// A frame of the die: its faces, each a dark ground under the gold, as light as it is turned to the light, edged by the blue of the screen.
function frameOf(group: string): string
{
    return [...group.matchAll(/<polygon\b([^>]*)>/g)].map(([, written]) => {
        const { class: kind, points = "", "fill-opacity": light = "1" } = attributesOf(written);
        const [start, ...rest] = points.trim().split(/\s+/).filter((point) => /^-?[\d.]+,-?[\d.]+$/.test(point));
        const path = start === undefined ? "" : `M${start}L${rest.join(" ")}Z`;

        if (kind !== "face") {
            return `<GeometryDrawing Brush="${dieColours.shade}" Geometry="${path}"/>`;
        }

        const pen = `<GeometryDrawing.Pen><Pen Brush="${dieColours.edge}" Thickness="${dieColours.edgeWidth}" LineJoin="Round"/></GeometryDrawing.Pen>`;
        return `<GeometryDrawing Geometry="${path}"><GeometryDrawing.Brush><SolidColorBrush Color="${dieColours.face}" Opacity="${number(light)}"/></GeometryDrawing.Brush>${pen}</GeometryDrawing>`;
    }).join("");
}

function geometryOf(name: string, given: Record<string, string | undefined>, tall: number): string | undefined
{
    if (name === "rect") {
        const round = number(given.rx);
        return `<RectangleGeometry Rect="${[given.x, given.y, given.width, given.height].map(number).join(",")}" RadiusX="${round}" RadiusY="${round}"/>`;
    }

    if (name === "circle" || name === "ellipse") {
        return `<EllipseGeometry Center="${number(given.cx)},${number(given.cy)}" RadiusX="${number(given.r ?? given.rx)}" RadiusY="${number(given.r ?? given.ry) * tall}"/>`;
    }

    // Windows reads a path's data as SVG writes it.
    return name === "path" && given.d !== undefined && /^[\w\s.,-]+$/.test(given.d) ? `<PathGeometry Figures="${given.d}"/>` : undefined;
}

function attributesOf(written: string): Record<string, string | undefined>
{
    return Object.fromEntries([...written.matchAll(/([\w-]+)="([^"]*)"/g)].map((found) => [found[1], found[2]]));
}

function number(text: string | undefined): number
{
    const value = Number(text ?? 0);
    return Number.isFinite(value) ? value : 0;
}
