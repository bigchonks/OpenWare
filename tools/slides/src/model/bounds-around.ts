import type { Frame } from "./read-transform.ts";

/** The rectangle around several, of which there is at least one. */
export function boundsAround(bounds: readonly Frame[]): Frame {
	const left = Math.min(...bounds.map((each) => each.left));
	const top = Math.min(...bounds.map((each) => each.top));
	const right = Math.max(...bounds.map((each) => each.left + each.width));
	const bottom = Math.max(...bounds.map((each) => each.top + each.height));
	return { left, top, width: right - left, height: bottom - top };
}
