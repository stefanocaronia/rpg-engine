// A .zip unpacked up to a size, the size read from its directory before fflate sees it: fflate refuses as "invalid zip data" a file that says it unpacks to
// more than deflate can make, and our refusal, which says what to do, must come first.
import { unzipSync } from "fflate";

/**
 * The files of a .zip that `keep` takes, by their names as written; it throws `tooBig()`, unpacking none, when what they say they unpack to passes `most`
 * bytes, and stops at the same count while unpacking.
 */
export function unzipUpTo(bytes: Uint8Array, most: number, tooBig: () => Error, keep: (name: string) => boolean = () => true): Record<string, Uint8Array>
{
    let declared = (zipSizes(bytes) ?? []).filter(([name]) => keep(name)).reduce((total, [, size]) => total + size, 0);

    if (declared > most) {
        throw tooBig();
    }

    declared = 0;
    return unzipSync(bytes, {
        filter: (file) => {
            if (!keep(file.name)) {
                return false;
            }

            declared += file.originalSize;

            if (declared > most) {
                throw tooBig();
            }

            return true;
        },
    });
}

/**
 * The files a .zip lists in its directory, by their names as written, with what each says it unpacks to, read as fflate reads them, none unpacked;
 * undefined when it has no directory.
 */
export function zipSizes(bytes: Uint8Array): [string, number][] | undefined
{
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = endRecord(view);

    if (end === undefined) {
        return undefined;
    }

    let count = view.getUint16(end + 8, true);
    let at = view.getUint32(end + 16, true);
    const zip64 = end - 20 >= 0 && view.getUint32(end - 20, true) === 0x07064b50 ? Number(view.getBigUint64(end - 12, true)) : undefined;

    if (zip64 !== undefined && zip64 + 56 <= bytes.length && view.getUint32(zip64, true) === 0x06064b50) {
        count = view.getUint32(zip64 + 32, true);
        at = Number(view.getBigUint64(zip64 + 48, true));
    }

    const listed: [string, number][] = [];

    for (let index = 0; index < count && at + 46 <= bytes.length; index++) {
        const nameLength = view.getUint16(at + 28, true);
        const extraLength = view.getUint16(at + 30, true);
        const name = bytes.subarray(at + 46, at + 46 + nameLength);
        // Bit 11 marks a UTF-8 name; any other is read byte by byte, as fflate does.
        const text = (view.getUint16(at + 8, true) & 2048) !== 0 ? new TextDecoder().decode(name) : Array.from(name, (byte) => String.fromCharCode(byte)).join("");
        listed.push([text, unpackedSize(view, at, at + 46 + nameLength, extraLength)]);
        at += 46 + nameLength + extraLength + view.getUint16(at + 32, true);
    }

    return listed;
}

// Where the end record of a .zip starts, looked for from its end back past the longest comment it may have.
function endRecord(view: DataView): number | undefined
{
    for (let at = view.byteLength - 22; at >= 0 && view.byteLength - at <= 65558; at--) {
        if (view.getUint32(at, true) === 0x06054b50) {
            return at;
        }
    }

    return undefined;
}

// A file's size unpacked, from its zip64 field when the directory's own says it is there.
function unpackedSize(view: DataView, entry: number, extra: number, extraLength: number): number
{
    const size = view.getUint32(entry + 24, true);

    if (size !== 0xffffffff) {
        return size;
    }

    for (let at = extra; at + 12 <= Math.min(extra + extraLength, view.byteLength); at += 4 + view.getUint16(at + 2, true)) {
        if (view.getUint16(at, true) === 1) {
            return Number(view.getBigUint64(at + 4, true));
        }
    }

    return size;
}
