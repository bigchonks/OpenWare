/** A side as long beside `before` as another side is beside its own length before. One beside a side of no length stays. */
export function inProportion(before: number, other: { size: number; before: number }): number {
	return other.before === 0 ? before : (before * other.size) / other.before;
}
