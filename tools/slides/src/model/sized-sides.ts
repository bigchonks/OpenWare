export interface Sides {
	readonly width: number;
	readonly height: number;
}

/** The size that a person or a command gives an object: lengths in points, and percentages of the lengths it has. */
export interface GivenSize {
	readonly width?: number | undefined;
	readonly height?: number | undefined;
	readonly scaleWidth?: number | undefined;
	readonly scaleHeight?: number | undefined;
}

const FULL_SCALE = 100;

/** A side as long beside `before` as another side is beside its own length before. One beside a side of no length stays. */
export function inProportion(before: number, other: { size: number; before: number }): number {
	return other.before === 0 ? before : (before * other.size) / other.before;
}

/** The sides of an object once it is given a size. In a locked aspect ratio, a side that is not given follows the other. */
export function sizedSides(before: Sides, given: GivenSize, isLocked: boolean): Sides {
	const { scaleWidth = FULL_SCALE, scaleHeight = FULL_SCALE } = given;
	const width = ((given.width ?? before.width) * scaleWidth) / FULL_SCALE;
	const height = ((given.height ?? before.height) * scaleHeight) / FULL_SCALE;
	const setsWidth = given.width !== undefined || given.scaleWidth !== undefined;
	const setsHeight = given.height !== undefined || given.scaleHeight !== undefined;
	if (!isLocked || setsWidth === setsHeight) return { width, height };
	return setsWidth
		? { width, height: inProportion(before.height, { size: width, before: before.width }) }
		: { width: inProportion(before.width, { size: height, before: before.height }), height };
}
