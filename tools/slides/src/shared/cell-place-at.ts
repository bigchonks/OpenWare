/** The place [row, column], counting from 1, of the table cell that an element of the slide editor is in, or undefined outside of one. */
export function cellPlaceAt(target: Element | null): readonly [number, number] | undefined {
	const place = target?.closest<HTMLElement>("[data-cell]")?.dataset.cell;
	const [row, column] = place?.split(" ").map(Number) ?? [];
	return row === undefined || column === undefined ? undefined : [row, column];
}
