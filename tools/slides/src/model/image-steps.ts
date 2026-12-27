import { type Rgb, rgbOf } from "./colour-maths.ts";
import type { ImageAdjustments } from "./image-adjustments.ts";
import type { Recolour } from "./recolour.ts";

/** What a channel of a changed colour takes of the red, green and blue it was, and what is added. */
export type ChannelMix = readonly [red: number, green: number, blue: number, added: number];

/** One change to an image's pixels. Colours go from 0 to 1, and past them only within a step. */
export type ImageStep =
	/** Makes a colour transparent wherever the image has it. */
	| { readonly kind: "clear"; readonly colour: Rgb }
	/** Moves each pixel away from the ones around it by a share of how it differs from them, or below 0 towards them. */
	| { readonly kind: "sharpen"; readonly amount: number }
	/** Mixes the red, green and blue of each pixel anew. */
	| { readonly kind: "mix"; readonly channels: readonly [ChannelMix, ChannelMix, ChannelMix] };

/** What sharpening blurs an image with: what a pixel and those up to two away give, across and then down. */
export const BLUR = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16] as const;

/** How much each channel gives to a colour's brightness. */
const BRIGHTNESS: Rgb = [0.299, 0.587, 0.114];

/** The steepest that contrast makes a channel: from black to white in one of the 255 steps that images have. */
const STEEPEST = 255;

/** Changes every channel alike. */
function evenly(factor: number, added: number): ImageStep {
	return {
		kind: "mix",
		channels: [
			[factor, 0, 0, added],
			[0, factor, 0, added],
			[0, 0, factor, added],
		],
	};
}

/** Takes the brightness of each pixel from one colour, for black, to another, for white. */
function betweenColours(dark: Rgb, light: Rgb): ImageStep {
	const channel = (at: 0 | 1 | 2): ChannelMix => {
		const [red, green, blue] = BRIGHTNESS;
		const span = light[at] - dark[at];
		return [span * red, span * green, span * blue, dark[at]];
	};
	return { kind: "mix", channels: [channel(0), channel(1), channel(2)] };
}

/** Spreads the colours about the middle or draws them to it, then lightens or darkens them. Both are from -1 to 1. */
function brightnessAndContrast(brightness: number, contrast: number): ImageStep {
	const spread = contrast < 0 ? 1 + contrast : Math.min(STEEPEST, 1 / (1 - contrast));
	const middle = (1 - spread) / 2;
	const kept = 1 - Math.abs(brightness);
	return evenly(spread * kept, middle * kept + Math.max(0, brightness));
}

/** Mixes each colour with the grey as bright as it is, or takes it away from that. */
function saturated(share: number): ImageStep {
	const [red, green, blue] = BRIGHTNESS.map((part) => part * (1 - share)) as [
		number,
		number,
		number,
	];
	return {
		kind: "mix",
		channels: [
			[red + share, green, blue, 0],
			[red, green + share, blue, 0],
			[red, green, blue + share, 0],
		],
	};
}

/** How strongly the distance between two temperatures, in millionths of a kelvin's inverse, tells on red and blue. */
const WARMTH = 0.0025;
const NEUTRAL = 6500;

/** Makes an image taken in light of a temperature look as in daylight: bluer below it, and more orange above. It stays as bright. */
function warmed(temperature: number): ImageStep {
	const warmth = WARMTH * (1_000_000 / NEUTRAL - 1_000_000 / temperature);
	const [red, blue] = [Math.exp(warmth), Math.exp(-warmth)];
	const brightness = BRIGHTNESS[0] * red + BRIGHTNESS[1] + BRIGHTNESS[2] * blue;
	return {
		kind: "mix",
		channels: [
			[red / brightness, 0, 0, 0],
			[0, 1 / brightness, 0, 0],
			[0, 0, blue / brightness, 0],
		],
	};
}

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];

function recolourSteps(recolour: Recolour): ImageStep[] {
	const greyscale = betweenColours(BLACK, WHITE);
	switch (recolour.kind) {
		case "greyscale":
			return [greyscale];
		case "black-and-white":
			return [greyscale, evenly(STEEPEST, 1 - recolour.threshold * STEEPEST)];
		case "washout":
			return [brightnessAndContrast(recolour.brightness, recolour.contrast)];
		case "two-colours":
			return [betweenColours(rgbOf(recolour.dark), rgbOf(recolour.light))];
	}
}

function correctionSteps(adjustments: ImageAdjustments): ImageStep[] {
	const { sharpness, temperature, saturation, brightness, contrast, isCorrected } = adjustments;
	if (isCorrected) return [];
	const steps: ImageStep[] = [];
	if (sharpness !== 0) steps.push({ kind: "sharpen", amount: sharpness / 100 });
	if (temperature !== NEUTRAL) steps.push(warmed(temperature));
	if (saturation !== 100) steps.push(saturated(saturation / 100));
	if (brightness !== 0 || contrast !== 0) {
		steps.push(brightnessAndContrast(brightness / 100, contrast / 100));
	}
	return steps;
}

/** The changes that draw an image with its adjustments, one after another. How transparent all of it is takes none. */
export function imageSteps(adjustments: ImageAdjustments): ImageStep[] {
	const { clearColour, recolour } = adjustments;
	return [
		...(clearColour === null ? [] : [{ kind: "clear", colour: rgbOf(clearColour) } as const]),
		...correctionSteps(adjustments),
		...(recolour === null ? [] : recolourSteps(recolour)),
	];
}
