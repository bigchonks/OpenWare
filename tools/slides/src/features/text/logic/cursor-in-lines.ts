/** A line as it is drawn: the first and last place of the text cursor in it, and how far right each of its places is. */
interface TextLine {
	readonly start: number;
	readonly end: number;
	readonly places: readonly number[];
}

interface LineMove {
	readonly cursor: number;
	/** line for the line above or below, line-end for an end of the cursor's own line. */
	readonly unit: "line" | "line-end";
	readonly direction: "forward" | "back";
}

/** The offset of the place in a line that is nearest to `place`. */
function nearest({ start, places }: TextLine, place: number): number {
	const distances = places.map((each) => Math.abs(each - place));
	const least = distances.reduce((one, other) => Math.min(one, other), Number.POSITIVE_INFINITY);
	return start + distances.indexOf(least);
}

/** Where Up, Down, Home or End takes the text cursor. Above the first line and below the last it stays. */
export function cursorInLines(
	lines: readonly TextLine[],
	{ cursor, unit, direction }: LineMove,
): number {
	const index = lines.findIndex((line) => cursor <= line.end);
	const line = lines[index];
	if (line === undefined) return cursor;
	const isForward = direction === "forward";
	if (unit === "line-end") return isForward ? line.end : line.start;
	const target = lines[index + (isForward ? 1 : -1)];
	return target === undefined ? cursor : nearest(target, line.places[cursor - line.start] ?? 0);
}
