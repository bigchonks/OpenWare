import type { Pixels } from "./pixels.ts";

/** The part of the longer side of a picture that sharpening looks at round each pixel. */
const REACH = 1 / 500;

/** How much stronger full sharpening makes what stands out from round a pixel. */
const STRENGTH = 2;

/** A row or a column of pixels: where one of its channels starts, how far the next pixel is, and how many there are. */
interface PixelLine {
	readonly start: number;
	readonly stride: number;
	readonly count: number;
}

/** Writes the mean of the values round each one of a line. Beyond an end the last value goes on. */
function blurLine(
	from: Uint8ClampedArray,
	to: Uint8ClampedArray,
	{ start, stride, count }: PixelLine,
	reach: number,
): void {
	const valueAt = (at: number) => from[start + Math.min(count - 1, Math.max(0, at)) * stride] ?? 0;
	let sum = 0;
	for (let at = -reach; at <= reach; at += 1) sum += valueAt(at);
	for (let at = 0; at < count; at += 1) {
		to[start + at * stride] = sum / (2 * reach + 1);
		sum += valueAt(at + reach + 1) - valueAt(at - reach);
	}
}

/** The red, green and blue of a picture, each the mean of those round it. */
function blurred({ data, width, height }: Pixels, reach: number): Uint8ClampedArray {
	const [across, both] = [new Uint8ClampedArray(data.length), new Uint8ClampedArray(data.length)];
	for (const channel of [0, 1, 2]) {
		for (let row = 0; row < height; row += 1) {
			const start = row * width * 4 + channel;
			blurLine(data, across, { start, stride: 4, count: width }, reach);
		}
		for (let column = 0; column < width; column += 1) {
			const start = column * 4 + channel;
			blurLine(across, both, { start, stride: width * 4, count: height }, reach);
		}
	}
	return both;
}

/** Sharpens a picture, or softens it by a sharpness below 0, in per cent. */
export function sharpenPixels(pixels: Pixels, sharpness: number): void {
	const { data, width, height } = pixels;
	const reach = Math.max(1, Math.round(Math.max(width, height) * REACH));
	const around = blurred(pixels, reach);
	const strength = (sharpness / 100) * (sharpness > 0 ? STRENGTH : 1);
	for (let at = 0; at < data.length; at += 1) {
		if (at % 4 === 3) continue;
		const value = data[at] ?? 0;
		data[at] = value + (value - (around[at] ?? 0)) * strength;
	}
}
