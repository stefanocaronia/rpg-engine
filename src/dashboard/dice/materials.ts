// What the dice are made of (D-279, D-348, D-352): resin, metal mirroring a room made on the spot, wood or stone with its grain, a clear glass, ice; and the ink
// of their numbers.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { frostPicture } from "./frost.ts";
import { type DiceLook, type Finish, texturePath } from "./sets.ts";

/** The dice's materials on a renderer: what they mirror and their grains' pictures made or loaded once. */
export interface Materials
{
    /** Loads a grain's picture, once. */
    grain(name: string): THREE.Texture;
    /** A body of the finish; the grain laid from a different place on each die, once its picture is there, so that no two dice look alike. */
    body(finish: Finish, colour: string): THREE.MeshStandardMaterial;
    ink(look: DiceLook): THREE.MeshStandardMaterial;
    /** A copy of a die's material, its grain the set's picture. */
    copy(material: THREE.MeshStandardMaterial, finish: Finish): THREE.MeshStandardMaterial;
    /** Lets a die's material go, with the grain's picture laid for this die alone. */
    dispose(material: THREE.MeshStandardMaterial): void;
}

/** `onGrain` is told when a grain's picture has come: dice shown at once, with reduced motion, are drawn again, as the master's set, loaded only then, would stay black. */
export function makeMaterials(renderer: THREE.WebGLRenderer, onGrain: () => void): Materials
{
    // The room the metals and the polished stones mirror, and the grains' pictures, each made or loaded once, the chosen set's at once.
    let room: THREE.Texture | undefined;
    const grains = new Map<string, THREE.Texture>();

    const grain = (name: string): THREE.Texture => {
        const known = grains.get(name);

        if (known !== undefined) {
            return known;
        }

        const loaded = new THREE.TextureLoader().load(texturePath(name), onGrain);
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        grains.set(name, loaded);
        return loaded;
    };

    return {
        grain,
        body(finish, colour)
        {
            const kind = { name: "body", color: colour, roughness: finish.roughness, metalness: finish.metalness };
            // A crystal: a varnish that mirrors on its faces, the page and its far faces seen through it.
            const material = finish.clarity === undefined
                ? new THREE.MeshStandardMaterial(kind)
                : new THREE.MeshPhysicalMaterial({ ...kind, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 1 - finish.clarity, side: THREE.DoubleSide });

            if (finish.glassy === true) {
                glassy(material, finish.prism ?? 0);
            }

            if (finish.frosted === true) {
                const frost = frostPicture();
                material.bumpMap = frost;
                material.bumpScale = 6;
                material.roughnessMap = frost;
            }

            if (finish.shine > 0) {
                room ??= new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
                material.envMap = room;
                material.envMapIntensity = finish.shine;
            }

            const picture = finish.texture === undefined ? undefined : grain(finish.texture);

            if (picture !== undefined) {
                const laid = picture.image === null || picture.image === undefined ? picture : picture.clone();
                laid.offset.set(Math.random(), Math.random());
                laid.needsUpdate = laid !== picture;
                material.map = laid;
            }

            return material;
        },
        ink(look)
        {
            const material = new THREE.MeshStandardMaterial({ name: "ink", color: look.ink, roughness: 0.6, metalness: 0.05 });

            if (look.finish.engraved === true) {
                engrave(material);
            }

            return material;
        },
        copy(material, finish)
        {
            const copied = material.clone();
            copied.map = copied.map === null || finish.texture === undefined ? null : grain(finish.texture);

            if (copied.userData.engraved === true) {
                engrave(copied);
            }

            if (copied.userData.glassy === true) {
                glassy(copied, Number(copied.userData.prism ?? 0));
            }

            return copied;
        },
        dispose(material)
        {
            if (material.map !== null && ![...grains.values()].includes(material.map)) {
                material.map.dispose();
            }

            material.dispose();
        },
    };
}

/** Shows a die's numbers on its far half, seen through a clear die, only as engravings: faint and colourless; the near ones as they are. */
function engrave(material: THREE.MeshStandardMaterial): void
{
    material.transparent = true;
    material.userData.engraved = true;
    // Its shaders known apart from a plain ink's, even with a burn or a going out wrapped around this.
    material.customProgramCacheKey = (): string => `engraved ${material.onBeforeCompile.toString()}`;

    material.onBeforeCompile = (shader) => {
        // How much the face a number is on is turned away from the camera: 0 facing it or aside, 1 turned away; a number goes from one to the other whole.
        shader.vertexShader = shader.vertexShader
            .replace(
                "#include <common>",
                `#include <common>
attribute vec3 dieFace;
varying float engraving;`,
            )
            .replace(
                "#include <project_vertex>",
                `#include <project_vertex>
engraving = smoothstep(0.05, -0.3, dot(normalize(normalMatrix * dieFace), normalize(-mvPosition.xyz)));`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying float engraving;`,
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), engraving);
diffuseColor.a *= mix(1.0, 0.2, engraving);`,
            );
    };

    material.needsUpdate = true;
}

/**
 * Makes a die all its reflections, as a glass: they add to what is behind it in full, which shows through it but at its edges, where it is seen aslant and
 * mirrors more; there its light splits into the colours of the rainbow by the share given, as through a prism.
 */
function glassy(material: THREE.MeshStandardMaterial, prism: number): void
{
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.userData.glassy = true;
    material.userData.prism = prism;
    material.customProgramCacheKey = (): string => `glassy ${prism} ${material.onBeforeCompile.toString()}`;

    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            `float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
float edge = pow(1.0 - facing, 3.0);
outgoingLight += (0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + facing * 2.5))) * edge * ${prism.toFixed(2)};
diffuseColor.a = clamp(diffuseColor.a + 0.8 * edge, 0.0, 1.0);
#include <opaque_fragment>`,
        );
    };

    material.needsUpdate = true;
}
