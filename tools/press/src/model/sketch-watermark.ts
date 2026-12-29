import { drawWatermark } from "./draw-watermark.ts";
import type { Area } from "./pdf-canvas.ts";
import type { PlacedWatermark } from "./placed-watermark.ts";
import { type Mark, Sketch } from "./sketch.ts";

/** What draws a watermark on a page that the interface shows. */
export function sketchWatermark(watermark: PlacedWatermark): readonly Mark[] {
	const canvas = new Sketch();
	const pictureAt = (path: string) => (area: Area) => canvas.picture(path, area);
	drawWatermark({ canvas, write: canvas.write.bind(canvas), pictureAt }, watermark);
	return canvas.marks;
}
