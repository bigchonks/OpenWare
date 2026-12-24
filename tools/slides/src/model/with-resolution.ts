import type { Resolution } from "./picture-resolution.ts";
import { pngChunk } from "./png-chunk.ts";

const METRES_PER_INCH = 0.0254;

/** Where a PNG file's first chunk ends, which others follow. */
const AFTER_HEADER = 33;

/** A pHYs chunk: the pixels in a metre across and down, and the mark that says they are per metre. */
function resolutionChunk({ x, y }: Resolution): Uint8Array {
	const data = new Uint8Array(9);
	const view = new DataView(data.buffer);
	view.setUint32(0, Math.round(x / METRES_PER_INCH));
	view.setUint32(4, Math.round(y / METRES_PER_INCH));
	view.setUint8(8, 1);
	return pngChunk("pHYs", data);
}

/** A PNG file that records a resolution, for one that records none. */
export function withResolution(png: Uint8Array, resolution: Resolution): Uint8Array {
	const chunk = resolutionChunk(resolution);
	const changed = new Uint8Array(png.length + chunk.length);
	changed.set(png.subarray(0, AFTER_HEADER));
	changed.set(chunk, AFTER_HEADER);
	changed.set(png.subarray(AFTER_HEADER), AFTER_HEADER + chunk.length);
	return changed;
}
