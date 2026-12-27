import { type FontFace, faceFor } from "./fonts.ts";
import { type OfficePackage, readPart, relationshipsOf } from "./package.ts";
import { textWidth } from "./pdf-text.ts";
import type { BorderedPage } from "./placed-page-border.ts";
import { readWatermark, type WatermarkShape, type WatermarkText } from "./read-watermark.ts";

/** Words as wide and as high as their font draws them, in ems. */
export interface MeasuredText {
	readonly face: FontFace;
	readonly across: number;
	readonly down: number;
}

/** A watermark where it stands on its page before it is turned round its middle, in points. */
export interface PlacedWatermark extends WatermarkShape {
	readonly left: number;
	readonly top: number;
	/** The path of its picture. */
	readonly image: string | undefined;
	/** How its words are drawn. */
	readonly measured: MeasuredText | undefined;
}

/** The width that words without any are taken to have, in ems. */
const LEAST_WIDTH = 0.01;

/** Measures the words of a watermark, which asks for the fonts that draw them. */
export function measuredText({ text, font }: Pick<WatermarkText, "text" | "font">): MeasuredText {
	const face = faceFor({ font, bold: false, italic: false });
	const across = Math.max(LEAST_WIDTH, textWidth(text, face, 1));
	return { face, across, down: face.ascent + face.descent };
}

/** The path of the picture that a header shows as its watermark. */
function imageOf(
	pack: OfficePackage,
	header: string,
	look: WatermarkShape["look"],
): string | undefined {
	if (look.kind === "text") return undefined;
	return relationshipsOf(pack, header).find(({ id }) => id === look.relation)?.target;
}

/** The watermark of the header at a path in the middle between the margins of a page, or null for none. */
export function placeWatermark(
	pack: OfficePackage,
	header: string,
	{ width, height, margins }: Pick<BorderedPage, "width" | "height" | "margins">,
): PlacedWatermark | null {
	const shape = readWatermark(readPart(pack, header));
	if (shape === null) return null;
	const { look } = shape;
	return {
		...shape,
		left: (margins.left + width - margins.right - shape.width) / 2,
		top: (margins.top + height - margins.bottom - shape.height) / 2,
		image: imageOf(pack, header, look),
		measured: look.kind === "text" ? measuredText(look) : undefined,
	};
}
