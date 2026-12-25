import type { Drawing } from "./drawing.ts";
import {
	type RelativeSize,
	relativeLength,
	type SizeAxis,
	type SizingPage,
} from "./relative-size.ts";

/** An object drawn larger or smaller across and down, with what it holds. */
function scaled(drawing: Drawing, across: number, down: number): Drawing {
	return {
		...drawing,
		left: drawing.left * across,
		top: drawing.top * down,
		width: drawing.width * across,
		height: drawing.height * down,
		children: drawing.children.map((child) => scaled(child, across, down)),
	};
}

/** An object as large as it is on a page: the sides that are relative follow the page. */
export function sizedOnPage(drawing: Drawing, page: SizingPage): Drawing {
	const { width, height, relativeWidth, relativeHeight } = drawing;
	if (relativeWidth === undefined && relativeHeight === undefined) return drawing;
	const length = (axis: SizeAxis, relative: RelativeSize | undefined, own: number) =>
		relative === undefined ? own : relativeLength(axis, relative, page);
	const size = {
		width: length("H", relativeWidth, width),
		height: length("V", relativeHeight, height),
	};
	const ratio = (to: number, from: number) => (from === 0 ? 1 : to / from);
	return { ...scaled(drawing, ratio(size.width, width), ratio(size.height, height)), ...size };
}
