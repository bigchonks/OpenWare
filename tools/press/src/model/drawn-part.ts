import type { LaidPage } from "./layout.ts";

/** A stretch of a page from top to bottom, in points. */
export interface Stretch {
	readonly from: number;
	readonly to: number;
}

/** What a page shows within a stretch of it, so that a page as high as all the text draws only what is near the window. */
export function drawnPart(page: LaidPage, { from, to }: Stretch): LaidPage {
	const isWithin = (top: number, height: number) => top <= to && top + height >= from;
	const { body, notes, objects } = page;
	return {
		...page,
		body: {
			lines: body.lines.filter(({ top, box }) => isWithin(top, box.height)),
			cells: body.cells.filter(({ top, height }) => isWithin(top, height)),
		},
		notes: notes.filter(({ top, height }) => isWithin(top, height)),
		objects: objects.filter(({ top, drawing }) => isWithin(top, drawing.height)),
	};
}
