// Where the dice are shown (D-278): a three.js scene over the page, with a light, the dice's shadows on an invisible floor, and the dice of make-dice.py in the
// set chosen in Settings, by default the theme's (D-279, D-348, D-352): resin, metal mirroring a room made on the spot, wood or stone with its grain. The coins
// of the same materials, or of the metal chosen (D-526 (1)).
import * as THREE from "three";
import { shownTheme } from "../shell/theme.ts";
import { makeBrand } from "./brand.ts";
import { burnAway } from "./burn.ts";
import { celebrate, type Effect, embers, type Glow, keepLit, lightNumbers, type Showing } from "./celebration.ts";
import { makeFraming } from "./framing.ts";
import { type GoingOut, goOut } from "./going-out.ts";
import { makeMaterials } from "./materials.ts";
import { coinKind, type NumberPlace, type Turn, type Vector } from "./models.ts";
import { makePrimer } from "./priming.ts";
import { coinOf, type DiceLook, diceLook } from "./sets.ts";
import type { Tray } from "./throw.ts";

// A die that does not count, as the lower of two d20 with advantage, goes out, whatever its set: its colour gone and darker, its body to a third of its
// light, its ink to some half, still read; never lighter, which on a dark die would look picked (D-348, D-538).
const dimmedBody = 0.35;
const dimmedInk = 0.55;
// The red the numbers of a die taken away turn, on every set and theme: on a light die and on a dark one.
const taking = "#e8402c";
// What draws a surface's depth alone, unseen: behind it nothing of the same thing is drawn.
const nearestOnly = new THREE.MeshBasicMaterial({ colorWrite: false });

/** Where a die is shown, and how it is turned. */
export interface Pose
{
    position: Vector;
    quaternion: Turn;
}

/**
 * The dice on the page: put them, show them in their poses, dim one that does not count, celebrate one that shows its highest face, put out one that shows its
 * lowest; a tray the size of the window.
 */
export interface Stage
{
    tray: Tray;
    /** Puts dice of these kinds, by the meshes given for each kind, in the look given, by default the player's set; the coins as the player chose, or as the dice given. */
    place(kinds: string[], looks: Map<string, THREE.Object3D>, look?: DiceLook): void;
    /**
     * Leaves the window's foot, this many pixels tall, to the plate of the throw, and its head to the page's header: no die lies under them (D-366); `tight`,
     * the dice keep under the head even where that leaves them less room than a tray, at least a die's (D-461).
     */
    cover(foot: number, head: number, tight?: boolean): void;
    show(poses: (Pose | undefined)[]): void;
    /** Sets a die that does not count aside: gone out a moment, darker, then burnt away, or faded at once when shown instant (D-358). */
    dim(die: number, instant: boolean): void;
    /** Celebrates a die that shows its highest face: a halo and sparks around it, and that number lit as a brand (D-363, T-593). */
    celebrate(die: number, number: NumberPlace, showing: Showing): void;
    /** Puts out a die that shows its lowest face, ash until the dice go, but for the number it shows (T-335). */
    putOut(die: number, number: NumberPlace, instant: boolean): void;
    /** Lights the number a die put out shows now, as it lands again. */
    relight(die: number, number: NumberPlace): void;
    /**
     * Marks a die whose last throw is taken away, as one that implodes: its numbers turned red and lit, and kept so until the dice go; one put out has the
     * number it shows lit red already.
     */
    subtract(die: number, instant: boolean): void;
    hide(): void;
    resize(): void;
}

// Chrome on Windows makes the shaders through Direct3D, whose compiler notes that a sum of 1 and a tiny number is not exact (X4122): three.js says it as a
// warning for every die that mirrors the room, the coin and the metal and stone sets. Those notes alone stay out of the console; three.js says the rest.
THREE.setConsoleFunction((kind, message, ...more: unknown[]) => {
    const noted = kind === "warn" && message === "THREE.WebGLProgram: Program Info Log:"
        && more.every((part) => typeof part === "string" && part.split("\n").every((line) => line.trim() === "" || line.includes("warning X4122")));

    if (!noted) {
        (kind === "error" ? console.error : kind === "warn" ? console.warn : console.log)(message, ...more);
    }
});

/** Makes the stage on a canvas; throws when the browser has no WebGL. */
export function makeStage(canvas: HTMLCanvasElement): Stage
{
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334466, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-6, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const framing = makeFraming(renderer, sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const { camera, table, tray } = framing;
    scene.add(table);
    const materials = makeMaterials(renderer, () => renderer.render(scene, camera));
    const primer = makePrimer(renderer, scene, camera, materials);
    let dice: { object: THREE.Object3D; materials: THREE.MeshStandardMaterial[]; out?: GoingOut; }[] = [];
    const chosenTexture = diceLook().finish.texture;

    if (chosenTexture !== undefined) {
        materials.grain(chosenTexture);
    }

    // The celebrations shown, drawn frame by frame while one of them moves.
    let effects: Effect[] = [];
    let moving = false;

    const draw = (now: number): void => {
        moving = effects.map((effect) => effect.update(now)).some((still) => still);
        renderer.render(scene, camera);

        if (moving) {
            requestAnimationFrame(draw);
        }
    };

    // Shows an effect until it stops moving.
    const play = (...shown: Effect[]): void => {
        effects.push(...shown);

        if (!moving) {
            moving = true;
            requestAnimationFrame(draw);
        }
    };

    const clear = (): void => {
        dice.forEach((die) => {
            table.remove(die.object);
            die.materials.forEach(materials.dispose);
        });
        effects.forEach((effect) => effect.dispose());
        dice = [];
        effects = [];
    };

    return {
        tray,
        place(kinds, looks, given)
        {
            clear();
            const diceOf = given ?? diceLook();
            // The master's coins of their dice's material, the player's as chosen (D-526 (3)).
            const coins = coinOf(given).look;
            dice = kinds.map((kind) => {
                const object = (looks.get(kind) ?? new THREE.Group()).clone();
                const made: THREE.MeshStandardMaterial[] = [];
                const look = kind === coinKind ? coins : diceOf;
                object.traverse((part) => {
                    if (part instanceof THREE.Mesh) {
                        // A coin's parts are a die's (D-526 (1)): its body, the field of heads and the picture of tails; its ink, the picture of heads and
                        // the field of tails.
                        const ink = (part.material as THREE.Material).name === "ink";
                        const material = ink ? materials.ink(look) : materials.body(look.finish, look.body);
                        // Through a crystal, its numbers before its body, which veils the far ones.
                        part.renderOrder = ink ? 0 : 1;
                        part.material = material;
                        part.castShadow = true;
                        made.push(material);
                    }
                });

                // A clear coin, thin as it is, would show its other face's picture over this one's: only its nearest surface is drawn, the page seen
                // through it (D-526 (1)).
                if (kind === coinKind && look.finish.clarity !== undefined) {
                    object.children.filter((part) => part instanceof THREE.Mesh).forEach((part) => {
                        const nearest = new THREE.Mesh(part.geometry, nearestOnly);
                        nearest.renderOrder = -1;
                        part.add(nearest);
                    });
                }

                object.visible = false;
                table.add(object);
                return { object, materials: made };
            });
            // A coin is no die of the set: it never goes out nor burns.
            const first = dice.find((_, index) => kinds[index] !== coinKind);

            if (first !== undefined) {
                primer.prime(first.object, diceOf.finish);
            }
        },
        cover: (foot, head, tight = false) => framing.cover(foot, head, tight),
        show(poses)
        {
            dice.forEach((die, index) => {
                const pose = poses[index];

                if (pose !== undefined) {
                    die.object.position.set(...pose.position);
                    die.object.quaternion.set(...pose.quaternion);
                    die.object.visible = true;
                }
            });
            renderer.render(scene, camera);
        },
        dim(die, instant)
        {
            const turning = (dice[die]?.materials ?? []).map((material) => ({
                material,
                from: material.color.clone(),
                to: goneOut(material.color, material.name === "ink" ? dimmedInk : dimmedBody),
                shine: material.envMapIntensity,
            }));

            // Out in a blink, not at a stroke (D-358): a metal set aside mirrors little; a wood or a stone keeps its grain, darker, as its colour tints it.
            const goingOut = (amount: number): void => {
                turning.forEach(({ material, from, to, shine }) => {
                    material.color.lerpColors(from, to, amount);
                    material.envMapIntensity = shine * (1 - 0.7 * amount);
                });
            };

            const dropped = dice[die];

            if (dropped !== undefined) {
                play(burnAway(dropped.object, dropped.materials, instant, goingOut));
            }

            renderer.render(scene, camera);
        },
        celebrate(die, number, showing)
        {
            const shown = dice[die];

            if (shown !== undefined) {
                const [pictures, glow] = [primer.pictures(), themeGlow()];
                const middle = shown.object.getWorldPosition(new THREE.Vector3());
                const around = celebrate(scene, seenUnder(middle, camera.position), glow, pictures, showing);
                // Its numbers lit with fire, a few embers flying off them as from a brand (D-363, D-410).
                const lit = lightNumbers(shown.materials.filter((material) => material.name === "ink"), makeBrand(shown.materials, number), showing.instant);
                play(around, lit, embers(scene, middle, pictures, showing));
            }
        },
        putOut(die, number, instant)
        {
            const shown = dice[die];

            if (shown !== undefined) {
                shown.out = goOut(shown.materials, number, instant);
                play(shown.out);
            }
        },
        relight(die, number)
        {
            dice[die]?.out?.light(number);
            renderer.render(scene, camera);
        },
        subtract(die, instant)
        {
            const shown = dice[die];

            if (shown !== undefined && shown.out === undefined) {
                const inks = shown.materials.filter((material) => material.name === "ink");
                inks.forEach((ink) => ink.color.set(taking));
                play(keepLit(inks, taking, instant));
            }
        },
        hide()
        {
            clear();
            renderer.render(scene, camera);
        },
        resize: framing.resize,
    };
}

/** The point of the floor seen behind a die's middle, from the camera a little aslant: what goes around the die on the floor is centred there, not under it. */
function seenUnder(middle: THREE.Vector3, eye: THREE.Vector3): THREE.Vector3
{
    const along = eye.y / Math.max(1e-6, eye.y - middle.y);
    return eye.clone().lerp(middle, along).setY(0);
}

/** A colour gone out: its grey, as light as it was, then darker by the share given. */
function goneOut(colour: THREE.Color, share: number): THREE.Color
{
    const light = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
    return new THREE.Color(light * share, light * share, light * share);
}

/** By the theme (D-279, D-282): the glow of the highest face. */
function themeGlow(): Glow
{
    return shownTheme() === "dark"
        ? { lights: true, halo: "#f5c63e", resting: 0.6, sparks: ["#f5c63e", "#ffefcf"] }
        : { lights: false, halo: "#d1a61b", resting: 0.85, sparks: ["#c29803", "#254b83"] };
}
