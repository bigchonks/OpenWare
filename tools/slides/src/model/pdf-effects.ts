import type { SlidesColour } from "@openware/tool-sdk/headless";
import { shadowMatrix } from "./effect-copies.ts";
import { type Matrix, moved, scaledAbout } from "./matrix.ts";
import type { DrawnObject } from "./objects.ts";
import { flipOf, isFilledObject, strokeOf } from "./pdf-shape.ts";
import { presetOutline } from "./preset-outline.ts";
import { isPainted, type SheetCanvas } from "./sheet-canvas.ts";

/** A colour around an object's outline that fades out. */
interface Haze {
	readonly colour: SlidesColour;
	/** How far outside of the outline it begins to show, and where it is as strong as it gets, in points. */
	readonly outermost: number;
	readonly innermost: number;
	/** Where the outline lies that it goes around. */
	readonly matrix: Matrix;
}

/** How many layers a haze is made of. */
const LAYERS = 12;

/** The most opaque that a haze gets, as layers that are opaque themselves would not fade. */
const MOST_OPAQUE = 0.98;

const IN_PLACE = moved(0, 0);

/** The colour of each layer, so that all of them together are as opaque as `colour`. */
function layerColour(colour: SlidesColour): SlidesColour {
	const opacity = Math.min(1 - colour.transparency / 100, MOST_OPAQUE);
	const layer = 1 - (1 - opacity) ** (1 / LAYERS);
	return { ...colour, transparency: 100 * (1 - layer) };
}

/** Makes a frame larger on each side by `spread`, as a scale about its middle. */
function grown({ width, height }: DrawnObject, spread: number): Matrix {
	const scale = (length: number) => (length === 0 ? 1 : Math.max(0, 1 + (2 * spread) / length));
	return scaledAbout(scale(width), scale(height), width / 2, height / 2);
}

/** Draws one layer of a haze: an object's outline, larger on each side by `spread`. */
async function drawLayer(
	canvas: SheetCanvas,
	object: DrawnObject,
	colour: SlidesColour,
	spread: number,
): Promise<void> {
	const { width, height, line } = object;
	const parts = presetOutline({ ...object.geometry, ...object });
	const paint = { colour, gradient: null };
	const area = { left: 0, top: 0, width, height, isPage: false };
	const lineWidth = isPainted(line) ? line.width : 0;
	if (isFilledObject(object)) {
		const outline = parts.filter(({ isFilled }) => isFilled).flatMap(({ path }) => path);
		await canvas.apart(() => {
			canvas.transform(grown(object, spread + lineWidth / 2));
			canvas.fill(outline, paint, area);
		});
		return;
	}
	const strokeWidth = lineWidth + 2 * spread;
	if (strokeWidth <= 0) return;
	const outline = parts.filter(({ isStroked }) => isStroked).flatMap(({ path }) => path);
	canvas.stroke(outline, paint, area, { ...strokeOf(line), width: strokeWidth });
}

async function drawHaze(canvas: SheetCanvas, object: DrawnObject, haze: Haze): Promise<void> {
	const { outermost, innermost } = haze;
	const colour = layerColour(haze.colour);
	await canvas.apart(async () => {
		canvas.transform(haze.matrix);
		canvas.transform(flipOf(object));
		for (let layer = 0; layer < LAYERS; layer++) {
			const share = (layer + 0.5) / LAYERS;
			await drawLayer(canvas, object, colour, outermost + (innermost - outermost) * share);
		}
	});
}

/** Draws the shadow and the glow behind an object's shape. `turn` is how far the object is turned on the slide, in degrees. */
export async function drawEffects(
	canvas: SheetCanvas,
	object: DrawnObject,
	turn: number,
): Promise<void> {
	const { shadow, glow } = object.effects;
	if (shadow !== null && !shadow.isInner) {
		const { colour, blur } = shadow;
		const matrix = shadowMatrix(object, shadow, turn);
		await drawHaze(canvas, object, {
			colour,
			outermost: blur / 2,
			innermost: -blur / 2,
			matrix,
		});
	}
	if (glow !== null) {
		const { colour, radius } = glow;
		await drawHaze(canvas, object, {
			colour,
			outermost: radius,
			innermost: 0,
			matrix: IN_PLACE,
		});
	}
}
