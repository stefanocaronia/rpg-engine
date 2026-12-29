// A die that does not count burns away (D-358): going out in a blink (D-538), it stays a moment where it fell, then consumed as paper by a fire, holes opening through it with a glowing,
// charred edge, until nothing is left; with reduced motion it fades instead. Its materials, body and ink, burn together, by its own shape.
import * as THREE from "three";
import type { Effect } from "./celebration.ts";

// How long a die set aside stays in sight before it burns, how long it burns, and how long it fades with reduced motion, in milliseconds.
const pause = 350;
const goingOut = 120;
const burning = 1300;
const fading = 400;
// The colour of the fire at the edge of the holes, and how wide that edge is, and the charred band behind it, in the noise's own measure.
const fire = new THREE.Color("#ff8a3d");
const edge = 0.06;
const charred = 0.16;

/** Burns a die away from now: its object and its materials, gone out by the amount given first; its update says whether it still moves. */
export function burnAway(object: THREE.Object3D, materials: THREE.MeshStandardMaterial[], instant: boolean, goOut: (amount: number) => void): Effect
{
    const started = performance.now();
    const progress = { value: 0 };
    // Each die catches fire in its own places.
    const offset = new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(50);
    object.traverse((part) => {
        part.castShadow = false;
    });

    // As much as each material showed: a crystal fades from what it was.
    const opacities = materials.map((material) => material.opacity);

    if (instant) {
        materials.forEach((material) => {
            material.transparent = true;
            material.needsUpdate = true;
        });
    } else {
        materials.forEach((material) => burnable(material, progress, offset));
    }

    return {
        update(now)
        {
            goOut(Math.min(1, (now - started) / goingOut));
            const elapsed = now - started - pause;

            if (elapsed < 0) {
                return true;
            }

            const done = Math.min(1, elapsed / (instant ? fading : burning));

            if (instant) {
                materials.forEach((material, index) => {
                    material.opacity = (opacities[index] ?? 1) * (1 - done);
                });
            } else {
                // Slow at first, as a fire catching, then faster; from where the noise starts to past where it ends.
                progress.value = 0.2 + done ** 1.6 * 0.85;
            }

            object.visible = done < 1;
            return done < 1;
        },
        dispose()
        {
            object.visible = false;
        },
    };
}

/** Teaches a material to burn: each point of the die, by a noise of where it is on the die, goes when the fire's progress passes it. */
function burnable(material: THREE.MeshStandardMaterial, progress: { value: number; }, offset: THREE.Vector3): void
{
    const before = material.onBeforeCompile.bind(material);

    material.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        shader.uniforms.burnProgress = progress;
        shader.uniforms.burnFire = { value: fire };
        shader.uniforms.burnOffset = { value: offset };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 burnPlace;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nburnPlace = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nvarying vec3 burnPlace;\nuniform float burnProgress;\nuniform vec3 burnFire;\nuniform vec3 burnOffset;\n${noise}`)
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                float burnLeft = burnNoise(burnPlace * 2.2 + burnOffset) - burnProgress;
                float burnLit = step(0.001, burnProgress);
                if (burnLeft < 0.0) discard;
                diffuseColor.rgb *= mix(1.0, mix(0.08, 1.0, smoothstep(${edge.toFixed(2)}, ${charred.toFixed(2)}, burnLeft)), burnLit);
                totalEmissiveRadiance += burnFire * 4.0 * (1.0 - smoothstep(0.0, ${edge.toFixed(2)}, burnLeft)) * burnLit;`,
            );
    };

    material.needsUpdate = true;
}

// A smooth 3D value noise in three octaves, from 0 to 1: where the fire starts and how it spreads.
const noise = `
float burnHash(vec3 point) {
    return fract(sin(dot(point, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float burnValue(vec3 point) {
    vec3 cell = floor(point);
    vec3 inside = fract(point);
    vec3 eased = inside * inside * (3.0 - 2.0 * inside);
    return mix(
        mix(mix(burnHash(cell), burnHash(cell + vec3(1, 0, 0)), eased.x), mix(burnHash(cell + vec3(0, 1, 0)), burnHash(cell + vec3(1, 1, 0)), eased.x), eased.y),
        mix(mix(burnHash(cell + vec3(0, 0, 1)), burnHash(cell + vec3(1, 0, 1)), eased.x), mix(burnHash(cell + vec3(0, 1, 1)), burnHash(cell + vec3(1, 1, 1)), eased.x), eased.y),
        eased.z
    );
}

float burnNoise(vec3 point) {
    return 0.55 * burnValue(point) + 0.3 * burnValue(point * 2.1) + 0.15 * burnValue(point * 4.3);
}
`;
