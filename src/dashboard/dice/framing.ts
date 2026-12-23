// What the window shows of the dice's floor: the camera high above it, and the tray the dice fall in, clear of the page's header and of the plate of the result.
import * as THREE from "three";
import type { Tray } from "./throw.ts";

// How much of the window's foot the plate of the result covers, in pixels, until the plate of a throw is measured: from the window's edge to the plate's
// top, on a wide screen and on a phone, where it comes out of the bar of the sections.
const plateOnWide = 150;
// The window's height up to which the dice grow with it, in pixels: a laptop's or a desktop's; past it they keep their size.
const commonHeight = 900;
// The least depth of the floor, from wall to wall, when the dice keep under something on the page that leaves them less than a tray: a die's and a little more.
const leastTight = 2.8;
const plateOnPhone = 220;

/** The view of the floor, for a window that changes size. */
export interface Framing
{
    camera: THREE.PerspectiveCamera;
    /** The dice lie on a table that moves up the window as the tray ends above the plate. */
    table: THREE.Group;
    tray: Tray;
    cover(foot: number, head: number, tight: boolean): void;
    resize(): void;
}

/** Frames the floor on the renderer's canvas, the sun's shadows covering all that is seen. */
export function makeFraming(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight): Framing
{
    // From high above, a little tilted, with a narrow view: the face that lands up is the one the player reads, even at the window's edges.
    const camera = new THREE.PerspectiveCamera(18, 1, 0.1, 200);
    const above = new THREE.Vector3(0, 45, 9);

    const tray: Tray = { width: 7, depth: 4.5 };
    let covering: number | undefined;
    let heading = 0;
    let tight = false;
    const table = new THREE.Group();

    const resize = (): void => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        renderer.setSize(width, height, false);
        // The dice keep their size on the page in a taller window: past a common height the camera goes back, seeing more of the floor (D-375).
        const back = Math.max(1, height / commonHeight);
        camera.position.copy(above).multiplyScalar(back);
        camera.lookAt(0, 0, 0);
        camera.far = 200 * back;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        // The sun's shadows cover all that is seen.
        Object.assign(sun.shadow.camera, { left: -12 * back, right: 12 * back, top: 12 * back, bottom: -12 * back });
        sun.shadow.camera.updateProjectionMatrix();
        // The tray fills what the camera sees on the floor, but for the window's foot the plate covers: no die lies under it (D-366).
        const seen = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.length();
        const edge = seen / 2 - 1.2;
        const below = edge - heading / height * seen;
        const far = tight ? below : Math.max(3, below);
        const covered = (covering ?? (matchMedia("(max-width: 600px)").matches ? plateOnPhone : plateOnWide)) / height * seen;
        const front = Math.max((tight ? leastTight : 6) - far, edge - covered);
        tray.depth = (front + far) / 2;
        tray.width = Math.max(3, far * camera.aspect);
        table.position.z = (front - far) / 2;
    };

    resize();
    return {
        camera,
        table,
        tray,
        cover: (foot, head, under) => {
            covering = foot;
            heading = head;
            tight = under;
            resize();
        },
        resize,
    };
}
