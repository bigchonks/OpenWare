interface Cell {
	readonly row: number;
	readonly column: number;
}

/** The cell of a grid that an arrow key goes to from another, both counting from 0, or undefined where the grid ends or for another key. `lengths` are those of its rows. Rows of other lengths lie centred. */
export function cellAfter(
	lengths: readonly number[],
	{ row, column }: Cell,
	key: string,
): Cell | undefined {
	const steps: Readonly<Record<string, readonly [number, number]>> = {
		ArrowUp: [-1, 0],
		ArrowDown: [1, 0],
		ArrowLeft: [0, -1],
		ArrowRight: [0, 1],
	};
	const [down, across] = steps[key] ?? [0, 0];
	const [length, here] = [lengths[row + down], lengths[row]];
	if (length === undefined || here === undefined || (down === 0 && across === 0)) return undefined;
	const lined = Math.floor(column + (length - here) / 2);
	const next = down === 0 ? column + across : Math.min(length - 1, Math.max(0, lined));
	return next < 0 || next >= length ? undefined : { row: row + down, column: next };
}
