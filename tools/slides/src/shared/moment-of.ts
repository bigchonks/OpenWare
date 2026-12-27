import type { Moment } from "./mask-outlines.ts";

/** Whether an option names the first of two sides, -1, or the second, 1, or neither. */
function sideOf(options: readonly string[], first: string, second: string): number {
	const [isFirst, isSecond] = [first, second].map((side) =>
		options.some((option) => option.startsWith("From ") && option.includes(side)),
	);
	return Number(isSecond) - Number(isFirst);
}

/** The moment of a transition with `options` when `share` of its time has passed, on slides of a size in pixels. */
export function momentOf(
	share: number,
	options: readonly string[],
	{ width, height }: { readonly width: number; readonly height: number },
): Moment {
	return {
		share: share * share * (3 - 2 * share),
		width,
		height,
		options: new Set(options),
		from: { x: sideOf(options, "Left", "Right"), y: sideOf(options, "Top", "Bottom") },
	};
}
