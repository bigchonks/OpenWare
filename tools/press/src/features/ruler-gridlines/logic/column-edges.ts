/** Where the borders beside columns are, the first one at `left`, given how wide each column is. */
export function columnEdges(left: number, widths: readonly number[]): number[] {
	let edge = left;
	const ends = widths.map((width) => {
		edge += width;
		return edge;
	});
	return [left, ...ends];
}
