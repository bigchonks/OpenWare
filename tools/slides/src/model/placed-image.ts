import { type GradientArea, unturnedArea } from "./gradient-span.ts";
import type { ImageLayout } from "./image-layout.ts";
import { type ImageStep, imageSteps } from "./image-steps.ts";
import { type Matrix, moved } from "./matrix.ts";
import type { DrawnObject } from "./objects.ts";
import { wholePicture } from "./whole-picture.ts";

/** Where an image that is stretched over a shape lies, of which the shape shows what is inside of it. */
export interface PlacedImage {
	readonly area: Pick<GradientArea, "left" | "top" | "width" | "height">;
	/** Takes that area to the shape's own space. */
	readonly matrix: Matrix;
	/** A share of 100 percent. */
	readonly transparency: number;
	/** The changes to its pixels. */
	readonly steps: readonly ImageStep[];
}

/** The place of a picture fill's image over an area. */
export function placedFillImage(layout: ImageLayout | null, area: GradientArea): PlacedImage {
	if (layout === null) return { area, matrix: moved(0, 0), transparency: 0, steps: [] };
	const { inset, crop, transparency, turns } = layout;
	const unturned = turns ? { area, back: moved(0, 0) } : unturnedArea(area);
	const { left, top, width, height } = unturned.area;
	const frame = {
		left: left + inset.left * width,
		top: top + inset.top * height,
		width: Math.max(0, width * (1 - inset.left - inset.right)),
		height: Math.max(0, height * (1 - inset.top - inset.bottom)),
	};
	return { area: wholePicture(frame, crop), matrix: unturned.back, transparency, steps: [] };
}

/** How far a fill that does not turn with an object is turned back, in the object's own space. */
export function fillArea({ width, height, rotation, flipH, flipV }: DrawnObject): GradientArea {
	const turn = flipH === flipV ? rotation : -rotation;
	return { left: 0, top: 0, width, height, isPage: false, turn };
}

/** The place of the image that an object shows: a picture's own, or the one that its fill stretches. */
export function placedImage(object: DrawnObject): PlacedImage {
	const area = fillArea(object);
	if (object.image === null) return placedFillImage(object.fill.layout, area);
	return {
		area: wholePicture(area, object.crop),
		matrix: moved(0, 0),
		transparency: object.imageAdjustments.transparency,
		steps: imageSteps(object.imageAdjustments),
	};
}
