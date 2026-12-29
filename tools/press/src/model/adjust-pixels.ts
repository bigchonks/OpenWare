import { rgbOf } from "./colour-maths.ts";
import { colourSteps, takeSteps } from "./colour-steps.ts";
import type { PictureLook } from "./picture-look.ts";
import type { Pixels } from "./pixels.ts";
import { sharpenPixels } from "./sharpen-pixels.ts";

/** Makes the pixels of a colour transparent. */
function clearColour(data: Uint8ClampedArray, colour: string): void {
	const [red, green, blue] = rgbOf(colour).map((share) => Math.round(share * 255));
	for (let at = 0; at < data.length; at += 4) {
		if (data[at] === red && data[at + 1] === green && data[at + 2] === blue) data[at + 3] = 0;
	}
}

/** Changes the pixels of a picture's file to how a look has them, but for its transparency as a whole. */
export function adjustPixels(pixels: Pixels, look: PictureLook): void {
	const { sharpness } = look.effects;
	// The colour is one of the file, before anything changes it.
	if (look.clearColour !== null) clearColour(pixels.data, look.clearColour);
	if (sharpness !== 0 && !look.hasEffects) sharpenPixels(pixels, sharpness);
	takeSteps(pixels.data, colourSteps(look));
}

/** Whether a look changes the pixels of its picture, or leaves them but for its transparency as a whole. */
export function changesPixels(look: PictureLook): boolean {
	const isSharpened = look.effects.sharpness !== 0 && !look.hasEffects;
	return look.clearColour !== null || isSharpened || colourSteps(look).length > 0;
}

/** What tells apart the looks that change pixels in different ways. */
export function lookKey({ transparency: _, ...changes }: PictureLook): string {
	return JSON.stringify(changes);
}
