// The number of the highest face lit as a brand (T-593): gold on a dark ground, whatever the die is made of. Where the body around it is too light for the gold to
// be read, it is scorched while the number is lit; where it is dark enough already, it stays as it is. A light ink's other numbers light too, as they read on their
// dark body; a dark ink's stay as they are. No set or theme is named: only the light each point sends counts.
import * as THREE from "three";
import type { NumberPlace } from "./models.ts";

/** The fire the numbers light with, on every set and theme: a gold ink lights brighter, a dark one turns gold. */
export const fire = new THREE.Color("#ffbf45");
/** How bright the numbers burn, and how low they stay lit when nothing moves: at their lowest, still three times as light as the ground (WCAG's contrast). */
export const burning = { full: 2.2, still: 0.9 };

// The scorched ground: a dark warm brown; and the lights between which a ground is left as it is or scorched whole.
const scorch = new THREE.Color().setRGB(0.075, 0.024, 0.005);
const darkEnough = 0.1;
const tooLight = 0.25;

/** The light of the ground around the lit number, as a relative luminance, from the light its body sends there: what the shader below does. */
export function groundLight(light: number): number
{
    return THREE.MathUtils.lerp(light, luminance(scorch), THREE.MathUtils.smoothstep(light, darkEnough, tooLight));
}

/** A colour's relative luminance. */
export function luminance({ r, g, b }: THREE.Color): number
{
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Readies a die, by its materials, to bear the number it shows as a brand; gives how to scorch it: from 0, as the die is, to 1. */
export function makeBrand(materials: THREE.MeshStandardMaterial[], number: NumberPlace): (amount: number) => void
{
    const scorched = { value: 0 };
    const up = { value: new THREE.Vector3(...number.up) };
    materials.forEach((material) => branded(material, scorched, up, number.above));

    return (amount) => {
        scorched.value = amount;
    };
}

/**
 * Teaches a material to bear the brand: after what it does already, as a glass's reflections, so that what is scorched is what would be seen. One shader for the
 * ink and for the body, as three.js may share it between them: the ink is never scorched, and a body has nothing lit.
 */
function branded(material: THREE.MeshStandardMaterial, scorched: { value: number; }, up: { value: THREE.Vector3; }, above: number): void
{
    const before = material.onBeforeCompile.bind(material);

    material.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        shader.uniforms.brandScorched = material.name === "ink" ? { value: 0 } : scorched;
        shader.uniforms.brandScorch = { value: scorch };
        shader.uniforms.brandUp = up;
        shader.uniforms.brandAbove = { value: above };
        // How much the numbers not shown light too: a light ink's.
        shader.uniforms.brandOthers = { value: THREE.MathUtils.smoothstep(luminance(material.color), 0.15, 0.4) };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 brandPlace;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nbrandPlace = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 brandPlace;
uniform float brandScorched;
uniform vec3 brandScorch;
uniform vec3 brandUp;
uniform float brandAbove;
uniform float brandOthers;`,
            )
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                float brandHeight = dot(brandPlace, brandUp);
                totalEmissiveRadiance *= max(brandOthers, step(brandAbove, brandHeight));`,
            )
            .replace(
                "#include <opaque_fragment>",
                `// Around the number shown, as groundLight() says; a clear body hides what is behind it there, or a light page would light it again.
                float brandHere = brandScorched * step(0.0, brandHeight) * (1.0 - smoothstep(0.35, 0.72, distance(brandPlace, brandUp * brandHeight)));
                float brandLight = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
                outgoingLight = mix(outgoingLight, brandScorch, brandHere * smoothstep(${darkEnough}, ${tooLight}, brandLight));
                diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.96), brandHere);
                #include <opaque_fragment>`,
            );
    };

    material.needsUpdate = true;
}
