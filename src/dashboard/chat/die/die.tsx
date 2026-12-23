// The master's die in the line of what they do (T-403): it moves by what the master does, passing from one motion to the next from where it is; still for who
// asks for less motion. Waiting for the player it hops, and stops while they write.
import { useEffect, useRef } from "preact/hooks";
import type { TurnMotion } from "../turn.ts";
import { facesInSight, grounded, hopAt, multiply, nextMotion, restingTurn, turnBy } from "./motion.ts";
import type { DieMotion, Turn } from "./motion.ts";

// How long the die rests before it hops again, once the player's words are gone.
const hopAgain = 2000;

// The least between two drawings of the die, in milliseconds: on a faster screen the eye sees no more, and each costs the page.
const frameLeast = 12.5;

/** The die, moving as `motion` says; `quiet` holds a waiting die on the ground. */
export function MasterDie({ motion, quiet = false }: { motion: TurnMotion; quiet?: boolean; })
{
    const drawn = useRef<SVGGElement>(null);
    const wanted = useRef(motion);
    const still = useRef(quiet);
    const restart = useRef(false);
    wanted.current = motion;

    // The words gone, the die waits a moment before it calls again.
    useEffect(() => {
        restart.current = still.current && !quiet;
        still.current = quiet;
    }, [quiet]);

    useEffect(() => {
        const group = drawn.current;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)");
        let turn: Turn = restingTurn;
        let shown: DieMotion = wanted.current;
        let since = 0;
        let last = performance.now();
        let frame = 0;
        const sides = group === null ? [] : diceSides(group);

        const draw = (): void => {
            if (group === null) {
                return;
            }

            const hop = shown === "wait" && !reduced.matches ? hopAt(since) : undefined;
            const inSight = facesInSight(turn);
            sides.forEach(({ shade, face }, index) => {
                const { points, lit } = inSight[index] ?? { points: "", lit: "0" };
                shade.setAttribute("points", points);
                face.setAttribute("points", points);
                face.setAttribute("fill-opacity", lit);
            });
            group.setAttribute("transform", hop === undefined ? "" : `translate(0 ${(-hop).toFixed(2)})`);
        };

        const tick = (now: number): void => {
            frame = requestAnimationFrame(tick);

            if (now - last < frameLeast) {
                return;
            }

            const passed = reduced.matches ? 0 : Math.min(now - last, 100);
            last = now;
            const next = nextMotion(shown, wanted.current, since);

            let changed = next !== shown;

            if (changed) {
                shown = next;
                since = next === "wait" ? -hopAgain : 0;
            }

            if (shown === "wait" && restart.current) {
                restart.current = false;
                since = -hopAgain;
            }

            // A quiet die finishes its hop, then stays on the ground.
            const moves = passed > 0 && !(shown === "wait" && still.current && grounded(since));

            if (moves) {
                turn = multiply(turnBy(shown, since, since + passed), turn);
                since += passed;
                changed = true;
            }

            if (changed) {
                draw();
            }
        };

        draw();
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, []);

    return (
        <svg class="master-die" viewBox="-12 -12 24 24" aria-hidden="true">
            <g ref={drawn} />
        </svg>
    );
}

/**
 * The polygons of the die, kept from one drawing to the next, which moves only their points: new ones at each would have the browser look at the whole page
 * again. A d20 never shows more than half its faces. Solid ones, from the die's shade to its colour by how much light they take: the shade under, the colour
 * over it, so that a light ground never shows through. Attributes only, as the page allows no inline style.
 */
function diceSides(group: SVGGElement): { shade: SVGPolygonElement; face: SVGPolygonElement; }[]
{
    const polygon = (kind: string): SVGPolygonElement => {
        const made = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        made.setAttribute("class", kind);
        return made;
    };

    const sides = Array.from({ length: 10 }, () => ({ shade: polygon("shade"), face: polygon("face") }));
    group.replaceChildren(...sides.flatMap(({ shade, face }) => [shade, face]));
    return sides;
}
