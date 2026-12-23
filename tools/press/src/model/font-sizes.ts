/** The sizes in points that the Font Size box lists. */
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72] as const;

export const LEAST_SIZE = 1;
export const MOST_SIZE = 1638;

/** The sizes past the list go in steps of this many points. */
const LARGE_STEP = 10;

const LEAST_LISTED = Math.min(...FONT_SIZES);
const MOST_LISTED = Math.max(...FONT_SIZES);
/** The first size past the list. */
const FIRST_LARGE = 80;

/** The size after one: the next in the list, then the next multiple of 10. */
export function largerSize(size: number): number {
	const listed = FONT_SIZES.find((each) => each > size);
	return listed ?? Math.min(MOST_SIZE, (Math.floor(size / LARGE_STEP) + 1) * LARGE_STEP);
}

/** The size before one: the multiple of 10 before, then the one before in the list, then a point less. */
export function smallerSize(size: number): number {
	if (size > FIRST_LARGE) return (Math.ceil(size / LARGE_STEP) - 1) * LARGE_STEP;
	if (size > MOST_LISTED) return MOST_LISTED;
	if (size <= LEAST_LISTED) return Math.max(LEAST_SIZE, size - 1);
	return FONT_SIZES.findLast((each) => each < size) ?? LEAST_LISTED;
}
