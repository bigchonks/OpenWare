/** A length in points as CSS inside a page, whose --press-point is the size of a point at its zoom. */
export function points(length: number): string {
	return `calc(${length.toFixed(3)} * var(--press-point))`;
}
