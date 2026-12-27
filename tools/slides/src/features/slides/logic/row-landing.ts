interface Point {
	readonly x: number;
	readonly y: number;
}

/** The place of a slide's picture in the window, in pixels. */
interface Box {
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly bottom: number;
}

/** Where slides dropped among rows of pictures land. */
interface RowLanding {
	/** The picture that they land beside, by its place among all of them, and whether they land after it. */
	readonly beside: number;
	readonly isAfter: boolean;
}

/** The landing for a pointer among pictures laid out in rows: before the first in its row whose middle is to the right of it, or else after the last one there. Null where there are no pictures. */
export function rowLanding(boxes: readonly Box[], { x, y }: Point): RowLanding | null {
	const [first] = boxes;
	if (first === undefined) return null;
	const above = boxes.filter(({ top }) => top <= y);
	const top = above.at(-1)?.top ?? first.top;
	const row = boxes.flatMap((box, index) => (box.top === top ? [{ box, index }] : []));
	const next = row.find(({ box }) => x < (box.left + box.right) / 2);
	return {
		beside: next?.index ?? row.at(-1)?.index ?? 0,
		isAfter: next === undefined,
	};
}
