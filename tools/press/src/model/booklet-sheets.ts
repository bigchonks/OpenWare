/** How many pages one sheet of a booklet holds, two on each side. */
const PER_LEAF = 4;

/**
 * The pages of a booklet, two for each side of its sheets, so that the sheets folded together read
 * in order. A place that is past the last page is undefined. A side without any page is left out.
 */
export function bookletSheets(pages: readonly number[]): (number | undefined)[][] {
	const count = Math.ceil(pages.length / PER_LEAF) * PER_LEAF;
	const sides = Array.from({ length: count / 2 }, (_, side) => {
		const [early, late] = [pages[side], pages[count - 1 - side]];
		return side % 2 === 0 ? [late, early] : [early, late];
	});
	return sides.filter((side) => side.some((page) => page !== undefined));
}
