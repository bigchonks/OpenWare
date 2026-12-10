/** A time range in seconds. */
interface TimeRange {
	start: number;
	end: number;
}

/** The selection after its edges move: both given in either order, or one alone, which takes the other along when it passes it. */
export function movedEdges(old: TimeRange, start?: number, end?: number): TimeRange {
	const from = start ?? Math.min(old.start, end ?? old.start);
	const to = end ?? Math.max(old.end, start ?? old.end);
	return { start: Math.min(from, to), end: Math.max(from, to) };
}
