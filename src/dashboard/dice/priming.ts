// The shaders of the celebrations made ahead: a natural 1's die going out, a natural 20's number lit and the burn of a die set aside change the dice's, and the
// highest face's halo and sparks have their own; made at the chosen set's first throw, while the dice fly, they cost no pause when a die goes out, burns or shines.
import * as THREE from "three";
import { makeBrand } from "./brand.ts";
import { burnAway } from "./burn.ts";
import { makePictures, type Pictures } from "./celebration.ts";
import { goOut } from "./going-out.ts";
import type { Materials } from "./materials.ts";
import type { Finish } from "./sets.ts";

/** Makes the shaders of a die of a finish, unless they are the last made; and keeps the celebrations' pictures, made once. */
export interface Primer
{
    prime(die: THREE.Object3D, finish: Finish): void;
    pictures(): Pictures;
}

export function makePrimer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, materials: Materials): Primer
{
    // The materials that keep them made, for that set's finish; the halo's and the sparks', and their pictures, for the page's life.
    let pictures: Pictures | undefined;
    let primed: { finish: string; materials: THREE.Material[]; } | undefined;

    const prime = (die: THREE.Object3D, finish: Finish): void => {
        const key = `${finish.texture ?? ""} ${finish.shine > 0} ${finish.clarity ?? ""} ${finish.engraved === true} ${finish.glassy === true} ${finish.frosted === true} ${finish.prism ?? ""}`;

        if (primed?.finish === key) {
            return;
        }

        primed?.materials.forEach((material) => material.dispose());
        const copies = new THREE.Group();

        // A copy of the die with materials of its own, its grain the set's picture.
        const copyDie = (): THREE.MeshStandardMaterial[] => {
            const object = die.clone();
            const copied: THREE.MeshStandardMaterial[] = [];
            object.traverse((part) => {
                if (part instanceof THREE.Mesh) {
                    part.material = materials.copy(part.material as THREE.MeshStandardMaterial, finish);
                    copied.push(part.material as THREE.MeshStandardMaterial);
                }
            });
            copies.add(object);
            return copied;
        };

        const out = copyDie();
        goOut(out, { up: [0, 1, 0], above: 0 }, true);
        const lit = copyDie();
        makeBrand(lit, { up: [0, 1, 0], above: 0 });
        const burnt = copyDie();
        burnAway(new THREE.Group(), burnt, false, () => undefined);
        primed = { finish: key, materials: [...out, ...lit, ...burnt] };

        if (pictures === undefined) {
            pictures = makePictures();
            Object.values(pictures).forEach((texture: THREE.Texture) => renderer.initTexture(texture));
            copies.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: pictures.halo, transparent: true, depthWrite: false })));
            copies.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: pictures.star, transparent: true, depthWrite: false })));
        }

        void renderer.compileAsync(copies, camera, scene);
    };

    return { prime, pictures: () => pictures ??= makePictures() };
}
