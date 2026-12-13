// A .zip unpacked up to a size: the sizes come from its directory before the unpacker reads it, so a file that says it unpacks to more than deflate can make
// gets our refusal, never the unpacker's "invalid zip data".
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { unzipUpTo, zipSizes } from "../src/core/zip.ts";

const tooBig = (): Error => new Error("more than it may");

describe("a .zip unpacked up to a size", () => {
    it("is refused with the caller's words, unpacking none, when a file says it unpacks to more than the unpacker believes", () => {
        const zip = said(zipSync({ "a.md": new Uint8Array(10), "b.md": new Uint8Array(10) }), "a.md", 0xf0000000);
        expect(zipSizes(zip)).toEqual([["a.md", 0xf0000000], ["b.md", 10]]);
        expect(() => unzipUpTo(zip, 1000, tooBig)).toThrow("more than it may");
    });

    it("counts only the files it keeps, and unpacks those", () => {
        const zip = zipSync({ "a.md": new Uint8Array(10), "b.png": new Uint8Array(5000) });
        expect(Object.keys(unzipUpTo(zip, 1000, tooBig, (name) => name.endsWith(".md")))).toEqual(["a.md"]);
        expect(() => unzipUpTo(zip, 1000, tooBig)).toThrow("more than it may");
    });

    it("reads a file's size from its zip64 field when the directory says it is there", () => {
        // fflate writes no zip64 field of its own: one under another id, then given the zip64 id in the directory.
        const zip = said(zipSync({ "a.md": [new Uint8Array(10), { extra: { 0x6666: sizeField(2 ** 31) } }] }), "a.md", 0xffffffff);
        expect(zipSizes(zip)).toEqual([["a.md", 2 ** 31]]);
        expect(() => unzipUpTo(zip, 1024 * 1024 * 1024, tooBig)).toThrow("more than it may");
    });

    it("reads names as the unpacker does, and finds no directory in what is not a .zip", () => {
        expect(zipSizes(zipSync({ "Città/ü.md": new Uint8Array(3) }))).toEqual([["Città/ü.md", 3]]);
        expect(zipSizes(new TextEncoder().encode("not a zip at all, not even close to one"))).toBeUndefined();
    });
});

// The zip with the size its directory gives a file changed, as a crafted one writes it.
function said(zip: Uint8Array, name: string, size: number): Uint8Array
{
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    for (let at = 0; at < zip.length - 46; at++) {
        if (view.getUint32(at, true) === 0x02014b50 && new TextDecoder().decode(zip.subarray(at + 46, at + 46 + view.getUint16(at + 28, true))) === name) {
            view.setUint32(at + 24, size, true);

            if (view.getUint16(at + 30, true) > 0) {
                view.setUint16(at + 46 + view.getUint16(at + 28, true), 1, true);
            }
        }
    }

    return zip;
}

function sizeField(size: number): Uint8Array
{
    const field = new Uint8Array(8);
    new DataView(field.buffer).setBigUint64(0, BigInt(size), true);
    return field;
}
