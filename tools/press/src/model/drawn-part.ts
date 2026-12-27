import type { LaidPage, PlacedLine } from "./layout.ts";
import { boundsOnPage } from "./turn.ts";

/** A stretch of a page from top to bottom, in points. */
export interface Stretch {
	readonly from: number;
	readonly to: number;
}

/** What a line covers of its page, from top to bottom. */
function heightOf({ box, left, top, turn }: PlacedLine) {
	const { line, height } = box;
	return boundsOnPage({ left: left + line.left, top, width: line.width, height }, turn);
}

/** What a page shows within a stretch of it, so that a page as high as all the text draws only what is near the window. */
export function drawnPart(page: LaidPage, { from, to }: Stretch): LaidPage {
	const isWithin = (top: number, height: number) => top <= to && top + height >= from;
	const { body, notes, objects } = page;
	return {
		...page,
		body: {
			lines: body.lines.filter((line) => {
				const { top, height } = heightOf(line);
				return isWithin(top, height);
			}),
			cells: body.cells.filter(({ top, height }) => isWithin(top, height)),
		},
		notes: notes.filter(({ top, height }) => isWithin(top, height)),
		objects: objects.filter(({ top, drawing }) => isWithin(top, drawing.height)),
	};
}
