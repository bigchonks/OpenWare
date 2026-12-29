/** The rows of pages above the one that a page stands in. */
interface RowsAbove {
	readonly count: number;
	/** How high they are together, each as high as its highest page. */
	readonly height: number;
}

/** What stands above a page, by its place from 0, where pages of some heights stand `across` beside each other. */
export function rowsAbove(heights: readonly number[], across: number, page: number): RowsAbove {
	const count = Math.floor(page / across);
	let height = 0;
	for (let row = 0; row < count; row += 1) {
		height += Math.max(...heights.slice(row * across, (row + 1) * across));
	}
	return { count, height };
}
