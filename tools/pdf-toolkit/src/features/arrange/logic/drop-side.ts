/** The side of a page, `width` wide from `left`, that a pointer at `x` is on: a page dropped on
 * the left half goes before it, one on the right half after it. */
export function dropSide(x: number, left: number, width: number): "before" | "after" {
	return x > left + width / 2 ? "after" : "before";
}
