import { turnedRound } from "./pdf-canvas.ts";
import type { Pen } from "./pdf-pen.ts";
import type { PlacedWatermark } from "./placed-watermark.ts";

/** The part of semitransparent words that shows. */
const WORDS_OPACITY = 0.5;

/** The part of a washed-out picture that shows, which on white paper makes it as pale as other word processors do. */
const WASHED_OPACITY = 0.3;

/** What a watermark is drawn with. */
export type WatermarkPen = Pick<Pen, "canvas" | "write" | "pictureAt">;

/** Draws words stretched over the whole of their place. */
function drawWords(pen: WatermarkPen, { look, measured, ...area }: PlacedWatermark): void {
	if (look.kind !== "text" || measured === undefined) return;
	const { face, across, down } = measured;
	const { text, colour } = look;
	const size = area.height / down;
	const scale = (area.width / (across * size)) * 100;
	const baseline = area.top + face.ascent * size;
	pen.write({ text, face, size, colour, left: area.left, baseline, scale });
}

function drawPicture(pen: WatermarkPen, { image = "", ...area }: PlacedWatermark): void {
	pen.pictureAt(image)?.(area);
}

function opacityOf({ look }: PlacedWatermark): number {
	if (look.kind === "text") return look.semitransparent ? WORDS_OPACITY : 1;
	return look.washout ? WASHED_OPACITY : 1;
}

/** Draws a watermark in its place on the page. */
export function drawWatermark(pen: WatermarkPen, watermark: PlacedWatermark): void {
	const { look, left, top, width, height, rotation } = watermark;
	const draw = look.kind === "text" ? drawWords : drawPicture;
	pen.canvas.within(turnedRound(rotation, left + width / 2, top + height / 2), () => {
		pen.canvas.faded(opacityOf(watermark), () => draw(pen, watermark));
	});
}
