import type { DrawnFill } from "./fill.ts";
import { fillTile } from "./fill-tile.ts";
import type { GradientArea } from "./gradient-span.ts";
import type { OutlinePath } from "./outline-path.ts";
import { type PlacedImage, placedFillImage } from "./placed-image.ts";
import type { SheetCanvas } from "./sheet-canvas.ts";

/** Draws the image at a path of the presentation inside of an outline. */
export async function drawPlacedImage(
	canvas: SheetCanvas,
	outline: OutlinePath,
	path: string,
	{ area, matrix, transparency, steps }: PlacedImage,
): Promise<void> {
	await canvas.apart(async () => {
		canvas.clip(outline);
		canvas.transform(matrix);
		await canvas.image(path, area, { transparency, steps });
	});
}

/** Fills an outline that lies in `area` with a colour, a gradient, a pattern or an image. */
export async function drawFill(
	canvas: SheetCanvas,
	outline: OutlinePath,
	fill: DrawnFill,
	area: GradientArea,
): Promise<void> {
	canvas.fill(outline, fill, area);
	const tile = fillTile(fill, area);
	if (tile !== null) {
		await canvas.tile(outline, tile);
		return;
	}
	if (fill.image === null) return;
	await drawPlacedImage(canvas, outline, fill.image, placedFillImage(fill.layout, area));
}
