import type { Rgb } from "./colour-maths.ts";
import { BLUR, type ChannelMix, type ImageStep } from "./image-steps.ts";

/** An image's pixels, row by row, each as red, green, blue and opacity from 0 to 255. */
export interface ImagePixels {
	readonly width: number;
	readonly height: number;
	readonly pixels: Uint8ClampedArray<ArrayBuffer>;
}

/** The bytes of a pixel, of which the last is its opacity. */
const CHANNELS = 4;
const COLOURS = [0, 1, 2] as const;

function clear({ pixels }: ImagePixels, colour: Rgb): void {
	const [red, green, blue] = colour.map((part) => Math.round(part * 255));
	for (let at = 0; at < pixels.length; at += CHANNELS) {
		const isColour = pixels[at] === red && pixels[at + 1] === green && pixels[at + 2] === blue;
		if (isColour) pixels[at + 3] = 0;
	}
}

function mix(
	{ pixels }: ImagePixels,
	channels: readonly [ChannelMix, ChannelMix, ChannelMix],
): void {
	for (let at = 0; at < pixels.length; at += CHANNELS) {
		const [red, green, blue] = [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0];
		for (const channel of COLOURS) {
			const [fromRed, fromGreen, fromBlue, added] = channels[channel];
			pixels[at + channel] = fromRed * red + fromGreen * green + fromBlue * blue + added * 255;
		}
	}
}

/** Blurs a line of pixels that are `step` bytes apart from `start` on. Beyond its ends the line goes on as it ends. */
function blurLine(
	from: Float32Array,
	to: Float32Array,
	{ start, step, count }: { start: number; step: number; count: number },
): void {
	for (let index = 0; index < count; index += 1) {
		let sum = 0;
		for (const [place, share] of BLUR.entries()) {
			const near = Math.max(0, Math.min(count - 1, index + place - 2));
			sum += share * (from[start + near * step] ?? 0);
		}
		to[start + index * step] = sum;
	}
}

/** The colours of an image, each blurred with those around it. */
function blurred({ width, height, pixels }: ImagePixels): Float32Array {
	const across = new Float32Array(pixels.length);
	const down = new Float32Array(pixels.length);
	const source = Float32Array.from(pixels);
	const row = width * CHANNELS;
	for (let start = 0; start < pixels.length; start += row) {
		for (const channel of COLOURS) {
			blurLine(source, across, { start: start + channel, step: CHANNELS, count: width });
		}
	}
	for (let start = 0; start < row; start += 1) {
		blurLine(across, down, { start, step: row, count: height });
	}
	return down;
}

function sharpen(image: ImagePixels, amount: number): void {
	const { pixels } = image;
	const around = blurred(image);
	for (let at = 0; at < pixels.length; at += 1) {
		const own = pixels[at] ?? 0;
		if (at % CHANNELS < 3) pixels[at] = own + amount * (own - (around[at] ?? own));
	}
}

/** Changes the pixels of an image, in place, by the steps given. */
export function adjustPixels(image: ImagePixels, steps: readonly ImageStep[]): void {
	for (const step of steps) {
		if (step.kind === "clear") clear(image, step.colour);
		else if (step.kind === "sharpen") sharpen(image, step.amount);
		else mix(image, step.channels);
	}
}
