/** A column's width and the space after it, 0 for the last one, in points. */
export interface ColumnWidth {
	readonly width: number;
	readonly spacing: number;
}

/** Columns of one width with one space between them, which together fill `room`. */
export function equalColumns(count: number, spacing: number, room: number): ColumnWidth[] {
	const width = Math.max(0, (room - spacing * (count - 1)) / count);
	return Array.from({ length: count }, (_, at) => ({
		width,
		spacing: at === count - 1 ? 0 : spacing,
	}));
}
