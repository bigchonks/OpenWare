import { pngFile } from "./png-file.ts";

/** A PNG file of one transparent pixel. */
export function clearPng(): Uint8Array {
	const pixels = new Uint8Array(4);
	return pngFile({ width: 1, height: 1, colours: "red-green-blue-alpha", pixels });
}
