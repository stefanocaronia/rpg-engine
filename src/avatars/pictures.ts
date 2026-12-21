// The pictures of an avatar drawn mood by mood (D-662): what a file is by its first bytes, PNG, WebP, JPEG or SVG, and how large it is, read from its
// header alone; an SVG by its viewBox. The page shows each as an image, so whatever it holds runs nothing.

/** What a picture is by its bytes, and its size in pixels when its header says it; an SVG's size is its viewBox's. */
export interface PictureSize
{
    kind: "png" | "webp" | "jpg" | "svg";
    width?: number;
    height?: number;
}

/** What a file of a picture is and how large, by its bytes; undefined when it is no picture these read. */
export function pictureSize(bytes: Uint8Array): PictureSize | undefined
{
    const ascii = (from: number, length: number): string => String.fromCharCode(...bytes.subarray(from, from + length));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    if (ascii(0, 8) === "\x89PNG\r\n\x1a\n" && bytes.length >= 24) {
        return { kind: "png", width: view.getUint32(16), height: view.getUint32(20) };
    }

    if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
        return { kind: "webp", ...webpSize(bytes, view, ascii(12, 4)) };
    }

    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return { kind: "jpg" };
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 4096));
    return /<svg[\s>]/.test(text) ? { kind: "svg", ...svgSize(text) } : undefined;
}

/** The size of a WebP's canvas, by its first chunk: VP8X (animated or with alpha), VP8L (lossless) or VP8 (lossy). */
function webpSize(bytes: Uint8Array, view: DataView, chunk: string): { width?: number; height?: number; }
{
    const three = (at: number): number => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16);

    if (chunk === "VP8X" && bytes.length >= 30) {
        return { width: three(24) + 1, height: three(27) + 1 };
    }

    if (chunk === "VP8L" && bytes.length >= 25) {
        const bits = view.getUint32(21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }

    if (chunk === "VP8 " && bytes.length >= 30) {
        return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }

    return {};
}

/** An SVG's size by the viewBox of its first element, else its width and height in plain numbers. */
function svgSize(text: string): { width?: number; height?: number; }
{
    const tag = /<svg\b[^>]*>/.exec(text)?.[0] ?? "";
    const attribute = (name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
    const box = attribute("viewBox")?.trim().split(/[\s,]+/).map(Number);

    if (box !== undefined && box.length === 4 && box.every(Number.isFinite)) {
        return { width: box[2], height: box[3] };
    }

    const [width, height] = [attribute("width"), attribute("height")].map((value) => (value !== undefined && /^\d+(\.\d+)?(px)?$/.test(value.trim()) ? Number.parseFloat(value) : undefined));
    return width === undefined || height === undefined ? {} : { width, height };
}
