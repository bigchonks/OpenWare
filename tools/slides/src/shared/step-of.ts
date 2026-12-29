/** How many items a key goes on by in a grid with `columns` in a row, or undefined for a key that is not the grid's. */
export function stepOf(key: string, columns: number): number | undefined {
	const steps: Readonly<Record<string, number>> = {
		ArrowLeft: -1,
		ArrowRight: 1,
		ArrowUp: -columns,
		ArrowDown: columns,
	};
	return steps[key];
}
