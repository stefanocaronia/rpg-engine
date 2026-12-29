// A die that shows its lowest face goes out (T-335): its colour and its shine leave it, from its far side up to the number it shows, and it is ash, whatever it
// was made of, a crystal's clearness and a metal's mirror gone too; that number alone stays lit, a dark ember red. The opposite of the highest face, which lights
// up in gold; nothing around it changes, and it stays so until the dice go. With reduced motion, or a throw cut short, it is out at once.
import * as THREE from "three";
import type { Effect } from "./celebration.ts";
import type { NumberPlace } from "./models.ts";

// How long it takes to go out, in milliseconds.
const goingOut = 700;
// The ash of the body and of its dead numbers, and the ember of the number that stays lit.
const ash = new THREE.Color("#706d69");
const deadInk = new THREE.Color("#454240");
const ember = new THREE.Color("#e8391f");
// What a surface of ash is: rough, no metal, mirroring nearly nothing, and to be seen through no more. The varnish of a crystal goes to a trace, never to nothing,
// which would make its shader again.
const ashen = { roughness: 0.95, metalness: 0, envMapIntensity: 0.15, clearcoat: 0.01, opacity: 0.96 };

/** A die going out, then ash: thrown again, as one that implodes, the number it shows next is the one lit. */
export interface GoingOut extends Effect
{
    light(number: NumberPlace): void;
}

/** What the materials of a die going out share: how far it is, and the number that stays lit. */
interface Shared
{
    progress: { value: number; };
    up: { value: THREE.Vector3; };
    above: { value: number; };
}

/** Puts a die out from now, by its materials, but for the number it shows. */
export function goOut(materials: THREE.MeshStandardMaterial[], number: NumberPlace, instant: boolean): GoingOut
{
    const started = performance.now();
    const progress = { value: instant ? 1 : 0 };
    const shared: Shared = { progress, up: { value: new THREE.Vector3(...number.up) }, above: { value: number.above } };
    materials.forEach((material) => ashed(material, shared));
    const surfaces = materials.map((material) => {
        const { roughness, metalness, envMapIntensity, opacity } = material;
        return { material, from: { roughness, metalness, envMapIntensity, opacity }, clearcoat: material instanceof THREE.MeshPhysicalMaterial ? material.clearcoat : 0 };
    });

    const show = (): void => {
        const out = progress.value;
        surfaces.forEach(({ material, from, clearcoat }) => {
            material.roughness = THREE.MathUtils.lerp(from.roughness, ashen.roughness, out);
            material.metalness = THREE.MathUtils.lerp(from.metalness, ashen.metalness, out);
            material.envMapIntensity = THREE.MathUtils.lerp(from.envMapIntensity, ashen.envMapIntensity, out);
            material.opacity = THREE.MathUtils.lerp(from.opacity, Math.max(from.opacity, ashen.opacity), out);

            if (material instanceof THREE.MeshPhysicalMaterial) {
                material.clearcoat = THREE.MathUtils.lerp(clearcoat, ashen.clearcoat, out);
            }
        });
    };

    show();

    return {
        light(next)
        {
            shared.up.value.set(...next.up);
            shared.above.value = next.above;
        },
        update(now)
        {
            const done = instant ? 1 : Math.min(1, Math.max(0, (now - started) / goingOut));
            // Fast at first, as a light cut off, then slower as the last of it goes.
            progress.value = 1 - (1 - done) ** 2;
            show();
            return done < 1;
        },
        dispose()
        {
            // The die goes with its materials.
        },
    };
}

/** Teaches a material to turn to ash as the die goes out, the ink of the number shown to an ember: after what it does already, as a glass's engraved far numbers. */
function ashed(material: THREE.MeshStandardMaterial, { progress, up, above }: Shared): void
{
    const before = material.onBeforeCompile.bind(material);
    const ink = material.name === "ink";

    material.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        shader.uniforms.ashProgress = progress;
        shader.uniforms.ashColour = { value: ink ? deadInk : ash };
        // The body's grain stays, faint; the ink has none.
        shader.uniforms.ashGrain = { value: ink ? 0 : 0.5 };
        shader.uniforms.ashEmber = { value: ember };
        shader.uniforms.ashUp = up;
        // A body holds no number: nothing of it is above the die.
        shader.uniforms.ashAbove = ink ? above : { value: 1e3 };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 ashPlace;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nashPlace = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 ashPlace;
uniform float ashProgress;
uniform vec3 ashColour;
uniform float ashGrain;
uniform vec3 ashEmber;
uniform vec3 ashUp;
uniform float ashAbove;`,
            )
            .replace(
                "#include <alphamap_fragment>",
                `#include <alphamap_fragment>
                // The nearer to the number shown, the later it goes out.
                float ashLate = smoothstep(0.2, 1.0, dot(normalize(ashPlace), ashUp));
                float ashHere = smoothstep(0.0, 1.0, ashProgress * 1.6 - ashLate * 0.6);
                float ashLit = step(ashAbove, dot(ashPlace, ashUp));
                // Around the number shown the body is charred, a little of its ember on it: the number is read on the dark.
                float ashChar = (1.0 - smoothstep(0.3, 0.75, distance(ashPlace, ashUp * dot(ashPlace, ashUp)))) * step(0.0, dot(ashPlace, ashUp));
                float ashLight = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                diffuseColor.rgb = mix(diffuseColor.rgb, ashColour * (1.0 + ashGrain * (ashLight - 0.5)) * (1.0 - 0.92 * ashChar) * (1.0 - ashLit), ashHere);`,
            )
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += ashEmber * max(ashLit, 0.015 * ashChar) * ashHere;")
            .replace(
                "#include <opaque_fragment>",
                `// What it still mirrors, and a glass's rainbow, lose their colour too; what is lit keeps its own.
                vec3 ashLooks = max(outgoingLight - totalEmissiveRadiance, 0.0);
                outgoingLight = mix(ashLooks, vec3(dot(ashLooks, vec3(0.2126, 0.7152, 0.0722))), ashHere) + totalEmissiveRadiance;
                #include <opaque_fragment>`,
            );
    };

    material.needsUpdate = true;
}
